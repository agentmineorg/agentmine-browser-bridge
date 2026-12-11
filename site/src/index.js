import releaseMeta from '../public/downloads/manifest-meta.json' with { type: 'json' };
import flowRecipe from '../../recipes/google-flow.generate-short.json' with { type: 'json' };
import keyRecipe from '../../recipes/provider-api-key.provision.json' with { type: 'json' };
import ytRecipe from '../../recipes/youtube-studio.upload-short.json' with { type: 'json' };
import nuanceRecipe from '../../recipes/social-post.extract-nuance.json' with { type: 'json' };
import { WorkspaceRelayDO } from './relay-do.js';
import {
  extractBearerToken,
  generateWorkspaceId,
  parseScopedToken,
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

const RECIPES = [flowRecipe, keyRecipe, ytRecipe, nuanceRecipe].map((r) => ({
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
  { name: 'browser_list_tabs', risk: 'low', desc_es: 'Lista solo pestañas abiertas de dominios activados en tu allowlist.', desc_en: 'Lists open tabs strictly from domains enabled in your allowlist.' },
  { name: 'browser_snapshot_a11y', risk: 'low', desc_es: 'Extrae árbol ARIA compacto con refIds estables y redacta campos secretos.', desc_en: 'Extracts a compact ARIA tree with stable refIds and redacts password/secret inputs.' },
  { name: 'browser_act', risk: 'medium', desc_es: 'Ejecuta click, fill, select, wait_for, scroll o press_key respetando la política del dominio.', desc_en: 'Executes click, fill, select, wait_for, scroll, or press_key under domain risk policy.' },
  { name: 'browser_run_recipe', risk: 'medium', desc_es: 'Corre una Site Recipe declarativa con fallback ui_drift_fallback si cambia la web.', desc_en: 'Runs a declarative Site Recipe with ui_drift_fallback if the target UI changes.' },
  { name: 'browser_download_to', risk: 'low', desc_es: 'Guarda descargas en raíces locales permitidas (con protección anti path-traversal).', desc_en: 'Saves downloads strictly inside allowed local roots (path-traversal protected).' },
  { name: 'browser_capture_secret_to_vault', risk: 'high', desc_es: 'Con confirmación 1-clic, guarda API keys directo en Secret Vault (0600) sin exponerlas al LLM.', desc_en: 'After 1-click confirmation, saves API keys directly to Secret Vault (0600) with zero LLM exposure.' },
  { name: 'browser_request_human_step', risk: 'pause', desc_es: 'Enfoca la pestaña y pausa limpiamente ante 2FA, login o CAPTCHA hasta que pulses Reanudar.', desc_en: 'Focuses the tab and pauses cleanly on 2FA, login, or CAPTCHA until you click Resume.' },
  { name: 'browser_analyze_post_nuance', risk: 'low', desc_es: 'Modo Contra-Ruido con Matiz (solo lectura): separa verdad vs. sesgo y redacta respuesta empática + guion 35s sin auto-publicar.', desc_en: 'Nuance / Contra-Ruido mode (read-only): separates valid truth vs. missing context and drafts an empathetic reply + 35s script without auto-posting.' },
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

function renderPrivacyHtml(baseUrl, lang = 'en') {
  const isEn = lang === 'en';
  const title = isEn
    ? 'Privacy Policy — Autonomous Browser Bridge (AgentMine)'
    : 'Política de Privacidad — Autonomous Browser Bridge (AgentMine)';
  return `<!doctype html>
<html lang="${isEn ? 'en' : 'es'}">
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
    .wrap { max-width:820px; margin:0 auto; padding:32px 18px 72px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:24px; margin-top:18px; }
    h1 { margin:0 0 8px; font-size:28px; letter-spacing:-0.02em; }
    h2 { margin:22px 0 8px; font-size:18px; color:var(--cyan); }
    p, li { color:#cbd5e1; font-size:14.5px; }
    .pill { display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:700; background:rgba(16,185,129,0.14); color:#6ee7b7; border:1px solid rgba(16,185,129,0.35); }
    .top { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:20px; }
  </style>
</head>
<body>
  <main class="wrap">
    <div class="top">
      <a href="/">← ${isEn ? 'Back to bridge.agentmine.org' : 'Volver a bridge.agentmine.org'}</a>
      <a href="/privacy?lang=${isEn ? 'es' : 'en'}">🌐 ${isEn ? 'Ver en Español' : 'Read in English'}</a>
    </div>
    <span class="pill">100% Local-First · Zero Telemetry</span>
    <h1 style="margin-top:10px;">${esc(title)}</h1>
    <p style="color:var(--muted);">Effective date / Fecha de vigencia: ${esc(releaseMeta.updated_at)} · Extension: <strong>Autonomous Browser Bridge</strong> (AgentMine)</p>

    <div class="card">
      <h2>1. ${isEn ? 'No Remote Data Collection' : 'Sin recolección de datos remotos'}</h2>
      <p>${
        isEn
          ? 'Autonomous Browser Bridge operates 100% locally on your device. The extension does NOT send browsing history, cookies, page DOM content, screenshots, credentials, analytics, or telemetry to AgentMine servers or any third-party cloud service.'
          : 'Autonomous Browser Bridge opera 100% de forma local en tu dispositivo. La extensión NO envía historial de navegación, cookies, contenido DOM, capturas de pantalla, credenciales, analítica ni telemetría a servidores de AgentMine ni a terceros.'
      }</p>

      <h2>2. ${isEn ? 'How Permissions Are Used' : 'Cómo se usan los permisos'}</h2>
      <ul>
        <li><strong>activeTab, tabs, scripting:</strong> ${isEn ? 'Used exclusively on domains you explicitly enable in the default-deny allowlist to build ARIA snapshots and run requested actions.' : 'Usados exclusivamente en los dominios que actives explícitamente en la allowlist (inactiva por defecto) para leer el árbol ARIA y ejecutar acciones solicitadas.'}</li>
        <li><strong>nativeMessaging:</strong> ${isEn ? 'Communicates strictly with your local Native Messaging Host (com.agentmine.browser_bridge) over local stdin/stdout and a user-private Unix socket (0600).' : 'Comunica estrictamente con tu Native Messaging Host local (com.agentmine.browser_bridge) por stdin/stdout local y socket Unix privado del usuario (0600).'}</li>
        <li><strong>storage:</strong> ${isEn ? 'Stores your domain allowlist, risk levels, and pause state locally via chrome.storage.local.' : 'Guarda tu allowlist de dominios, niveles de riesgo y estado de pausa localmente en chrome.storage.local.'}</li>
        <li><strong>downloads & notifications:</strong> ${isEn ? 'Saves user-requested media downloads strictly inside bounded local folders and notifies you whenever 1-click approval or 2FA/CAPTCHA human pause is needed.' : 'Guarda descargas solicitadas solo dentro de carpetas locales permitidas y te notifica cuando se requiere confirmación 1-clic o pausa humana por 2FA/CAPTCHA.'}</li>
      </ul>

      <h2>3. ${isEn ? 'Zero-Exposure Secret Handling' : 'Manejo Zero-Exposure de secretos'}</h2>
      <p>${
        isEn
          ? 'Password fields are automatically redacted ([REDACTED_SECRET_FIELD]) in ARIA snapshots. When capturing a provider API key via 1-click approval, the raw value is written directly from the local Native Host to your local Secret Vault file (0600 permissions) and is never returned to any AI model context or remote server.'
          : 'Los campos de contraseña se redactan automáticamente ([REDACTED_SECRET_FIELD]) en los snapshots ARIA. Al capturar una API key tras tu confirmación de 1 clic, el valor viaja directo del Native Host local a tu archivo local de Secret Vault (permisos 0600) y nunca se devuelve al contexto de ningún modelo IA ni a servidores remotos.'
      }</p>

      <h2>4. ${isEn ? 'Permanent Safety Blocks' : 'Bloqueos permanentes de seguridad'}</h2>
      <p>${
        isEn
          ? 'Payment/checkout pages (Stripe, PayPal, Google Pay), banking/transfers, and account deletion actions are permanently blocked in both the extension and local bridge.'
          : 'Páginas de pago/checkout (Stripe, PayPal, Google Pay), banca/transferencias y borrado de cuentas están bloqueados permanentemente tanto en la extensión como en el bridge local.'
      }</p>

      <h2>5. ${isEn ? 'Open Source Audit & Contact' : 'Código abierto y contacto'}</h2>
      <p>${
        isEn
          ? 'Full source code is auditable under the MIT License at '
          : 'El código fuente completo es auditable bajo licencia MIT en '
      }<a href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">github.com/agentmineorg/agentmine-browser-bridge</a>. Contact: <code>agentmine8@gmail.com</code>.</p>
    </div>
  </main>
</body>
</html>`;
}

function renderHomeHtml(baseUrl, initialLang = 'es') {
  const isEn = initialLang === 'en';
  const title = isEn
    ? 'AgentMine Browser Bridge — Turn Authenticated Web Apps into Local MCP Tools'
    : 'AgentMine Browser Bridge — Convierte Web Apps Autenticadas en Herramientas MCP Locales';
  const desc = isEn
    ? 'Open-source Chrome/Brave/Android MV3 extension + Native Messaging Host + local MCP server with default-deny allowlists, Site Recipes, CRX/ZIP downloads, and zero-exposure Secret Vault.'
    : 'Extensión open-source MV3 para Chrome/Brave/Móvil + Native Messaging Host + servidor MCP local con allowlist por defecto, Site Recipes, descarga CRX/ZIP y Secret Vault zero-exposure.';
  const zipKb = Math.max(1, Math.round((releaseMeta.zip?.size_bytes || 0) / 1024));
  const crxKb = Math.max(1, Math.round((releaseMeta.crx?.size_bytes || 0) / 1024));
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Autonomous Browser Bridge (AgentMine)',
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Linux, macOS, Windows, Android (Kiwi/Mises/Quetta)',
    softwareVersion: releaseMeta.version,
    license: 'https://opensource.org/licenses/MIT',
    url: `${baseUrl}/`,
    downloadUrl: releaseMeta.crx?.url || releaseMeta.zip?.url,
    description: desc,
    publisher: { '@type': 'Organization', name: 'AgentMine', url: 'https://agentmine.org' },
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="${isEn ? 'en' : 'es'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <link rel="canonical" href="${baseUrl}/" />
  <link rel="alternate" hreflang="es" href="${baseUrl}/" />
  <link rel="alternate" hreflang="en" href="${baseUrl}/?lang=en" />
  <link rel="alternate" hreflang="x-default" href="${baseUrl}/" />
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
    .topbar-inner { max-width:1160px; margin:0 auto; padding:12px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:16px; letter-spacing:-0.02em; }
    .brand-icon { width:32px; height:32px; border-radius:10px; background:linear-gradient(135deg,var(--cyan),var(--accent)); display:grid; place-items:center; color:#070910; font-weight:900; }
    .eco-nav { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .eco-link { font-size:12px; font-weight:600; color:var(--muted); padding:6px 10px; border-radius:999px; border:1px solid var(--border); background:var(--surface); transition:all 0.15s; }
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
    .btn.accent { background:linear-gradient(135deg,var(--accent),#f97316); color:#fff; border-color:transparent; }
    .meta-line { font-size:11.5px; color:var(--muted); margin-top:8px; word-break:break-all; }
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
        <a class="eco-link" href="https://agentmine.org">⛏️ AgentMine</a>
        <a class="eco-link" href="https://shorts.agentmine.org">🎬 Shorts</a>
        <a class="eco-link" href="https://models.agentmine.org">📡 Models</a>
        <a class="eco-link" href="https://transparencia.agentmine.org">🏛️ Transparencia</a>
        <a class="eco-link active" href="/">🔌 Bridge</a>
        <a class="eco-link" href="/console">🛡️ Console</a>
        <a class="eco-link" href="/privacy">🔒 <span data-i18n="navPrivacy">${isEn ? 'Privacy' : 'Privacidad'}</span></a>
        <a class="eco-link" href="/api/recipes" target="_blank" rel="noopener">JSON API</a>
        <a class="eco-link" href="/llms.txt" target="_blank" rel="noopener">llms.txt</a>
        <a class="eco-link" href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">GitHub</a>
        <button type="button" class="eco-link" id="lang-btn">🌐 ${isEn ? 'EN' : 'ES'}</button>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <div class="hero-card">
        <div class="badge-row">
          <span class="badge cyan">v${esc(releaseMeta.version)} · MV3 + MCP</span>
          <span class="badge green">100% Local-First</span>
          <span class="badge amber">Zero-Exposure Vault</span>
          <span class="badge rose">MIT Open Source</span>
        </div>
        <h1 data-i18n="heroTitle">${
          isEn
            ? 'Give AI Agents Safe Hands Inside Your Real Browser.'
            : 'Dale a tus Agentes IA Manos Seguras en tu Navegador Real.'
        }</h1>
        <p data-i18n="heroSub">${
          isEn
            ? 'Turn authenticated web apps (Google Flow, YouTube Studio, provider API consoles) into deterministic local MCP tools via Chrome/Brave/Android MV3 + Native Messaging — without exporting cookies or leaking secrets to any LLM.'
            : 'Convierte cualquier web app donde ya tienes sesión activa (Google Flow, YouTube Studio, consolas de API keys) en herramientas MCP locales con allowlist explícita, Site Recipes y captura zero-exposure hacia Secret Vault.'
        }</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px;">
          <a class="btn primary" href="/downloads/agentmine-browser-bridge.crx" download>📦 <span data-i18n="dlCrx">${isEn ? `Download CRX3 (${crxKb} KB)` : `Descargar CRX3 (${crxKb} KB)`}</span></a>
          <a class="btn" href="/downloads/agentmine-browser-bridge.zip" download>🗜️ <span data-i18n="dlZip">${isEn ? `Download ZIP (${zipKb} KB)` : `Descargar ZIP (${zipKb} KB)`}</span></a>
          <a class="btn" href="https://github.com/agentmineorg/agentmine-browser-bridge" target="_blank" rel="noopener">⭐ GitHub</a>
        </div>
        <div class="meta-line">
          CRX ID: <code>${esc(releaseMeta.crx_extension_id)}</code> ·
          Auto-Update Feed: <a href="/updates.xml" style="color:var(--cyan);">/updates.xml</a> ·
          <a href="/downloads/manifest-meta.json" style="color:var(--cyan);">SHA-256 Checksums</a>
        </div>
      </div>

      <div class="dl-card">
        <div style="font-weight:800;font-size:15px;" data-i18n="boxTitle">${
          isEn ? '⚡ Distribution & Auto-Updates' : '⚡ Instalación y Auto-Actualizaciones'
        }</div>
        <p style="font-size:12.5px;color:var(--muted);margin:6px 0 12px;" data-i18n="boxSub">${
          isEn
            ? 'Choose the package format that fits your browser. Every release is signed and verifiable.'
            : 'Elige el formato ideal para tu navegador. Cada paquete incluye hash SHA-256 verificable.'
        }</p>
        <div class="dl-stack">
          <div style="padding:10px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);">
            <div style="font-weight:700;font-size:13px;">📱 Android (Kiwi · Mises · Quetta · Lemur)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;" data-i18n="mobNote">${
              isEn
                ? 'Install directly from the signed <strong>.crx</strong> (includes <code>updates.xml</code>) or <strong>.zip</strong> in Extensions → + (from .zip/.crx).'
                : 'Instala directo desde el <strong>.crx</strong> firmado (incluye <code>updates.xml</code>) o el <strong>.zip</strong> en Extensiones → + (desde .zip/.crx).'
            }</div>
          </div>
          <div style="padding:10px 12px;border-radius:12px;background:var(--surface-2);border:1px solid var(--border);">
            <div style="font-weight:700;font-size:13px;">💻 Desktop (Chrome · Brave · Chromium)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;" data-i18n="deskNote">${
              isEn
                ? 'Unzip <strong>.zip</strong> and click <em>Load unpacked</em> in <code>chrome://extensions</code>, or use Chrome Web Store / Enterprise CRX policy.'
                : 'Descomprime el <strong>.zip</strong> y usa <em>Cargar descomprimida</em> en <code>chrome://extensions</code> (o Chrome Web Store / política CRX).'
            }</div>
          </div>
          <div style="padding:10px 12px;border-radius:12px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.28);">
            <div style="font-weight:700;font-size:13px;color:#6ee7b7;">🤖 Autonomous Agent Chromium (Zero-Click)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;" data-i18n="agentNote">${
              isEn
                ? 'AI agents can boot their own Chromium with MV3 + Native Host + MCP connected automatically via <code>npm run launch:agent-browser</code>.'
                : 'Los agentes IA pueden arrancar su propio Chromium con MV3 + Native Host + MCP conectados solos vía <code>npm run launch:agent-browser</code>.'
            }</div>
          </div>
        </div>
      </div>
    </section>

    <h2 class="sec-title">
      <span data-i18n="installTitle">${isEn ? '🚀 Quick Setup (Desktop, Mobile & Agent-Managed)' : '🚀 Instalación Rápida (Desktop, Móvil y Agentes)'}</span>
    </h2>
    <div class="card">
      <div class="tabs">
        <button type="button" class="tab-btn active" data-tab="desktop">💻 Desktop + MCP</button>
        <button type="button" class="tab-btn" data-tab="mobile">📱 Android (.crx / .zip)</button>
        <button type="button" class="tab-btn" data-tab="agent">🤖 Agent Auto-Browser</button>
      </div>

      <div class="tab-panel active" id="tab-desktop">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);" data-i18n="deskSteps">${
          isEn
            ? '1) Clone or download ZIP and load <code>extension/</code> unpacked in Chrome/Brave → 2) Copy the 32-char Extension ID → 3) Register the local Native Host:'
            : '1) Clona el repo o descomprime el ZIP y carga <code>extension/</code> en Chrome/Brave → 2) Copia el ID de 32 letras → 3) Instala el Native Host local:'
        }</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="git clone https://github.com/agentmineorg/agentmine-browser-bridge.git && cd agentmine-browser-bridge && npm install && npm run build && npm run install:host -- --extension-id TU_EXTENSION_ID">Copy</button><pre style="margin:0;">git clone https://github.com/agentmineorg/agentmine-browser-bridge.git
cd agentmine-browser-bridge && npm install && npm run build
npm run install:host -- --extension-id &lt;TU_EXTENSION_ID_DE_32_LETRAS&gt;</pre></div>
      </div>

      <div class="tab-panel" id="tab-mobile">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);" data-i18n="mobSteps">${
          isEn
            ? 'In Kiwi Browser, Mises, Quetta, or Lemur on Android: tap <strong>Download CRX3</strong> (or ZIP), open <code>Menu → Extensions</code>, enable Developer Mode, and tap <strong>+ (from .zip/.crx)</strong>. Self-hosted update manifest URL:'
            : 'En Kiwi Browser, Mises, Quetta o Lemur en Android: pulsa <strong>Descargar CRX3</strong> (o ZIP), abre <code>Menú → Extensiones</code>, activa Modo desarrollador y toca <strong>+ (desde .zip/.crx)</strong>. URL de auto-actualización:'
        }</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="${baseUrl}/updates.xml">Copy</button><pre style="margin:0;">CRX3:        ${baseUrl}/downloads/agentmine-browser-bridge.crx
ZIP:         ${baseUrl}/downloads/agentmine-browser-bridge.zip
Updates XML: ${baseUrl}/updates.xml
CRX App ID:  ${esc(releaseMeta.crx_extension_id)}</pre></div>
      </div>

      <div class="tab-panel" id="tab-agent">
        <p style="margin-top:0;font-size:13.5px;color:var(--muted);" data-i18n="agentSteps">${
          isEn
            ? 'Launch a dedicated Chromium instance with the MV3 extension preloaded and Native Messaging Host + Unix Socket auto-registered inside an isolated XDG config — zero clicks required:'
            : 'Lanza un Chromium dedicado con la extensión MV3 precargada y Native Messaging Host + Unix Socket auto-registrados en un entorno aislado — cero intervención manual:'
        }</p>
        <div class="code-box"><button type="button" class="copy-btn" data-copy="npm run launch:agent-browser -- --allow labs.google --cdp-port 9222">Copy</button><pre style="margin:0;"># Headless or visible (--headed) with Native Host + MCP socket ready automatically:
npm run launch:agent-browser -- --allow labs.google --cdp-port 9222

# Verify the complete real chain (Chromium + MV3 + Native Host + Unix Socket + MCP):
npm run test:fullstack</pre></div>
      </div>
    </div>

    <h2 class="sec-title"><span data-i18n="secTitle">${isEn ? '🛡️ 4 Hard Security Guarantees' : '🛡️ 4 Garantías Duras de Seguridad'}</span></h2>
    <div class="grid-2">
      <div class="card">
        <span class="badge green">1. Default-Deny Allowlist</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">${
          isEn
            ? 'Inactive on every tab by default. An agent cannot read or interact with any site until you explicitly enable its domain in the popup.'
            : 'Inactiva en todas las pestañas por defecto. Ningún agente puede leer ni tocar una web hasta que actives ese dominio explícitamente en el popup.'
        }</p>
      </div>
      <div class="card">
        <span class="badge amber">2. 3-Level Risk Policy + Hard Blocks</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">${
          isEn
            ? 'Green (autonomous), Yellow (1-click approval for API keys & publishing), Red (Stripe/PayPal/banking/account deletion permanently blocked).'
            : 'Verde (autónomo), Amarillo (confirmación 1-clic para API keys y publicaciones), Rojo (pagos/banca/borrado de cuentas bloqueados de raíz).'
        }</p>
      </div>
      <div class="card">
        <span class="badge cyan">3. Zero-Exposure Secret Vault</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">${
          isEn
            ? 'Passwords are redacted in ARIA snapshots. Provisioned API keys flow Extension → Native Host → local vault.json (0600); the LLM only receives masked metadata.'
            : 'Contraseñas redactadas en ARIA. Las API keys viajan Extensión → Native Host → vault.json (0600); el LLM solo recibe confirmación enmascarada.'
        }</p>
      </div>
      <div class="card">
        <span class="badge rose">4. Honest Pause on 2FA / CAPTCHA</span>
        <p style="font-size:13.5px;color:var(--muted);margin:8px 0 0;">${
          isEn
            ? 'Never bypasses anti-bot challenges. Focuses the tab, notifies you, and pauses cleanly until you click Resume.'
            : 'Nunca evade CAPTCHAs ni anti-bot. Enfoca la pestaña, te avisa y pausa limpiamente hasta que pulses Reanudar.'
        }</p>
      </div>
    </div>

    <h2 class="sec-title">
      <span data-i18n="recipesTitle">${isEn ? '📜 Bundled Site Recipes' : '📜 Site Recipes Incluidas'}</span>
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

    <h2 class="sec-title"><span data-i18n="toolsTitle">${isEn ? '🧰 8 Local MCP Tools' : '🧰 8 Herramientas MCP Locales'}</span></h2>
    <div class="card" style="padding:0;overflow-x:auto;">
      <table>
        <thead>
          <tr><th>Tool MCP</th><th>Risk</th><th>Description</th></tr>
        </thead>
        <tbody>
          ${MCP_TOOLS.map(
            (t) => `<tr>
              <td><code style="color:var(--cyan);font-weight:700;">${esc(t.name)}</code></td>
              <td><span class="badge ${t.risk === 'high' ? 'rose' : t.risk === 'medium' ? 'amber' : 'green'}">${esc(t.risk)}</span></td>
              <td style="color:var(--muted);">${esc(isEn ? t.desc_en : t.desc_es)}</td>
            </tr>`
          ).join('')}
        </tbody>
      </table>
    </div>

    <footer>
      <div>
        <strong>AgentMine Browser Bridge</strong> · MIT License ·
        <a href="/privacy" style="color:var(--cyan);">Privacy Policy (Chrome Web Store)</a> ·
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
          btn.textContent = '✓ Copied';
          setTimeout(() => { btn.textContent = prev; }, 1200);
        } catch {}
      });
    });
    document.getElementById('lang-btn').addEventListener('click', () => {
      const next = document.documentElement.lang === 'en' ? 'es' : 'en';
      window.location.href = next === 'en' ? '/?lang=en' : '/';
    });
  </script>
