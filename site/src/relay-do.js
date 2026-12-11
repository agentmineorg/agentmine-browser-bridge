import {
  AGENT_ROLES,
  BLOCKED_ACTION_TEXT_RE,
  CAPABILITIES,
  MEMBER_ROLES,
  RISK_LEVELS,
  TOKEN_KINDS,
  analyzeLocalPostNuance,
  authorizePrincipalAction,
  extractBearerToken,
  extractTextFromSnapshot,
  generateScopedToken,
  handleMcpJsonRpc,
  isOriginBlocked,
  normalizeDomainKey,
  normalizePrincipal,
  parseScopedToken,
  randomHex,
  sha256Hex,
} from './relay-core.js';

const RELAY_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Bridge-Token,X-Workspace-Id,Mcp-Session-Id',
};

function jsonRes(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...RELAY_CORS,
      ...extraHeaders,
    },
  });
}

function makeError(message, code = 'ERROR', status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

export class WorkspaceRelayDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pendingRpc = new Map(); // reqId -> { resolve, reject, timer, browserId }

    if (typeof this.ctx?.setWebSocketAutoResponse === 'function' && typeof WebSocketRequestResponsePair === 'function') {
      try {
        this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
      } catch {
        // Ignore in non-CF test harnesses
      }
    }

    const initSchema = () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS workspace_meta (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS members (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT DEFAULT '',
          role TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          token_prefix TEXT NOT NULL,
          created_at TEXT NOT NULL,
          revoked_at TEXT DEFAULT NULL
        );
        CREATE TABLE IF NOT EXISTS agents (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          role TEXT NOT NULL,
          capabilities_json TEXT DEFAULT NULL,
          allowed_domains_json TEXT DEFAULT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          token_prefix TEXT NOT NULL,
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_used_at TEXT DEFAULT NULL,
          revoked_at TEXT DEFAULT NULL
        );
        CREATE TABLE IF NOT EXISTS browsers (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          token_prefix TEXT NOT NULL,
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_seen_at TEXT DEFAULT NULL,
          revoked_at TEXT DEFAULT NULL,
          device_meta_json TEXT DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS policies (
          domain TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          level TEXT NOT NULL DEFAULT 'confirm',
          updated_by TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ts TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          source TEXT NOT NULL,
          method TEXT NOT NULL,
          browser_id TEXT DEFAULT '',
          tab_id INTEGER DEFAULT NULL,
          domain TEXT DEFAULT '',
          status TEXT NOT NULL,
          detail TEXT DEFAULT ''
        );
      `);
      try {
        this.ctx.storage.sql.exec("ALTER TABLE browsers ADD COLUMN device_meta_json TEXT DEFAULT ''");
      } catch {
        // column already exists
      }
    };

    if (typeof this.ctx?.blockConcurrencyWhile === 'function') {
      this.ctx.blockConcurrencyWhile(async () => {
        initSchema();
      });
    } else {
      initSchema();
    }
  }

  _parseDeviceMeta(rawParam = '', userAgent = '') {
    let parsed = null;
    if (rawParam) {
      try {
        const obj = JSON.parse(rawParam);
        if (obj && typeof obj === 'object') {
          parsed = {
            os: String(obj.os || '').slice(0, 32),
            arch: String(obj.arch || '').slice(0, 24),
            formFactor: String(obj.formFactor || '').slice(0, 24),
            browser: String(obj.browser || '').slice(0, 40),
            deviceModel: String(obj.deviceModel || '').slice(0, 48),
            extVersion: String(obj.extVersion || '').slice(0, 24),
            timezone: String(obj.timezone || '').slice(0, 48),
            summary: String(obj.summary || '').slice(0, 120),
          };
        }
      } catch {}
    }
    if (!parsed && userAgent) {
      const ua = String(userAgent);
      let os = 'Unknown OS';
      if (/Android/i.test(ua)) os = 'Android';
      else if (/Windows/i.test(ua)) os = 'Windows';
      else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
      else if (/CrOS/i.test(ua)) os = 'ChromeOS';
      else if (/Linux/i.test(ua)) os = 'Linux';
      const isMobile = /Android|Mobile|iPhone|iPad/i.test(ua);
      const formFactor = isMobile ? 'Mobile' : 'Desktop';
      let browser = 'Chrome';
      const edg = /Edg(?:A|iOS)?\/(\d+)/.exec(ua);
      const fx = /Firefox\/(\d+)/.exec(ua);
      const chr = /Chrome\/(\d+)/.exec(ua);
      if (edg) browser = `Edge ${edg[1]}`;
      else if (fx) browser = `Firefox ${fx[1]}`;
      else if (chr) browser = `Chrome ${chr[1]}`;
      let deviceModel = '';
      const am = /Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i.exec(ua);
      if (am && am[1] && !/^K$/i.test(am[1].trim())) deviceModel = am[1].trim().slice(0, 40);
      const summary = [deviceModel ? `${deviceModel} (${os})` : `${os} ${formFactor}`, browser].filter(Boolean).join(' · ');
      parsed = { os, arch: '', formFactor, browser, deviceModel, extVersion: '', timezone: '', summary };
    }
    return parsed;
  }

  _decodeDeviceMeta(rawJson = '') {
    if (!rawJson) return null;
    try {
      const obj = JSON.parse(rawJson);
      return obj && typeof obj === 'object' ? obj : null;
    } catch {
      return null;
    }
  }

  _sqlAll(query, ...params) {
    return this.ctx.storage.sql.exec(query, ...params).toArray();
  }

  _sqlOne(query, ...params) {
    const rows = this._sqlAll(query, ...params);
    return rows.length > 0 ? rows[0] : null;
  }

  _broadcastConsoleEvent(reason = 'updated') {
    if (typeof this.ctx?.getWebSockets !== 'function') return;
    const sockets = this.ctx.getWebSockets('console');
    if (!sockets || sockets.length === 0) return;
    const payload = JSON.stringify({ type: 'workspace_changed', reason, ts: Date.now() });
    for (const ws of sockets) {
      try {
        ws.send(payload);
      } catch {
        // Closed console socket will be cleaned up by runtime
      }
    }
  }

  _recordAudit({ actor, source = 'cloud_relay', method, browserId = '', tabId = null, domain = '', status, detail = '' }) {
    this.ctx.storage.sql.exec(
      `INSERT INTO audit_events (ts, actor_id, actor_name, actor_role, source, method, browser_id, tab_id, domain, status, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      new Date().toISOString(),
      actor?.agentId || actor?.id || 'system',
      actor?.name || 'System',
      actor?.role || 'system',
      source,
      method,
      browserId || '',
      tabId ?? null,
      domain || '',
      status,
      String(detail || '').slice(0, 400)
    );
    this._broadcastConsoleEvent(method || 'audit');
  }

  _getMeta() {
    return this._sqlOne('SELECT id, name, created_at, updated_at FROM workspace_meta LIMIT 1');
  }

  _getPoliciesMap() {
    const rows = this._sqlAll('SELECT domain, enabled, level, updated_by, updated_at FROM policies ORDER BY domain ASC');
    const out = {};
    for (const r of rows) {
      out[r.domain] = {
        enabled: Boolean(r.enabled),
        level: r.level,
        updatedBy: r.updated_by,
        updatedAt: r.updated_at,
      };
    }
    return out;
  }

  _listConnectedBrowserSockets() {
    if (typeof this.ctx?.getWebSockets !== 'function') return [];
    const sockets = this.ctx.getWebSockets('browser');
    const byBrowser = new Map();
    for (const ws of sockets) {
      const att = typeof ws.deserializeAttachment === 'function' ? ws.deserializeAttachment() : ws.__abbAttachment;
      if (att && att.browserId) {
        const prev = byBrowser.get(att.browserId);
        if (!prev || String(att.connectedAt || '') >= String(prev.connectedAt || '')) {
          byBrowser.set(att.browserId, { ws, ...att });
        }
      }
    }
    return [...byBrowser.values()];
  }

  _broadcastPoliciesToBrowsers() {
    const policies = this._getPoliciesMap();
    const payload = JSON.stringify({
      type: 'policy_sync',
      policies,
      updatedAt: new Date().toISOString(),
    });
    for (const item of this._listConnectedBrowserSockets()) {
      try {
        item.ws.send(payload);
      } catch {
        // Ignore stale socket
      }
    }
  }

  async _authenticate(request, expectedWorkspaceId = null) {
    const meta = this._getMeta();
    if (!meta) throw makeError('Workspace not found.', 'NOT_FOUND', 404);

    // 1. Verified Shared AgentMine User Session (injected ONLY by bridge Worker after stripping external headers)
    const verifiedUserId = request.headers.get('X-ABB-Verified-User-Id') || '';
    const verifiedUserRole = request.headers.get('X-ABB-Verified-User-Role') || '';
    if (verifiedUserId && verifiedUserRole) {
      const verifiedName = request.headers.get('X-ABB-Verified-User-Name') || 'User';
      const verifiedEmail = request.headers.get('X-ABB-Verified-User-Email') || '';
      return {
        kind: TOKEN_KINDS.USER,
        workspaceId: meta.id,
        principal: normalizePrincipal({
          agentId: verifiedUserId,
          name: verifiedName,
          role: verifiedUserRole,
          source: 'cloud_user',
        }),
        member: {
          id: verifiedUserId,
          name: verifiedName,
          email: verifiedEmail,
          role: verifiedUserRole,
          token_prefix: verifiedEmail || verifiedUserId,
        },
      };
    }

    // 2. Scoped Workspace / Agent / Browser Bearer Tokens (backward-compatible API & MCP access)
    const raw = extractBearerToken(request);
    if (!raw) throw makeError('Missing authorization token (Authorization: Bearer ...).', 'UNAUTHORIZED', 401);
    const parsed = parseScopedToken(raw);
    if (!parsed) throw makeError('Invalid token format.', 'UNAUTHORIZED', 401);
    if (expectedWorkspaceId && parsed.workspaceId !== expectedWorkspaceId.toLowerCase()) {
      throw makeError('This token does not belong to this workspace.', 'FORBIDDEN', 403);
    }

    const tokenHash = await sha256Hex(parsed.raw);

    if (parsed.kind === TOKEN_KINDS.USER) {
      const row = this._sqlOne(
        'SELECT id, name, email, role, token_prefix FROM members WHERE token_hash = ? AND revoked_at IS NULL',
        tokenHash
      );
      if (!row) throw makeError('Invalid or revoked member token.', 'UNAUTHORIZED', 401);
      return {
        kind: TOKEN_KINDS.USER,
        workspaceId: meta.id,
        principal: normalizePrincipal({
          agentId: row.id,
          name: row.name,
          role: row.role,
          source: 'cloud_member',
        }),
        member: row,
      };
    }

    if (parsed.kind === TOKEN_KINDS.AGENT) {
      const row = this._sqlOne(
        `SELECT id, name, role, capabilities_json, allowed_domains_json, token_prefix
         FROM agents WHERE token_hash = ? AND revoked_at IS NULL`,
        tokenHash
      );
      if (!row) throw makeError('Invalid or revoked agent token.', 'UNAUTHORIZED', 401);
      this.ctx.storage.sql.exec('UPDATE agents SET last_used_at = ? WHERE id = ?', new Date().toISOString(), row.id);
      return {
        kind: TOKEN_KINDS.AGENT,
        workspaceId: meta.id,
        principal: normalizePrincipal({
          agentId: row.id,
          name: row.name,
          role: row.role,
          capabilities: row.capabilities_json ? JSON.parse(row.capabilities_json) : null,
          allowedDomains: row.allowed_domains_json ? JSON.parse(row.allowed_domains_json) : null,
          source: 'cloud_mcp',
        }),
        agent: row,
      };
    }

    if (parsed.kind === TOKEN_KINDS.EXTENSION) {
      const row = this._sqlOne(
        'SELECT id, name, token_prefix FROM browsers WHERE token_hash = ? AND revoked_at IS NULL',
        tokenHash
      );
      if (!row) throw makeError('Invalid or revoked browser token.', 'UNAUTHORIZED', 401);
      this.ctx.storage.sql.exec('UPDATE browsers SET last_seen_at = ? WHERE id = ?', new Date().toISOString(), row.id);
      return {
        kind: TOKEN_KINDS.EXTENSION,
        workspaceId: meta.id,
        browser: row,
      };
    }

    throw makeError('Unsupported token type.', 'UNAUTHORIZED', 401);
  }

  _requireAdmin(auth) {
    if (auth.kind !== TOKEN_KINDS.USER && auth.kind !== TOKEN_KINDS.AGENT) {
      throw makeError('Admin account required (abb_usr_... token).', 'FORBIDDEN', 403);
    }
    if (![MEMBER_ROLES.OWNER, MEMBER_ROLES.ADMIN, AGENT_ROLES.ADMIN, AGENT_ROLES.OWNER].includes(auth.principal.role)) {
      const hint =
        auth.kind === TOKEN_KINDS.AGENT
          ? ' You are using an agent token (abb_agt_...); sign in with your Owner/Admin token (abb_usr_...).'
          : ' Sign in with an owner or admin account.';
      throw makeError(`Your current role ("${auth.principal.role}") does not have admin privileges.${hint}`, 'FORBIDDEN', 403);
    }
  }

  async _sendRpcToBrowser({ browserId, method, params, principal, timeoutMs = 45_000 }) {
    const connected = this._listConnectedBrowserSockets();
    if (connected.length === 0) {
      throw makeError(
        'No browser is connected to this workspace. Open the Browser Bridge extension and enable Cloud Relay.',
        'NO_BROWSER_CONNECTED',
        503
      );
    }
    const target = browserId
      ? connected.find((c) => c.browserId === browserId)
      : connected[0];
    if (!target) {
      throw makeError(`Browser "${browserId}" is not currently connected.`, 'BROWSER_OFFLINE', 404);
    }

    const reqId = crypto.randomUUID();
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpc.delete(reqId);
        reject(makeError(`Timed out (${Math.round(timeoutMs / 1000)}s) waiting for browser response.`, 'RPC_TIMEOUT', 504));
      }, timeoutMs);

      this.pendingRpc.set(reqId, { resolve, reject, timer, browserId: target.browserId });
      try {
        target.ws.send(
          JSON.stringify({
            type: 'rpc_request',
            id: reqId,
            method,
            params: {
              ...(params || {}),
              _principal: principal,
            },
          })
        );
      } catch (err) {
        clearTimeout(timer);
        this.pendingRpc.delete(reqId);
        reject(makeError(`Error sending RPC to browser: ${err.message}`, 'BROWSER_SEND_ERROR', 502));
      }
    });
  }

  async _dispatchAgentTool(toolName, args, auth) {
    const principal = auth.principal;
    const browserId = args?.browserId ? String(args.browserId) : '';

    if (toolName === 'browser_list_browsers') {
      const connected = this._listConnectedBrowserSockets();
      const rows = this._sqlAll('SELECT id, name, created_at, last_seen_at, device_meta_json FROM browsers WHERE revoked_at IS NULL ORDER BY created_at DESC');
      const connectedIds = new Set(connected.map((c) => c.browserId));
      const browsers = rows.map((r) => ({
        browserId: r.id,
        name: r.name,
        online: connectedIds.has(r.id),
        lastSeenAt: r.last_seen_at,
        device: this._decodeDeviceMeta(r.device_meta_json),
      }));
      this._recordAudit({ actor: principal, method: toolName, status: 'ok', detail: `${browsers.length} browsers (${connected.length} online)` });
      return {
        summary:
          browsers.length === 0
            ? 'No browsers paired to this workspace yet.'
            : browsers.map((b) => `- [${b.browserId}] ${b.name} (${b.online ? 'ONLINE' : 'offline'})`).join('\n'),
        data: { browsers, onlineCount: connected.length },
      };
    }

    // Edge-level RBAC check before touching the browser
    const rbac = authorizePrincipalAction({
      principal,
      method: toolName,
      params: args,
      targetLabel: args?.targetLabel || args?.value || '',
    });
    if (!rbac.allowed) {
      this._recordAudit({
        actor: principal,
        method: toolName,
        browserId,
        tabId: args?.tabId ?? null,
        status: 'denied_rbac',
        detail: rbac.reason,
      });
      throw makeError(rbac.reason, rbac.code, 403);
    }

    // Edge-level hard block for payment/account-deletion actions
    if (toolName === 'browser_act' && args?.value && BLOCKED_ACTION_TEXT_RE.test(String(args.value))) {
      const msg = 'Action permanently blocked by payment/account-deletion safety policy.';
      this._recordAudit({ actor: principal, method: toolName, browserId, tabId: args?.tabId ?? null, status: 'blocked', detail: msg });
      throw makeError(msg, 'ACTION_BLOCKED', 403);
    }

    if (toolName === 'browser_analyze_post_nuance') {
      let postText = String(args?.text || '').trim();
      let title = '';
      let url = '';
      if (!postText && args?.tabId) {
        const snap = await this._sendRpcToBrowser({
          browserId,
          method: 'browser_snapshot_a11y',
          params: { tabId: args.tabId, maxNodes: 180 },
          principal,
        });
        postText = extractTextFromSnapshot(snap);
        title = snap?.title || snap?.source?.title || '';
        url = snap?.url || snap?.source?.url || '';
      }
      if (!postText && !title) {
        throw makeError('Provide "text" or an allowlisted "tabId" with readable content.', 'INVALID_INPUT', 400);
      }
      const analysis = analyzeLocalPostNuance({ text: postText, title, url, tone: args?.tone || 'empathetic' });
      this._recordAudit({
        actor: principal,
        method: toolName,
        browserId,
        tabId: args?.tabId ?? null,
        domain: url ? normalizeDomainKey(url) || '' : '',
        status: 'ok',
        detail: 'read-only nuance analysis',
      });
      return {
        summary: `[NUANCE CHECK · READ-ONLY]\n• What is valid: ${analysis.whats_true}\n• Missing nuance: ${analysis.whats_missing}\n• Empathetic draft: ${analysis.empathetic_reply}`,
        data: analysis,
      };
    }

    const forwardParams = { ...args };
    delete forwardParams.browserId;

    try {
      const result = await this._sendRpcToBrowser({
        browserId,
        method: toolName,
        params: forwardParams,
        principal,
        timeoutMs:
          toolName === 'browser_request_human_step'
            ? Math.min(Number(args?.timeoutSec || 300) * 1000, 300_000)
            : toolName === 'browser_wait_for_media'
              ? Math.min(Number(args?.timeoutMs || 240_000) + 15_000, 300_000)
              : toolName === 'browser_upload_tab_media'
                ? 180_000
                : 60_000,
      });
      this._recordAudit({
        actor: principal,
        method: toolName,
        browserId,
        tabId: args?.tabId ?? null,
        domain: result?.hostname || result?.origin || '',
        status: 'ok',
        detail: args?.action ? `action=${args.action}` : 'ok',
      });
      return {
        summary:
          toolName === 'browser_list_tabs'
            ? (result?.tabs || []).map((t) => `- [tab ${t.tabId}] (${t.policyLevel}) ${t.title} — ${t.url}`).join('\n') || 'No allowlisted tabs open.'
            : JSON.stringify(result, null, 2),
        data: result,
      };
    } catch (err) {
      this._recordAudit({
        actor: principal,
        method: toolName,
        browserId,
        tabId: args?.tabId ?? null,
        status: 'error',
        detail: `[${err?.code || 'ERROR'}] ${err?.message || String(err)}`,
      });
      throw err;
    }
  }

  async _handleCreateWorkspace(request, workspaceId) {
    if (this._getMeta()) {
      return jsonRes({ ok: false, error: 'Workspace already exists.' }, 409);
    }
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const now = new Date().toISOString();
    const workspaceName = String(body.name || 'My Browser Workspace').trim().slice(0, 80) || 'My Browser Workspace';
    const ownerName = String(body.ownerName || 'Workspace Owner').trim().slice(0, 80) || 'Workspace Owner';
    const ownerEmail = String(body.ownerEmail || '').trim().slice(0, 120);
    const browserName = String(body.browserName || 'Primary Browser').trim().slice(0, 80) || 'Primary Browser';

    const ownerId = `usr_${randomHex(6)}`;
    const ownerToken = generateScopedToken(TOKEN_KINDS.USER, workspaceId);
    const ownerHash = await sha256Hex(ownerToken);

    const browserId = `brw_${randomHex(6)}`;
    const browserToken = generateScopedToken(TOKEN_KINDS.EXTENSION, workspaceId);
    const browserHash = await sha256Hex(browserToken);

    const defaultAgentId = `agt_${randomHex(6)}`;
    const defaultAgentToken = generateScopedToken(TOKEN_KINDS.AGENT, workspaceId);
    const defaultAgentHash = await sha256Hex(defaultAgentToken);

    this.ctx.storage.sql.exec(
      'INSERT INTO workspace_meta (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      workspaceId,
      workspaceName,
      now,
      now
    );
    this.ctx.storage.sql.exec(
      'INSERT INTO members (id, name, email, role, token_hash, token_prefix, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ownerId,
      ownerName,
      ownerEmail,
      MEMBER_ROLES.OWNER,
      ownerHash,
      parseScopedToken(ownerToken).prefix,
      now
    );
    this.ctx.storage.sql.exec(
      'INSERT INTO browsers (id, name, token_hash, token_prefix, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      browserId,
      browserName,
      browserHash,
      parseScopedToken(browserToken).prefix,
      ownerId,
      now
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO agents (id, name, role, capabilities_json, allowed_domains_json, token_hash, token_prefix, created_by, created_at)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?)`,
      defaultAgentId,
      'Default Viewer Key',
      AGENT_ROLES.VIEWER,
      defaultAgentHash,
      parseScopedToken(defaultAgentToken).prefix,
      ownerId,
      now
    );

    this._recordAudit({
      actor: { agentId: ownerId, name: ownerName, role: MEMBER_ROLES.OWNER },
      source: 'control_plane',
      method: 'workspace_created',
      browserId,
      status: 'ok',
      detail: `Created workspace "${workspaceName}"`,
    });

    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';

    return jsonRes(
      {
        ok: true,
        workspace: { id: workspaceId, name: workspaceName, createdAt: now },
        owner: { id: ownerId, name: ownerName, role: MEMBER_ROLES.OWNER, token: ownerToken },
        browser: {
          id: browserId,
          name: browserName,
          token: browserToken,
          wsUrl: `${wsProto}//${url.host}/ws/extension?token=${encodeURIComponent(browserToken)}`,
        },
        defaultAgent: {
          id: defaultAgentId,
          name: 'Default Viewer Key',
          role: AGENT_ROLES.VIEWER,
          token: defaultAgentToken,
        },
        endpoints: {
          mcpUrl: `${baseUrl}/mcp`,
          restRpcUrl: `${baseUrl}/api/v1/workspaces/${workspaceId}/rpc`,
          consoleUrl: `${baseUrl}/console`,
        },
      },
      201
    );
  }

  async _handleExtensionWebSocket(request, workspaceId) {
    let auth;
    try {
      auth = await this._authenticate(request, workspaceId);
      if (auth.kind !== TOKEN_KINDS.EXTENSION) {
        return jsonRes({ ok: false, error: 'A browser token (abb_ext_...) is required.' }, 403);
      }
    } catch (err) {
      return jsonRes({ ok: false, code: err.code || 'UNAUTHORIZED', error: err.message }, err.status || 401);
    }

    const upgrade = request.headers.get('Upgrade') || '';
    if (upgrade.toLowerCase() !== 'websocket') {
      return jsonRes({ ok: false, error: 'Expected WebSocket upgrade.' }, 426);
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Close any stale/previous WebSocket for this same browserId so RPCs never hit a zombie socket
    if (typeof this.ctx?.getWebSockets === 'function') {
      for (const oldWs of this.ctx.getWebSockets(`browser:${auth.browser.id}`)) {
        try {
          oldWs.close(1000, 'replaced_by_new_connection');
        } catch {
          // ignore
        }
      }
    }

    const url = new URL(request.url);
    const browserLabel = (url.searchParams.get('browserName') || auth.browser.name || 'Browser').slice(0, 80);
    const deviceMeta = this._parseDeviceMeta(url.searchParams.get('deviceMeta'), request.headers.get('User-Agent') || '');
    if (deviceMeta) {
      try {
        this.ctx.storage.sql.exec(
          'UPDATE browsers SET device_meta_json = ?, last_seen_at = ? WHERE id = ?',
          JSON.stringify(deviceMeta),
          new Date().toISOString(),
          auth.browser.id
        );
      } catch {
        // non-fatal
      }
    }
    const attachment = {
      browserId: auth.browser.id,
      browserName: browserLabel,
      workspaceId,
      device: deviceMeta,
      connectedAt: new Date().toISOString(),
    };

    if (typeof this.ctx?.acceptWebSocket === 'function') {
      this.ctx.acceptWebSocket(server, ['browser', `browser:${auth.browser.id}`]);
      if (typeof server.serializeAttachment === 'function') {
        server.serializeAttachment(attachment);
      } else {
        server.__abbAttachment = attachment;
      }
    } else {
      server.accept();
      server.__abbAttachment = attachment;
    }

    // Send initial hello + synced workspace policies
    const wsMeta = this._getMeta();
    server.send(
      JSON.stringify({
        type: 'relay_ready',
        workspaceId,
        workspaceName: wsMeta?.name || '',
        browserId: auth.browser.id,
        browserName: browserLabel,
        policies: this._getPoliciesMap(),
        serverTime: new Date().toISOString(),
      })
    );

    // Deduplicate routine reconnects so Activity Log stays clean and readable:
    // only record browser_connected when a browser connects for the first time or after >= 15 min idle.
    const recentConn = this._sqlOne(
      "SELECT ts FROM audit_events WHERE method = 'browser_connected' AND browser_id = ? ORDER BY id DESC LIMIT 1",
      auth.browser.id
    );
    const recentAgeMs = recentConn?.ts ? Date.now() - Date.parse(recentConn.ts) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(recentAgeMs) || recentAgeMs >= 15 * 60 * 1000) {
      this._recordAudit({
        actor: { agentId: auth.browser.id, name: browserLabel, role: 'browser' },
        source: 'extension_ws',
        method: 'browser_connected',
        browserId: auth.browser.id,
        status: 'ok',
        detail: 'WebSocket relay connected',
      });
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async _handleConsoleWebSocket(request, workspaceId) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return jsonRes({ ok: false, error: 'Expected WebSocket upgrade.' }, 426);
    }
    const auth = await this._authenticate(request, workspaceId);
    if (auth.kind === TOKEN_KINDS.EXTENSION) {
      return jsonRes({ ok: false, error: 'Extension tokens cannot subscribe to console events.' }, 403);
    }
    if (typeof WebSocketPair !== 'function') {
      return jsonRes({ ok: false, error: 'WebSocketPair is not available in this runtime.' }, 501);
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const attachment = { console: true, workspaceId, connectedAt: new Date().toISOString() };
    if (typeof this.ctx?.acceptWebSocket === 'function') {
      this.ctx.acceptWebSocket(server, ['console']);
      if (typeof server.serializeAttachment === 'function') server.serializeAttachment(attachment);
      else server.__abbAttachment = attachment;
    } else {
      server.accept();
      server.__abbAttachment = attachment;
    }
    server.send(JSON.stringify({ type: 'console_ready', workspaceId, serverTime: new Date().toISOString() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    let parsed;
    try {
      const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
      if (raw === 'ping') {
        ws.send('pong');
        return;
      }
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (parsed?.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      return;
    }

    if (parsed?.type === 'rpc_response' && parsed.id) {
      const waiter = this.pendingRpc.get(parsed.id);
      if (!waiter) return;
      clearTimeout(waiter.timer);
      this.pendingRpc.delete(parsed.id);
      if (parsed.ok) {
        waiter.resolve(parsed.result);
      } else {
        waiter.reject(makeError(parsed.error || 'Extension error', parsed.code || 'EXTENSION_ERROR', 400));
      }
    }
  }

  webSocketClose(ws) {
    const att = typeof ws?.deserializeAttachment === 'function' ? ws.deserializeAttachment() : ws?.__abbAttachment;
    if (!att?.browserId) return;
    for (const [id, waiter] of this.pendingRpc.entries()) {
      if (waiter.browserId === att.browserId) {
        clearTimeout(waiter.timer);
        this.pendingRpc.delete(id);
        waiter.reject(makeError('The browser closed the WebSocket connection.', 'BROWSER_DISCONNECTED', 503));
      }
    }
    this._broadcastConsoleEvent('browser_disconnected');
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: RELAY_CORS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const workspaceId = request.headers.get('X-Internal-Workspace-Id') || '';

    try {
      // Internal creation route
      if (pathname === '/_internal/create' && request.method === 'POST') {
        return await this._handleCreateWorkspace(request, workspaceId);
      }

      // Extension WebSocket relay route
      if (pathname === '/ws/extension' && request.method === 'GET') {
        return await this._handleExtensionWebSocket(request, workspaceId);
      }

      // Console live push event stream (Hibernatable WebSocket, 0 polling!)
      if (pathname === '/ws/console' && request.method === 'GET') {
        return await this._handleConsoleWebSocket(request, workspaceId);
      }

      // Remote MCP Streamable HTTP endpoint
      if (pathname === '/mcp' || /^\/api\/v1\/workspaces\/[^/]+\/mcp$/.test(pathname)) {
        if (request.method !== 'POST') {
          return jsonRes({ ok: false, error: 'Use POST with JSON-RPC 2.0 payload for MCP.' }, 405);
        }
        const auth = await this._authenticate(request, workspaceId);
        if (auth.kind === TOKEN_KINDS.EXTENSION) {
          return jsonRes({ ok: false, error: 'Extension tokens cannot call MCP tools.' }, 403);
        }
        const payload = await request.json();
        const mcpRes = await handleMcpJsonRpc(payload, {
          principal: auth.principal,
          workspaceId: auth.workspaceId,
          dispatchTool: (toolName, args) => this._dispatchAgentTool(toolName, args, auth),
        });
        if (mcpRes.status === 202 || mcpRes.body === null) {
          return new Response(null, { status: 202, headers: RELAY_CORS });
        }
        return jsonRes(mcpRes.body, mcpRes.status);
      }

      // Authenticated REST API routes
      const auth = await this._authenticate(request, workspaceId);

      // Overview
      if (/^\/api\/v1\/workspaces\/[^/]+\/overview$/.test(pathname) && request.method === 'GET') {
        if (auth.kind === TOKEN_KINDS.EXTENSION) {
          throw makeError(
            'Browser tokens (abb_ext_...) are for linking the extension, not signing into the Admin Console. Use your Owner/Admin token (abb_usr_...).',
            'FORBIDDEN',
            403
          );
        }
        const meta = this._getMeta();
        const members = this._sqlAll(
          'SELECT id, name, email, role, token_prefix, created_at, revoked_at FROM members ORDER BY created_at ASC'
        );
        const agents = this._sqlAll(
          `SELECT id, name, role, capabilities_json, allowed_domains_json, token_prefix, created_by, created_at, last_used_at, revoked_at
           FROM agents ORDER BY created_at DESC`
        ).map((a) => ({
          id: a.id,
          name: a.name,
          role: a.role,
          capabilities: a.capabilities_json ? JSON.parse(a.capabilities_json) : null,
          allowedDomains: a.allowed_domains_json ? JSON.parse(a.allowed_domains_json) : null,
          tokenPrefix: a.token_prefix,
          createdBy: a.created_by,
          createdAt: a.created_at,
          lastUsedAt: a.last_used_at,
          revokedAt: a.revoked_at,
        }));
        const connectedSet = new Set(this._listConnectedBrowserSockets().map((c) => c.browserId));
        const browsers = this._sqlAll(
          'SELECT id, name, token_prefix, created_by, created_at, last_seen_at, revoked_at, device_meta_json FROM browsers ORDER BY created_at DESC'
        ).map((b) => ({
          id: b.id,
          name: b.name,
          token_prefix: b.token_prefix,
          created_by: b.created_by,
          created_at: b.created_at,
          last_seen_at: b.last_seen_at,
          revoked_at: b.revoked_at,
          device: this._decodeDeviceMeta(b.device_meta_json),
          online: connectedSet.has(b.id) && !b.revoked_at,
        }));
        const audit = this._sqlAll('SELECT * FROM audit_events ORDER BY id DESC LIMIT 50');
        const auditCountRow = this._sqlOne('SELECT COUNT(*) AS total FROM audit_events');
        const auditTotal = Number(auditCountRow?.total ?? audit.length);
        const isAdmin = [MEMBER_ROLES.OWNER, MEMBER_ROLES.ADMIN, AGENT_ROLES.ADMIN, AGENT_ROLES.OWNER].includes(
          auth.principal.role
        );
        const canPairBrowser = [MEMBER_ROLES.OWNER, MEMBER_ROLES.ADMIN, MEMBER_ROLES.OPERATOR].includes(
          auth.principal.role
        );
        return jsonRes({
          ok: true,
          workspace: meta,
          viewer: auth.principal,
          viewerKind: auth.kind,
          permissions: { isAdmin, canPairBrowser },
          members,
          agents,
          browsers,
          policies: this._getPoliciesMap(),
          audit,
          auditTotal,
        });
      }

      // Rename / update workspace metadata
      if (/^\/api\/v1\/workspaces\/[^/]+$/.test(pathname) && request.method === 'PATCH') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const name = String(body.name || '').trim().slice(0, 80);
        if (!name) throw makeError('Workspace name cannot be empty.', 'INVALID_INPUT', 400);
        const now = new Date().toISOString();
        this.ctx.storage.sql.exec('UPDATE workspace_meta SET name = ?, updated_at = ?', name, now);
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'workspace_updated',
          status: 'ok',
          detail: `name="${name}"`,
        });
        return jsonRes({ ok: true, workspace: this._getMeta() });
      }

      // Add member / co-admin
      if (/^\/api\/v1\/workspaces\/[^/]+\/members$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json();
        const role = String(body.role || MEMBER_ROLES.ADMIN).toLowerCase();
        if (!Object.values(MEMBER_ROLES).includes(role)) {
          throw makeError(`Invalid member role: ${role}`, 'INVALID_ROLE', 400);
        }
        const id = `usr_${randomHex(6)}`;
        const name = String(body.name || 'Team Member').trim().slice(0, 80);
        const email = String(body.email || '').trim().slice(0, 120);
        const token = generateScopedToken(TOKEN_KINDS.USER, auth.workspaceId);
        const hash = await sha256Hex(token);
        const now = new Date().toISOString();
        this.ctx.storage.sql.exec(
          'INSERT INTO members (id, name, email, role, token_hash, token_prefix, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id,
          name,
          email,
          role,
          hash,
          parseScopedToken(token).prefix,
          now
        );
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'member_added',
          status: 'ok',
          detail: `${name} (${role})`,
        });
        return jsonRes({ ok: true, member: { id, name, email, role, token, createdAt: now } }, 201);
      }

      // Update / rotate / reactivate / revoke / delete member
      const memberMatch = /^\/api\/v1\/workspaces\/[^/]+\/members\/([^/]+)$/.exec(pathname);
      if (memberMatch && request.method === 'PATCH') {
        this._requireAdmin(auth);
        const memberId = memberMatch[1];
        const existing = this._sqlOne('SELECT * FROM members WHERE id = ?', memberId);
        if (!existing) throw makeError('Member not found.', 'NOT_FOUND', 404);
        const body = await request.json().catch(() => ({}));
        const nextName = body.name !== undefined ? String(body.name).trim().slice(0, 80) : existing.name;
        if (!nextName) throw makeError('Member name cannot be empty.', 'INVALID_INPUT', 400);
        const nextRole = body.role !== undefined ? String(body.role).toLowerCase() : existing.role;
        if (!Object.values(MEMBER_ROLES).includes(nextRole)) {
          throw makeError(`Invalid member role: ${nextRole}`, 'INVALID_ROLE', 400);
        }
        if (existing.role === MEMBER_ROLES.OWNER && nextRole !== MEMBER_ROLES.OWNER && !existing.revoked_at) {
          const otherOwners = this._sqlAll(
            'SELECT id FROM members WHERE role = ? AND revoked_at IS NULL AND id != ?',
            MEMBER_ROLES.OWNER,
            memberId
          );
          if (otherOwners.length === 0) {
            throw makeError('At least one active Owner must remain in the workspace.', 'LAST_OWNER', 400);
          }
        }
        const nextRevokedAt = body.reactivate === true || body.rotateToken === true ? null : existing.revoked_at;
        let newToken = null;
        let nextHash = existing.token_hash;
        let nextPrefix = existing.token_prefix;
        if (body.rotateToken === true) {
          newToken = generateScopedToken(TOKEN_KINDS.USER, auth.workspaceId);
          nextHash = await sha256Hex(newToken);
          nextPrefix = parseScopedToken(newToken).prefix;
        }
        this.ctx.storage.sql.exec(
          'UPDATE members SET name = ?, role = ?, token_hash = ?, token_prefix = ?, revoked_at = ? WHERE id = ?',
          nextName,
          nextRole,
          nextHash,
          nextPrefix,
          nextRevokedAt,
          memberId
        );
        const detail = `${nextName} (${nextRole})${body.rotateToken ? ' [token rotated]' : body.reactivate ? ' [reactivated]' : ''}`;
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'member_updated', status: 'ok', detail });
        const out = { id: memberId, name: nextName, role: nextRole, tokenPrefix: nextPrefix, revokedAt: nextRevokedAt };
        if (newToken) out.token = newToken;
        return jsonRes({ ok: true, member: out });
      }

      if (memberMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const memberId = memberMatch[1];
        if (memberId === auth.principal.agentId) {
          throw makeError('You cannot revoke or delete your own active token.', 'CANNOT_SELF_REVOKE', 400);
        }
        const existing = this._sqlOne('SELECT * FROM members WHERE id = ?', memberId);
        if (!existing) throw makeError('Member not found.', 'NOT_FOUND', 404);
        if (existing.role === MEMBER_ROLES.OWNER && !existing.revoked_at) {
          const otherOwners = this._sqlAll(
            'SELECT id FROM members WHERE role = ? AND revoked_at IS NULL AND id != ?',
            MEMBER_ROLES.OWNER,
            memberId
          );
          if (otherOwners.length === 0) {
            throw makeError('At least one active Owner must remain in the workspace.', 'LAST_OWNER', 400);
          }
        }
        const permanent = url.searchParams.get('permanent') === '1' || url.searchParams.get('permanent') === 'true';
        if (permanent) {
          this.ctx.storage.sql.exec('DELETE FROM members WHERE id = ?', memberId);
          this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'member_deleted', status: 'ok', detail: existing.name });
          return jsonRes({ ok: true, deletedId: memberId });
        }
        this.ctx.storage.sql.exec('UPDATE members SET revoked_at = ? WHERE id = ?', new Date().toISOString(), memberId);
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'member_revoked', status: 'ok', detail: existing.name });
        return jsonRes({ ok: true, revokedId: memberId });
      }

      // Provision scoped agent token
      if (/^\/api\/v1\/workspaces\/[^/]+\/agents$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json();
        const role = String(body.role || AGENT_ROLES.ANALYST).toLowerCase();
        if (!Object.values(AGENT_ROLES).includes(role)) {
          throw makeError(`Invalid agent role: ${role}`, 'INVALID_ROLE', 400);
        }
        const id = `agt_${randomHex(6)}`;
        const name = String(body.name || `Agent (${role})`).trim().slice(0, 80);
        const caps = Array.isArray(body.capabilities)
          ? body.capabilities.filter((c) => Object.values(CAPABILITIES).includes(c))
          : null;
        const allowedDomains = Array.isArray(body.allowedDomains)
          ? body.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
          : null;
        const token = generateScopedToken(TOKEN_KINDS.AGENT, auth.workspaceId);
        const hash = await sha256Hex(token);
        const now = new Date().toISOString();
        this.ctx.storage.sql.exec(
          `INSERT INTO agents (id, name, role, capabilities_json, allowed_domains_json, token_hash, token_prefix, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          name,
          role,
          caps && caps.length > 0 ? JSON.stringify(caps) : null,
          allowedDomains && allowedDomains.length > 0 ? JSON.stringify(allowedDomains) : null,
          hash,
          parseScopedToken(token).prefix,
          auth.principal.agentId,
          now
        );
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'agent_created',
          status: 'ok',
          detail: `${name} (${role})`,
        });
        const baseUrl = `${url.protocol}//${url.host}`;
        return jsonRes(
          {
            ok: true,
            agent: { id, name, role, capabilities: caps, allowedDomains, token, createdAt: now },
            mcpConfig: {
              url: `${baseUrl}/mcp`,
              headers: { Authorization: `Bearer ${token}` },
            },
          },
          201
        );
      }

      // Update / rotate / reactivate / revoke / delete agent
      const agentMatch = /^\/api\/v1\/workspaces\/[^/]+\/agents\/([^/]+)$/.exec(pathname);
      if (agentMatch && request.method === 'PATCH') {
        this._requireAdmin(auth);
        const agentId = agentMatch[1];
        const existing = this._sqlOne('SELECT * FROM agents WHERE id = ?', agentId);
        if (!existing) throw makeError('Agent not found.', 'NOT_FOUND', 404);
        const body = await request.json().catch(() => ({}));
        const nextName = body.name !== undefined ? String(body.name).trim().slice(0, 80) : existing.name;
        if (!nextName) throw makeError('Agent name cannot be empty.', 'INVALID_INPUT', 400);
        const nextRole = body.role !== undefined ? String(body.role).toLowerCase() : existing.role;
        if (!Object.values(AGENT_ROLES).includes(nextRole)) {
          throw makeError(`Invalid agent role: ${nextRole}`, 'INVALID_ROLE', 400);
        }
        let nextCapsJson = existing.capabilities_json;
        if (body.capabilities !== undefined) {
          const caps = Array.isArray(body.capabilities)
            ? body.capabilities.filter((c) => Object.values(CAPABILITIES).includes(c))
            : null;
          nextCapsJson = caps && caps.length > 0 ? JSON.stringify(caps) : null;
        }
        let nextDomainsJson = existing.allowed_domains_json;
        if (body.allowedDomains !== undefined) {
          const doms = Array.isArray(body.allowedDomains)
            ? body.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter((d) => d && d !== '*')
            : null;
          nextDomainsJson = doms && doms.length > 0 ? JSON.stringify(doms) : null;
        }
        const nextRevokedAt = body.reactivate === true || body.rotateToken === true ? null : existing.revoked_at;
        let newToken = null;
        let nextHash = existing.token_hash;
        let nextPrefix = existing.token_prefix;
        if (body.rotateToken === true) {
          newToken = generateScopedToken(TOKEN_KINDS.AGENT, auth.workspaceId);
          nextHash = await sha256Hex(newToken);
          nextPrefix = parseScopedToken(newToken).prefix;
        }
        this.ctx.storage.sql.exec(
          `UPDATE agents
           SET name = ?, role = ?, capabilities_json = ?, allowed_domains_json = ?, token_hash = ?, token_prefix = ?, revoked_at = ?
           WHERE id = ?`,
          nextName,
          nextRole,
          nextCapsJson,
          nextDomainsJson,
          nextHash,
          nextPrefix,
          nextRevokedAt,
          agentId
        );
        const domsOut = nextDomainsJson ? JSON.parse(nextDomainsJson) : null;
        const capsOut = nextCapsJson ? JSON.parse(nextCapsJson) : null;
        const detail = `${nextName} (${nextRole}, ${domsOut ? domsOut.join(',') : '*'})${body.rotateToken ? ' [token rotated]' : body.reactivate ? ' [reactivated]' : ''}`;
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'agent_updated', status: 'ok', detail });
        const agentOut = {
          id: agentId,
          name: nextName,
          role: nextRole,
          capabilities: capsOut,
          allowedDomains: domsOut,
          tokenPrefix: nextPrefix,
          revokedAt: nextRevokedAt,
        };
        const resPayload = { ok: true, agent: agentOut };
        if (newToken) {
          agentOut.token = newToken;
          resPayload.mcpConfig = {
            url: `${url.protocol}//${url.host}/mcp`,
            headers: { Authorization: `Bearer ${newToken}` },
          };
        }
        return jsonRes(resPayload);
      }

      if (agentMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const agentId = agentMatch[1];
        const existing = this._sqlOne('SELECT * FROM agents WHERE id = ?', agentId);
        if (!existing) throw makeError('Agent not found.', 'NOT_FOUND', 404);
        const permanent = url.searchParams.get('permanent') === '1' || url.searchParams.get('permanent') === 'true';
        if (permanent) {
          this.ctx.storage.sql.exec('DELETE FROM agents WHERE id = ?', agentId);
          this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'agent_deleted', status: 'ok', detail: existing.name });
          return jsonRes({ ok: true, deletedId: agentId });
        }
        this.ctx.storage.sql.exec('UPDATE agents SET revoked_at = ? WHERE id = ?', new Date().toISOString(), agentId);
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'agent_revoked', status: 'ok', detail: existing.name });
        return jsonRes({ ok: true, revokedId: agentId });
      }

      // Issue pairing token for another browser (accept both /browsers and /browsers/pairing)
      if (/^\/api\/v1\/workspaces\/[^/]+\/browsers(?:\/pairing)?$/.test(pathname) && request.method === 'POST') {
        if (![MEMBER_ROLES.OWNER, MEMBER_ROLES.ADMIN, MEMBER_ROLES.OPERATOR].includes(auth.principal.role)) {
          throw makeError(
            `Your current role ("${auth.principal.role}") cannot link browsers. Owner, admin, or operator role required (abb_usr_... token).`,
            'FORBIDDEN',
            403
          );
        }
        const body = await request.json().catch(() => ({}));
        const id = `brw_${randomHex(6)}`;
        const name = String(body.name || 'Connected Browser').trim().slice(0, 80);
        const token = generateScopedToken(TOKEN_KINDS.EXTENSION, auth.workspaceId);
        const hash = await sha256Hex(token);
        const now = new Date().toISOString();
        this.ctx.storage.sql.exec(
          'INSERT INTO browsers (id, name, token_hash, token_prefix, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          id,
          name,
          hash,
          parseScopedToken(token).prefix,
          auth.principal.agentId,
          now
        );
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'browser_paired',
          browserId: id,
          status: 'ok',
          detail: name,
        });
        const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
        return jsonRes(
          {
            ok: true,
            browser: {
              id,
              name,
              token,
              wsUrl: `${wsProto}//${url.host}/ws/extension?token=${encodeURIComponent(token)}`,
            },
          },
          201
        );
      }

      // Update / rotate / reactivate / revoke / delete browser
      const browserMatch = /^\/api\/v1\/workspaces\/[^/]+\/browsers\/([^/]+)$/.exec(pathname);
      if (browserMatch && request.method === 'PATCH') {
        this._requireAdmin(auth);
        const browserId = browserMatch[1];
        const existing = this._sqlOne('SELECT * FROM browsers WHERE id = ?', browserId);
        if (!existing) throw makeError('Browser not found.', 'NOT_FOUND', 404);
        const body = await request.json().catch(() => ({}));
        const nextName = body.name !== undefined ? String(body.name).trim().slice(0, 80) : existing.name;
        if (!nextName) throw makeError('Browser name cannot be empty.', 'INVALID_INPUT', 400);
        const nextRevokedAt = body.reactivate === true || body.rotateToken === true ? null : existing.revoked_at;
        let newToken = null;
        let nextHash = existing.token_hash;
        let nextPrefix = existing.token_prefix;
        if (body.rotateToken === true) {
          newToken = generateScopedToken(TOKEN_KINDS.EXTENSION, auth.workspaceId);
          nextHash = await sha256Hex(newToken);
          nextPrefix = parseScopedToken(newToken).prefix;
          if (typeof this.ctx?.getWebSockets === 'function') {
            for (const ws of this.ctx.getWebSockets(`browser:${browserId}`)) {
              try {
                ws.close(1008, 'browser_token_rotated');
              } catch {
                // ignore
              }
            }
          }
        }
        this.ctx.storage.sql.exec(
          'UPDATE browsers SET name = ?, token_hash = ?, token_prefix = ?, revoked_at = ? WHERE id = ?',
          nextName,
          nextHash,
          nextPrefix,
          nextRevokedAt,
          browserId
        );
        const detail = `${nextName}${body.rotateToken ? ' [token rotated]' : body.reactivate ? ' [reactivated]' : ''}`;
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'browser_updated', browserId, status: 'ok', detail });
        const browserOut = { id: browserId, name: nextName, tokenPrefix: nextPrefix, revokedAt: nextRevokedAt };
        if (newToken) {
          const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
          browserOut.token = newToken;
          browserOut.wsUrl = `${wsProto}//${url.host}/ws/extension?token=${encodeURIComponent(newToken)}`;
        }
        return jsonRes({ ok: true, browser: browserOut });
      }

      if (browserMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const browserId = browserMatch[1];
        const existing = this._sqlOne('SELECT * FROM browsers WHERE id = ?', browserId);
        if (!existing) throw makeError('Browser not found.', 'NOT_FOUND', 404);
        if (typeof this.ctx?.getWebSockets === 'function') {
          for (const ws of this.ctx.getWebSockets(`browser:${browserId}`)) {
            try {
              ws.close(1008, 'browser_revoked');
            } catch {
              // ignore
            }
          }
        }
        const permanent = url.searchParams.get('permanent') === '1' || url.searchParams.get('permanent') === 'true';
        if (permanent) {
          this.ctx.storage.sql.exec('DELETE FROM browsers WHERE id = ?', browserId);
          this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'browser_deleted', browserId, status: 'ok', detail: existing.name });
          return jsonRes({ ok: true, deletedId: browserId });
        }
        this.ctx.storage.sql.exec('UPDATE browsers SET revoked_at = ? WHERE id = ?', new Date().toISOString(), browserId);
        this._recordAudit({ actor: auth.principal, source: 'control_plane', method: 'browser_revoked', browserId, status: 'ok', detail: existing.name });
        return jsonRes({ ok: true, revokedId: browserId });
      }

      // Update workspace-wide policies (broadcasted live to connected extensions!)
      if (/^\/api\/v1\/workspaces\/[^/]+\/policies$/.test(pathname) && request.method === 'PUT') {
        this._requireAdmin(auth);
        const body = await request.json();
        const entries = body?.policies && typeof body.policies === 'object' ? body.policies : {};
        const now = new Date().toISOString();
        const updated = [];
        for (const [rawDomain, cfg] of Object.entries(entries)) {
          const host = normalizeDomainKey(rawDomain);
          if (!host) throw makeError(`Invalid domain: ${rawDomain}`, 'INVALID_DOMAIN', 400);
          const hard = isOriginBlocked(`https://${host}`);
          if (hard.blocked) throw makeError(hard.reason, 'ORIGIN_BLOCKED', 403);

          if (cfg === null || cfg?.remove === true) {
            this.ctx.storage.sql.exec('DELETE FROM policies WHERE domain = ?', host);
            updated.push(`${host}:removed`);
            continue;
          }
          const level = Object.values(RISK_LEVELS).includes(cfg?.level) ? cfg.level : RISK_LEVELS.CONFIRM;
          const enabled = cfg?.enabled === false ? 0 : 1;
          this.ctx.storage.sql.exec(
            `INSERT INTO policies (domain, enabled, level, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(domain) DO UPDATE SET enabled = excluded.enabled, level = excluded.level, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
            host,
            enabled,
            level,
            auth.principal.agentId,
            now
          );
          updated.push(`${host}:${enabled ? level : 'disabled'}`);
        }
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'policies_updated',
          status: 'ok',
          detail: updated.join(', '),
        });
        this._broadcastPoliciesToBrowsers();
        return jsonRes({ ok: true, policies: this._getPoliciesMap() });
      }

      // Upsert a single workspace domain policy via PUT /policies/:domain (used by extension abb_grant_app_access)
      const putSinglePolicy = /^\/api\/v1\/workspaces\/[^/]+\/policies\/([^/]+)$/.exec(pathname);
      if (putSinglePolicy && request.method === 'PUT') {
        this._requireAdmin(auth);
        const rawDomain = decodeURIComponent(putSinglePolicy[1]);
        const host = normalizeDomainKey(rawDomain);
        if (!host) throw makeError(`Invalid domain: ${rawDomain}`, 'INVALID_DOMAIN', 400);
        const hard = isOriginBlocked(`https://${host}`);
        if (hard.blocked) throw makeError(hard.reason, 'ORIGIN_BLOCKED', 403);
        const cfg = await request.json().catch(() => ({}));
        const level = Object.values(RISK_LEVELS).includes(cfg?.level) ? cfg.level : RISK_LEVELS.CONFIRM;
        const enabled = cfg?.enabled === false ? 0 : 1;
        const now = new Date().toISOString();
        this.ctx.storage.sql.exec(
          `INSERT INTO policies (domain, enabled, level, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(domain) DO UPDATE SET enabled = excluded.enabled, level = excluded.level, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          host,
          enabled,
          level,
          auth.principal.agentId,
          now
        );
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'policies_updated',
          domain: host,
          status: 'ok',
          detail: `${host}:${enabled ? level : 'disabled'}`,
        });
        this._broadcastPoliciesToBrowsers();
        return jsonRes({ ok: true, domain: host, policies: this._getPoliciesMap() });
      }

      // Delete a single workspace domain policy (broadcasted live to connected extensions)
      const delPolicy = /^\/api\/v1\/workspaces\/[^/]+\/policies\/([^/]+)$/.exec(pathname);
      if (delPolicy && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const rawDomain = decodeURIComponent(delPolicy[1]);
        const host = normalizeDomainKey(rawDomain);
        if (!host) throw makeError(`Invalid domain: ${rawDomain}`, 'INVALID_DOMAIN', 400);
        this.ctx.storage.sql.exec('DELETE FROM policies WHERE domain = ?', host);
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'policies_updated',
          domain: host,
          status: 'ok',
          detail: `${host}:removed`,
        });
        this._broadcastPoliciesToBrowsers();
        return jsonRes({ ok: true, removedDomain: host, policies: this._getPoliciesMap() });
      }

      // Audit log query (supports SQL WHERE search/filters, ORDER BY, and LIMIT/OFFSET pagination)
      if (/^\/api\/v1\/workspaces\/[^/]+\/audit$/.test(pathname) && request.method === 'GET') {
        const limit = Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get('limit') || 25))));
        const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset') || 0)));
        const search = String(url.searchParams.get('search') || '').trim().toLowerCase();
        const statusFilter = String(url.searchParams.get('status') || '').trim().toLowerCase();
        const roleFilter = String(url.searchParams.get('role') || '').trim().toLowerCase();
        const domainFilter = String(url.searchParams.get('domain') || '').trim().toLowerCase();
        const afterParam = String(url.searchParams.get('after') || '').trim();
        const beforeParam = String(url.searchParams.get('before') || '').trim();
        const lastMinutes = Math.max(0, Number(url.searchParams.get('lastMinutes') || 0));

        const whereParts = [];
        const params = [];
        if (search) {
          const like = `%${search}%`;
          whereParts.push('(LOWER(actor_name) LIKE ? OR LOWER(actor_role) LIKE ? OR LOWER(method) LIKE ? OR LOWER(domain) LIKE ? OR LOWER(status) LIKE ? OR LOWER(detail) LIKE ?)');
          params.push(like, like, like, like, like, like);
        }
        if (statusFilter === 'ok') {
          whereParts.push("LOWER(status) = 'ok'");
        } else if (statusFilter === 'error' || statusFilter === 'errors') {
          whereParts.push("LOWER(status) != 'ok'");
        } else if (statusFilter) {
          whereParts.push('LOWER(status) = ?');
          params.push(statusFilter);
        }
        if (roleFilter === 'viewer') {
          whereParts.push("LOWER(actor_role) IN ('viewer', 'analyst')");
        } else if (roleFilter) {
          whereParts.push('LOWER(actor_role) = ?');
          params.push(roleFilter);
        }
        if (domainFilter) {
          whereParts.push('LOWER(domain) LIKE ?');
          params.push(`%${domainFilter}%`);
        }
        if (lastMinutes > 0) {
          const cutoffIso = new Date(Date.now() - lastMinutes * 60_000).toISOString();
          whereParts.push('ts >= ?');
          params.push(cutoffIso);
        }
        if (afterParam) {
          whereParts.push('ts >= ?');
          params.push(afterParam);
        }
        if (beforeParam) {
          whereParts.push('ts <= ?');
          params.push(beforeParam);
        }

        const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';
        const SORT_COLUMNS = {
          ts: 'ts',
          time: 'ts',
          actor: 'actor_name',
          actor_name: 'actor_name',
          role: 'actor_role',
          actor_role: 'actor_role',
          method: 'method',
          domain: 'domain',
          status: 'status',
          id: 'id',
        };
        const sortCol = SORT_COLUMNS[String(url.searchParams.get('sortBy') || 'id').toLowerCase()] || 'id';
        const sortDir = String(url.searchParams.get('sortDir') || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

        const countRow = this._sqlOne(`SELECT COUNT(*) AS total FROM audit_events ${whereSql}`, ...params);
        const total = Number(countRow?.total ?? 0);
        const events = this._sqlAll(
          `SELECT * FROM audit_events ${whereSql} ORDER BY ${sortCol} ${sortDir}, id DESC LIMIT ? OFFSET ?`,
          ...params,
          limit,
          offset
        );
        return jsonRes({ ok: true, total, count: events.length, limit, offset, events });
      }

      // Direct REST RPC execution for any API agent
      if (/^\/api\/v1\/workspaces\/[^/]+\/rpc$/.test(pathname) && request.method === 'POST') {
        if (auth.kind === TOKEN_KINDS.EXTENSION) {
          throw makeError('Extension tokens cannot invoke REST RPC.', 'FORBIDDEN', 403);
        }
        const body = await request.json();
        const method = String(body?.method || '');
        const params = body?.params && typeof body.params === 'object' ? body.params : {};
        if (!method) throw makeError('Missing "method" field.', 'INVALID_INPUT', 400);
        const outcome = await this._dispatchAgentTool(method, params, auth);
        return jsonRes({ ok: true, result: outcome.data, summary: outcome.summary });
      }

      return jsonRes({ ok: false, error: 'Route not found in workspace relay.' }, 404);
    } catch (err) {
      return jsonRes(
        {
          ok: false,
          code: err?.code || 'ERROR',
          error: err?.message || String(err),
        },
        err?.status || 400
      );
    }
  }
}
