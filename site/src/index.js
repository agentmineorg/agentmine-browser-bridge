import { BridgeCoreDO, WorkspaceRelayDO } from './bridge-do.js';
import {
  AUTH_ORIGIN,
  buildBridgeCors,
  clearSessionCookieHeader,
  getSharedTenantAccess,
  listSharedTenantsForEmail,
  removeFolderShare,
  resolveAuthenticatedUser,
  revokeUserSession,
  upsertFolderShare,
} from './user-auth.js';

export { BridgeCoreDO, WorkspaceRelayDO };

const VERSION = '4.1.0';

function json(data, status = 200, cors = {}, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...cors,
      ...extraHeaders,
    },
  });
}

function tenantSlugFromUserId(userId) {
  return (
    String(userId || 'owner')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 24) || 'owner'
  );
}

function parsePrefixedToken(raw, expectedPrefix) {
  const m = new RegExp(`^${expectedPrefix}_([a-z0-9]{2,32})_[a-f0-9]{16,}$`, 'i').exec(String(raw || '').trim());
  if (!m) return null;
  return { tenant: m[1].toLowerCase(), token: String(raw).trim() };
}

function renderPrivacyHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Privacy Policy — AgentMine Browser Bridge</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; max-width: 720px; margin: 0 auto; padding: 24px 16px; line-height: 1.6; color: #0f172a; background: #f8fafc; }
    h1 { font-size: 22px; margin-bottom: 4px; }
    h2 { font-size: 16px; margin-top: 24px; }
    code { background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
    a { color: #059669; }
  </style>
</head>
<body>
  <p><a href="/">Back to Browser Bridge</a></p>
  <h1>Privacy Policy — AgentMine Browser Bridge v${VERSION}</h1>
  <p><strong>Default-Deny · Event-Driven · Zero Passive Collection</strong></p>
  <h2>1. Zero Passive Data Collection</h2>
  <p>AgentMine Browser Bridge does not collect browsing history, cookies, passwords, advertising IDs, or background telemetry. Content scripts are never injected into pages unless an authorized API call explicitly executes on a domain allowed inside your Folder Permissions.</p>
  <h2>2. How Data Is Used</h2>
  <p>When you sign in with AgentMine and pair a browser, the extension opens one event-driven WebSocket to <code>wss://bridge.agentmine.org/ws/browser</code> to receive authorized commands scoped by your Folders, Users, Browsers, and Permissions. API keys and browser tokens are stored strictly as SHA-256 hashes.</p>
  <h2>3. Permanent Hard Blocks</h2>
  <p>Payment/checkout hosts, banking sites, password inputs, and browser internal pages (<code>chrome://</code>, Chrome Web Store) are permanently blocked regardless of folder permissions.</p>
  <h2>4. Contact &amp; Deletion</h2>
  <p>You can delete any Browser, User, Permission, or Folder at any time from <a href="/">bridge.agentmine.org</a>.</p>
</body>
</html>`;
}

function renderExtensionAuthCompleteHtml(sessionToken) {
  const safeToken = JSON.stringify(sessionToken || '');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Signed In — Browser Bridge</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px; max-width: 360px; text-align: center; }
    a { color: #059669; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 8px">Signed in to AgentMine</h2>
    <p style="margin:0 0 12px; color:#475569; font-size:14px">Returning to your Browser Bridge extension...</p>
    <p style="margin:0; font-size:13px"><a href="/">Open Web Dashboard</a></p>
  </div>
  <script>
    (function () {
      var tok = ${safeToken};
      if (tok) location.hash = 'am_token=' + encodeURIComponent(tok);
      setTimeout(function () { try { window.close(); } catch (e) {} }, 900);
    })();
  </script>
</body>
</html>`;
}

async function resolveTenantForAuthenticatedRequest(env, request, auth) {
  const ownTenant = tenantSlugFromUserId(auth.user.id);
  const url = new URL(request.url);
  const requestedTenant = String(
    request.headers.get('X-Bridge-Tenant') || url.searchParams.get('tenant') || ownTenant,
  )
    .trim()
    .toLowerCase();

  if (!requestedTenant || requestedTenant === ownTenant) {
    return {
      ok: true,
      tenant: ownTenant,
      isOwner: true,
      callerUserId: auth.user.id,
      ownerId: auth.user.id,
      ownerName: auth.user.name,
      ownerEmail: auth.user.email,
    };
  }

  // Real multi-user authorization check in AUTH_DB
  const shared = await getSharedTenantAccess(env, requestedTenant, auth.user.email);
  if (!shared) {
    return { ok: false, error: 'You do not have shared folder access to this account.' };
  }
  return {
    ok: true,
    tenant: shared.tenant,
    isOwner: false,
    callerUserId: shared.userRecordId,
    ownerId: shared.tenant,
    ownerName: shared.ownerName,
    ownerEmail: shared.ownerEmail,
  };
}

export default {
  async fetch(request, env) {
    const cors = buildBridgeCors(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const { pathname } = url;
    const baseUrl = `${url.protocol}//${url.host}`;

    if ((pathname === '/api/v4/health' || pathname === '/api/health') && request.method === 'GET') {
      return json({ ok: true, service: 'AgentMine Browser Bridge', version: VERSION, engine: 'BridgeCoreDO' }, 200, cors);
    }

    if (pathname === '/privacy' && request.method === 'GET') {
      return new Response(renderPrivacyHtml(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    // Auth & Multi-User Directory
    if (pathname === '/api/v4/auth/me' && request.method === 'GET') {
      const auth = await resolveAuthenticatedUser(env, request);
      const signInUrl = `${AUTH_ORIGIN}/login?redirect=${encodeURIComponent(baseUrl)}&auto=1`;
      const extSignInUrl = `${AUTH_ORIGIN}/login?redirect=${encodeURIComponent(`${baseUrl}/auth/extension-complete`)}&auto=1`;
      if (!auth) {
        return json({ ok: true, signedIn: false, signInUrl, extSignInUrl }, 200, cors);
      }
      const ownTenant = tenantSlugFromUserId(auth.user.id);
      const sharedTenants = (await listSharedTenantsForEmail(env, auth.user.email)).filter(
        (s) => s.tenant !== ownTenant,
      );
      return json(
        {
          ok: true,
          signedIn: true,
          user: auth.user,
          ownTenant,
          sharedTenants,
          accountUrl: `${AUTH_ORIGIN}/account`,
        },
        200,
        cors,
      );
    }

    if (pathname === '/api/v4/auth/signout' && request.method === 'POST') {
      await revokeUserSession(env, request);
      return json({ ok: true, signedIn: false }, 200, cors, {
        'Set-Cookie': clearSessionCookieHeader(url.hostname),
      });
    }

    if (pathname === '/auth/extension-complete' && request.method === 'GET') {
      const auth = await resolveAuthenticatedUser(env, request);
      if (!auth) {
        const loginUrl = `${AUTH_ORIGIN}/login?redirect=${encodeURIComponent(`${baseUrl}/auth/extension-complete`)}&auto=1`;
        return Response.redirect(loginUrl, 302);
      }
      return new Response(renderExtensionAuthCompleteHtml(auth.sessionToken), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // Hibernatable WebSocket for paired browser extensions
    if (pathname === '/ws/browser') {
      const rawToken = url.searchParams.get('token') || request.headers.get('X-Browser-Token') || '';
      const parsed = parsePrefixedToken(rawToken, 'amb');
      if (!parsed) {
        return json({ error: 'Missing or invalid browser token.' }, 401, cors);
      }
      const id = env.BRIDGE_CORE.idFromName(`tenant:${parsed.tenant}`);
      const stub = env.BRIDGE_CORE.get(id);
      return stub.fetch(request);
    }

    // Direct Authenticated Browser RPC (Human SSO OR Scoped API Key amk_<tenant>_<rand>)
    if (pathname === '/api/v4/rpc' && request.method === 'POST') {
      const authHeader = request.headers.get('Authorization') || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const apiKeyParsed = parsePrefixedToken(bearer, 'amk');

      let tenant = '';
      const headers = new Headers(request.headers);

      if (apiKeyParsed) {
        tenant = apiKeyParsed.tenant;
        headers.set('X-Bridge-Api-Key', apiKeyParsed.token);
        headers.set('X-Bridge-Tenant', tenant);
      } else {
        const auth = await resolveAuthenticatedUser(env, request);
        if (!auth) {
          return json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in or pass Authorization: Bearer <api-key>.' }, 401, cors);
        }
        const access = await resolveTenantForAuthenticatedRequest(env, request, auth);
        if (!access.ok) {
          return json({ ok: false, code: 'FORBIDDEN', error: access.error }, 403, cors);
        }
        tenant = access.tenant;
        headers.set('X-Bridge-Owner-Id', access.ownerId);
        headers.set('X-Bridge-Owner-Name', access.ownerName);
        headers.set('X-Bridge-Owner-Email', access.ownerEmail);
        headers.set('X-Bridge-Caller-User-Id', access.callerUserId);
        headers.set('X-Bridge-Tenant', tenant);
      }

      const doId = env.BRIDGE_CORE.idFromName(`tenant:${tenant}`);
      const stub = env.BRIDGE_CORE.get(doId);
      const doResp = await stub.fetch(new Request(request.url, { method: 'POST', headers, body: request.body }));
      const outHeaders = new Headers(doResp.headers);
      for (const [k, v] of Object.entries(cors)) outHeaders.set(k, v);
      return new Response(doResp.body, { status: doResp.status, headers: outHeaders });
    }

    // All other /api/v4/* endpoints (supports both personal root AND real shared multi-user access)
    if (pathname.startsWith('/api/v4/')) {
      const auth = await resolveAuthenticatedUser(env, request);
      if (!auth) {
        return json({ ok: false, code: 'UNAUTHORIZED', error: 'Please sign in with AgentMine.' }, 401, cors);
      }
      const access = await resolveTenantForAuthenticatedRequest(env, request, auth);
      if (!access.ok) {
        return json({ ok: false, code: 'FORBIDDEN', error: access.error }, 403, cors);
      }

      const headers = new Headers(request.headers);
      headers.set('X-Bridge-Owner-Id', access.ownerId);
      headers.set('X-Bridge-Owner-Name', access.ownerName);
      headers.set('X-Bridge-Owner-Email', access.ownerEmail);
      headers.set('X-Bridge-Caller-User-Id', access.callerUserId);
      headers.set('X-Bridge-Tenant', access.tenant);

      const rawBody =
        request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text();

      const doId = env.BRIDGE_CORE.idFromName(`tenant:${access.tenant}`);
      const stub = env.BRIDGE_CORE.get(doId);
      const doResp = await stub.fetch(
        new Request(request.url, {
          method: request.method,
          headers,
          body: rawBody,
        }),
      );

      // Sync real multi-user human shares in AUTH_DB when human users are created/updated/deleted
      if (doResp.ok && pathname.startsWith('/api/v4/users')) {
        const cloned = doResp.clone();
        const data = await cloned.json().catch(() => null);
        if (request.method === 'POST' && data?.item?.kind === 'human' && data?.item?.email) {
          await upsertFolderShare(env, {
            ownerTenant: access.tenant,
            ownerName: access.ownerName,
            ownerEmail: access.ownerEmail,
            memberEmail: data.item.email,
            userRecordId: data.item.id,
          });
        } else if (request.method === 'PATCH' && data?.item?.kind === 'human') {
          if (data.item.status === 'revoked') {
            await removeFolderShare(env, { ownerTenant: access.tenant, userRecordId: data.item.id });
          } else if (data.item.email) {
            await upsertFolderShare(env, {
              ownerTenant: access.tenant,
              ownerName: access.ownerName,
              ownerEmail: access.ownerEmail,
              memberEmail: data.item.email,
              userRecordId: data.item.id,
            });
          }
        } else if (request.method === 'DELETE' && data?.id) {
          await removeFolderShare(env, { ownerTenant: access.tenant, userRecordId: data.id });
        }
      }

      const outHeaders = new Headers(doResp.headers);
      for (const [k, v] of Object.entries(cors)) outHeaders.set(k, v);
      return new Response(doResp.body, { status: doResp.status, headers: outHeaders });
    }

    if (pathname === '/' || pathname === '/console' || pathname === '/console/') {
      return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }

    const assetResp = await env.ASSETS.fetch(request);
    if (assetResp.status === 404 && !pathname.includes('.')) {
      return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }
    return assetResp;
  },
};
