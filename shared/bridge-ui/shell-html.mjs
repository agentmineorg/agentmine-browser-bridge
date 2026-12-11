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
export function renderBridgeUiBody({ mode = 'web', version = '1.7.0' } = {}) {
  const isExt = mode === 'extension';
  const defaultTab = isExt ? 'sites' : 'sites';

  const navTabs = [
    { id: 'sites', icon: 'shield', label: 'Sites' },
    { id: 'access', icon: 'key', label: 'Access' },
    { id: 'browsers', icon: 'globe', label: 'Browsers' },
    { id: 'activity', icon: 'activity', label: 'Activity' },
  ];

  const navHtml = navTabs
    .map(
      (t) =>
        `<button type="button" data-mobile-tab="${t.id}" class="${t.id === defaultTab ? 'active' : ''}">${svgIcon(t.icon, 18, 'ic')}<span>${t.label}</span></button>`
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
      <button type="button" id="logout-btn" class="danger sm desktop-only hidden">${svgIcon('logOut', 14, 'ic')} ${isExt ? 'Disconnect' : 'Sign Out'}</button>
      <button type="button" id="top-refresh-btn" class="icon-trigger ${isExt ? '' : 'hidden'}" aria-label="Refresh workspace" title="Refresh workspace">${svgIcon('refresh', 16, 'ic')}</button>
      ${
        isExt
          ? `<button type="button" id="popout-btn" class="icon-trigger" aria-label="Open in new tab" title="Open in new tab">${svgIcon('externalLink', 16, 'ic')}</button>`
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
        <button type="button" id="pop-account-signin-btn" class="primary sm" style="width:100%;">${svgIcon('shield', 13, 'ic')} Sign in with AgentMine</button>
      </div>
      <div class="pop-divider"></div>
    </div>
    <div id="pop-ws-info" class="pop-sec hidden">
      <div class="pop-label">
        <span>Workspace</span>
        <span class="row" style="gap:4px;">
          <span id="pop-ws-role" class="badge info"></span>
          ${isExt ? `<span id="ext-version-badge" class="badge">v${version}</span>` : ''}
        </span>
      </div>
      <div id="pop-ws-name" style="font-weight:700;font-size:13.5px;word-break:break-word;"></div>
      <div id="pop-ws-meta" class="muted small">ID: <code id="cloud-ws-id">—</code></div>
      <form id="pop-ws-rename-form" class="row hidden" style="margin-top:4px;flex-wrap:nowrap;">
        <input id="pop-ws-rename-input" placeholder="Rename workspace" style="padding:5px 8px;font-size:12px;" />
        <button type="submit" id="pop-ws-rename-save" class="primary sm">Save</button>
      </form>
      <div class="pop-actions" style="margin-top:2px;">
        <button type="button" id="pop-ws-rename-btn" class="sm hidden">${svgIcon('edit', 13, 'ic')} Rename</button>
        ${
          isExt
            ? `<button type="button" id="cloud-console-btn" class="sm">${svgIcon('externalLink', 13, 'ic')} Web Dashboard</button>`
            : ''
        }
        <button type="button" id="cloud-disconnect-btn" class="sm danger hidden">${svgIcon('logOut', 13, 'ic')} Disconnect</button>
        <button type="button" id="pop-logout-btn" class="sm danger hidden">${svgIcon('logOut', 13, 'ic')} Sign Out</button>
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

      <!-- TAB 1: SITES -->
      <div class="stack console-section ${defaultTab === 'sites' ? 'mobile-active' : ''}" data-mobile-section="sites">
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

      <!-- TAB 2: ACCESS (100% identical on Web & Extension; inline connect/unlock ONLY when unlinked/locked) -->
      <div class="stack console-section" data-mobile-section="access">
        ${
          isExt
            ? `
        <section id="cloud-disconnected-box" class="card stack hidden">
          <h2><span class="h2-title">${svgIcon('cloud', 16, 'ic')} Connect Cloud Workspace</span></h2>
          <p class="muted small">Connect this browser to <code>bridge.agentmine.org</code> for encrypted remote control, multi-browser sync, and MCP/API access.</p>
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
              <button type="button" id="copy-mcp-url-btn" class="sm ok-btn" title="Copy remote MCP endpoint URL">${svgIcon('copy', 13, 'ic')} MCP URL</button>
              <span id="access-lock-badge" class="badge warn hidden">Admin only</span>
            </span>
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

      <!-- TAB 3: BROWSERS (100% identical on Web & Extension) -->
      <section id="browsers-section" class="card console-section" data-mobile-section="browsers">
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

      <!-- TAB 4: ACTIVITY (100% identical on Web & Extension) -->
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
