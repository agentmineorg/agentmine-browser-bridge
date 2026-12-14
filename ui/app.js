/**
 * AgentMine Browser Bridge v4.0 — One Unified Surface (Web + Popup + Full Tab + Side Panel)
 * Zero legacy Workspaces. 4 Primitives: Folders, Users, Browsers, Permissions + Activity.
 */

const BRIDGE_ORIGIN =
  location.protocol === 'chrome-extension:'
    ? 'https://bridge.agentmine.org'
    : location.origin;

const IS_EXTENSION = typeof chrome !== 'undefined' && Boolean(chrome.runtime && chrome.runtime.id);
const IS_POPUP = IS_EXTENSION && !location.search.includes('full=1') && !location.search.includes('sidepanel=1');
const PAGE_SIZE = 6;

const ICONS = {
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  browser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 11V6a2 2 0 0 0-4 0v4M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8l-1.3-1.3a2 2 0 0 0-2.8 2.8l4.6 4.6A5 5 0 0 0 10 21.5h3a7 7 0 0 0 7-7v-3.5a2 2 0 0 0-4 0"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
};

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readInitialTab() {
  const hash = location.hash.replace('#', '');
  if (['folders', 'users', 'browsers', 'permissions', 'activity'].includes(hash)) return hash;
  const saved = localStorage.getItem('am_bridge_tab');
  if (saved && ['folders', 'users', 'browsers', 'permissions', 'activity'].includes(saved)) return saved;
  return 'folders';
}

const state = {
  loading: true,
  signedIn: false,
  user: null,
  signInUrl: 'https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org&auto=1',
  extSignInUrl: 'https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org%2Fauth%2Fextension-complete&auto=1',
  extSessionToken: '',
  tab: readInitialTab(),
  theme: document.documentElement.getAttribute('data-theme') || 'light',
  hand: document.documentElement.getAttribute('data-hand') || 'right',
  barsHidden: false,
  toast: '',
  devTelemetry: localStorage.getItem('am_bridge_dev_telemetry') === '1',
  extStatus: null,

  // Active folder context
  activeFolderId: localStorage.getItem('am_bridge_folder') || 'root',
  allFolders: [],
  effective: null,

  // Current tab list query
  q: '',
  scope: 'effective',
  filter: 'all',
  sort: 'updated_desc',
  page: 1,
  listData: { items: [], total: 0, groups: null },
  selectedIds: new Set(),

  // Transient UI forms & newly created secrets
  showCreate: false,
  linkingItem: null, // { type, id, name }
  revealedSecret: null, // { label, value, hint }
};

let toastTimer = null;
function showToast(msg) {
  state.toast = msg;
  render();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = '';
    render();
  }, 3200);
}

async function copyToClipboard(text, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast('Clipboard unavailable');
  }
}

