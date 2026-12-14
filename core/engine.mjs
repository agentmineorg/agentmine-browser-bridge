/**
 * AgentMine Browser Bridge v4.0 — Pure Layer-1 ($0) Core Engine
 *
 * 4 Primitives: Folders, Users, Browsers, Permissions + N:M Direct Links + Activity Log.
 * Invariants:
 *  - Folder = Access Boundary (User + Browser + Permission in the same effective chain = authorized)
 *  - Downward Inheritance (child inherits ancestors; parent stays scoped to itself)
 *  - Cascading Pause (pausing a folder immediately halts it and all descendants)
 *  - Direct Links Only (every link points to a canonical entity, never to another link)
 *  - No Loops (a folder can never contain itself or any ancestor at any depth)
 *  - Permanent Hard Blocks (payments, banking, browser internals, secret fields)
 */

export const VALID_ACTIONS = ['read', 'interact', 'publish', 'manage'];
export const VALID_MODES = ['auto', 'ask', 'blocked'];
export const VALID_TARGET_TYPES = ['user', 'browser', 'permission', 'folder'];

const HARD_BLOCKED_HOST_PATTERNS = [
  /(^|\.)stripe\.com$/i,
  /(^|\.)paypal\.com$/i,
  /^pay\.google\.com$/i,
  /^payments\.google\.com$/i,
  /^checkout\./i,
  /(^|\.)chase\.com$/i,
  /(^|\.)bankofamerica\.com$/i,
  /(^|\.)wellsfargo\.com$/i,
  /(^|\.)citibank\.com$/i,
  /(^|\.)coinbase\.com$/i,
  /(^|\.)binance\.com$/i,
  /(^|\.)kraken\.com$/i,
  /^chromewebstore\.google\.com$/i,
];

const HARD_BLOCKED_PROTOCOLS = new Set(['chrome:', 'chrome-extension:', 'edge:', 'about:', 'file:', 'javascript:']);

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomToken(prefix, byteLen = 18) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

export function makeId(prefix) {
  return randomToken(prefix, 8);
}

export function normalizeDomain(input) {
  const raw = String(input || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === '*') return '*';
  try {
    const withProto = raw.includes('://') ? raw : `https://${raw}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  }
}

export function hostMatchesDomain(hostname, pattern) {
  const host = String(hostname || '').trim().toLowerCase();
  const pat = normalizeDomain(pattern);
  if (!host || !pat) return false;
  if (pat === '*') return true;
  return host === pat || host.endsWith(`.${pat}`);
}

export function checkHardBlock(urlStr) {
  if (!urlStr) return null;
  let parsed;
  try {
    parsed = new URL(urlStr.includes('://') ? urlStr : `https://${urlStr}`);
  } catch {
    return null;
  }
  if (HARD_BLOCKED_PROTOCOLS.has(parsed.protocol)) {
    return `Protocol "${parsed.protocol}" is permanently blocked.`;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'chrome.google.com' && parsed.pathname.startsWith('/webstore')) {
    return 'Chrome Web Store is permanently blocked.';
  }
  for (const re of HARD_BLOCKED_HOST_PATTERNS) {
    if (re.test(host)) {
      return `Domain "${host}" is permanently protected (payments, banking, or store).`;
    }
  }
  if (/\/(checkout|billing\/pay|wire-transfer|delete-account)/i.test(parsed.pathname)) {
    return `Path "${parsed.pathname}" is permanently protected.`;
  }
  return null;
}

export class BridgeCoreEngine {
  /**
   * @param {{ exec: (query: string, ...params: unknown[]) => { toArray(): Record<string, any>[] } }} sql
   */
  constructor(sql) {
    this.sql = sql;
    this.schemaReady = false;
  }

