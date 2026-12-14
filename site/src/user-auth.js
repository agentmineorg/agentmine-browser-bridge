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
  const allowHeaders = 'Content-Type,Authorization,X-Bridge-Token,X-Bridge-Tenant';
  if (isTrustedWebOrigin(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': allowHeaders,
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': allowHeaders,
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
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`,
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
      email: String(row.email || '').toLowerCase(),
      name: row.name || row.email || 'User',
      avatarUrl: row.avatar_url || '',
    },
  };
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

// ---------- Real Multi-User Shared Folder Directory (AUTH_DB) ----------

let sharesTableReady = false;
async function ensureFolderSharesTable(env) {
  if (!env?.AUTH_DB || sharesTableReady) return;
  await env.AUTH_DB.prepare(
    `CREATE TABLE IF NOT EXISTS bridge_folder_shares (
      owner_tenant TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      member_email TEXT NOT NULL,
      user_record_id TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner_tenant, member_email)
    )`,
  ).run();
  sharesTableReady = true;
}

export async function upsertFolderShare(env, { ownerTenant, ownerName, ownerEmail, memberEmail, userRecordId }) {
  const email = String(memberEmail || '').trim().toLowerCase();
  if (!env?.AUTH_DB || !ownerTenant || !email) return;
  await ensureFolderSharesTable(env);
  await env.AUTH_DB.prepare(
    `INSERT INTO bridge_folder_shares (owner_tenant, owner_name, owner_email, member_email, user_record_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_tenant, member_email) DO UPDATE SET
       owner_name = excluded.owner_name,
       user_record_id = excluded.user_record_id,
       updated_at = excluded.updated_at`,
  )
    .bind(ownerTenant, String(ownerName || 'Owner').slice(0, 80), String(ownerEmail || '').toLowerCase(), email, userRecordId, new Date().toISOString())
    .run();
}

export async function removeFolderShare(env, { ownerTenant, memberEmail, userRecordId }) {
  if (!env?.AUTH_DB || !ownerTenant) return;
  await ensureFolderSharesTable(env);
  if (memberEmail) {
    await env.AUTH_DB.prepare('DELETE FROM bridge_folder_shares WHERE owner_tenant = ? AND member_email = ?')
      .bind(ownerTenant, String(memberEmail).trim().toLowerCase())
      .run();
  } else if (userRecordId) {
    await env.AUTH_DB.prepare('DELETE FROM bridge_folder_shares WHERE owner_tenant = ? AND user_record_id = ?')
      .bind(ownerTenant, userRecordId)
      .run();
  }
}

export async function listSharedTenantsForEmail(env, email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!env?.AUTH_DB || !clean) return [];
  await ensureFolderSharesTable(env);
  const res = await env.AUTH_DB.prepare(
    `SELECT owner_tenant, owner_name, owner_email, user_record_id, updated_at
     FROM bridge_folder_shares
     WHERE member_email = ?
     ORDER BY updated_at DESC`,
  )
    .bind(clean)
    .all();
  return (res?.results || []).map((r) => ({
    tenant: r.owner_tenant,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    userRecordId: r.user_record_id,
    updatedAt: r.updated_at,
  }));
}

export async function getSharedTenantAccess(env, ownerTenant, email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!env?.AUTH_DB || !ownerTenant || !clean) return null;
  await ensureFolderSharesTable(env);
  const row = await env.AUTH_DB.prepare(
    `SELECT owner_tenant, owner_name, owner_email, user_record_id
     FROM bridge_folder_shares
     WHERE owner_tenant = ? AND member_email = ?`,
  )
    .bind(ownerTenant, clean)
    .first();
  if (!row) return null;
  return {
    tenant: row.owner_tenant,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    userRecordId: row.user_record_id,
  };
}
