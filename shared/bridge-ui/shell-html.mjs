import { svgIcon } from '../../../agentmine-kit/packages/ui-shell/src/icons.mjs';

/**
 * ONE single pixel-identical HTML shell for BOTH:
 *  - Web Bridge Dashboard (https://bridge.agentmine.org/console)  [mode === 'web']
 *  - Browser Extension Panel (popup.html & ?tab=1)                [mode === 'extension']
 *
 * Identical 46px top bar, identical 4-tab order (Sites · Access · Browsers · Activity),
 * identical Controls popover, identical cards & SQL grids, zero UI emojis.
 * Extension mode progressively enhances with current-device cards (This Site, 1-Click Approvals, Local/Cloud status).
 */
export function renderBridgeUiBody({ mode = 'web', version = '3.0.0' } = {}) {
  const isExt = mode === 'extension';
  const defaultTab = 'rules';

  const navTabs = [
    { id: 'rules', icon: 'shield', label: 'Rules' },
    { id: 'assistant', icon: 'play', label: 'Assistant' },
    { id: 'activity', icon: 'activity', label: 'Log' },
  ];

  const rulesSubtabs = [
    { id: 'folders', label: 'Folders' },
    { id: 'sites', label: 'Sites' },
    { id: 'access', label: 'Access' },
    { id: 'browsers', label: 'Browsers' },
  ];

  const navHtml = navTabs
    .map(
      (t) =>
        `<button type="button" data-mobile-tab="${t.id}" class="${t.id === defaultTab ? 'active' : ''}">${svgIcon(t.icon, 18, 'ic')}<span>${t.label}</span></button>`
    )
    .join('\n    ');

  const subtabHtml = rulesSubtabs
    .map(
      (s, i) =>
        `<button type="button" data-rules-subtab="${s.id}" class="${i === 0 ? 'active' : ''}">${s.label}</button>`
    )
    .join('\n    ');

  return `
  <header class="top ui-top-bar" id="top-bar">
    <div class="top-left">
      ${
        isExt
          ? ''
          : `<a href="/" class="back-link" aria-label="Back to bridge.agentmine.org">${svgIcon('arrowLeft', 18, 'ic')}<span class="back-text">bridge.agentmine.org</span></a>`
      }
      <h1 class="brand-title">Bridge Dashboard</h1>
      <select id="ws-switcher" class="ws-switcher hidden" aria-label="Switch workspace"></select>
    </div>
    <div class="top-right">
      <button type="button" id="v3-pause-all-btn" class="sm" title="Pause or resume all rules immediately">Pause All</button>
      <button type="button" id="logout-btn" class="danger sm desktop-only hidden">${svgIcon('logOut', 14, 'ic')} ${isExt ? 'Disconnect' : 'Sign Out'}</button>
      <button type="button" id="top-refresh-btn" class="icon-trigger ${isExt ? '' : 'hidden'}" aria-label="Refresh workspace" title="Refresh workspace">${svgIcon('refresh', 16, 'ic')}</button>
      ${
        isExt
          ? `<button type="button" id="sidepanel-btn" class="icon-trigger" aria-label="Open Side Panel" title="Open Side Panel">${svgIcon('code', 16, 'ic')}</button>
      <button type="button" id="popout-btn" class="icon-trigger" aria-label="Open in new tab" title="Open in new tab">${svgIcon('externalLink', 16, 'ic')}</button>`
          : ''
      }
      <button type="button" id="ui-menu-btn" class="icon-trigger" aria-expanded="false" aria-controls="ui-menu-popover" aria-label="Workspace and appearance menu" title="Workspace, Theme, Skin &amp; Hand Mode">${svgIcon('sliders', 17, 'ic')}</button>
    </div>
  </header>

  <div id="ui-menu-popover" class="ui-popover hidden" role="dialog" aria-label="Workspace and appearance controls">
    <div id="pop-account-sec" class="pop-sec">
      <div class="pop-label"><span>Account</span></div>
      <div id="pop-account-signedin" class="hidden">
        <div id="pop-account-name" style="font-weight:700;font-size:13px;word-break:break-word;"></div>
        <div id="pop-account-email" class="muted small" style="word-break:break-all;"></div>
        <div class="pop-actions" style="margin-top:6px;">
          <button type="button" id="pop-account-manage-btn" class="sm">${svgIcon('externalLink', 13, 'ic')} Manage Account</button>
          <button type="button" id="pop-account-logout-btn" class="sm danger">${svgIcon('logOut', 13, 'ic')} Sign Out</button>
        </div>
      </div>
      <div id="pop-account-signedout">
        <button type="button" id="pop-account-signin-btn" class="primary sm" style="width:100%;">${svgIcon('shield', 13, 'ic')} Sign In</button>
        <div class="pop-actions" style="margin-top:6px;">
          <button type="button" id="cloud-disconnect-btn" class="sm danger hidden" style="width:100%;">${svgIcon('logOut', 13, 'ic')} Sign Out</button>
          <button type="button" id="pop-logout-btn" class="sm danger hidden" style="width:100%;">${svgIcon('logOut', 13, 'ic')} Sign Out</button>
        </div>
        <div id="disconnect-guard-box" class="disconnect-guard hidden">
          <div><strong>Save your Owner Key before forgetting this workspace.</strong></div>
          <div class="row">
            <button type="button" id="disc-copy-owner-btn" class="ok-btn sm">Copy Owner Key</button>
            <button type="button" id="disc-keep-btn" class="sm">Keep Saved</button>
            <button type="button" id="disc-forget-btn" class="danger sm">Forget</button>
            <button type="button" id="disc-cancel-btn" class="sm">Cancel</button>
          </div>
        </div>
      </div>
      <div class="pop-divider"></div>
    </div>
    ${
      isExt
        ? `<div id="pop-mode-sec" class="pop-sec">
             <div class="pop-label"><span>Connection Mode</span><span id="pop-mode-badge" class="badge">Cloud</span></div>
             <div class="seg-row">
               <button type="button" class="seg-btn" data-set-mode="cloud">${svgIcon('globe', 13, 'ic')} Cloud</button>
               <button type="button" class="seg-btn" data-set-mode="local">${svgIcon('shield', 13, 'ic')} Local</button>
             </div>
             <div class="pop-divider"></div>
           </div>`
        : ''
    }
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
    ${
      isExt
        ? `<div class="pop-sec" style="padding-top:4px;">
             <div class="pop-divider" style="margin-bottom:8px;"></div>
             <div class="row" style="justify-content:space-between;align-items:center;">
               <span id="ext-version-badge" class="muted small">Browser Bridge v${version}</span>
               <button type="button" id="cloud-console-btn" class="sm">${svgIcon('externalLink', 12, 'ic')} Web Dashboard</button>
             </div>
           </div>`
        : ''
    }
  </div>
  <div id="ui-hand-toast" class="ui-hand-toast" role="status" aria-live="polite"></div>

  <main class="wrap">
    <div id="status-banner" class="status-banner hidden" role="alert" aria-live="polite">
      <span id="status-banner-text"></span>
      <button type="button" id="status-banner-close" class="sm">${svgIcon('x', 13, 'ic')}</button>
    </div>

    ${
      isExt
        ? `
    <section id="control-bar" class="control-bar idle hidden">
      <button type="button" id="global-pause-btn" title="Hold new automated actions until resumed">Pause</button>
      <button type="button" id="stop-all-btn" class="danger" title="Abort any running automation and release tab locks">Stop All</button>
    </section>

    <section id="approvals-section" class="card card-warn hidden">
      <h2><span>1-Click Confirmations</span><span id="approvals-count" class="badge warn">0</span></h2>
      <div id="approvals-list" class="stack"></div>
    </section>

    <section id="human-section" class="card card-info hidden">
      <h2><span>Human Step Needed</span><span id="human-count" class="badge info">0</span></h2>
      <div id="human-list" class="stack"></div>
    </section>
    `
        : ''
    }

    <section id="auth-card" class="card ${isExt ? 'hidden' : ''}">
      <h2>
        <span class="h2-title" id="auth-card-title">${svgIcon('shield', 16, 'ic')}<span id="auth-card-title-text">Sign In to Browser Bridge</span></span>
        <button type="button" id="auth-cancel-btn" class="sm hidden">${svgIcon('arrowLeft', 13, 'ic')} Back to Workspace</button>
      </h2>

      <div id="account-signin-box" class="stack" style="gap:10px;margin-bottom:4px;">
        <p class="muted small">Sign in once to sync your Workspaces, Sites, and Browsers across Web and the Extension.</p>
        <button type="button" id="account-signin-btn" class="primary" style="width:100%;padding:11px 14px;font-size:13.5px;">${svgIcon('shield', 15, 'ic')} Continue with Google</button>
        <button type="button" id="account-passkey-btn" style="width:100%;padding:10px 14px;">${svgIcon('key', 14, 'ic')} Sign in with Passkey</button>
        <div class="muted small" style="display:flex;align-items:center;gap:8px;margin:2px 0;">
          <span style="flex:1;height:1px;background:var(--border);"></span>
          <span>or email code</span>
          <span style="flex:1;height:1px;background:var(--border);"></span>
        </div>
        <form id="inline-email-form" class="stack" style="gap:8px;">
          <input id="inline-email-input" type="email" placeholder="you@domain.com" required autocomplete="email" />
          <button type="submit" id="inline-email-btn" style="width:100%;">Send Sign-In Code</button>
        </form>
        <form id="inline-code-form" class="stack hidden" style="gap:8px;">
          <div id="inline-code-hint" class="muted small"></div>
          <input id="inline-code-input" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6-digit code" required autocomplete="one-time-code" style="letter-spacing:4px;text-align:center;font-weight:700;" />
          <button type="submit" id="inline-code-btn" class="primary" style="width:100%;">Verify &amp; Sign In</button>
          <button type="button" id="inline-code-back-btn" class="sm" style="width:100%;">Use a different email</button>
        </form>
      </div>

      <div id="account-signedin-box" class="stack hidden" style="gap:10px;margin-bottom:10px;">
        <div class="row" style="justify-content:space-between;align-items:center;padding:10px 12px;border-radius:var(--radius-btn);background:var(--surface-2);border:1px solid var(--border);">
          <div style="min-width:0;flex:1;">
            <div id="account-signedin-name" style="font-weight:700;font-size:13.5px;"></div>
            <div id="account-signedin-email" class="muted small"></div>
          </div>
          <span class="badge ok">Signed in</span>
        </div>
        <form id="create-ws-form" class="card" style="background:var(--surface-2);">
          <h2><span class="h2-title">${svgIcon('plus', 15, 'ic')} Create Workspace</span></h2>
          <div class="edit-fields-grid" style="margin-bottom:10px;">
            <input id="new-ws-name" placeholder="Workspace name (e.g. Personal)" required autocomplete="off" />
            <input id="new-owner-name" placeholder="Your name (optional)" autocomplete="name" />
          </div>
          <button type="submit" id="create-ws-btn" class="primary" style="width:100%;">Create Workspace</button>
        </form>
        <section id="workspaces-section" class="card" style="background:var(--surface-2);">
          <h2>
            <span class="h2-title">${svgIcon('shield', 15, 'ic')} Your Workspaces</span>
            <span id="workspaces-count" class="badge">0</span>
          </h2>
          <div id="workspaces-dg-controls"></div>
          <div id="workspaces-dg-bulk"></div>
          <div class="table-wrap">
            <table class="mobile-cards">
              <thead>
                <tr>
                  <th style="width:28px;"><input type="checkbox" id="workspaces-sel-all" class="dg-chk" aria-label="Select all matching workspaces" /></th>
                  <th class="sortable" data-sort-table="workspaces" data-sort-key="workspaceName">Workspace</th>
                  <th class="sortable" data-sort-table="workspaces" data-sort-key="role">Role</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody id="workspaces-tbody"></tbody>
            </table>
          </div>
          <div id="workspaces-dg-pager"></div>
        </section>
      </div>

      <details id="advanced-auth-details" style="margin-top:12px;border-top:1px solid var(--border);padding-top:10px;">
        <summary class="muted small" style="cursor:pointer;font-weight:600;" id="advanced-auth-summary">Advanced: ${isExt ? 'Join Workspace or Local Mode' : 'Join Workspace'}</summary>
        <div class="stack" style="margin-top:10px;">
          <form id="login-form" class="card" style="background:var(--surface-2);">
            <h2><span class="h2-title">${svgIcon('key', 15, 'ic')}<span id="login-form-title">Join Workspace</span></span></h2>
            <div id="signedout-saved-slot">
              <div id="saved-ws-section" class="hidden" style="margin-bottom:10px;">
                <div id="saved-ws-label" class="muted small" style="margin-bottom:6px;font-weight:600;">Saved on This Browser</div>
                <div id="saved-ws-list" class="row"></div>
              </div>
            </div>
            <div style="margin-bottom:8px;">
              <input id="login-token" type="password" placeholder="Paste workspace Access Key" required autocomplete="off" />
            </div>
            ${
              isExt
                ? ''
                : `<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:10px;cursor:pointer;">
                     <input type="checkbox" id="remember-session-chk" checked style="width:auto;" />
                     Stay signed in on this browser
                   </label>`
            }
            <button type="submit" id="login-btn" class="primary" style="width:100%;">Join Workspace</button>
          </form>
          ${
            isExt
              ? `<div id="local-only-row" class="card" style="background:var(--surface-2);">
                   <h2><span class="h2-title">${svgIcon('shield', 15, 'ic')} Local Mode</span></h2>
                   <p class="muted small" style="margin-bottom:10px;">Stay offline without cloud sync. Switch back to Cloud anytime.</p>
                   <button type="button" id="local-only-btn" class="primary" style="width:100%;">Use Local Mode</button>
                 </div>`
              : ''
          }
        </div>
      </details>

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

    <div id="dash" class="${isExt ? '' : 'hidden'}" style="display:flex;flex-direction:column;gap:12px;">
      ${
        isExt
          ? `<section id="local-mode-banner" class="card hidden" style="padding:10px 12px;background:var(--surface-2);border-color:var(--border);">
               <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                 <div style="min-width:0;flex:1;">
                   <div class="row" style="gap:6px;align-items:center;">
                     <span style="font-weight:700;font-size:12.5px;">Local Mode</span>
                     <span id="local-mode-badge" class="badge">Offline · No Cloud</span>
                   </div>
                   <div class="muted small">Site rules stay on this browser. Switch to Cloud anytime to sync across devices.</div>
                 </div>
                 <div class="row" style="gap:6px;">
                   <button type="button" id="local-mode-exit-btn" class="sm">Switch Mode</button>
                   <button type="button" id="local-mode-signin-btn" class="primary sm">${svgIcon('shield', 13, 'ic')} Sign In</button>
                 </div>
               </div>
             </section>`
          : ''
      }
      <section id="guest-workspace-banner" class="card hidden" style="padding:10px 12px;background:var(--surface-2);border-color:var(--warn);">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="min-width:0;flex:1;">
            <div class="row" style="gap:6px;align-items:center;">
              <span style="font-weight:700;font-size:12.5px;">Guest Workspace</span>
              <span class="badge warn">Not Saved to Account</span>
            </div>
            <div class="muted small">Only stored on this browser. Sign in to save it permanently to your AgentMine Account so you never lose access.</div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" id="guest-copy-key-btn" class="sm hidden">${svgIcon('copy', 13, 'ic')} Copy Key</button>
            <button type="button" id="guest-claim-signin-btn" class="primary sm">${svgIcon('shield', 13, 'ic')} Sign in &amp; Save</button>
          </div>
        </div>
      </section>
      <section id="role-warning-banner" class="role-banner hidden">
        <div style="flex:1;min-width:220px;">
          <strong style="font-size:14px;" id="role-warning-title">Read-Only Session</strong>
          <p id="role-warning-desc"></p>
        </div>
        <button type="button" id="switch-admin-btn" class="warn-btn">${svgIcon('key', 14, 'ic')} Switch to Admin Key</button>
      </section>

      <section class="card ws-summary-card ${isExt ? 'hidden' : ''}">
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

      <p id="admin-status-msg" class="status-callout hidden" role="status" aria-live="polite"></p>

      <!-- CONTEXTUAL VIEW BAR FOR RULES (docked above bottom nav on mobile, inline on desktop) -->
      <nav id="rules-subtab-bar" class="ui-subtab-bar" aria-label="Rules views">
        ${subtabHtml}
      </nav>

      <!-- TAB 1: RULES (Single-Screen Filesystem-Graph Home + Views: Folders · Sites · Access · Browsers) -->
      <div class="stack console-section mobile-active" data-mobile-section="rules">

        <!-- SUB-VIEW 1: FOLDERS & SENTENCES (Default v3 Experience) -->
        <div class="stack rules-subview active" data-rules-subview="folders">
          <section id="v3-template-suggest" class="card hidden"></section>

          <section id="v3-sentence-card" class="card">
            <h2>
              <span class="h2-title">${svgIcon('shield', 16, 'ic')} New Permission Rule</span>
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
                <select id="v3-rule-action" class="v3-chip-sel" aria-label="Action and oversight">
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
                    <span class="muted small">Or Link a Sites Folder</span>
                    <select id="v3-rule-site-folder"></select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Preferred Engine</span>
                    <select id="v3-rule-layer">
                      <option value="">Auto (Folder default)</option>
                      <option value="L1">L1 Script ($0 deterministic)</option>
                      <option value="L2">L2 Decision (non-autoregressive)</option>
                      <option value="L3">L3 LLM (autoregressive)</option>
                    </select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Expiration</span>
                    <select id="v3-rule-ttl">
                      <option value="0">Until turned off</option>
                      <option value="1">1 hour</option>
                      <option value="24">24 hours</option>
                      <option value="168">7 days</option>
                    </select>
                  </label>
                </div>
              </details>
            </form>
          </section>

          <section id="v3-folders-section" class="card">
            <h2>
              <span class="h2-title">${svgIcon('sliders', 16, 'ic')} Folders &amp; Views</span>
              <span class="row" style="gap:4px;flex-wrap:wrap;">
                <button type="button" class="sm active" data-v3-view="by_folder">By Folder</button>
                <button type="button" class="sm" data-v3-view="by_site">By Site</button>
                <button type="button" class="sm" data-v3-view="by_app">By App</button>
                <button type="button" class="sm" data-v3-view="active">Active</button>
              </span>
            </h2>

            <div class="v3-quick-creators">
              <details>
                <summary class="sm-link">+ New Folder</summary>
                <form id="v3-folder-form" class="v3-inline-form">
                  <input id="v3-folder-name" placeholder="Folder name (e.g. Social Channels, Client Bakery)" required />
                  <label class="row small" style="gap:5px;white-space:nowrap;"><input type="checkbox" id="v3-folder-shared" style="width:auto;" /> Shared Folder</label>
                  <button type="submit" id="v3-folder-create-btn" class="primary sm">Create Folder</button>
                </form>
              </details>
              <details>
                <summary class="sm-link">+ Add Provider Key</summary>
                <form id="v3-key-form" class="v3-limits-grid" style="margin-top:8px;">
                  <label class="v3-field">
                    <span class="muted small">Folder</span>
                    <select id="v3-key-folder"></select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Provider Preset</span>
                    <select id="v3-key-provider">
                      <option value="gemini_decisions">Gemini Decisions (L2)</option>
                      <option value="gemini">Google Gemini (L3)</option>
                      <option value="openai">OpenAI (L3)</option>
                      <option value="anthropic">Anthropic Claude (L3)</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="ollama">Ollama / Local (No Key)</option>
                      <option value="custom_oauth">Custom Endpoint</option>
                    </select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Label</span>
                    <input id="v3-key-label" placeholder="e.g. Fast Decisions Key" />
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Layer</span>
                    <select id="v3-key-layer">
                      <option value="L2">L2 Decision (Fast / Non-Autoregressive)</option>
                      <option value="L3">L3 LLM (Autoregressive)</option>
                    </select>
                  </label>
                  <label class="v3-field">
                    <span class="muted small">API URL</span>
                    <input id="v3-key-url" value="https://generativelanguage.googleapis.com/v1beta" placeholder="https://..." />
                  </label>
                  <label class="v3-field">
                    <span class="muted small">Model ID</span>
                    <input id="v3-key-model" value="gemini-decisions-v1" placeholder="model-id" />
                  </label>
                  <label class="v3-field" style="grid-column:1 / -1;">
                    <span class="muted small">API Key (encrypted at rest · never exposed to pages/LLMs)</span>
                    <div class="row" style="gap:6px;">
                      <input id="v3-key-secret" type="password" placeholder="Paste API key (optional for local Ollama)" autocomplete="off" />
                      <button type="submit" id="v3-key-save-btn" class="primary sm">Save Key</button>
                    </div>
                  </label>
                </form>
              </details>
              <details>
                <summary class="sm-link">+ Link Folder</summary>
                <form id="v3-link-form" class="v3-inline-form">
                  <select id="v3-link-src-folder" aria-label="Inside folder"></select>
                  <span class="muted small">links to</span>
                  <select id="v3-link-dst-folder" aria-label="Target folder"></select>
                  <button type="submit" id="v3-link-create-btn" class="primary sm">Create Link</button>
                </form>
              </details>
            </div>

            <div id="v3-graph-list" class="stack" style="margin-top:10px;"></div>
          </section>
        </div>

        <!-- SUB-VIEW 2: SITES -->
        <div class="stack rules-subview" data-rules-subview="sites">
          ${
            isExt
              ? `
          <section id="connected-apps-section" class="card hidden">
            <h2><span>Connected Apps</span><span id="connected-apps-count" class="badge ok">0</span></h2>
            <div id="connected-apps-list" class="stack"></div>
          </section>
          `
              : ''
          }

          <section id="sites-section" class="card">
            <h2>
              <span class="h2-title">${svgIcon('shield', 16, 'ic')} Site Rules</span>
              <span class="row" style="gap:6px;">
                <span id="allowlist-count" class="badge">0</span>
                <span id="policies-lock-badge" class="badge warn hidden">Admin only</span>
              </span>
            </h2>
            <div id="policies-lock-note" class="lock-note hidden"></div>
            <form id="policy-form" class="policy-form-grid">
              <input id="policy-domain" placeholder="e.g. flow.google.com" required autocomplete="off" />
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

        <!-- SUB-VIEW 3: ACCESS -->
        <div class="stack rules-subview" data-rules-subview="access">
          ${
            isExt
              ? `
          <section id="cloud-disconnected-box" class="card stack hidden">
            <h2><span class="h2-title">${svgIcon('cloud', 16, 'ic')} Connect Cloud Workspace</span></h2>
            <p class="muted small">Connect this browser to <code>bridge.agentmine.org</code> for encrypted remote control, multi-browser sync, and Direct RPC / OAuth MCP access.</p>
            <button type="button" id="cloud-create-btn" class="primary">Create Cloud Workspace (1 Click)</button>
            <form id="cloud-pair-form" class="inline-form-grid" style="margin-bottom:0;">
              <input id="cloud-token-input" type="password" placeholder="Or paste Browser Key or Owner Key" autocomplete="off" />
              <button type="submit" class="sm">Link</button>
            </form>
            <p id="cloud-error" class="form-msg err hidden"></p>
          </section>

          <section id="admin-unlock-box" class="card stack hidden">
            <h2><span class="h2-title">${svgIcon('key', 16, 'ic')} Unlock Workspace</span></h2>
            <p class="muted small">Connected as a browser only. Paste this workspace's Owner or Admin Key to manage access, browsers, and sites here.</p>
            <form id="admin-unlock-form" class="inline-form-grid" style="margin-bottom:0;">
              <input id="admin-unlock-input" type="password" placeholder="Owner or Admin Key" autocomplete="off" />
              <button type="submit" class="sm primary">Unlock</button>
            </form>
          </section>
          `
              : ''
          }

          <section id="access-section" class="card">
            <h2>
              <span class="h2-title">${svgIcon('key', 16, 'ic')} Access &amp; Keys</span>
              <span class="row" style="gap:6px;">
                <button type="button" id="copy-rpc-url-btn" class="sm" title="Copy stateless Direct HTTP RPC endpoint URL">${svgIcon('copy', 13, 'ic')} Direct RPC</button>
                <button type="button" id="copy-mcp-url-btn" class="sm ok-btn" title="Copy remote OAuth 2.1 MCP endpoint URL">${svgIcon('copy', 13, 'ic')} MCP URL</button>
                <span id="access-lock-badge" class="badge warn hidden">Admin only</span>
              </span>
            </h2>
            <p class="muted small" style="margin-bottom:10px;">
              Connect Claude.ai / ChatGPT via OAuth 2.1 (<code>/mcp</code>), call Bridge directly via stateless HTTP RPC, or create scoped Access Keys below.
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

          <section class="card">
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
        </div>

        <!-- SUB-VIEW 4: BROWSERS -->
        <section id="browsers-section" class="card rules-subview" data-rules-subview="browsers">
          <h2>
            <span class="h2-title">${svgIcon('globe', 16, 'ic')} Connected Browsers</span>
            <span id="browsers-lock-badge" class="badge warn hidden">Operator+ only</span>
          </h2>
          <div id="browsers-lock-note" class="lock-note hidden"></div>
          <form id="pair-browser-form" class="inline-form-grid">
            <input id="browser-name" placeholder="Browser name (e.g. Office Chrome)" required />
            <button type="submit" id="pair-browser-btn" class="primary">${svgIcon('plus', 14, 'ic')} Add Browser</button>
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
      </div>

      <!-- TAB 2: ASSISTANT (Side Panel / Direct Runner + Local Folder Picker + Live Engine Hot-Swap) -->
      <div class="stack console-section" data-mobile-section="assistant">
        <section class="card">
          <h2>
            <span class="h2-title">${svgIcon('play', 16, 'ic')} Bridge Assistant</span>
            <select id="v3-asst-folder" class="inline-sel" aria-label="Active Folder"></select>
          </h2>
          <div id="v3-asst-provider-chain" style="margin-bottom:10px;"></div>

          <div class="v3-engine-bar">
            <label class="v3-field">
              <span class="muted small">Live Engine Layer</span>
              <select id="v3-asst-layer-override">
                <option value="">Auto (Folder Priority)</option>
                <option value="L1">L1 Script ($0 fast)</option>
                <option value="L2">L2 Decision (Non-Autoregressive)</option>
                <option value="L3">L3 LLM (Autoregressive)</option>
              </select>
            </label>
            <label class="v3-field">
              <span class="muted small">Provider Key</span>
              <select id="v3-asst-key-override"></select>
            </label>
            <div class="row" style="gap:8px;align-items:center;grid-column:1 / -1;flex-wrap:wrap;">
              <label class="row small" style="gap:5px;"><input type="checkbox" id="v3-asst-readonly-chk" style="width:auto;" /> Read-Only Clamp</label>
              <label class="row small" style="gap:5px;"><input type="checkbox" id="v3-asst-save-future" style="width:auto;" /> Save for future runs</label>
              <button type="button" id="v3-asst-apply-engine-btn" class="sm ok-btn">Apply Engine</button>
            </div>
          </div>

          <div class="v3-media-box">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;">
              <strong>Local Media Folder</strong>
              <button type="button" id="v3-pick-folder-btn" class="sm">${svgIcon('plus', 13, 'ic')} Choose Folder</button>
              <input type="file" id="v3-folder-file-input" class="hidden" webkitdirectory multiple />
            </div>
            <div id="v3-picked-files-list" style="margin-top:6px;"></div>
          </div>

          <div id="v3-asst-log" class="v3-asst-log"></div>

          <form id="v3-asst-form" class="stack" style="gap:8px;margin-top:8px;">
            <div class="row" style="gap:6px;flex-wrap:wrap;">
              <button type="button" id="v3-asst-fb-quick-btn" class="sm">Template: Schedule Facebook Videos</button>
            </div>
            <div class="row" style="gap:6px;">
              <input id="v3-asst-prompt" placeholder="Ask Assistant (e.g. Match my past Facebook schedule and draft these videos)..." autocomplete="off" />
              <button type="submit" id="v3-asst-run-btn" class="primary">Run Assistant</button>
            </div>
          </form>
        </section>
      </div>

      <!-- TAB 3: ACTIVITY LOG -->
      <section id="activity-section" class="card console-section" data-mobile-section="activity">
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

  <nav id="mobile-bottom-nav" class="mobile-nav ui-bottom-nav ${isExt ? '' : 'hidden'}" aria-label="Workspace sections">
    ${navHtml}
  </nav>
`;
}