  ensureSchema() {
    if (this.schemaReady) return;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT,
        paused INTEGER NOT NULL DEFAULT 0,
        owner_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        key_hash TEXT NOT NULL DEFAULT '',
        key_prefix TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS browsers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        device TEXT NOT NULL DEFAULT 'Unknown Device',
        os TEXT NOT NULL DEFAULT 'Unknown OS',
        browser_name TEXT NOT NULL DEFAULT 'Browser',
        ext_version TEXT NOT NULL DEFAULT '4.0.0',
        token_hash TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'offline',
        last_seen_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        actions_json TEXT NOT NULL,
        domains_json TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'ask',
        expires_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS folder_links (
        id TEXT PRIMARY KEY,
        folder_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(folder_id, target_type, target_id)
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        caller_id TEXT NOT NULL DEFAULT '',
        caller_name TEXT NOT NULL DEFAULT '',
        folder_id TEXT NOT NULL DEFAULT 'root',
        browser_id TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        target_url TEXT NOT NULL DEFAULT '',
        outcome TEXT NOT NULL,
        code TEXT NOT NULL DEFAULT '',
        latency_ms INTEGER NOT NULL DEFAULT 0,
        detail TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_folder_links_folder ON folder_links(folder_id);
      CREATE INDEX IF NOT EXISTS idx_folder_links_target ON folder_links(target_type, target_id);
      CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_log(timestamp DESC);
    `);
    this.schemaReady = true;
  }

  ensureRoot({ ownerId = 'owner', ownerName = 'Owner', ownerEmail = '' } = {}) {
    this.ensureSchema();
    const now = new Date().toISOString();
    const root = this.sql.exec('SELECT * FROM folders WHERE id = ?', 'root').toArray()[0];
    if (!root) {
      this.sql.exec(
        'INSERT INTO folders (id, name, parent_id, paused, owner_id, created_at, updated_at) VALUES (?, ?, NULL, 0, ?, ?, ?)',
        'root',
        '/',
        ownerId,
        now,
        now,
      );
    }

    const existingOwner = this.sql.exec('SELECT * FROM users WHERE id = ?', ownerId).toArray()[0];
    if (!existingOwner) {
      this.sql.exec(
        `INSERT INTO users (id, kind, name, email, key_hash, key_prefix, status, created_at, updated_at)
         VALUES (?, 'human', ?, ?, '', '', 'active', ?, ?)`,
        ownerId,
        ownerName || 'Owner',
        ownerEmail || '',
        now,
        now,
      );
      this.sql.exec(
        `INSERT OR IGNORE INTO folder_links (id, folder_id, target_type, target_id, created_at)
         VALUES (?, 'root', 'user', ?, ?)`,
        makeId('lnk'),
        ownerId,
        now,
      );
    }
    return this.getFolder('root');
  }

  // ---------- Helpers ----------

  getFolder(id) {
    this.ensureSchema();
    const r = this.sql.exec('SELECT * FROM folders WHERE id = ?', id).toArray()[0];
    return r ? this._mapFolder(r) : null;
  }

  _mapFolder(r) {
    return {
      id: r.id,
      name: r.name,
      parentId: r.parent_id || null,
      paused: Boolean(r.paused),
      ownerId: r.owner_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  _mapUser(r) {
    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      email: r.email || '',
      keyPrefix: r.key_prefix || '',
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  _mapBrowser(r) {
    return {
      id: r.id,
      name: r.name,
      device: r.device,
      os: r.os,
      browserName: r.browser_name,
      extVersion: r.ext_version,
      status: r.status,
      lastSeenAt: r.last_seen_at || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  _mapPermission(r) {
    return {
      id: r.id,
      name: r.name,
      actions: JSON.parse(r.actions_json || '[]'),
      domains: JSON.parse(r.domains_json || '[]'),
      mode: r.mode,
      expiresAt: r.expires_at || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  _mapActivity(r) {
    return {
      id: r.id,
      timestamp: r.timestamp,
      callerId: r.caller_id,
      callerName: r.caller_name,
      folderId: r.folder_id,
      browserId: r.browser_id,
      action: r.action,
      targetUrl: r.target_url,
      outcome: r.outcome,
      code: r.code,
      latencyMs: Number(r.latency_ms || 0),
      detail: r.detail,
    };
  }

  /**
   * Computes ordered ancestor chain from root -> ... -> folderId.
   * Guards against corrupted cycles defensively.
   */
  getAncestorChain(folderId = 'root') {
    this.ensureSchema();
    const chain = [];
    const seen = new Set();
    let curId = folderId || 'root';
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      const row = this.sql.exec('SELECT * FROM folders WHERE id = ?', curId).toArray()[0];
      if (!row) break;
      chain.unshift(this._mapFolder(row));
      curId = row.parent_id;
    }
    return chain;
  }

  getFolderPath(folderId = 'root') {
    const chain = this.getAncestorChain(folderId);
    if (chain.length === 0) return '/';
    const parts = chain.filter((f) => f.id !== 'root').map((f) => f.name);
    return parts.length === 0 ? '/' : `/${parts.join('/')}`;
  }

  /**
   * No-Loops invariant: returns true if `candidateChildId` can reach `targetParentId`
   * via parent_id or folder_links(target_type='folder').
   * Prevents putting a folder inside itself or any of its descendants.
   */
  wouldCreateFolderLoop(folderToPlaceId, destinationParentId) {
    if (!folderToPlaceId || !destinationParentId) return false;
    if (folderToPlaceId === destinationParentId) return true;

    // Walk UP all ancestors of destinationParentId (both canonical parent_id and folder_links parents)
    const visited = new Set();
    const queue = [destinationParentId];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur === folderToPlaceId) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);

      const row = this.sql.exec('SELECT parent_id FROM folders WHERE id = ?', cur).toArray()[0];
      if (row?.parent_id && !visited.has(row.parent_id)) {
        queue.push(row.parent_id);
      }
      const linkParents = this.sql
        .exec("SELECT folder_id FROM folder_links WHERE target_type = 'folder' AND target_id = ?", cur)
        .toArray();
      for (const lp of linkParents) {
        if (lp.folder_id && !visited.has(lp.folder_id)) queue.push(lp.folder_id);
      }
    }
    return false;
  }

  getBacklinks(targetType, targetId) {
    this.ensureSchema();
    const rows = this.sql
      .exec(
        `SELECT f.id, f.name FROM folder_links fl
         JOIN folders f ON f.id = fl.folder_id
         WHERE fl.target_type = ? AND fl.target_id = ?
         ORDER BY f.name ASC`,
        targetType,
        targetId,
      )
      .toArray();
    return rows.map((r) => ({ folderId: r.id, name: r.name, path: this.getFolderPath(r.id) }));
  }

  entityExists(targetType, targetId) {
    const tableMap = {
      folder: 'folders',
      user: 'users',
      browser: 'browsers',
      permission: 'permissions',
    };
    const tbl = tableMap[targetType];
    if (!tbl) return false;
    return this.sql.exec(`SELECT id FROM ${tbl} WHERE id = ?`, targetId).toArray().length > 0;
  }

  // ---------- Folders CRUD & Links ----------

  createFolder({ name, parentId = 'root', ownerId = 'owner' }) {
    this.ensureSchema();
    const cleanName = String(name || '').trim().replace(/^\/+|\/+$/g, '').slice(0, 64);
    if (!cleanName) throw new Error('Folder name is required.');
    const parent = this.getFolder(parentId || 'root');
    if (!parent) throw new Error('Parent folder not found.');

    const id = makeId('fld');
    const now = new Date().toISOString();
    this.sql.exec(
      'INSERT INTO folders (id, name, parent_id, paused, owner_id, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?)',
      id,
      cleanName,
      parent.id,
      ownerId,
      now,
      now,
    );
    return { ...this.getFolder(id), path: this.getFolderPath(id) };
  }

  updateFolder(id, { name, parentId, paused }) {
    this.ensureSchema();
    const existing = this.getFolder(id);
    if (!existing) throw new Error('Folder not found.');

    let nextName = existing.name;
    if (name !== undefined && id !== 'root') {
      const clean = String(name).trim().replace(/^\/+|\/+$/g, '').slice(0, 64);
      if (!clean) throw new Error('Folder name cannot be empty.');
      nextName = clean;
    }

    let nextParent = existing.parentId;
    if (parentId !== undefined && id !== 'root' && parentId !== existing.parentId) {
      if (!this.getFolder(parentId)) throw new Error('Destination parent folder not found.');
      if (this.wouldCreateFolderLoop(id, parentId)) {
        const err = new Error('No Loops: a folder cannot be moved into itself or its own subfolder.');
        err.code = 'FOLDER_LOOP';
        throw err;
      }
      nextParent = parentId;
    }

    const nextPaused = paused !== undefined ? (paused ? 1 : 0) : existing.paused ? 1 : 0;
    const now = new Date().toISOString();
    this.sql.exec(
      'UPDATE folders SET name = ?, parent_id = ?, paused = ?, updated_at = ? WHERE id = ?',
      nextName,
      nextParent,
      nextPaused,
      now,
      id,
    );
    return { ...this.getFolder(id), path: this.getFolderPath(id) };
  }

  deleteFolder(id) {
    this.ensureSchema();
    if (id === 'root') throw new Error('Root folder "/" cannot be deleted.');
    const existing = this.getFolder(id);
    if (!existing) throw new Error('Folder not found.');

    // Reparent direct children to deleted folder's parent so nothing is orphaned
    this.sql.exec(
      'UPDATE folders SET parent_id = ?, updated_at = ? WHERE parent_id = ?',
      existing.parentId || 'root',
      new Date().toISOString(),
      id,
    );
    this.sql.exec('DELETE FROM folder_links WHERE folder_id = ?', id);
    this.sql.exec("DELETE FROM folder_links WHERE target_type = 'folder' AND target_id = ?", id);
    this.sql.exec('DELETE FROM folders WHERE id = ?', id);
    return { deleted: true, id };
  }

  linkItem(folderId, targetType, targetId) {
    this.ensureSchema();
    if (!VALID_TARGET_TYPES.includes(targetType)) throw new Error('Invalid target type.');
    if (!this.getFolder(folderId)) throw new Error('Folder not found.');
    if (!this.entityExists(targetType, targetId)) throw new Error(`Target ${targetType} not found.`);

    if (targetType === 'folder' && this.wouldCreateFolderLoop(targetId, folderId)) {
      const err = new Error('No Loops: a folder cannot contain itself or any ancestor.');
      err.code = 'FOLDER_LOOP';
      throw err;
    }

    const now = new Date().toISOString();
    this.sql.exec(
      'INSERT OR IGNORE INTO folder_links (id, folder_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)',
      makeId('lnk'),
      folderId,
      targetType,
      targetId,
      now,
    );
    return { ok: true, folderId, targetType, targetId };
  }

  unlinkItem(folderId, targetType, targetId) {
    this.ensureSchema();
    this.sql.exec(
      'DELETE FROM folder_links WHERE folder_id = ? AND target_type = ? AND target_id = ?',
      folderId,
      targetType,
      targetId,
    );
    return { ok: true, unlinked: true, folderId, targetType, targetId };
  }

  // ---------- Users (Humans + API Keys Unified) ----------

  async createUser({ kind = 'api_key', name, email = '', folderId = 'root', tenantPrefix = 'am' }) {
    this.ensureSchema();
    const cleanKind = kind === 'human' ? 'human' : 'api_key';
    const cleanName = String(name || '').trim().slice(0, 64);
    if (!cleanName) throw new Error('User name is required.');

    const id = makeId('usr');
    const now = new Date().toISOString();
    let rawApiKey = '';
    let keyHash = '';
    let keyPrefix = '';

    if (cleanKind === 'api_key') {
      rawApiKey = randomToken(`amk_${tenantPrefix}`, 18);
      keyHash = await sha256Hex(rawApiKey);
      keyPrefix = `${rawApiKey.slice(0, 14)}...`;
    }

    this.sql.exec(
      `INSERT INTO users (id, kind, name, email, key_hash, key_prefix, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      id,
      cleanKind,
      cleanName,
      String(email || '').trim().toLowerCase().slice(0, 120),
      keyHash,
      keyPrefix,
      now,
      now,
    );

    if (folderId && this.getFolder(folderId)) {
      this.linkItem(folderId, 'user', id);
    }
    const mapped = this._mapUser(this.sql.exec('SELECT * FROM users WHERE id = ?', id).toArray()[0]);
    return { ...mapped, apiKey: rawApiKey || undefined, backlinks: this.getBacklinks('user', id) };
  }

  updateUser(id, { name, email, status }) {
    this.ensureSchema();
    const row = this.sql.exec('SELECT * FROM users WHERE id = ?', id).toArray()[0];
    if (!row) throw new Error('User not found.');
    const nextName = name !== undefined ? String(name).trim().slice(0, 64) || row.name : row.name;
    const nextEmail = email !== undefined ? String(email).trim().toLowerCase().slice(0, 120) : row.email;
    const nextStatus = status === 'revoked' ? 'revoked' : status === 'active' ? 'active' : row.status;
    this.sql.exec(
      'UPDATE users SET name = ?, email = ?, status = ?, updated_at = ? WHERE id = ?',
      nextName,
      nextEmail,
      nextStatus,
      new Date().toISOString(),
      id,
    );
    const mapped = this._mapUser(this.sql.exec('SELECT * FROM users WHERE id = ?', id).toArray()[0]);
    return { ...mapped, backlinks: this.getBacklinks('user', id) };
  }

  deleteUser(id) {
    this.ensureSchema();
    const backlinks = this.getBacklinks('user', id);
    this.sql.exec("DELETE FROM folder_links WHERE target_type = 'user' AND target_id = ?", id);
    this.sql.exec('DELETE FROM users WHERE id = ?', id);
    return { deleted: true, id, removedFromFolders: backlinks.length };
  }

  async resolveUserByApiKey(rawKey) {
    this.ensureSchema();
    const hash = await sha256Hex(rawKey);
    const row = this.sql.exec("SELECT * FROM users WHERE key_hash = ? AND key_hash != ''", hash).toArray()[0];
    return row ? this._mapUser(row) : null;
  }

  // ---------- Browsers ----------

  async registerBrowser({
    id,
    name,
    device = 'Unknown Device',
    os = 'Unknown OS',
    browserName = 'Chrome',
    extVersion = '4.0.0',
    folderId = 'root',
    tenantPrefix = 'am',
  }) {
    this.ensureSchema();
    const browserId = String(id || '').trim() || makeId('brw');
    const now = new Date().toISOString();
    const cleanName = String(name || `${browserName} on ${device}`).trim().slice(0, 80);

    const existing = this.sql.exec('SELECT * FROM browsers WHERE id = ?', browserId).toArray()[0];
    const rawBrowserToken = randomToken(`amb_${tenantPrefix}`, 18);
    const tokenHash = await sha256Hex(rawBrowserToken);

    if (existing) {
      this.sql.exec(
        `UPDATE browsers
         SET name = ?, device = ?, os = ?, browser_name = ?, ext_version = ?, token_hash = ?, status = 'online', last_seen_at = ?, updated_at = ?
         WHERE id = ?`,
        cleanName,
        String(device).slice(0, 64),
        String(os).slice(0, 48),
        String(browserName).slice(0, 48),
        String(extVersion).slice(0, 24),
        tokenHash,
        now,
        now,
        browserId,
      );
    } else {
      this.sql.exec(
        `INSERT INTO browsers (id, name, device, os, browser_name, ext_version, token_hash, status, last_seen_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'online', ?, ?, ?)`,
        browserId,
        cleanName,
        String(device).slice(0, 64),
        String(os).slice(0, 48),
        String(browserName).slice(0, 48),
        String(extVersion).slice(0, 24),
        tokenHash,
        now,
        now,
        now,
      );
    }

    if (folderId && this.getFolder(folderId)) {
      this.linkItem(folderId, 'browser', browserId);
    }
    const mapped = this._mapBrowser(this.sql.exec('SELECT * FROM browsers WHERE id = ?', browserId).toArray()[0]);
    return { ...mapped, browserToken: rawBrowserToken, backlinks: this.getBacklinks('browser', browserId) };
  }

  updateBrowser(id, { name, device, os, browserName, status, extVersion }) {
    this.ensureSchema();
    const row = this.sql.exec('SELECT * FROM browsers WHERE id = ?', id).toArray()[0];
    if (!row) throw new Error('Browser not found.');
    const now = new Date().toISOString();
    this.sql.exec(
      `UPDATE browsers SET name = ?, device = ?, os = ?, browser_name = ?, ext_version = ?, status = ?, last_seen_at = ?, updated_at = ? WHERE id = ?`,
      name !== undefined ? String(name).trim().slice(0, 80) || row.name : row.name,
      device !== undefined ? String(device).trim().slice(0, 64) : row.device,
      os !== undefined ? String(os).trim().slice(0, 48) : row.os,
      browserName !== undefined ? String(browserName).trim().slice(0, 48) : row.browser_name,
      extVersion !== undefined ? String(extVersion).trim().slice(0, 24) : row.ext_version,
      status === 'online' || status === 'offline' ? status : row.status,
      status === 'online' ? now : row.last_seen_at,
      now,
      id,
    );
    const mapped = this._mapBrowser(this.sql.exec('SELECT * FROM browsers WHERE id = ?', id).toArray()[0]);
    return { ...mapped, backlinks: this.getBacklinks('browser', id) };
  }

  deleteBrowser(id) {
    this.ensureSchema();
    const backlinks = this.getBacklinks('browser', id);
    this.sql.exec("DELETE FROM folder_links WHERE target_type = 'browser' AND target_id = ?", id);
    this.sql.exec('DELETE FROM browsers WHERE id = ?', id);
    return { deleted: true, id, removedFromFolders: backlinks.length };
  }

  async resolveBrowserByToken(rawToken) {
    this.ensureSchema();
    const hash = await sha256Hex(rawToken);
    const row = this.sql.exec("SELECT * FROM browsers WHERE token_hash = ? AND token_hash != ''", hash).toArray()[0];
    return row ? this._mapBrowser(row) : null;
  }

  // ---------- Permissions ----------

  createPermission({ name, actions = ['read'], domains = ['*'], mode = 'ask', expiresAt = '', folderId = 'root' }) {
    this.ensureSchema();
    const cleanActions = (Array.isArray(actions) ? actions : [actions])
      .map((a) => String(a).trim().toLowerCase())
      .filter((a) => VALID_ACTIONS.includes(a));
    if (cleanActions.length === 0) throw new Error('Select at least one valid action (read, interact, publish, manage).');

    const cleanDomains = (Array.isArray(domains) ? domains : String(domains || '').split(','))
      .map((d) => normalizeDomain(d))
      .filter(Boolean);
    if (cleanDomains.length === 0) throw new Error('Specify at least one domain (or * for all sites).');

    const cleanMode = VALID_MODES.includes(mode) ? mode : 'ask';
    const cleanName =
      String(name || '').trim().slice(0, 80) ||
      `${cleanActions.join('+')} on ${cleanDomains.slice(0, 2).join(', ')}`;

    const id = makeId('prm');
    const now = new Date().toISOString();
    this.sql.exec(
      `INSERT INTO permissions (id, name, actions_json, domains_json, mode, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      cleanName,
      JSON.stringify(Array.from(new Set(cleanActions))),
      JSON.stringify(Array.from(new Set(cleanDomains))),
      cleanMode,
      String(expiresAt || '').trim(),
      now,
      now,
    );

    if (folderId && this.getFolder(folderId)) {
      this.linkItem(folderId, 'permission', id);
    }
    const mapped = this._mapPermission(this.sql.exec('SELECT * FROM permissions WHERE id = ?', id).toArray()[0]);
    return { ...mapped, backlinks: this.getBacklinks('permission', id) };
  }

  updatePermission(id, { name, actions, domains, mode, expiresAt }) {
    this.ensureSchema();
    const row = this.sql.exec('SELECT * FROM permissions WHERE id = ?', id).toArray()[0];
    if (!row) throw new Error('Permission not found.');
    const cur = this._mapPermission(row);

    const nextActions =
      actions !== undefined
        ? (Array.isArray(actions) ? actions : [actions])
            .map((a) => String(a).trim().toLowerCase())
            .filter((a) => VALID_ACTIONS.includes(a))
        : cur.actions;
    if (nextActions.length === 0) throw new Error('Permission must keep at least one action.');

    const nextDomains =
      domains !== undefined
        ? (Array.isArray(domains) ? domains : String(domains).split(','))
            .map((d) => normalizeDomain(d))
            .filter(Boolean)
        : cur.domains;
    if (nextDomains.length === 0) throw new Error('Permission must keep at least one domain.');

    const nextMode = mode !== undefined && VALID_MODES.includes(mode) ? mode : cur.mode;
    const nextName = name !== undefined ? String(name).trim().slice(0, 80) || cur.name : cur.name;
    const nextExpires = expiresAt !== undefined ? String(expiresAt).trim() : cur.expiresAt;

    this.sql.exec(
      `UPDATE permissions SET name = ?, actions_json = ?, domains_json = ?, mode = ?, expires_at = ?, updated_at = ? WHERE id = ?`,
      nextName,
      JSON.stringify(Array.from(new Set(nextActions))),
      JSON.stringify(Array.from(new Set(nextDomains))),
      nextMode,
      nextExpires,
      new Date().toISOString(),
      id,
    );
    const mapped = this._mapPermission(this.sql.exec('SELECT * FROM permissions WHERE id = ?', id).toArray()[0]);
    return { ...mapped, backlinks: this.getBacklinks('permission', id) };
  }

  deletePermission(id) {
    this.ensureSchema();
    const backlinks = this.getBacklinks('permission', id);
    this.sql.exec("DELETE FROM folder_links WHERE target_type = 'permission' AND target_id = ?", id);
    this.sql.exec('DELETE FROM permissions WHERE id = ?', id);
    return { deleted: true, id, removedFromFolders: backlinks.length };
  }

  // ---------- Downward Inheritance + Cascading Pause ----------

  /**
   * Computes exact effective Users, Browsers, and Permissions for `folderId`:
   * - Walks root -> ... -> folderId (downward inheritance only; NEVER pulls in child folders).
   * - Also expands folder_links of type 'folder' attached to folders in the chain (1-way downward inclusion, cycle-safe).
   * - `isPaused` is true if ANY folder in the ancestor chain is paused (cascading kill-switch).
   */
  resolveEffectiveFolder(folderId = 'root') {
    this.ensureSchema();
    const chain = this.getAncestorChain(folderId);
    if (chain.length === 0) throw new Error('Folder not found.');

    const isPaused = chain.some((f) => f.paused);
    const pausedBy = chain.find((f) => f.paused) || null;

    // Collect folders contributing items: ancestor chain + any folders explicitly linked into chain folders
    const sourceQueue = chain.map((f) => ({ folder: f, inherited: f.id !== folderId }));
    const visitedFolderIds = new Set();
    const usersMap = new Map();
    const browsersMap = new Map();
    const permsMap = new Map();

    while (sourceQueue.length > 0) {
      const { folder, inherited } = sourceQueue.shift();
      if (visitedFolderIds.has(folder.id)) continue;
      visitedFolderIds.add(folder.id);

      const links = this.sql
        .exec('SELECT target_type, target_id FROM folder_links WHERE folder_id = ?', folder.id)
        .toArray();

      for (const lnk of links) {
        if (lnk.target_type === 'folder') {
          const linkedFolder = this.getFolder(lnk.target_id);
          if (linkedFolder && !visitedFolderIds.has(linkedFolder.id)) {
            sourceQueue.push({ folder: linkedFolder, inherited: true });
          }
          continue;
        }
        if (lnk.target_type === 'user') {
          const row = this.sql.exec('SELECT * FROM users WHERE id = ?', lnk.target_id).toArray()[0];
          if (row) {
            const cur = usersMap.get(row.id);
            if (!cur || !inherited) {
              usersMap.set(row.id, {
                ...this._mapUser(row),
                inherited,
                sourceFolderId: folder.id,
                sourceFolderPath: this.getFolderPath(folder.id),
              });
            }
          }
        } else if (lnk.target_type === 'browser') {
          const row = this.sql.exec('SELECT * FROM browsers WHERE id = ?', lnk.target_id).toArray()[0];
          if (row) {
            const cur = browsersMap.get(row.id);
            if (!cur || !inherited) {
              browsersMap.set(row.id, {
                ...this._mapBrowser(row),
                inherited,
                sourceFolderId: folder.id,
                sourceFolderPath: this.getFolderPath(folder.id),
              });
            }
          }
        } else if (lnk.target_type === 'permission') {
          const row = this.sql.exec('SELECT * FROM permissions WHERE id = ?', lnk.target_id).toArray()[0];
          if (row) {
            const cur = permsMap.get(row.id);
            if (!cur || !inherited) {
              permsMap.set(row.id, {
                ...this._mapPermission(row),
                inherited,
                sourceFolderId: folder.id,
                sourceFolderPath: this.getFolderPath(folder.id),
              });
            }
          }
        }
      }
    }

    const current = chain[chain.length - 1];
    const directChildren = this.sql
      .exec('SELECT * FROM folders WHERE parent_id = ? ORDER BY name ASC', current.id)
      .toArray()
      .map((r) => {
        const f = this._mapFolder(r);
        return { ...f, path: this.getFolderPath(f.id) };
      });
    return {
      folder: { ...current, path: this.getFolderPath(current.id) },
      ancestors: chain.map((f) => ({ id: f.id, name: f.name, path: this.getFolderPath(f.id), paused: f.paused })),
      children: directChildren,
      isPaused,
      pausedBy: pausedBy ? { id: pausedBy.id, path: this.getFolderPath(pausedBy.id) } : null,
      users: Array.from(usersMap.values()),
      browsers: Array.from(browsersMap.values()),
      permissions: Array.from(permsMap.values()),
    };
  }

  // ---------- Deterministic Layer-1 Authorization ----------

  authorizeRpc({ callerUserId, folderId = 'root', browserId, action, url = '' }) {
    this.ensureSchema();
    const start = Date.now();
    const cleanAction = String(action || '').trim().toLowerCase();
    const mappedAction = this._rpcActionToCapability(cleanAction);

    const record = (outcome, code, detail, callerName = '') => {
      this.logActivity({
        callerId: callerUserId || '',
        callerName,
        folderId: folderId || 'root',
        browserId: browserId || '',
        action: cleanAction || 'unknown',
        targetUrl: url || '',
        outcome,
        code,
        latencyMs: Date.now() - start,
        detail,
      });
    };

    const hardBlockReason = checkHardBlock(url);
    if (hardBlockReason) {
      record('denied', 'HARD_BLOCKED', hardBlockReason);
      return { allowed: false, code: 'HARD_BLOCKED', reason: hardBlockReason };
    }

    let eff;
    try {
      eff = this.resolveEffectiveFolder(folderId || 'root');
    } catch (err) {
      record('denied', 'FOLDER_NOT_FOUND', err.message);
      return { allowed: false, code: 'FOLDER_NOT_FOUND', reason: err.message };
    }

    if (eff.isPaused) {
      const reason = `Paused at ${eff.pausedBy?.path || eff.folder.path}. Resume to allow commands.`;
      record('denied', 'FOLDER_PAUSED', reason);
      return { allowed: false, code: 'FOLDER_PAUSED', reason };
    }

    const caller = eff.users.find((u) => u.id === callerUserId && u.status === 'active');
    if (!caller) {
      const reason = `Caller is not an active member of ${eff.folder.path} (or its ancestors).`;
      record('denied', 'USER_NOT_IN_FOLDER', reason);
      return { allowed: false, code: 'USER_NOT_IN_FOLDER', reason };
    }

    const browser = eff.browsers.find((b) => b.id === browserId);
    if (!browser) {
      const reason = `Browser is not linked in ${eff.folder.path} (or its ancestors).`;
      record('denied', 'BROWSER_NOT_IN_FOLDER', reason, caller.name);
      return { allowed: false, code: 'BROWSER_NOT_IN_FOLDER', reason };
    }

    const nowMs = Date.now();
    const hostname = url ? normalizeDomain(url) : '*';
    const matchingPerms = eff.permissions.filter((p) => {
      if (p.expiresAt && Date.parse(p.expiresAt) < nowMs) return false;
      if (!p.actions.includes(mappedAction) && !p.actions.includes('manage')) return false;
      if (hostname === '*') return true;
      return p.domains.some((d) => hostMatchesDomain(hostname, d));
    });

    if (matchingPerms.length === 0) {
      const reason = `No permission in ${eff.folder.path} allows "${mappedAction}" on "${hostname}".`;
      record('denied', 'PERMISSION_DENIED', reason, caller.name);
      return { allowed: false, code: 'PERMISSION_DENIED', reason };
    }

    const blockedPerm = matchingPerms.find((p) => p.mode === 'blocked');
    if (blockedPerm) {
      const reason = `Explicitly blocked by permission "${blockedPerm.name}".`;
      record('denied', 'PERMISSION_BLOCKED', reason, caller.name);
      return { allowed: false, code: 'PERMISSION_BLOCKED', reason };
    }

    const autoPerm = matchingPerms.find((p) => p.mode === 'auto');
    if (autoPerm) {
      record('allowed', 'AUTO', `Authorized via "${autoPerm.name}" in ${autoPerm.sourceFolderPath}`, caller.name);
      return { allowed: true, mode: 'auto', permission: autoPerm, caller, browser, folder: eff.folder };
    }

    const askPerm = matchingPerms[0];
    record('ask', 'ASK_FIRST', `Requires 1-tap approval via "${askPerm.name}"`, caller.name);
    return { allowed: true, mode: 'ask', permission: askPerm, caller, browser, folder: eff.folder };
  }

  _rpcActionToCapability(rpcAction) {
    if (['list_tabs', 'read_page', 'screenshot', 'get_active_tab'].includes(rpcAction)) return 'read';
    if (['open_tab', 'click', 'type', 'scroll', 'focus_tab', 'close_tab'].includes(rpcAction)) return 'interact';
    if (['publish', 'submit'].includes(rpcAction)) return 'publish';
    if (VALID_ACTIONS.includes(rpcAction)) return rpcAction;
    return 'interact';
  }

  logActivity({
    callerId = '',
    callerName = '',
    folderId = 'root',
    browserId = '',
    action,
    targetUrl = '',
    outcome,
    code = '',
    latencyMs = 0,
    detail = '',
  }) {
    this.ensureSchema();
    const id = makeId('act');
    const ts = new Date().toISOString();
    this.sql.exec(
      `INSERT INTO activity_log (id, timestamp, caller_id, caller_name, folder_id, browser_id, action, target_url, outcome, code, latency_ms, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      ts,
      callerId,
      callerName,
      folderId,
      browserId,
      String(action || ''),
      String(targetUrl || '').slice(0, 300),
      String(outcome || ''),
      String(code || ''),
      Number(latencyMs || 0),
      String(detail || '').slice(0, 300),
    );
    return id;
  }

  // ---------- Universal Data Algebra Query (SQL + POSIX) ----------

  queryEntity(entity, { folderId = '', scope = 'all', q = '', filter = '', sort = 'updated_desc', groupBy = '', limit = 6, offset = 0 } = {}) {
    this.ensureSchema();
    const safeLimit = Math.min(50, Math.max(1, Number(limit || 6)));
    const safeOffset = Math.max(0, Number(offset || 0));
    const search = String(q || '').trim().toLowerCase();
    const filt = String(filter || '').trim().toLowerCase();

    let items = [];
    if (entity === 'folders') {
      const rows = this.sql.exec('SELECT * FROM folders').toArray();
      items = rows.map((r) => {
        const f = this._mapFolder(r);
        const eff = this.resolveEffectiveFolder(f.id);
        return {
          ...f,
          path: eff.folder.path,
          effectivePaused: eff.isPaused,
          counts: {
            users: eff.users.length,
            browsers: eff.browsers.length,
            permissions: eff.permissions.length,
          },
          backlinks: this.getBacklinks('folder', f.id),
        };
      });
      if (filt === 'paused') items = items.filter((f) => f.effectivePaused);
      if (filt === 'active') items = items.filter((f) => !f.effectivePaused);
    } else if (entity === 'users' || entity === 'browsers' || entity === 'permissions') {
      if (folderId && scope === 'effective') {
        const eff = this.resolveEffectiveFolder(folderId);
        const list = entity === 'users' ? eff.users : entity === 'browsers' ? eff.browsers : eff.permissions;
        const singular = entity.slice(0, -1);
        items = list.map((it) => ({ ...it, backlinks: this.getBacklinks(singular, it.id) }));
      } else {
        const rows = this.sql.exec(`SELECT * FROM ${entity}`).toArray();
        const mapper =
          entity === 'users'
            ? (r) => this._mapUser(r)
            : entity === 'browsers'
              ? (r) => this._mapBrowser(r)
              : (r) => this._mapPermission(r);
        const singular = entity.slice(0, -1);
        items = rows.map((r) => {
          const mapped = mapper(r);
          return { ...mapped, backlinks: this.getBacklinks(singular, mapped.id) };
        });
        if (folderId && scope === 'direct') {
          items = items.filter((it) => it.backlinks.some((b) => b.folderId === folderId));
        }
      }

      if (entity === 'users' && filt && filt !== 'all') {
        items = items.filter((u) => u.kind === filt || u.status === filt);
      }
      if (entity === 'browsers' && filt && filt !== 'all') {
        items = items.filter((b) => b.status === filt);
      }
      if (entity === 'permissions' && filt && filt !== 'all') {
        items = items.filter((p) => p.mode === filt);
      }
    } else if (entity === 'activity') {
      const rows = this.sql.exec('SELECT * FROM activity_log ORDER BY timestamp DESC LIMIT 500').toArray();
      items = rows.map((r) => this._mapActivity(r));
      if (folderId && scope !== 'all') {
        items = items.filter((a) => a.folderId === folderId);
      }
      if (filt && filt !== 'all') {
        items = items.filter((a) => a.outcome === filt);
      }
    } else {
      throw new Error(`Unknown entity "${entity}".`);
    }

    if (search) {
      items = items.filter((it) => JSON.stringify(it).toLowerCase().includes(search));
    }

    // Sort
    items.sort((a, b) => {
      if (sort === 'name_asc') return String(a.name || a.action || '').localeCompare(String(b.name || b.action || ''));
      if (sort === 'name_desc') return String(b.name || b.action || '').localeCompare(String(a.name || a.action || ''));
      const ta = String(a.updatedAt || a.timestamp || a.createdAt || '');
      const tb = String(b.updatedAt || b.timestamp || b.createdAt || '');
      return sort === 'updated_asc' ? ta.localeCompare(tb) : tb.localeCompare(ta);
    });

    // Optional GROUP BY summary buckets
    let groups = null;
    if (groupBy) {
      const map = new Map();
      for (const it of items) {
        const key = String(it[groupBy] ?? 'other');
        map.set(key, (map.get(key) || 0) + 1);
      }
      groups = Array.from(map.entries()).map(([key, count]) => ({ key, count }));
    }

    return {
      entity,
      total: items.length,
      limit: safeLimit,
      offset: safeOffset,
      groups,
      items: items.slice(safeOffset, safeOffset + safeLimit),
    };
  }

  /**
   * Batch SQL + POSIX operations on any entity: delete | link | unlink | pause | resume | copy | move.
   */
  async batchOp(entity, { op, ids = [], folderId = 'root', targetFolderId = '' }) {
    this.ensureSchema();
    const singularMap = { folders: 'folder', users: 'user', browsers: 'browser', permissions: 'permission' };
    const singular = singularMap[entity];
    if (!singular) throw new Error(`Batch ops unsupported for "${entity}".`);
    const list = Array.isArray(ids) ? ids.slice(0, 100) : [];
    const results = [];

    for (const id of list) {
      if (op === 'delete') {
        if (entity === 'folders') results.push(this.deleteFolder(id));
        if (entity === 'users') results.push(this.deleteUser(id));
        if (entity === 'browsers') results.push(this.deleteBrowser(id));
        if (entity === 'permissions') results.push(this.deletePermission(id));
      } else if (op === 'link') {
        results.push(this.linkItem(targetFolderId || folderId, singular, id));
      } else if (op === 'unlink') {
        results.push(this.unlinkItem(folderId, singular, id));
      } else if (op === 'move') {
        if (entity === 'folders') {
          results.push(this.updateFolder(id, { parentId: targetFolderId || 'root' }));
        } else {
          this.linkItem(targetFolderId || 'root', singular, id);
          if (folderId && folderId !== (targetFolderId || 'root')) {
            this.unlinkItem(folderId, singular, id);
          }
          results.push({ moved: true, id, to: targetFolderId || 'root' });
        }
      } else if (op === 'pause' && entity === 'folders') {
        results.push(this.updateFolder(id, { paused: true }));
      } else if (op === 'resume' && entity === 'folders') {
        results.push(this.updateFolder(id, { paused: false }));
      } else if (op === 'copy' && entity === 'permissions') {
        const row = this.sql.exec('SELECT * FROM permissions WHERE id = ?', id).toArray()[0];
        if (row) {
          const p = this._mapPermission(row);
          results.push(
            this.createPermission({
              name: `${p.name} (Copy)`,
              actions: p.actions,
              domains: p.domains,
              mode: p.mode,
              expiresAt: p.expiresAt,
              folderId: targetFolderId || folderId,
            }),
          );
        }
      } else {
        throw new Error(`Unsupported batch op "${op}" for "${entity}".`);
      }
    }

    return { ok: true, op, count: results.length, results };
  }
}
