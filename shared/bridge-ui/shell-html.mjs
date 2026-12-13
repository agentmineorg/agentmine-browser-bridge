/**
 * Single Unified Bridge UI HTML Shell (v3.1 — 100% Folder-First, Zero Workspace Bloat)
 *
 * Powers Chrome Popup, Chrome Side Panel (?sidepanel=1), Full Tab (?tab=1),
 * and Web Dashboard (https://bridge.agentmine.org/console).
 *
 * Closed Vocabulary:
 *   Folder · Shared Folder · Link · Rule · Template · Key · Activity · Health (dev/telemetry builds only)
 */
import { SKIN_META, svgIcon } from '../../../agentmine-kit/packages/ui-shell/src/index.mjs';

const PRIMARY_TABS_BASE = [
  { id: 'folders', label: 'Folders', icon: 'shield' },
  { id: 'assistant', label: 'Assistant', icon: 'code' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
];

const FOLDER_SUBTABS = [
  { id: 'rules', label: 'Rules' },
  { id: 'sites', label: 'Sites' },
  { id: 'access', label: 'Access' },
  { id: 'browsers', label: 'Browsers' },
];

export function renderBridgeUiBody({ mode = 'web', version = '3.1.0', enableTelemetry = true } = {}) {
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
            <span id="health-platform-badge" class="badge info">Detecting...</span>
          </h2>
          <div id="health-resources-grid" class="ag-kv-grid"></div>
        </section>

        <section class="card">
          <h2>
            <span class="h2-title">Background Keepalive &amp; Pings</span>
            <span id="health-keepalive-badge" class="badge ok">Low-RAM</span>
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
            <span id="health-events-count" class="badge">0</span>
          </h2>
          <p class="muted small" style="margin-bottom:8px;">Captures runtime errors, tab evictions, rage clicks, dead clicks, and slow flows (zero secrets/PII). Send to Auto-Repair or download JSON.</p>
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
      <select id="folder-switcher" class="folder-switcher hidden" aria-label="Switch shared folder"></select>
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
      <div class="pop-label"><span>Account</span></div>
      <div id="pop-account-signedin" class="hidden">
        <div id="pop-account-name" class="pop-user-name"></div>
        <div id="pop-account-email" class="muted small" style="word-break:break-all;"></div>
        <div class="pop-actions" style="margin-top:6px;">
          <button type="button" id="pop-account-manage-btn" class="sm">${svgIcon('ext', 13, 'ic')} Manage Account</button>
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
      <div class="pop-label"><span>Connection Mode</span><span id="pop-mode-badge" class="badge">Cloud</span></div>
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
        <div class="row" style="gap:6px;">
          ${isExt ? `<button type="button" id="sidepanel-btn" class="sm hidden">Side Panel</button>` : ''}
          ${isExt ? `<button type="button" id="cloud-console-btn" class="sm">${svgIcon('ext', 12, 'ic')} Web Dashboard</button>` : `<span class="muted small">Folder Graph</span>`}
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
      <h2><span>1-Click Confirmations</span><span id="approvals-count" class="badge warn">0</span></h2>
      <div id="approvals-list" class="stack"></div>
    </section>
    <section id="human-section" class="card card-info hidden">
      <h2><span>Human Step Needed</span><span id="human-count" class="badge info">0</span></h2>
      <div id="human-list" class="stack"></div>
    </section>` : ''}

    <!-- CALM 1-CTA FRONT DOOR & TOP-LEVEL SHARED FOLDER MANAGER -->
    <section id="auth-card" class="card hidden">
      <h2>
        <span class="h2-title" id="auth-card-title"><span id="auth-card-title-text">Sign In to Browser Bridge</span></span>
        <button type="button" id="auth-cancel-btn" class="sm hidden">Back to Folders</button>
      </h2>

      <div id="account-signin-box" class="stack" style="gap:10px;">
        <p class="muted small">Sign in once to sync your Folders, Rules, Sites, and Browsers across Web and the Extension.</p>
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
          <span class="badge ok">Signed in</span>
        </div>
        <form id="create-folder-root-form" class="card surface2-card">
          <h2><span class="h2-title">Create Shared Folder</span></h2>
          <div class="v3-limits-grid" style="margin-bottom:10px;">
            <input id="new-root-folder-name" placeholder="Folder name (e.g. Personal, Client Team)" required autocomplete="off" />
            <input id="new-root-owner-name" placeholder="Your name (optional)" autocomplete="name" />
          </div>
          <button type="submit" id="create-root-folder-btn" class="primary" style="width:100%;">Create Folder</button>
        </form>
        <section id="root-folders-section" class="card surface2-card">
          <h2><span class="h2-title">Your Top-Level Folders</span><span id="root-folders-count" class="badge">0</span></h2>
          <div id="root-folders-list" class="stack"></div>
          <div id="root-folders-pager" class="pager-row"></div>
        </section>
      </div>

      <details id="advanced-auth-details" class="adv-details">
        <summary class="muted small" id="advanced-auth-summary">Advanced: Join Folder or Local Mode</summary>
        <div class="stack" style="margin-top:10px;">
          <form id="login-form" class="card surface2-card">
            <h2><span class="h2-title">Join Folder</span></h2>
            <div id="saved-folders-section" class="hidden" style="margin-bottom:8px;">
              <div class="muted small" style="margin-bottom:6px;font-weight:600;">Saved on This Browser</div>
              <div id="saved-folders-list" class="row" style="flex-wrap:wrap;gap:6px;"></div>
            </div>
            <input id="login-token" type="password" placeholder="Paste Folder Access Key (abb_usr_... or abb_ext_...)" required autocomplete="off" style="margin-bottom:8px;" />
            <button type="submit" id="login-btn" class="primary" style="width:100%;">Join Folder</button>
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
              <span class="badge">Offline · Low-RAM</span>
            </div>
            <div class="muted small">Folders &amp; Rules stay on this browser. Switch to Cloud anytime.</div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" id="local-mode-exit-btn" class="sm">Join Folder</button>
            <button type="button" id="local-mode-signin-btn" class="primary sm">Sign In</button>
          </div>
        </div>
      </section>` : ''}

      <section id="guest-folder-banner" class="card surface2-card hidden" style="border-color:var(--warn);">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="min-width:0;flex:1;">
            <div class="row" style="gap:6px;align-items:center;">
              <strong style="font-size:12.5px;">Guest Folder</strong>
              <span class="badge warn">Not Saved to Account</span>
            </div>
            <div class="muted small">Stored only in this browser. Sign in to save permanently.</div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" id="guest-copy-key-btn" class="sm">Copy Key</button>
            <button type="button" id="guest-claim-signin-btn" class="primary sm">Sign in &amp; Save</button>
          </div>
        </div>
      </section>

      <!-- CONTEXTUAL SUB-TAB BAR FOR FOLDERS (docked above bottom nav on mobile, inline on desktop) -->
      <nav id="folders-subtab-bar" class="ui-subtab-bar" aria-label="Folder views">
        ${subtabButtons}
      </nav>

      <!-- TAB 1: FOLDERS (Rules · Sites · Access · Browsers) -->
      <div class="stack console-section mobile-active" data-mobile-section="folders">

        <!-- SUB-VIEW 1: RULES & FOLDERS GRAPH -->
        <div class="stack folder-subview active" data-folder-subview="rules">
          <section id="v3-template-suggest" class="card hidden"></section>

          <section class="card">
            <h2>
              <span class="h2-title">New Permission Rule</span>
              <span class="badge info">Sentence</span>
            </h2>
            <form id="v3-sentence-form" class="v3-sentence-box">
              <div class="v3-sentence-flow">
                <select id="v3-rule-actor" class="v3-chip-sel" aria-label="Who">
                  <option value="assistant">Assistant</option>
                  <option value="claude">Claude (OAuth / MCP)</option>
                  <option value="chatgpt">ChatGPT (OAuth / MCP)</option>
                  <option value="antigravity">Antigravity Agent</option>
                  <option value="custom_app">Paired Web App</option>
                </select>
                <span class="v3-word">can</span>
                <select id="v3-rule-action" class="v3-chip-sel" aria-label="Action">
                  <option value="read:auto">Read only</option>
                  <option value="draft:ask" selected>Draft · Ask first</option>
                  <option value="act:ask">Click &amp; Automate · Ask first</option>
                  <option value="publish:ask">Schedule &amp; Publish · Ask first</option>
                  <option value="act:auto">Click &amp; Automate · Auto</option>
                </select>
                <span class="v3-word">on</span>
                <input id="v3-rule-domain" class="v3-chip-input" placeholder="business.facebook.com" autocomplete="off" />
                <button type="submit" id="v3-rule-save-btn" class="primary">Allow</button>
              </div>
              <details class="v3-more-limits">
                <summary class="muted small">More limits (Folder, Link Sites Folder, Engine Layer, Expiry)</summary>
                <div class="v3-limits-grid">
                  <label class="v3-field">
                    <span class="muted small">Save in Folder</span>
                    <select id="v3-rule-folder"></select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Or Link Sites Folder</span>
                    <select id="v3-rule-site-folder"><option value="">Direct site domain</option></select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Engine Layer</span>
                    <select id="v3-rule-layer">
                      <option value="">Folder Default (L1 -> L2 -> L3)</option>
                      <option value="L1">L1 Script ($0 · instant)</option>
                      <option value="L2">L2 Decision (non-autoregressive)</option>
                      <option value="L3">L3 LLM (autoregressive)</option>
                    </select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Auto-Expire</span>
                    <select id="v3-rule-ttl">
                      <option value="0">No expiry</option>
                      <option value="1">1 hour</option>
                      <option value="24">24 hours</option>
                      <option value="168">7 days</option>
                    </select>
                  </label>
                </div>
              </details>
            </form>
          </section>

          <section class="card">
            <h2>
              <span class="h2-title">Folders &amp; Smart Views</span>
              <span id="v3-folders-count" class="badge">1</span>
            </h2>
            <div class="v3-view-bar" role="tablist" aria-label="Smart views">
              <button type="button" class="sm active" data-v3-view="by_folder">By Folder</button>
              <button type="button" class="sm" data-v3-view="by_site">By Site</button>
              <button type="button" class="sm" data-v3-view="by_app">By App</button>
              <button type="button" class="sm" data-v3-view="by_browser">By Browser</button>
              <button type="button" class="sm" data-v3-view="active">Active</button>
            </div>
            <div id="v3-graph-list" class="stack"></div>

            <div class="v3-quick-drawers">
              <details class="v3-drawer">
                <summary>+ New Folder</summary>
                <form id="v3-folder-form" class="v3-drawer-body">
                  <div class="v3-limits-grid">
                    <input id="v3-folder-name" placeholder="Folder name (e.g. Weekly Content)" required autocomplete="off" />
                    <label class="check-row"><input type="checkbox" id="v3-folder-shared" /> Shared Folder (Team)</label>
                  </div>
                  <button type="submit" class="primary sm">Create Folder</button>
                </form>
              </details>
              <details class="v3-drawer">
                <summary>+ Add Provider Key (Inherited)</summary>
                <form id="v3-key-form" class="v3-drawer-body">
                  <div class="v3-limits-grid">
                    <label class="v3-field"><span class="muted small">Folder</span><select id="v3-key-folder"></select></label>
                    <label class="v3-field">
                      <span class="muted small">Provider</span>
                      <select id="v3-key-provider">
                        <option value="gemini_decisions">Gemini Decisions (L2)</option>
                        <option value="gemini">Google Gemini (L3)</option>
                        <option value="openai">OpenAI (L3)</option>
                        <option value="anthropic">Anthropic Claude (L3)</option>
                        <option value="ollama">Local Ollama ($0)</option>
                        <option value="custom">Custom HTTP Endpoint</option>
                      </select>
                    </label>
                    <input id="v3-key-label" placeholder="Label (e.g. Client Gemini Key)" autocomplete="off" />
                    <input id="v3-key-url" placeholder="API URL" value="https://generativelanguage.googleapis.com/v1beta" autocomplete="off" />
                    <input id="v3-key-model" placeholder="Model ID" value="decisions-v1" autocomplete="off" />
                    <select id="v3-key-layer">
                      <option value="L2">L2 Decision (non-autoregressive)</option>
                      <option value="L3">L3 LLM (autoregressive)</option>
                    </select>
                    <input id="v3-key-secret" type="password" placeholder="API Key (encrypted at rest)" autocomplete="off" />
                  </div>
                  <button type="submit" class="primary sm">Save Provider Key</button>
                </form>
              </details>
              <details class="v3-drawer">
                <summary>+ Link Folder (Pass-by-Reference)</summary>
                <form id="v3-link-form" class="v3-drawer-body">
                  <div id="v3-link-hint" class="muted small hidden">Create a second folder first (e.g. Social Sites) to link folders.</div>
                  <div class="v3-limits-grid">
                    <label class="v3-field"><span class="muted small">Inside Folder</span><select id="v3-link-src-folder"></select></label>
                    <label class="v3-field"><span class="muted small">Link To Folder</span><select id="v3-link-dst-folder"></select></label>
                  </div>
                  <button type="submit" id="v3-link-submit-btn" class="primary sm">Create Link</button>
                </form>
              </details>
            </div>
          </section>
        </div>

        <!-- SUB-VIEW 2: SITES -->
        <div class="stack folder-subview" data-folder-subview="sites">
          ${isExt ? `
          <section class="card">
            <h2><span class="h2-title">Current Site</span><span id="cur-tab-badge" class="badge">Inactive</span></h2>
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
            <h2><span class="h2-title">Allowed Sites</span><span id="sites-count" class="badge">0</span></h2>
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
            <h2><span class="h2-title">Connect AI Clients</span><span class="badge ok">OAuth 2.1 · RPC</span></h2>
            <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <button type="button" id="copy-mcp-url-btn" class="sm">Copy MCP URL</button>
              <button type="button" id="copy-rpc-url-btn" class="sm">Copy Direct RPC URL</button>
            </div>
            <p class="muted small">Use OAuth 2.1 on <code>/mcp</code> (Claude / ChatGPT) or Direct HTTP RPC with any Key below.</p>
          </section>
          <section class="card">
            <h2><span class="h2-title">Access Keys</span><span id="access-count" class="badge">0</span></h2>
            <div id="access-local-cta" class="row hidden" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
              <span class="muted small">Sign in to Cloud Sync to issue remote MCP / Direct RPC keys.</span>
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
            <h2><span class="h2-title">Connected Browsers</span><span id="browsers-count" class="badge">0</span></h2>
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
          <h2><span class="h2-title">Built-in Assistant</span><span class="badge ok">Direct HTTP</span></h2>
          <p class="muted small" style="margin-bottom:10px;">Runs directly against your Folder's inherited Provider Keys (L1 Script -> L2 Decision -> L3 LLM).</p>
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
                <span class="muted small">Hot-Swap Model</span>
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
          <h2><span class="h2-title">Activity Log</span><span id="audit-count" class="badge">0</span></h2>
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