</body>
</html>`;
}

function buildLlmsTxt(baseUrl) {
  return [
    '# AgentMine Browser Bridge — Authenticated Web-to-MCP Extension',
    '> Open-source Chrome/Brave/Android MV3 extension + Native Messaging Host + local MCP server + zero-exposure Secret Vault + Site Recipes.',
    '',
    `Version: ${releaseMeta.version}`,
    `CRX Extension ID: ${releaseMeta.crx_extension_id}`,
    '',
    '## Endpoints & Downloads',
    `- Homepage (ES / EN): ${baseUrl}/ | ${baseUrl}/?lang=en`,
    `- Workspace Console (Access & Keys): ${baseUrl}/console`,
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

    if (pathname === '/api/health' && request.method === 'GET') {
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
    if ((pathname === '/console' || pathname === '/console/') && request.method === 'GET') {
      return new Response(renderConsoleHtml(baseUrl), {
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

    // Cloud Relay: Remote MCP Streamable HTTP endpoint (single URL, token routes to workspace DO)
    if (pathname === '/mcp') {
      const parsed = parseScopedToken(extractBearerToken(request));
      if (!parsed) {
        return json({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid or missing Bearer token (abb_agt_... or abb_usr_...).' }, 401, 0, request);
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
      const urls = [`${baseUrl}/`, `${baseUrl}/?lang=en`, `${baseUrl}/privacy`, `${baseUrl}/llms.txt`, `${baseUrl}/api/recipes`];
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

    if ((pathname === '/privacy' || pathname === '/privacy/') && request.method === 'GET') {
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
      return new Response(renderPrivacyHtml(baseUrl, lang), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
      });
    }

    if ((pathname === '/' || pathname === '/index.html') && request.method === 'GET') {
      const lang = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
      return new Response(renderHomeHtml(baseUrl, lang), {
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
