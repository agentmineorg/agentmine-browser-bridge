/**
 * Single Unified Bridge UI HTML Shell (v3.2 — Unified OS File Explorer + Linux-Style Protected Tree)
 *
 * Powers Chrome Popup, Chrome Side Panel (?sidepanel=1), Full Tab (?tab=1),
 * and Web Dashboard (https://bridge.agentmine.org/console).
 *
 * Closed Vocabulary:
 *   Folder · Shared Folder · Shortcut · Rule · Site · AI Model · Access Key · Browser · Template · Activity · Health (dev only)
 */
import { SKIN_META, svgIcon } from '../../../agentmine-kit/packages/ui-shell/src/index.mjs';

const PRIMARY_TABS_BASE = [
  { id: 'folders', label: 'Explorer', icon: 'shield' },
  { id: 'assistant', label: 'Assistant', icon: 'code' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
];

const FOLDER_SUBTABS = [
  { id: 'rules', label: 'Files' },
  { id: 'sites', label: 'Sites' },
  { id: 'access', label: 'Access' },
  { id: 'browsers', label: 'Browsers' },
];

export function renderBridgeUiBody({ mode = 'web', version = '3.2.0', enableTelemetry = true } = {}) {
  const isExt = mode === 'extension';
  const skinButtons = SKIN_META
    .map((meta) => `<button type="button" class="seg-btn" data-set-skin="${meta.id}">${meta.label}</button>`)
    .join('\n        ');

  const primaryTabs = enableTelemetry
    ? [...PRIMARY_TABS_BASE, { id: 'health', label: 'Health', icon: 'sliders' }]
    : PRIMARY_TABS_BASE;

  const navButtons = primaryTabs
    .map(
      (t, idx) =>
        `<button type="button" data-mobile-tab="${t.id}" class="${idx === 0 ? 'active' : ''}">${svgIcon(t.icon, 16, 'ic')}<span>${t.label}</span></button>`
    )
    .join('\n    ');

  const subtabButtons = FOLDER_SUBTABS.map(
    (t, idx) => `<button type="button" data-folder-subtab="${t.id}" class="${idx === 0 ? 'active' : ''}">${t.label}</button>`
  ).join('\n    ');

  const healthSectionHtml = enableTelemetry
    ? `
      <!-- TAB 4: HEALTH (Modular Telemetry, Resource Monitor & Configurable Keepalive — stripped in CWS builds) -->
      <div class="stack console-section" data-mobile-section="health">
        <section class="card">
          <h2>
            <span class="h2-title">Resource Monitor</span>
            <span id="health-platform-badge" class="status-tag info">Detecting...</span>
          </h2>
          <div id="health-resources-grid" class="ag-kv-grid"></div>
        </section>

        <section class="card">
          <h2>
            <span class="h2-title">Background Keepalive &amp; Pings</span>
            <span id="health-keepalive-badge" class="status-tag ok">Low-RAM</span>
          </h2>
          <p id="health-keepalive-reason" class="muted small" style="margin-bottom:10px;"></p>
          <div class="v3-limits-grid">
            <label class="v3-field">
              <span class="muted small">Keepalive Mode</span>
              <select id="health-keepalive-mode">
                <option value="auto">Auto (Mobile Low-RAM · Desktop Always-On)</option>
                <option value="on_demand">On-Demand (Zero Background RAM / No Pings)</option>
                <option value="always_on">Always-On (Remote Control in Background)</option>
              </select>
            </label>
            <label class="v3-field">
              <span class="muted small">Ping Interval (Always-On)</span>
              <select id="health-ping-interval">
                <option value="25">Every 25s (Default)</option>
                <option value="45">Every 45s (Balanced)</option>
                <option value="60">Every 60s (Light)</option>
                <option value="0">Off (No Heartbeat Timer)</option>
              </select>
            </label>
          </div>
          <div class="row" style="gap:8px;margin-top:10px;">
            <button type="button" id="health-save-keepalive-btn" class="primary sm">Apply Keepalive</button>
            <button type="button" id="health-refresh-btn" class="sm">Refresh Metrics</button>
          </div>
        </section>

        <section class="card">
          <h2>
            <span class="h2-title">Errors &amp; UX Friction</span>
            <span id="health-events-count" class="status-tag">0</span>
          </h2>
          <p class="muted small" style="margin-bottom:8px;">Captures runtime errors, tab evictions, rage clicks, dead clicks, and slow flows (zero secrets/PII).</p>
          <div class="row" style="gap:6px;margin-bottom:10px;flex-wrap:wrap;">
            <button type="button" id="health-flush-btn" class="primary sm">Send to Auto-Repair</button>
            <button type="button" id="health-export-btn" class="sm">Export JSON</button>
            <button type="button" id="health-clear-btn" class="sm danger">Clear</button>
          </div>
          <div id="health-events-list" class="stack"></div>
          <div id="health-events-pager" class="pager-row"></div>
        </section>
      </div>`
    : '';

  return `
  <header class="top ui-top-bar" id="top-bar">
    <div class="top-left">
      <h1 class="brand-title" id="brand-title">Browser Bridge</h1>
    </div>
    <div class="top-right">
      <button type="button" id="v3-pause-all-btn" class="sm hidden" title="Pause or resume all rules">Pause All</button>
      <button type="button" id="top-refresh-btn" class="icon-trigger hidden" aria-label="Refresh" title="Refresh">${svgIcon('refresh', 16, 'ic')}</button>
      ${isExt ? `<button type="button" id="popout-btn" class="icon-trigger" aria-label="Open in new tab" title="Open in new tab">${svgIcon('ext', 16, 'ic')}</button>` : ''}
      <button type="button" id="ui-menu-btn" class="icon-trigger" aria-expanded="false" aria-controls="ui-menu-popover" aria-label="Settings and appearance" title="Settings &amp; Appearance">${svgIcon('sliders', 17, 'ic')}</button>
    </div>
  </header>

  <div id="ui-menu-popover" class="ui-popover hidden" role="dialog" aria-label="Settings and appearance">
    <div id="pop-account-sec" class="pop-sec">
      <div class="pop-label"><span>Account &amp; Sync</span></div>
      <div id="pop-account-signedin" class="hidden">
        <div id="pop-account-name" class="pop-user-name"></div>
        <div id="pop-account-email" class="muted small" style="word-break:break-all;"></div>
        <div id="pop-sync-space-wrap" class="hidden" style="margin-top:8px;">
          <label class="v3-field">
            <span class="muted small">Cloud Vault</span>
            <select id="folder-switcher" aria-label="Switch cloud vault"></select>
          </label>
        </div>
        <div class="pop-actions" style="margin-top:6px;">
          <button type="button" id="pop-account-manage-btn" class="sm">${svgIcon('ext', 13, 'ic')} Account</button>
          <button type="button" id="pop-account-logout-btn" class="sm danger">${svgIcon('logout', 13, 'ic')} Sign Out</button>
        </div>
      </div>
      <div id="pop-account-signedout">
        <button type="button" id="pop-account-signin-btn" class="primary sm" style="width:100%;">${svgIcon('shield', 13, 'ic')} Sign In</button>
        <button type="button" id="pop-disconnect-btn" class="sm danger hidden" style="width:100%;margin-top:6px;">${svgIcon('logout', 13, 'ic')} Sign Out</button>
      </div>
      <div class="pop-divider"></div>
    </div>
    ${isExt ? `
    <div id="pop-mode-sec" class="pop-sec">
      <div class="pop-label"><span>Connection Mode</span><span id="pop-mode-badge" class="status-tag">Cloud</span></div>
      <div class="seg-row">
        <button type="button" class="seg-btn" data-set-mode="cloud">${svgIcon('globe', 13, 'ic')} Cloud</button>
        <button type="button" class="seg-btn" data-set-mode="local">${svgIcon('shield', 13, 'ic')} Local</button>
      </div>
      <div class="pop-divider"></div>
    </div>` : ''}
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
        ${skinButtons}
      </div>
    </div>
    <div class="pop-sec">
      <div class="pop-label"><span>One-Handed Arc</span><span class="small muted">or swipe bar</span></div>
      <div class="seg-row">
        <button type="button" class="seg-btn" data-set-hand="left">${svgIcon('handLeft', 14, 'ic')} Left</button>
        <button type="button" class="seg-btn" data-set-hand="right">${svgIcon('handRight', 14, 'ic')} Right</button>
      </div>
    </div>
    <div class="pop-sec" style="padding-top:4px;">
      <div class="pop-divider" style="margin-bottom:8px;"></div>
      <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <span id="ext-version-badge" class="muted small">Bridge v${version}</span>
        <div class="row" style="gap:6px;flex-wrap:wrap;">
          ${isExt ? `<button type="button" id="pop-fulltab-btn" class="sm">${svgIcon('ext', 12, 'ic')} Full Tab</button>` : ''}
          ${isExt ? `<button type="button" id="sidepanel-btn" class="sm hidden">Side Panel</button>` : ''}
          ${isExt ? `<button type="button" id="cloud-console-btn" class="sm">${svgIcon('ext', 12, 'ic')} Web</button>` : `<span class="muted small">File Explorer</span>`}
        </div>
      </div>
    </div>
  </div>
  <div id="ui-hand-toast" class="ui-hand-toast" role="status" aria-live="polite"></div>

  <main class="wrap">
    <div id="status-banner" class="status-banner hidden" role="alert" aria-live="polite">
      <span id="status-banner-text"></span>
      <button type="button" id="status-banner-close" class="sm" aria-label="Dismiss">${svgIcon('x', 13, 'ic')}</button>
    </div>

    ${isExt ? `
    <section id="approvals-section" class="card card-warn hidden">
      <h2><span>1-Click Confirmations</span><span id="approvals-count" class="status-tag warn">0</span></h2>
      <div id="approvals-list" class="stack"></div>
    </section>
    <section id="human-section" class="card card-info hidden">
      <h2><span>Human Step Needed</span><span id="human-count" class="status-tag info">0</span></h2>
      <div id="human-list" class="stack"></div>
    </section>` : ''}

    <!-- CALM 1-CTA FRONT DOOR & CLOUD SYNC VAULT MANAGER -->
    <section id="auth-card" class="card hidden">
      <h2>
        <span class="h2-title" id="auth-card-title"><span id="auth-card-title-text">Sign In to Browser Bridge</span></span>
        <button type="button" id="auth-cancel-btn" class="sm hidden">Back to Explorer</button>
      </h2>

      <div id="account-signin-box" class="stack" style="gap:10px;">
        <p class="muted small">Sign in once to sync your Folders, Rules, Sites, AI Models, and Browsers across Web and the Extension.</p>
        <button type="button" id="account-signin-btn" class="primary" style="width:100%;padding:11px 14px;font-size:13.5px;">Continue with Google</button>
        <button type="button" id="account-passkey-btn" style="width:100%;padding:10px 14px;">Sign in with Passkey</button>
        <div class="or-sep"><span>or email code</span></div>
        <form id="inline-email-form" class="stack" style="gap:8px;">
          <input id="inline-email-input" type="email" placeholder="you@domain.com" required autocomplete="email" />
          <button type="submit" id="inline-email-btn" style="width:100%;">Send Sign-In Code</button>
        </form>
        <form id="inline-code-form" class="stack hidden" style="gap:8px;">
          <div id="inline-code-hint" class="muted small"></div>
          <input id="inline-code-input" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6-digit code" required autocomplete="one-time-code" class="code-input" />
          <button type="submit" id="inline-code-btn" class="primary" style="width:100%;">Verify &amp; Sign In</button>
          <button type="button" id="inline-code-back-btn" class="sm" style="width:100%;">Use a different email</button>
        </form>
      </div>

      <div id="account-signedin-box" class="stack hidden" style="gap:10px;">
        <div class="user-pill-row">
          <div style="min-width:0;flex:1;">
            <div id="account-signedin-name" style="font-weight:700;font-size:13.5px;"></div>
            <div id="account-signedin-email" class="muted small"></div>
          </div>
          <span class="status-tag ok">Signed in</span>
        </div>
        <form id="create-folder-root-form" class="card surface2-card">
          <h2><span class="h2-title">Create Cloud Vault</span></h2>
          <div class="v3-limits-grid" style="margin-bottom:10px;">
            <input id="new-root-folder-name" placeholder="Vault name (e.g. Personal, Agency)" required autocomplete="off" />
            <input id="new-root-owner-name" placeholder="Your name (optional)" autocomplete="name" />
          </div>
          <button type="submit" id="create-root-folder-btn" class="primary" style="width:100%;">Create Vault</button>
        </form>
        <section id="root-folders-section" class="card surface2-card">
          <h2><span class="h2-title">Your Cloud Vaults</span><span id="root-folders-count" class="status-tag">0</span></h2>
          <div id="root-folders-list" class="stack"></div>
          <div id="root-folders-pager" class="pager-row"></div>
        </section>
      </div>

      <details id="advanced-auth-details" class="adv-details">
        <summary class="muted small" id="advanced-auth-summary">Advanced: Join via Access Key or Local Mode</summary>
        <div class="stack" style="margin-top:10px;">
          <form id="login-form" class="card surface2-card">
            <h2><span class="h2-title">Join via Access Key</span></h2>
            <div id="saved-folders-section" class="hidden" style="margin-bottom:8px;">
              <div class="muted small" style="margin-bottom:6px;font-weight:600;">Saved on This Browser</div>
              <div id="saved-folders-list" class="row" style="flex-wrap:wrap;gap:6px;"></div>
            </div>
            <input id="login-token" type="password" placeholder="Paste Access Key (abb_usr_... or abb_ext_...)" required autocomplete="off" style="margin-bottom:8px;" />
            <button type="submit" id="login-btn" class="primary" style="width:100%;">Connect</button>
          </form>
          ${isExt ? `
          <div id="local-only-row" class="card surface2-card">
            <h2><span class="h2-title">Local Mode</span></h2>
            <p class="muted small" style="margin-bottom:10px;">Keep Folders &amp; Rules offline on this browser. Switch to Cloud anytime.</p>
            <button type="button" id="local-only-btn" class="primary" style="width:100%;">Use Local Mode</button>
          </div>` : ''}
        </div>
      </details>
      <p id="auth-error" class="muted small" style="color:var(--danger);margin-top:8px;"></p>
    </section>

    <section id="new-token-banner" class="card hidden" style="border-color:var(--ok);">
      <h2>
        <span class="h2-title"><span id="new-token-title">Access Key Created (shown once)</span></span>
        <button type="button" id="close-token-banner-btn" class="sm">Hide</button>
      </h2>
      <div id="new-token-quick" class="stack"></div>
    </section>

    <!-- MAIN DASHBOARD -->
    <div id="dash" class="stack ${isExt ? '' : 'hidden'}">
      ${isExt ? `
      <section id="local-mode-banner" class="card surface2-card hidden">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="min-width:0;flex:1;">
            <div class="row" style="gap:6px;align-items:center;">
              <strong style="font-size:12.5px;">Local Mode</strong>
              <span class="status-tag">Offline · Low-RAM</span>
            </div>
            <div class="muted small">Folders &amp; Rules stay on this browser. Switch to Cloud anytime.</div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" id="local-mode-exit-btn" class="sm">Join Key</button>
            <button type="button" id="local-mode-signin-btn" class="primary sm">Sign In</button>
          </div>
        </div>
      </section>` : ''}

      <section id="guest-folder-banner" class="card surface2-card hidden" style="border-color:var(--warn);">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="min-width:0;flex:1;">
            <div class="row" style="gap:6px;align-items:center;">
              <strong style="font-size:12.5px;">Guest Session</strong>
              <span class="status-tag warn">Not Saved to Account</span>
            </div>
            <div class="muted small">Stored only in this browser. Sign in to save permanently.</div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" id="guest-copy-key-btn" class="sm">Copy Key</button>
            <button type="button" id="guest-claim-signin-btn" class="primary sm">Sign in &amp; Save</button>
          </div>
        </div>
      </section>

      <!-- CONTEXTUAL SUB-TAB BAR (docked above bottom nav on mobile, inline on desktop) -->
      <nav id="folders-subtab-bar" class="ui-subtab-bar" aria-label="Explorer sections">
        ${subtabButtons}
      </nav>

      <!-- TAB 1: UNIFIED OS FILE EXPLORER (Files · Sites · Access · Browsers) -->
      <div class="stack console-section mobile-active" data-mobile-section="folders">

        <!-- SUB-VIEW 1: OS FILE EXPLORER (Single Unified Tree + Smart Lenses) -->
        <div class="stack folder-subview active" data-folder-subview="rules">
          <section class="card explorer-card">
            <div class="exp-top-row">
              <div id="exp-breadcrumbs" class="exp-breadcrumbs" aria-label="Folder path"></div>
              <button type="button" id="exp-tidy-btn" class="sm" title="Layer-1 ($0) Auto-Organizer">Tidy</button>
            </div>

            <div class="v3-view-bar" role="tablist" aria-label="Explorer views">
              <button type="button" class="sm active" data-v3-view="by_folder">Explorer</button>
              <button type="button" class="sm" data-v3-view="by_site">By Site</button>
              <button type="button" class="sm" data-v3-view="by_app">By App</button>
              <button type="button" class="sm" data-v3-view="by_browser">By Browser</button>
              <button type="button" class="sm" data-v3-view="active">Active</button>
            </div>

            <!-- Context-Aware + Add Toolbar (always creates INSIDE current folder!) -->
            <div id="exp-add-bar" class="exp-add-bar">
              <button type="button" class="sm primary" data-open-composer="rule">+ Rule</button>
              <button type="button" class="sm" data-open-composer="folder">+ Folder</button>
              <button type="button" class="sm" data-open-composer="site">+ Site</button>
              <button type="button" class="sm" data-open-composer="ai">+ AI Model</button>
              <button type="button" class="sm" data-open-composer="shortcut">+ Shortcut</button>
              <button type="button" class="sm" data-open-composer="templates">Templates</button>
            </div>

            <!-- Auto-Organizer Audit Drawer (hidden until Tidy tapped) -->
            <div id="exp-tidy-panel" class="exp-composer hidden"></div>

            <!-- Inline Context-Aware Composer Slot (Rule / Folder / Site / AI Model / Shortcut / Templates) -->
            <div id="exp-composer-slot" class="exp-composer hidden"></div>

            <!-- Main Explorer Contents (Subfolders, Rules, Sites, AI Models, Shortcuts, Members) -->
            <div id="v3-graph-list" class="stack"></div>
          </section>
        </div>

        <!-- SUB-VIEW 2: SITES -->
        <div class="stack folder-subview" data-folder-subview="sites">
          ${isExt ? `
          <section class="card">
            <h2><span class="h2-title">Current Site</span><span id="cur-tab-badge" class="status-tag">Inactive</span></h2>
            <div class="ag-kv-grid" style="margin-bottom:10px;">
              <div class="ag-kv-item"><span class="ag-kv-label">Domain</span><span id="cur-domain" class="ag-kv-val">—</span></div>
              <div class="ag-kv-item"><span class="ag-kv-label">Status</span><span id="cur-tab-status" class="ag-kv-val">Default-deny</span></div>
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap;">
              <button type="button" id="cur-allow-confirm-btn" class="primary sm">Ask First</button>
              <button type="button" id="cur-allow-auto-btn" class="sm ok-btn">Auto</button>
              <button type="button" id="cur-block-btn" class="sm danger">Block</button>
            </div>
          </section>` : ''}
          <section class="card">
            <h2><span class="h2-title">Allowed Sites</span><span id="sites-count" class="status-tag">0</span></h2>
            <form id="add-site-form" class="row" style="gap:6px;margin-bottom:10px;flex-wrap:wrap;">
              <input id="site-domain-input" placeholder="e.g. business.facebook.com" required style="flex:1;min-width:160px;" autocomplete="off" />
              <select id="site-level-select" style="width:auto;">
                <option value="confirm">Ask First</option>
                <option value="autonomous">Auto</option>
                <option value="blocked">Blocked</option>
              </select>
              <button type="submit" class="primary sm">Add Site</button>
            </form>
            <input id="sites-search" type="search" placeholder="Search sites..." style="margin-bottom:8px;" />
            <div id="sites-list" class="stack"></div>
            <div id="sites-pager" class="pager-row"></div>
          </section>
        </div>

        <!-- SUB-VIEW 3: ACCESS (Keys, Direct RPC & OAuth 2.1 MCP) -->
        <div class="stack folder-subview" data-folder-subview="access">
          <section class="card">
            <h2><span class="h2-title">Connect AI Clients</span><span class="status-tag ok">OAuth 2.1 · RPC</span></h2>
            <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <button type="button" id="copy-mcp-url-btn" class="sm">Copy MCP URL</button>
              <button type="button" id="copy-rpc-url-btn" class="sm">Copy Direct RPC URL</button>
            </div>
            <p class="muted small">Use OAuth 2.1 on <code>/mcp</code> (Claude / ChatGPT) or Direct HTTP RPC with any Access Key below.</p>
          </section>
          <section class="card">
            <h2><span class="h2-title">Access Keys</span><span id="access-count" class="status-tag">0</span></h2>
            <div id="access-local-cta" class="row hidden" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="muted small">Sign in to Cloud Sync to issue remote MCP / Direct RPC Access Keys.</span>
              <button type="button" class="primary sm" data-open-signin="1">Sign In</button>
            </div>
            <form id="add-agent-form" class="v3-limits-grid" style="margin-bottom:10px;">
              <input id="agent-name-input" placeholder="Key name (e.g. Content Scheduler)" required autocomplete="off" />
              <select id="agent-role-select">
                <option value="analyst">Viewer (Read Only)</option>
                <option value="drafter">Drafter (Forms only)</option>
                <option value="operator" selected>Operator (Automate)</option>
                <option value="publisher">Publisher (1-Click Publish)</option>
              </select>
              <button type="submit" class="primary sm">Create Key</button>
            </form>
            <div id="access-list" class="stack"></div>
            <div id="access-pager" class="pager-row"></div>
          </section>
        </div>

        <!-- SUB-VIEW 4: BROWSERS -->
        <div class="stack folder-subview" data-folder-subview="browsers">
          <section class="card">
            <h2><span class="h2-title">Connected Browsers</span><span id="browsers-count" class="status-tag">0</span></h2>
            <div id="browsers-local-cta" class="row hidden" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="muted small">Local Mode active — sign in to sync &amp; pair multiple browsers.</span>
              <button type="button" class="primary sm" data-open-signin="1">Sign In</button>
            </div>
            <form id="add-browser-form" class="row" style="gap:6px;margin-bottom:10px;">
              <input id="browser-name-input" placeholder="Browser name (e.g. Android Quetta)" required style="flex:1;" autocomplete="off" />
              <button type="submit" class="primary sm">Pair Browser</button>
            </form>
            <div id="browsers-list" class="stack"></div>
            <div id="browsers-pager" class="pager-row"></div>
          </section>
        </div>
      </div>

      <!-- TAB 2: ASSISTANT (Lazy-loaded JS chunk on first open!) -->
      <div class="stack console-section" data-mobile-section="assistant">
        <section class="card">
          <h2><span class="h2-title">Built-in Assistant</span><span class="status-tag ok">Direct HTTP</span></h2>
          <p class="muted small" style="margin-bottom:10px;">Runs against your Folder's AI Models (inheriting from /ai automatically: L1 Script → L2 Decision → L3 LLM).</p>
          <div class="v3-limits-grid" style="margin-bottom:10px;">
            <label class="v3-field"><span class="muted small">Active Folder</span><select id="v3-asst-folder"></select></label>
            <div class="v3-field">
              <span class="muted small">Local Media Folder</span>
              <button type="button" id="v3-pick-folder-btn" class="sm">Choose Video Folder</button>
              <input id="v3-folder-file-input" type="file" webkitdirectory multiple class="hidden" />
            </div>
          </div>
          <div id="v3-asst-provider-chain" class="v3-chain-box"></div>
          <div id="v3-picked-files-list" class="v3-files-box"></div>

          <div class="v3-live-controls">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:12.5px;">Live Execution Controls</strong>
              <label class="check-row"><input type="checkbox" id="v3-asst-readonly-chk" /> Read-Only Clamp</label>
            </div>
            <div class="v3-limits-grid" style="margin-top:8px;">
              <label class="v3-field">
                <span class="muted small">Hot-Swap Layer</span>
                <select id="v3-asst-layer-override">
                  <option value="">Folder Default</option>
                  <option value="L1">L1 Script ($0)</option>
                  <option value="L2">L2 Decision</option>
                  <option value="L3">L3 LLM</option>
                </select>
              </label>
              <label class="v3-field">
                <span class="muted small">Hot-Swap AI Model</span>
                <select id="v3-asst-key-override"><option value="">Folder Default</option></select>
              </label>
            </div>
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap;">
              <label class="check-row"><input type="checkbox" id="v3-asst-save-future" /> Save for future runs</label>
              <button type="button" id="v3-asst-apply-engine-btn" class="sm">Switch Live</button>
            </div>
          </div>

          <div id="v3-asst-log" class="v3-asst-log"></div>
          <form id="v3-asst-form" class="stack" style="gap:8px;margin-top:10px;">
            <textarea id="v3-asst-prompt" rows="2" placeholder="Ask Assistant (e.g. Inspect my Facebook schedule and draft my videos)..."></textarea>
            <div class="row" style="justify-content:space-between;gap:8px;">
              <button type="button" id="v3-asst-fb-quick-btn" class="sm">Facebook Schedule Preset</button>
              <button type="submit" id="v3-asst-run-btn" class="primary">Run Assistant</button>
            </div>
          </form>
        </section>
      </div>

      <!-- TAB 3: ACTIVITY (Bounded 6/page Audit Log) -->
      <div class="stack console-section" data-mobile-section="activity">
        <section class="card">
          <h2><span class="h2-title">Activity Log</span><span id="audit-count" class="status-tag">0</span></h2>
          <input id="audit-search" type="search" placeholder="Search activity..." style="margin-bottom:8px;" />
          <div id="audit-list" class="stack"></div>
          <div id="audit-pager" class="pager-row"></div>
        </section>
      </div>
      ${healthSectionHtml}
    </div>
  </main>

  <nav id="mobile-bottom-nav" class="ui-bottom-nav" aria-label="Primary navigation">
    ${navButtons}
  </nav>
`;
}
