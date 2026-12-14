import { sha256Hex } from '../../core/engine.mjs';

export const SESSION_COOKIE_NAME = 'am_session';
export const AUTH_ORIGIN = 'https://auth.agentmine.org';

export function isTrustedWebOrigin(origin) {
  if (!origin) return false;
  if (origin.startsWith('chrome-extension://')) return true;
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && (u.hostname === 'agentmine.org' || u.hostname.endsWith('.agentmine.org'))) {
      return true;
    }
    if ((u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function buildBridgeCors(request) {
  const origin = request?.headers?.get('Origin') || '';
  if (isTrustedWebOrigin(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Bridge-Token,X-Workspace-Id,Mcp-Session-Id',
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Bridge-Token,X-Workspace-Id,Mcp-Session-Id',
  };
}

function parseCookieHeader(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function extractUserSessionToken(request) {
  const auth = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (m && m[1].trim().startsWith('am_ses_')) return m[1].trim();
  const cookies = parseCookieHeader(request.headers.get('Cookie') || '');
  const c = String(cookies[SESSION_COOKIE_NAME] || '').trim();
  if (c.startsWith('am_ses_')) return c;
  return '';
}

export function clearSessionCookieHeader(hostname = 'bridge.agentmine.org') {
  const isProd = hostname === 'agentmine.org' || hostname.endsWith('.agentmine.org');
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isProd) {
    parts.push('Domain=.agentmine.org');
    parts.push('Secure');
  }
  return parts.join('; ');
}

export async function resolveAuthenticatedUser(env, request) {
  if (!env?.AUTH_DB) return null;
  const raw = extractUserSessionToken(request);
  if (!raw) return null;
  const hash = await sha256Hex(raw);
  const nowIso = new Date().toISOString();
  const row = await env.AUTH_DB.prepare(
    `SELECT s.id AS session_id, s.user_id, s.client_kind,
            u.email, u.name, u.avatar_url
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`
  )
    .bind(hash, nowIso)
    .first();
  if (!row) return null;
  return {
    sessionId: row.session_id,
    sessionToken: raw,
    clientKind: row.client_kind,
    user: {
      id: row.user_id,
      email: row.email,
      name: row.name,
      avatarUrl: row.avatar_url || '',
    },
  };
}

export async function listUserWorkspaces(env, userId) {
  if (!env?.AUTH_DB || !userId) return [];
  const res = await env.AUTH_DB.prepare(
    `SELECT workspace_id, workspace_name, role, member_id, created_at, updated_at
     FROM workspace_memberships
     WHERE user_id = ?
     ORDER BY updated_at DESC`
  )
    .bind(userId)
    .all();
  return (res?.results || []).map((r) => ({
    workspaceId: r.workspace_id,
    workspaceName: r.workspace_name || r.workspace_id,
    role: r.role,
    memberId: r.member_id || '',
    updatedAt: r.updated_at,
  }));
}

export async function getUserWorkspaceMembership(env, workspaceId, userId) {
  if (!env?.AUTH_DB || !workspaceId || !userId) return null;
  return env.AUTH_DB.prepare(
    `SELECT workspace_id, workspace_name, role, member_id
     FROM workspace_memberships
     WHERE workspace_id = ? AND user_id = ?`
  )
    .bind(String(workspaceId).toLowerCase(), userId)
    .first();
}

export async function upsertWorkspaceMembership(env, { workspaceId, workspaceName = '', userId, role = 'owner', memberId = '' }) {
  if (!env?.AUTH_DB || !workspaceId || !userId) return;
  const now = new Date().toISOString();
  await env.AUTH_DB.prepare(
    `INSERT INTO workspace_memberships (workspace_id, workspace_name, user_id, role, member_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspace_id, user_id) DO UPDATE SET
       workspace_name = CASE WHEN excluded.workspace_name != '' THEN excluded.workspace_name ELSE workspace_memberships.workspace_name END,
       role = excluded.role,
       updated_at = excluded.updated_at`
  )
    .bind(String(workspaceId).toLowerCase(), String(workspaceName || '').slice(0, 80), userId, role, memberId, now, now)
    .run();
}

export async function updateWorkspaceNameInDirectory(env, workspaceId, workspaceName) {
  if (!env?.AUTH_DB || !workspaceId || !workspaceName) return;
  await env.AUTH_DB.prepare(
    'UPDATE workspace_memberships SET workspace_name = ?, updated_at = ? WHERE workspace_id = ?'
  )
    .bind(String(workspaceName).slice(0, 80), new Date().toISOString(), String(workspaceId).toLowerCase())
    .run();
}

export async function deleteWorkspaceMembership(env, workspaceId, userId) {
  if (!env?.AUTH_DB || !workspaceId || !userId) return 0;
  const res = await env.AUTH_DB.prepare(
    'DELETE FROM workspace_memberships WHERE workspace_id = ? AND user_id = ?'
  )
    .bind(String(workspaceId).toLowerCase(), userId)
    .run();
  return Number(res?.meta?.changes || 0);
}

export async function bulkDeleteWorkspaceMemberships(env, workspaceIds, userId) {
  if (!env?.AUTH_DB || !userId || !Array.isArray(workspaceIds) || workspaceIds.length === 0) return 0;
  let deleted = 0;
  for (const rawId of workspaceIds.slice(0, 100)) {
    const wsId = String(rawId || '').trim().toLowerCase();
    if (!wsId) continue;
    deleted += await deleteWorkspaceMembership(env, wsId, userId);
  }
  return deleted;
}

export async function revokeUserSession(env, request) {
  if (!env?.AUTH_DB) return;
  const raw = extractUserSessionToken(request);
  if (!raw) return;
  const hash = await sha256Hex(raw);
  await env.AUTH_DB.prepare('UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ?')
    .bind(new Date().toISOString(), hash)
    .run();
}
