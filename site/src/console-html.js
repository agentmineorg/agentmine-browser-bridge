export function renderConsoleHtml(baseUrl) {
  return `<!doctype html>
<html lang="en">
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
    .wrap { max-width:1180px; margin:0 auto; padding:22px 16px 64px; display:flex; flex-direction:column; gap:18px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:18px; overflow-x:auto; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
    h1 { margin:0; font-size:20px; }
    h2 { margin:0 0 10px; font-size:15px; color:var(--cyan); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .actions { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; align-items:center; }
    input, select { background:#090d18; color:var(--text); border:1px solid var(--border); border-radius:10px; padding:8px 10px; font-size:13px; min-width:0; }
    input:disabled, select:disabled { opacity:0.5; cursor:not-allowed; }
    select.inline-sel { padding:4px 8px; font-size:12px; border-radius:8px; }
    button { cursor:pointer; border-radius:10px; padding:8px 13px; font-weight:700; font-size:13px; border:1px solid var(--border); background:var(--surface-2); color:var(--text); transition:opacity 0.15s, border-color 0.15s; }
    button:hover:not(:disabled) { border-color:rgba(255,255,255,0.28); }
    button:disabled { opacity:0.48; cursor:not-allowed; }
    button.primary { background:linear-gradient(135deg,var(--cyan),#38bdf8); color:#070910; border-color:transparent; }
    button.danger { background:rgba(254,44,85,0.14); border-color:rgba(254,44,85,0.45); color:#fda4af; }
    button.ok-btn { background:rgba(16,185,129,0.16); border-color:rgba(16,185,129,0.45); color:#6ee7b7; }
    button.warn-btn { background:rgba(245,158,11,0.18); border-color:rgba(245,158,11,0.5); color:#fde68a; }
    button.sm { padding:5px 9px; font-size:11.5px; border-radius:8px; }
    .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; background:var(--surface-2); color:var(--muted); }
    .badge.ok { background:rgba(16,185,129,0.16); color:#6ee7b7; }
    .badge.warn { background:rgba(245,158,11,0.16); color:#fcd34d; }
    .badge.err { background:rgba(254,44,85,0.16); color:#fda4af; }
    .badge.info { background:rgba(37,244,238,0.12); color:var(--cyan); }
    table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:8px; }
    th, td { text-align:left; padding:8px 6px; border-bottom:1px solid var(--border); vertical-align:middle; }
    th { color:var(--muted); font-size:11px; text-transform:uppercase; }
    pre { background:#090d18; border:1px solid var(--border); border-radius:12px; padding:12px; font-size:12px; overflow-x:auto; margin:8px 0 0; }
    .muted { color:var(--muted); font-size:12.5px; margin:0; }
    .small { font-size:11.5px; }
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
    .edit-row td { background:rgba(22,28,46,0.92); padding:12px; border-bottom:1px solid rgba(37,244,238,0.3); }
    .edit-panel { display:flex; flex-direction:column; gap:10px; }
    .caps-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(165px,1fr)); gap:6px; margin-top:6px; }
    .cap-chk { display:flex; align-items:center; gap:6px; font-size:11.5px; color:#cbd5e1; background:#090d18; border:1px solid var(--border); border-radius:8px; padding:5px 8px; cursor:pointer; }
    .cap-chk input { margin:0; padding:0; }
    @media (max-width:960px) { .grid-2 { grid-template-columns:1fr; } }
  </style>
</head>
<body>
  <header class="top">
    <div class="row">
      <a href="/">← bridge.agentmine.org</a>
      <h1>🛡️ Multi-Admin &amp; Multi-Agent Console</h1>
    </div>
    <div class="row">
      <span class="badge ok">MCP: <code>${baseUrl}/mcp</code></span>
      <button type="button" id="logout-btn" class="danger hidden">Sign Out</button>
    </div>
  </header>

  <main class="wrap">
    <div id="status-banner" class="status-banner hidden" role="alert" aria-live="polite">
      <span id="status-banner-text"></span>
      <button type="button" id="status-banner-close" class="sm">✕</button>
    </div>

    <section id="auth-card" class="card">
      <h2>Connect to a Workspace (or Create a New One)</h2>
      <p class="muted" style="margin-bottom:12px;">
        Each workspace runs isolated in its own Cloudflare Durable Object SQLite instance with multi-admin access, RBAC agent tokens, and WebSocket-connected browsers.
      </p>
      <div class="grid-2">
        <form id="create-ws-form" class="card" style="background:var(--surface-2);">
          <h2>⚡ Create New Workspace</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="new-ws-name" placeholder="Workspace name" value="AgentMine Team" required style="flex:1;" />
            <input id="new-owner-name" placeholder="Your name (Owner)" value="Admin" required style="flex:1;" />
          </div>
          <button type="submit" id="create-ws-btn" class="primary">Create Workspace</button>
        </form>
        <form id="login-form" class="card" style="background:var(--surface-2);">
          <h2>🔑 Sign In with Admin / Member Token</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="login-token" type="password" placeholder="abb_usr_ws_..." required style="flex:1;" autocomplete="off" />
          </div>
          <p class="muted" style="margin-bottom:10px;font-size:11.5px;">
            To create, edit, or revoke tokens, members, browsers, or policies, use your <strong>Owner/Admin Token (<code>abb_usr_...</code>)</strong> or open this page via <strong>"🛡️ Admin Console"</strong> inside the extension.
          </p>
          <button type="submit" id="login-btn" class="primary">Sign In</button>
        </form>
      </div>
      <p id="auth-error" class="muted" style="color:#fda4af;margin-top:10px;"></p>
    </section>

    <section id="new-token-banner" class="card hidden" style="border-color:rgba(16,185,129,0.55);">
      <h2>
        <span id="new-token-title">🔑 Credential Generated (save it now — shown only once)</span>
        <button type="button" id="close-token-banner-btn" class="sm">✕ Hide</button>
      </h2>
      <div id="new-token-quick"></div>
      <details style="margin-top:10px;">
        <summary class="muted" style="cursor:pointer;">View full JSON</summary>
        <pre id="new-token-pre"></pre>
      </details>
    </section>

    <div id="dash" class="hidden" style="display:flex;flex-direction:column;gap:18px;">
      <section id="role-warning-banner" class="role-banner hidden">
        <div style="flex:1;min-width:240px;">
          <strong style="color:#fde68a;font-size:14px;" id="role-warning-title">⚠️ Read-Only Session</strong>
          <p id="role-warning-desc"></p>
        </div>
        <button type="button" id="switch-admin-btn" class="warn-btn">🔑 Switch to Admin Token</button>
      </section>

      <section class="card">
        <div class="row" style="justify-content:space-between;">
          <div>
            <h2 id="ws-title" style="margin-bottom:4px;">Workspace</h2>
            <p class="muted" id="ws-meta"></p>
          </div>
          <div class="row">
            <button type="button" id="ws-rename-toggle-btn" class="sm hidden">✏️ Rename</button>
            <button type="button" id="refresh-btn">↻ Refresh</button>
          </div>
        </div>
        <form id="ws-rename-form" class="row hidden" style="margin-top:10px;">
          <input id="ws-rename-input" placeholder="New workspace name" required style="flex:1;max-width:360px;" />
          <button type="submit" id="ws-rename-save-btn" class="primary sm">💾 Save</button>
          <button type="button" id="ws-rename-cancel-btn" class="sm">Cancel</button>
        </form>
      </section>

      <div class="grid-2">
        <section class="card">
          <h2>
            <span>🤖 MCP / API Agents (RBAC)</span>
            <span id="agents-lock-badge" class="badge warn hidden">Admin only</span>
          </h2>
          <div id="agents-lock-note" class="lock-note hidden"></div>
          <form id="create-agent-form" class="row" style="margin-bottom:6px;">
            <input id="agent-name" placeholder="Name (e.g. Flow Studio)" required style="flex:1;" />
            <select id="agent-role">
              <option value="analyst">analyst (read-only)</option>
              <option value="drafter">drafter (drafts)</option>
              <option value="operator">operator (actions)</option>
              <option value="publisher">publisher (1-click publish)</option>
              <option value="admin">admin (full control)</option>
            </select>
            <input id="agent-domains" placeholder="Domains (e.g. flow.google.com, labs.google)" style="flex:1;" />
            <button type="submit" id="create-agent-btn" class="primary">+ Token</button>
          </form>
          <p id="agent-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Agent</th><th>Role / Permissions</th><th>Domains</th><th style="text-align:right;">Actions</th></tr></thead><tbody id="agents-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>
            <span>👥 Users &amp; Multi-Admins</span>
            <span id="members-lock-badge" class="badge warn hidden">Admin only</span>
          </h2>
          <div id="members-lock-note" class="lock-note hidden"></div>
          <form id="create-member-form" class="row" style="margin-bottom:6px;">
            <input id="member-name" placeholder="Name" required style="flex:1;" />
            <select id="member-role">
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="viewer">viewer</option>
              <option value="owner">owner</option>
            </select>
            <button type="submit" id="create-member-btn" class="primary">+ Member</button>
          </form>
          <p id="member-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Member</th><th>Role</th><th>Token</th><th style="text-align:right;">Actions</th></tr></thead><tbody id="members-tbody"></tbody></table>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <h2>
            <span>🌐 Connected Browsers</span>
            <span id="browsers-lock-badge" class="badge warn hidden">Admin/operator only</span>
          </h2>
          <div id="browsers-lock-note" class="lock-note hidden"></div>
          <form id="pair-browser-form" class="row" style="margin-bottom:6px;">
            <input id="browser-name" placeholder="Name (e.g. Office Chrome)" required style="flex:1;" />
            <button type="submit" id="pair-browser-btn" class="primary">+ Pair Browser</button>
          </form>
          <p id="browser-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Browser</th><th>Status</th><th>Last Seen</th><th style="text-align:right;">Actions</th></tr></thead><tbody id="browsers-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>
            <span>🛡️ Synced Domain Policies</span>
            <span id="policies-lock-badge" class="badge warn hidden">Admin only</span>
          </h2>
          <div id="policies-lock-note" class="lock-note hidden"></div>
          <form id="policy-form" class="row" style="margin-bottom:6px;">
            <input id="policy-domain" placeholder="e.g. flow.google.com" required style="flex:1;" />
            <select id="policy-level">
              <option value="confirm">1-Click (amber)</option>
              <option value="autonomous">Autonomous (green)</option>
              <option value="blocked">Blocked (red)</option>
            </select>
            <button type="submit" id="policy-submit-btn" class="primary">Save</button>
          </form>
          <p id="policy-form-msg" class="form-msg hidden"></p>
          <table><thead><tr><th>Domain</th><th>Mode</th><th>Updated</th><th style="text-align:right;">Actions</th></tr></thead><tbody id="policies-tbody"></tbody></table>
        </section>
      </div>

      <section class="card">
        <h2>🧰 Role Permissions Matrix (MCP Tools)</h2>
        <p class="muted" style="margin-bottom:8px;">
          Every MCP tool is filtered automatically by the agent's role (or custom capabilities) and the extension's domain policy. Permission changes take effect immediately without rotating tokens.
        </p>
        <table>
          <thead>
            <tr><th>MCP Tool</th><th>Capability</th><th>analyst</th><th>drafter</th><th>operator</th><th>publisher</th><th>admin</th></tr>
          </thead>
          <tbody>
            <tr><td><code>browser_list_browsers</code></td><td>List connected browsers</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_list_tabs</code></td><td>List tabs on allowed domains only</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_snapshot_a11y</code></td><td>Read ARIA text &amp; controls (redacts passwords)</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (scroll / wait)</code></td><td>Scroll and wait for content</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (fill / select)</code></td><td>Fill drafts and choose options without submitting</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (safe click)</code></td><td>Click safe links, filters, or buttons</td><td>❌</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_act (publish/post)</code></td><td>Publish, reply, or create API keys (always 1-click approval)</td><td>❌</td><td>❌</td><td>❌</td><td>✅ 1-click</td><td>✅ 1-click</td></tr>
            <tr><td><code>browser_request_human_step</code></td><td>Pause and notify human for login, 2FA, or CAPTCHA</td><td>❌</td><td>✅</td><td>✅</td><td>✅</td><td>✅</td></tr>
            <tr><td><code>browser_capture_secret_to_vault</code></td><td>Save API key to local Secret Vault (1-click zero-exposure)</td><td>❌</td><td>❌</td><td>❌</td><td>❌</td><td>✅ 1-click</td></tr>
            <tr><td><code>Payments / Banking / Account Delete</code></td><td>Stripe, PayPal, banks, and account deletion</td><td>🚫</td><td>🚫</td><td>🚫</td><td>🚫</td><td>🚫</td></tr>
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>📜 Audit Log (Multi-Agent &amp; Multi-Admin)</h2>
        <table>
          <thead><tr><th>Time</th><th>Actor</th><th>Role</th><th>Action</th><th>Domain</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody id="audit-tbody"></tbody>
        </table>
      </section>
    </div>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);
    const STORAGE_KEY = 'abb_console_token_v1';
    const ALL_CAPS = [
      { id: 'list_tabs', label: 'List tabs' },
      { id: 'read_snapshot', label: 'Read ARIA / DOM' },
      { id: 'analyze_nuance', label: 'Read-only analysis' },
      { id: 'scroll_nav', label: 'Scroll / Wait' },
      { id: 'fill_draft', label: 'Fill drafts' },
      { id: 'act_click', label: 'Safe clicks' },
      { id: 'publish', label: 'Publish (1-click)' },
      { id: 'download', label: 'Downloads' },
      { id: 'request_human_step', label: 'Human step (2FA)' },
      { id: 'capture_secret', label: 'Capture secret to Vault' },
    ];
    const AGENT_ROLE_OPTIONS = ['analyst', 'drafter', 'operator', 'publisher', 'admin'];
    const MEMBER_ROLE_OPTIONS = ['owner', 'admin', 'operator', 'viewer'];

    let sessionToken = '';
    let workspaceId = '';
    let latestData = null;
    let currentPerms = { isAdmin: false, canPairBrowser: false };
    let editingState = { agentId: null, memberId: null, browserId: null };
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
        btn.textContent = '✓ Copied';
        setTimeout(() => { btn.textContent = defaultLabel; }, 1500);
      } catch {
        showBanner('warn', 'Could not copy automatically; copy the value manually from the box.', 5000);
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
      $('new-token-title').textContent = title || '🔑 Credential Generated (save it now — shown only once)';
      $('new-token-pre').textContent = JSON.stringify(obj, null, 2);

      const quick = $('new-token-quick');
      quick.textContent = '';
      const entries = [];
      if (obj.owner && obj.owner.token) {
        entries.push({ label: '👑 Owner/Admin Token (for this Admin Console)', value: obj.owner.token });
      }
      if (obj.member && obj.member.token) {
        entries.push({ label: '👥 Member Token (' + obj.member.role + ')', value: obj.member.token });
      }
      if (obj.agent && obj.agent.token) {
        entries.push({ label: '🤖 MCP Agent Token (' + obj.agent.role + ')', value: obj.agent.token });
      }
      if (obj.defaultAgent && obj.defaultAgent.token) {
        entries.push({ label: '🤖 Default Agent Token (' + obj.defaultAgent.role + ')', value: obj.defaultAgent.token });
      }
      if (obj.browser && obj.browser.token) {
        entries.push({ label: '🌐 Browser Token (paste in extension)', value: obj.browser.token });
      }
      if (obj.mcpConfig) {
        const mcpSnippet = JSON.stringify({ mcpServers: { 'browser-bridge-cloud': obj.mcpConfig } }, null, 2);
        entries.push({ label: '📋 Ready-to-paste MCP JSON config', value: mcpSnippet, isBlock: true });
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
        val.textContent = item.isBlock ? (obj.mcpConfig.url + ' (JSON ready to copy)') : item.value;
        left.append(lbl, val);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'primary sm';
        const btnLabel = item.isBlock ? '📋 Copy MCP JSON' : '📋 Copy Token';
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

      $('ws-rename-toggle-btn').classList.toggle('hidden', !isAdmin);

      const adminNote = kind === 'agt'
        ? '🔒 Signed in with an agent token (' + role + ', abb_agt_...). This action requires your Owner/Admin Token (abb_usr_...).'
        : '🔒 Your current role (' + role + ') does not have admin permissions (owner or admin required).';

      const browserNote = kind === 'agt'
        ? '🔒 Signed in with an agent token (' + role + '). Pairing browsers requires owner, admin, or operator role.'
        : '🔒 Your current role (' + role + ') cannot pair browsers (owner, admin, or operator required).';

      if (!isAdmin) {
        $('role-warning-title').textContent = kind === 'agt'
          ? '⚠️ Signed in with Agent Token (' + role + ') — Read-Only Mode'
          : '⚠️ Limited Permissions Session (role: ' + role + ')';
        $('role-warning-desc').textContent = kind === 'agt'
          ? 'Agent tokens (abb_agt_...) are for connecting MCP/AI clients and cannot create or edit tokens, members, browsers, or policies. Open this console from the "🛡️ Admin Console" button in the extension or sign in with your Owner/Admin Token (abb_usr_...).'
          : 'Your account has role "' + role + '". To manage agents, users, and policies, sign in with an Owner or Admin token (abb_usr_...).';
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
      latestData = null;
      editingState = { agentId: null, memberId: null, browserId: null };
      currentPerms = { isAdmin: false, canPairBrowser: false };
      saveSession('');
      $('dash').classList.add('hidden');
      $('logout-btn').classList.add('hidden');
      $('auth-card').classList.remove('hidden');
      $('new-token-banner').classList.add('hidden');
      $('role-warning-banner').classList.add('hidden');
      $('ws-rename-form').classList.add('hidden');
      hideBanner();
      if (focusLogin) {
        $('login-token').value = '';
        $('login-token').focus();
      }
    }

    function renderAgentsTable(data) {
      const isAdmin = currentPerms.isAdmin;
      const agents = data.agents || [];
      if (agents.length === 0) {
        $('agents-tbody').innerHTML = '<tr><td colspan="4" class="muted">No agents yet.</td></tr>';
        return;
      }

      const rows = [];
      for (const a of agents) {
        const isEditing = isAdmin && editingState.agentId === a.id;
        const capInfo = a.capabilities && a.capabilities.length
          ? ' <span class="badge info">' + a.capabilities.length + ' custom perms</span>'
          : '';
        rows.push(
          '<tr>' +
          '<td><div>' + esc(a.name) + (a.revokedAt ? ' <span class="badge err">revoked</span>' : '') + '</div>' +
          '<div class="muted small"><code>' + esc(a.tokenPrefix || '') + '</code></div></td>' +
          '<td><span class="badge ok">' + esc(a.role) + '</span>' + capInfo + '</td>' +
          '<td>' + esc(a.allowedDomains && a.allowedDomains.length ? a.allowedDomains.join(', ') : '*') + '</td>' +
          '<td><div class="actions">' +
          (!isAdmin ? '' : (
            '<button type="button" class="sm" data-edit-agent="' + esc(a.id) + '">' + (isEditing ? 'Close' : '✏️ Edit') + '</button>' +
            (a.revokedAt
              ? '<button type="button" class="ok-btn sm" data-reactivate-agent="' + esc(a.id) + '">Reactivate</button>' +
                '<button type="button" class="danger sm" data-delete-agent="' + esc(a.id) + '">Delete</button>'
              : '<button type="button" class="danger sm" data-revoke-agent="' + esc(a.id) + '">Revoke</button>')
          )) +
          '</div></td></tr>'
        );

        if (isEditing) {
          const customEnabled = Boolean(a.capabilities && a.capabilities.length > 0);
          const capSet = new Set(a.capabilities || []);
          const roleOpts = AGENT_ROLE_OPTIONS.map((r) =>
            '<option value="' + r + '"' + (a.role === r ? ' selected' : '') + '>' + r + '</option>'
          ).join('');
          const capBoxes = ALL_CAPS.map((c) =>
            '<label class="cap-chk"><input type="checkbox" data-edit-agent-cap="' + c.id + '"' + (capSet.has(c.id) ? ' checked' : '') + ' />' + esc(c.label) + '</label>'
          ).join('');

          rows.push(
            '<tr class="edit-row"><td colspan="4"><div class="edit-panel">' +
            '<div class="row">' +
            '<input id="edit-agent-name-' + esc(a.id) + '" value="' + esc(a.name) + '" placeholder="Agent name" style="flex:1;min-width:140px;" />' +
            '<select id="edit-agent-role-' + esc(a.id) + '">' + roleOpts + '</select>' +
            '<input id="edit-agent-domains-' + esc(a.id) + '" value="' + esc((a.allowedDomains || []).join(', ')) + '" placeholder="Domains (blank = all *)" style="flex:1;min-width:150px;" />' +
            '</div>' +
            '<div>' +
            '<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#cbd5e1;cursor:pointer;">' +
            '<input type="checkbox" id="edit-agent-custom-caps-' + esc(a.id) + '"' + (customEnabled ? ' checked' : '') + ' />' +
            'Customize granular permissions (leave unchecked to use standard role permissions)</label>' +
            '<div id="edit-agent-caps-box-' + esc(a.id) + '" class="caps-grid' + (customEnabled ? '' : ' hidden') + '">' + capBoxes + '</div>' +
            '</div>' +
            '<div class="row" style="justify-content:space-between;">' +
            '<div class="row">' +
            '<button type="button" class="primary sm" data-save-agent="' + esc(a.id) + '">💾 Save Permissions</button>' +
            '<button type="button" class="warn-btn sm" data-rotate-agent="' + esc(a.id) + '">🔄 Rotate Token</button>' +
            '<button type="button" class="sm" data-cancel-agent="' + esc(a.id) + '">Cancel</button>' +
            '</div>' +
            '<button type="button" class="danger sm" data-delete-agent="' + esc(a.id) + '">🗑️ Delete Permanently</button>' +
            '</div>' +
            '</div></td></tr>'
          );
        }
      }

      $('agents-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-edit-agent]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.editAgent;
          editingState.agentId = editingState.agentId === id ? null : id;
          renderAgentsTable(latestData);
        });
      });

      document.querySelectorAll('[data-cancel-agent]').forEach((btn) => {
        btn.addEventListener('click', () => {
          editingState.agentId = null;
          renderAgentsTable(latestData);
        });
      });

      if (editingState.agentId) {
        const aid = editingState.agentId;
        const customToggle = $('edit-agent-custom-caps-' + aid);
        const capsBox = $('edit-agent-caps-box-' + aid);
        if (customToggle && capsBox) {
          customToggle.addEventListener('change', () => {
            capsBox.classList.toggle('hidden', !customToggle.checked);
          });
        }
      }

      document.querySelectorAll('[data-save-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.saveAgent;
          const name = ($('edit-agent-name-' + id)?.value || '').trim();
          const role = $('edit-agent-role-' + id)?.value || 'analyst';
          const rawDomains = ($('edit-agent-domains-' + id)?.value || '');
          const allowedDomains = rawDomains.split(',').map((s) => s.trim()).filter((s) => s && s !== '*');
          const useCustom = Boolean($('edit-agent-custom-caps-' + id)?.checked);
          let capabilities = null;
          if (useCustom) {
            capabilities = [...document.querySelectorAll('#edit-agent-caps-box-' + id + ' input[type="checkbox"]:checked')]
              .map((el) => el.dataset.editAgentCap);
            if (capabilities.length === 0) {
              setFormMsg('agent-form-msg', 'err', '⛔ Select at least one custom permission or uncheck the option.');
              return;
            }
          }
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ name, role, allowedDomains, capabilities }),
            });
            editingState.agentId = null;
            setFormMsg('agent-form-msg', 'ok', '✓ Permissions for "' + name + '" updated (role: ' + role + '). Existing token uses the new permissions immediately.');
            showBanner('ok', 'Agent "' + name + '" updated (role: ' + role + ').', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '💾 Save Permissions';
            setFormMsg('agent-form-msg', 'err', '⛔ ' + err.message);
            showBanner('err', 'Error updating agent: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-rotate-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.rotateAgent;
          btn.disabled = true;
          btn.textContent = 'Rotating…';
          try {
            const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ rotateToken: true }),
            });
            editingState.agentId = null;
            showTokenBanner('🔄 New Agent Token (' + res.agent.name + ' · ' + res.agent.role + ')', res);
            showBanner('ok', 'Agent token rotated. The previous token is no longer active.', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '🔄 Rotate Token';
            showBanner('err', 'Error rotating token: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-reactivate-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.reactivateAgent;
          btn.disabled = true;
          btn.textContent = 'Reactivating…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ reactivate: true }),
            });
            showBanner('ok', 'Agent reactivated.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Reactivate';
            showBanner('err', 'Error reactivating agent: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revoking…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(btn.dataset.revokeAgent), { method: 'DELETE' });
            editingState.agentId = null;
            showBanner('ok', 'Agent revoked.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revoke';
            showBanner('err', 'Error revoking agent: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-delete-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Deleting…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents/' + encodeURIComponent(btn.dataset.deleteAgent) + '?permanent=1', { method: 'DELETE' });
            editingState.agentId = null;
            showBanner('ok', 'Agent permanently deleted.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            showBanner('err', 'Error deleting agent: ' + err.message);
          }
        });
      });
    }

    function renderMembersTable(data) {
      const isAdmin = currentPerms.isAdmin;
      const myId = data.viewer?.agentId || '';
      const members = data.members || [];
      if (members.length === 0) {
        $('members-tbody').innerHTML = '<tr><td colspan="4" class="muted">No members yet.</td></tr>';
        return;
      }

      const rows = [];
      for (const m of members) {
        const isSelf = m.id === myId;
        const isEditing = isAdmin && editingState.memberId === m.id;
        rows.push(
          '<tr>' +
          '<td>' + esc(m.name) + (isSelf ? ' <span class="badge ok">you</span>' : '') + (m.revoked_at ? ' <span class="badge err">revoked</span>' : '') + '</td>' +
          '<td><span class="badge warn">' + esc(m.role) + '</span></td>' +
          '<td><code>' + esc(m.token_prefix) + '</code></td>' +
          '<td><div class="actions">' +
          (!isAdmin ? '' : (
            '<button type="button" class="sm" data-edit-member="' + esc(m.id) + '">' + (isEditing ? 'Close' : '✏️ Edit') + '</button>' +
            (isSelf ? '' : (m.revoked_at
              ? '<button type="button" class="ok-btn sm" data-reactivate-member="' + esc(m.id) + '">Reactivate</button>' +
                '<button type="button" class="danger sm" data-delete-member="' + esc(m.id) + '">Delete</button>'
              : '<button type="button" class="danger sm" data-revoke-member="' + esc(m.id) + '">Revoke</button>'))
          )) +
          '</div></td></tr>'
        );

        if (isEditing) {
          const roleOpts = MEMBER_ROLE_OPTIONS.map((r) =>
            '<option value="' + r + '"' + (m.role === r ? ' selected' : '') + '>' + r + '</option>'
          ).join('');
          rows.push(
            '<tr class="edit-row"><td colspan="4"><div class="edit-panel">' +
            '<div class="row">' +
            '<input id="edit-member-name-' + esc(m.id) + '" value="' + esc(m.name) + '" placeholder="Name" style="flex:1;" />' +
            '<select id="edit-member-role-' + esc(m.id) + '">' + roleOpts + '</select>' +
            '</div>' +
            '<div class="row" style="justify-content:space-between;">' +
            '<div class="row">' +
            '<button type="button" class="primary sm" data-save-member="' + esc(m.id) + '">💾 Save</button>' +
            '<button type="button" class="warn-btn sm" data-rotate-member="' + esc(m.id) + '">🔄 Rotate Token</button>' +
            '<button type="button" class="sm" data-cancel-member="' + esc(m.id) + '">Cancel</button>' +
            '</div>' +
            (isSelf ? '' : '<button type="button" class="danger sm" data-delete-member="' + esc(m.id) + '">🗑️ Delete Permanently</button>') +
            '</div>' +
            '</div></td></tr>'
          );
        }
      }

      $('members-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-edit-member]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.editMember;
          editingState.memberId = editingState.memberId === id ? null : id;
          renderMembersTable(latestData);
        });
      });

      document.querySelectorAll('[data-cancel-member]').forEach((btn) => {
        btn.addEventListener('click', () => {
          editingState.memberId = null;
          renderMembersTable(latestData);
        });
      });

      document.querySelectorAll('[data-save-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.saveMember;
          const name = ($('edit-member-name-' + id)?.value || '').trim();
          const role = $('edit-member-role-' + id)?.value || 'admin';
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ name, role }),
            });
            editingState.memberId = null;
            setFormMsg('member-form-msg', 'ok', '✓ Member "' + name + '" updated (role: ' + role + ').');
            showBanner('ok', 'Member "' + name + '" updated (role: ' + role + ').', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '💾 Save';
            setFormMsg('member-form-msg', 'err', '⛔ ' + err.message);
            showBanner('err', 'Error updating member: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-rotate-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.rotateMember;
          btn.disabled = true;
          btn.textContent = 'Rotating…';
          try {
            const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ rotateToken: true }),
            });
            if (id === myId && res.member && res.member.token) {
              sessionToken = res.member.token;
              saveSession(sessionToken);
            }
            editingState.memberId = null;
            showTokenBanner('🔄 New Member Token (' + res.member.name + ' · ' + res.member.role + ')', res);
            showBanner('ok', 'Member token rotated.', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '🔄 Rotate Token';
            showBanner('err', 'Error rotating member token: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-reactivate-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.reactivateMember;
          btn.disabled = true;
          btn.textContent = 'Reactivating…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ reactivate: true }),
            });
            showBanner('ok', 'Member reactivated.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Reactivate';
            showBanner('err', 'Error reactivating member: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revoking…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(btn.dataset.revokeMember), { method: 'DELETE' });
            editingState.memberId = null;
            showBanner('ok', 'Member revoked.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revoke';
            showBanner('err', 'Error revoking member: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-delete-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Deleting…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members/' + encodeURIComponent(btn.dataset.deleteMember) + '?permanent=1', { method: 'DELETE' });
            editingState.memberId = null;
            showBanner('ok', 'Member permanently deleted.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            showBanner('err', 'Error deleting member: ' + err.message);
          }
        });
      });
    }

    function renderBrowsersTable(data) {
      const isAdmin = currentPerms.isAdmin;
      const browsers = data.browsers || [];
      if (browsers.length === 0) {
        $('browsers-tbody').innerHTML = '<tr><td colspan="4" class="muted">No paired browsers yet.</td></tr>';
        return;
      }

      const rows = [];
      for (const b of browsers) {
        const isEditing = isAdmin && editingState.browserId === b.id;
        rows.push(
          '<tr>' +
          '<td><div>' + esc(b.name) + (b.revoked_at ? ' <span class="badge err">revoked</span>' : '') + '</div>' +
          '<div class="muted small"><code>' + esc(b.token_prefix || '') + '</code></div></td>' +
          '<td><span class="badge ' + (b.online ? 'ok' : '') + '">' + (b.online ? 'ONLINE' : 'offline') + '</span></td>' +
          '<td>' + esc(b.last_seen_at ? b.last_seen_at.replace('T', ' ').slice(0, 19) : '—') + '</td>' +
          '<td><div class="actions">' +
          (!isAdmin ? '' : (
            '<button type="button" class="sm" data-edit-browser="' + esc(b.id) + '">' + (isEditing ? 'Close' : '✏️ Edit') + '</button>' +
            (b.revoked_at
              ? '<button type="button" class="ok-btn sm" data-reactivate-browser="' + esc(b.id) + '">Reactivate</button>' +
                '<button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">Delete</button>'
              : '<button type="button" class="danger sm" data-revoke-browser="' + esc(b.id) + '">Revoke</button>')
          )) +
          '</div></td></tr>'
        );

        if (isEditing) {
          rows.push(
            '<tr class="edit-row"><td colspan="4"><div class="edit-panel">' +
            '<div class="row">' +
            '<input id="edit-browser-name-' + esc(b.id) + '" value="' + esc(b.name) + '" placeholder="Browser name" style="flex:1;" />' +
            '</div>' +
            '<div class="row" style="justify-content:space-between;">' +
            '<div class="row">' +
            '<button type="button" class="primary sm" data-save-browser="' + esc(b.id) + '">💾 Save</button>' +
            '<button type="button" class="warn-btn sm" data-rotate-browser="' + esc(b.id) + '">🔄 Rotate Token</button>' +
            '<button type="button" class="sm" data-cancel-browser="' + esc(b.id) + '">Cancel</button>' +
            '</div>' +
            '<button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">🗑️ Delete Permanently</button>' +
            '</div>' +
            '</div></td></tr>'
          );
        }
      }

      $('browsers-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-edit-browser]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.editBrowser;
          editingState.browserId = editingState.browserId === id ? null : id;
          renderBrowsersTable(latestData);
        });
      });

      document.querySelectorAll('[data-cancel-browser]').forEach((btn) => {
        btn.addEventListener('click', () => {
          editingState.browserId = null;
          renderBrowsersTable(latestData);
        });
      });

      document.querySelectorAll('[data-save-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.saveBrowser;
          const name = ($('edit-browser-name-' + id)?.value || '').trim();
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ name }),
            });
            editingState.browserId = null;
            setFormMsg('browser-form-msg', 'ok', '✓ Browser renamed to "' + name + '".');
            showBanner('ok', 'Browser renamed to "' + name + '".', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '💾 Save';
            setFormMsg('browser-form-msg', 'err', '⛔ ' + err.message);
            showBanner('err', 'Error updating browser: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-rotate-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.rotateBrowser;
          btn.disabled = true;
          btn.textContent = 'Rotating…';
          try {
            const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ rotateToken: true }),
            });
            editingState.browserId = null;
            showTokenBanner('🔄 New Browser Token (' + res.browser.name + ')', res);
            showBanner('ok', 'Browser token rotated. Paste the new token in the extension.', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '🔄 Rotate Token';
            showBanner('err', 'Error rotating browser token: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-reactivate-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.reactivateBrowser;
          btn.disabled = true;
          btn.textContent = 'Reactivating…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(id), {
              method: 'PATCH',
              body: JSON.stringify({ reactivate: true }),
            });
            showBanner('ok', 'Browser reactivated.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Reactivate';
            showBanner('err', 'Error reactivating browser: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Revoking…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(btn.dataset.revokeBrowser), { method: 'DELETE' });
            editingState.browserId = null;
            showBanner('ok', 'Browser revoked and disconnected.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revoke';
            showBanner('err', 'Error revoking browser: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-delete-browser]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Deleting…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(btn.dataset.deleteBrowser) + '?permanent=1', { method: 'DELETE' });
            editingState.browserId = null;
            showBanner('ok', 'Browser permanently deleted.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            showBanner('err', 'Error deleting browser: ' + err.message);
          }
        });
      });
    }

    function renderPoliciesTable(data) {
      const isAdmin = currentPerms.isAdmin;
      const entries = Object.entries(data.policies || {});
      if (entries.length === 0) {
        $('policies-tbody').innerHTML = '<tr><td colspan="4" class="muted">No global policies yet.</td></tr>';
        return;
      }

      $('policies-tbody').innerHTML = entries.map(([dom, p]) => {
        const levelCell = isAdmin
          ? '<select class="inline-sel" data-update-policy-level="' + esc(dom) + '">' +
            '<option value="confirm"' + (p.level === 'confirm' ? ' selected' : '') + '>1-Click (amber)</option>' +
            '<option value="autonomous"' + (p.level === 'autonomous' ? ' selected' : '') + '>Autonomous (green)</option>' +
            '<option value="blocked"' + (p.level === 'blocked' ? ' selected' : '') + '>Blocked (red)</option>' +
            '</select>'
          : '<span class="badge ' + (p.level === 'autonomous' ? 'ok' : p.level === 'blocked' ? 'err' : 'warn') + '">' + esc(p.level) + '</span>';

        return '<tr>' +
          '<td><code>' + esc(dom) + '</code></td>' +
          '<td>' + levelCell + '</td>' +
          '<td>' + esc(p.updatedAt ? p.updatedAt.replace('T', ' ').slice(0, 19) : '') + '</td>' +
          '<td><div class="actions">' +
          (!isAdmin ? '' : '<button type="button" class="danger sm" data-delete-policy="' + esc(dom) + '">Delete</button>') +
          '</div></td></tr>';
      }).join('');

      document.querySelectorAll('[data-update-policy-level]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          const dom = sel.dataset.updatePolicyLevel;
          const level = sel.value;
          sel.disabled = true;
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies', {
              method: 'PUT',
              body: JSON.stringify({ policies: { [dom]: { enabled: level !== 'blocked', level } } }),
            });
            setFormMsg('policy-form-msg', 'ok', '✓ Policy for "' + dom + '" changed to ' + level + ' and synced.');
            showBanner('ok', 'Policy for "' + dom + '" updated to ' + level + '.', 4000);
            await loadDashboard();
          } catch (err) {
            sel.disabled = false;
            setFormMsg('policy-form-msg', 'err', '⛔ ' + err.message);
            showBanner('err', 'Error updating policy: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-delete-policy]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const dom = btn.dataset.deletePolicy;
          btn.disabled = true;
          btn.textContent = 'Deleting…';
          try {
            await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies/' + encodeURIComponent(dom), { method: 'DELETE' });
            setFormMsg('policy-form-msg', 'ok', '✓ Policy for "' + dom + '" deleted.');
            showBanner('ok', 'Policy for "' + dom + '" deleted and synced.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            setFormMsg('policy-form-msg', 'err', '⛔ ' + err.message);
            showBanner('err', 'Error deleting policy: ' + err.message);
          }
        });
      });
    }

    async function loadDashboard() {
      const data = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/overview');
      latestData = data;
      const kind = data.viewerKind || (parseTokenInfo(sessionToken)?.kind || 'usr');
      const kindLabel = kind === 'agt' ? 'agent token' : 'member';

      $('auth-card').classList.add('hidden');
      $('dash').classList.remove('hidden');
      $('logout-btn').classList.remove('hidden');
      $('ws-title').textContent = (data.workspace?.name || 'Workspace') + ' (' + (data.workspace?.id || workspaceId) + ')';
      $('ws-meta').textContent = 'Signed in as: ' + (data.viewer?.name || 'User') + ' [' + (data.viewer?.role || '?') + ' · ' + kindLabel + ']';

      applyPermissionsUI(data);
      renderAgentsTable(data);
      renderMembersTable(data);
      renderBrowsersTable(data);
      renderPoliciesTable(data);

      $('audit-tbody').innerHTML = (data.audit || []).map((ev) =>
        '<tr><td>' + esc(String(ev.ts || '').slice(11, 19)) + '</td><td>' + esc(ev.actor_name) + '</td><td>' + esc(ev.actor_role) + '</td><td><code>' + esc(ev.method) + '</code></td><td>' + esc(ev.domain || '—') + '</td><td><span class="badge ' + (ev.status === 'ok' ? 'ok' : 'err') + '">' + esc(ev.status) + '</span></td><td>' + esc(ev.detail || '') + '</td></tr>'
      ).join('') || '<tr><td colspan="7" class="muted">No audit events recorded yet.</td></tr>';
    }

    $('status-banner-close').addEventListener('click', hideBanner);
    $('close-token-banner-btn').addEventListener('click', () => $('new-token-banner').classList.add('hidden'));
    $('logout-btn').addEventListener('click', () => doLogout(false));
    $('switch-admin-btn').addEventListener('click', () => doLogout(true));

    $('ws-rename-toggle-btn').addEventListener('click', () => {
      const form = $('ws-rename-form');
      const willShow = form.classList.contains('hidden');
      form.classList.toggle('hidden', !willShow);
      if (willShow) {
        $('ws-rename-input').value = latestData?.workspace?.name || '';
        $('ws-rename-input').focus();
      }
    });

    $('ws-rename-cancel-btn').addEventListener('click', () => {
      $('ws-rename-form').classList.add('hidden');
    });

    $('ws-rename-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('ws-rename-input').value.trim();
      if (!name) return;
      const btn = $('ws-rename-save-btn');
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId), {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        });
        $('ws-rename-form').classList.add('hidden');
        showBanner('ok', 'Workspace renamed to "' + name + '".', 4000);
        await loadDashboard();
      } catch (err) {
        showBanner('err', 'Could not rename workspace: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '💾 Save';
      }
    });

    $('create-ws-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').textContent = '';
      hideBanner();
      const btn = $('create-ws-btn');
      btn.disabled = true;
      btn.textContent = 'Creating…';
      try {
        const res = await api('/api/v1/workspaces', {
          method: 'POST',
          body: JSON.stringify({ name: $('new-ws-name').value.trim(), ownerName: $('new-owner-name').value.trim() }),
        });
        sessionToken = res.owner.token;
        workspaceId = res.workspace.id;
        saveSession(sessionToken);
        showTokenBanner('🔑 Workspace Created — Save Your Credentials Now', res);
        showBanner('ok', 'Workspace "' + res.workspace.name + '" created. Signed in as Owner.', 5000);
        await loadDashboard();
      } catch (err) {
        $('auth-error').textContent = err.message;
        showBanner('err', 'Could not create workspace: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create Workspace';
      }
    });

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').textContent = '';
      hideBanner();
      const info = parseTokenInfo($('login-token').value);
      if (!info) {
        $('auth-error').textContent = 'Invalid token. Must start with abb_usr_ws_... (Owner/Admin) or abb_agt_ws_...';
        return;
      }
      if (info.kind === 'ext') {
        $('auth-error').textContent = 'That is a browser token (abb_ext_...) meant for the Chrome/Brave extension. Use your Owner/Admin Token (abb_usr_...) here.';
        return;
      }
      const btn = $('login-btn');
      btn.disabled = true;
      btn.textContent = 'Signing in…';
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
        showBanner('err', 'Could not sign in: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });

    $('refresh-btn').addEventListener('click', async () => {
      const btn = $('refresh-btn');
      btn.disabled = true;
      btn.textContent = '↻ Refreshing…';
      try {
        await loadDashboard();
        showBanner('ok', 'Console refreshed.', 2500);
      } catch (err) {
        showBanner('err', 'Refresh failed: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '↻ Refresh';
      }
    });

    $('create-agent-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('agent-form-msg', '', '');
      const name = $('agent-name').value.trim();
      if (!name) { setFormMsg('agent-form-msg', 'err', 'Enter a name for the agent.'); return; }
      const btn = $('create-agent-btn');
      btn.disabled = true;
      btn.textContent = 'Creating…';
      try {
        const domains = $('agent-domains').value.split(',').map((s) => s.trim()).filter(Boolean);
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents', {
          method: 'POST',
          body: JSON.stringify({ name, role: $('agent-role').value, allowedDomains: domains }),
        });
        $('agent-name').value = '';
        $('agent-domains').value = '';
        setFormMsg('agent-form-msg', 'ok', '✓ Agent "' + res.agent.name + '" created. Copy its token from the green box above.');
        showTokenBanner('🤖 Agent Token Generated (' + res.agent.name + ' · ' + res.agent.role + ')', res);
        showBanner('ok', 'Agent token "' + res.agent.name + '" created.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('agent-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'Could not create agent token: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = '+ Token';
      }
    });

    $('create-member-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('member-form-msg', '', '');
      const name = $('member-name').value.trim();
      if (!name) { setFormMsg('member-form-msg', 'err', 'Enter the member name.'); return; }
      const btn = $('create-member-btn');
      btn.disabled = true;
      btn.textContent = 'Creating…';
      try {
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members', {
          method: 'POST',
          body: JSON.stringify({ name, role: $('member-role').value }),
        });
        $('member-name').value = '';
        setFormMsg('member-form-msg', 'ok', '✓ Member "' + res.member.name + '" added. Copy their token from the green box above.');
        showTokenBanner('👥 Member Token Generated (' + res.member.name + ' · ' + res.member.role + ')', res);
        showBanner('ok', 'Member "' + res.member.name + '" added.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('member-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'Could not add member: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = '+ Member';
      }
    });

    $('pair-browser-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('browser-form-msg', '', '');
      const name = $('browser-name').value.trim();
      if (!name) { setFormMsg('browser-form-msg', 'err', 'Enter a name for the browser.'); return; }
      const btn = $('pair-browser-btn');
      btn.disabled = true;
      btn.textContent = 'Generating…';
      try {
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/pairing', {
          method: 'POST',
          body: JSON.stringify({ name }),
        });
        $('browser-name').value = '';
        setFormMsg('browser-form-msg', 'ok', '✓ Browser token "' + res.browser.name + '" created. Paste it into the extension.');
        showTokenBanner('🌐 Browser Token Generated (' + res.browser.name + ')', res);
        showBanner('ok', 'Browser "' + res.browser.name + '" ready to pair.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('browser-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'Could not pair browser: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.canPairBrowser;
        btn.textContent = '+ Pair Browser';
      }
    });

    $('policy-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('policy-form-msg', '', '');
      const dom = $('policy-domain').value.trim();
      const level = $('policy-level').value;
      if (!dom) { setFormMsg('policy-form-msg', 'err', 'Enter a domain (e.g. flow.google.com).'); return; }
      const btn = $('policy-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies', {
          method: 'PUT',
          body: JSON.stringify({ policies: { [dom]: { enabled: level !== 'blocked', level } } }),
        });
        $('policy-domain').value = '';
        setFormMsg('policy-form-msg', 'ok', '✓ Policy for "' + dom + '" saved and synced.');
        showBanner('ok', 'Policy for "' + dom + '" (' + level + ') saved and synced to connected browsers.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('policy-form-msg', 'err', '⛔ ' + err.message);
        showBanner('err', 'Could not save policy: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = 'Save';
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
          $('auth-error').textContent = 'Could not restore session: ' + err.message;
        }
      }
    })();
  </script>
</body>
</html>`;
}
