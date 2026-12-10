import { svgIcon } from '../../../agentmine-kit/packages/ui-shell/src/icons.mjs';

/**
 * Single shared HTML shell for BOTH:
 *  - Web Bridge Dashboard (https://bridge.agentmine.org/console)  [mode === 'web']
 *  - Chrome/Firefox Extension Panel (popup.html & ?tab=1)         [mode === 'extension']
 * Zero UI emojis — crisp monochrome SVGs only.
 */
export function renderBridgeUiBody({ mode = 'web', version = '1.6.0' } = {}) {
  const isExt = mode === 'extension';
  const defaultTab = isExt ? 'sites' : 'access';

  const navOrder = isExt
    ? [
        { id: 'sites', icon: 'shield', label: 'Sites' },
        { id: 'access', icon: 'key', label: 'Access' },
        { id: 'browsers', icon: 'globe', label: 'Browsers' },
        { id: 'activity', icon: 'activity', label: 'Activity' },
      ]
    : [
        { id: 'access', icon: 'key', label: 'Access' },
        { id: 'browsers', icon: 'globe', label: 'Browsers' },
        { id: 'sites', icon: 'shield', label: 'Sites' },
        { id: 'activity', icon: 'activity', label: 'Activity' },
      ];

  const navHtml = navOrder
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
          ? `<button type="button" id="status-pill-btn" class="status-pill-btn" aria-expanded="false" aria-controls="connection-drawer" title="Tap for connection details">
               <span id="status-pill-dot" class="dot dot-muted"></span>
               <span id="status-pill-label">Offline</span>
             </button>
             <h1 class="brand-title">Browser Bridge <span id="ext-version-badge" class="badge info">v${version}</span></h1>`
          : `<a href="/" class="back-link" aria-label="Back to bridge.agentmine.org">${svgIcon('arrowLeft', 18, 'ic')}<span class="back-text">bridge.agentmine.org</span></a>
             <h1 class="brand-title">Bridge Dashboard</h1>`
      }
      <select id="ws-switcher" class="ws-switcher hidden" aria-label="Switch workspace"></select>
    </div>
    <div class="top-right">
      ${
        isExt
          ? `<button type="button" id="popout-btn" class="icon-trigger" title="Open in full browser tab">${svgIcon('globe', 16, 'ic')}</button>`
          : `<button type="button" id="copy-mcp-url-btn" class="sm ok-btn desktop-only" title="Copy remote MCP endpoint URL">${svgIcon('copy', 14, 'ic')} MCP URL</button>
             <button type="button" id="logout-btn" class="danger sm desktop-only hidden">${svgIcon('logOut', 14, 'ic')} Sign Out</button>`
      }
      <button type="button" id="top-refresh-btn" class="icon-trigger ${isExt ? '' : 'hidden'}" aria-label="Refresh workspace" title="Refresh workspace">${svgIcon('refresh', 16, 'ic')}</button>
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
        ${isExt ? `<button type="button" id="cloud-console-btn" class="sm">Web Dashboard</button>` : ''}
        <button type="button" id="pop-logout-btn" class="sm danger hidden">${svgIcon('logOut', 13, 'ic')} ${isExt ? 'Disconnect' : 'Sign Out'}</button>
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
      <button type="button" id="status-banner-close" class="sm">${svgIcon('x', 13, 'ic')}</button>
    </div>

    ${
      isExt
        ? `
    <section id="connection-drawer" class="conn-drawer hidden" aria-label="Connection details">
      <div class="conn-row">
        <span class="conn-row-left"><span id="cloud-dot" class="dot dot-muted"></span>Cloud Relay</span>
        <span id="cloud-label" class="conn-row-val">Not connected</span>
      </div>
      <div class="conn-row">
        <span class="conn-row-left"><span id="native-dot" class="dot dot-muted"></span>Local Desktop</span>
        <span id="native-label" class="conn-row-val">Desktop-only (optional)</span>
      </div>
      <div class="row">
        <button type="button" id="reconnect-btn" class="sm" style="flex:1;">Reconnect</button>
        <button type="button" id="drawer-manage-cloud-btn" class="sm" style="flex:1;">Open Access</button>
      </div>
    </section>

    <section id="control-bar" class="control-bar idle">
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
          <h2><span class="h2-title">${svgIcon('key', 16, 'ic')} ${isExt ? 'Link Browser or Owner Key' : 'Sign In with an Access Key'}</span></h2>
          <div style="margin-bottom:8px;">
            <input id="login-token" type="password" placeholder="${isExt ? 'Paste Browser Key or Owner Key' : 'Paste your workspace Owner or Admin key'}" required autocomplete="off" />
          </div>
          ${
            isExt
              ? ''
              : `<label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-bottom:10px;cursor:pointer;">
                   <input type="checkbox" id="remember-session-chk" checked style="width:auto;" />
                   Stay signed in on this browser (enables 1-tap workspace switching)
                 </label>`
          }
          <button type="submit" id="login-btn" class="primary">${isExt ? 'Link Workspace' : 'Sign In'}</button>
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

    <div id="dash" class="${isExt ? '' : 'hidden'}" style="display:flex;flex-direction:column;gap:12px;">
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

      ${
        isExt
          ? `
      <section id="ext-cloud-card" class="card console-section" data-mobile-section="access">
        <h2>
          <span class="h2-title">${svgIcon('cloud', 16, 'ic')} Cloud Workspace</span>
          <span id="cloud-ws-id-pill" class="badge hidden"><code id="cloud-ws-id">—</code></span>
        </h2>
        <div id="cloud-disconnected-box" class="stack">
          <p class="muted small">Connect this browser to <code>bridge.agentmine.org</code> for encrypted remote control or MCP/API access.</p>
          <button type="button" id="cloud-create-btn" class="primary">Create Cloud Workspace (1 Click)</button>
          <form id="cloud-pair-form" class="inline-form-grid" style="margin-bottom:0;">
            <input id="cloud-token-input" type="password" placeholder="Or paste Browser Key or Owner Key" autocomplete="off" />
            <button type="submit" class="sm">Link</button>
          </form>
          <p id="cloud-error" class="form-msg err hidden"></p>
        </div>
        <div id="cloud-connected-box" class="stack hidden">
          <div class="row" style="justify-content:space-between;">
            <div>
              <div id="admin-ws-name" style="font-weight:700;font-size:13.5px;">Cloud Workspace</div>
              <div class="muted small" id="admin-ws-sub"></div>
            </div>
            <button type="button" id="cloud-disconnect-btn" class="danger sm">Disconnect</button>
          </div>
          <div class="row" id="ext-quick-copy-row">
            <button type="button" id="cloud-copy-admin-btn" class="ok-btn sm hidden">Copy Owner Key</button>
            <button type="button" id="cloud-copy-token-btn" class="sm hidden">Copy Viewer Key</button>
            <button type="button" id="cloud-copy-mcp-btn" class="sm hidden">Copy MCP Config</button>
          </div>
          <div id="disconnect-guard-box" class="disconnect-guard hidden">
            <div><strong>Save your Owner Key before forgetting this workspace.</strong> You can disconnect and keep it saved, or forget it permanently.</div>
            <div class="row">
              <button type="button" id="disc-copy-owner-btn" class="ok-btn sm">Copy Owner Key</button>
              <button type="button" id="disc-keep-btn" class="sm">Disconnect (Keep Saved)</button>
              <button type="button" id="disc-forget-btn" class="danger sm">Forget Workspace</button>
              <button type="button" id="disc-cancel-btn" class="sm">Cancel</button>
            </div>
          </div>
          <div id="admin-unlock-box" class="stack hidden" style="padding-top:6px;border-top:1px solid var(--border);">
            <p class="muted small">Linked as a browser node. Paste this workspace's Owner or Admin Key to manage access, browsers, and synced rules here.</p>
            <form id="admin-unlock-form" class="inline-form-grid" style="margin-bottom:0;">
              <input id="admin-unlock-input" type="password" placeholder="Owner or Admin Key" autocomplete="off" />
              <button type="submit" class="sm primary">Unlock</button>
            </form>
          </div>
          <p id="admin-status-msg" class="status-callout hidden" role="status" aria-live="polite"></p>
        </div>
      </section>
      `
          : ''
      }

      <section id="access-section" class="card console-section ${defaultTab === 'access' ? 'mobile-active' : ''}" data-mobile-section="access">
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
        <section id="browsers-section" class="card console-section" data-mobile-section="browsers">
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

        <div class="stack console-section ${defaultTab === 'sites' ? 'mobile-active' : ''}" data-mobile-section="sites">
          ${
            isExt
              ? `
          <section id="connected-apps-section" class="card hidden">
            <h2><span>Connected Apps</span><span id="connected-apps-count" class="badge ok">0</span></h2>
            <div id="connected-apps-list" class="stack"></div>
          </section>

          <section id="current-tab-card" class="card">
            <h2>
              <span id="current-site-heading">This Site</span>
              <span id="current-policy-badge" class="badge">Inactive</span>
            </h2>
            <div id="current-host" class="host-name">—</div>
            <p id="current-reason" class="muted small"></p>
            <div id="current-controls" class="hidden" style="margin-top:8px;">
              <label class="toggle-row">
                <span>Allow on this site</span>
                <input type="checkbox" id="current-enable-toggle" />
              </label>
              <div class="risk-group" id="current-risk-group">
                <button type="button" class="risk-btn risk-green" data-level="autonomous">Auto</button>
                <button type="button" class="risk-btn risk-yellow" data-level="confirm">Ask First</button>
                <button type="button" class="risk-btn risk-red" data-level="blocked">Blocked</button>
              </div>
            </div>
          </section>
          `
              : ''
          }

          <section id="sites-section" class="card">
            <h2>
              <span class="h2-title">${svgIcon('shield', 16, 'ic')} ${isExt ? 'Allowed Sites' : 'Synced Site Rules'}</span>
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
                    <th class="sortable" data-sort-table="policies" data-sort-key="updatedAt">${isExt ? 'Source' : 'Updated'}</th>
                    <th style="text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody id="policies-tbody"></tbody>
              </table>
            </div>
            <div id="policies-dg-pager"></div>
          </section>
        </div>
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
