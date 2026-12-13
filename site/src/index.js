import releaseMeta from '../public/downloads/manifest-meta.json' with { type: 'json' };
import flowRecipe from '../../recipes/google-flow.generate-short.json' with { type: 'json' };
import keyRecipe from '../../recipes/provider-api-key.provision.json' with { type: 'json' };
import ytRecipe from '../../recipes/youtube-studio.upload-short.json' with { type: 'json' };
import metaRecipe from '../../recipes/meta-business-suite.schedule-video.json' with { type: 'json' };
import nuanceRecipe from '../../recipes/social-post.extract-nuance.json' with { type: 'json' };
import { WorkspaceRelayDO } from './relay-do.js';
import {
  extractBearerToken,
  generateWorkspaceId,
  parseScopedToken,
  randomHex,
} from './relay-core.js';
import { renderConsoleHtml } from './console-html.js';
import {
  AUTH_ORIGIN,
  buildBridgeCors,
  bulkDeleteWorkspaceMemberships,
  clearSessionCookieHeader,
  deleteWorkspaceMembership,
  getUserWorkspaceMembership,
  listUserWorkspaces,
  resolveAuthenticatedUser,
  revokeUserSession,
  updateWorkspaceNameInDirectory,
  upsertWorkspaceMembership,
} from './user-auth.js';

export { WorkspaceRelayDO };

const RECIPES = [flowRecipe, keyRecipe, ytRecipe, metaRecipe, nuanceRecipe].map((r) => ({
  id: r.id,
  name: r.name,
  version: r.version,
  domain: r.domain || (r.origin ? new URL(r.origin).hostname : 'any'),
  riskLevel: r.risk || r.riskLevel || r.risk_level || 'confirm',
  description: r.description,
  steps_count: Array.isArray(r.steps) ? r.steps.length : 0,
  github_url: `https://github.com/agentmineorg/agentmine-browser-bridge/blob/main/recipes/${r.id}.json`,
}));

const MCP_TOOLS = [
  { name: 'browser_list_tabs', risk: 'low', desc: 'Lists open tabs strictly from domains enabled in your allowlist.' },
  { name: 'browser_snapshot_a11y', risk: 'low', desc: 'Extracts a compact ARIA tree with stable refIds and redacts password/secret inputs.' },
  { name: 'browser_act', risk: 'medium', desc: 'Executes click, fill, select, wait_for, scroll, or press_key under domain risk policy and RBAC.' },
  { name: 'browser_run_recipe', risk: 'medium', desc: 'Runs a declarative Site Recipe with ui_drift_fallback if the target UI changes.' },
  { name: 'browser_download_to', risk: 'low', desc: 'Saves downloads strictly inside allowed local roots (path-traversal protected).' },
  { name: 'browser_capture_secret_to_vault', risk: 'high', desc: 'After 1-click confirmation, saves API keys directly to local Secret Vault (0600) with zero LLM exposure.' },
  { name: 'browser_request_human_step', risk: 'pause', desc: 'Focuses the tab and pauses cleanly on 2FA, login, or CAPTCHA until you click Resume.' },
  { name: 'browser_analyze_post_nuance', risk: 'low', desc: 'Local read-only post nuance analyzer that drafts balanced replies without auto-posting.' },
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Bridge-Token,X-Workspace-Id,Mcp-Session-Id',
};

function withDynamicCors(response, request) {
  if (!response || response.status === 101 || response.webSocket) return response;
  const headers = new Headers(response.headers);
  const cors = buildBridgeCors(request);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function forwardToWorkspaceDo(request, env, workspaceId, overridePath = null, verifiedUser = null) {
  if (!env?.WORKSPACE_RELAY) {
    return json(
      {
        ok: false,
        code: 'RELAY_NOT_CONFIGURED',
        error: 'Cloud Relay Durable Object binding (WORKSPACE_RELAY) is not configured in this environment.',
      },
      503,
      0,
      request
    );
  }
  const stub =
    typeof env.WORKSPACE_RELAY.getByName === 'function'
      ? env.WORKSPACE_RELAY.getByName(workspaceId)
      : env.WORKSPACE_RELAY.get(env.WORKSPACE_RELAY.idFromName(workspaceId));

  const url = new URL(request.url);
  if (overridePath) url.pathname = overridePath;
  const headers = new Headers(request.headers);
  // Defense in depth: ALWAYS strip external X-ABB-Verified-* headers before injecting Worker-verified identity
  for (const key of [...headers.keys()]) {
    if (key.toLowerCase().startsWith('x-abb-verified-')) headers.delete(key);
  }
  headers.set('X-Internal-Workspace-Id', workspaceId);
  if (verifiedUser?.user && verifiedUser?.role) {
    headers.set('X-ABB-Verified-User-Id', verifiedUser.user.id);
    headers.set('X-ABB-Verified-User-Email', verifiedUser.user.email || '');
    headers.set('X-ABB-Verified-User-Name', verifiedUser.user.name || 'User');
    headers.set('X-ABB-Verified-User-Role', verifiedUser.role);
  }
  const init = {
    method: request.method,
    headers,
  };
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body) {
    init.body = request.body;
    init.duplex = 'half';
  }
  const proxied = new Request(url.toString(), init);
  const res = await stub.fetch(proxied);
  return withDynamicCors(res, request);
}

function json(data, status = 200, maxAge = 120, request = null, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
      ...(request ? buildBridgeCors(request) : CORS),
      ...extraHeaders,
    },
  });
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#25f4ee"/><stop offset="1" stop-color="#fe2c55"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><text x="16" y="22" text-anchor="middle" font-family="sans-serif" font-weight="900" font-size="17" fill="#070910">B</text></svg>`;
}

