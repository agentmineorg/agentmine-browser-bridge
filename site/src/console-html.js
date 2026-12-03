export function renderConsoleHtml(baseUrl) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Multi-Admin Console — AgentMine Browser Bridge</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
  <style>
    :root { --bg:#070910; --surface:#0f1320; --surface-2:#161c2e; --border:rgba(255,255,255,0.1); --text:#f1f5f9; --muted:#94a3b8; --cyan:#25f4ee; --green:#10b981; --amber:#f59e0b; --rose:#fe2c55; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif; background:var(--bg); color:var(--text); min-height:100vh; }
    a { color:var(--cyan); text-decoration:none; }
    code, pre { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
    .top { border-bottom:1px solid var(--border); background:rgba(15,19,32,0.92); backdrop-filter:blur(10px); padding:12px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; position:sticky; top:0; z-index:30; }
    .wrap { max-width:1120px; margin:0 auto; padding:22px 16px 64px; display:flex; flex-direction:column; gap:18px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:18px; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
    h1 { margin:0; font-size:20px; }
    h2 { margin:0 0 10px; font-size:15px; color:var(--cyan); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    input, select { background:#090d18; color:var(--text); border:1px solid var(--border); border-radius:10px; padding:8px 10px; font-size:13px; min-width:0; }
    input:disabled, select:disabled { opacity:0.5; cursor:not-allowed; }
    button { cursor:pointer; border-radius:10px; padding:8px 13px; font-weight:700; font-size:13px; border:1px solid var(--border); background:var(--surface-2); color:var(--text); transition:opacity 0.15s, border-color 0.15s; }
    button:hover:not(:disabled) { border-color:rgba(255,255,255,0.28); }
    button:disabled { opacity:0.48; cursor:not-allowed; }
    button.primary { background:linear-gradient(135deg,var(--cyan),#38bdf8); color:#070910; border-color:transparent; }
    button.danger { background:rgba(254,44,85,0.14); border-color:rgba(254,44,85,0.45); color:#fda4af; }
    button.warn-btn { background:rgba(245,158,11,0.18); border-color:rgba(245,158,11,0.5); color:#fde68a; }
    button.sm { padding:5px 9px; font-size:11.5px; }
    .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; background:var(--surface-2); color:var(--muted); }
    .badge.ok { background:rgba(16,185,129,0.16); color:#6ee7b7; }
    .badge.warn { background:rgba(245,158,11,0.16); color:#fcd34d; }
    .badge.err { background:rgba(254,44,85,0.16); color:#fda4af; }
    table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:8px; }
    th, td { text-align:left; padding:8px; border-bottom:1px solid var(--border); vertical-align:middle; }
    th { color:var(--muted); font-size:11px; text-transform:uppercase; }
    pre { background:#090d18; border:1px solid var(--border); border-radius:12px; padding:12px; font-size:12px; overflow-x:auto; margin:8px 0 0; }
    .muted { color:var(--muted); font-size:12.5px; margin:0; }
    .hidden { display:none !important; }
    .status-banner { position:sticky; top:66px; z-index:25; border-radius:12px; padding:12px 14px; font-size:13px; display:flex; align-items:flex-start; justify-content:space-between; gap:12px; box-shadow:0 8px 24px rgba(0,0,0,0.45); }
    .status-banner.err { background:#2a1019; border:1px solid rgba(254,44,85,0.6); color:#fecdd3; }
    .status-banner.ok { background:#0b261e; border:1px solid rgba(16,185,129,0.55); color:#a7f3d0; }
    .status-banner.warn { background:#281d0b; border:1px solid rgba(245,158,11,0.55); color:#fde68a; }
    .role-banner { background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.48); border-radius:14px; padding:14px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .role-banner p { margin:4px 0 0; font-size:13px; color:#fde68a; line-height:1.45; }
    .lock-note { font-size:12px; color:#fcd34d; background:rgba(245,158,11,0.09); border:1px solid rgba(245,158,11,0.28); border-radius:10px; padding:7px 10px; margin-bottom:8px; }
    .form-msg { font-size:12px; margin:4px 0 8px; min-height:0; }
    .form-msg.err { color:#fda4af; }
    .form-msg.ok { color:#6ee7b7; }
    .token-box { background:#090d18; border:1px solid rgba(16,185,129,0.4); border-radius:12px; padding:10px 12px; margin-top:8px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .token-val { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; color:#6ee7b7; word-break:break-all; flex:1; }
    @media (max-width:860px) { .grid-2 { grid-template-columns:1fr; } }
  </style>
</head>
<body>
  <header class="top">
    <div class="row">
      <a href="/">← bridge.agentmine.org</a>
      <h1>🛡️ Consola Multi-Admin &amp; Multi-Agente</h1>
    </div>
    <div class="row">
      <span class="badge ok">MCP: <code>${baseUrl}/mcp</code></span>
      <button type="button" id="logout-btn" class="danger hidden">Cerrar sesión</button>
    </div>
  </header>

  <main class="wrap">
    <div id="status-banner" class="status-banner hidden" role="alert" aria-live="polite">
      <span id="status-banner-text"></span>
      <button type="button" id="status-banner-close" class="sm">✕</button>
    </div>

    <section id="auth-card" class="card">
      <h2>Conectar a un Workspace (o crear uno nuevo)</h2>
      <p class="muted" style="margin-bottom:12px;">
        Cada workspace corre aislado en su propio Cloudflare Durable Object SQLite con múltiples administradores, agentes con tokens RBAC y navegadores conectados por WebSocket.
      </p>
      <div class="grid-2">
        <form id="create-ws-form" class="card" style="background:var(--surface-2);">
          <h2>⚡ Crear nuevo Workspace</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="new-ws-name" placeholder="Nombre del Workspace" value="AgentMine Team" required style="flex:1;" />
            <input id="new-owner-name" placeholder="Tu nombre (Owner)" value="Admin" required style="flex:1;" />
          </div>
          <button type="submit" id="create-ws-btn" class="primary">Crear Workspace</button>
        </form>
        <form id="login-form" class="card" style="background:var(--surface-2);">
          <h2>🔑 Entrar con Token Admin / Miembro</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="login-token" type="password" placeholder="abb_usr_ws_..." required style="flex:1;" autocomplete="off" />
          </div>
          <p class="muted" style="margin-bottom:10px;font-size:11.5px;">
            Para crear tokens, miembros, navegadores o políticas usa tu <strong>Token Owner/Admin (<code>abb_usr_...</code>)</strong> o entra desde el botón <strong>«🛡️ Consola Admin»</strong> de la extensión.
          </p>
          <button type="submit" id="login-btn" class="primary">Entrar</button>
        </form>
      </div>
      <p id="auth-error" class="muted" style="color:#fda4af;margin-top:10px;"></p>
    </section>

    <section id="new-token-banner" class="card hidden" style="border-color:rgba(16,185,129,0.55);">
      <h2>
        <span id="new-token-title">🔑 Credencial generada (guárdala ahora — solo se muestra una vez)</span>
        <button type="button" id="close-token-banner-btn" class="sm">✕ Ocultar</button>
      </h2>
      <div id="new-token-quick"></div>
      <details style="margin-top:10px;">
        <summary class="muted" style="cursor:pointer;">Ver JSON completo</summary>
        <pre id="new-token-pre"></pre>
      </details>
    </section>

    <div id="dash" class="hidden" style="display:flex;flex-direction:column;gap:18px;">
      <section id="role-warning-banner" class="role-banner hidden">
        <div style="flex:1;min-width:240px;">
          <strong style="color:#fde68a;font-size:14px;" id="role-warning-title">⚠️ Sesión en modo solo lectura</strong>
          <p id="role-warning-desc"></p>
        </div>
        <button type="button" id="switch-admin-btn" class="warn-btn">🔑 Cambiar a Token Admin</button>
      </section>

      <section class="card">
        <div class="row" style="justify-content:space-between;">
          <div>
            <h2 id="ws-title" style="margin-bottom:4px;">Workspace</h2>
            <p class="muted" id="ws-meta"></p>
          </div>
          <button type="button" id="refresh-btn">↻ Actualizar</button>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <h2>
            <span>🤖 Agentes MCP / API (RBAC)</span>
            <span id="agents-lock-badge" class="badge warn hidden">Solo admin</span>
          </h2>
          <div id="agents-lock-note" class="lock-note hidden"></div>
          <form id="create-agent-form" class="row" style="margin-bottom:6px;">
            <input id="agent-name" placeholder="Nombre (ej. X Analyst)" required style="flex:1;" />
            <select id="agent-role">
              <option value="analyst">analyst (solo lectura)</option>
              <option value="drafter">drafter (borradores)</option>
              <option value="operator">operator (acciones)</option>
              <option value="publisher">publisher (publicar 1-clic)</option>
              <option value="admin">admin (control total)</option>
            </select>
            <input id="agent-domains" placeholder="Dominios (ej. x.com,labs.google)" style="flex:1;" />
            <button type="submit" id="create-agent-btn" class="primary">+ Token</button>
          </form>
          <p id="agent-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Agente</th><th>Rol</th><th>Dominios</th><th></th></tr></thead><tbody id="agents-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>
            <span>👥 Usuarios y Multi-Administradores</span>
            <span id="members-lock-badge" class="badge warn hidden">Solo admin</span>
          </h2>
          <div id="members-lock-note" class="lock-note hidden"></div>
          <form id="create-member-form" class="row" style="margin-bottom:6px;">
            <input id="member-name" placeholder="Nombre" required style="flex:1;" />
            <select id="member-role">
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="viewer">viewer</option>
              <option value="owner">owner</option>
            </select>
            <button type="submit" id="create-member-btn" class="primary">+ Miembro</button>
          </form>
          <p id="member-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Miembro</th><th>Rol</th><th>Token</th><th></th></tr></thead><tbody id="members-tbody"></tbody></table>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <h2>
            <span>🌐 Navegadores Conectados</span>
            <span id="browsers-lock-badge" class="badge warn hidden">Solo admin/operator</span>
          </h2>
          <div id="browsers-lock-note" class="lock-note hidden"></div>
          <form id="pair-browser-form" class="row" style="margin-bottom:6px;">
            <input id="browser-name" placeholder="Nombre (ej. Chrome Oficina)" required style="flex:1;" />
            <button type="submit" id="pair-browser-btn" class="primary">+ Vincular Navegador</button>
          </form>
          <p id="browser-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Navegador</th><th>Estado</th><th>Última vez</th><th></th></tr></thead><tbody id="browsers-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>
            <span>🛡️ Políticas Sincronizadas de Dominio</span>
            <span id="policies-lock-badge" class="badge warn hidden">Solo admin</span>
          </h2>
          <div id="policies-lock-note" class="lock-note hidden"></div>
          <form id="policy-form" class="row" style="margin-bottom:6px;">
            <input id="policy-domain" placeholder="ej. x.com" required style="flex:1;" />
            <select id="policy-level">
              <option value="confirm">1-clic (amarillo)</option>
              <option value="autonomous">Autónomo (verde)</option>
              <option value="blocked">Bloqueado (rojo)</option>
            </select>
            <button type="submit" id="policy-submit-btn" class="primary">Guardar</button>
          </form>
          <p id="policy-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Dominio</th><th>Nivel</th><th>Actualizado</th></tr></thead><tbody id="policies-tbody"></tbody></table>
        </section>
      </div>

      <section class="card">
        <h2>🧰 Qué puede hacer cada Rol (Herramientas MCP)</h2>
        <p class="muted" style="margin-bottom:8px;">
          Cada herramienta MCP se filtra automáticamente según el rol asignado al agente y la política del dominio en la extensión.
        </p>
        <table>
          <thead>
            <tr><th>Herramienta MCP</th><th>Qué hace</th><th>analyst</th><th>drafter</th><th>operator</th><th>publisher</th><th>admin</th></tr>
          </thead>
          <tbody>
            <tr><td><code>browser_list_browsers</code></td><td>Lista los navegadores conectados</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_list_tabs</code></td><td>Lista pestañas solo de dominios permitidos</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_snapshot_a11y</code></td><td>Lee texto y controles ARIA (redacta contraseñas)</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_analyze_post_nuance</code></td><td>Analiza un post con matiz (solo lectura, nunca publica)</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (scroll / wait)</code></td><td>Hacer scroll y esperar contenido</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (fill / select)</code></td><td>Escribir borradores y elegir opciones sin enviar</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (click normal)</code></td><td>Hacer clic en enlaces, filtros o botones seguros</td><td>❌</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (publicar/postear)</code></td><td>Publicar, responder o crear API keys (siempre pide 1-clic)</td><td>❌</td><td>❌</td><td>❌</td><td>✅ 1-clic</td><td>✅ 1-clic</td></tr>
            <tr><td><code>browser_request_human_step</code></td><td>Pausar y avisar al humano ante login, 2FA o CAPTCHA</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_capture_secret_to_vault</code></td><td>Guardar API key en Secret Vault local (1-clic zero-exposure)</td><td>❌</td><td>❌</td><td>❌</td><td>❌</td><td>✅ 1-clic</td></tr>
            <tr><td><code>Pagos / Banca / Borrar cuenta</code></td><td>Stripe, PayPal, bancos y borrado de cuenta</td><td>🚫</td><td>🚫</td><td>🚫</td><td>🚫</td><td>🚫</td></tr>
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>📜 Audit Log (Multi-Agente &amp; Multi-Admin)</h2>
        <table>
          <thead><tr><th>Hora</th><th>Actor</th><th>Rol</th><th>Acción</th><th>Dominio</th><th>Estado</th><th>Detalle</th></tr></thead>
          <tbody id="audit-tbody"></tbody>
        </table>
      </section>
    </div>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);
    const STORAGE_KEY = 'abb_console_token_v1';
    let sessionToken = '';
    let workspaceId = '';
    let currentPerms = { isAdmin: false, canPairBrowser: false };
    let bannerTimer = null;

    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function parseTokenInfo(tok) {
      const clean = String(tok || '').trim();
      const m = /^abb_(usr|agt|ext)_(ws_[a-f0-9]+)_/i.exec(clean);
      if (!m) return null;
      return { raw: clean, kind: m[1].toLowerCase(), workspaceId: m[2].toLowerCase() };
    }

    function saveSession(tok) {
      try {
        if (tok) sessionStorage.setItem(STORAGE_KEY, tok);
        else sessionStorage.removeItem(STORAGE_KEY);
      } catch {}
    }

    function readSavedSession() {
      try { return sessionStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
    }

    function showBanner(type, text, autoHideMs = 0) {
      const el = $('status-banner');
      el.className = 'status-banner ' + (type === 'ok' ? 'ok' : type === 'warn' ? 'warn' : 'err');
      $('status-banner-text').textContent = text;
      el.classList.remove('hidden');
      if (bannerTimer) clearTimeout(bannerTimer);
      if (autoHideMs > 0) {
        bannerTimer = setTimeout(() => { el.classList.add('hidden'); }, autoHideMs);
      }
    }

    function hideBanner() {
      $('status-banner').classList.add('hidden');
      if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    }

    function setFormMsg(id, type, text) {
      const el = $(id);
      if (!el) return;
      if (!text) {
        el.textContent = '';
        el.className = 'form-msg hidden';
        return;
      }
      el.textContent = text;
      el.className = 'form-msg ' + (type === 'ok' ? 'ok' : 'err');
    }

    async function copyText(text, btn, defaultLabel) {
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '✓ Copiado';
        setTimeout(() => { btn.textContent = defaultLabel; }, 1500);
      } catch {
        showBanner('warn', 'No se pudo copiar automáticamente; copia el valor manualmente desde el recuadro.', 5000);
      }
    }

    async function api(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
      const res = await fetch(path, Object.assign({}, opts, { headers }));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        const err = new Error(data.error || ('HTTP ' + res.status));
        err.status = res.status;
        err.code = data.code || '';
        throw err;
      }
      return data;
    }

    function showTokenBanner(title, obj) {
      $('new-token-title').textContent = title || '🔑 Credencial generada (guárdala ahora — solo se muestra una vez)';
      $('new-token-pre').textContent = JSON.stringify(obj, null, 2);

      const quick = $('new-token-quick');
      quick.textContent = '';
      const entries = [];
      if (obj.owner && obj.owner.token) {
        entries.push({ label: '👑 Token Owner/Admin (para esta Consola Admin)', value: obj.owner.token });
      }
      if (obj.member && obj.member.token) {
        entries.push({ label: '👥 Token de Miembro (' + obj.member.role + ')', value: obj.member.token });
      }
      if (obj.agent && obj.agent.token) {
        entries.push({ label: '🤖 Token de Agente MCP (' + obj.agent.role + ')', value: obj.agent.token });
      }
      if (obj.defaultAgent && obj.defaultAgent.token) {
        entries.push({ label: '🤖 Token Agente por defecto (' + obj.defaultAgent.role + ')', value: obj.defaultAgent.token });
      }
      if (obj.browser && obj.browser.token) {
        entries.push({ label: '🌐 Token de Navegador (pegar en la extensión)', value: obj.browser.token });
      }
      if (obj.mcpConfig) {
        const mcpSnippet = JSON.stringify({ mcpServers: { 'browser-bridge-cloud': obj.mcpConfig } }, null, 2);
        entries.push({ label: '📋 Configuración MCP JSON lista para pegar', value: mcpSnippet, isBlock: true });
      }

      for (const item of entries) {
        const wrap = document.createElement('div');
        wrap.className = 'token-box';
        const left = document.createElement('div');
        left.style.flex = '1';
        left.style.minWidth = '200px';
        const lbl = document.createElement('div');
        lbl.className = 'muted';
        lbl.style.marginBottom = '4px';
        lbl.textContent = item.label;
        const val = document.createElement('div');
        val.className = 'token-val';
        val.textContent = item.isBlock ? (obj.mcpConfig.url + ' (JSON listo para copiar)') : item.value;
        left.append(lbl, val);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'primary sm';
        const btnLabel = item.isBlock ? '📋 Copiar MCP JSON' : '📋 Copiar Token';
        btn.textContent = btnLabel;
        btn.addEventListener('click', () => copyText(item.value, btn, btnLabel));

        wrap.append(left, btn);
        quick.appendChild(wrap);
      }

      const banner = $('new-token-banner');
      banner.classList.remove('hidden');
      banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function applyPermissionsUI(data) {
      const role = String(data.viewer?.role || 'viewer').toLowerCase();
      const kind = data.viewerKind || (parseTokenInfo(sessionToken)?.kind || 'usr');
      const isAdmin = Boolean(data.permissions ? data.permissions.isAdmin : (role === 'owner' || role === 'admin'));
      const canPairBrowser = Boolean(data.permissions ? data.permissions.canPairBrowser : (isAdmin || role === 'operator'));
      currentPerms = { isAdmin, canPairBrowser };

      const adminNote = kind === 'agt'
        ? '🔒 Entraste con un token de agente (' + role + ', abb_agt_...). Para esta acción necesitas tu Token Owner/Admin (abb_usr_...).'
        : '🔒 Tu rol actual (' + role + ') no tiene permisos de administrador (se requiere owner o admin).';

      const browserNote = kind === 'agt'
        ? '🔒 Entraste con un token de agente (' + role + '). Para vincular navegadores necesitas rol owner, admin u operator.'
        : '🔒 Tu rol actual (' + role + ') no puede vincular navegadores (se requiere owner, admin u operator).';

      if (!isAdmin) {
        $('role-warning-title').textContent = kind === 'agt'
          ? '⚠️ Entraste con un Token de Agente (' + role + ') — Modo solo lectura'
          : '⚠️ Sesión con permisos limitados (rol: ' + role + ')';
        $('role-warning-desc').textContent = kind === 'agt'
          ? 'Los tokens de agente (abb_agt_...) son para conectar clientes MCP/IA y no pueden crear tokens, miembros, navegadores ni cambiar políticas. Abre la consola desde el botón "🛡️ Consola Admin" de la extensión o inicia sesión con tu Token Owner/Admin (abb_usr_...).'
          : 'Tu usuario tiene rol "' + role + '". Para administrar agentes, usuarios y políticas inicia sesión con un token Owner o Admin (abb_usr_...).';
        $('role-warning-banner').classList.remove('hidden');
      } else {
        $('role-warning-banner').classList.add('hidden');
      }

      const setSectionLock = (locked, badgeId, noteId, noteText, formId) => {
        $(badgeId).classList.toggle('hidden', !locked);
        const noteEl = $(noteId);
        noteEl.textContent = locked ? noteText : '';
        noteEl.classList.toggle('hidden', !locked);
        const form = $(formId);
        if (form) {
          form.querySelectorAll('input, select, button').forEach((el) => {
            el.disabled = locked;
          });
        }
      };

      setSectionLock(!isAdmin, 'agents-lock-badge', 'agents-lock-note', adminNote, 'create-agent-form');
      setSectionLock(!isAdmin, 'members-lock-badge', 'members-lock-note', adminNote, 'create-member-form');
      setSectionLock(!canPairBrowser, 'browsers-lock-badge', 'browsers-lock-note', browserNote, 'pair-browser-form');
      setSectionLock(!isAdmin, 'policies-lock-badge', 'policies-lock-note', adminNote, 'policy-form');
    }

    function doLogout(focusLogin = false) {
      sessionToken = '';
      workspaceId = '';
      currentPerms = { isAdmin: false, canPairBrowser: false };
      saveSession('');
      $('dash').classList.add('hidden');
      $('logout-btn').classList.add('hidden');
      $('auth-card').classList.remove('hidden');
      $('new-token-banner').classList.add('hidden');
      $('role-warning-banner').classList.add('hidden');
      hideBanner();
      if (focusLogin) {
        $('login-token').value = '';
        $('login-token').focus();
      }
    }

    async function loadDashboard() {
      const data = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/overview');
      const kind = data.viewerKind || (parseTokenInfo(sessionToken)?.kind || 'usr');
      const kindLabel = kind === 'agt' ? 'token de agente' : 'miembro';

      $('auth-card').classList.add('hidden');
      $('dash').classList.remove('hidden');
      $('logout-btn').classList.remove('hidden');
      $('ws-title').textContent = (data.workspace?.name || 'Workspace') + ' (' + (data.workspace?.id || workspaceId) + ')';
      $('ws-meta').textContent = 'Conectado como: ' + (data.viewer?.name || 'Usuario') + ' [' + (data.viewer?.role || '?') + ' · ' + kindLabel + ']';

      applyPermissionsUI(data);

      const isAdmin = currentPerms.isAdmin;
      const myId = data.viewer?.agentId || '';

      $('agents-tbody').innerHTML = (data.agents || []).map((a) =>
        '<tr><td>' + esc(a.name) + (a.revokedAt ? ' <span class="badge err">revocado</span>' : '') + '</td>' +
        '<td><span class="badge ok">' + esc(a.role) + '</span></td>' +
        '<td>' + esc(a.allowedDomains && a.allowedDomains.length ? a.allowedDomains.join(', ') : '*') + '</td>' +
        '<td>' + (a.revokedAt || !isAdmin ? '' : '<button type="button" class="danger sm" data-revoke-agent="' + esc(a.id) + '">Revocar</button>') + '</td></tr>'
      ).join('') || '<tr><td colspan="4" class="muted">Sin agentes todavía.</td></tr>';

      $('members-tbody').innerHTML = (data.members || []).map((m) =>
        '<tr><td>' + esc(m.name) + (m.id === myId ? ' <span class="badge ok">tú</span>' : '') + (m.revoked_at ? ' <span class="badge err">revocado</span>' : '') + '</td>' +
        '<td><span class="badge warn">' + esc(m.role) + '</span></td>' +
        '<td><code>' + esc(m.token_prefix) + '</code></td>' +
        '<td>' + (m.revoked_at || !isAdmin || m.id === myId ? '' : '<button type="button" class="danger sm" data-revoke-member="' + esc(m.id) + '">Revocar</button>') + '</td></tr>'
      ).join('') || '<tr><td colspan="4" class="muted">Sin miembros.</td></tr>';

      $('browsers-tbody').innerHTML = (data.browsers || []).map((b) =>
        '<tr><td>' + esc(b.name) + (b.revoked_at ? ' <span class="badge err">revocado</span>' : '') + '</td>' +
        '<td><span class="badge ' + (b.online ? 'ok' : '') + '">' + (b.online ? 'ONLINE' : 'offline') + '</span></td>' +
        '<td>' + esc(b.last_seen_at ? b.last_seen_at.replace('T', ' ').slice(0, 19) : '—') + '</td>' +
        '<td>' + (b.revoked_at || !isAdmin ? '' : '<button type="button" class="danger sm" data-revoke-browser="' + esc(b.id) + '">Revocar</button>') + '</td></tr>'
      ).join('') || '<tr><td colspan="4" class="muted">Sin navegadores vinculados.</td></tr>';

      $('policies-tbody').innerHTML = Object.entries(data.policies || {}).map(([dom, p]) =>
        '<tr><td><code>' + esc(dom) + '</code></td><td><span class="badge ' + (p.level === 'autonomous' ? 'ok' : p.level === 'blocked' ? 'err' : 'warn') + '">' + esc(p.level) + '</span></td><td>' + esc(p.updatedAt ? p.updatedAt.replace('T', ' ').slice(0, 19) : '') + '</td></tr>'
      ).join('') || '<tr><td colspan="3" class="muted">Sin políticas globales aún.</td></tr>';

      $('audit-tbody').innerHTML = (data.audit || []).map((ev) =>
        '<tr><td>' + esc(String(ev.ts || '').slice(11, 19)) + '</td><td>' + esc(ev.actor_name) + '</td><td>' + esc(ev.actor_role) + '</td><td><code>' + esc(ev.method) + '</code></td><td>' + esc(ev.domain || '—') + '</td><td><span class="badge ' + (ev.status === 'ok' ? 'ok' : 'err') + '">' + esc(ev.status) + '</span></td><td>' + esc(ev.detail || '') + '</td></tr>'
      ).join('') || '<tr><td colspan="7" class="muted">Sin eventos registrados todavía.</td></tr>';

      document.querySelectorAll('[data-revoke-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revocando…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(btn.dataset.revokeAgent), { method: 'DELETE' });
            showBanner('ok', 'Agente revocado correctamente.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revocar';
            showBanner('err', 'Error al revocar agente: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revocando…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(btn.dataset.revokeMember), { method: 'DELETE' });
            showBanner('ok', 'Miembro revocado correctamente.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revocar';
            showBanner('err', 'Error al revocar miembro: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revocando…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(btn.dataset.revokeBrowser), { method: 'DELETE' });
            showBanner('ok', 'Navegador revocado y desconectado.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revocar';
            showBanner('err', 'Error al revocar navegador: ' + err.message);
          }
        });
      });
    }

    $('status-banner-close').addEventListener('click', hideBanner);
    $('close-token-banner-btn').addEventListener('click', () => $('new-token-banner').classList.add('hidden'));
    $('logout-btn').addEventListener('click', () => doLogout(false));
    $('switch-admin-btn').addEventListener('click', () => doLogout(true));

    $('create-ws-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').textContent = '';
      hideBanner();
      const btn = $('create-ws-btn');
      btn.disabled = true;
      btn.textContent = 'Creando…';
      try {
        const res = await api('/api/v1/workspaces', {
          method: 'POST',
          body: JSON.stringify({ name: $('new-ws-name').value.trim(), ownerName: $('new-owner-name').value.trim() }),
        });
        sessionToken = res.owner.token;
        workspaceId = res.workspace.id;
        saveSession(sessionToken);
        showTokenBanner('🔑 Workspace creado — guarda tus credenciales ahora', res);
        showBanner('ok', 'Workspace "' + res.workspace.name + '" creado. Ya estás conectado como Owner.', 5000);
        await loadDashboard();
      } catch (err) {
        $('auth-error').textContent = err.message;
        showBanner('err', 'No se pudo crear el workspace: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Crear Workspace';
      }
    });

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').textContent = '';
      hideBanner();
      const info = parseTokenInfo($('login-token').value);
      if (!info) {
        $('auth-error').textContent = 'Token inválido. Debe comenzar con abb_usr_ws_... (Owner/Admin) o abb_agt_ws_...';
        return;
      }
      if (info.kind === 'ext') {
        $('auth-error').textContent = 'Ese es un token de navegador (abb_ext_...), pensado para pegarlo en la extensión Chrome/Brave. Para esta consola usa tu Token Owner/Admin (abb_usr_...).';
        return;
      }
      const btn = $('login-btn');
      btn.disabled = true;
      btn.textContent = 'Entrando…';
      sessionToken = info.raw;
      workspaceId = info.workspaceId;
      try {
        await loadDashboard();
        saveSession(sessionToken);
      } catch (err) {
        sessionToken = '';
        workspaceId = '';
        saveSession('');
        $('auth-error').textContent = err.message;
        showBanner('err', 'No se pudo iniciar sesión: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Entrar';
      }
    });

    $('refresh-btn').addEventListener('click', async () => {
      const btn = $('refresh-btn');
      btn.disabled = true;
      btn.textContent = '↻ Actualizando…';
      try {
        await loadDashboard();
        showBanner('ok', 'Panel actualizado.', 2500);
      } catch (err) {
        showBanner('err', 'Error al actualizar: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '↻ Actualizar';
      }
    });

    $('create-agent-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('agent-form-msg', '', '');
      const name = $('agent-name').value.trim();
      if (!name) { setFormMsg('agent-form-msg', 'err', 'Escribe un nombre para el agente.'); return; }
      const btn = $('create-agent-btn');
      btn.disabled = true;
      btn.textContent = 'Creando…';
      try {
        const domains = $('agent-domains').value.split(',').map((s) => s.trim()).filter(Boolean);
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents', {
          method: 'POST',
          body: JSON.stringify({ name, role: $('agent-role').value, allowedDomains: domains }),
        });
        $('agent-name').value = '';
        $('agent-domains').value = '';
        setFormMsg('agent-form-msg', 'ok', '✓ Agente "' + res.agent.name + '" creado. Revisa el recuadro verde arriba para copiar su token.');
        showTokenBanner('🤖 Token de Agente generado (' + res.agent.name + ' · ' + res.agent.role + ')', res);
        showBanner('ok', 'Token de agente "' + res.agent.name + '" creado correctamente.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('agent-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'No se pudo crear el token de agente: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = '+ Token';
      }
    });

    $('create-member-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('member-form-msg', '', '');
      const name = $('member-name').value.trim();
      if (!name) { setFormMsg('member-form-msg', 'err', 'Escribe el nombre del miembro.'); return; }
      const btn = $('create-member-btn');
      btn.disabled = true;
      btn.textContent = 'Creando…';
      try {
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members', {
          method: 'POST',
          body: JSON.stringify({ name, role: $('member-role').value }),
        });
        $('member-name').value = '';
        setFormMsg('member-form-msg', 'ok', '✓ Miembro "' + res.member.name + '" agregado. Copia su token en el recuadro verde arriba.');
        showTokenBanner('👥 Token de Miembro generado (' + res.member.name + ' · ' + res.member.role + ')', res);
        showBanner('ok', 'Miembro "' + res.member.name + '" agregado correctamente.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('member-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'No se pudo agregar el miembro: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = '+ Miembro';
      }
    });

    $('pair-browser-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('browser-form-msg', '', '');
      const name = $('browser-name').value.trim();
      if (!name) { setFormMsg('browser-form-msg', 'err', 'Escribe un nombre para el navegador.'); return; }
      const btn = $('pair-browser-btn');
      btn.disabled = true;
      btn.textContent = 'Generando…';
      try {
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/pairing', {
          method: 'POST',
          body: JSON.stringify({ name }),
        });
        $('browser-name').value = '';
        setFormMsg('browser-form-msg', 'ok', '✓ Token de navegador "' + res.browser.name + '" creado. Pégalo en la extensión.');
        showTokenBanner('🌐 Token de Navegador generado (' + res.browser.name + ')', res);
        showBanner('ok', 'Navegador "' + res.browser.name + '" listo para vincular.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('browser-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'No se pudo vincular el navegador: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.canPairBrowser;
        btn.textContent = '+ Vincular Navegador';
      }
    });

    $('policy-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('policy-form-msg', '', '');
      const dom = $('policy-domain').value.trim();
      const level = $('policy-level').value;
      if (!dom) { setFormMsg('policy-form-msg', 'err', 'Escribe un dominio (ej. x.com).'); return; }
      const btn = $('policy-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Guardando…';
      try {
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies', {
          method: 'PUT',
          body: JSON.stringify({ policies: { [dom]: { enabled: level !== 'blocked', level } } }),
        });
        $('policy-domain').value = '';
        setFormMsg('policy-form-msg', 'ok', '✓ Política para "' + dom + '" guardada y sincronizada.');
        showBanner('ok', 'Política de "' + dom + '" (' + level + ') guardada y enviada a navegadores conectados.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('policy-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'No se pudo guardar la política: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = 'Guardar';
      }
    });

    // Auto-login if opened from extension with #token=... or restored from sessionStorage
    (async () => {
      const hashMatch = /token=([^&]+)/.exec(window.location.hash || '');
      let candidate = '';
      if (hashMatch) {
        candidate = decodeURIComponent(hashMatch[1]);
        history.replaceState(null, '', '/console');
      } else {
        candidate = readSavedSession();
      }
      const info = parseTokenInfo(candidate);
      if (info && info.kind !== 'ext') {
        sessionToken = info.raw;
        workspaceId = info.workspaceId;
        try {
          await loadDashboard();
          saveSession(sessionToken);
        } catch (err) {
          sessionToken = '';
          workspaceId = '';
          saveSession('');
          $('auth-error').textContent = 'No se pudo restaurar la sesión: ' + err.message;
        }
      }
    })();
  </script>
</body>
</html>`;
}
