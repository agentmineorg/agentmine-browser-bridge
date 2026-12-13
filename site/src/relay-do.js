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

import {
  BUILTIN_TEMPLATES,
  ENGINE_LAYERS,
  FOLDER_ROLES,
  NODE_TYPES,
  OVERSIGHT_MODES,
  RULE_ACTIONS,
  applyTemplate,
  autoOrganizeGraph,
  canFolderMemberPerform,
  createFolder,
  createItem,
  createLink,
  createRule,
  ensureGraph,
  ensureStandardTree,
  getBacklinks,
  getFolderById,
  isSystemFolder,
  projectView,
  resolveProviderChain,
  resolveRuleSites,
  syncLegacyPoliciesIntoGraph,
} from '../../shared/bridge-graph.mjs';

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
        CREATE TABLE IF NOT EXISTS graph_state (
          key TEXT PRIMARY KEY,
          json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS provider_secrets (
          key_id TEXT PRIMARY KEY,
          folder_id TEXT NOT NULL,
          secret_enc TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS oauth_codes (
          code TEXT PRIMARY KEY,
          client_id TEXT NOT NULL,
          redirect_uri TEXT NOT NULL,
          code_challenge TEXT NOT NULL,
          scope TEXT NOT NULL,
          role TEXT NOT NULL,
          folder_id TEXT DEFAULT '',
          agent_token TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS telemetry_events (
          id TEXT PRIMARY KEY,
          ts TEXT NOT NULL,
          app TEXT NOT NULL,
          version TEXT NOT NULL,
          category TEXT NOT NULL,
          severity TEXT NOT NULL,
          message TEXT NOT NULL,
          target TEXT DEFAULT '',
          route TEXT DEFAULT '',
          platform TEXT DEFAULT '',
          meta_json TEXT DEFAULT '{}',
          resources_json TEXT DEFAULT '{}'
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

  _maskSecret(raw = '') {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (s.length <= 8) return `${s.slice(0, 2)}••••`;
    return `${s.slice(0, 4)}••••${s.slice(-4)}`;
  }

  async _deriveVaultKey() {
    const meta = this._getMeta();
    const seed = String(this.env?.BRIDGE_VAULT_SECRET || `bridge-do-vault:${meta?.id || 'default'}`);
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async _encryptSecret(plaintext) {
    const key = await this._deriveVaultKey();
    const iv = new Uint8Array(12);
    crypto.getRandomValues(iv);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(plaintext)));
    const combined = new Uint8Array(iv.length + ct.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(ct), iv.length);
    return btoa(String.fromCharCode(...combined));
  }

  async _decryptSecret(encoded) {
    const raw = Uint8Array.from(atob(String(encoded || '')), (c) => c.charCodeAt(0));
    if (raw.length < 13) return '';
    const iv = raw.slice(0, 12);
    const ct = raw.slice(12);
    const key = await this._deriveVaultKey();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  }

  _loadGraph() {
    const meta = this._getMeta();
    const row = this._sqlOne("SELECT json FROM graph_state WHERE key = 'main'");
    let parsed = null;
    if (row?.json) {
      try {
        parsed = JSON.parse(row.json);
      } catch {
        parsed = null;
      }
    }
    const graph = ensureGraph(parsed, meta?.name || 'Root', { standardTree: true });
    ensureStandardTree(graph);
    const policiesMap = this._getPoliciesMap();
    const policiesArr = Object.entries(policiesMap).map(([domain, val]) => ({
      domain,
      level: val?.level || 'confirm',
      enabled: val?.enabled !== false,
    }));
    syncLegacyPoliciesIntoGraph(graph, policiesArr);
    return graph;
  }

  _saveGraph(graph) {
    const now = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `INSERT INTO graph_state (key, json, updated_at) VALUES ('main', ?, ?)
       ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
      JSON.stringify(graph),
      now
    );
    if (typeof this._broadcastConsoleEvent === 'function') {
      this._broadcastConsoleEvent('graph_updated', { updatedAt: now });
    }
    return graph;
  }

  _syncGraphSitesToPolicies(graph, actorId = 'system') {
    const now = new Date().toISOString();
    const siteItems = graph.items.filter((it) => it.type === NODE_TYPES.SITE);
    let changed = false;
    for (const item of siteItems) {
      const host = normalizeDomainKey(item.meta?.domain || item.name);
      if (!host || isOriginBlocked(`https://${host}`)?.blocked) continue;
      const existing = this._sqlOne('SELECT domain FROM policies WHERE domain = ?', host);
      if (!existing) {
        const level = item.meta?.level === 'autonomous' ? RISK_LEVELS.AUTONOMOUS : RISK_LEVELS.CONFIRM;
        this.ctx.storage.sql.exec(
          `INSERT INTO policies (domain, enabled, level, updated_by, updated_at) VALUES (?, 1, ?, ?, ?)`,
          host,
          level,
          actorId,
          now
        );
        changed = true;
      }
    }
    for (const rule of graph.rules) {
      const domains = resolveRuleSites(graph, rule);
      for (const d of domains) {
        const host = normalizeDomainKey(d);
        if (!host || isOriginBlocked(`https://${host}`)?.blocked) continue;
        const existing = this._sqlOne('SELECT domain FROM policies WHERE domain = ?', host);
        if (!existing) {
          const level = rule.oversight === OVERSIGHT_MODES.AUTO ? RISK_LEVELS.AUTONOMOUS : RISK_LEVELS.CONFIRM;
          this.ctx.storage.sql.exec(
            `INSERT INTO policies (domain, enabled, level, updated_by, updated_at) VALUES (?, 1, ?, ?, ?)`,
            host,
            level,
            actorId,
            now
          );
          changed = true;
        }
      }
    }
    if (changed) {
      this._broadcastPoliciesToBrowsers();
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

      // Internal OAuth 2.1 PKCE code issuance & exchange (called by site/src/index.js OAuth endpoints)
      if (pathname === '/_internal/oauth/issue' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const role = Object.values(AGENT_ROLES).includes(body.role) ? body.role : AGENT_ROLES.OPERATOR;
        const allowedDomains = Array.isArray(body.allowedDomains) ? body.allowedDomains : null;
        const clientName = String(body.clientName || body.clientId || 'OAuth MCP Client').slice(0, 80);
        const now = new Date().toISOString();
        const agentId = `agt_${randomHex(6)}`;
        const rawToken = generateScopedToken(TOKEN_KINDS.AGENT, workspaceId);
        const tokenHash = await sha256Hex(rawToken);
        const parsed = parseScopedToken(rawToken);
        this.ctx.storage.sql.exec(
          `INSERT INTO agents (id, name, role, capabilities_json, allowed_domains_json, token_hash, token_prefix, created_by, created_at)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
          agentId,
          `${clientName} (OAuth)`,
          role,
          allowedDomains ? JSON.stringify(allowedDomains) : null,
          tokenHash,
          parsed.prefix,
          String(body.userId || 'oauth'),
          now
        );
        const code = `abb_code_${workspaceId}_${randomHex(16)}`;
        const expiresAt = Date.now() + 5 * 60_000;
        this.ctx.storage.sql.exec(
          `INSERT INTO oauth_codes (code, client_id, redirect_uri, code_challenge, scope, role, folder_id, agent_token, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          code,
          String(body.clientId || 'mcp-client'),
          String(body.redirectUri || ''),
          String(body.codeChallenge || ''),
          String(body.scope || 'mcp:tools'),
          role,
          String(body.folderId || ''),
          rawToken,
          expiresAt
        );
        this._recordAudit({
          actor: { agentId: String(body.userId || 'oauth'), name: clientName, role },
          source: 'oauth',
          method: 'oauth_code_issued',
          status: 'ok',
          detail: `client=${body.clientId} role=${role}`,
        });
        return jsonRes({ ok: true, code, expiresIn: 300, agentId });
      }

      if (pathname === '/_internal/oauth/exchange' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const code = String(body.code || '').trim();
        const codeVerifier = String(body.codeVerifier || '').trim();
        const redirectUri = String(body.redirectUri || '').trim();
        const row = this._sqlOne('SELECT * FROM oauth_codes WHERE code = ?', code);
        if (!row) throw makeError('Invalid or already used authorization code.', 'INVALID_GRANT', 400);
        this.ctx.storage.sql.exec('DELETE FROM oauth_codes WHERE code = ?', code);
        if (Date.now() > Number(row.expires_at)) {
          throw makeError('Authorization code expired.', 'INVALID_GRANT', 400);
        }
        if (row.redirect_uri && redirectUri && row.redirect_uri !== redirectUri) {
          throw makeError('Redirect URI mismatch.', 'INVALID_GRANT', 400);
        }
        if (row.code_challenge) {
          if (!codeVerifier) throw makeError('Missing PKCE code_verifier.', 'INVALID_GRANT', 400);
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
          const computed = btoa(String.fromCharCode(...new Uint8Array(digest)))
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/g, '');
          if (computed !== row.code_challenge) {
            throw makeError('PKCE code_verifier mismatch.', 'INVALID_GRANT', 400);
          }
        }
        return jsonRes({
          ok: true,
          access_token: row.agent_token,
          token_type: 'Bearer',
          scope: row.scope,
          workspace_id: workspaceId,
          role: row.role,
          folder_id: row.folder_id || undefined,
        });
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
        const graph = this._loadGraph();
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
          graph,
          templates: BUILTIN_TEMPLATES,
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

      // --- Bridge v3 Filesystem-Graph Control Plane ---
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph$/.test(pathname) && request.method === 'GET') {
        const graph = this._loadGraph();
        const viewMode = String(url.searchParams.get('view') || 'by_folder');
        return jsonRes({
          ok: true,
          graph,
          view: projectView(graph, viewMode),
          templates: BUILTIN_TEMPLATES,
        });
      }

      // Global Pause All toggle
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/pause-all$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        graph.globalPaused = typeof body.paused === 'boolean' ? body.paused : !graph.globalPaused;
        this._saveGraph(graph);
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'graph_pause_all',
          status: 'ok',
          detail: graph.globalPaused ? 'paused' : 'resumed',
        });
        return jsonRes({ ok: true, globalPaused: graph.globalPaused, graph });
      }

      // Folders: create or update
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/folders$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        let folder;
        if (body.id) {
          folder = getFolderById(graph, body.id);
          if (!folder) throw makeError('Folder not found.', 'NOT_FOUND', 404);
          if (body.name !== undefined) folder.name = String(body.name || '').trim().slice(0, 80) || folder.name;
          if (body.parentId !== undefined && !isSystemFolder(folder) && getFolderById(graph, body.parentId)) {
            folder.parentId = body.parentId;
          }
          if (typeof body.paused === 'boolean') folder.paused = body.paused;
          if (typeof body.shared === 'boolean') folder.shared = body.shared;
          if (body.defaultBrowserId !== undefined) folder.defaultBrowserId = String(body.defaultBrowserId || '');
          if (body.defaultTtlHours !== undefined) folder.defaultTtlHours = body.defaultTtlHours ? Number(body.defaultTtlHours) : null;
          folder.updatedAt = new Date().toISOString();
        } else {
          folder = createFolder(graph, body);
        }
        this._saveGraph(graph);
        return jsonRes({ ok: true, folder, graph }, body.id ? 200 : 201);
      }

      // Folder delete (with backlinks check)
      const delFolderMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/folders\/([^/]+)$/.exec(pathname);
      if (delFolderMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const folderId = decodeURIComponent(delFolderMatch[1]);
        const graph = this._loadGraph();
        const targetFolder = getFolderById(graph, folderId);
        if (folderId === graph.rootFolderId || isSystemFolder(targetFolder)) {
          throw makeError('Cannot delete a protected system folder.', 'SYSTEM_FOLDER_PROTECTED', 400);
        }
        const bl = getBacklinks(graph, folderId);
        if (bl.totalCount > 0 && url.searchParams.get('force') !== '1') {
          throw makeError(
            `This folder is referenced by ${bl.totalCount} active link(s)/rule(s). Pass force=1 to unlink and delete.`,
            'BACKLINKS_EXIST',
            409
          );
        }
        graph.folders = graph.folders.filter((f) => f.id !== folderId && f.parentId !== folderId);
        graph.items = graph.items.filter((it) => it.folderId !== folderId);
        graph.links = graph.links.filter((l) => l.folderId !== folderId && l.targetId !== folderId);
        graph.rules = graph.rules.filter((r) => r.folderId !== folderId);
        this.ctx.storage.sql.exec('DELETE FROM provider_secrets WHERE folder_id = ?', folderId);
        this._saveGraph(graph);
        return jsonRes({ ok: true, deletedFolderId: folderId, graph });
      }

      // Shared Folder members (Owner / Operator / Viewer meta-permissions)
      const folderMembersMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/folders\/([^/]+)\/members$/.exec(pathname);
      if (folderMembersMatch && request.method === 'POST') {
        this._requireAdmin(auth);
        const folderId = decodeURIComponent(folderMembersMatch[1]);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const folder = getFolderById(graph, folderId);
        if (!folder) throw makeError('Folder not found.', 'NOT_FOUND', 404);
        const role = Object.values(FOLDER_ROLES).includes(body.role) ? body.role : FOLDER_ROLES.OPERATOR;
        const name = String(body.name || body.email || '').trim().slice(0, 80);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
        if (!name) throw makeError('Member name or email is required.', 'INVALID_INPUT', 400);
        folder.shared = true;
        folder.members = Array.isArray(folder.members) ? folder.members : [];
        const existing = folder.members.find((m) => (email && m.email === email) || m.id === body.memberId);
        if (existing) {
          existing.role = role;
          existing.name = name;
        } else {
          folder.members.push({
            id: `fm_${randomHex(5)}`,
            name,
            email,
            role,
            addedAt: new Date().toISOString(),
          });
        }
        folder.updatedAt = new Date().toISOString();
        this._saveGraph(graph);
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'shared_folder_member_updated',
          status: 'ok',
          detail: `${folder.name}:${name}:${role}`,
        });
        return jsonRes({ ok: true, folder, graph }, 201);
      }

      const delMemberMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/folders\/([^/]+)\/members\/([^/]+)$/.exec(pathname);
      if (delMemberMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const folderId = decodeURIComponent(delMemberMatch[1]);
        const memberId = decodeURIComponent(delMemberMatch[2]);
        const graph = this._loadGraph();
        const folder = getFolderById(graph, folderId);
        if (!folder) throw makeError('Folder not found.', 'NOT_FOUND', 404);
        folder.members = (folder.members || []).filter((m) => m.id !== memberId);
        if (folder.members.length === 0) folder.shared = false;
        folder.updatedAt = new Date().toISOString();
        this._saveGraph(graph);
        return jsonRes({ ok: true, folder, graph });
      }

      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/organize$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const report = autoOrganizeGraph(graph, { pruneEmpty: Boolean(body.pruneEmpty) });
        this._saveGraph(graph);
        return jsonRes({ ok: true, report, graph });
      }

      // Items (Sites, Media Folders, Scripts, or Folder-Scoped Provider Keys with encrypted secret)
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/items$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const type = String(body.type || '').trim();
        if (type === NODE_TYPES.SITE) {
          const host = normalizeDomainKey(body.meta?.domain || body.name || '');
          if (!host) throw makeError('Valid domain is required.', 'INVALID_DOMAIN', 400);
          if (isOriginBlocked(`https://${host}`)?.blocked) {
            throw makeError(`Could not save "${host}": permanently blocked for security.`, 'HARD_BLOCKED', 403);
          }
        }
        const rawSecret = String(body.apiKey || body.meta?.apiKey || '').trim();
        const safeMeta = { ...(body.meta || {}) };
        delete safeMeta.apiKey;
        if (type === NODE_TYPES.KEY) {
          safeMeta.label = String(safeMeta.label || body.name || 'Provider Key').trim();
          safeMeta.provider = String(safeMeta.provider || 'openai').trim();
          safeMeta.apiUrl = String(safeMeta.apiUrl || '').trim();
          safeMeta.modelId = String(safeMeta.modelId || '').trim();
          safeMeta.layer = Object.values(ENGINE_LAYERS).includes(safeMeta.layer) ? safeMeta.layer : ENGINE_LAYERS.L3;
          if (rawSecret) {
            safeMeta.keyMasked = this._maskSecret(rawSecret);
            safeMeta.hasSecret = true;
          }
        }

        let item;
        if (body.id) {
          item = graph.items.find((it) => it.id === body.id);
          if (!item) throw makeError('Item not found.', 'NOT_FOUND', 404);
          if (body.name !== undefined) item.name = String(body.name || '').trim().slice(0, 120) || item.name;
          if (body.sortOrder !== undefined) item.sortOrder = Number(body.sortOrder);
          if (body.folderId && getFolderById(graph, body.folderId)) item.folderId = body.folderId;
          item.meta = { ...item.meta, ...safeMeta };
          item.updatedAt = new Date().toISOString();
        } else {
          item = createItem(graph, {
            folderId: body.folderId,
            type,
            name: body.name || safeMeta.label || safeMeta.domain || type,
            meta: safeMeta,
            sortOrder: body.sortOrder,
          });
        }

        if (type === NODE_TYPES.KEY && rawSecret) {
          const enc = await this._encryptSecret(rawSecret);
          this.ctx.storage.sql.exec(
            `INSERT INTO provider_secrets (key_id, folder_id, secret_enc, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(key_id) DO UPDATE SET folder_id = excluded.folder_id, secret_enc = excluded.secret_enc, updated_at = excluded.updated_at`,
            item.id,
            item.folderId,
            enc,
            new Date().toISOString()
          );
        }

        this._saveGraph(graph);
        if (type === NODE_TYPES.SITE) {
          this._syncGraphSitesToPolicies(graph, auth.principal.agentId);
        }
        return jsonRes({ ok: true, item, graph }, body.id ? 200 : 201);
      }

      const delItemMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/items\/([^/]+)$/.exec(pathname);
      if (delItemMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const itemId = decodeURIComponent(delItemMatch[1]);
        const graph = this._loadGraph();
        graph.items = graph.items.filter((it) => it.id !== itemId);
        graph.links = graph.links.filter((l) => l.targetId !== itemId);
        this.ctx.storage.sql.exec('DELETE FROM provider_secrets WHERE key_id = ?', itemId);
        this._saveGraph(graph);
        return jsonRes({ ok: true, deletedItemId: itemId, graph });
      }

      // Links (Pass-by-Reference with DAG cycle & Shared Boundary checks)
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/links$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const link = createLink(graph, body);
        this._saveGraph(graph);
        return jsonRes({ ok: true, link, graph }, 201);
      }

      const delLinkMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/links\/([^/]+)$/.exec(pathname);
      if (delLinkMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const linkId = decodeURIComponent(delLinkMatch[1]);
        const graph = this._loadGraph();
        graph.links = graph.links.filter((l) => l.id !== linkId);
        this._saveGraph(graph);
        return jsonRes({ ok: true, deletedLinkId: linkId, graph });
      }

      // Rules (Permission Sentences)
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/rules$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        let rule;
        if (body.id) {
          rule = graph.rules.find((r) => r.id === body.id);
          if (!rule) throw makeError('Rule not found.', 'NOT_FOUND', 404);
          if (body.folderId && getFolderById(graph, body.folderId)) rule.folderId = body.folderId;
          if (body.actorRef) rule.actorRef = body.actorRef;
          if (Array.isArray(body.actors) && body.actors.length) {
            rule.actors = body.actors;
            rule.actorRef = body.actors[0];
          }
          if (Object.values(RULE_ACTIONS).includes(body.action)) rule.action = body.action;
          if (Array.isArray(body.actions) && body.actions.length) rule.actions = body.actions;
          if (Object.values(OVERSIGHT_MODES).includes(body.oversight)) rule.oversight = body.oversight;
          if (body.executionStats && typeof body.executionStats === 'object') rule.executionStats = body.executionStats;
          if (Array.isArray(body.siteRefs)) rule.siteRefs = body.siteRefs;
          if (body.mediaRef !== undefined) rule.mediaRef = body.mediaRef;
          if (body.browserRef !== undefined) rule.browserRef = body.browserRef;
          if (body.scriptId !== undefined) rule.scriptId = body.scriptId;
          if (body.preferredLayer !== undefined) rule.preferredLayer = body.preferredLayer || null;
          if (body.preferredKeyId !== undefined) rule.preferredKeyId = body.preferredKeyId || null;
          if (body.expiresAt !== undefined) rule.expiresAt = body.expiresAt || null;
          if (typeof body.paused === 'boolean') rule.paused = body.paused;
          rule.updatedAt = new Date().toISOString();
        } else {
          rule = createRule(graph, body);
        }
        // Reject hard-blocked domains in rules
        for (const d of resolveRuleSites(graph, rule)) {
          if (isOriginBlocked(`https://${d}`)?.blocked) {
            throw makeError(`Could not save rule for "${d}": permanently blocked for security.`, 'HARD_BLOCKED', 403);
          }
        }
        this._saveGraph(graph);
        this._syncGraphSitesToPolicies(graph, auth.principal.agentId);
        return jsonRes({ ok: true, rule, graph }, body.id ? 200 : 201);
      }

      const delRuleMatch = /^\/api\/v1\/workspaces\/[^/]+\/graph\/rules\/([^/]+)$/.exec(pathname);
      if (delRuleMatch && request.method === 'DELETE') {
        this._requireAdmin(auth);
        const ruleId = decodeURIComponent(delRuleMatch[1]);
        const graph = this._loadGraph();
        graph.rules = graph.rules.filter((r) => r.id !== ruleId);
        this._saveGraph(graph);
        return jsonRes({ ok: true, deletedRuleId: ruleId, graph });
      }

      // Apply Starter Template (Pass-by-Value clone)
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/templates\/apply$/.test(pathname) && request.method === 'POST') {
        this._requireAdmin(auth);
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const applied = applyTemplate(graph, String(body.templateId || ''), {
          activeDomain: body.activeDomain || '',
          parentFolderId: body.parentFolderId || null,
          mediaLabel: body.mediaLabel || '',
        });
        this._saveGraph(graph);
        this._syncGraphSitesToPolicies(graph, auth.principal.agentId);
        this._recordAudit({
          actor: auth.principal,
          source: 'control_plane',
          method: 'template_applied',
          status: 'ok',
          detail: applied.template.id,
        });
        return jsonRes({ ok: true, applied, graph }, 201);
      }

      // Resolve Folder Provider Chain (inheritance + priority order, NEVER leaks raw API keys)
      if (/^\/api\/v1\/workspaces\/[^/]+\/graph\/resolve-providers$/.test(pathname) && request.method === 'GET') {
        const graph = this._loadGraph();
        const folderId = url.searchParams.get('folderId') || graph.rootFolderId;
        const preferredKeyId = url.searchParams.get('preferredKeyId') || null;
        const resolved = resolveProviderChain(graph, folderId, preferredKeyId);
        return jsonRes({ ok: true, resolved });
      }

      // Zero-Exposure Server-Side Provider Proxy (lets Shared Folder Operators invoke inherited keys without seeing raw secret!)
      if (/^\/api\/v1\/workspaces\/[^/]+\/assistant\/complete$/.test(pathname) && request.method === 'POST') {
        if (auth.kind === TOKEN_KINDS.EXTENSION) {
          throw makeError('Extension tokens cannot invoke assistant proxy.', 'FORBIDDEN', 403);
        }
        const body = await request.json().catch(() => ({}));
        const graph = this._loadGraph();
        const folderId = String(body.folderId || graph.rootFolderId);
        const preferredKeyId = body.preferredKeyId ? String(body.preferredKeyId) : null;
        const preferredLayer = body.preferredLayer ? String(body.preferredLayer) : null;
        const resolved = resolveProviderChain(graph, folderId, preferredKeyId);
        let chain = resolved.providers;
        if (preferredLayer) {
          const matching = chain.filter((p) => p.layer === preferredLayer);
          const rest = chain.filter((p) => p.layer !== preferredLayer);
          chain = [...matching, ...rest];
        }
        if (chain.length === 0) {
          throw makeError(
            'No Provider Keys configured in this folder or its parent folders. Add a Provider Key item first.',
            'NO_PROVIDER_KEY',
            400
          );
        }
        // Check Shared Folder Operator permission cleanly
        const role = auth.principal.role;
        if (!canFolderMemberPerform(role, 'use_inherited_key')) {
          throw makeError('Your role does not permit invoking folder provider keys.', 'FORBIDDEN', 403);
        }
        const errors = [];
        for (const prov of chain) {
          try {
            const secRow = this._sqlOne('SELECT secret_enc FROM provider_secrets WHERE key_id = ?', prov.id);
            const rawKey = secRow?.secret_enc ? await this._decryptSecret(secRow.secret_enc) : '';
            if (prov.requiresKey && !rawKey) {
              errors.push(`${prov.label}: missing secret`);
              continue;
            }
            const t0 = Date.now();
            const targetUrl = String(prov.apiUrl || '').replace(/\/$/, '');
            if (!targetUrl) {
              errors.push(`${prov.label}: missing apiUrl`);
              continue;
            }
            let res;
            if (prov.provider === 'gemini') {
              res = await fetch(`${targetUrl}/models/${encodeURIComponent(prov.modelId)}:generateContent?key=${encodeURIComponent(rawKey)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body.payload || {}),
              });
            } else if (prov.provider === 'anthropic') {
              res = await fetch(`${targetUrl}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-api-key': rawKey, 'anthropic-version': '2023-06-01' },
                body: JSON.stringify({ model: prov.modelId, ...(body.payload || {}) }),
              });
            } else {
              const headers = { 'Content-Type': 'application/json' };
              if (rawKey) headers.Authorization = `Bearer ${rawKey}`;
              res = await fetch(`${targetUrl}/chat/completions`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ model: prov.modelId, ...(body.payload || {}) }),
              });
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              errors.push(`${prov.label}: HTTP ${res.status}`);
              continue;
            }
            return jsonRes({
              ok: true,
              usedProvider: { id: prov.id, label: prov.label, modelId: prov.modelId, layer: prov.layer },
              latencyMs: Date.now() - t0,
              data,
            });
          } catch (err) {
            errors.push(`${prov.label}: ${err?.message || String(err)}`);
          }
        }
        throw makeError(`All folder providers failed: ${errors.join(' | ')}`, 'PROVIDER_CHAIN_FAILED', 502);
      }

      // Modular Telemetry Ingest & Read (bounded 200-row ring buffer, zero secrets/PII)
      if (/^\/api\/v1\/workspaces\/[^/]+\/telemetry$/.test(pathname) && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const incoming = Array.isArray(body.events) ? body.events.slice(0, 40) : [];
        const resourcesJson = JSON.stringify(body.resources && typeof body.resources === 'object' ? body.resources : {}).slice(0, 600);
        const appName = String(body.app || 'agentmine-browser-bridge').slice(0, 48);
        const appVer = String(body.version || '3.1.0').slice(0, 24);
        const plat = String(body.platform || '').slice(0, 64);
        const redact = (s, max = 260) =>
          String(s ?? '')
            .replace(/\babb_(?:usr|agt|ext)_[a-zA-Z0-9_-]{8,120}\b/g, '[REDACTED]')
            .replace(/\bam_ses_[a-zA-Z0-9._-]{8,160}\b/g, '[REDACTED]')
            .replace(/\bBearer\s+[a-zA-Z0-9._-]{8,200}\b/gi, '[REDACTED]')
            .replace(/\bsk-[a-zA-Z0-9_-]{16,120}\b/g, '[REDACTED]')
            .replace(/\bAIza[a-zA-Z0-9_-]{20,80}\b/g, '[REDACTED]')
            .replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, '[REDACTED]')
            .slice(0, max);

        let inserted = 0;
        for (const ev of incoming) {
          if (!ev || typeof ev !== 'object') continue;
          const id = redact(ev.id || `tel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, 64);
          const ts = redact(ev.ts || new Date().toISOString(), 40);
          const category = redact(ev.category || 'runtime_error', 40);
          const severity = ['info', 'warn', 'error', 'critical'].includes(ev.severity) ? ev.severity : 'warn';
          const message = redact(ev.message || '', 260);
          const target = redact(ev.target || '', 120);
          const route = redact(ev.route || '', 120);
          const evPlat = redact(ev.platform || plat, 64);
          const metaJson = redact(JSON.stringify(ev.meta && typeof ev.meta === 'object' ? ev.meta : {}), 500);
          this.ctx.storage.sql.exec(
            `INSERT OR REPLACE INTO telemetry_events (id, ts, app, version, category, severity, message, target, route, platform, meta_json, resources_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id, ts, appName, appVer, category, severity, message, target, route, evPlat, metaJson, resourcesJson
          );
          inserted += 1;
        }
        // Enforce bounded 200-row ring buffer in SQLite
        this.ctx.storage.sql.exec(
          `DELETE FROM telemetry_events WHERE id NOT IN (SELECT id FROM telemetry_events ORDER BY ts DESC LIMIT 200)`
        );
        return jsonRes({ ok: true, ingested: inserted });
      }

      if (/^\/api\/v1\/workspaces\/[^/]+\/telemetry$/.test(pathname) && request.method === 'GET') {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
        const rows = this._sqlAll('SELECT * FROM telemetry_events ORDER BY ts DESC LIMIT ?', limit).map((r) => ({
          id: r.id,
          ts: r.ts,
          app: r.app,
          version: r.version,
          category: r.category,
          severity: r.severity,
          message: r.message,
          target: r.target,
          route: r.route,
          platform: r.platform,
          meta: (() => { try { return JSON.parse(r.meta_json || '{}'); } catch { return {}; } })(),
          resources: (() => { try { return JSON.parse(r.resources_json || '{}'); } catch { return {}; } })(),
        }));
        return jsonRes({ ok: true, events: rows, total: rows.length });
      }

      if (/^\/api\/v1\/workspaces\/[^/]+\/telemetry$/.test(pathname) && request.method === 'DELETE') {
        this.ctx.storage.sql.exec('DELETE FROM telemetry_events');
        return jsonRes({ ok: true, cleared: true });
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
