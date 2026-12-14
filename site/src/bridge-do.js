import { DurableObject } from 'cloudflare:workers';
import { BridgeCoreEngine, makeId } from '../../core/engine.mjs';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readBody(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/**
 * Legacy v1/v3 DO class stub retained solely so Cloudflare keeps v1 migration valid.
 */
export class WorkspaceRelayDO extends DurableObject {
  async fetch() {
    return jsonResponse({ error: 'Legacy v3 relay retired. Use Bridge v4 (/api/v4/*).' }, 410);
  }
}

/**
 * BridgeCoreDO — Clean-Slate v4.0 SQLite Durable Object + Hibernatable WebSocket Hub.
 * One isolated SQLite DO per account owner (zero legacy Workspaces).
 */
export class BridgeCoreDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.engine = new BridgeCoreEngine(ctx.storage.sql);
    this.pendingRpc = new Map();
    try {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    } catch {
      // ignore in non-CF test environments
    }
  }

  _syncOnlineBrowsers() {
    const sockets = this.ctx.getWebSockets();
    const onlineIds = new Set();
    for (const ws of sockets) {
      const tags = this.ctx.getTags(ws) || [];
      for (const t of tags) {
        if (t.startsWith('browser:')) onlineIds.add(t.slice(8));
      }
    }
    const allBrowsers = this.engine.sql.exec('SELECT id, status FROM browsers').toArray();
    for (const b of allBrowsers) {
      const nextStatus = onlineIds.has(b.id) ? 'online' : 'offline';
      if (b.status !== nextStatus) {
        this.engine.updateBrowser(b.id, { status: nextStatus });
      }
    }
    return onlineIds;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    const ownerId = request.headers.get('X-Bridge-Owner-Id') || 'owner';
    const ownerName = request.headers.get('X-Bridge-Owner-Name') || 'Owner';
    const ownerEmail = request.headers.get('X-Bridge-Owner-Email') || '';
    const tenantPrefix = request.headers.get('X-Bridge-Tenant') || 'am';

    try {
      this.engine.ensureRoot({ ownerId, ownerName, ownerEmail });

      // Hibernatable WebSocket upgrade for paired browser extensions
      if (pathname === '/ws/browser' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
        const rawToken = url.searchParams.get('token') || request.headers.get('X-Browser-Token') || '';
        const browser = await this.engine.resolveBrowserByToken(rawToken);
        if (!browser) {
          return jsonResponse({ error: 'Invalid browser token.' }, 401);
        }

        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);

        // Close stale duplicate sockets for the same browserId cleanly
        for (const existingWs of this.ctx.getWebSockets(`browser:${browser.id}`)) {
          try {
            existingWs.close(1000, 'Replaced by newer connection');
          } catch {
            // ignore
          }
        }

        this.ctx.acceptWebSocket(server, [`browser:${browser.id}`]);
        this.engine.updateBrowser(browser.id, {
          status: 'online',
          extVersion: url.searchParams.get('v') || browser.extVersion,
        });

        server.send(
          JSON.stringify({
            type: 'welcome',
            browserId: browser.id,
            name: browser.name,
            version: '4.0.0',
          }),
        );

        return new Response(null, { status: 101, webSocket: client });
      }

      // Direct Authenticated Browser RPC (Human SSO or Scoped API Key)
      if (pathname === '/api/v4/rpc' && method === 'POST') {
        const body = await readBody(request);
        const rawApiKey = request.headers.get('X-Bridge-Api-Key') || '';
        let callerUserId = request.headers.get('X-Bridge-Caller-User-Id') || '';

        if (!callerUserId && rawApiKey) {
          const resolved = await this.engine.resolveUserByApiKey(rawApiKey);
          if (!resolved || resolved.status !== 'active') {
            return jsonResponse({ ok: false, code: 'INVALID_API_KEY', error: 'API key is invalid or revoked.' }, 401);
          }
          callerUserId = resolved.id;
        }
        if (!callerUserId) {
          return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in or provide a valid API key.' }, 401);
        }

        const folderId = String(body.folderId || 'root');
        const browserId = String(body.browserId || '');
        const action = String(body.action || '');
        const targetUrl = String(body.url || '');

        const authz = this.engine.authorizeRpc({
          callerUserId,
          folderId,
          browserId,
          action,
          url: targetUrl,
        });

        if (!authz.allowed) {
          return jsonResponse({ ok: false, code: authz.code, error: authz.reason }, 403);
        }

        // Locate connected browser socket
        const sockets = this.ctx.getWebSockets(`browser:${browserId}`);
        const ws = sockets[0];
        if (!ws) {
          this.engine.updateBrowser(browserId, { status: 'offline' });
          return jsonResponse(
            {
              ok: false,
              code: 'BROWSER_OFFLINE',
              error: `Browser "${authz.browser.name}" is currently offline.`,
            },
            503,
          );
        }

        const callId = makeId('rpc');
        const t0 = Date.now();
        const rpcPromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            this.pendingRpc.delete(callId);
            reject(new Error('Browser RPC timed out after 20s.'));
          }, 20_000);
          this.pendingRpc.set(callId, {
            resolve: (val) => {
              clearTimeout(timer);
              resolve(val);
            },
            reject: (err) => {
              clearTimeout(timer);
              reject(err);
            },
          });
        });

        ws.send(
          JSON.stringify({
            type: 'rpc_request',
            callId,
            action,
            url: targetUrl,
            mode: authz.mode,
            callerName: authz.caller.name,
            folderPath: authz.folder.path,
            payload: body.payload || {},
          }),
        );

        try {
          const result = await rpcPromise;
          return jsonResponse({
            ok: true,
            callId,
            mode: authz.mode,
            layer: 'L1',
            latencyMs: Date.now() - t0,
            result,
          });
        } catch (err) {
          return jsonResponse(
            {
              ok: false,
              callId,
              code: 'RPC_FAILED',
              error: err instanceof Error ? err.message : String(err),
              latencyMs: Date.now() - t0,
            },
            504,
          );
        }
      }

      // Folders special routes: effective, link, unlink, pause
      const folderActionMatch = pathname.match(/^\/api\/v4\/folders\/([^/]+)\/(effective|link|unlink|pause)$/);
      if (folderActionMatch) {
        const folderId = decodeURIComponent(folderActionMatch[1]);
        const sub = folderActionMatch[2];
        if (sub === 'effective' && method === 'GET') {
          this._syncOnlineBrowsers();
          return jsonResponse({ ok: true, ...this.engine.resolveEffectiveFolder(folderId) });
        }
        if (sub === 'link' && method === 'POST') {
          const body = await readBody(request);
          return jsonResponse(this.engine.linkItem(folderId, String(body.targetType || ''), String(body.targetId || '')));
        }
        if (sub === 'unlink' && (method === 'POST' || method === 'DELETE')) {
          const body = await readBody(request);
          return jsonResponse(this.engine.unlinkItem(folderId, String(body.targetType || ''), String(body.targetId || '')));
        }
        if (sub === 'pause' && method === 'POST') {
          const body = await readBody(request);
          const updated = this.engine.updateFolder(folderId, { paused: Boolean(body.paused) });
          return jsonResponse({ ok: true, item: updated });
        }
      }

      // Batch ops: POST /api/v4/:entity/batch
      const batchMatch = pathname.match(/^\/api\/v4\/(folders|users|browsers|permissions)\/batch$/);
      if (batchMatch && method === 'POST') {
        const entity = batchMatch[1];
        const body = await readBody(request);
        const out = await this.engine.batchOp(entity, body);
        return jsonResponse(out);
      }

      // Entity item CRUD: PATCH / DELETE /api/v4/:entity/:id
      const itemMatch = pathname.match(/^\/api\/v4\/(folders|users|browsers|permissions)\/([^/]+)$/);
      if (itemMatch) {
        const entity = itemMatch[1];
        const id = decodeURIComponent(itemMatch[2]);
        if (method === 'PATCH') {
          const body = await readBody(request);
          let item;
          if (entity === 'folders') item = this.engine.updateFolder(id, body);
          if (entity === 'users') item = this.engine.updateUser(id, body);
          if (entity === 'browsers') item = this.engine.updateBrowser(id, body);
          if (entity === 'permissions') item = this.engine.updatePermission(id, body);
          return jsonResponse({ ok: true, item });
        }
        if (method === 'DELETE') {
          let res;
          if (entity === 'folders') res = this.engine.deleteFolder(id);
          if (entity === 'users') res = this.engine.deleteUser(id);
          if (entity === 'browsers') res = this.engine.deleteBrowser(id);
          if (entity === 'permissions') res = this.engine.deletePermission(id);
          return jsonResponse({ ok: true, ...res });
        }
      }

      // Collection Query & Create: GET / POST /api/v4/:entity
      const colMatch = pathname.match(/^\/api\/v4\/(folders|users|browsers|permissions|activity)$/);
      if (colMatch) {
        const entity = colMatch[1];
        if (method === 'GET') {
          if (entity === 'browsers' || entity === 'folders') this._syncOnlineBrowsers();
          const out = this.engine.queryEntity(entity, {
            folderId: url.searchParams.get('folderId') || '',
            scope: url.searchParams.get('scope') || 'all',
            q: url.searchParams.get('q') || '',
            filter: url.searchParams.get('filter') || '',
            sort: url.searchParams.get('sort') || 'updated_desc',
            groupBy: url.searchParams.get('groupBy') || '',
            limit: Number(url.searchParams.get('limit') || 6),
            offset: Number(url.searchParams.get('offset') || 0),
          });
          return jsonResponse({ ok: true, ...out });
        }
        if (method === 'POST') {
          const body = await readBody(request);
          let item;
          if (entity === 'folders') {
            item = this.engine.createFolder({ ...body, ownerId });
          } else if (entity === 'users') {
            item = await this.engine.createUser({ ...body, tenantPrefix });
          } else if (entity === 'browsers') {
            item = await this.engine.registerBrowser({ ...body, tenantPrefix });
          } else if (entity === 'permissions') {
            item = this.engine.createPermission(body);
          } else {
            return jsonResponse({ error: 'Activity log is append-only via system actions.' }, 405);
          }
          return jsonResponse({ ok: true, item }, 201);
        }
      }

      return jsonResponse({ error: 'Not found' }, 404);
    } catch (err) {
      const status = err?.code === 'FOLDER_LOOP' ? 400 : 400;
      return jsonResponse({ ok: false, code: err?.code || 'BAD_REQUEST', error: err instanceof Error ? err.message : String(err) }, status);
    }
  }

  async webSocketMessage(ws, message) {
    try {
      const msg = typeof message === 'string' ? JSON.parse(message) : null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'rpc_response' && msg.callId) {
        const pending = this.pendingRpc.get(msg.callId);
        if (pending) {
          this.pendingRpc.delete(msg.callId);
          if (msg.ok) pending.resolve(msg.result);
          else pending.reject(new Error(msg.error || 'Browser action failed'));
        }
      }
    } catch {
      // ignore malformed messages
    }
  }

  async webSocketClose(ws) {
    const tags = this.ctx.getTags(ws) || [];
    for (const t of tags) {
      if (t.startsWith('browser:')) {
        const browserId = t.slice(8);
        const remaining = this.ctx.getWebSockets(t).filter((s) => s !== ws);
        if (remaining.length === 0) {
          try {
            this.engine.updateBrowser(browserId, { status: 'offline' });
          } catch {
            // ignore
          }
        }
      }
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}