async function apiFetch(path, opts = {}) {
  const headers = new Headers(opts.headers || {});
  if (opts.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (state.extSessionToken) {
    headers.set('Authorization', `Bearer ${state.extSessionToken}`);
  }
  const res = await fetch(`${BRIDGE_ORIGIN}${path}`, {
    ...opts,
    headers,
    credentials: 'include',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadExtensionState() {
  if (!IS_EXTENSION) return;
  try {
    const stored = await chrome.storage.local.get(['am_session_token', 'am_browser_id', 'am_browser_token']);
    if (stored.am_session_token) state.extSessionToken = stored.am_session_token;
    state.extStatus = await chrome.runtime.sendMessage({ type: 'GET_STATUS' }).catch(() => null);
  } catch {
    // ignore
  }
}

async function bootstrap() {
  state.loading = true;
  render();
  await loadExtensionState();
  try {
    const auth = await apiFetch('/api/v4/auth/me');
    state.signedIn = Boolean(auth.signedIn);
    state.user = auth.user || null;
    if (auth.signInUrl) state.signInUrl = auth.signInUrl;
    if (auth.extSignInUrl) state.extSignInUrl = auth.extSignInUrl;
    if (state.signedIn) {
      await loadAllFolders();
      await loadTabData();
    }
  } catch (err) {
    state.signedIn = false;
    showToast(err.message);
  } finally {
    state.loading = false;
    render();
  }
}

async function loadAllFolders() {
  const res = await apiFetch('/api/v4/folders?limit=50&offset=0&sort=name_asc');
  state.allFolders = res.items || [];
  if (!state.allFolders.some((f) => f.id === state.activeFolderId)) {
    state.activeFolderId = 'root';
    localStorage.setItem('am_bridge_folder', 'root');
  }
  const eff = await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/effective`);
  state.effective = eff;
}

async function loadTabData() {
  if (!state.signedIn) return;
  const offset = (state.page - 1) * PAGE_SIZE;
  const qs = new URLSearchParams({
    folderId: state.activeFolderId,
    scope: state.tab === 'folders' ? 'all' : state.scope,
    q: state.q,
    filter: state.filter,
    sort: state.sort,
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  const res = await apiFetch(`/api/v4/${state.tab}?${qs.toString()}`);
  state.listData = { items: res.items || [], total: Number(res.total || 0), groups: res.groups || null };
  if (IS_EXTENSION && (state.tab === 'browsers' || state.tab === 'activity')) {
    state.extStatus = await chrome.runtime.sendMessage({ type: 'GET_STATUS' }).catch(() => state.extStatus);
  }
}

function setTab(nextTab) {
  if (nextTab === state.tab) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  state.tab = nextTab;
  state.q = '';
  state.filter = 'all';
  state.page = 1;
  state.listData = { items: [], total: 0, groups: null };
  state.showCreate = false;
  state.linkingItem = null;
  state.selectedIds.clear();
  state.barsHidden = false;
  localStorage.setItem('am_bridge_tab', nextTab);
  history.replaceState(null, '', `${location.pathname}${location.search}#${nextTab}`);
  render();
  void loadTabData().then(() => render());
  window.scrollTo({ top: 0 });
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('am_bridge_theme', state.theme);
  render();
}

function toggleHand() {
  state.hand = state.hand === 'right' ? 'left' : 'right';
  document.documentElement.setAttribute('data-hand', state.hand);
  localStorage.setItem('am_bridge_hand', state.hand);
  showToast(`Switched to ${state.hand === 'left' ? 'Left-Hand' : 'Right-Hand'} controls`);
}

async function handleSignIn() {
  if (IS_EXTENSION) {
    try {
      await chrome.runtime.sendMessage({ type: 'START_SIGN_IN', url: state.extSignInUrl });
      showToast('Opening AgentMine Sign In...');
    } catch {
      window.open(state.extSignInUrl, '_blank');
    }
    return;
  }
  window.location.href = state.signInUrl;
}

async function handleSignOut() {
  try {
    await apiFetch('/api/v4/auth/signout', { method: 'POST' });
  } catch {
    // ignore
  }
  state.signedIn = false;
  state.user = null;
  state.extSessionToken = '';
  state.revealedSecret = null;
  if (IS_EXTENSION) {
    await chrome.storage.local.remove(['am_session_token']);
    await chrome.runtime.sendMessage({ type: 'SIGN_OUT' }).catch(() => {});
  }
  showToast('Signed out');
  render();
}

async function handleTogglePause() {
  if (!state.effective) return;
  const curPaused = Boolean(state.effective.folder?.paused);
  try {
    await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused: !curPaused }),
    });
    await loadAllFolders();
    await loadTabData();
    showToast(!curPaused ? `Paused ${state.effective.folder.path} (and subfolders)` : `Resumed ${state.effective.folder.path}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function handlePairThisBrowser() {
  if (!IS_EXTENSION) return;
  try {
    const info = await chrome.runtime.sendMessage({ type: 'GET_DEVICE_INFO' });
    const res = await apiFetch('/api/v4/browsers', {
      method: 'POST',
      body: JSON.stringify({
        id: info.browserId,
        name: `${info.browserName} on ${info.device}`,
        device: info.device,
        os: info.os,
        browserName: info.browserName,
        extVersion: info.extVersion,
        folderId: state.activeFolderId,
      }),
    });
    await chrome.runtime.sendMessage({
      type: 'SAVE_BROWSER_PAIRING',
      browserId: res.item.id,
      browserToken: res.item.browserToken,
      bridgeOrigin: BRIDGE_ORIGIN,
    });
    await loadAllFolders();
    await loadTabData();
    showToast(`Paired "${res.item.name}" to ${state.effective?.folder?.path || '/'}`);
  } catch (err) {
    showToast(err.message);
  }
}

function renderSignedOut() {
  return `
    <div class="app-shell">
      <header class="ui-topbar">
        <div class="topbar-inner">
          <div class="topbar-left">
            <span class="brand-mark">${ICONS.shield} Browser Bridge</span>
          </div>
          <div class="topbar-right">
            <button type="button" class="btn icon-only" data-action="toggle-theme" aria-label="Toggle Light or Dark theme">
              ${state.theme === 'dark' ? ICONS.sun : ICONS.moon}
            </button>
            ${
              IS_POPUP
                ? `<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${ICONS.ext}</button>`
                : ''
            }
          </div>
        </div>
      </header>

      <main class="main-wrap">
        <section class="card front-door">
          <div>
            <h1 class="card-title" style="font-size:18px;">AgentMine Browser Bridge</h1>
            <p class="card-sub" style="font-size:13px; margin-top:6px;">
              Control your browsers over an authenticated API with folder-scoped Users, Browsers, and Permissions.
            </p>
          </div>

          <button type="button" class="btn primary lg" data-action="sign-in" style="width:100%;">
            Sign in with AgentMine
          </button>

          <div class="ag-kv-grid">
            <div class="ag-kv-label">Model</div>
            <div class="ag-kv-val">Folders, Users, Browsers, Permissions</div>
            <div class="ag-kv-label">Safety</div>
            <div class="ag-kv-val">Default-deny with permanent payment and banking blocks</div>
            <div class="ag-kv-label">Version</div>
            <div class="ag-kv-val">4.0.0</div>
          </div>

          <div class="action-group" style="padding-top:4px;">
            <a class="btn" href="${BRIDGE_ORIGIN}/downloads/agentmine-browser-bridge.zip" download>Download Extension (.zip)</a>
            <a class="btn" href="${BRIDGE_ORIGIN}/privacy" target="_blank" rel="noreferrer">Privacy</a>
          </div>
        </section>
      </main>
    </div>
  `;
}

function renderTopbar() {
  const folderOptions = state.allFolders
    .map(
      (f) =>
        `<option value="${esc(f.id)}" ${f.id === state.activeFolderId ? 'selected' : ''}>${esc(f.path)}${f.effectivePaused ? ' (Paused)' : ''}</option>`,
    )
    .join('');

  const isDirectPaused = Boolean(state.effective?.folder?.paused);
  const isEffPaused = Boolean(state.effective?.isPaused);

  return `
    <header class="ui-topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <select class="folder-picker" data-action="select-folder" aria-label="Active folder">
            ${folderOptions || '<option value="root">/</option>'}
          </select>
          <button
            type="button"
            class="btn ${isEffPaused ? 'warn' : ''}"
            data-action="toggle-pause"
            aria-label="${isDirectPaused ? 'Resume folder' : 'Pause folder'}"
            title="${isDirectPaused ? 'Resume folder' : 'Pause folder and subfolders'}"
          >
            ${isDirectPaused ? ICONS.play : ICONS.pause}
            <span>${isDirectPaused ? 'Resume' : 'Pause'}</span>
          </button>
        </div>

        <div class="topbar-right">
          <button type="button" class="btn" data-action="toggle-hand" aria-label="Switch Left or Right hand controls">
            ${ICONS.hand}
            <span>${state.hand === 'left' ? 'L' : 'R'}</span>
          </button>
          <button type="button" class="btn icon-only" data-action="toggle-theme" aria-label="Toggle Light or Dark theme">
            ${state.theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>
          ${
            IS_POPUP
              ? `<button type="button" class="btn icon-only" data-action="open-full" aria-label="Open in full tab">${ICONS.ext}</button>`
              : ''
          }
          <button type="button" class="btn icon-only" data-action="sign-out" aria-label="Sign Out" title="Sign Out">
            ${ICONS.logout}
          </button>
        </div>
      </div>
    </header>
  `;
}

function renderBottomNav() {
  const tabs = [
    { id: 'folders', label: 'Folders', icon: ICONS.folder },
    { id: 'users', label: 'Users', icon: ICONS.users },
    { id: 'browsers', label: 'Browsers', icon: ICONS.browser },
    { id: 'permissions', label: 'Permissions', icon: ICONS.shield },
    { id: 'activity', label: 'Activity', icon: ICONS.activity },
  ];
  return `
    <nav class="ui-bottom-nav" id="bottomNav" aria-label="Main sections">
      <div class="nav-grid">
        ${tabs
          .map(
            (t) => `
            <button type="button" class="nav-btn ${state.tab === t.id ? 'active' : ''}" data-nav="${t.id}">
              ${t.icon}
              <span>${t.label}</span>
            </button>`,
          )
          .join('')}
      </div>
    </nav>
  `;
}

function renderCreateForm() {
  if (!state.showCreate) return '';
  if (state.tab === 'folders') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Folder name (e.g., Marketing or Client-A)" required />
        <div class="action-group">
          <button type="submit" class="btn primary">Create Folder inside ${esc(state.effective?.folder?.path || '/')}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  if (state.tab === 'users') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Name (e.g., Content Scheduler Key)" required />
          <select class="select" name="kind">
            <option value="api_key">Type: API Key</option>
            <option value="human">Type: Human Member</option>
          </select>
        </div>
        <input class="input" name="email" type="email" placeholder="Email (optional, for human members)" />
        <div class="action-group">
          <button type="submit" class="btn primary">Create & Link to ${esc(state.effective?.folder?.path || '/')}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  if (state.tab === 'browsers') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Browser label (e.g., Studio Chrome)" required />
        <div class="toolbar-grid cols-2">
          <input class="input" name="device" placeholder="Device (e.g., MiniPC or Pixel)" />
          <input class="input" name="os" placeholder="OS (e.g., Linux, Android, macOS)" />
        </div>
        <div class="action-group">
          <button type="submit" class="btn primary">Register Browser</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  if (state.tab === 'permissions') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Permission name (e.g., Facebook Auto)" />
          <select class="select" name="mode">
            <option value="ask">Mode: Ask First (1-tap)</option>
            <option value="auto">Mode: Auto</option>
            <option value="blocked">Mode: Blocked</option>
          </select>
        </div>
        <input class="input" name="domains" placeholder="Domains comma-separated (e.g., facebook.com, x.com or *)" required />
        <div class="action-checks">
          <label class="action-check-item"><input type="checkbox" name="actions" value="read" checked /> Read</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="interact" /> Interact</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="publish" /> Publish</label>
          <label class="action-check-item"><input type="checkbox" name="actions" value="manage" /> Manage</label>
        </div>
        <div class="action-group">
          <button type="submit" class="btn primary">Save Permission</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  return '';
}

function renderLinkModal() {
  if (!state.linkingItem) return '';
  const { type, id, name } = state.linkingItem;
  const folderOptions = state.allFolders
    .map((f) => `<option value="${esc(f.id)}">${esc(f.path)}</option>`)
    .join('');
  return `
    <form class="card" id="linkForm">
      <div class="card-head">
        <div>
          <h2 class="card-title">Link "${esc(name)}" to Folder</h2>
          <p class="card-sub">Creates a direct link without duplicating the item.</p>
        </div>
        <button type="button" class="btn" data-action="close-link">Close</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" name="folderId">${folderOptions}</select>
        <button type="submit" class="btn primary">Add Direct Link</button>
      </div>
      <input type="hidden" name="targetType" value="${esc(type)}" />
      <input type="hidden" name="targetId" value="${esc(id)}" />
    </form>
  `;
}

function renderBatchBar() {
  const count = state.selectedIds.size;
  if (count === 0 || state.tab === 'activity') return '';
  const folderOptions = state.allFolders
    .map((f) => `<option value="${esc(f.id)}">${esc(f.path)}</option>`)
    .join('');
  return `
    <div class="card">
      <div class="card-head">
        <span class="card-title">${count} selected</span>
        <button type="button" class="btn" data-action="clear-selection">Clear</button>
      </div>
      <div class="toolbar-grid cols-2">
        <select class="select" id="batchTargetFolder">${folderOptions}</select>
        <div class="action-group">
          <button type="button" class="btn" data-batch="link">${ICONS.link} Link</button>
          ${state.tab !== 'folders' ? '<button type="button" class="btn" data-batch="unlink">Unlink Here</button>' : ''}
          <button type="button" class="btn danger" data-batch="delete">${ICONS.trash} Delete</button>
        </div>
      </div>
    </div>
  `;
}

function renderToolbar() {
  const isActivity = state.tab === 'activity';
  const filterOptions = {
    folders: '<option value="all">Status: All</option><option value="active">Active</option><option value="paused">Paused</option>',
    users: '<option value="all">Type: All</option><option value="api_key">API Keys</option><option value="human">Humans</option><option value="revoked">Revoked</option>',
    browsers: '<option value="all">Status: All</option><option value="online">Online</option><option value="offline">Offline</option>',
    permissions: '<option value="all">Mode: All</option><option value="auto">Auto</option><option value="ask">Ask First</option><option value="blocked">Blocked</option>',
    activity: '<option value="all">Outcome: All</option><option value="allowed">Allowed</option><option value="ask">Ask First</option><option value="denied">Denied</option>',
  };

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h1 class="card-title" style="font-size:16px; text-transform:capitalize;">${esc(state.tab)}</h1>
          <p class="card-sub">
            ${
              state.tab === 'folders'
                ? `Active path: ${esc(state.effective?.folder?.path || '/')} (downward inheritance)`
                : state.tab === 'activity'
                  ? 'Live authorization & execution history'
                  : `Scoped to ${esc(state.effective?.folder?.path || '/')} or all items`
            }
          </p>
        </div>
        <div class="action-group">
          ${
            state.tab === 'browsers' && IS_EXTENSION
              ? `<button type="button" class="btn primary" data-action="pair-browser">${ICONS.plus} Pair This Browser</button>`
              : !isActivity
                ? `<button type="button" class="btn primary" data-action="toggle-create">${ICONS.plus} New</button>`
                : `<button type="button" class="btn" data-action="refresh">Refresh</button>`
          }
        </div>
      </div>

      ${renderCreateForm()}

      <div class="toolbar-grid cols-3">
        <input class="input" id="searchInput" type="search" value="${esc(state.q)}" placeholder="Search ${esc(state.tab)}..." />
        <select class="select" id="filterSelect" aria-label="Filter items">
          ${filterOptions[state.tab] || ''}
        </select>
        ${
          state.tab !== 'folders' && state.tab !== 'activity'
            ? `<select class="select" id="scopeSelect" aria-label="Folder scope">
                <option value="effective" ${state.scope === 'effective' ? 'selected' : ''}>Scope: Effective Here</option>
                <option value="direct" ${state.scope === 'direct' ? 'selected' : ''}>Scope: Direct Here</option>
                <option value="all" ${state.scope === 'all' ? 'selected' : ''}>Scope: All Folders</option>
              </select>`
            : `<select class="select" id="sortSelect" aria-label="Sort order">
                <option value="updated_desc" ${state.sort === 'updated_desc' ? 'selected' : ''}>Sort: Newest</option>
                <option value="name_asc" ${state.sort === 'name_asc' ? 'selected' : ''}>Sort: Name A-Z</option>
                <option value="updated_asc" ${state.sort === 'updated_asc' ? 'selected' : ''}>Sort: Oldest</option>
              </select>`
        }
      </div>
    </section>
  `;
}

function renderEffectiveSummary() {
  if (state.tab !== 'folders' || !state.effective) return '';
  const eff = state.effective;
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Effective Access at ${esc(eff.folder.path)}</h2>
          <p class="card-sub">Inherited downward from root to this folder (never pulls in subfolders).</p>
        </div>
        <span class="badge ${eff.isPaused ? 'danger' : 'ok'}">${eff.isPaused ? 'Paused' : 'Active'}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Chain</div>
        <div class="ag-kv-val mono">${esc(eff.ancestors.map((a) => a.path).join(' -> '))}</div>
        <div class="ag-kv-label">Users</div>
        <div class="ag-kv-val">${eff.users.length} active (${eff.users.filter((u) => u.inherited).length} inherited)</div>
        <div class="ag-kv-label">Browsers</div>
        <div class="ag-kv-val">${eff.browsers.length} paired (${eff.browsers.filter((b) => b.status === 'online').length} online)</div>
        <div class="ag-kv-label">Permissions</div>
        <div class="ag-kv-val">${eff.permissions.length} ${eff.permissions.length === 1 ? 'rule' : 'rules'} (${eff.permissions.filter((p) => p.inherited).length} inherited)</div>
      </div>
    </section>
  `;
}

function renderItemCard(item) {
  const checked = state.selectedIds.has(item.id) ? 'checked' : '';

  if (state.tab === 'folders') {
    const isCurrent = item.id === state.activeFolderId;
    return `
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            ${item.id !== 'root' ? `<input type="checkbox" data-select="${esc(item.id)}" ${checked} aria-label="Select folder" />` : ''}
            <div>
              <h2 class="card-title mono">${esc(item.path)}</h2>
            </div>
          </div>
          <span class="badge ${item.effectivePaused ? 'danger' : isCurrent ? 'ok' : ''}">
            ${item.effectivePaused ? 'Paused' : isCurrent ? 'Selected' : 'Active'}
          </span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Users</div>
          <div class="ag-kv-val">${item.counts?.users ?? 0}</div>
          <div class="ag-kv-label">Browsers</div>
          <div class="ag-kv-val">${item.counts?.browsers ?? 0}</div>
          <div class="ag-kv-label">Permissions</div>
          <div class="ag-kv-val">${item.counts?.permissions ?? 0}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn ${isCurrent ? 'primary' : ''}" data-open-folder="${esc(item.id)}" ${isCurrent ? 'disabled' : ''}>
              ${isCurrent ? 'Current' : 'Open'}
            </button>
            <button type="button" class="btn" data-pause-folder="${esc(item.id)}" data-paused="${item.paused ? '1' : '0'}">
              ${item.paused ? 'Resume' : 'Pause'}
            </button>
            ${
              item.id !== 'root'
                ? `<button type="button" class="btn" data-link-open="folder" data-id="${esc(item.id)}" data-name="${esc(item.path)}">${ICONS.link} Link</button>`
                : ''
            }
          </div>
          ${
            item.id !== 'root'
              ? `<button type="button" class="btn danger" data-delete-item="folders" data-id="${esc(item.id)}" data-name="${esc(item.path)}">${ICONS.trash}</button>`
              : ''
          }
        </div>
      </article>
    `;
  }

  if (state.tab === 'users') {
    const foldersList = (item.backlinks || []).map((b) => b.path).join(', ') || 'None';
    return `
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${esc(item.id)}" ${checked} aria-label="Select user" />
            <div>
              <h2 class="card-title">${esc(item.name)}</h2>
              <p class="card-sub">${item.kind === 'api_key' ? 'API Key' : 'Human Account'}</p>
            </div>
          </div>
          <span class="badge ${item.status === 'active' ? 'ok' : 'danger'}">${esc(item.status)}</span>
        </div>

        <div class="ag-kv-grid">
          ${item.keyPrefix ? `<div class="ag-kv-label">Key Prefix</div><div class="ag-kv-val mono">${esc(item.keyPrefix)}</div>` : ''}
          ${item.email ? `<div class="ag-kv-label">Email</div><div class="ag-kv-val">${esc(item.email)}</div>` : ''}
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${item.inherited ? `Inherited from ${esc(item.sourceFolderPath)}` : 'Direct'}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${esc(foldersList)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="user" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.link} Link</button>
            <button type="button" class="btn" data-toggle-user="${esc(item.id)}" data-status="${esc(item.status)}">
              ${item.status === 'active' ? 'Revoke' : 'Restore'}
            </button>
          </div>
          <div class="action-group">
            ${
              !item.inherited && (item.backlinks || []).some((b) => b.folderId === state.activeFolderId)
                ? `<button type="button" class="btn" data-unlink="user" data-id="${esc(item.id)}">Unlink</button>`
                : ''
            }
            <button type="button" class="btn danger" data-delete-item="users" data-id="${esc(item.id)}" data-name="${esc(item.name)}" data-refs="${(item.backlinks || []).length}">${ICONS.trash}</button>
          </div>
        </div>
      </article>
    `;
  }

  if (state.tab === 'browsers') {
    const foldersList = (item.backlinks || []).map((b) => b.path).join(', ') || 'None';
    return `
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${esc(item.id)}" ${checked} aria-label="Select browser" />
            <div>
              <h2 class="card-title">${esc(item.name)}</h2>
              <p class="card-sub mono">${esc(item.id)}</p>
            </div>
          </div>
          <span class="badge ${item.status === 'online' ? 'ok' : ''}">${esc(item.status)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Device</div>
          <div class="ag-kv-val">${esc(item.device)} (${esc(item.os)})</div>
          <div class="ag-kv-label">Browser</div>
          <div class="ag-kv-val">${esc(item.browserName)} v${esc(item.extVersion)}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${item.inherited ? `Inherited from ${esc(item.sourceFolderPath)}` : 'Direct'}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${esc(foldersList)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="browser" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.link} Link</button>
            <button type="button" class="btn" data-copy-val="${esc(item.id)}">${ICONS.copy} Copy ID</button>
          </div>
          <div class="action-group">
            ${
              !item.inherited && (item.backlinks || []).some((b) => b.folderId === state.activeFolderId)
                ? `<button type="button" class="btn" data-unlink="browser" data-id="${esc(item.id)}">Unlink</button>`
                : ''
            }
            <button type="button" class="btn danger" data-delete-item="browsers" data-id="${esc(item.id)}" data-name="${esc(item.name)}" data-refs="${(item.backlinks || []).length}">${ICONS.trash}</button>
          </div>
        </div>
      </article>
    `;
  }

  if (state.tab === 'permissions') {
    const foldersList = (item.backlinks || []).map((b) => b.path).join(', ') || 'None';
    const badgeCls = item.mode === 'auto' ? 'ok' : item.mode === 'blocked' ? 'danger' : 'warn';
    return `
      <article class="card">
        <div class="card-head">
          <div class="check-row">
            <input type="checkbox" data-select="${esc(item.id)}" ${checked} aria-label="Select permission" />
            <h2 class="card-title">${esc(item.name)}</h2>
          </div>
          <span class="badge ${badgeCls}">${esc(item.mode)}</span>
        </div>

        <div class="ag-kv-grid">
          <div class="ag-kv-label">Actions</div>
          <div class="ag-kv-val">${esc((item.actions || []).join(', '))}</div>
          <div class="ag-kv-label">Domains</div>
          <div class="ag-kv-val mono">${esc((item.domains || []).join(', '))}</div>
          <div class="ag-kv-label">Source</div>
          <div class="ag-kv-val">${item.inherited ? `Inherited from ${esc(item.sourceFolderPath)}` : 'Direct'}</div>
          <div class="ag-kv-label">Folders</div>
          <div class="ag-kv-val mono">${esc(foldersList)}</div>
        </div>

        <div class="card-actions">
          <div class="action-group">
            <button type="button" class="btn" data-link-open="permission" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.link} Link</button>
            <button type="button" class="btn" data-cycle-mode="${esc(item.id)}" data-mode="${esc(item.mode)}">Cycle Mode</button>
          </div>
          <div class="action-group">
            ${
              !item.inherited && (item.backlinks || []).some((b) => b.folderId === state.activeFolderId)
                ? `<button type="button" class="btn" data-unlink="permission" data-id="${esc(item.id)}">Unlink</button>`
                : ''
            }
            <button type="button" class="btn danger" data-delete-item="permissions" data-id="${esc(item.id)}" data-name="${esc(item.name)}" data-refs="${(item.backlinks || []).length}">${ICONS.trash}</button>
          </div>
        </div>
      </article>
    `;
  }

  // Activity item
  const badgeCls = item.outcome === 'allowed' ? 'ok' : item.outcome === 'denied' ? 'danger' : 'warn';
  const tsText = String(item.timestamp || '').replace('T', ' ').slice(0, 19) || 'Just now';
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title mono">${esc(item.action || 'action')}</h2>
          <p class="card-sub">${esc(tsText)}</p>
        </div>
        <span class="badge ${badgeCls}">${esc(item.outcome)}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Caller</div>
        <div class="ag-kv-val">${esc(item.callerName || item.callerId || 'System')}</div>
        <div class="ag-kv-label">Target</div>
        <div class="ag-kv-val mono">${esc(item.targetUrl || item.browserId || '-')}</div>
        <div class="ag-kv-label">Detail</div>
        <div class="ag-kv-val">${esc(item.detail)}</div>
        <div class="ag-kv-label">Latency</div>
        <div class="ag-kv-val">${item.latencyMs} ms</div>
      </div>
    </article>
  `;
}

function renderDevTelemetry() {
  if (state.tab !== 'activity') return '';
  const memMb =
    typeof performance !== 'undefined' && performance.memory
      ? `${(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB`
      : 'Browser managed';
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Resource Telemetry (Dev)</h2>
          <p class="card-sub">Disabled by default for store builds. Toggle on to inspect runtime health.</p>
        </div>
        <button type="button" class="btn ${state.devTelemetry ? 'primary' : ''}" data-action="toggle-telemetry">
          ${state.devTelemetry ? 'On' : 'Off'}
        </button>
      </div>
      ${
        state.devTelemetry
          ? `<div class="ag-kv-grid">
              <div class="ag-kv-label">Runtime</div>
              <div class="ag-kv-val">${IS_EXTENSION ? 'MV3 Extension (Event-Driven WS)' : 'Web Dashboard'}</div>
              <div class="ag-kv-label">WS Status</div>
              <div class="ag-kv-val">${esc(state.extStatus?.wsState || 'N/A (Web view)')}</div>
              <div class="ag-kv-label">Reconnects</div>
              <div class="ag-kv-val">${esc(state.extStatus?.reconnectCount ?? 0)}</div>
              <div class="ag-kv-label">JS Heap</div>
              <div class="ag-kv-val">${esc(memMb)}</div>
            </div>`
          : ''
      }
    </section>
  `;
}

function renderPager() {
  const total = state.listData.total;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return `
    <div class="card pager">
      <span>Page ${state.page} of ${totalPages} (${total} total)</span>
      <div class="action-group">
        <button type="button" class="btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
        <button type="button" class="btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.loading) {
    root.innerHTML = `<div class="main-wrap"><div class="card"><span class="card-sub">Loading Browser Bridge...</span></div></div>`;
    return;
  }

  if (!state.signedIn) {
    root.innerHTML = `${renderSignedOut()}${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}`;
    bindEvents();
    return;
  }

  const effPaused = Boolean(state.effective?.isPaused);
  const pausedBanner = effPaused
    ? `<div class="paused-banner">
         <span>Paused at ${esc(state.effective?.pausedBy?.path || '/')} — API commands blocked here and in subfolders.</span>
         <button type="button" class="btn" data-action="resume-ancestor" data-id="${esc(state.effective?.pausedBy?.id || state.activeFolderId)}">Resume</button>
       </div>`
    : '';

  const revealedBox = state.revealedSecret
    ? `<div class="secret-reveal">
         <div class="card-head">
           <span class="card-title">${esc(state.revealedSecret.label)} (shown once)</span>
           <button type="button" class="btn" data-action="dismiss-secret">Done</button>
         </div>
         <div class="mono" style="word-break:break-all;">${esc(state.revealedSecret.value)}</div>
         <div class="action-group">
           <button type="button" class="btn primary" data-copy-val="${esc(state.revealedSecret.value)}">${ICONS.copy} Copy Key</button>
         </div>
       </div>`
    : '';

  const listHtml =
    state.listData.items.length > 0
      ? state.listData.items.map(renderItemCard).join('')
      : `<div class="card"><p class="card-sub" style="text-align:center;">No ${esc(state.tab)} match this view yet.</p></div>`;

  root.innerHTML = `
    <div class="app-shell ${state.barsHidden ? 'bars-hidden' : ''}">
      ${renderTopbar()}
      ${renderBottomNav()}
      <main class="main-wrap">
        ${pausedBanner}
        ${revealedBox}
        ${renderLinkModal()}
        ${renderToolbar()}
        ${renderEffectiveSummary()}
        ${renderBatchBar()}
        ${listHtml}
        ${renderPager()}
        ${renderDevTelemetry()}
      </main>
      ${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}
    </div>
  `;
  bindEvents();
}

function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.getAttribute('data-nav')));
  });

  document.querySelector('[data-action="sign-in"]')?.addEventListener('click', handleSignIn);
  document.querySelector('[data-action="sign-out"]')?.addEventListener('click', handleSignOut);
  document.querySelector('[data-action="toggle-theme"]')?.addEventListener('click', toggleTheme);
  document.querySelector('[data-action="toggle-hand"]')?.addEventListener('click', toggleHand);
  document.querySelector('[data-action="toggle-pause"]')?.addEventListener('click', handleTogglePause);
  document.querySelector('[data-action="pair-browser"]')?.addEventListener('click', handlePairThisBrowser);
  document.querySelector('[data-action="open-full"]')?.addEventListener('click', () => {
    if (IS_EXTENSION) chrome.tabs.create({ url: chrome.runtime.getURL('popup/popup.html?full=1') });
  });

  document.querySelector('[data-action="select-folder"]')?.addEventListener('change', async (e) => {
    state.activeFolderId = e.target.value;
    state.page = 1;
    state.selectedIds.clear();
    localStorage.setItem('am_bridge_folder', state.activeFolderId);
    await loadAllFolders();
    await loadTabData();
    render();
  });

  document.querySelector('[data-action="resume-ancestor"]')?.addEventListener('click', async (e) => {
    const id = e.currentTarget.getAttribute('data-id');
    await apiFetch(`/api/v4/folders/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused: false }),
    });
    await loadAllFolders();
    await loadTabData();
    showToast('Folder resumed');
  });

  document.querySelector('[data-action="toggle-create"]')?.addEventListener('click', () => {
    state.showCreate = !state.showCreate;
    render();
  });
  document.querySelector('[data-action="close-create"]')?.addEventListener('click', () => {
    state.showCreate = false;
    render();
  });
  document.querySelector('[data-action="close-link"]')?.addEventListener('click', () => {
    state.linkingItem = null;
    render();
  });
  document.querySelector('[data-action="dismiss-secret"]')?.addEventListener('click', () => {
    state.revealedSecret = null;
    render();
  });
  document.querySelector('[data-action="refresh"]')?.addEventListener('click', async () => {
    await loadTabData();
    showToast('Refreshed');
  });
  document.querySelector('[data-action="toggle-telemetry"]')?.addEventListener('click', () => {
    state.devTelemetry = !state.devTelemetry;
    localStorage.setItem('am_bridge_dev_telemetry', state.devTelemetry ? '1' : '0');
    render();
  });
  document.querySelector('[data-action="clear-selection"]')?.addEventListener('click', () => {
    state.selectedIds.clear();
    render();
  });

  // Search, filter, scope, sort
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('change', async (e) => {
      state.q = e.target.value;
      state.page = 1;
      await loadTabData();
      render();
    });
  }
  document.getElementById('filterSelect')?.addEventListener('change', async (e) => {
    state.filter = e.target.value;
    state.page = 1;
    await loadTabData();
    render();
  });
  document.getElementById('scopeSelect')?.addEventListener('change', async (e) => {
    state.scope = e.target.value;
    state.page = 1;
    await loadTabData();
    render();
  });
  document.getElementById('sortSelect')?.addEventListener('change', async (e) => {
    state.sort = e.target.value;
    state.page = 1;
    await loadTabData();
    render();
  });

  // Create form submit
  document.getElementById('createForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      let body;
      if (state.tab === 'folders') {
        body = { name: fd.get('name'), parentId: state.activeFolderId };
      } else if (state.tab === 'users') {
        body = { name: fd.get('name'), kind: fd.get('kind'), email: fd.get('email'), folderId: state.activeFolderId };
      } else if (state.tab === 'browsers') {
        body = {
          name: fd.get('name'),
          device: fd.get('device') || 'Desktop',
          os: fd.get('os') || 'Linux',
          folderId: state.activeFolderId,
        };
      } else if (state.tab === 'permissions') {
        body = {
          name: fd.get('name'),
          mode: fd.get('mode'),
          domains: String(fd.get('domains') || '').split(','),
          actions: fd.getAll('actions'),
          folderId: state.activeFolderId,
        };
      }
      const res = await apiFetch(`/api/v4/${state.tab}`, { method: 'POST', body: JSON.stringify(body) });
      state.showCreate = false;
      if (res.item?.apiKey) {
        state.revealedSecret = { label: `API Key for ${res.item.name}`, value: res.item.apiKey };
      } else if (res.item?.browserToken) {
        state.revealedSecret = { label: `Browser Token for ${res.item.name}`, value: res.item.browserToken };
      }
      await loadAllFolders();
      await loadTabData();
      showToast(`Created "${res.item?.name || 'item'}"`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Direct link form submit
  document.getElementById('linkForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await apiFetch(`/api/v4/folders/${encodeURIComponent(String(fd.get('folderId')))}/link`, {
        method: 'POST',
        body: JSON.stringify({ targetType: fd.get('targetType'), targetId: fd.get('targetId') }),
      });
      state.linkingItem = null;
      await loadAllFolders();
      await loadTabData();
      showToast('Direct link added');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Card actions
  document.querySelectorAll('[data-open-folder]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.activeFolderId = btn.getAttribute('data-open-folder');
      localStorage.setItem('am_bridge_folder', state.activeFolderId);
      await loadAllFolders();
      await loadTabData();
      render();
    });
  });

  document.querySelectorAll('[data-pause-folder]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-pause-folder');
      const cur = btn.getAttribute('data-paused') === '1';
      await apiFetch(`/api/v4/folders/${encodeURIComponent(id)}/pause`, {
        method: 'POST',
        body: JSON.stringify({ paused: !cur }),
      });
      await loadAllFolders();
      await loadTabData();
      showToast(!cur ? 'Folder paused' : 'Folder resumed');
    });
  });

  document.querySelectorAll('[data-link-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.linkingItem = {
        type: btn.getAttribute('data-link-open'),
        id: btn.getAttribute('data-id'),
        name: btn.getAttribute('data-name'),
      };
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  document.querySelectorAll('[data-unlink]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/unlink`, {
          method: 'POST',
          body: JSON.stringify({ targetType: btn.getAttribute('data-unlink'), targetId: btn.getAttribute('data-id') }),
        });
        await loadAllFolders();
        await loadTabData();
        showToast('Unlinked from current folder');
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  document.querySelectorAll('[data-delete-item]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const entity = btn.getAttribute('data-delete-item');
      const id = btn.getAttribute('data-id');
      const name = btn.getAttribute('data-name');
      const refs = Number(btn.getAttribute('data-refs') || 0);
      const warn = refs > 1 ? `Delete "${name}" everywhere? It is linked in ${refs} folders.` : `Delete "${name}" permanently?`;
      if (!window.confirm(warn)) return;
      try {
        await apiFetch(`/api/v4/${entity}/${encodeURIComponent(id)}`, { method: 'DELETE' });
        state.selectedIds.delete(id);
        await loadAllFolders();
        await loadTabData();
        showToast(`Deleted "${name}"`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  document.querySelectorAll('[data-toggle-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-toggle-user');
      const nextStatus = btn.getAttribute('data-status') === 'active' ? 'revoked' : 'active';
      await apiFetch(`/api/v4/users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadTabData();
      showToast(`User marked ${nextStatus}`);
    });
  });

  document.querySelectorAll('[data-cycle-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-cycle-mode');
      const order = ['ask', 'auto', 'blocked'];
      const cur = btn.getAttribute('data-mode');
      const next = order[(order.indexOf(cur) + 1) % order.length];
      await apiFetch(`/api/v4/permissions/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ mode: next }),
      });
      await loadAllFolders();
      await loadTabData();
      showToast(`Permission set to ${next}`);
    });
  });

  document.querySelectorAll('[data-copy-val]').forEach((btn) => {
    btn.addEventListener('click', () => copyToClipboard(btn.getAttribute('data-copy-val'), 'Copied'));
  });

  document.querySelectorAll('[data-select]').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const id = chk.getAttribute('data-select');
      if (e.target.checked) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
      render();
    });
  });

  document.querySelectorAll('[data-batch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const op = btn.getAttribute('data-batch');
      const ids = Array.from(state.selectedIds);
      if (op === 'delete' && !window.confirm(`Delete ${ids.length} selected items permanently?`)) return;
      const targetFolderId = document.getElementById('batchTargetFolder')?.value || state.activeFolderId;
      try {
        await apiFetch(`/api/v4/${state.tab}/batch`, {
          method: 'POST',
          body: JSON.stringify({ op, ids, folderId: state.activeFolderId, targetFolderId }),
        });
        state.selectedIds.clear();
        await loadAllFolders();
        await loadTabData();
        showToast(`Batch ${op} completed (${ids.length})`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  document.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.page = Math.max(1, Number(btn.getAttribute('data-page')));
      await loadTabData();
      render();
      window.scrollTo({ top: 0 });
    });
  });

  // Bottom bar horizontal swipe for Left/Right hand flip
  const nav = document.getElementById('bottomNav');
  if (nav) {
    let startX = null;
    nav.addEventListener('touchstart', (e) => {
      startX = e.touches[0]?.clientX ?? null;
    }, { passive: true });
    nav.addEventListener('touchend', (e) => {
      if (startX === null) return;
      const dx = (e.changedTouches[0]?.clientX ?? startX) - startX;
      startX = null;
      if (Math.abs(dx) > 48) toggleHand();
    }, { passive: true });
  }
}

// Scroll-aware auto-hide top & bottom bars
let lastY = 0;
window.addEventListener(
  'scroll',
  () => {
    const y = window.scrollY;
    const delta = y - lastY;
    let next = state.barsHidden;
    if (y < 40) next = false;
    else if (delta > 12 && y > 80) next = true;
    else if (delta < -6) next = false;
    lastY = y;
    if (next !== state.barsHidden) {
      state.barsHidden = next;
      const shell = document.querySelector('.app-shell');
      if (shell) shell.classList.toggle('bars-hidden', next);
    }
  },
  { passive: true },
);

if (IS_EXTENSION) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'SESSION_UPDATED') {
      void bootstrap();
    }
  });
}

void bootstrap();
