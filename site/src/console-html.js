import { UI_SHELL_CSS } from './ui-shell/tokens-css.js';
import { svgIcon } from './ui-shell/icons.js';

export function renderConsoleHtml(baseUrl) {
  return `<!doctype html>
<html lang="en" data-skin="x" data-theme="dark" data-hand="right">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Bridge Dashboard — AgentMine Browser Bridge</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
  <style>
${UI_SHELL_CSS}
    * { box-sizing:border-box; }
    body { margin:0; font-family:var(--font-sans); background:var(--bg); color:var(--text); min-height:100vh; -webkit-font-smoothing:antialiased; }
    a { color:var(--accent); text-decoration:none; }
    code, pre { font-family:var(--font-mono); }
    .ic { display:inline-block; vertical-align:-0.18em; flex-shrink:0; }
    .top { border-bottom:1px solid var(--border); background:var(--chrome-bg); backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); padding:0 16px; height:52px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:nowrap; }
    .top-left, .top-right { display:flex; align-items:center; gap:8px; min-width:0; }
    .top-left { flex:1; }
    .back-link { display:inline-flex; align-items:center; gap:6px; color:var(--muted); font-size:13px; font-weight:600; padding:6px 4px; border-radius:8px; flex-shrink:0; }
    .back-link:hover { color:var(--text); }
    .brand-title { margin:0; font-size:15px; font-weight:700; letter-spacing:-0.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .icon-trigger { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; padding:0; border-radius:var(--radius-btn); background:transparent; border:1px solid var(--border); color:var(--text); flex-shrink:0; }
    .icon-trigger:hover { background:var(--hover); }
    .ui-popover { position:fixed; top:54px; right:12px; z-index:70; width:286px; max-width:calc(100vw - 24px); background:var(--surface); border:1px solid var(--border); border-radius:var(--radius-card); padding:12px; box-shadow:0 14px 36px rgba(0,0,0,0.34); display:flex; flex-direction:column; gap:12px; }
    .pop-sec { display:flex; flex-direction:column; gap:6px; }
    .pop-label { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:var(--muted); display:flex; align-items:center; justify-content:space-between; }
    .seg-row { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
    .skin-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; }
    .seg-btn { display:inline-flex; align-items:center; justify-content:center; gap:5px; padding:7px 8px; font-size:12px; font-weight:600; border-radius:var(--radius-btn); background:var(--surface-2); border:1px solid var(--border); color:var(--muted); }
    .seg-btn.active { background:var(--accent-soft); border-color:var(--accent); color:var(--accent); }
    .pop-divider { height:1px; background:var(--border); margin:2px 0; }
    .pop-actions { display:flex; gap:6px; flex-wrap:wrap; }
    .pop-actions button { flex:1; }
    .wrap { max-width:1080px; margin:0 auto; padding:16px 16px 64px; display:flex; flex-direction:column; gap:14px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:var(--radius-card); padding:16px; overflow-x:auto; box-shadow:var(--shadow-card); }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
    .access-form-grid { display:grid; grid-template-columns:minmax(150px,1.2fr) minmax(160px,1fr) minmax(160px,1.2fr) auto; gap:8px; margin-bottom:8px; align-items:center; }
    .inline-form-grid { display:grid; grid-template-columns:1fr auto; gap:8px; margin-bottom:8px; align-items:center; }
    .policy-form-grid { display:grid; grid-template-columns:1fr auto auto; gap:8px; margin-bottom:8px; align-items:center; }
    h1 { margin:0; font-size:16px; }
    h2 { margin:0 0 10px; font-size:14.5px; font-weight:700; color:var(--text); display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; letter-spacing:-0.01em; }
    .h2-title { display:inline-flex; align-items:center; gap:7px; }
    .h2-title .ic { color:var(--muted); }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .actions { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; align-items:center; }
    input, select { background:var(--surface-2); color:var(--text); border:1px solid var(--border); border-radius:var(--radius-input); padding:8px 10px; font-size:13px; min-width:0; width:100%; }
    input:focus, select:focus { outline:none; border-color:var(--accent); }
    input:disabled, select:disabled { opacity:0.5; cursor:not-allowed; }
    select.inline-sel { padding:5px 8px; font-size:12px; border-radius:8px; width:auto; }
    button { cursor:pointer; border-radius:var(--radius-btn); padding:8px 14px; font-weight:600; font-size:13px; border:1px solid var(--border); background:var(--surface-2); color:var(--text); transition:opacity 0.15s, border-color 0.15s, background 0.15s; white-space:nowrap; display:inline-flex; align-items:center; justify-content:center; gap:6px; }
    button:hover:not(:disabled) { background:var(--hover); border-color:var(--muted); }
    button:disabled { opacity:0.46; cursor:not-allowed; }
    button.primary { background:var(--accent); color:var(--accent-text); border-color:transparent; }
    button.primary:hover:not(:disabled) { opacity:0.9; background:var(--accent); border-color:transparent; }
    button.danger { background:var(--danger-bg); border-color:var(--danger); color:var(--danger); }
    button.ok-btn { background:var(--ok-bg); border-color:var(--ok); color:var(--ok); }
    button.warn-btn { background:var(--warn-bg); border-color:var(--warn); color:var(--warn); }
    button.sm { padding:5px 10px; font-size:12px; }
    .badge { display:inline-flex; align-items:center; padding:2px 8px; border-radius:var(--radius-pill); font-size:11px; font-weight:600; background:var(--surface-2); color:var(--muted); border:1px solid transparent; }
    .badge.ok { background:var(--ok-bg); color:var(--ok); }
    .badge.warn { background:var(--warn-bg); color:var(--warn); }
    .badge.err { background:var(--danger-bg); color:var(--danger); }
    .badge.info { background:var(--accent-soft); color:var(--accent); }
    table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:8px; }
    th, td { text-align:left; padding:9px 6px; border-bottom:1px solid var(--border); vertical-align:middle; }
    th { color:var(--muted); font-size:11px; font-weight:600; text-transform:uppercase; letter-spacing:0.03em; }
    pre { background:var(--surface-2); border:1px solid var(--border); border-radius:10px; padding:12px; font-size:12px; overflow-x:auto; margin:8px 0 0; }
    .muted { color:var(--muted); font-size:12.5px; margin:0; }
    .small { font-size:11.5px; }
    .hidden { display:none !important; }
    .status-banner { position:sticky; top:56px; z-index:25; border-radius:var(--radius-card); padding:10px 14px; font-size:13px; display:flex; align-items:center; justify-content:space-between; gap:10px; box-shadow:0 8px 24px rgba(0,0,0,0.22); }
    .status-banner.err { background:var(--surface); border:1px solid var(--danger); color:var(--danger); }
    .status-banner.ok { background:var(--surface); border:1px solid var(--ok); color:var(--ok); }
    .status-banner.warn { background:var(--surface); border:1px solid var(--warn); color:var(--warn); }
    .role-banner { background:var(--warn-bg); border:1px solid var(--warn); border-radius:var(--radius-card); padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .role-banner strong { color:var(--warn); }
    .role-banner p { margin:4px 0 0; font-size:12.5px; color:var(--text); line-height:1.45; }
    .lock-note { font-size:12px; color:var(--warn); background:var(--warn-bg); border:1px solid var(--warn); border-radius:10px; padding:7px 10px; margin-bottom:8px; }
    .form-msg { font-size:12px; margin:4px 0 8px; min-height:0; }
    .form-msg.err { color:var(--danger); }
    .form-msg.ok { color:var(--ok); }
    .token-box { background:var(--surface-2); border:1px solid var(--ok); border-radius:10px; padding:10px 12px; margin-top:8px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
    .token-val { font-family:var(--font-mono); font-size:12px; color:var(--ok); word-break:break-all; flex:1; }
    .edit-row td { background:var(--surface-2); padding:12px; border-bottom:1px solid var(--accent); }
    .edit-panel { display:flex; flex-direction:column; gap:10px; }
    .edit-fields-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; }
    .caps-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(165px,1fr)); gap:6px; margin-top:6px; }
    .cap-chk { display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--text); background:var(--surface); border:1px solid var(--border); border-radius:8px; padding:5px 8px; cursor:pointer; }
    .cap-chk input { margin:0; padding:0; width:auto; }
    .table-wrap { overflow-x:auto; }
    .dg-bar { display:flex; align-items:center; gap:6px; flex-wrap:nowrap; margin:6px 0; }
    .dg-search { flex:1; min-width:120px; padding:7px 10px; font-size:12.5px; }
    .dg-drawer { background:var(--surface-2); border:1px solid var(--border); border-radius:var(--radius-input); padding:10px; margin:6px 0 8px; display:flex; flex-direction:column; gap:8px; }
    .dg-drawer-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:8px; }
    .dg-field { display:flex; flex-direction:column; gap:3px; font-size:11px; color:var(--muted); }
    .dg-field input, .dg-field select { padding:6px 8px; font-size:12px; background:var(--surface); }
    .dg-pills { display:flex; flex-wrap:wrap; gap:5px; margin:4px 0 6px; }
    .dg-pill { padding:4px 10px; font-size:11.5px; border-radius:var(--radius-pill); background:var(--surface-2); color:var(--muted); border:1px solid var(--border); }
    .dg-pill.active { background:var(--accent-soft); border-color:var(--accent); color:var(--accent); }
    .dg-bulk { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; padding:6px 10px; border-radius:var(--radius-input); background:var(--surface-2); border:1px solid var(--border); margin:6px 0; font-size:12px; }
    .dg-bulk.active { background:var(--accent-soft); border-color:var(--accent); }
    .dg-chk { width:16px !important; height:16px; margin:0; accent-color:var(--accent); cursor:pointer; flex-shrink:0; }
    .dg-chips { display:flex; flex-wrap:wrap; gap:5px; margin:4px 0 6px; }
    .dg-chip { padding:3px 9px; font-size:11px; border-radius:var(--radius-pill); background:var(--accent-soft); border:1px solid var(--accent); color:var(--accent); }
    .dg-confirm-btn { background:var(--danger) !important; border-color:var(--danger) !important; color:#ffffff !important; }
    .dg-group-row td { background:var(--accent-soft); color:var(--accent); font-weight:700; font-size:11.5px; padding:6px 8px; }
    .dg-pager { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid var(--border); font-size:11.5px; color:var(--muted); }
    .dg-pager-nav { display:inline-flex; align-items:center; gap:5px; flex-wrap:wrap; }
    .dg-pager input[type="number"] { width:50px; padding:4px 6px; font-size:11.5px; text-align:center; }
    .dg-pager select { width:auto; padding:4px 6px; font-size:11.5px; }
    th.sortable { cursor:pointer; user-select:none; }
    th.sortable:hover { color:var(--accent); }
    .ws-switcher { width:auto; max-width:210px; padding:5px 9px; font-size:12.5px; font-weight:600; border-radius:var(--radius-btn); background:var(--surface-2); }
    .mobile-nav { display:none; }
    .cell-name { font-weight:600; font-size:13.5px; color:var(--text); display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
    .cell-sub { font-size:11.5px; color:var(--muted); word-break:break-all; }
    @media (max-width:960px) {
      .grid-2 { grid-template-columns:1fr; }
      .access-form-grid { grid-template-columns:1fr 1fr; }
    }
    @media (max-width:780px) {
      .top { height:46px; padding:0 10px; }
      .back-text { display:none; }
      .desktop-only { display:none !important; }
      .ws-summary-card { display:none !important; }
      body.has-session .brand-title { display:none; }
      .ws-switcher { max-width:calc(100vw - 148px); font-size:13px; padding:5px 6px; border-color:transparent; background:transparent; }
      .ui-popover { top:50px; }
      .wrap { padding:10px 10px 84px; gap:10px; }
      .card { padding:12px; }
      .mobile-nav { display:grid; grid-template-columns:repeat(4,1fr); gap:2px; position:fixed; bottom:0; left:0; right:0; z-index:40; padding:6px 8px calc(6px + env(safe-area-inset-bottom, 0px)); background:var(--chrome-bg); backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px); border-top:1px solid var(--border); }
      .mobile-nav button { padding:6px 4px; font-size:11px; font-weight:600; border-radius:10px; background:transparent; border:none; color:var(--muted); display:flex; flex-direction:column; align-items:center; gap:3px; }
      .mobile-nav button.active { background:var(--accent-soft); color:var(--accent); }
      body.mobile-tabbed .console-section { display:none; }
      body.mobile-tabbed .console-section.mobile-active { display:block; }
      body.mobile-tabbed .console-grid-2 { display:block; }
    }
    @media (max-width:640px) {
      .card { overflow-x:visible; }
      .access-form-grid, .inline-form-grid, .policy-form-grid { grid-template-columns:1fr; }
      table.mobile-cards thead { display:none; }
      table.mobile-cards, table.mobile-cards tbody { display:block; width:100%; }
      table.mobile-cards tr { display:flex; flex-direction:column; gap:6px; padding:12px; margin-bottom:8px; border:1px solid var(--border); border-radius:var(--radius-card); background:var(--surface-2); position:relative; }
      table.mobile-cards tr.dg-group-row { padding:6px 10px; background:var(--accent-soft); }
      table.mobile-cards tr.edit-row { background:var(--surface); border-color:var(--accent); }
      table.mobile-cards td { display:flex; align-items:center; justify-content:space-between; gap:8px; border:none; padding:1px 0; width:100%; }
      table.mobile-cards td[data-label]::before { content:attr(data-label); font-size:11px; color:var(--muted); font-weight:600; flex-shrink:0; }
      table.mobile-cards td.td-chk-empty { display:none; }
      table.mobile-cards td.td-chk { justify-content:flex-end; position:absolute; top:12px; right:12px; width:auto; padding:0; }
      :root[data-hand="left"] table.mobile-cards td.td-chk { right:auto; left:12px; }
      table.mobile-cards td.td-chk::before { display:none; }
      table.mobile-cards td.td-primary { flex-direction:column; align-items:flex-start; gap:2px; padding-right:26px; }
      :root[data-hand="left"] table.mobile-cards td.td-primary { padding-right:0; padding-left:26px; }
      table.mobile-cards td.td-primary::before { display:none; }
      table.mobile-cards td.td-full { display:block; padding-top:4px; }
      table.mobile-cards td.td-full::before { display:none; }
      table.mobile-cards .actions { width:100%; }
    }
  </style>
</head>
<body>
  <header class="top ui-top-bar" id="top-bar">
    <div class="top-left">
      <a href="/" class="back-link" aria-label="Back to bridge.agentmine.org">${svgIcon('arrowLeft', 18, 'ic')}<span class="back-text">bridge.agentmine.org</span></a>
      <h1 class="brand-title">Bridge Dashboard</h1>
      <select id="ws-switcher" class="ws-switcher hidden" aria-label="Switch workspace"></select>
    </div>
    <div class="top-right">
      <button type="button" id="copy-mcp-url-btn" class="sm ok-btn desktop-only" title="Copy remote MCP endpoint URL">${svgIcon('copy', 14, 'ic')} MCP URL</button>
      <button type="button" id="logout-btn" class="danger sm desktop-only hidden">${svgIcon('logOut', 14, 'ic')} Sign Out</button>
      <button type="button" id="top-refresh-btn" class="icon-trigger hidden" aria-label="Refresh workspace" title="Refresh workspace">${svgIcon('refresh', 16, 'ic')}</button>
      <button type="button" id="ui-menu-btn" class="icon-trigger" aria-expanded="false" aria-controls="ui-menu-popover" aria-label="Workspace and appearance menu" title="Workspace Info, Theme, Skin & Hand Mode">${svgIcon('sliders', 17, 'ic')}</button>
    </div>
  </header>

  <div id="ui-menu-popover" class="ui-popover hidden" role="dialog" aria-label="Workspace and appearance controls">
    <div id="pop-ws-info" class="pop-sec hidden">
      <div class="pop-label"><span>Workspace</span><span id="pop-ws-role" class="badge info"></span></div>
      <div id="pop-ws-name" style="font-weight:700;font-size:13.5px;word-break:break-word;"></div>
      <div id="pop-ws-meta" class="muted small"></div>
      <form id="pop-ws-rename-form" class="row hidden" style="margin-top:4px;flex-wrap:nowrap;">
        <input id="pop-ws-rename-input" placeholder="Rename workspace" style="padding:5px 8px;font-size:12px;" />
        <button type="submit" id="pop-ws-rename-save" class="primary sm">Save</button>
      </form>
      <div class="pop-actions" style="margin-top:2px;">
        <button type="button" id="pop-ws-rename-btn" class="sm hidden">${svgIcon('edit', 13, 'ic')} Rename</button>
        <button type="button" id="pop-copy-mcp-btn" class="sm ok-btn">${svgIcon('copy', 13, 'ic')} MCP URL</button>
        <button type="button" id="pop-logout-btn" class="sm danger hidden">${svgIcon('logOut', 13, 'ic')} Sign Out</button>
      </div>
      <div class="pop-divider"></div>
    </div>
    <div class="pop-sec">
      <div class="pop-label"><span>Theme</span></div>
      <div class="seg-row">
        <button type="button" class="seg-btn" data-set-theme="dark">${svgIcon('moon', 14, 'ic')} Dark</button>
        <button type="button" class="seg-btn" data-set-theme="light">${svgIcon('sun', 14, 'ic')} Light</button>
      </div>
    </div>
    <div class="pop-sec">
      <div class="pop-label"><span>Skin</span></div>
      <div class="skin-grid">
        <button type="button" class="seg-btn" data-set-skin="x">X</button>
        <button type="button" class="seg-btn" data-set-skin="tiktok">TikTok</button>
        <button type="button" class="seg-btn" data-set-skin="google">Google</button>
        <button type="button" class="seg-btn" data-set-skin="reddit">Reddit</button>
        <button type="button" class="seg-btn" data-set-skin="facebook">Facebook</button>
        <button type="button" class="seg-btn" data-set-skin="microsoft">Microsoft</button>
      </div>
    </div>
    <div class="pop-sec">
      <div class="pop-label"><span>One-Handed Arc</span><span class="small" style="font-weight:400;text-transform:none;">or swipe bottom bar</span></div>
      <div class="seg-row">
        <button type="button" class="seg-btn" data-set-hand="left">${svgIcon('handLeft', 14, 'ic')} Left</button>
        <button type="button" class="seg-btn" data-set-hand="right">${svgIcon('handRight', 14, 'ic')} Right</button>
      </div>
    </div>
  </div>
  <div id="ui-hand-toast" class="ui-hand-toast" role="status" aria-live="polite"></div>

  <main class="wrap">
    <div id="status-banner" class="status-banner hidden" role="alert" aria-live="polite">
      <span id="status-banner-text"></span>
      <button type="button" id="status-banner-close" class="sm">✕</button>
    </div>

    <section id="auth-card" class="card">
      <h2>Connect to a Workspace</h2>
      <p class="muted" style="margin-bottom:12px;">
        Each workspace runs isolated in its own Cloudflare Durable Object SQLite instance with role-based access keys, synced site rules, and WebSocket-connected browsers.
      </p>
      <div class="grid-2">
        <form id="create-ws-form" class="card" style="background:var(--surface-2);">
          <h2><span class="h2-title">${svgIcon('plus', 16, 'ic')} Create New Workspace</span></h2>
          <div class="edit-fields-grid" style="margin-bottom:10px;">
            <input id="new-ws-name" placeholder="Workspace name" value="My Browser Workspace" required />
            <input id="new-owner-name" placeholder="Your name (Owner)" value="Owner" required />
          </div>
          <button type="submit" id="create-ws-btn" class="primary">Create Workspace</button>
        </form>
        <form id="login-form" class="card" style="background:var(--surface-2);">
          <h2><span class="h2-title">${svgIcon('key', 16, 'ic')} Sign In with an Access Key</span></h2>
          <div style="margin-bottom:8px;">
            <input id="login-token" type="password" placeholder="Paste your workspace Owner or Admin key" required autocomplete="off" />
          </div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:10px;cursor:pointer;">
            <input type="checkbox" id="remember-session-chk" checked style="width:auto;" />
            Stay signed in on this browser (enables 1-tap workspace switching)
          </label>
          <p class="muted" style="margin-bottom:10px;font-size:11.5px;">
            Use an <strong>Owner</strong> or <strong>Admin</strong> key to manage access, browsers, and site rules — or open this page directly from the Browser Bridge extension.
          </p>
          <button type="submit" id="login-btn" class="primary">Sign In</button>
        </form>
      </div>
      <p id="auth-error" class="muted" style="color:var(--danger);margin-top:10px;"></p>
    </section>

    <section id="new-token-banner" class="card hidden" style="border-color:var(--ok);">
      <h2>
        <span class="h2-title">${svgIcon('key', 16, 'ic')}<span id="new-token-title">Access Key Generated (save it now — shown only once)</span></span>
        <button type="button" id="close-token-banner-btn" class="sm">${svgIcon('x', 14, 'ic')} Hide</button>
      </h2>
      <div id="new-token-quick"></div>
      <details style="margin-top:10px;">
        <summary class="muted" style="cursor:pointer;">View full JSON</summary>
        <pre id="new-token-pre"></pre>
      </details>
    </section>

    <div id="dash" class="hidden" style="display:flex;flex-direction:column;gap:14px;">
      <section id="role-warning-banner" class="role-banner hidden">
        <div style="flex:1;min-width:220px;">
          <strong style="font-size:14px;" id="role-warning-title">Read-Only Session</strong>
          <p id="role-warning-desc"></p>
        </div>
        <button type="button" id="switch-admin-btn" class="warn-btn">${svgIcon('key', 14, 'ic')} Switch to Admin Key</button>
      </section>

      <section class="card ws-summary-card">
        <div class="row" style="justify-content:space-between;">
          <div style="min-width:0;">
            <h2 id="ws-title" style="margin-bottom:3px;">Workspace</h2>
            <p class="muted" id="ws-meta"></p>
          </div>
          <div class="row">
            <button type="button" id="ws-rename-toggle-btn" class="sm hidden">${svgIcon('edit', 13, 'ic')} Rename</button>
            <button type="button" id="refresh-btn" class="sm">${svgIcon('refresh', 13, 'ic')} Refresh</button>
          </div>
        </div>
        <form id="ws-rename-form" class="row hidden" style="margin-top:10px;">
          <input id="ws-rename-input" placeholder="New workspace name" required style="flex:1;max-width:360px;" />
          <button type="submit" id="ws-rename-save-btn" class="primary sm">Save</button>
          <button type="button" id="ws-rename-cancel-btn" class="sm">Cancel</button>
        </form>
      </section>

      <section class="card console-section mobile-active" data-mobile-section="access">
        <h2>
          <span class="h2-title">${svgIcon('key', 16, 'ic')} Access &amp; Keys</span>
          <span id="access-lock-badge" class="badge warn hidden">Admin only</span>
        </h2>
        <p class="muted small" style="margin-bottom:10px;">
          One unified list for teammates, AI apps, and MCP clients. Choose a role and optionally restrict access to specific sites.
        </p>
        <div id="access-lock-note" class="lock-note hidden"></div>
        <form id="create-access-form" class="access-form-grid">
          <input id="access-name" placeholder="Name (e.g. Teammate, Cursor, Flow Studio)" required />
          <select id="access-role" aria-label="Access role">
            <option value="viewer">Viewer (read-only)</option>
            <option value="operator" selected>Operator (click &amp; automate)</option>
            <option value="admin">Admin (full control)</option>
            <option value="owner">Owner (root control)</option>
          </select>
          <input id="access-domains" placeholder="Allowed sites (blank = all allowed)" />
          <button type="submit" id="create-access-btn" class="primary">${svgIcon('plus', 14, 'ic')} Add Access Key</button>
        </form>
        <p id="access-form-msg" class="form-msg hidden"></p>
        <div id="access-dg-controls"></div>
        <div id="access-dg-bulk"></div>
        <div class="table-wrap">
          <table class="mobile-cards">
            <thead>
              <tr>
                <th style="width:28px;"><input type="checkbox" id="access-sel-all" class="dg-chk" aria-label="Select all matching access keys" /></th>
                <th class="sortable" data-sort-table="access" data-sort-key="name">Name &amp; Key</th>
                <th class="sortable" data-sort-table="access" data-sort-key="role">Role</th>
                <th>Allowed Sites</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody id="access-tbody"></tbody>
          </table>
        </div>
        <div id="access-dg-pager"></div>
      </section>

      <div class="grid-2 console-grid-2">
        <section class="card console-section" data-mobile-section="browsers">
          <h2>
            <span class="h2-title">${svgIcon('globe', 16, 'ic')} Connected Browsers</span>
            <span id="browsers-lock-badge" class="badge warn hidden">Operator+ only</span>
          </h2>
          <div id="browsers-lock-note" class="lock-note hidden"></div>
          <form id="pair-browser-form" class="inline-form-grid">
            <input id="browser-name" placeholder="Browser name (e.g. Office Chrome)" required />
            <button type="submit" id="pair-browser-btn" class="primary">${svgIcon('plus', 14, 'ic')} Pair Browser</button>
          </form>
          <p id="browser-form-msg" class="form-msg hidden"></p>
          <div id="browsers-dg-controls"></div>
          <div id="browsers-dg-bulk"></div>
          <div class="table-wrap">
            <table class="mobile-cards">
              <thead>
                <tr>
                  <th style="width:28px;"><input type="checkbox" id="browsers-sel-all" class="dg-chk" aria-label="Select all matching browsers" /></th>
                  <th class="sortable" data-sort-table="browsers" data-sort-key="name">Browser</th>
                  <th class="sortable" data-sort-table="browsers" data-sort-key="status">Status</th>
                  <th class="sortable" data-sort-table="browsers" data-sort-key="last_seen_at">Last Seen</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody id="browsers-tbody"></tbody>
            </table>
          </div>
          <div id="browsers-dg-pager"></div>
        </section>

        <section class="card console-section" data-mobile-section="sites">
          <h2>
            <span class="h2-title">${svgIcon('shield', 16, 'ic')} Synced Site Rules</span>
            <span id="policies-lock-badge" class="badge warn hidden">Admin only</span>
          </h2>
          <div id="policies-lock-note" class="lock-note hidden"></div>
          <form id="policy-form" class="policy-form-grid">
            <input id="policy-domain" placeholder="e.g. flow.google.com" required />
            <select id="policy-level" aria-label="Site mode">
              <option value="confirm">Ask First</option>
              <option value="autonomous">Auto</option>
              <option value="blocked">Blocked</option>
            </select>
            <button type="submit" id="policy-submit-btn" class="primary">Save</button>
          </form>
          <p id="policy-form-msg" class="form-msg hidden"></p>
          <div id="policies-dg-controls"></div>
          <div id="policies-dg-bulk"></div>
          <div class="table-wrap">
            <table class="mobile-cards">
              <thead>
                <tr>
                  <th style="width:28px;"><input type="checkbox" id="policies-sel-all" class="dg-chk" aria-label="Select all matching site rules" /></th>
                  <th class="sortable" data-sort-table="policies" data-sort-key="domain">Site</th>
                  <th class="sortable" data-sort-table="policies" data-sort-key="level">Mode</th>
                  <th class="sortable" data-sort-table="policies" data-sort-key="updatedAt">Updated</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody id="policies-tbody"></tbody>
            </table>
          </div>
          <div id="policies-dg-pager"></div>
        </section>
      </div>

      <section class="card console-section" data-mobile-section="access">
        <details>
          <summary style="cursor:pointer;font-size:13.5px;font-weight:700;color:var(--text);">Role Permissions Reference (4 Unified Roles)</summary>
          <p class="muted" style="margin:8px 0;">
            Every action is enforced automatically by role (or optional custom permissions) plus your browser's site allowlist. Changes apply immediately without rotating keys.
          </p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Capability</th><th>Viewer</th><th>Operator</th><th>Admin</th><th>Owner</th></tr>
              </thead>
              <tbody>
                <tr><td>Read tabs, ARIA snapshots, scroll &amp; wait</td><td>Yes</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
                <tr><td>Fill forms, click safe controls, download media, pair browsers</td><td>—</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
                <tr><td>Manage workspace, access keys, site rules &amp; 1-click Secret Vault</td><td>—</td><td>—</td><td>Yes</td><td>Yes</td></tr>
                <tr><td>Root workspace ownership (protected from last-owner removal)</td><td>—</td><td>—</td><td>—</td><td>Yes</td></tr>
                <tr><td>Payments, banking &amp; account deletion</td><td>Blocked</td><td>Blocked</td><td>Blocked</td><td>Blocked</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section class="card console-section" data-mobile-section="activity">
        <h2><span class="h2-title">${svgIcon('activity', 16, 'ic')} Activity Log</span></h2>
        <div id="audit-dg-controls"></div>
        <div class="table-wrap">
          <table class="mobile-cards">
            <thead>
              <tr>
                <th class="sortable" data-sort-table="audit" data-sort-key="ts">Time</th>
                <th class="sortable" data-sort-table="audit" data-sort-key="actor_name">Actor</th>
                <th class="sortable" data-sort-table="audit" data-sort-key="actor_role">Role</th>
                <th class="sortable" data-sort-table="audit" data-sort-key="method">Action</th>
                <th class="sortable" data-sort-table="audit" data-sort-key="domain">Site</th>
                <th class="sortable" data-sort-table="audit" data-sort-key="status">Status</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody id="audit-tbody"></tbody>
          </table>
        </div>
        <div id="audit-dg-pager"></div>
      </section>
    </div>
  </main>

  <nav id="mobile-bottom-nav" class="mobile-nav ui-bottom-nav hidden" aria-label="Workspace sections">
    <button type="button" data-mobile-tab="access" class="active">${svgIcon('key', 18, 'ic')}<span>Access</span></button>
    <button type="button" data-mobile-tab="browsers">${svgIcon('globe', 18, 'ic')}<span>Browsers</span></button>
    <button type="button" data-mobile-tab="sites">${svgIcon('shield', 18, 'ic')}<span>Sites</span></button>
    <button type="button" data-mobile-tab="activity">${svgIcon('activity', 18, 'ic')}<span>Activity</span></button>
  </nav>

  <script>
    const $ = (id) => document.getElementById(id);
    const STORAGE_KEY = 'abb_console_token_v1';
    const ALL_CAPS = [
      { id: 'list_tabs', label: 'List tabs' },
      { id: 'read_snapshot', label: 'Read ARIA / DOM' },
      { id: 'analyze_nuance', label: 'Read-only analysis' },
      { id: 'scroll_nav', label: 'Scroll / Wait' },
      { id: 'fill_draft', label: 'Fill forms & drafts' },
      { id: 'act_click', label: 'Safe clicks' },
      { id: 'publish', label: 'Publish (1-click)' },
      { id: 'download', label: 'Downloads' },
      { id: 'request_human_step', label: 'Human step (2FA)' },
      { id: 'capture_secret', label: 'Capture secret to Vault' },
    ];
    const UNIFIED_ROLE_OPTIONS = [
      { value: 'viewer', label: 'Viewer (read-only)' },
      { value: 'operator', label: 'Operator (click & automate)' },
      { value: 'admin', label: 'Admin (full control)' },
      { value: 'owner', label: 'Owner (root control)' },
    ];

    let sessionToken = '';
    let workspaceId = '';
    let latestData = null;
    let currentPerms = { isAdmin: false, canPairBrowser: false };
    let editingState = { accessKey: null, browserId: null };
    let bannerTimer = null;

    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function displayRole(role) {
      const r = String(role || 'viewer').toLowerCase();
      if (r === 'analyst') return 'viewer';
      return r;
    }

    function roleRank(role) {
      const r = displayRole(role);
      if (r === 'owner') return 0;
      if (r === 'admin') return 1;
      if (r === 'operator' || r === 'publisher' || r === 'drafter') return 2;
      return 3;
    }

    function roleBadgeClass(role) {
      const r = displayRole(role);
      if (r === 'owner' || r === 'admin') return 'warn';
      if (r === 'operator' || r === 'publisher') return 'ok';
      return 'info';
    }

    function parseTokenInfo(tok) {
      const clean = String(tok || '').trim();
      const m = /^abb_(usr|agt|ext)_(ws_[a-f0-9]+)_/i.exec(clean);
      if (!m) return null;
      return { raw: clean, kind: m[1].toLowerCase(), workspaceId: m[2].toLowerCase() };
    }

    const PERSIST_KEY = 'abb_console_workspaces_v1';

    function fmtLocalTime(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(11, 19);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function fmtLocalDateTime(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).replace('T', ' ').slice(0, 19);
      return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    function readSavedWorkspaces() {
      try {
        const raw = localStorage.getItem(PERSIST_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
      } catch { return []; }
    }

    function writeSavedWorkspaces(list) {
      try { localStorage.setItem(PERSIST_KEY, JSON.stringify(list.slice(0, 15))); } catch {}
    }

    function rememberWorkspace(wsId, wsName, tok) {
      const stay = $('remember-session-chk') ? $('remember-session-chk').checked : true;
      if (!stay || !wsId || !tok) return;
      const list = readSavedWorkspaces().filter((w) => w.workspaceId !== wsId);
      list.unshift({ workspaceId: wsId, workspaceName: wsName || wsId, token: tok, updatedAt: new Date().toISOString() });
      writeSavedWorkspaces(list);
      renderWorkspaceSwitcher();
    }

    function renderWorkspaceSwitcher() {
      const sel = $('ws-switcher');
      if (!sel) return;
      const saved = readSavedWorkspaces();
      if (!sessionToken || saved.length === 0) {
        sel.classList.add('hidden');
        return;
      }
      sel.textContent = '';
      for (const w of saved) {
        const o = document.createElement('option');
        o.value = w.workspaceId;
        o.textContent = w.workspaceName + ' (' + w.workspaceId.slice(0, 9) + '…)';
        if (w.workspaceId === workspaceId) o.selected = true;
        sel.appendChild(o);
      }
      const addOpt = document.createElement('option');
      addOpt.value = '__add__';
      addOpt.textContent = '+ Add / Switch Workspace…';
      sel.appendChild(addOpt);
      sel.classList.remove('hidden');
    }

    function saveSession(tok) {
      try {
        if (tok) {
          sessionStorage.setItem(STORAGE_KEY, tok);
          if ($('remember-session-chk')?.checked) localStorage.setItem(STORAGE_KEY, tok);
        } else {
          sessionStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(STORAGE_KEY);
        }
      } catch {}
    }

    function readSavedSession() {
      try { return sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
    }

    function setMobileSection(sec) {
      document.body.classList.add('mobile-tabbed');
      document.querySelectorAll('.console-section').forEach((el) => {
        el.classList.toggle('mobile-active', el.dataset.mobileSection === sec);
      });
      document.querySelectorAll('#mobile-bottom-nav button').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mobileTab === sec);
      });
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
      let ok = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {}
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          ta.remove();
        } catch {}
      }
      if (ok) {
        btn.textContent = '✓ Copied';
        setTimeout(() => { btn.textContent = defaultLabel; }, 1600);
      } else {
        showBanner('warn', 'Could not copy automatically; select and copy the value manually from the box.', 5000);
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
      $('new-token-title').textContent = title || 'Access Key Generated (save it now — shown only once)';
      $('new-token-pre').textContent = JSON.stringify(obj, null, 2);

      const quick = $('new-token-quick');
      quick.textContent = '';
      const entries = [];
      if (obj.owner && obj.owner.token) {
        entries.push({ label: 'Owner Key (full workspace control)', value: obj.owner.token });
      }
      if (obj.member && obj.member.token) {
        entries.push({ label: 'Access Key (' + displayRole(obj.member.role) + ')', value: obj.member.token });
      }
      if (obj.agent && obj.agent.token) {
        entries.push({ label: 'Access Key (' + displayRole(obj.agent.role) + ')', value: obj.agent.token });
      }
      if (obj.defaultAgent && obj.defaultAgent.token) {
        entries.push({ label: 'Default Viewer Key (' + displayRole(obj.defaultAgent.role) + ')', value: obj.defaultAgent.token });
      }
      if (obj.browser && obj.browser.token) {
        entries.push({ label: 'Browser Pairing Key (paste in extension)', value: obj.browser.token });
      }
      if (obj.mcpConfig) {
        const mcpSnippet = JSON.stringify({ mcpServers: { 'browser-bridge-cloud': obj.mcpConfig } }, null, 2);
        entries.push({ label: 'Ready-to-paste MCP JSON config', value: mcpSnippet, isBlock: true });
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
        const btnLabel = item.isBlock ? 'Copy MCP JSON' : 'Copy Key';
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
      const role = displayRole(data.viewer?.role || 'viewer');
      const isAdmin = Boolean(data.permissions ? data.permissions.isAdmin : (role === 'owner' || role === 'admin'));
      const canPairBrowser = Boolean(data.permissions ? data.permissions.canPairBrowser : (isAdmin || role === 'operator'));
      currentPerms = { isAdmin, canPairBrowser };

      $('ws-rename-toggle-btn').classList.toggle('hidden', !isAdmin);

      const adminNote = 'Your current role (' + role + ') cannot edit workspace settings. Sign in with an Owner or Admin key.';
      const browserNote = 'Your current role (' + role + ') cannot pair browsers (Owner, Admin, or Operator required).';

      if (!isAdmin) {
        $('role-warning-title').textContent = 'Read-Only Console Session (role: ' + role + ')';
        $('role-warning-desc').textContent = 'This key has role "' + role + '" and cannot add, edit, or revoke keys, browsers, or site rules. Switch to an Owner or Admin key to manage this workspace.';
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

      setSectionLock(!isAdmin, 'access-lock-badge', 'access-lock-note', adminNote, 'create-access-form');
      setSectionLock(!canPairBrowser, 'browsers-lock-badge', 'browsers-lock-note', browserNote, 'pair-browser-form');
      setSectionLock(!isAdmin, 'policies-lock-badge', 'policies-lock-note', adminNote, 'policy-form');
    }

    function doLogout(focusLogin = false) {
      sessionToken = '';
      workspaceId = '';
      latestData = null;
      editingState = { accessKey: null, browserId: null };
      currentPerms = { isAdmin: false, canPairBrowser: false };
      saveSession('');
      document.body.classList.remove('has-session');
      $('dash').classList.add('hidden');
      $('logout-btn').classList.add('hidden');
      $('top-refresh-btn')?.classList.add('hidden');
      $('pop-ws-info')?.classList.add('hidden');
      $('pop-logout-btn')?.classList.add('hidden');
      $('mobile-bottom-nav')?.classList.add('hidden');
      $('ws-switcher')?.classList.add('hidden');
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

    const tableStates = {
      access: { search: '', role: '', status: '', domain: '', sortBy: '', sortDir: 'asc', sortBy2: '', sortDir2: 'asc', groupBy: '', page: 1, pageSize: 10, drawer: false, selected: new Set(), confirmAct: null },
      browsers: { search: '', status: '', sortBy: '', sortDir: 'desc', sortBy2: '', sortDir2: 'asc', groupBy: '', page: 1, pageSize: 10, drawer: false, selected: new Set(), confirmAct: null },
      policies: { search: '', level: '', sortBy: 'domain', sortDir: 'asc', sortBy2: '', sortDir2: 'asc', groupBy: '', page: 1, pageSize: 10, drawer: false, selected: new Set(), confirmAct: null },
      audit: { search: '', status: '', role: '', domain: '', lastMinutes: '', sortBy: 'ts', sortDir: 'desc', page: 1, pageSize: 15, total: 0, events: [], drawer: false },
    };

    function csvEscape(v) {
      const s = v == null ? '' : String(v);
      return /[",\\r\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function downloadExport(filename, text, mime) {
      try {
        const blob = new Blob([text], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {}
    }

    function paginateSlice(list, st) {
      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / st.pageSize));
      st.page = Math.min(totalPages, Math.max(1, st.page));
      const start = total === 0 ? 0 : (st.page - 1) * st.pageSize;
      const end = Math.min(total, start + st.pageSize);
      return { total, totalPages, start, end, pageRows: list.slice(start, end) };
    }

    function renderPager(elId, { page, totalPages, start, end, total, totalUnfiltered, pageSize, pageSizes = [10, 25, 50, 100], onPage, onPageSize }) {
      const host = $(elId);
      if (!host) return;
      host.textContent = '';
      if (totalUnfiltered === 0 && total === 0) return;

      const wrap = document.createElement('div');
      wrap.className = 'dg-pager';
      const info = document.createElement('span');
      info.textContent = total === 0
        ? '0 matching rows'
        : (start + 1) + '–' + end + ' of ' + total + (totalUnfiltered !== undefined && totalUnfiltered !== total ? ' (' + totalUnfiltered + ' total)' : '');
      wrap.appendChild(info);

      const nav = document.createElement('div');
      nav.className = 'dg-pager-nav';
      const mkBtn = (label, target, disabled, title) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sm';
        b.textContent = label;
        b.title = title;
        b.disabled = disabled;
        b.addEventListener('click', () => onPage(target));
        return b;
      };
      nav.append(mkBtn('«', 1, page <= 1, 'First page'), mkBtn('‹', page - 1, page <= 1, 'Previous page'));

      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '1';
      inp.max = String(totalPages);
      inp.value = String(page);
      inp.setAttribute('aria-label', 'Page number');
      inp.addEventListener('change', () => {
        const next = Math.min(totalPages, Math.max(1, Math.floor(Number(inp.value) || 1)));
        onPage(next);
      });
      const ofLbl = document.createElement('span');
      ofLbl.textContent = '/ ' + totalPages;
      nav.append(inp, ofLbl);

      nav.append(mkBtn('›', page + 1, page >= totalPages, 'Next page'), mkBtn('»', totalPages, page >= totalPages, 'Last page'));

      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Rows per page');
      for (const sz of pageSizes) {
        const o = document.createElement('option');
        o.value = String(sz);
        o.textContent = sz + '/pg';
        if (sz === pageSize) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => onPageSize(Number(sel.value) || pageSizes[0]));
      nav.appendChild(sel);

      wrap.appendChild(nav);
      host.appendChild(wrap);
    }

    function renderBulkBar(elId, { state, selectedCount, totalMatching, allSelected, onToggleAll, onRedraw, actions }) {
      const host = $(elId);
      if (!host) return;
      host.textContent = '';
      if (!currentPerms.isAdmin || totalMatching === 0) return;
      if (selectedCount === 0 && state) state.confirmAct = null;

      const bar = document.createElement('div');
      bar.className = 'dg-bulk' + (selectedCount > 0 ? ' active' : '');

      const left = document.createElement('div');
      left.className = 'row';
      const selBtn = document.createElement('button');
      selBtn.type = 'button';
      selBtn.className = 'sm';
      selBtn.textContent = allSelected ? 'Clear selection' : 'Select all ' + totalMatching + ' matching';
      selBtn.addEventListener('click', () => {
        if (state) state.confirmAct = null;
        onToggleAll(!allSelected);
      });
      const lbl = document.createElement('span');
      lbl.className = 'muted small';
      lbl.textContent = selectedCount > 0 ? (selectedCount + ' selected') : '';
      left.append(selBtn, lbl);
      bar.appendChild(left);

      if (selectedCount > 0) {
        const right = document.createElement('div');
        right.className = 'row';
        actions.forEach((act, idx) => {
          const isDestructive = Boolean(act.confirm || (act.cls && (act.cls.includes('danger') || act.cls.includes('warn-btn'))));
          const isConfirming = state && state.confirmAct === idx;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = (act.cls || 'sm') + ' sm' + (isConfirming ? ' dg-confirm-btn' : '');
          b.textContent = isConfirming ? ('Confirm ' + act.label + ' (' + selectedCount + ')?') : (act.label + ' (' + selectedCount + ')');
          b.addEventListener('click', async () => {
            if (isDestructive && !isConfirming && state) {
              state.confirmAct = idx;
              if (onRedraw) onRedraw();
              return;
            }
            b.disabled = true;
            try {
              await act.onClick();
              if (state) state.confirmAct = null;
            } finally { b.disabled = false; }
          });
          right.appendChild(b);
          if (isConfirming) {
            const cBtn = document.createElement('button');
            cBtn.type = 'button';
            cBtn.className = 'sm';
            cBtn.textContent = 'Cancel';
            cBtn.addEventListener('click', () => {
              state.confirmAct = null;
              if (onRedraw) onRedraw();
            });
            right.appendChild(cBtn);
          }
        });
        bar.appendChild(right);
      }
      host.appendChild(bar);
    }

    function renderTableToolbar(elId, { state, placeholder, pills = [], drawerFields = [], sortOptions = [], groupOptions = [], onUpdate, onExportCsv, onExportJson, onReset }) {
      const host = $(elId);
      if (!host) return;
      const hadFocus = document.activeElement && host.contains(document.activeElement) && document.activeElement.classList.contains('dg-search');
      const selStart = hadFocus ? document.activeElement.selectionStart : null;

      host.textContent = '';
      const bar = document.createElement('div');
      bar.className = 'dg-bar ui-thumb-row';

      const search = document.createElement('input');
      search.type = 'search';
      search.className = 'dg-search';
      search.placeholder = placeholder;
      search.value = state.search || '';
      search.setAttribute('aria-label', placeholder);
      search.addEventListener('input', () => {
        state.search = search.value;
        state.page = 1;
        onUpdate('search');
      });

      const activeFilters = drawerFields.filter((f) => Boolean(state[f.key])).length + (state.groupBy ? 1 : 0);
      const gear = document.createElement('button');
      gear.type = 'button';
      gear.className = 'sm' + (state.drawer || activeFilters > 0 ? ' primary' : '');
      gear.textContent = activeFilters > 0 ? 'Filters (' + activeFilters + ')' : 'Filter';
      gear.addEventListener('click', () => {
        state.drawer = !state.drawer;
        onUpdate('drawer');
      });

      bar.append(search, gear);
      host.appendChild(bar);

      if (pills.length > 0) {
        const pillWrap = document.createElement('div');
        pillWrap.className = 'dg-pills';
        for (const p of pills) {
          const isAct = String(state[p.key] || '') === String(p.value);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dg-pill' + (isAct ? ' active' : '');
          btn.textContent = p.label;
          btn.addEventListener('click', () => {
            state[p.key] = isAct && p.value !== '' ? '' : p.value;
            state.page = 1;
            onUpdate('pill');
          });
          pillWrap.appendChild(btn);
        }
        host.appendChild(pillWrap);
      }

      // Always-visible removable active filter/sort/group chips (Glass Box)
      const chips = [];
      for (const f of drawerFields) {
        if (state[f.key]) {
          const opt = f.options?.find((o) => String(o.value) === String(state[f.key]));
          chips.push({ label: f.label + ': ' + (opt ? opt.label : state[f.key]), clear: () => { state[f.key] = ''; state.page = 1; onUpdate('chip'); } });
        }
      }
      if (state.sortBy2) {
        const opt2 = sortOptions.find((o) => o.value === state.sortBy2);
        chips.push({ label: 'Then sort: ' + (opt2 ? opt2.label : state.sortBy2) + (state.sortDir2 === 'desc' ? ' ↓' : ' ↑'), clear: () => { state.sortBy2 = ''; onUpdate('chip'); } });
      }
      if (state.groupBy) {
        const gopt = groupOptions.find((o) => o.value === state.groupBy);
        chips.push({ label: 'Group: ' + (gopt ? gopt.label : state.groupBy), clear: () => { state.groupBy = ''; onUpdate('chip'); } });
      }
      if (chips.length > 0) {
        const chipWrap = document.createElement('div');
        chipWrap.className = 'dg-chips';
        for (const c of chips) {
          const cb = document.createElement('button');
          cb.type = 'button';
          cb.className = 'dg-chip';
          cb.textContent = c.label + ' ✕';
          cb.addEventListener('click', c.clear);
          chipWrap.appendChild(cb);
        }
        host.appendChild(chipWrap);
      }

      if (state.drawer) {
        const drawer = document.createElement('div');
        drawer.className = 'dg-drawer';
        const grid = document.createElement('div');
        grid.className = 'dg-drawer-grid';

        for (const f of drawerFields) {
          const lbl = document.createElement('label');
          lbl.className = 'dg-field';
          const sp = document.createElement('span');
          sp.textContent = f.label;
          lbl.appendChild(sp);
          if (f.options) {
            const sel = document.createElement('select');
            for (const opt of f.options) {
              const o = document.createElement('option');
              o.value = opt.value;
              o.textContent = opt.label;
              if (String(state[f.key] || '') === String(opt.value)) o.selected = true;
              sel.appendChild(o);
            }
            sel.addEventListener('change', () => {
              state[f.key] = sel.value;
              state.page = 1;
              onUpdate('filter');
            });
            lbl.appendChild(sel);
          } else {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.placeholder = f.placeholder || ('Filter ' + f.label + '…');
            inp.value = state[f.key] || '';
            inp.addEventListener('input', () => {
              state[f.key] = inp.value;
              state.page = 1;
              onUpdate('filter');
            });
            lbl.appendChild(inp);
          }
          grid.appendChild(lbl);
        }

        if (sortOptions.length > 0) {
          const lbl = document.createElement('label');
          lbl.className = 'dg-field';
          const sp = document.createElement('span');
          sp.textContent = 'Sort By (ORDER BY)';
          const row = document.createElement('div');
          row.className = 'row';
          const sel = document.createElement('select');
          sel.style.flex = '1';
          for (const opt of sortOptions) {
            const o = document.createElement('option');
            o.value = opt.value;
            o.textContent = opt.label;
            if (state.sortBy === opt.value) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener('change', () => {
            state.sortBy = sel.value;
            state.page = 1;
            onUpdate('sort');
          });
          const dir = document.createElement('button');
          dir.type = 'button';
          dir.className = 'sm';
          dir.textContent = state.sortDir === 'desc' ? '↓ Desc' : '↑ Asc';
          dir.addEventListener('click', () => {
            state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
            state.page = 1;
            onUpdate('sort');
          });
          row.append(sel, dir);
          lbl.append(sp, row);
          grid.appendChild(lbl);

          if ('sortBy2' in state && sortOptions.length > 2) {
            const lbl2 = document.createElement('label');
            lbl2.className = 'dg-field';
            const sp2 = document.createElement('span');
            sp2.textContent = 'Then Sort By (Multi-Sort)';
            const row2 = document.createElement('div');
            row2.className = 'row';
            const sel2 = document.createElement('select');
            sel2.style.flex = '1';
            const noneO = document.createElement('option');
            noneO.value = '';
            noneO.textContent = 'None';
            sel2.appendChild(noneO);
            for (const opt of sortOptions) {
              if (!opt.value) continue;
              const o = document.createElement('option');
              o.value = opt.value;
              o.textContent = opt.label;
              if (state.sortBy2 === opt.value) o.selected = true;
              sel2.appendChild(o);
            }
            sel2.addEventListener('change', () => {
              state.sortBy2 = sel2.value;
              state.page = 1;
              onUpdate('sort');
            });
            const dir2 = document.createElement('button');
            dir2.type = 'button';
            dir2.className = 'sm';
            dir2.textContent = state.sortDir2 === 'desc' ? '↓ Desc' : '↑ Asc';
            dir2.addEventListener('click', () => {
              state.sortDir2 = state.sortDir2 === 'desc' ? 'asc' : 'desc';
              state.page = 1;
              onUpdate('sort');
            });
            row2.append(sel2, dir2);
            lbl2.append(sp2, row2);
            grid.appendChild(lbl2);
          }
        }

        if (groupOptions.length > 0) {
          const lbl = document.createElement('label');
          lbl.className = 'dg-field';
          const sp = document.createElement('span');
          sp.textContent = 'Group By (GROUP BY)';
          const sel = document.createElement('select');
          for (const opt of groupOptions) {
            const o = document.createElement('option');
            o.value = opt.value;
            o.textContent = opt.label;
            if (state.groupBy === opt.value) o.selected = true;
            sel.appendChild(o);
          }
          sel.addEventListener('change', () => {
            state.groupBy = sel.value;
            onUpdate('group');
          });
          lbl.append(sp, sel);
          grid.appendChild(lbl);
        }

        drawer.appendChild(grid);
        const foot = document.createElement('div');
        foot.className = 'row';
        const csvBtn = document.createElement('button');
        csvBtn.type = 'button';
        csvBtn.className = 'sm';
        csvBtn.textContent = 'Export CSV';
        csvBtn.addEventListener('click', onExportCsv);
        const jsonBtn = document.createElement('button');
        jsonBtn.type = 'button';
        jsonBtn.className = 'sm';
        jsonBtn.textContent = 'Export JSON';
        jsonBtn.addEventListener('click', onExportJson);
        const rstBtn = document.createElement('button');
        rstBtn.type = 'button';
        rstBtn.className = 'sm';
        rstBtn.textContent = '↺ Reset';
        rstBtn.addEventListener('click', onReset);
        foot.append(csvBtn, jsonBtn, rstBtn);
        drawer.appendChild(foot);
        host.appendChild(drawer);
      }

      if (hadFocus) {
        search.focus();
        if (selStart != null) search.setSelectionRange(selStart, selStart);
      }
    }

    function buildUnifiedAccessList(data) {
      const items = [];
      for (const m of (data.members || [])) {
        items.push({
          key: 'member:' + m.id,
          entity: 'member',
          id: m.id,
          name: m.name,
          role: m.role,
          tokenPrefix: m.token_prefix || '',
          allowedDomains: null,
          capabilities: null,
          revokedAt: m.revoked_at || null,
          createdAt: m.created_at || '',
        });
      }
      for (const a of (data.agents || [])) {
        items.push({
          key: 'agent:' + a.id,
          entity: 'agent',
          id: a.id,
          name: a.name,
          role: a.role,
          tokenPrefix: a.tokenPrefix || '',
          allowedDomains: a.allowedDomains || null,
          capabilities: a.capabilities || null,
          revokedAt: a.revokedAt || null,
          createdAt: a.createdAt || '',
        });
      }
      const myId = data.viewer?.agentId || '';
      items.sort((a, b) => {
        if (Boolean(a.revokedAt) !== Boolean(b.revokedAt)) return a.revokedAt ? 1 : -1;
        if ((a.id === myId) !== (b.id === myId)) return a.id === myId ? -1 : 1;
        const rr = roleRank(a.role) - roleRank(b.role);
        if (rr !== 0) return rr;
        return String(b.createdAt).localeCompare(String(a.createdAt));
      });
      return items;
    }

    function renderAccessTable(data, skipToolbar = false) {
      const isAdmin = currentPerms.isAdmin;
      const myId = data.viewer?.agentId || '';
      const st = tableStates.access;
      const allItems = buildUnifiedAccessList(data);

      // Filter (WHERE)
      const q = st.search.trim().toLowerCase();
      let filtered = allItems.filter((item) => {
        const normRole = displayRole(item.role);
        const statusStr = item.revokedAt ? 'revoked' : 'active';
        const domStr = (item.allowedDomains || []).join(', ');
        if (st.role && normRole !== st.role) return false;
        if (st.status && statusStr !== st.status) return false;
        if (st.domain && !domStr.toLowerCase().includes(st.domain.trim().toLowerCase())) return false;
        if (q) {
          const corpus = (item.name + ' ' + normRole + ' ' + item.tokenPrefix + ' ' + domStr + ' ' + statusStr).toLowerCase();
          for (const term of q.split(/\\s+/).filter(Boolean)) {
            if (!corpus.includes(term)) return false;
          }
        }
        return true;
      });

      // Sort (ORDER BY primary, then secondary)
      if (st.sortBy || st.sortBy2) {
        const cmpAccess = (a, b, field) => {
          if (field === 'name') return String(a.name).localeCompare(String(b.name));
          if (field === 'role') return roleRank(a.role) - roleRank(b.role);
          return 0;
        };
        filtered = [...filtered].sort((a, b) => {
          if (st.sortBy) {
            const c1 = cmpAccess(a, b, st.sortBy);
            if (c1 !== 0) return st.sortDir === 'desc' ? -c1 : c1;
          }
          if (st.sortBy2) {
            const c2 = cmpAccess(a, b, st.sortBy2);
            if (c2 !== 0) return st.sortDir2 === 'desc' ? -c2 : c2;
          }
          return 0;
        });
      }

      const selectable = filtered.filter((item) => item.id !== myId);
      const validSel = new Set(selectable.map((item) => item.key));
      for (const k of [...st.selected]) if (!validSel.has(k)) st.selected.delete(k);

      if (!skipToolbar) {
        renderTableToolbar('access-dg-controls', {
          state: st,
          placeholder: 'Search keys by name, role, site, or prefix…',
          pills: [
            { key: 'role', value: '', label: 'All roles' },
            { key: 'role', value: 'owner', label: 'Owner' },
            { key: 'role', value: 'admin', label: 'Admin' },
            { key: 'role', value: 'operator', label: 'Operator' },
            { key: 'role', value: 'viewer', label: 'Viewer' },
          ],
          drawerFields: [
            { key: 'status', label: 'Status', options: [{ value: '', label: 'Any' }, { value: 'active', label: 'Active' }, { value: 'revoked', label: 'Revoked' }] },
            { key: 'domain', label: 'Allowed site', placeholder: 'e.g. flow.google.com' },
          ],
          sortOptions: [
            { value: '', label: 'Default (role priority)' },
            { value: 'name', label: 'Name' },
            { value: 'role', label: 'Role' },
          ],
          groupOptions: [
            { value: '', label: 'No grouping' },
            { value: 'role', label: 'Role' },
            { value: 'status', label: 'Status' },
          ],
          onUpdate: (src) => renderAccessTable(latestData, src === 'search' || src === 'filter'),
          onExportCsv: () => {
            const csv = ['Name,Role,Allowed Sites,Status,Key Prefix', ...filtered.map((x) => [x.name, displayRole(x.role), (x.allowedDomains || ['*']).join('; '), x.revokedAt ? 'revoked' : 'active', x.tokenPrefix].map(csvEscape).join(','))].join('\\n');
            downloadExport('workspace-access-keys.csv', csv, 'text/csv;charset=utf-8');
          },
          onExportJson: () => downloadExport('workspace-access-keys.json', JSON.stringify(filtered, null, 2), 'application/json;charset=utf-8'),
          onReset: () => {
            Object.assign(st, { search: '', role: '', status: '', domain: '', sortBy: '', sortDir: 'asc', groupBy: '', page: 1 });
            st.selected.clear();
            renderAccessTable(latestData);
          },
        });
      }

      const selAllEl = $('access-sel-all');
      if (selAllEl) {
        selAllEl.disabled = !isAdmin || selectable.length === 0;
        selAllEl.checked = selectable.length > 0 && st.selected.size === selectable.length;
        selAllEl.onchange = () => {
          if (selAllEl.checked) selectable.forEach((x) => st.selected.add(x.key));
          else st.selected.clear();
          renderAccessTable(latestData, true);
        };
      }

      const endpointFor = (key) => {
        const [entity, id] = key.split(':');
        return {
          entity,
          id,
          url: '/api/v1/workspaces/' + encodeURIComponent(workspaceId) + (entity === 'member' ? '/members/' : '/agents/') + encodeURIComponent(id),
        };
      };

      renderBulkBar('access-dg-bulk', {
        state: st,
        selectedCount: st.selected.size,
        totalMatching: selectable.length,
        allSelected: selectable.length > 0 && st.selected.size === selectable.length,
        onToggleAll: (checked) => {
          if (checked) selectable.forEach((x) => st.selected.add(x.key));
          else st.selected.clear();
          renderAccessTable(latestData, true);
        },
        onRedraw: () => renderAccessTable(latestData, true),
        actions: [
          {
            label: 'Revoke',
            cls: 'warn-btn',
            onClick: async () => {
              const keys = [...st.selected];
              for (const k of keys) await api(endpointFor(k).url, { method: 'DELETE' });
              st.selected.clear();
              showBanner('ok', 'Revoked ' + keys.length + ' access key(s).', 4500);
              await loadDashboard();
            },
          },
          {
            label: 'Delete',
            cls: 'danger',
            onClick: async () => {
              const keys = [...st.selected];
              for (const k of keys) await api(endpointFor(k).url + '?permanent=1', { method: 'DELETE' });
              st.selected.clear();
              showBanner('ok', 'Deleted ' + keys.length + ' access key(s).', 4500);
              await loadDashboard();
            },
          },
        ],
      });

      const pg = paginateSlice(filtered, st);
      renderPager('access-dg-pager', {
        page: st.page,
        totalPages: pg.totalPages,
        start: pg.start,
        end: pg.end,
        total: pg.total,
        totalUnfiltered: allItems.length,
        pageSize: st.pageSize,
        onPage: (p) => { st.page = p; renderAccessTable(latestData, true); },
        onPageSize: (sz) => { st.pageSize = sz; st.page = 1; renderAccessTable(latestData, true); },
      });

      if (pg.pageRows.length === 0) {
        $('access-tbody').innerHTML = '<tr><td colspan="5" class="muted">' + (allItems.length === 0 ? 'No access keys yet.' : 'No access keys match your filters.') + '</td></tr>';
        return;
      }

      const rows = [];
      let lastGroup = null;
      for (const item of pg.pageRows) {
        const isSelf = item.id === myId;
        const isEditing = isAdmin && editingState.accessKey === item.key;
        const normRole = displayRole(item.role);
        if (st.groupBy) {
          const grpVal = st.groupBy === 'status' ? (item.revokedAt ? 'revoked' : 'active') : normRole;
          if (grpVal !== lastGroup) {
            const grpCount = pg.pageRows.filter((x) => (st.groupBy === 'status' ? (x.revokedAt ? 'revoked' : 'active') : displayRole(x.role)) === grpVal).length;
            rows.push('<tr class="dg-group-row"><td colspan="5">' + esc(grpVal.toUpperCase()) + ' (' + grpCount + ')</td></tr>');
            lastGroup = grpVal;
          }
        }
        const capInfo = item.capabilities && item.capabilities.length
          ? ' <span class="badge info">' + item.capabilities.length + ' custom</span>'
          : '';
        const siteLabel = item.allowedDomains && item.allowedDomains.length
          ? item.allowedDomains.join(', ')
          : 'All allowed';

        const hasChk = isAdmin && !isSelf;
        rows.push(
          '<tr>' +
          '<td class="' + (hasChk ? 'td-chk' : 'td-chk-empty') + '">' + (hasChk ? '<input type="checkbox" class="dg-chk" data-sel-access="' + esc(item.key) + '"' + (st.selected.has(item.key) ? ' checked' : '') + ' />' : '') + '</td>' +
          '<td class="td-primary"><div class="cell-name">' + esc(item.name) +
            (isSelf ? ' <span class="badge ok">you</span>' : '') +
            (item.revokedAt ? ' <span class="badge err">revoked</span>' : '') +
          '</div>' +
          '<div class="cell-sub"><code>' + esc(item.tokenPrefix) + '</code></div></td>' +
          '<td data-label="Role"><span class="badge ' + roleBadgeClass(item.role) + '">' + esc(normRole) + '</span>' + capInfo + '</td>' +
          '<td data-label="Allowed Sites">' + esc(siteLabel) + '</td>' +
          '<td class="td-full"><div class="actions ui-card-actions">' +
          (!isAdmin ? '' : (
            '<button type="button" class="sm" data-edit-access="' + esc(item.key) + '">' + (isEditing ? 'Close' : 'Edit') + '</button>' +
            (isSelf ? '' : (item.revokedAt
              ? '<button type="button" class="ok-btn sm" data-reactivate-access="' + esc(item.key) + '">Reactivate</button>' +
                '<button type="button" class="danger sm" data-delete-access="' + esc(item.key) + '">Delete</button>'
              : '<button type="button" class="danger sm" data-revoke-access="' + esc(item.key) + '">Revoke</button>'))
          )) +
          '</div></td></tr>'
        );

        if (isEditing) {
          const isAgent = item.entity === 'agent';
          const availableRoles = isAgent
            ? UNIFIED_ROLE_OPTIONS.filter((r) => r.value !== 'owner')
            : UNIFIED_ROLE_OPTIONS;
          const currentRoleVal = availableRoles.some((r) => r.value === normRole) ? normRole : (isAgent ? 'operator' : 'admin');
          const roleOpts = availableRoles.map((r) =>
            '<option value="' + r.value + '"' + (currentRoleVal === r.value ? ' selected' : '') + '>' + esc(r.label) + '</option>'
          ).join('');

          const customEnabled = isAgent && Boolean(item.capabilities && item.capabilities.length > 0);
          const capSet = new Set(item.capabilities || []);
          const capBoxes = ALL_CAPS.map((c) =>
            '<label class="cap-chk"><input type="checkbox" data-edit-cap="' + c.id + '"' + (capSet.has(c.id) ? ' checked' : '') + ' />' + esc(c.label) + '</label>'
          ).join('');

          rows.push(
            '<tr class="edit-row"><td colspan="5"><div class="edit-panel">' +
            '<div class="edit-fields-grid">' +
            '<input id="edit-access-name-' + esc(item.id) + '" value="' + esc(item.name) + '" placeholder="Name" />' +
            '<select id="edit-access-role-' + esc(item.id) + '">' + roleOpts + '</select>' +
            (isAgent ? '<input id="edit-access-domains-' + esc(item.id) + '" value="' + esc((item.allowedDomains || []).join(', ')) + '" placeholder="Allowed sites (blank = all)" />' : '') +
            '</div>' +
            (isAgent
              ? '<div>' +
                '<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text);cursor:pointer;">' +
                '<input type="checkbox" id="edit-access-custom-caps-' + esc(item.id) + '"' + (customEnabled ? ' checked' : '') + ' style="width:auto;" />' +
                'Customize granular permissions (optional)</label>' +
                '<div id="edit-access-caps-box-' + esc(item.id) + '" class="caps-grid' + (customEnabled ? '' : ' hidden') + '">' + capBoxes + '</div>' +
                '</div>'
              : '') +
            '<div class="row" style="justify-content:space-between;">' +
            '<div class="row">' +
            '<button type="button" class="primary sm" data-save-access="' + esc(item.key) + '">Save</button>' +
            '<button type="button" class="warn-btn sm" data-rotate-access="' + esc(item.key) + '">Rotate Key</button>' +
            '<button type="button" class="sm" data-cancel-access="' + esc(item.key) + '">Cancel</button>' +
            '</div>' +
            (isSelf ? '' : '<button type="button" class="danger sm" data-delete-access="' + esc(item.key) + '">Delete Permanently</button>') +
            '</div>' +
            '</div></td></tr>'
          );
        }
      }

      $('access-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-sel-access]').forEach((chk) => {
        chk.addEventListener('change', () => {
          const k = chk.dataset.selAccess;
          if (chk.checked) st.selected.add(k);
          else st.selected.delete(k);
          renderAccessTable(latestData, true);
        });
      });

      document.querySelectorAll('[data-edit-access]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.editAccess;
          editingState.accessKey = editingState.accessKey === key ? null : key;
          renderAccessTable(latestData);
        });
      });

      document.querySelectorAll('[data-cancel-access]').forEach((btn) => {
        btn.addEventListener('click', () => {
          editingState.accessKey = null;
          renderAccessTable(latestData);
        });
      });

      if (editingState.accessKey && editingState.accessKey.startsWith('agent:')) {
        const aid = editingState.accessKey.split(':')[1];
        const customToggle = $('edit-access-custom-caps-' + aid);
        const capsBox = $('edit-access-caps-box-' + aid);
        if (customToggle && capsBox) {
          customToggle.addEventListener('change', () => {
            capsBox.classList.toggle('hidden', !customToggle.checked);
          });
        }
      }

      document.querySelectorAll('[data-save-access]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const { entity, id, url } = endpointFor(btn.dataset.saveAccess);
          const name = ($('edit-access-name-' + id)?.value || '').trim();
          const role = $('edit-access-role-' + id)?.value || 'operator';
          const payload = { name, role };
          if (entity === 'agent') {
            const rawDomains = ($('edit-access-domains-' + id)?.value || '');
            payload.allowedDomains = rawDomains.split(',').map((s) => s.trim()).filter((s) => s && s !== '*');
            const useCustom = Boolean($('edit-access-custom-caps-' + id)?.checked);
            if (useCustom) {
              payload.capabilities = [...document.querySelectorAll('#edit-access-caps-box-' + id + ' input[type="checkbox"]:checked')]
                .map((el) => el.dataset.editCap);
              if (payload.capabilities.length === 0) {
                setFormMsg('access-form-msg', 'err', 'Select at least one custom permission or uncheck the option.');
                return;
              }
            } else {
              payload.capabilities = null;
            }
          }
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await api(url, { method: 'PATCH', body: JSON.stringify(payload) });
            editingState.accessKey = null;
            setFormMsg('access-form-msg', 'ok', '✓ Access key "' + name + '" updated (role: ' + role + '). Changes apply immediately.');
            showBanner('ok', 'Access key "' + name + '" updated (role: ' + role + ').', 4500);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Save';
            setFormMsg('access-form-msg', 'err', '' + err.message);
            showBanner('err', 'Error updating access key: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-rotate-access]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const { entity, id, url } = endpointFor(btn.dataset.rotateAccess);
          btn.disabled = true;
          btn.textContent = 'Rotating…';
          try {
            const res = await api(url, { method: 'PATCH', body: JSON.stringify({ rotateToken: true }) });
            const record = res.member || res.agent || {};
            if (id === myId && record.token) {
              sessionToken = record.token;
              saveSession(sessionToken);
            }
            editingState.accessKey = null;
            showTokenBanner('New Access Key (' + (record.name || '') + ' · ' + displayRole(record.role) + ')', res);
            showBanner('ok', 'Access key rotated. The previous key is no longer active.', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Rotate Key';
            showBanner('err', 'Error rotating key: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-reactivate-access]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const { url } = endpointFor(btn.dataset.reactivateAccess);
          btn.disabled = true;
          btn.textContent = 'Reactivating…';
          try {
            await api(url, { method: 'PATCH', body: JSON.stringify({ reactivate: true }) });
            showBanner('ok', 'Access key reactivated.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Reactivate';
            showBanner('err', 'Error reactivating key: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-revoke-access]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const { url } = endpointFor(btn.dataset.revokeAccess);
          btn.disabled = true;
          btn.textContent = 'Revoking…';
          try {
            await api(url, { method: 'DELETE' });
            editingState.accessKey = null;
            showBanner('ok', 'Access key revoked.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Revoke';
            showBanner('err', 'Error revoking key: ' + err.message);
          }
        });
      });

      document.querySelectorAll('[data-delete-access]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const { url } = endpointFor(btn.dataset.deleteAccess);
          btn.disabled = true;
          btn.textContent = 'Deleting…';
          try {
            await api(url + '?permanent=1', { method: 'DELETE' });
            editingState.accessKey = null;
            showBanner('ok', 'Access key permanently deleted.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            showBanner('err', 'Error deleting key: ' + err.message);
          }
        });
      });
    }

    function renderBrowsersTable(data, skipToolbar = false) {
      const isAdmin = currentPerms.isAdmin;
      const st = tableStates.browsers;
      const allBrowsers = data.browsers || [];
      const q = st.search.trim().toLowerCase();
      let filtered = allBrowsers.filter((b) => {
        const statusStr = b.revoked_at ? 'revoked' : b.online ? 'online' : 'offline';
        if (st.status && statusStr !== st.status) return false;
        if (q && !(String(b.name || '') + ' ' + statusStr + ' ' + String(b.token_prefix || '')).toLowerCase().includes(q)) return false;
        return true;
      });
      if (st.sortBy || st.sortBy2) {
        const cmpBrowser = (a, b, field) => {
          if (field === 'name') return String(a.name).localeCompare(String(b.name));
          if (field === 'status') return (a.online ? 1 : 0) - (b.online ? 1 : 0);
          if (field === 'last_seen_at') return String(a.last_seen_at || '').localeCompare(String(b.last_seen_at || ''));
          return 0;
        };
        filtered = [...filtered].sort((a, b) => {
          if (st.sortBy) {
            const c1 = cmpBrowser(a, b, st.sortBy);
            if (c1 !== 0) return st.sortDir === 'desc' ? -c1 : c1;
          }
          if (st.sortBy2) {
            const c2 = cmpBrowser(a, b, st.sortBy2);
            if (c2 !== 0) return st.sortDir2 === 'desc' ? -c2 : c2;
          }
          return 0;
        });
      }

      const validSel = new Set(filtered.map((b) => b.id));
      for (const id of [...st.selected]) if (!validSel.has(id)) st.selected.delete(id);

      if (!skipToolbar) {
        renderTableToolbar('browsers-dg-controls', {
          state: st,
          placeholder: 'Search browsers…',
          pills: [
            { key: 'status', value: '', label: 'All' },
            { key: 'status', value: 'online', label: 'Online' },
            { key: 'status', value: 'offline', label: 'Offline' },
            { key: 'status', value: 'revoked', label: 'Revoked' },
          ],
          sortOptions: [
            { value: '', label: 'Default' },
            { value: 'name', label: 'Name' },
            { value: 'status', label: 'Status' },
            { value: 'last_seen_at', label: 'Last Seen' },
          ],
          onUpdate: (src) => renderBrowsersTable(latestData, src === 'search'),
          onExportCsv: () => {
            const csv = ['Name,Status,Last Seen,Prefix', ...filtered.map((b) => [b.name, b.revoked_at ? 'revoked' : b.online ? 'online' : 'offline', b.last_seen_at || '', b.token_prefix || ''].map(csvEscape).join(','))].join('\\n');
            downloadExport('workspace-browsers.csv', csv, 'text/csv;charset=utf-8');
          },
          onExportJson: () => downloadExport('workspace-browsers.json', JSON.stringify(filtered, null, 2), 'application/json;charset=utf-8'),
          onReset: () => {
            Object.assign(st, { search: '', status: '', sortBy: '', sortDir: 'desc', page: 1 });
            st.selected.clear();
            renderBrowsersTable(latestData);
          },
        });
      }

      const selAllEl = $('browsers-sel-all');
      if (selAllEl) {
        selAllEl.disabled = !isAdmin || filtered.length === 0;
        selAllEl.checked = filtered.length > 0 && st.selected.size === filtered.length;
        selAllEl.onchange = () => {
          if (selAllEl.checked) filtered.forEach((b) => st.selected.add(b.id));
          else st.selected.clear();
          renderBrowsersTable(latestData, true);
        };
      }

      renderBulkBar('browsers-dg-bulk', {
        state: st,
        selectedCount: st.selected.size,
        totalMatching: filtered.length,
        allSelected: filtered.length > 0 && st.selected.size === filtered.length,
        onToggleAll: (checked) => {
          if (checked) filtered.forEach((b) => st.selected.add(b.id));
          else st.selected.clear();
          renderBrowsersTable(latestData, true);
        },
        onRedraw: () => renderBrowsersTable(latestData, true),
        actions: [
          {
            label: 'Revoke',
            cls: 'warn-btn',
            onClick: async () => {
              const ids = [...st.selected];
              for (const id of ids) await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(id), { method: 'DELETE' });
              st.selected.clear();
              showBanner('ok', 'Revoked ' + ids.length + ' browser(s).', 4500);
              await loadDashboard();
            },
          },
          {
            label: 'Delete',
            cls: 'danger',
            onClick: async () => {
              const ids = [...st.selected];
              for (const id of ids) await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/browsers/' + encodeURIComponent(id) + '?permanent=1', { method: 'DELETE' });
              st.selected.clear();
              showBanner('ok', 'Deleted ' + ids.length + ' browser(s).', 4500);
              await loadDashboard();
            },
          },
        ],
      });

      const pg = paginateSlice(filtered, st);
      renderPager('browsers-dg-pager', {
        page: st.page,
        totalPages: pg.totalPages,
        start: pg.start,
        end: pg.end,
        total: pg.total,
        totalUnfiltered: allBrowsers.length,
        pageSize: st.pageSize,
        onPage: (p) => { st.page = p; renderBrowsersTable(latestData, true); },
        onPageSize: (sz) => { st.pageSize = sz; st.page = 1; renderBrowsersTable(latestData, true); },
      });

      if (pg.pageRows.length === 0) {
        $('browsers-tbody').innerHTML = '<tr><td colspan="5" class="muted">' + (allBrowsers.length === 0 ? 'No paired browsers yet.' : 'No browsers match your filter.') + '</td></tr>';
        return;
      }

      const rows = [];
      for (const b of pg.pageRows) {
        const isEditing = isAdmin && editingState.browserId === b.id;
        rows.push(
          '<tr>' +
          '<td class="' + (isAdmin ? 'td-chk' : 'td-chk-empty') + '">' + (isAdmin ? '<input type="checkbox" class="dg-chk" data-sel-browser="' + esc(b.id) + '"' + (st.selected.has(b.id) ? ' checked' : '') + ' />' : '') + '</td>' +
          '<td class="td-primary"><div class="cell-name">' + esc(b.name) + (b.revoked_at ? ' <span class="badge err">revoked</span>' : '') + '</div>' +
          '<div class="cell-sub"><code>' + esc(b.token_prefix || '') + '</code></div></td>' +
          '<td data-label="Status"><span class="badge ' + (b.online ? 'ok' : '') + '">' + (b.online ? 'ONLINE' : 'offline') + '</span></td>' +
          '<td data-label="Last Seen" title="' + esc(b.last_seen_at || '') + '">' + esc(fmtLocalDateTime(b.last_seen_at)) + '</td>' +
          '<td class="td-full"><div class="actions ui-card-actions">' +
          (!isAdmin ? '' : (
            '<button type="button" class="sm" data-edit-browser="' + esc(b.id) + '">' + (isEditing ? 'Close' : 'Edit') + '</button>' +
            (b.revoked_at
              ? '<button type="button" class="ok-btn sm" data-reactivate-browser="' + esc(b.id) + '">Reactivate</button>' +
                '<button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">Delete</button>'
              : '<button type="button" class="danger sm" data-revoke-browser="' + esc(b.id) + '">Revoke</button>')
          )) +
          '</div></td></tr>'
        );

        if (isEditing) {
          rows.push(
            '<tr class="edit-row"><td colspan="5"><div class="edit-panel">' +
            '<div class="edit-fields-grid">' +
            '<input id="edit-browser-name-' + esc(b.id) + '" value="' + esc(b.name) + '" placeholder="Browser name" />' +
            '</div>' +
            '<div class="row" style="justify-content:space-between;">' +
            '<div class="row">' +
            '<button type="button" class="primary sm" data-save-browser="' + esc(b.id) + '">Save</button>' +
            '<button type="button" class="warn-btn sm" data-rotate-browser="' + esc(b.id) + '">Rotate Key</button>' +
            '<button type="button" class="sm" data-cancel-browser="' + esc(b.id) + '">Cancel</button>' +
            '</div>' +
            '<button type="button" class="danger sm" data-delete-browser="' + esc(b.id) + '">Delete Permanently</button>' +
            '</div>' +
            '</div></td></tr>'
          );
        }
      }

      $('browsers-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-sel-browser]').forEach((chk) => {
        chk.addEventListener('change', () => {
          const id = chk.dataset.selBrowser;
          if (chk.checked) st.selected.add(id);
          else st.selected.delete(id);
          renderBrowsersTable(latestData, true);
        });
      });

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
            btn.textContent = 'Save';
            setFormMsg('browser-form-msg', 'err', '' + err.message);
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
            showTokenBanner('New Browser Key (' + res.browser.name + ')', res);
            showBanner('ok', 'Browser key rotated. Paste the new key in the extension.', 5000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Rotate Key';
            showBanner('err', 'Error rotating browser key: ' + err.message);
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

    function renderPoliciesTable(data, skipToolbar = false) {
      const isAdmin = currentPerms.isAdmin;
      const st = tableStates.policies;
      const allEntries = Object.entries(data.policies || {}).map(([domain, p]) => ({ domain, ...p }));

      const q = st.search.trim().toLowerCase();
      let filtered = allEntries.filter((row) => {
        if (st.level && row.level !== st.level) return false;
        if (q) {
          const corpus = (row.domain + ' ' + row.level + ' ' + (row.updatedAt || '')).toLowerCase();
          for (const term of q.split(/\\s+/).filter(Boolean)) {
            if (!corpus.includes(term)) return false;
          }
        }
        return true;
      });

      if (st.sortBy || st.sortBy2) {
        filtered = [...filtered].sort((a, b) => {
          if (st.sortBy) {
            const c1 = String(a[st.sortBy] || '').localeCompare(String(b[st.sortBy] || ''));
            if (c1 !== 0) return st.sortDir === 'desc' ? -c1 : c1;
          }
          if (st.sortBy2) {
            const c2 = String(a[st.sortBy2] || '').localeCompare(String(b[st.sortBy2] || ''));
            if (c2 !== 0) return st.sortDir2 === 'desc' ? -c2 : c2;
          }
          return 0;
        });
      }

      const validSel = new Set(filtered.map((r) => r.domain));
      for (const dom of [...st.selected]) if (!validSel.has(dom)) st.selected.delete(dom);

      if (!skipToolbar) {
        renderTableToolbar('policies-dg-controls', {
          state: st,
          placeholder: 'Search sites (e.g. google, auto)…',
          pills: [
            { key: 'level', value: '', label: 'All' },
            { key: 'level', value: 'autonomous', label: 'Auto' },
            { key: 'level', value: 'confirm', label: 'Ask First' },
            { key: 'level', value: 'blocked', label: 'Blocked' },
          ],
          sortOptions: [
            { value: 'domain', label: 'Site (A–Z)' },
            { value: 'level', label: 'Mode' },
            { value: 'updatedAt', label: 'Updated' },
          ],
          groupOptions: [
            { value: '', label: 'No grouping' },
            { value: 'level', label: 'Mode' },
          ],
          onUpdate: (src) => renderPoliciesTable(latestData, src === 'search'),
          onExportCsv: () => {
            const csv = ['Site,Mode,Updated', ...filtered.map((r) => [r.domain, r.level, r.updatedAt || ''].map(csvEscape).join(','))].join('\\n');
            downloadExport('workspace-site-rules.csv', csv, 'text/csv;charset=utf-8');
          },
          onExportJson: () => downloadExport('workspace-site-rules.json', JSON.stringify(filtered, null, 2), 'application/json;charset=utf-8'),
          onReset: () => {
            Object.assign(st, { search: '', level: '', sortBy: 'domain', sortDir: 'asc', groupBy: '', page: 1 });
            st.selected.clear();
            renderPoliciesTable(latestData);
          },
        });
      }

      const selAllEl = $('policies-sel-all');
      if (selAllEl) {
        selAllEl.disabled = !isAdmin || filtered.length === 0;
        selAllEl.checked = filtered.length > 0 && st.selected.size === filtered.length;
        selAllEl.onchange = () => {
          if (selAllEl.checked) filtered.forEach((r) => st.selected.add(r.domain));
          else st.selected.clear();
          renderPoliciesTable(latestData, true);
        };
      }

      const applyBulkPolicies = async (buildEntry, label) => {
        const doms = [...st.selected];
        const policies = {};
        for (const d of doms) policies[d] = buildEntry(d);
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies', {
          method: 'PUT',
          body: JSON.stringify({ policies }),
        });
        st.selected.clear();
        setFormMsg('policy-form-msg', 'ok', '✓ ' + label + ' (' + doms.length + ' site rule(s)) and synced.');
        showBanner('ok', label + ' (' + doms.length + ' site rule(s)).', 4500);
        await loadDashboard();
      };

      renderBulkBar('policies-dg-bulk', {
        state: st,
        selectedCount: st.selected.size,
        totalMatching: filtered.length,
        allSelected: filtered.length > 0 && st.selected.size === filtered.length,
        onToggleAll: (checked) => {
          if (checked) filtered.forEach((r) => st.selected.add(r.domain));
          else st.selected.clear();
          renderPoliciesTable(latestData, true);
        },
        onRedraw: () => renderPoliciesTable(latestData, true),
        actions: [
          { label: 'Set Auto', cls: 'ok-btn', onClick: () => applyBulkPolicies(() => ({ enabled: true, level: 'autonomous' }), 'Updated to Auto') },
          { label: 'Set Ask First', cls: 'warn-btn', onClick: () => applyBulkPolicies(() => ({ enabled: true, level: 'confirm' }), 'Updated to Ask First') },
          { label: 'Delete', cls: 'danger', onClick: () => applyBulkPolicies(() => ({ remove: true }), 'Deleted') },
        ],
      });

      const pg = paginateSlice(filtered, st);
      renderPager('policies-dg-pager', {
        page: st.page,
        totalPages: pg.totalPages,
        start: pg.start,
        end: pg.end,
        total: pg.total,
        totalUnfiltered: allEntries.length,
        pageSize: st.pageSize,
        onPage: (p) => { st.page = p; renderPoliciesTable(latestData, true); },
        onPageSize: (sz) => { st.pageSize = sz; st.page = 1; renderPoliciesTable(latestData, true); },
      });

      if (pg.pageRows.length === 0) {
        $('policies-tbody').innerHTML = '<tr><td colspan="5" class="muted">' + (allEntries.length === 0 ? 'No synced site rules yet.' : 'No site rules match your filter.') + '</td></tr>';
        return;
      }

      const rows = [];
      let lastGroup = null;
      for (const p of pg.pageRows) {
        const dom = p.domain;
        if (st.groupBy === 'level' && p.level !== lastGroup) {
          const grpCount = pg.pageRows.filter((x) => x.level === p.level).length;
          rows.push('<tr class="dg-group-row"><td colspan="5">' + esc(p.level.toUpperCase()) + ' (' + grpCount + ')</td></tr>');
          lastGroup = p.level;
        }
        const levelCell = isAdmin
          ? '<select class="inline-sel" data-update-policy-level="' + esc(dom) + '">' +
            '<option value="confirm"' + (p.level === 'confirm' ? ' selected' : '') + '>Ask First (amber)</option>' +
            '<option value="autonomous"' + (p.level === 'autonomous' ? ' selected' : '') + '>Auto (green)</option>' +
            '<option value="blocked"' + (p.level === 'blocked' ? ' selected' : '') + '>Blocked (red)</option>' +
            '</select>'
          : '<span class="badge ' + (p.level === 'autonomous' ? 'ok' : p.level === 'blocked' ? 'err' : 'warn') + '">' + esc(p.level) + '</span>';

        rows.push('<tr>' +
          '<td class="' + (isAdmin ? 'td-chk' : 'td-chk-empty') + '">' + (isAdmin ? '<input type="checkbox" class="dg-chk" data-sel-policy="' + esc(dom) + '"' + (st.selected.has(dom) ? ' checked' : '') + ' />' : '') + '</td>' +
          '<td class="td-primary"><div class="cell-name"><code>' + esc(dom) + '</code></div></td>' +
          '<td data-label="Mode">' + levelCell + '</td>' +
          '<td data-label="Updated" title="' + esc(p.updatedAt || '') + '">' + esc(fmtLocalDateTime(p.updatedAt)) + '</td>' +
          '<td class="td-full"><div class="actions ui-card-actions">' +
          (!isAdmin ? '' : '<button type="button" class="danger sm" data-delete-policy="' + esc(dom) + '">Delete</button>') +
          '</div></td></tr>');
      }
      $('policies-tbody').innerHTML = rows.join('');

      document.querySelectorAll('[data-sel-policy]').forEach((chk) => {
        chk.addEventListener('change', () => {
          const dom = chk.dataset.selPolicy;
          if (chk.checked) st.selected.add(dom);
          else st.selected.delete(dom);
          renderPoliciesTable(latestData, true);
        });
      });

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
            setFormMsg('policy-form-msg', 'ok', '✓ Site rule for "' + dom + '" changed to ' + level + ' and synced.');
            showBanner('ok', 'Site rule for "' + dom + '" updated to ' + level + '.', 4000);
            await loadDashboard();
          } catch (err) {
            sel.disabled = false;
            setFormMsg('policy-form-msg', 'err', '' + err.message);
            showBanner('err', 'Error updating site rule: ' + err.message);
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
            setFormMsg('policy-form-msg', 'ok', '✓ Site rule for "' + dom + '" deleted.');
            showBanner('ok', 'Site rule for "' + dom + '" deleted and synced.', 4000);
            await loadDashboard();
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Delete';
            setFormMsg('policy-form-msg', 'err', '' + err.message);
            showBanner('err', 'Error deleting site rule: ' + err.message);
          }
        });
      });
    }

    let auditDebounce = null;

    async function loadAuditPage(skipToolbar = false) {
      const st = tableStates.audit;
      const offset = (st.page - 1) * st.pageSize;
      const qs = new URLSearchParams({
        limit: String(st.pageSize),
        offset: String(offset),
        sortBy: st.sortBy || 'ts',
        sortDir: st.sortDir || 'desc',
      });
      if (st.search.trim()) qs.set('search', st.search.trim());
      if (st.status) qs.set('status', st.status);
      if (st.role) qs.set('role', st.role);
      if (st.domain.trim()) qs.set('domain', st.domain.trim());
      if (st.lastMinutes) qs.set('lastMinutes', String(st.lastMinutes));

      try {
        const res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/audit?' + qs.toString());
        st.total = Number(res.total ?? (res.events || []).length);
        st.events = res.events || [];
      } catch {
        st.events = latestData?.audit || [];
        st.total = Number(latestData?.auditTotal ?? st.events.length);
      }

      if (!skipToolbar) {
        renderTableToolbar('audit-dg-controls', {
          state: st,
          placeholder: 'Search activity by actor, action, site, or detail…',
          pills: [
            { key: 'status', value: '', label: 'All' },
            { key: 'status', value: 'ok', label: 'OK' },
            { key: 'status', value: 'errors', label: 'Errors' },
          ],
          drawerFields: [
            { key: 'lastMinutes', label: 'Time Range', options: [{ value: '', label: 'Any time' }, { value: '15', label: 'Last 15 min' }, { value: '60', label: 'Last 1 hour' }, { value: '1440', label: 'Last 24 hours' }, { value: '10080', label: 'Last 7 days' }] },
            { key: 'role', label: 'Role', options: [{ value: '', label: 'Any' }, { value: 'owner', label: 'Owner' }, { value: 'admin', label: 'Admin' }, { value: 'operator', label: 'Operator' }, { value: 'viewer', label: 'Viewer' }, { value: 'browser', label: 'Browser' }] },
            { key: 'domain', label: 'Site', placeholder: 'e.g. flow.google.com' },
          ],
          sortOptions: [
            { value: 'ts', label: 'Time' },
            { value: 'actor_name', label: 'Actor' },
            { value: 'method', label: 'Action' },
            { value: 'domain', label: 'Site' },
            { value: 'status', label: 'Status' },
          ],
          onUpdate: (src) => {
            if (src === 'search' || src === 'filter') {
              clearTimeout(auditDebounce);
              auditDebounce = setTimeout(() => loadAuditPage(true), 180);
            } else {
              loadAuditPage(false);
            }
          },
          onExportCsv: () => {
            const csv = ['Time,Actor,Role,Action,Site,Status,Detail', ...st.events.map((ev) => [ev.ts, ev.actor_name, displayRole(ev.actor_role), ev.method, ev.domain || '', ev.status, ev.detail || ''].map(csvEscape).join(','))].join('\\n');
            downloadExport('workspace-activity.csv', csv, 'text/csv;charset=utf-8');
          },
          onExportJson: () => downloadExport('workspace-activity.json', JSON.stringify(st.events, null, 2), 'application/json;charset=utf-8'),
          onReset: () => {
            Object.assign(st, { search: '', status: '', role: '', domain: '', lastMinutes: '', sortBy: 'ts', sortDir: 'desc', page: 1 });
            loadAuditPage(false);
          },
        });
      }

      const totalPages = Math.max(1, Math.ceil(st.total / st.pageSize));
      const start = st.total === 0 ? 0 : (st.page - 1) * st.pageSize;
      const end = Math.min(st.total, start + st.events.length);
      renderPager('audit-dg-pager', {
        page: st.page,
        totalPages,
        start,
        end,
        total: st.total,
        totalUnfiltered: Number(latestData?.auditTotal ?? st.total),
        pageSize: st.pageSize,
        pageSizes: [10, 15, 25, 50, 100],
        onPage: (p) => { st.page = p; loadAuditPage(true); },
        onPageSize: (sz) => { st.pageSize = sz; st.page = 1; loadAuditPage(true); },
      });

      $('audit-tbody').innerHTML = st.events.map((ev) =>
        '<tr>' +
        '<td data-label="Time" title="' + esc(ev.ts || '') + '">' + esc(fmtLocalTime(ev.ts)) + '</td>' +
        '<td data-label="Actor">' + esc(ev.actor_name) + '</td>' +
        '<td data-label="Role">' + esc(displayRole(ev.actor_role)) + '</td>' +
        '<td data-label="Action"><code>' + esc(ev.method) + '</code></td>' +
        '<td data-label="Site">' + esc(ev.domain || '—') + '</td>' +
        '<td data-label="Status"><span class="badge ' + (ev.status === 'ok' ? 'ok' : 'err') + '">' + esc(ev.status) + '</span></td>' +
        '<td data-label="Detail">' + esc(ev.detail || '') + '</td>' +
        '</tr>'
      ).join('') || '<tr><td colspan="7" class="muted">No matching activity recorded.</td></tr>';
    }

    document.querySelectorAll('th[data-sort-table]').forEach((th) => {
      th.addEventListener('click', () => {
        const tbl = th.dataset.sortTable;
        const key = th.dataset.sortKey;
        const st = tableStates[tbl];
        if (!st) return;
        if (st.sortBy === key) st.sortDir = st.sortDir === 'desc' ? 'asc' : 'desc';
        else { st.sortBy = key; st.sortDir = 'asc'; }
        st.page = 1;
        if (tbl === 'access') renderAccessTable(latestData);
        else if (tbl === 'browsers') renderBrowsersTable(latestData);
        else if (tbl === 'policies') renderPoliciesTable(latestData);
        else if (tbl === 'audit') loadAuditPage(false);
      });
    });

    async function loadDashboard() {
      const data = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/overview');
      latestData = data;
      const role = displayRole(data.viewer?.role || 'viewer');

      document.body.classList.add('has-session');
      $('auth-card').classList.add('hidden');
      $('dash').classList.remove('hidden');
      $('logout-btn').classList.remove('hidden');
      $('top-refresh-btn')?.classList.remove('hidden');
      $('pop-ws-info')?.classList.remove('hidden');
      $('pop-logout-btn')?.classList.remove('hidden');
      $('mobile-bottom-nav')?.classList.remove('hidden');
      if (window.innerWidth <= 780 && !document.body.classList.contains('mobile-tabbed')) {
        setMobileSection('access');
      }
      const wsName = data.workspace?.name || 'Workspace';
      const wsIdStr = data.workspace?.id || workspaceId;
      $('ws-title').textContent = wsName + ' (' + wsIdStr + ')';
      $('ws-meta').textContent = 'Signed in as: ' + (data.viewer?.name || 'User') + ' · role: ' + role;
      if ($('pop-ws-name')) $('pop-ws-name').textContent = wsName;
      if ($('pop-ws-role')) $('pop-ws-role').textContent = role;
      if ($('pop-ws-meta')) $('pop-ws-meta').textContent = (data.viewer?.name || 'User') + ' · ' + wsIdStr;
      $('pop-ws-rename-btn')?.classList.toggle('hidden', !(role === 'owner' || role === 'admin'));
      rememberWorkspace(data.workspace?.id || workspaceId, data.workspace?.name || 'Workspace', sessionToken);

      applyPermissionsUI(data);
      renderAccessTable(data);
      renderBrowsersTable(data);
      renderPoliciesTable(data);
      await loadAuditPage(false);
    }

    $('copy-mcp-url-btn')?.addEventListener('click', (ev) => {
      copyText('${baseUrl}/mcp', ev.currentTarget, 'MCP URL');
    });
    $('pop-copy-mcp-btn')?.addEventListener('click', (ev) => {
      copyText('${baseUrl}/mcp', ev.currentTarget, 'MCP URL');
    });
    $('pop-logout-btn')?.addEventListener('click', () => {
      $('ui-menu-popover')?.classList.add('hidden');
      $('ui-menu-btn')?.setAttribute('aria-expanded', 'false');
      doLogout(false);
    });
    $('top-refresh-btn')?.addEventListener('click', () => $('refresh-btn')?.click());
    $('pop-ws-rename-btn')?.addEventListener('click', () => {
      const f = $('pop-ws-rename-form');
      if (!f) return;
      const show = f.classList.contains('hidden');
      f.classList.toggle('hidden', !show);
      if (show) {
        $('pop-ws-rename-input').value = latestData?.workspace?.name || '';
        $('pop-ws-rename-input').focus();
      }
    });
    $('pop-ws-rename-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = ($('pop-ws-rename-input')?.value || '').trim();
      if (!name) return;
      const btn = $('pop-ws-rename-save');
      btn.disabled = true;
      try {
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId), {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        });
        $('pop-ws-rename-form').classList.add('hidden');
        showBanner('ok', 'Workspace renamed to "' + name + '".', 3500);
        await loadDashboard();
      } catch (err) {
        showBanner('err', 'Could not rename workspace: ' + err.message);
      } finally {
        btn.disabled = false;
      }
    });

    $('ws-switcher')?.addEventListener('change', async (ev) => {
      const target = ev.target.value;
      if (target === '__add__') {
        doLogout(true);
        return;
      }
      const match = readSavedWorkspaces().find((w) => w.workspaceId === target);
      if (!match || !match.token) return;
      sessionToken = match.token;
      workspaceId = match.workspaceId;
      saveSession(sessionToken);
      try {
        await loadDashboard();
        showBanner('ok', 'Switched to workspace "' + match.workspaceName + '".', 3000);
      } catch (err) {
        showBanner('err', 'Could not switch workspace: ' + err.message);
      }
    });

    document.querySelectorAll('#mobile-bottom-nav button').forEach((btn) => {
      btn.addEventListener('click', () => setMobileSection(btn.dataset.mobileTab));
    });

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
        btn.textContent = 'Save';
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
        showTokenBanner('Workspace Created — Save Your Keys Now', res);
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
        $('auth-error').textContent = 'Invalid key format. Must start with abb_usr_ws_... or abb_agt_ws_...';
        return;
      }
      if (info.kind === 'ext') {
        $('auth-error').textContent = 'That is a browser token (abb_ext_...) meant for the Chrome/Brave extension. Use an Owner or Admin key here.';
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

    $('create-access-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setFormMsg('access-form-msg', '', '');
      const name = $('access-name').value.trim();
      const role = $('access-role').value;
      const domains = $('access-domains').value.split(',').map((s) => s.trim()).filter(Boolean);
      if (!name) { setFormMsg('access-form-msg', 'err', 'Enter a name for the access key.'); return; }
      const btn = $('create-access-btn');
      btn.disabled = true;
      btn.textContent = 'Creating…';
      try {
        let res;
        if (role === 'owner') {
          res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/members', {
            method: 'POST',
            body: JSON.stringify({ name, role: 'owner' }),
          });
        } else {
          res = await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/agents', {
            method: 'POST',
            body: JSON.stringify({ name, role, allowedDomains: domains }),
          });
        }
        const created = res.member || res.agent || { name, role };
        $('access-name').value = '';
        $('access-domains').value = '';
        setFormMsg('access-form-msg', 'ok', '✓ Access key "' + created.name + '" (' + displayRole(created.role) + ') created. Copy it from the green box above.');
        showTokenBanner('Access Key Generated (' + created.name + ' · ' + displayRole(created.role) + ')', res);
        showBanner('ok', 'Access key "' + created.name + '" created.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('access-form-msg', 'err', '' + err.message);
        showBanner('err', 'Could not create access key: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = '+ Add Access Key';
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
        setFormMsg('browser-form-msg', 'ok', '✓ Browser key "' + res.browser.name + '" created. Paste it into the extension.');
        showTokenBanner('Browser Key Generated (' + res.browser.name + ')', res);
        showBanner('ok', 'Browser "' + res.browser.name + '" ready to pair.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('browser-form-msg', 'err', '' + err.message);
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
      if (!dom) { setFormMsg('policy-form-msg', 'err', 'Enter a site (e.g. flow.google.com).'); return; }
      const btn = $('policy-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        await api('/api/v1/workspaces/' + encodeURIComponent(workspaceId) + '/policies', {
          method: 'PUT',
          body: JSON.stringify({ policies: { [dom]: { enabled: level !== 'blocked', level } } }),
        });
        $('policy-domain').value = '';
        setFormMsg('policy-form-msg', 'ok', '✓ Site rule for "' + dom + '" saved and synced.');
        showBanner('ok', 'Site rule for "' + dom + '" (' + level + ') saved and synced to connected browsers.', 5000);
        await loadDashboard();
      } catch (err) {
        setFormMsg('policy-form-msg', 'err', '' + err.message);
        showBanner('err', 'Could not save site rule: ' + err.message);
      } finally {
        btn.disabled = !currentPerms.isAdmin;
        btn.textContent = 'Save';
      }
    });

    // ==================== @agentmine/ui-shell Runtime: Theme, 6 Skins, Thumb-Arc Hand & Scroll-Chrome ====================
    const UI_PREFS_KEY = 'agentmine_ui_prefs_v1';
    const VALID_SKINS = ['x', 'tiktok', 'google', 'reddit', 'facebook', 'microsoft'];
    const VALID_THEMES = ['dark', 'light'];
    const VALID_HANDS = ['right', 'left'];
    let uiPrefs = { skin: 'x', theme: 'dark', hand: 'right' };
    try {
      const savedPrefs = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || '{}');
      if (VALID_SKINS.includes(savedPrefs.skin)) uiPrefs.skin = savedPrefs.skin;
      if (VALID_THEMES.includes(savedPrefs.theme)) uiPrefs.theme = savedPrefs.theme;
      if (VALID_HANDS.includes(savedPrefs.hand)) uiPrefs.hand = savedPrefs.hand;
    } catch {}

    let toastTimer = null;
    function showHandToast(msg) {
      const el = $('ui-hand-toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
    }

    function applyUiPrefs(save = true) {
      document.documentElement.setAttribute('data-skin', uiPrefs.skin);
      document.documentElement.setAttribute('data-theme', uiPrefs.theme);
      document.documentElement.setAttribute('data-hand', uiPrefs.hand);
      document.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('active', b.dataset.setTheme === uiPrefs.theme));
      document.querySelectorAll('[data-set-skin]').forEach((b) => b.classList.toggle('active', b.dataset.setSkin === uiPrefs.skin));
      document.querySelectorAll('[data-set-hand]').forEach((b) => b.classList.toggle('active', b.dataset.setHand === uiPrefs.hand));
      if (save) {
        try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs)); } catch {}
      }
    }
    applyUiPrefs(false);

    const uiPopover = $('ui-menu-popover');
    const uiMenuBtn = $('ui-menu-btn');
    uiMenuBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = uiPopover.classList.contains('hidden');
      uiPopover.classList.toggle('hidden', !willOpen);
      uiMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) document.body.classList.remove('ui-chrome-hidden');
    });
    document.addEventListener('click', (e) => {
      if (uiPopover && !uiPopover.classList.contains('hidden') && !uiPopover.contains(e.target) && e.target !== uiMenuBtn && !uiMenuBtn?.contains(e.target)) {
        uiPopover.classList.add('hidden');
        uiMenuBtn?.setAttribute('aria-expanded', 'false');
      }
    });
    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => { uiPrefs.theme = btn.dataset.setTheme; applyUiPrefs(true); });
    });
    document.querySelectorAll('[data-set-skin]').forEach((btn) => {
      btn.addEventListener('click', () => { uiPrefs.skin = btn.dataset.setSkin; applyUiPrefs(true); });
    });
    document.querySelectorAll('[data-set-hand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiPrefs.hand = btn.dataset.setHand;
        applyUiPrefs(true);
        showHandToast(uiPrefs.hand === 'left' ? 'Left-hand thumb arc' : 'Right-hand thumb arc');
      });
    });

    // Bottom-bar natural thumb-arc horizontal swipe (left <- / right ->)
    const bottomNavEl = $('mobile-bottom-nav');
    if (bottomNavEl) {
      let sx = 0, sy = 0, tracking = false;
      bottomNavEl.addEventListener('touchstart', (e) => {
        const t = e.touches?.[0];
        if (!t) return;
        sx = t.clientX; sy = t.clientY; tracking = true;
      }, { passive: true });
      bottomNavEl.addEventListener('touchend', (e) => {
        if (!tracking) return;
        tracking = false;
        const t = e.changedTouches?.[0];
        if (!t) return;
        const dx = t.clientX - sx;
        const dy = t.clientY - sy;
        if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          const nextHand = dx > 0 ? 'right' : 'left';
          if (uiPrefs.hand !== nextHand) {
            uiPrefs.hand = nextHand;
            applyUiPrefs(true);
            showHandToast(nextHand === 'left' ? 'Left-hand thumb arc' : 'Right-hand thumb arc');
          }
        }
      }, { passive: true });
    }

    // Scroll-aware auto-hiding chrome: scroll down hides top+bottom, scroll up reveals both
    (() => {
      let lastY = 0, accDown = 0, accUp = 0, hidden = false, ticking = false;
      const updateChrome = () => {
        ticking = false;
        const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
        const delta = y - lastY;
        lastY = y;
        const tag = document.activeElement?.tagName;
        const paused = (uiPopover && !uiPopover.classList.contains('hidden')) || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const atBottom = maxScroll > 60 && y >= maxScroll - 24;
        if (paused || y <= 48 || atBottom) {
          accDown = 0; accUp = 0; hidden = false;
        } else if (delta > 0) {
          accDown += delta; accUp = 0;
          if (accDown >= 28) hidden = true;
        } else if (delta < 0) {
          accUp += -delta; accDown = 0;
          if (accUp >= 16) hidden = false;
        }
        document.body.classList.toggle('ui-chrome-hidden', hidden);
      };
      window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(updateChrome); }
      }, { passive: true });
    })();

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