function renderPrivacyHtml(baseUrl) {
  const title = 'Privacy Policy — AgentMine Browser Bridge';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="canonical" href="${baseUrl}/privacy" />
  <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
  <style>
    :root { --bg:#070910; --surface:#0f1320; --border:rgba(255,255,255,0.1); --text:#f1f5f9; --muted:#94a3b8; --cyan:#25f4ee; --green:#10b981; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); line-height:1.65; }
    a { color:var(--cyan); text-decoration:none; }
    a:hover { text-decoration:underline; }
    .wrap { max-width:820px; margin:0 auto; padding:32px 18px 72px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:24px; margin-top:18px; }
    h1 { margin:0 0 8px; font-size:28px; letter-spacing:-0.02em; }
    h2 { margin:24px 0 8px; font-size:18px; color:var(--cyan); }
    p, li { color:#cbd5e1; font-size:14.5px; overflow-wrap:anywhere; }
    code { overflow-wrap:anywhere; }
    ul { padding-left:20px; }
    li { margin-bottom:6px; }
    .pill { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; background:rgba(16,185,129,0.14); color:#6ee7b7; border:1px solid rgba(16,185,129,0.35); }
    .top { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:20px; }
  </style>
</head>
<body>
  <main class="wrap">
    <div class="top">
      <a href="/">← Back to bridge.agentmine.org</a>
      <a href="/console">Open Bridge Dashboard</a>
    </div>
    <span class="pill">Default-Deny · Zero Telemetry · Limited Use Compliant</span>
    <h1 style="margin-top:10px;">${esc(title)}</h1>
    <p style="color:var(--muted);">Effective date: ${esc(releaseMeta.updated_at)} · Extension: <strong>AgentMine Browser Bridge</strong> (v${esc(releaseMeta.version)})</p>

    <div class="card">
      <h2>1. Default-Deny Architecture &amp; Zero Background Collection</h2>
      <p>AgentMine Browser Bridge is inactive on all websites by default. The extension does <strong>not</strong> collect browsing history, session cookies, passwords, advertising identifiers, analytics, or telemetry. No page content is ever read unless you explicitly enable a specific domain in your allowlist and invoke an action through your own connected local or cloud workspace.</p>

      <h2>2. Operating Modes (Local Mode vs. Optional Cloud Relay)</h2>
      <ul>
        <li><strong>Local Mode (100% Offline):</strong> When using Local Mode, all commands and ARIA snapshots stay strictly on your device over Chrome Native Messaging (<code>com.agentmine.browser_bridge</code>) and a user-private Unix socket (<code>0600</code>). No data leaves your computer.</li>
        <li><strong>Optional Cloud Relay Mode (<code>bridge.agentmine.org</code>):</strong> If you explicitly sign in via <code>auth.agentmine.org</code> or pair a Cloud Workspace, the extension establishes an encrypted outbound WebSocket (<code>wss://bridge.agentmine.org/ws/extension</code>) to sync your workspace domain allowlist, browser online status, and user-initiated tool calls strictly for domains you have enabled. Workspace access keys are stored as SHA-256 hashes on the server; page content is relayed on-demand to your authorized MCP/API client and is never sold, shared with advertisers, or used to train third-party AI models.</li>
      </ul>

      <h2>3. How Every Browser Permission Is Used</h2>
      <ul>
        <li><strong><code>activeTab</code>, <code>tabs</code>, <code>scripting</code>:</strong> Used exclusively on domains you explicitly enable in your default-deny allowlist to inject the on-demand content script, extract semantic ARIA snapshots, and perform user-requested actions (<code>click</code>, <code>fill</code>, <code>select</code>, <code>scroll</code>).</li>
        <li><strong>Host permissions (<code>http://*/*</code>, <code>https://*/*</code>):</strong> Required only so users can add arbitrary web apps (such as custom dashboards, creator studios, or developer consoles) to their personal allowlist. The extension never injects scripts on non-allowlisted domains, and payment/banking domains are permanently hard-blocked.</li>
        <li><strong><code>storage</code>:</strong> Stores your domain allowlist, risk levels, UI preferences, and optional workspace connection state locally via <code>chrome.storage.local</code>.</li>
        <li><strong><code>nativeMessaging</code>:</strong> Communicates with the optional local Native Messaging Host (<code>com.agentmine.browser_bridge</code>) for offline MCP execution and local zero-exposure Secret Vault storage.</li>
        <li><strong><code>downloads</code> &amp; <code>notifications</code>:</strong> Saves user-requested media downloads strictly inside bounded local folders and notifies you whenever 1-click approval or 2FA/CAPTCHA human pause is required.</li>
        <li><strong><code>alarms</code>:</strong> Maintains reliable WebSocket keepalive heartbeats only while an optional Cloud Workspace is actively connected (cleared immediately on disconnect or Local Mode).</li>
      </ul>

      <h2>4. Zero-Exposure Secret Handling &amp; Permanent Safety Blocks</h2>
      <p>Password and secret input fields are automatically redacted (<code>[REDACTED_SECRET_FIELD]</code>) in ARIA snapshots. When capturing a provider API key via explicit 1-click confirmation in Local Mode, the raw value is written directly from the local Native Host to your local Secret Vault file (<code>0600</code> permissions) and is never sent to any AI model or remote server.</p>
      <p>Payment and checkout origins (Stripe, PayPal, Google Pay/Payments), banking and crypto exchange domains, wire-transfer buttons, and account-deletion flows are <strong>permanently hard-blocked</strong> in both the extension and the relay.</p>

      <h2>5. Chrome Web Store User Data Policy (Limited Use)</h2>
      <p>AgentMine Browser Bridge adheres strictly to the Chrome Web Store User Data Policy, including the Limited Use requirements. User data is used solely to provide and execute the user-facing browser automation features explicitly requested by the user. We never sell user data, never transfer it to third parties for advertising or profiling, and never use it to determine creditworthiness or for lending purposes.</p>

      <h2>6. Data Deletion, Open-Source Audit &amp; Support</h2>
      <p>You can disconnect your browser, revoke any workspace/agent key, or delete your Cloud Workspace at any time from the extension or <a href="/console">bridge.agentmine.org/console</a>. All local settings are cleared immediately when you uninstall the extension.</p>
      <p>Full source code is publicly auditable under the MIT License at <a href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">github.com/agentmineorg/agentmine-browser-bridge</a>. For support or data deletion requests, open an issue on <a href="https://github.com/agentmineorg/agentmine-browser-bridge/issues" target="_blank" rel="noopener">GitHub Issues</a> or email <code>agentmine8@gmail.com</code>.</p>
    </div>
  </main>
</body>
</html>`;
}

function renderHomeHtml(baseUrl) {
  const title = 'AgentMine Browser Bridge — Default-Deny AI Browser Automation & MCP Relay';
  const desc = 'Open-source Chrome/Brave/Android MV3 extension with 1-click site rules, optional Cloud Relay MCP/API, local Native Messaging Host, and zero-exposure Secret Vault.';
  const zipKb = Math.max(1, Math.round((releaseMeta.zip?.size_bytes || 0) / 1024));
  const crxKb = Math.max(1, Math.round((releaseMeta.crx?.size_bytes || 0) / 1024));
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'AgentMine Browser Bridge',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Linux, macOS, Windows, Android',
    softwareVersion: releaseMeta.version,
    license: 'https://opensource.org/licenses/MIT',
    url: `${baseUrl}/`,
    downloadUrl: releaseMeta.crx?.url || releaseMeta.zip?.url,
    description: desc,
    publisher: { '@type': 'Organization', name: 'AgentMine', url: 'https://agentmine.org' },
  }).replace(/</g, '\\u003c');

  const icShield = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
  const icDownload = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
  const icCode = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';
  const icLayout = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="canonical" href="${baseUrl}/" />
  <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
  <meta name="description" content="${esc(desc)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(desc)}" />
  <meta property="og:url" content="${baseUrl}/" />
  <meta name="twitter:card" content="summary_large_image" />
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    :root {
      --bg:#070910; --surface:#0f1320; --surface-2:#161c2e; --border:rgba(255,255,255,0.09);
      --text:#f1f5f9; --muted:#94a3b8; --accent:#fe2c55; --cyan:#25f4ee; --green:#10b981; --amber:#f59e0b; --purple:#a78bfa;
    }
    * { box-sizing:border-box; }
    body {
      margin:0; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
      background: radial-gradient(circle at 14% 0%, rgba(37,244,238,0.1), transparent 36%),
                  radial-gradient(circle at 86% 8%, rgba(254,44,85,0.11), transparent 34%), var(--bg);
      color:var(--text); min-height:100vh; line-height:1.55;
    }
    a { color:inherit; text-decoration:none; }
    button { font-family:inherit; cursor:pointer; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .topbar { position:sticky; top:0; z-index:30; background:rgba(7,9,16,0.9); backdrop-filter:blur(14px); border-bottom:1px solid var(--border); }
    .topbar-inner { max-width:1160px; margin:0 auto; padding:10px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:15px; letter-spacing:-0.02em; }
    .brand-icon { width:30px; height:30px; border-radius:9px; background:linear-gradient(135deg,var(--cyan),var(--accent)); display:grid; place-items:center; color:#070910; font-weight:900; }
    .eco-nav { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .eco-link { display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600; color:var(--muted); padding:6px 10px; border-radius:999px; border:1px solid var(--border); background:var(--surface); transition:all 0.15s; }
    .eco-link:hover { color:var(--text); border-color:rgba(255,255,255,0.24); }
    .eco-link.active { color:#070910; background:var(--cyan); border-color:var(--cyan); }
    .wrap { max-width:1160px; margin:0 auto; padding:28px 16px 72px; }
    .hero { display:grid; grid-template-columns:1.2fr 0.8fr; gap:20px; align-items:stretch; margin-bottom:28px; }
    .hero-card, .dl-card, .card { background:var(--surface); border:1px solid var(--border); border-radius:18px; padding:22px; }
    .hero h1 { margin:10px 0 10px; font-size:clamp(26px,4vw,40px); line-height:1.12; letter-spacing:-0.03em; }
    .hero p { margin:0; color:var(--muted); font-size:15px; }
    .badge-row { display:flex; flex-wrap:wrap; gap:8px; }
    .badge { display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:700; padding:4px 10px; border-radius:999px; border:1px solid var(--border); background:var(--surface-2); }
    .badge.cyan { color:var(--cyan); border-color:rgba(37,244,238,0.35); background:rgba(37,244,238,0.08); }
    .badge.green { color:#6ee7b7; border-color:rgba(16,185,129,0.35); background:rgba(16,185,129,0.09); }
    .badge.amber { color:#fcd34d; border-color:rgba(245,158,11,0.35); background:rgba(245,158,11,0.09); }
    .badge.rose { color:#fda4af; border-color:rgba(254,44,85,0.35); background:rgba(254,44,85,0.09); }
    .dl-stack { display:flex; flex-direction:column; gap:10px; margin-top:14px; }
    .btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; padding:11px 16px; border-radius:12px; font-weight:700; font-size:13.5px; border:1px solid var(--border); background:var(--surface-2); color:var(--text); transition:transform 0.12s, border-color 0.15s; }
    .btn:hover { transform:translateY(-1px); border-color:var(--cyan); }
    .btn.primary { background:linear-gradient(135deg,var(--cyan),#38bdf8); color:#070910; border-color:transparent; }
    .meta-line { font-size:11.5px; color:var(--muted); margin-top:12px; word-break:break-word; }
    .sec-title { margin:28px 0 12px; font-size:20px; font-weight:800; letter-spacing:-0.02em; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; }
    .grid-3 { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
    .tabs { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px; }
    .tab-btn { padding:8px 14px; border-radius:10px; border:1px solid var(--border); background:var(--surface-2); color:var(--muted); font-weight:700; font-size:13px; }
    .tab-btn.active { background:rgba(37,244,238,0.14); color:var(--cyan); border-color:var(--cyan); }
    .tab-panel { display:none; }
    .tab-panel.active { display:block; }
    .code-box { position:relative; background:#090d18; border:1px solid var(--border); border-radius:12px; padding:12px 14px; font-size:12.5px; color:#e2e8f0; overflow-x:auto; margin:8px 0; }
    .copy-btn { position:absolute; top:8px; right:8px; font-size:11px; padding:4px 8px; border-radius:8px; border:1px solid var(--border); background:var(--surface-2); color:var(--cyan); font-weight:700; }
    .recipe-card h3 { margin:6px 0 6px; font-size:15.5px; }
    .recipe-card p { margin:0 0 10px; color:var(--muted); font-size:13px; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { text-align:left; padding:10px 12px; border-bottom:1px solid var(--border); }
    th { color:var(--muted); font-size:11.5px; text-transform:uppercase; letter-spacing:0.04em; }
    footer { margin-top:42px; padding-top:18px; border-top:1px solid var(--border); display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:12.5px; color:var(--muted); }
    @media (max-width: 900px) {
      .hero, .grid-3, .grid-2 { grid-template-columns:1fr; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/">
        <span class="brand-icon">B</span>
        <span>AgentMine Browser Bridge</span>
      </a>
      <nav class="eco-nav">
        <a class="eco-link" href="https://agentmine.org">AgentMine</a>
        <a class="eco-link" href="https://shorts.agentmine.org">Shorts</a>
        <a class="eco-link" href="https://models.agentmine.org">Models</a>
        <a class="eco-link active" href="/">Bridge</a>
        <a class="eco-link" href="/console">${icLayout} Dashboard</a>
        <a class="eco-link" href="/privacy">${icShield} Privacy</a>
        <a class="eco-link" href="/api/recipes" target="_blank" rel="noopener">JSON API</a>
        <a class="eco-link" href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">GitHub</a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <div class="hero-card">
        <div class="badge-row">
          <span class="badge cyan">v${esc(releaseMeta.version)} · MV3 + MCP</span>
          <span class="badge green">Default-Deny Allowlist</span>
          <span class="badge amber">Zero-Exposure Vault</span>
          <span class="badge rose">MIT Open Source</span>
        </div>
        <h1>Give AI Agents Safe Hands Inside Your Real Browser.</h1>
        <p>Turn authenticated web apps (Google Flow, YouTube Studio, provider API consoles) into structured MCP tools via Chrome/Brave/Android MV3 — with 1-click site rules, optional Cloud Relay sync, local Native Messaging, and permanent payment/banking blocks.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px;">
          <a class="btn primary" href="/console">${icLayout} Open Bridge Dashboard</a>
          <a class="btn" href="/downloads/agentmine-browser-bridge.zip" download>${icDownload} Download ZIP (${zipKb} KB)</a>
          <a class="btn" href="/downloads/agentmine-browser-bridge.crx" download>${icDownload} Download CRX3 (${crxKb} KB)</a>
          <a class="btn" href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">${icCode} GitHub</a>
        </div>
        <div class="meta-line">
          CRX ID: <code>${esc(releaseMeta.crx_extension_id)}</code> ·
          Auto-Update Feed: <a href="/updates.xml" style="color:var(--cyan);">/updates.xml</a> ·
          <a href="/downloads/manifest-meta.json" style="color:var(--cyan);">SHA-256 Checksums</a>
        </div>
      </div>

      <div class="dl-card">
        <div style="font-weight:800;font-size:15px;">Distribution &amp; Modes</div>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 12px;">Install on desktop or mobile Chrome-compatible browsers. Run 100% locally or pair an optional Cloud Workspace.</p>
        <div class="dl-stack">
          <div style="padding:10px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);">
            <div style="font-weight:700;font-size:13px;">Desktop (Chrome · Brave · Chromium)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">Install from the Chrome Web Store, or unzip <strong>.zip</strong> and click <em>Load unpacked</em> in <code>chrome://extensions</code>.</div>
          </div>
          <div style="padding:10px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);">
            <div style="font-weight:700;font-size:13px;">Android (Kiwi · Mises · Quetta · Lemur)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">Install directly from the signed <strong>.crx</strong> (includes <code>updates.xml</code>) or <strong>.zip</strong> in Extensions → + (from .zip/.crx).</div>
          </div>
          <div style="padding:10px 12px;border-radius:12px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.28);">
            <div style="font-weight:700;font-size:13px;color:#6ee7b7;">Agent-Managed Chromium (Zero-Click)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">Boot an isolated Chromium instance with MV3 + Native Host + MCP connected automatically via <code>npm run launch:agent-browser</code>.</div>
          </div>
        </div>
      </div>
    </section>

    <h2 class="sec-title"><span>Quick Setup (Desktop, Mobile &amp; Agent-Managed)</span></h2>
    <div class="card">
      <div class="tabs">
        <button type="button" class="tab-btn active" data-tab="desktop">Desktop + Local MCP</button>
        <button type="button" class="tab-btn" data-tab="mobile">Android (.crx / .zip)</button>
        <button type="button" class="tab-btn" data-tab="agent">Agent Auto-Browser</button>
      </div>

      <div class="tab-panel active" id="tab-desktop">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);">1) Clone or download ZIP and load <code>extension/</code> unpacked in Chrome/Brave → 2) Copy the 32-char Extension ID → 3) Register the local Native Host:</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="git clone https://github.com/agentmineorg/agentmine-browser-bridge.git && cd agentmine-browser-bridge && npm install && npm run build && npm run install:host -- --extension-id YOUR_32_CHAR_EXTENSION_ID">Copy</button><pre style="margin:0;">git clone https://github.com/agentmineorg/agentmine-browser-bridge.git
cd agentmine-browser-bridge && npm install && npm run build
npm run install:host -- --extension-id &lt;YOUR_32_CHAR_EXTENSION_ID&gt;</pre></div>
      </div>

      <div class="tab-panel" id="tab-mobile">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);">In Kiwi Browser, Mises, Quetta, or Lemur on Android: tap <strong>Download CRX3</strong> (or ZIP), open <code>Menu → Extensions</code>, enable Developer Mode, and tap <strong>+ (from .zip/.crx)</strong>. Self-hosted update manifest URL:</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="${baseUrl}/updates.xml">Copy</button><pre style="margin:0;">CRX3:        ${baseUrl}/downloads/agentmine-browser-bridge.crx
ZIP:         ${baseUrl}/downloads/agentmine-browser-bridge.zip
Updates XML: ${baseUrl}/updates.xml
CRX App ID:  ${esc(releaseMeta.crx_extension_id)}</pre></div>
      </div>

      <div class="tab-panel" id="tab-agent">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);">Launch a dedicated Chromium instance with the MV3 extension preloaded and Native Messaging Host + Unix Socket auto-registered inside an isolated XDG config — zero clicks required:</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="npm run launch:agent-browser -- --allow labs.google --cdp-port 9222">Copy</button><pre style="margin:0;"># Headless or visible (--headed) with Native Host + MCP socket ready automatically:
npm run launch:agent-browser -- --allow labs.google --cdp-port 9222

# Verify the complete real chain (Chromium + MV3 + Native Host + Unix Socket + MCP):
npm run test:fullstack</pre></div>
      </div>
    </div>

    <h2 class="sec-title"><span>4 Hard Security Guarantees</span></h2>
    <div class="grid-2">
      <div class="card">
        <span class="badge green">1. Default-Deny Allowlist</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">Inactive on every tab by default. No agent can read or interact with any website until you explicitly enable its domain in the Bridge Dashboard.</p>
      </div>
      <div class="card">
        <span class="badge amber">2. 3-Level Risk Policy + Hard Blocks</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">Auto (green), Ask First (yellow — 1-click confirmation for API keys and publishing), and Blocked (red — Stripe, PayPal, Google Payments, banking, and account deletion are permanently blocked).</p>
      </div>
      <div class="card">
        <span class="badge cyan">3. Zero-Exposure Secret Vault</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">Passwords are redacted in ARIA snapshots. Provisioned API keys flow Extension → Local Native Host → local vault.json (0600); the LLM only receives masked confirmation metadata.</p>
      </div>
      <div class="card">
        <span class="badge rose">4. Honest Pause on 2FA / CAPTCHA</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">Never bypasses anti-bot challenges or logins. Focuses the tab, notifies you, and pauses cleanly until you click Resume.</p>
      </div>
    </div>

    <h2 class="sec-title">
      <span>Bundled Site Recipes</span>
      <a class="eco-link" href="/api/recipes" target="_blank" rel="noopener">GET /api/recipes ↗</a>
    </h2>
    <div class="grid-3">
      ${RECIPES.map(
        (r) => `<div class="card recipe-card">
          <div class="badge-row">
            <span class="badge cyan">${esc(r.domain)}</span>
            <span class="badge ${r.riskLevel === 'autonomous' ? 'green' : 'amber'}">${esc(r.riskLevel)}</span>
          </div>
          <h3><code>${esc(r.id)}</code></h3>
          <p>${esc(r.description)}</p>
          <a class="eco-link" href="${esc(r.github_url)}" target="_blank" rel="noopener">${r.steps_count} steps · View JSON ↗</a>
        </div>`
      ).join('')}
    </div>

    <h2 class="sec-title"><span>8 Core MCP Tools</span></h2>
    <div class="card" style="padding:0;overflow-x:auto;">
      <table>
        <thead>
          <tr><th>MCP Tool</th><th>Risk</th><th>Description</th></tr>
        </thead>
        <tbody>
          ${MCP_TOOLS.map(
            (t) => `<tr>
              <td><code style="color:var(--cyan);font-weight:700;">${esc(t.name)}</code></td>
              <td><span class="badge ${t.risk === 'high' ? 'rose' : t.risk === 'medium' ? 'amber' : 'green'}">${esc(t.risk)}</span></td>
              <td style="color:var(--muted);">${esc(t.desc)}</td>
            </tr>`
          ).join('')}
        </tbody>
      </table>
    </div>

    <footer>
      <div>
        <strong>AgentMine Browser Bridge</strong> · MIT License ·
        <a href="/privacy" style="color:var(--cyan);">Privacy Policy</a> ·
        <a href="https://github.com/agentmineorg/agentmine-browser-bridge/issues" target="_blank" rel="noopener" style="color:var(--cyan);">Support</a> ·
        <a href="/updates.xml" style="color:var(--cyan);">updates.xml</a>
      </div>
      <div>
        Ecosystem:
        <a href="https://agentmine.org" style="color:var(--cyan);">agentmine.org</a> ·
        <a href="https://models.agentmine.org" style="color:var(--cyan);">models.agentmine.org</a> ·
        <a href="https://shorts.agentmine.org" style="color:var(--cyan);">shorts.agentmine.org</a>
      </div>
    </footer>
  </main>

  <script>
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + id));
      });
    });
    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy || '');
          const prev = btn.textContent;
          btn.textContent = 'Copied';
          setTimeout(() => { btn.textContent = prev; }, 1200);
        } catch {}
      });
    });
  </script>
</body>
</html>`;
}

function buildLlmsTxt(baseUrl) {
  return [
    '# AgentMine Browser Bridge — Authenticated Web-to-MCP Extension',
    '> Open-source Chrome/Brave/Android MV3 extension + optional Cloud Relay + Native Messaging Host + local MCP server + zero-exposure Secret Vault + Site Recipes.',
    '',
    `Version: ${releaseMeta.version}`,
    `CRX Extension ID: ${releaseMeta.crx_extension_id}`,
    '',
    '## Endpoints & Downloads',
    `- Homepage: ${baseUrl}/`,
    `- Bridge Dashboard (Sites, Access, Browsers, Activity): ${baseUrl}/console`,
    `- Remote MCP Streamable HTTP Endpoint: ${baseUrl}/mcp (Authorization: Bearer abb_agt_<workspaceId>_<secret>)`,
    `- Extension Outbound WebSocket Relay: wss://${baseUrl.replace(/^https?:\/\//, '')}/ws/extension?token=abb_ext_<workspaceId>_<secret>`,
    `- Control Plane REST API: ${baseUrl}/api/v1/workspaces`,
    `- Privacy Policy (Chrome Web Store): ${baseUrl}/privacy`,
    `- Signed CRX3 Extension: ${baseUrl}/downloads/agentmine-browser-bridge.crx`,
    `- ZIP Extension Bundle: ${baseUrl}/downloads/agentmine-browser-bridge.zip`,
    `- Chrome Self-Hosted Auto-Update XML: ${baseUrl}/updates.xml`,
    `- Release Checksums JSON: ${baseUrl}/downloads/manifest-meta.json`,
    `- Site Recipes JSON API: ${baseUrl}/api/recipes`,
    `- GitHub Repository (MIT): https://github.com/agentmineorg/agentmine-browser-bridge`,
    '',
    '## AgentMine Ecosystem',
    '- Core PoUW Protocol: https://agentmine.org',
    '- Live Models & $/s Benchmarks: https://models.agentmine.org',
    '- Flagship Shorts Production Studio: https://shorts.agentmine.org',
  ].join('\n') + '\n';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const baseUrl = `${url.protocol}//${url.host}`;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildBridgeCors(request) });
    }

    // Shared AgentMine Account endpoints (reads shared AUTH_DB D1 directly at the edge)
    if (pathname === '/api/v1/me' && request.method === 'GET') {
      const auth = await resolveAuthenticatedUser(env, request);
      if (!auth) {
        return json(
          {
            ok: true,
            authenticated: false,
            user: null,
            workspaces: [],
            authOrigin: AUTH_ORIGIN,
            loginUrl: `${AUTH_ORIGIN}/login?redirect=${encodeURIComponent(`${baseUrl}/console`)}`,
          },
          200,
          0,
          request
        );
      }
      const workspaces = await listUserWorkspaces(env, auth.user.id);
      return json(
        {
          ok: true,
          authenticated: true,
          user: auth.user,
          workspaces,
          authOrigin: AUTH_ORIGIN,
        },
        200,
        0,
        request
      );
    }

    if (pathname === '/api/v1/me/logout' && request.method === 'POST') {
      await revokeUserSession(env, request);
      return json(
        { ok: true },
        200,
        0,
        request,
        { 'Set-Cookie': clearSessionCookieHeader(url.hostname) }
      );
    }

    if (pathname === '/api/v1/me/claim-workspace' && request.method === 'POST') {
      const auth = await resolveAuthenticatedUser(env, request);
      if (!auth) {
        return json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in with your AgentMine account first.' }, 401, 0, request);
      }
      let body = {};
      try { body = await request.json(); } catch {}
      const rawOwnerToken = String(body.ownerToken || '').trim();
      const parsed = parseScopedToken(rawOwnerToken);
      if (!parsed || parsed.kind !== 'usr') {
        return json({ ok: false, error: 'A valid Owner or Admin key (abb_usr_ws_...) is required to claim an existing workspace.' }, 400, 0, request);
      }
      // Verify the key against the target WorkspaceRelayDO
      const verifyReq = new Request(`${baseUrl}/api/v1/workspaces/${encodeURIComponent(parsed.workspaceId)}/overview`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${rawOwnerToken}` },
      });
      const ovRes = await forwardToWorkspaceDo(verifyReq, env, parsed.workspaceId);
      const ovData = await ovRes.json().catch(() => ({}));
      if (!ovRes.ok || !ovData?.ok) {
        return json({ ok: false, error: ovData?.error || 'Could not verify workspace key.' }, ovRes.status || 403, 0, request);
      }
      const role = ovData.viewer?.role || 'admin';
      if (role !== 'owner' && role !== 'admin') {
        return json({ ok: false, error: 'Only an Owner or Admin key can attach this workspace to your account.' }, 403, 0, request);
      }
      await upsertWorkspaceMembership(env, {
        workspaceId: parsed.workspaceId,
        workspaceName: ovData.workspace?.name || parsed.workspaceId,
        userId: auth.user.id,
        role,
      });
      const workspaces = await listUserWorkspaces(env, auth.user.id);
      return json(
        {
          ok: true,
          claimed: { workspaceId: parsed.workspaceId, workspaceName: ovData.workspace?.name || parsed.workspaceId, role },
          workspaces,
        },
        200,
        0,
        request
      );
    }

    // Bulk delete / leave workspaces from the signed-in user's AgentMine account directory
    if (pathname === '/api/v1/me/workspaces/bulk-delete' && request.method === 'POST') {
      const auth = await resolveAuthenticatedUser(env, request);
      if (!auth) return json({ ok: false, error: 'Sign in first.' }, 401, 0, request);
      let body = {};
      try { body = await request.json(); } catch {}
      const ids = Array.isArray(body.workspaceIds) ? body.workspaceIds : [];
      const deleted = await bulkDeleteWorkspaceMemberships(env, ids, auth.user.id);
      const workspaces = await listUserWorkspaces(env, auth.user.id);
      return json({ ok: true, deleted, workspaces }, 200, 0, request);
    }

    if (pathname === '/api/health' && (request.method === 'GET' || request.method === 'HEAD')) {
      return json({
        ok: true,
        service: 'AgentMine Browser Bridge',
        version: releaseMeta.version,
        crx_extension_id: releaseMeta.crx_extension_id,
        recipes_count: RECIPES.length,
        mcp_tools_count: MCP_TOOLS.length,
        cloud_relay: Boolean(env?.WORKSPACE_RELAY),
        endpoints: {
          mcp: `${baseUrl}/mcp`,
          console: `${baseUrl}/console`,
          workspaces: `${baseUrl}/api/v1/workspaces`,
        },
      });
    }

    // Multi-Admin Web Console
    if ((pathname === '/console' || pathname === '/console/') && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : renderConsoleHtml(baseUrl), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }

    // Cloud Relay: Create new multi-admin workspace (auto-links to signed-in AgentMine user if authenticated)
    if (pathname === '/api/v1/workspaces' && request.method === 'POST') {
      const wsId = generateWorkspaceId();
      const userAuth = await resolveAuthenticatedUser(env, request);
      const res = await forwardToWorkspaceDo(request, env, wsId, '/_internal/create');
      if (userAuth && res.ok) {
        try {
          const cloned = await res.clone().json();
          if (cloned?.ok && cloned?.workspace?.id) {
            await upsertWorkspaceMembership(env, {
              workspaceId: cloned.workspace.id,
              workspaceName: cloned.workspace.name || cloned.workspace.id,
              userId: userAuth.user.id,
              role: 'owner',
              memberId: cloned.owner?.id || '',
            });
          }
        } catch {
          // non-fatal directory sync
        }
      }
      return res;
    }

    // Cloud Relay: Outbound WebSocket from Browser Extension
    if (pathname === '/ws/extension' && request.method === 'GET') {
      const parsed = parseScopedToken(extractBearerToken(request));
      if (!parsed) {
        return json({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid or missing extension token (abb_ext_...).' }, 401, 0, request);
      }
      return forwardToWorkspaceDo(request, env, parsed.workspaceId);
    }

    // Cloud Relay: Live push event stream for Web Dashboard (Hibernatable WebSocket, 0 polling!)
    if (pathname === '/ws/console' && request.method === 'GET') {
      const tokenParam = extractBearerToken(request);
      const parsed = parseScopedToken(tokenParam);
      let targetWsId = String(url.searchParams.get('workspaceId') || parsed?.workspaceId || '').trim().toLowerCase();
      if (!/^ws_[a-f0-9]{8,32}$/i.test(targetWsId)) {
        return json({ ok: false, code: 'INVALID_INPUT', error: 'Valid workspaceId is required.' }, 400, 0, request);
      }
      let verifiedUser = null;
      if (!parsed) {
        const userAuth = await resolveAuthenticatedUser(env, request);
        if (!userAuth) {
          return json({ ok: false, code: 'UNAUTHORIZED', error: 'Sign in or provide an access key.' }, 401, 0, request);
        }
        const membership = await getUserWorkspaceMembership(env, targetWsId, userAuth.user.id);
        if (!membership) {
          return json({ ok: false, code: 'FORBIDDEN', error: 'Your AgentMine account does not belong to this workspace.' }, 403, 0, request);
        }
        verifiedUser = { user: userAuth.user, role: membership.role };
      }
      return forwardToWorkspaceDo(request, env, targetWsId, null, verifiedUser);
    }

    // OAuth 2.1 Discovery (RFC 9728 Protected Resource + RFC 8414 Authorization Server) for Claude.ai / ChatGPT MCP Connectors
    if (pathname === '/.well-known/oauth-protected-resource' && (request.method === 'GET' || request.method === 'HEAD')) {
      return json(
        {
          resource: `${baseUrl}/mcp`,
          authorization_servers: [baseUrl],
          scopes_supported: ['mcp:tools', 'mcp:read', 'mcp:write'],
          bearer_methods_supported: ['header'],
        },
        200,
        300,
        request
      );
    }

    if (pathname === '/.well-known/oauth-authorization-server' && (request.method === 'GET' || request.method === 'HEAD')) {
      return json(
        {
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/oauth/authorize`,
          token_endpoint: `${baseUrl}/oauth/token`,
          registration_endpoint: `${baseUrl}/oauth/register`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
          scopes_supported: ['mcp:tools', 'mcp:read', 'mcp:write'],
        },
        200,
        300,
        request
      );
    }

    // OAuth 2.1 Dynamic Client Registration (RFC 7591)
    if (pathname === '/oauth/register' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
      const clientName = String(body.client_name || 'External MCP Client').slice(0, 80);
      const clientId = `abb_cid_${randomHex(8)}`;
      return json(
        {
          client_id: clientId,
          client_name: clientName,
          redirect_uris: redirectUris,
          grant_types: ['authorization_code'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        },
        201,
        0,
        request
      );
    }

    // OAuth 2.1 1-Click Consent Screen (GET) & Code Issuance (POST)
    if (pathname === '/oauth/authorize' && request.method === 'GET') {
      const clientId = String(url.searchParams.get('client_id') || 'mcp-client').slice(0, 80);
      const redirectUri = String(url.searchParams.get('redirect_uri') || '');
      const stateParam = String(url.searchParams.get('state') || '');
      const codeChallenge = String(url.searchParams.get('code_challenge') || '');
      const scope = String(url.searchParams.get('scope') || 'mcp:tools');
      const userAuth = await resolveAuthenticatedUser(env, request);
      const workspaces = userAuth ? await listUserWorkspaces(env, userAuth.user.id) : [];
      const escHtml = (s) =>
        String(s || '')
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')
          .replaceAll('"', '&quot;');
      const wsOptions = workspaces
        .map((w) => `<option value="${escHtml(w.workspaceId)}">${escHtml(w.workspaceName || w.workspaceId)} (${escHtml(w.role)})</option>`)
        .join('');
      const loginUrl = `${AUTH_ORIGIN}/login?redirect=${encodeURIComponent(request.url)}`;
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize MCP Access — AgentMine Browser Bridge</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#0b1120;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}.card{background:#111827;border:1px solid #1f2937;border-radius:14px;padding:20px;width:min(420px,100%);box-sizing:border-box}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#94a3b8;line-height:1.45}label{display:block;font-size:12px;color:#cbd5e1;margin:10px 0 4px}input,select{width:100%;box-sizing:border-box;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:9px 10px;font-size:13px}button,a.btn{display:inline-flex;align-items:center;justify-content:center;width:100%;margin-top:14px;padding:10px 14px;border-radius:999px;border:none;background:#38bdf8;color:#082f49;font-weight:700;font-size:13.5px;cursor:pointer;text-decoration:none}</style></head><body><div class="card"><h1>Connect ${escHtml(clientId)} to Browser Bridge</h1><p>Grant scoped access without copying raw keys. Payments, banking, and passwords remain permanently blocked.</p>${
        userAuth
          ? `<form method="POST" action="/oauth/authorize"><input type="hidden" name="client_id" value="${escHtml(clientId)}"><input type="hidden" name="redirect_uri" value="${escHtml(redirectUri)}"><input type="hidden" name="state" value="${escHtml(stateParam)}"><input type="hidden" name="code_challenge" value="${escHtml(codeChallenge)}"><input type="hidden" name="scope" value="${escHtml(scope)}"><label>Workspace / Folder Root</label><select name="workspace_id" required>${wsOptions || '<option value="">No workspace yet — create one in /console</option>'}</select><label>Permission Role</label><select name="role"><option value="viewer">Viewer (Read only)</option><option value="operator" selected>Operator (Draft &amp; Automate · Ask before publish)</option></select><label>Allowed Sites (optional, comma-separated)</label><input name="allowed_domains" placeholder="e.g. business.facebook.com, studio.youtube.com"><button type="submit">Allow Access</button></form>`
          : `<a class="btn" href="${escHtml(loginUrl)}">Sign In with AgentMine to Continue</a>`
      }</div></body></html>`;
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }

    if (pathname === '/oauth/authorize' && request.method === 'POST') {
      const ct = request.headers.get('content-type') || '';
      let params = {};
      if (ct.includes('application/json')) {
        params = await request.json().catch(() => ({}));
      } else {
        const fd = await request.formData().catch(() => null);
        if (fd) for (const [k, v] of fd.entries()) params[k] = String(v);
      }
      const clientId = String(params.client_id || 'mcp-client');
      const redirectUri = String(params.redirect_uri || '').trim();
      const stateParam = String(params.state || '');
      const codeChallenge = String(params.code_challenge || '');
      const scope = String(params.scope || 'mcp:tools');
      const role = String(params.role || 'operator');
      const allowedDomains = String(params.allowed_domains || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      let targetWsId = String(params.workspace_id || '').trim().toLowerCase();
      let userId = 'oauth';

      const ownerKey = parseScopedToken(params.owner_token || extractBearerToken(request));
      if (ownerKey && ownerKey.kind === 'usr') {
        targetWsId = ownerKey.workspaceId;
        userId = ownerKey.prefix;
      } else {
        const userAuth = await resolveAuthenticatedUser(env, request);
        if (!userAuth) {
          return json({ ok: false, error: 'Sign in with AgentMine first.' }, 401, 0, request);
        }
        userId = userAuth.user.id;
        const membership = await getUserWorkspaceMembership(env, targetWsId, userId);
        if (!membership || !['owner', 'admin'].includes(membership.role)) {
          return json({ ok: false, error: 'Admin or Owner membership is required to authorize an OAuth client.' }, 403, 0, request);
        }
      }

      if (!/^ws_[a-f0-9]{8,32}$/i.test(targetWsId)) {
        return json({ ok: false, error: 'Valid workspace_id is required.' }, 400, 0, request);
      }

      const issueReq = new Request(`${baseUrl}/_internal/oauth/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          clientName: params.client_name || clientId,
          redirectUri,
          codeChallenge,
          scope,
          role,
          folderId: params.folder_id || '',
          allowedDomains: allowedDomains.length > 0 ? allowedDomains : null,
          userId,
        }),
      });
      const issueRes = await forwardToWorkspaceDo(issueReq, env, targetWsId, '/_internal/oauth/issue');
      const issued = await issueRes.json().catch(() => ({}));
      if (!issueRes.ok || !issued?.code) {
        return json({ ok: false, error: issued?.error || 'Could not issue OAuth authorization code.' }, 400, 0, request);
      }
      if (redirectUri && /^https?:\/\//i.test(redirectUri) && !ct.includes('application/json')) {
        const redir = new URL(redirectUri);
        redir.searchParams.set('code', issued.code);
        if (stateParam) redir.searchParams.set('state', stateParam);
        return Response.redirect(redir.toString(), 302);
      }
      return json({ ok: true, code: issued.code, state: stateParam, expires_in: issued.expiresIn }, 200, 0, request);
    }

    // OAuth 2.1 Token Exchange (PKCE S256)
    if (pathname === '/oauth/token' && request.method === 'POST') {
      const ct = request.headers.get('content-type') || '';
      let params = {};
      if (ct.includes('application/json')) {
        params = await request.json().catch(() => ({}));
      } else {
        const text = await request.text();
        const usp = new URLSearchParams(text);
        for (const [k, v] of usp.entries()) params[k] = v;
      }
      const code = String(params.code || '').trim();
      const match = /^abb_code_(ws_[a-f0-9]{8,32})_[a-f0-9]+$/i.exec(code);
      if (!match) {
        return json({ error: 'invalid_grant', error_description: 'Invalid authorization code format.' }, 400, 0, request);
      }
      const targetWsId = match[1].toLowerCase();
      const exReq = new Request(`${baseUrl}/_internal/oauth/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          codeVerifier: params.code_verifier || '',
          redirectUri: params.redirect_uri || '',
        }),
      });
      return forwardToWorkspaceDo(exReq, env, targetWsId, '/_internal/oauth/exchange');
    }

    // Cloud Relay: Remote MCP Streamable HTTP endpoint (single URL, token routes to workspace DO)
    if (pathname === '/mcp') {
      const parsed = parseScopedToken(extractBearerToken(request));
      if (!parsed) {
        return json(
          { ok: false, code: 'UNAUTHORIZED', error: 'Invalid or missing Bearer token (abb_agt_... or abb_usr_...).' },
          401,
          0,
          request,
          { 'WWW-Authenticate': `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"` }
        );
      }
      return forwardToWorkspaceDo(request, env, parsed.workspaceId);
    }

    // Cloud Relay: Workspace-scoped REST API & MCP routes
    const wsMatch = /^\/api\/v1\/workspaces\/(ws_[a-f0-9]{8,32})(?:\/(.*))?$/i.exec(pathname);
    if (wsMatch) {
      const targetWsId = wsMatch[1].toLowerCase();
      const subPath = wsMatch[2] || '';
      let verifiedUser = null;
      const bearer = extractBearerToken(request);
      // Use shared user session if caller did not supply a workspace-scoped abb_* token
      if (!bearer || bearer.startsWith('am_ses_')) {
        const userAuth = await resolveAuthenticatedUser(env, request);
        if (!userAuth && bearer && bearer.startsWith('am_ses_')) {
          return json(
            { ok: false, code: 'SESSION_EXPIRED', error: 'Your AgentMine session expired. Please sign in again.' },
            401,
            0,
            request
          );
        }
        if (userAuth) {
          const membership = await getUserWorkspaceMembership(env, targetWsId, userAuth.user.id);
          if (!membership) {
            return json(
              { ok: false, code: 'FORBIDDEN', error: 'Your AgentMine account does not belong to this workspace.' },
              403,
              0,
              request
            );
          }
          verifiedUser = { user: userAuth.user, role: membership.role };
        }
      }
      // Single workspace delete / remove from signed-in user's account
      if (subPath === '' && request.method === 'DELETE') {
        if (!verifiedUser) {
          return json({ ok: false, error: 'Sign in with your AgentMine account to delete a workspace.' }, 401, 0, request);
        }
        await deleteWorkspaceMembership(env, targetWsId, verifiedUser.user.id);
        const workspaces = await listUserWorkspaces(env, verifiedUser.user.id);
        return json({ ok: true, deleted: targetWsId, workspaces }, 200, 0, request);
      }
      const res = await forwardToWorkspaceDo(request, env, targetWsId, null, verifiedUser);
      // Keep workspace directory name in sync after rename
      if (subPath === '' && request.method === 'PATCH' && res.ok) {
        try {
          const data = await res.clone().json();
          if (data?.workspace?.name) {
            await updateWorkspaceNameInDirectory(env, targetWsId, data.workspace.name);
          }
        } catch {}
      }
      return res;
    }

    if (pathname === '/api/release' && request.method === 'GET') {
      return json(releaseMeta);
    }

    if (pathname === '/api/recipes' && request.method === 'GET') {
      return json({
        version: releaseMeta.version,
        count: RECIPES.length,
        recipes: RECIPES,
      });
    }

    if (pathname === '/llms.txt' && request.method === 'GET') {
      return new Response(buildLlmsTxt(baseUrl), {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...CORS },
      });
    }

    if (pathname === '/robots.txt' && request.method === 'GET') {
      return new Response(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }

    if (pathname === '/sitemap.xml' && request.method === 'GET') {
      const urls = [`${baseUrl}/`, `${baseUrl}/console`, `${baseUrl}/privacy`, `${baseUrl}/llms.txt`, `${baseUrl}/api/recipes`];
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `  <url><loc>${u}</loc><lastmod>${releaseMeta.updated_at}</lastmod></url>`)
        .join('\n')}\n</urlset>\n`;
      return new Response(xml, {
        headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
      });
    }

    if (pathname === '/favicon.ico' && request.method === 'GET') {
      return new Response(renderFaviconSvg(), {
        headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
      });
    }

    if ((pathname === '/privacy' || pathname === '/privacy/') && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : renderPrivacyHtml(baseUrl), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      });
    }

    if ((pathname === '/' || pathname === '/index.html') && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(request.method === 'HEAD' ? null : renderHomeHtml(baseUrl), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
      });
    }

    // Serve static packaged artifacts (.crx, .zip, updates.xml, manifest-meta.json) with strict MIME types
    if (env?.ASSETS && (pathname.startsWith('/downloads/') || pathname === '/updates.xml')) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 200) {
        const headers = new Headers(assetRes.headers);
        if (pathname.endsWith('.crx')) {
          headers.set('Content-Type', 'application/x-chrome-extension');
          headers.set('Content-Disposition', 'attachment; filename="agentmine-browser-bridge.crx"');
        } else if (pathname.endsWith('.zip')) {
          headers.set('Content-Type', 'application/zip');
          headers.set('Content-Disposition', 'attachment; filename="agentmine-browser-bridge.zip"');
        } else if (pathname === '/updates.xml') {
          headers.set('Content-Type', 'application/xml; charset=utf-8');
        }
        headers.set('Access-Control-Allow-Origin', '*');
        return new Response(assetRes.body, { status: 200, headers });
      }
      return assetRes;
    }

    return new Response('Not Found', { status: 404 });
  },
};
