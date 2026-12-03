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
    .top { border-bottom:1px solid var(--border); background:rgba(15,19,32,0.9); padding:12px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .wrap { max-width:1120px; margin:0 auto; padding:22px 16px 64px; display:flex; flex-direction:column; gap:18px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:18px; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }
    h1 { margin:0; font-size:20px; }
    h2 { margin:0 0 10px; font-size:15px; color:var(--cyan); }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    input, select { background:#090d18; color:var(--text); border:1px solid var(--border); border-radius:10px; padding:8px 10px; font-size:13px; }
    button { cursor:pointer; border-radius:10px; padding:8px 13px; font-weight:700; font-size:13px; border:1px solid var(--border); background:var(--surface-2); color:var(--text); }
    button.primary { background:linear-gradient(135deg,var(--cyan),#38bdf8); color:#070910; border-color:transparent; }
    button.danger { background:rgba(254,44,85,0.14); border-color:rgba(254,44,85,0.45); color:#fda4af; }
    .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; background:var(--surface-2); color:var(--muted); }
    .badge.ok { background:rgba(16,185,129,0.16); color:#6ee7b7; }
    .badge.warn { background:rgba(245,158,11,0.16); color:#fcd34d; }
    .badge.err { background:rgba(254,44,85,0.16); color:#fda4af; }
    table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:8px; }
    th, td { text-align:left; padding:8px; border-bottom:1px solid var(--border); }
    th { color:var(--muted); font-size:11px; text-transform:uppercase; }
    pre { background:#090d18; border:1px solid var(--border); border-radius:12px; padding:12px; font-size:12px; overflow-x:auto; }
    .muted { color:var(--muted); font-size:12.5px; margin:0; }
    .hidden { display:none !important; }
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
    <section id="auth-card" class="card">
      <h2>Conectar a un Workspace (o crear uno nuevo)</h2>
      <p class="muted" style="margin-bottom:12px;">
        Cada workspace corre aislado en su propio Cloudflare Durable Object SQLite con múltiples administradores, agentes con tokens RBAC y navegadores conectados por WebSocket.
      </p>
      <div class="grid-2">
        <div class="card" style="background:var(--surface-2);">
          <h2>⚡ Crear nuevo Workspace</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="new-ws-name" placeholder="Nombre del Workspace" value="AgentMine Team" style="flex:1;" />
            <input id="new-owner-name" placeholder="Tu nombre (Owner)" value="Admin" style="flex:1;" />
          </div>
          <button type="button" id="create-ws-btn" class="primary">Crear Workspace</button>
        </div>
        <div class="card" style="background:var(--surface-2);">
          <h2>🔑 Entrar con Token Admin / Miembro</h2>
          <div class="row" style="margin-bottom:8px;">
            <input id="login-token" type="password" placeholder="abb_usr_ws_..." style="flex:1;" />
          </div>
          <button type="button" id="login-btn" class="primary">Entrar</button>
        </div>
      </div>
      <p id="auth-error" class="muted" style="color:#fda4af;margin-top:10px;"></p>
    </section>

    <section id="new-token-banner" class="card hidden" style="border-color:rgba(16,185,129,0.5);">
      <h2>🔑 Credencial generada (guárdala ahora — solo se muestra una vez)</h2>
      <pre id="new-token-pre"></pre>
    </section>

    <div id="dash" class="hidden" style="display:flex;flex-direction:column;gap:18px;">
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
          <h2>🤖 Agentes MCP / API (RBAC)</h2>
          <form id="create-agent-form" class="row" style="margin-bottom:8px;">
            <input id="agent-name" placeholder="Nombre (ej. X Analyst)" required style="flex:1;" />
            <select id="agent-role">
              <option value="analyst">analyst (solo lectura)</option>
              <option value="drafter">drafter (borradores)</option>
              <option value="operator">operator (acciones)</option>
              <option value="publisher">publisher (publicar 1-clic)</option>
              <option value="admin">admin (control total)</option>
            </select>
            <input id="agent-domains" placeholder="Dominios (ej. x.com,labs.google)" style="flex:1;" />
            <button type="submit" class="primary">+ Token</button>
          </form>
          <table><thead><tr><th>Agente</th><th>Rol</th><th>Dominios</th><th></th></tr></thead><tbody id="agents-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>👥 Usuarios y Multi-Administradores</h2>
          <form id="create-member-form" class="row" style="margin-bottom:8px;">
            <input id="member-name" placeholder="Nombre" required style="flex:1;" />
            <select id="member-role">
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="viewer">viewer</option>
              <option value="owner">owner</option>
            </select>
            <button type="submit" class="primary">+ Miembro</button>
          </form>
          <table><thead><tr><th>Miembro</th><th>Rol</th><th>Token</th><th></th></tr></thead><tbody id="members-tbody"></tbody></table>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <h2>🌐 Navegadores Conectados</h2>
          <form id="pair-browser-form" class="row" style="margin-bottom:8px;">
            <input id="browser-name" placeholder="Nombre (ej. Chrome Oficina)" required style="flex:1;" />
            <button type="submit" class="primary">+ Vincular Navegador</button>
          </form>
          <table><thead><tr><th>Navegador</th><th>Estado</th><th>Última vez</th></tr></thead><tbody id="browsers-tbody"></tbody></table>
        </section>

        <section class="card">
          <h2>🛡️ Políticas Sincronizadas de Dominio</h2>
          <form id="policy-form" class="row" style="margin-bottom:8px;">
            <input id="policy-domain" placeholder="ej. x.com" required style="flex:1;" />
            <select id="policy-level">
              <option value="confirm">1-clic (amarillo)</option>
              <option value="autonomous">Autónomo (verde)</option>
              <option value="blocked">Bloqueado (rojo)</option>
            </select>
            <button type="submit" class="primary">Guardar</button>
          </form>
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
    let sessionToken = '';
    let workspaceId = '';

    function parseWsFromToken(tok) {
      const m = /^abb_(?:usr|agt|ext)_(ws_[a-f0-9]+)_/i.exec(String(tok || '').trim());
      return m ? m[1].toLowerCase() : '';
    }

    async function api(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
      const res = await fetch(path, Object.assign({}, opts, { headers }));
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'HTTP ' + res.status);
      return data;
    }

    function showTokenBanner(obj) {
      $('new-token-pre').textContent = JSON.stringify(obj, null, 2);
      $('new-token-banner').classList.remove('hidden');
    }

    async function loadDashboard() {
      const data = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/overview');
      $('auth-card').classList.add('hidden');
      $('dash').classList.remove('hidden');
      $('logout-btn').classList.remove('hidden');
      $('ws-title').textContent = data.workspace.name + ' (' + data.workspace.id + ')';
      $('ws-meta').textContent = 'Conectado como: ' + data.viewer.name + ' [' + data.viewer.role + ']';

      $('agents-tbody').innerHTML = data.agents.map((a) =>
        '<tr><td>' + a.name + (a.revokedAt ? ' <span class="badge err">revocado</span>' : '') + '</td>' +
        '<td><span class="badge ok">' + a.role + '</span></td>' +
        '<td>' + (a.allowedDomains ? a.allowedDomains.join(', ') : '*') + '</td>' +
        '<td>' + (a.revokedAt ? '' : '<button class="danger" data-revoke-agent="' + a.id + '">Revocar</button>') + '</td></tr>'
      ).join('');

      $('members-tbody').innerHTML = data.members.map((m) =>
        '<tr><td>' + m.name + (m.revoked_at ? ' <span class="badge err">revocado</span>' : '') + '</td>' +
        '<td><span class="badge warn">' + m.role + '</span></td>' +
        '<td><code>' + m.token_prefix + '</code></td>' +
        '<td>' + (m.revoked_at ? '' : '<button class="danger" data-revoke-member="' + m.id + '">Revocar</button>') + '</td></tr>'
      ).join('');

      $('browsers-tbody').innerHTML = data.browsers.map((b) =>
        '<tr><td>' + b.name + '</td>' +
        '<td><span class="badge ' + (b.online ? 'ok' : '') + '">' + (b.online ? 'ONLINE' : 'offline') + '</span></td>' +
        '<td>' + (b.last_seen_at || '—') + '</td></tr>'
      ).join('');

      $('policies-tbody').innerHTML = Object.entries(data.policies || {}).map(([dom, p]) =>
        '<tr><td><code>' + dom + '</code></td><td><span class="badge ' + (p.level === 'autonomous' ? 'ok' : p.level === 'blocked' ? 'err' : 'warn') + '">' + p.level + '</span></td><td>' + (p.updatedAt || '') + '</td></tr>'
      ).join('') || '<tr><td colspan="3" class="muted">Sin políticas globales aún.</td></tr>';

      $('audit-tbody').innerHTML = (data.audit || []).map((ev) =>
        '<tr><td>' + ev.ts.slice(11, 19) + '</td><td>' + ev.actor_name + '</td><td>' + ev.actor_role + '</td><td><code>' + ev.method + '</code></td><td>' + (ev.domain || '—') + '</td><td><span class="badge ' + (ev.status === 'ok' ? 'ok' : 'err') + '">' + ev.status + '</span></td><td>' + (ev.detail || '') + '</td></tr>'
      ).join('');

      document.querySelectorAll('[data-revoke-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api('/api/v1/workspaces/' + workspaceId + '/agents/' + btn.dataset.revokeAgent, { method: 'DELETE' });
          await loadDashboard();
        });
      });
      document.querySelectorAll('[data-revoke-member]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api('/api/v1/workspaces/' + workspaceId + '/members/' + btn.dataset.revokeMember, { method: 'DELETE' });
          await loadDashboard();
        });
      });
    }

    $('create-ws-btn').addEventListener('click', async () => {
      $('auth-error').textContent = '';
      try {
        const res = await api('/api/v1/workspaces', {
          method: 'POST',
          body: JSON.stringify({ name: $('new-ws-name').value, ownerName: $('new-owner-name').value }),
        });
        sessionToken = res.owner.token;
        workspaceId = res.workspace.id;
        showTokenBanner(res);
        await loadDashboard();
      } catch (e) {
        $('auth-error').textContent = e.message;
      }
    });

    $('login-btn').addEventListener('click', async () => {
      $('auth-error').textContent = '';
      const tok = $('login-token').value.trim();
      const ws = parseWsFromToken(tok);
      if (!ws) { $('auth-error').textContent = 'Token inválido.'; return; }
      sessionToken = tok;
      workspaceId = ws;
      try { await loadDashboard(); } catch (e) { $('auth-error').textContent = e.message; }
    });

    $('logout-btn').addEventListener('click', () => {
      sessionToken = '';
      workspaceId = '';
      $('dash').classList.add('hidden');
      $('logout-btn').classList.add('hidden');
      $('auth-card').classList.remove('hidden');
      $('new-token-banner').classList.add('hidden');
    });

    $('refresh-btn').addEventListener('click', () => loadDashboard().catch(() => {}));

    $('create-agent-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const domains = $('agent-domains').value.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await api('/api/v1/workspaces/' + workspaceId + '/agents', {
        method: 'POST',
        body: JSON.stringify({ name: $('agent-name').value, role: $('agent-role').value, allowedDomains: domains }),
      });
      $('agent-name').value = '';
      $('agent-domains').value = '';
      showTokenBanner(res);
      await loadDashboard();
    });

    $('create-member-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await api('/api/v1/workspaces/' + workspaceId + '/members', {
        method: 'POST',
        body: JSON.stringify({ name: $('member-name').value, role: $('member-role').value }),
      });
      $('member-name').value = '';
      showTokenBanner(res);
      await loadDashboard();
    });

    $('pair-browser-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await api('/api/v1/workspaces/' + workspaceId + '/browsers/pairing', {
        method: 'POST',
        body: JSON.stringify({ name: $('browser-name').value }),
      });
      $('browser-name').value = '';
      showTokenBanner(res);
      await loadDashboard();
    });

    $('policy-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const dom = $('policy-domain').value.trim();
      const level = $('policy-level').value;
      await api('/api/v1/workspaces/' + workspaceId + '/policies', {
        method: 'PUT',
        body: JSON.stringify({ policies: { [dom]: { enabled: level !== 'blocked', level } } }),
      });
      $('policy-domain').value = '';
      await loadDashboard();
    });

    // Auto-login if opened from extension with #token=...
    const hashMatch = /token=([^&]+)/.exec(window.location.hash || '');
    if (hashMatch) {
      const tok = decodeURIComponent(hashMatch[1]);
      const ws = parseWsFromToken(tok);
      if (ws) {
        sessionToken = tok;
        workspaceId = ws;
        history.replaceState(null, '', '/console');
        loadDashboard().catch(() => {});
      }
    }
  </script>
</body>
</html>`;
}
