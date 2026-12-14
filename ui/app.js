/**
 * AgentMine Browser Bridge v4.1 — One Unified Surface (Web + Popup + Full Tab + Side Panel)
 * Composed on @agentmine/ui-shell (6 skins x Dark/Light, cross-subdomain sync, thumb-arc hand).
 * 4 Primitives: Folders (navigable tree), Users (real multi-user + API keys), Browsers, Permissions + Activity.
 */
import {
  SKIN_META,
  applyUiPrefs,
  attachHandSwipeGesture,
  buildUiQueryParam,
  loadUiPrefs,
  saveUiPrefs,
} from '@agentmine/ui-shell';

const BRIDGE_ORIGIN =
  location.protocol === 'chrome-extension:' ? 'https://bridge.agentmine.org' : location.origin;

const IS_EXTENSION = typeof chrome !== 'undefined' && Boolean(chrome.runtime && chrome.runtime.id);
const IS_POPUP = IS_EXTENSION && !location.search.includes('full=1') && !location.search.includes('sidepanel=1');
const PAGE_SIZE = 6;

const ICONS = {
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  browser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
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

const initialPrefs = applyUiPrefs(loadUiPrefs());

const state = {
  loading: true,
  signedIn: false,
  user: null,
  ownTenant: '',
  activeTenant: localStorage.getItem('am_bridge_tenant') || '',
  sharedTenants: [],
  accountUrl: 'https://auth.agentmine.org/account',
  signInUrl: 'https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org&auto=1',
  extSignInUrl: 'https://auth.agentmine.org/login?redirect=https%3A%2F%2Fbridge.agentmine.org%2Fauth%2Fextension-complete&auto=1',
  extSessionToken: '',
  extStatus: null,
  activeTabHost: '',

  prefs: initialPrefs,
  controlsOpen: false,
  tab: readInitialTab(),
  barsHidden: false,
  toast: '',
  devTelemetry: localStorage.getItem('am_bridge_dev_telemetry') === '1',

  // Active folder context
  activeFolderId: localStorage.getItem('am_bridge_folder') || 'root',
  allFolders: [],
  effective: null,

  // List query state (Universal SQL+POSIX)
  q: '',
  scope: 'effective',
  filter: 'all',
  sort: 'updated_desc',
  groupBy: '',
  page: 1,
  listData: { items: [], total: 0, groups: null },
  selectedIds: new Set(),

  // Drawers & live outputs
  showFilters: false,
  showCreate: false,
  editingItem: null, // { entity, item }
  linkingItem: null, // { type, id, name }
  revealedSecret: null, // { label, value }
  rpcOutput: null, // { browserName, action, ok, latencyMs, text }
};

let toastTimer = null;
let searchTimer = null;
let detachSwipe = null;

function showToast(msg) {
  state.toast = msg;
  const existing = document.getElementById('toastBox');
  if (existing) {
    existing.textContent = msg;
    existing.style.display = 'block';
  } else {
    render();
  }
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = '';
    const el = document.getElementById('toastBox');
    if (el) el.style.display = 'none';
  }, 3200);
}

function updatePrefs(patch) {
  state.prefs = applyUiPrefs(saveUiPrefs({ ...state.prefs, ...patch }));
  render();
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
  if (state.activeTenant) {
    headers.set('X-Bridge-Tenant', state.activeTenant);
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
    const stored = await chrome.storage.local.get(['am_session_token']);
    if (stored.am_session_token) state.extSessionToken = stored.am_session_token;
    state.extStatus = await chrome.runtime.sendMessage({ type: 'GET_STATUS' }).catch(() => null);
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
    const activeUrl = tabs[0]?.url || '';
    if (activeUrl.startsWith('http://') || activeUrl.startsWith('https://')) {
      state.activeTabHost = new URL(activeUrl).hostname;
    }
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
    state.ownTenant = auth.ownTenant || '';
    state.sharedTenants = auth.sharedTenants || [];
    if (auth.accountUrl) state.accountUrl = auth.accountUrl;
    if (auth.signInUrl) state.signInUrl = auth.signInUrl;
    if (auth.extSignInUrl) state.extSignInUrl = auth.extSignInUrl;

    const validTenants = new Set([state.ownTenant, ...state.sharedTenants.map((s) => s.tenant)]);
    if (!state.activeTenant || !validTenants.has(state.activeTenant)) {
      state.activeTenant = state.ownTenant;
      localStorage.setItem('am_bridge_tenant', state.activeTenant);
    }

    if (state.signedIn) {
      await loadAllFolders();
      // Principle: automate first. Installing + signing in should connect this browser with zero extra taps.
      if (IS_EXTENSION && !state.extStatus?.paired) {
        await handlePairThisBrowser({ silent: true });
        state.extStatus = await chrome.runtime.sendMessage({ type: 'GET_STATUS' }).catch(() => state.extStatus);
      }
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
  state.effective = await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/effective`);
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
    groupBy: state.groupBy,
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
  state.groupBy = '';
  state.page = 1;
  state.listData = { items: [], total: 0, groups: null };
  state.showFilters = false;
  state.showCreate = false;
  state.editingItem = null;
  state.linkingItem = null;
  state.rpcOutput = null;
  state.controlsOpen = false;
  state.selectedIds.clear();
  state.barsHidden = false;
  localStorage.setItem('am_bridge_tab', nextTab);
  history.replaceState(null, '', `${location.pathname}${location.search}#${nextTab}`);
  render();
  void loadTabData().then(() => renderListZone());
  window.scrollTo({ top: 0 });
}

async function openFolder(folderId) {
  state.activeFolderId = folderId || 'root';
  state.page = 1;
  state.selectedIds.clear();
  localStorage.setItem('am_bridge_folder', state.activeFolderId);
  await loadAllFolders();
  await loadTabData();
  render();
}

async function switchTenant(nextTenant) {
  state.activeTenant = nextTenant;
  state.activeFolderId = 'root';
  state.page = 1;
  state.controlsOpen = false;
  state.selectedIds.clear();
  localStorage.setItem('am_bridge_tenant', nextTenant);
  localStorage.setItem('am_bridge_folder', 'root');
  await loadAllFolders();
  await loadTabData();
  render();
  showToast(nextTenant === state.ownTenant ? 'Switched to your folders' : 'Switched to shared folders');
}

async function handleSignIn() {
  const uiParam = encodeURIComponent(buildUiQueryParam(state.prefs));
  if (IS_EXTENSION) {
    const target = `${state.extSignInUrl}&ui=${uiParam}`;
    try {
      await chrome.runtime.sendMessage({ type: 'START_SIGN_IN', url: target });
      showToast('Opening AgentMine Sign In...');
    } catch {
      window.open(target, '_blank');
    }
    return;
  }
  window.location.href = `${state.signInUrl}&ui=${uiParam}`;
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
  state.controlsOpen = false;
  state.revealedSecret = null;
  if (IS_EXTENSION) {
    await chrome.storage.local.remove(['am_session_token']);
    await chrome.runtime.sendMessage({ type: 'SIGN_OUT' }).catch(() => {});
  }
  render();
  showToast('Signed out');
}

async function handlePairThisBrowser(opts = {}) {
  if (!IS_EXTENSION) return;
  const silent = opts && opts.silent === true;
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
    render();
    showToast(silent ? 'This browser is connected' : `Paired "${res.item.name}" to ${state.effective?.folder?.path || '/'}`);
  } catch (err) {
    showToast(silent ? `Could not connect this browser: ${err.message}` : err.message);
  }
}

async function handleAllowActiveSite() {
  if (!state.activeTabHost) return;
  try {
    await apiFetch('/api/v4/permissions', {
      method: 'POST',
      body: JSON.stringify({
        name: `Allow ${state.activeTabHost}`,
        actions: ['read', 'interact'],
        domains: [state.activeTabHost],
        mode: 'ask',
        folderId: state.activeFolderId,
      }),
    });
    await loadAllFolders();
    await loadTabData();
    render();
    showToast(`Added Ask-First permission for ${state.activeTabHost}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function handleTestRpc(browserId, browserName, action) {
  showToast(`Running ${action} on ${browserName}...`);
  try {
    const out = await apiFetch('/api/v4/rpc', {
      method: 'POST',
      body: JSON.stringify({
        folderId: state.activeFolderId,
        browserId,
        action,
      }),
    });
    state.rpcOutput = {
      browserName,
      action,
      ok: true,
      latencyMs: out.latencyMs || 0,
      text: JSON.stringify(out.result, null, 2).slice(0, 1400),
    };
  } catch (err) {
    state.rpcOutput = {
      browserName,
      action,
      ok: false,
      latencyMs: 0,
      text: err.message,
    };
  }
  state.toast = '';
  render();
}

function buildCurlExample(browserId) {
  return `curl -X POST ${BRIDGE_ORIGIN}/api/v4/rpc \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"folderId":"${state.activeFolderId}","browserId":"${browserId}","action":"list_tabs"}'`;
}

// ---------- Renderers ----------

function renderControlsPopover() {
  if (!state.controlsOpen) return '';
  const sharedSection =
    state.signedIn && state.sharedTenants.length > 0
      ? `
      <div class="form-box" style="border-top:1px solid var(--border); padding-top:8px;">
        <span class="ag-kv-label">Folder Tree</span>
        <select class="select" data-action="switch-tenant" aria-label="Choose personal or shared folders">
          <option value="${esc(state.ownTenant)}" ${state.activeTenant === state.ownTenant ? 'selected' : ''}>My Folders (${esc(state.user?.email || 'Personal')})</option>
          ${state.sharedTenants
            .map(
              (s) =>
                `<option value="${esc(s.tenant)}" ${state.activeTenant === s.tenant ? 'selected' : ''}>Shared by ${esc(s.ownerName)}</option>`,
            )
            .join('')}
        </select>
      </div>`
      : '';

  return `
    <div class="controls-popover" id="controlsPopover">
      <div class="card-head">
        <span class="card-title">Appearance &amp; Account</span>
        <button type="button" class="btn" data-action="close-controls">Done</button>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Theme</span>
        <div class="toolbar-grid cols-2">
          <button type="button" class="btn ${state.prefs.theme === 'light' ? 'primary' : ''}" data-set-theme="light">Light</button>
          <button type="button" class="btn ${state.prefs.theme === 'dark' ? 'primary' : ''}" data-set-theme="dark">Dark</button>
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Skin</span>
        <div class="skin-grid">
          ${SKIN_META.map(
            (s) =>
              `<button type="button" class="btn ${state.prefs.skin === s.id ? 'active-soft' : ''}" data-set-skin="${s.id}">${s.label}</button>`,
          ).join('')}
        </div>
      </div>

      <div class="form-box">
        <span class="ag-kv-label">Thumb Hand</span>
        <div class="toolbar-grid cols-2">
          <button type="button" class="btn ${state.prefs.hand === 'left' ? 'primary' : ''}" data-set-hand="left">Left Hand</button>
          <button type="button" class="btn ${state.prefs.hand === 'right' ? 'primary' : ''}" data-set-hand="right">Right Hand</button>
        </div>
      </div>

      ${sharedSection}

      ${
        IS_EXTENSION
          ? `<div class="action-group" style="border-top:1px solid var(--border); padding-top:8px;">
               <button type="button" class="btn" data-action="open-web" style="flex:1;">${ICONS.ext} Web Dashboard</button>
               ${IS_POPUP ? `<button type="button" class="btn" data-action="open-full">Full Tab</button>` : ''}
             </div>`
          : ''
      }

      ${
        state.signedIn
          ? `<div class="action-group" style="border-top:1px solid var(--border); padding-top:8px; justify-content:space-between;">
               <a class="btn" href="${esc(state.accountUrl)}?ui=${encodeURIComponent(buildUiQueryParam(state.prefs))}" target="_blank" rel="noreferrer">Account</a>
               <button type="button" class="btn danger" data-action="sign-out">Sign Out</button>
             </div>`
          : ''
      }
    </div>
  `;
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
            ${
              IS_EXTENSION
                ? `<button type="button" class="btn" data-action="open-web" aria-label="Open Web Dashboard" title="Open bridge.agentmine.org">${ICONS.ext}<span>Web</span></button>`
                : ''
            }
            <button type="button" class="btn icon-only" data-action="toggle-controls" aria-label="Appearance and controls">${ICONS.sliders}</button>
          </div>
        </div>
      </header>
      ${renderControlsPopover()}
      <main class="main-wrap">
        <section class="card front-door">
          <div>
            <h1 class="card-title" style="font-size:18px;">AgentMine Browser Bridge</h1>
            <p class="card-sub" style="font-size:13px; margin-top:6px;">
              Multi-user folder access for your browsers over an authenticated API.
            </p>
          </div>

          <button type="button" class="btn primary lg" data-action="sign-in" style="width:100%;">
            Sign in with AgentMine
          </button>

          <div class="ag-kv-grid">
            <div class="ag-kv-label">Primitives</div>
            <div class="ag-kv-val">Folders, Users, Browsers, Permissions</div>
            <div class="ag-kv-label">Safety</div>
            <div class="ag-kv-val">Default-deny with permanent payment and banking blocks</div>
            <div class="ag-kv-label">Version</div>
            <div class="ag-kv-val">${esc(IS_EXTENSION ? chrome.runtime.getManifest().version : '4.1.1')}</div>
          </div>

          <div class="action-group">
            ${IS_EXTENSION ? '' : `<a class="btn" href="${BRIDGE_ORIGIN}/downloads/agentmine-browser-bridge.zip" download>Extension (.zip)</a>
            <a class="btn" href="${BRIDGE_ORIGIN}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>`}
            <a class="btn" href="${BRIDGE_ORIGIN}/privacy" target="_blank" rel="noreferrer">Privacy</a>
          </div>
        </section>
      </main>
      <div class="toast" id="toastBox" style="display:${state.toast ? 'block' : 'none'}">${esc(state.toast)}</div>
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
          <button type="button" class="btn ${isEffPaused ? 'warn' : ''}" data-action="toggle-pause">
            ${isDirectPaused ? ICONS.play : ICONS.pause}
            <span>${isDirectPaused ? 'Resume' : 'Pause'}</span>
          </button>
        </div>
        <div class="topbar-right">
          ${
            IS_EXTENSION
              ? `<button type="button" class="btn" data-action="open-web" aria-label="Open Web Dashboard" title="Open bridge.agentmine.org">${ICONS.ext}<span>Web</span></button>`
              : ''
          }
          <button type="button" class="btn" data-action="toggle-controls" aria-label="Appearance and account controls">
            ${ICONS.sliders}
            <span>Controls</span>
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

function renderFolderBrowserCard() {
  if (state.tab !== 'folders' || !state.effective) return '';
  const eff = state.effective;
  const crumbs = eff.ancestors
    .map(
      (a, idx) => `
      ${idx > 0 ? '<span class="crumb-sep">/</span>' : ''}
      <button type="button" class="crumb-btn ${a.id === eff.folder.id ? 'active' : ''}" data-open-folder="${esc(a.id)}">
        ${a.id === 'root' ? '/' : esc(a.name)}
      </button>`,
    )
    .join('');

  return `
    <section class="card">
      <div class="card-head">
        <div class="breadcrumbs">${crumbs}</div>
        <span class="badge ${eff.isPaused ? 'danger' : 'ok'}">${eff.isPaused ? 'Paused' : 'Active'}</span>
      </div>

      <div class="stat-strip">
        <button type="button" class="stat-tile" data-nav="users">
          <span class="stat-num">${eff.users.length}</span>
          <span class="stat-lbl">Users</span>
        </button>
        <button type="button" class="stat-tile" data-nav="browsers">
          <span class="stat-num">${eff.browsers.length}</span>
          <span class="stat-lbl">Browsers</span>
        </button>
        <button type="button" class="stat-tile" data-nav="permissions">
          <span class="stat-num">${eff.permissions.length}</span>
          <span class="stat-lbl">Permissions</span>
        </button>
      </div>
    </section>
  `;
}

function renderCreateOrEditForm() {
  // Edit drawer
  if (state.editingItem) {
    const { entity, item } = state.editingItem;
    const folderOpts = state.allFolders
      .filter((f) => f.id !== item.id)
      .map((f) => `<option value="${esc(f.id)}" ${f.id === (item.parentId || 'root') ? 'selected' : ''}>Parent: ${esc(f.path)}</option>`)
      .join('');

    if (entity === 'folders') {
      return `
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Folder</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${esc(item.name)}" placeholder="Folder name" required />
          <select class="select" name="parentId">${folderOpts}</select>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;
    }
    if (entity === 'users') {
      return `
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit User</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${esc(item.name)}" placeholder="User name" required />
          <input class="input" name="email" type="email" value="${esc(item.email || '')}" placeholder="Email (grants real multi-user sign-in)" />
          <select class="select" name="status">
            <option value="active" ${item.status === 'active' ? 'selected' : ''}>Status: Active</option>
            <option value="revoked" ${item.status === 'revoked' ? 'selected' : ''}>Status: Revoked</option>
          </select>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;
    }
    if (entity === 'browsers') {
      return `
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Browser</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${esc(item.name)}" placeholder="Browser label" required />
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;
    }
    if (entity === 'permissions') {
      const has = (a) => (item.actions || []).includes(a) ? 'checked' : '';
      return `
        <form class="subtle-box form-box" id="editForm">
          <div class="card-head"><span class="card-title">Edit Permission</span><button type="button" class="btn" data-action="close-edit">Cancel</button></div>
          <input class="input" name="name" value="${esc(item.name)}" placeholder="Permission name" required />
          <input class="input" name="domains" value="${esc((item.domains || []).join(', '))}" placeholder="Domains (e.g., facebook.com, x.com or *)" required />
          <select class="select" name="mode">
            <option value="ask" ${item.mode === 'ask' ? 'selected' : ''}>Mode: Ask First (1-tap)</option>
            <option value="auto" ${item.mode === 'auto' ? 'selected' : ''}>Mode: Auto</option>
            <option value="blocked" ${item.mode === 'blocked' ? 'selected' : ''}>Mode: Blocked</option>
          </select>
          <div class="action-checks">
            <label class="action-check-item"><input type="checkbox" name="actions" value="read" ${has('read')} /> Read</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="interact" ${has('interact')} /> Interact</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="publish" ${has('publish')} /> Publish</label>
            <label class="action-check-item"><input type="checkbox" name="actions" value="manage" ${has('manage')} /> Manage</label>
          </div>
          <button type="submit" class="btn primary">Save Changes</button>
        </form>
      `;
    }
  }

  if (!state.showCreate) return '';
  const parentOpts = state.allFolders
    .map((f) => `<option value="${esc(f.id)}" ${f.id === state.activeFolderId ? 'selected' : ''}>Inside: ${esc(f.path)}</option>`)
    .join('');

  if (state.tab === 'folders') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <input class="input" name="name" placeholder="Folder name (e.g., Marketing or Client-A)" required />
        <select class="select" name="parentId">${parentOpts}</select>
        <div class="action-group">
          <button type="submit" class="btn primary">Create Folder</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  if (state.tab === 'users') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Name (e.g., Scheduler Bot or Alice)" required />
          <select class="select" name="kind">
            <option value="api_key">Type: API Key</option>
            <option value="human">Type: Human (Multi-User Share)</option>
          </select>
        </div>
        <input class="input" name="email" type="email" placeholder="Teammate email (for Human multi-user access)" />
        <div class="action-group">
          <button type="submit" class="btn primary">Create &amp; Link to ${esc(state.effective?.folder?.path || '/')}</button>
          <button type="button" class="btn" data-action="close-create">Cancel</button>
        </div>
      </form>
    `;
  }
  if (state.tab === 'browsers') {
    // Web never asks users to hand-type Device/OS unless they open Advanced
    return `
      <div class="subtle-box form-box">
        <div class="card-head">
          <span class="card-title">Pair a Browser Automatically</span>
          <button type="button" class="btn" data-action="close-create">Close</button>
        </div>
        <p class="card-sub">Install the extension on Chrome, Brave, or Android Quetta, sign in with AgentMine, and tap <strong>Pair This Browser</strong>. Device, OS, Browser, and ID are detected automatically.</p>
        <div class="action-group">
          <a class="btn primary" href="${BRIDGE_ORIGIN}/downloads/agentmine-browser-bridge.zip" download>Download Extension (.zip)</a>
          <a class="btn" href="${BRIDGE_ORIGIN}/downloads/agentmine-browser-bridge.crx" download>Signed (.crx)</a>
        </div>
        <details style="margin-top:6px;">
          <summary>Advanced: Generate Manual Token (Headless / Custom Client)</summary>
          <form class="form-box" id="createForm" style="margin-top:8px;">
            <input class="input" name="name" placeholder="Browser label (e.g., Server Chrome)" required />
            <button type="submit" class="btn">Generate Browser Token</button>
          </form>
        </details>
      </div>
    `;
  }
  if (state.tab === 'permissions') {
    return `
      <form class="subtle-box form-box" id="createForm">
        <div class="toolbar-grid cols-2">
          <input class="input" name="name" placeholder="Permission name (optional)" />
          <select class="select" name="mode">
            <option value="ask">Mode: Ask First (1-tap)</option>
            <option value="auto">Mode: Auto</option>
            <option value="blocked">Mode: Blocked</option>
          </select>
        </div>
        <input class="input" name="domains" placeholder="Domains (e.g., facebook.com, x.com or *)" required />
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
          <p class="card-sub">Direct N:M link without duplicating the item.</p>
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

function renderToolbar() {
  const isActivity = state.tab === 'activity';
  const filterOptions = {
    folders: '<option value="all">Status: All</option><option value="active">Active</option><option value="paused">Paused</option>',
    users: '<option value="all">Type: All</option><option value="api_key">API Keys</option><option value="human">Humans</option><option value="revoked">Revoked</option>',
    browsers: '<option value="all">Status: All</option><option value="online">Online</option><option value="offline">Offline</option>',
    permissions: '<option value="all">Mode: All</option><option value="auto">Auto</option><option value="ask">Ask First</option><option value="blocked">Blocked</option>',
    activity: '<option value="all">Outcome: All</option><option value="allowed">Allowed</option><option value="ask">Ask First</option><option value="denied">Denied</option>',
  };

  const groupOptions = {
    folders: '<option value="">Group: None</option><option value="effectivePaused">Group: Paused State</option>',
    users: '<option value="">Group: None</option><option value="kind">Group: Type</option><option value="status">Group: Status</option>',
    browsers: '<option value="">Group: None</option><option value="status">Group: Status</option><option value="os">Group: OS</option>',
    permissions: '<option value="">Group: None</option><option value="mode">Group: Mode</option>',
    activity: '<option value="">Group: None</option><option value="outcome">Group: Outcome</option><option value="action">Group: Action</option>',
  };

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h1 class="card-title" style="font-size:16px; text-transform:capitalize;">${esc(state.tab)}</h1>
          <p class="card-sub">
            ${
              state.activeTenant !== state.ownTenant
                ? `Shared tree · ${esc(state.effective?.folder?.path || '/')}`
                : esc(state.effective?.folder?.path || '/')
            }
          </p>
        </div>
        <div class="action-group">
          ${
            IS_EXTENSION && state.activeTabHost && state.tab === 'permissions'
              ? `<button type="button" class="btn" data-action="allow-active-site">Allow ${esc(state.activeTabHost)}</button>`
              : ''
          }
          ${
            state.tab === 'browsers' && IS_EXTENSION
              ? `<button type="button" class="btn primary" data-action="pair-browser">${ICONS.plus} ${state.extStatus?.paired ? 'Re-Pair Browser' : 'Pair This Browser'}</button>`
              : !isActivity
                ? `<button type="button" class="btn primary" data-action="toggle-create">${ICONS.plus} ${state.tab === 'browsers' ? 'Pair Browser' : 'New'}</button>`
                : `<button type="button" class="btn" data-action="refresh">Refresh</button>`
          }
        </div>
      </div>

      ${renderCreateOrEditForm()}

      <div class="search-row">
        <input class="input" id="searchInput" type="search" value="${esc(state.q)}" placeholder="Search ${esc(state.tab)}..." />
        <button type="button" class="btn ${state.showFilters || state.filter !== 'all' || state.groupBy ? 'active-soft' : ''}" data-action="toggle-filters" aria-label="Toggle filters, sort, and group options">
          ${ICONS.sliders}
          <span>Filter</span>
        </button>
      </div>

      ${
        state.showFilters
          ? `<div class="toolbar-grid cols-4">
              <select class="select" id="filterSelect" aria-label="Filter items">
                ${filterOptions[state.tab] || ''}
              </select>
              <select class="select" id="sortSelect" aria-label="Sort items">
                <option value="updated_desc" ${state.sort === 'updated_desc' ? 'selected' : ''}>Sort: Newest</option>
                <option value="name_asc" ${state.sort === 'name_asc' ? 'selected' : ''}>Sort: Name A-Z</option>
                <option value="updated_asc" ${state.sort === 'updated_asc' ? 'selected' : ''}>Sort: Oldest</option>
              </select>
              ${
                state.tab !== 'folders' && state.tab !== 'activity'
                  ? `<select class="select" id="scopeSelect" aria-label="Folder scope">
                      <option value="effective" ${state.scope === 'effective' ? 'selected' : ''}>Scope: Effective Here</option>
                      <option value="direct" ${state.scope === 'direct' ? 'selected' : ''}>Scope: Direct Here</option>
                      <option value="all" ${state.scope === 'all' ? 'selected' : ''}>Scope: All Folders</option>
                    </select>`
                  : ''
              }
              <select class="select" id="groupSelect" aria-label="Group by">
                ${groupOptions[state.tab] || ''}
              </select>
            </div>`
          : ''
      }
    </section>
  `;
}

function renderGroupSummary() {
  if (!state.listData.groups || state.listData.groups.length === 0) return '';
  return `
    <div class="card">
      <span class="card-title">Grouped Summary</span>
      <div class="ag-kv-grid">
        ${state.listData.groups
          .map((g) => `<div class="ag-kv-label">${esc(g.key)}</div><div class="ag-kv-val">${g.count}</div>`)
          .join('')}
      </div>
    </div>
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
          <button type="button" class="btn" data-batch="move">Move</button>
          ${state.tab === 'permissions' ? '<button type="button" class="btn" data-batch="copy">Copy</button>' : ''}
          ${state.tab !== 'folders' ? '<button type="button" class="btn" data-batch="unlink">Unlink Here</button>' : ''}
          <button type="button" class="btn danger" data-batch="delete">${ICONS.trash} Delete</button>
        </div>
      </div>
    </div>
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
            <h2 class="card-title mono">${esc(item.path)}</h2>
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
            ${
              item.id !== 'root'
                ? `<button type="button" class="btn" data-edit-item="${esc(item.id)}">${ICONS.edit} Edit</button>`
                : ''
            }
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
              <p class="card-sub">${item.kind === 'api_key' ? 'API Key' : 'Human Account (Multi-User)'}</p>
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
            <button type="button" class="btn" data-edit-item="${esc(item.id)}">${ICONS.edit} Edit</button>
            <button type="button" class="btn" data-link-open="user" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.link} Link</button>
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
            <button type="button" class="btn primary" data-test-rpc="list_tabs" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.terminal} Test Tabs</button>
            <button type="button" class="btn" data-edit-item="${esc(item.id)}">${ICONS.edit} Edit</button>
            <button type="button" class="btn" data-link-open="browser" data-id="${esc(item.id)}" data-name="${esc(item.name)}">${ICONS.link} Link</button>
            <button type="button" class="btn" data-copy-curl="${esc(item.id)}">${ICONS.copy} API</button>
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
            <button type="button" class="btn" data-edit-item="${esc(item.id)}">${ICONS.edit} Edit</button>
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

  const badgeCls = item.outcome === 'allowed' ? 'ok' : item.outcome === 'denied' ? 'danger' : 'warn';
  const tsText = String(item.timestamp || '').replace('T', ' ').slice(0, 19) || 'Just now';
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title mono">${esc(item.action || 'action')}</h2>
          <p class="card-sub">${esc(tsText)}</p>
        </div>
        <span class="badge ${badgeCls}">${esc(item.outcome || 'info')}</span>
      </div>
      <div class="ag-kv-grid">
        <div class="ag-kv-label">Caller</div>
        <div class="ag-kv-val">${esc(item.callerName || item.callerId || 'System')}</div>
        <div class="ag-kv-label">Target</div>
        <div class="ag-kv-val mono">${esc(item.targetUrl || item.browserId || '-')}</div>
        <div class="ag-kv-label">Detail</div>
        <div class="ag-kv-val">${esc(item.detail || '-')}</div>
        <div class="ag-kv-label">Latency</div>
        <div class="ag-kv-val">${item.latencyMs ?? 0} ms</div>
      </div>
    </article>
  `;
}

function renderListAreaHtml() {
  // In Folders tab, avoid repeating the already-selected root/current folder card unless searching/filtering
  const visibleItems =
    state.tab === 'folders' && !state.q && state.filter === 'all'
      ? state.listData.items.filter((it) => it.id !== state.activeFolderId)
      : state.listData.items;
  const total = state.tab === 'folders' && !state.q && state.filter === 'all' ? Math.max(0, state.listData.total - 1) : state.listData.total;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const itemsHtml =
    visibleItems.length > 0
      ? visibleItems.map(renderItemCard).join('')
      : `<div class="card"><p class="card-sub" style="text-align:center;">${
          state.tab === 'folders'
            ? 'No subfolders yet. Tap + New to organize Users, Browsers, and Permissions into folders.'
            : `No ${esc(state.tab)} match this view yet.`
        }</p></div>`;

  return `
    ${renderGroupSummary()}
    ${renderBatchBar()}
    ${itemsHtml}
    ${
      total > PAGE_SIZE
        ? `<div class="card pager">
            <span>Page ${state.page} of ${totalPages} (${total} total)</span>
            <div class="action-group">
              <button type="button" class="btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
              <button type="button" class="btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>Next</button>
            </div>
          </div>`
        : ''
    }
  `;
}

function renderListZone() {
  const zone = document.getElementById('listZone');
  if (!zone) {
    render();
    return;
  }
  zone.innerHTML = renderListAreaHtml();
  bindListEvents(zone);
}

function renderRpcOutputCard() {
  if (!state.rpcOutput) return '';
  const r = state.rpcOutput;
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">Live API Test: ${esc(r.action)} on ${esc(r.browserName)}</h2>
          <p class="card-sub">${r.ok ? `Succeeded in ${r.latencyMs} ms` : 'Failed'}</p>
        </div>
        <button type="button" class="btn" data-action="dismiss-rpc">Close</button>
      </div>
      <pre class="code-block">${esc(r.text)}</pre>
    </section>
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
          <p class="card-sub">Off by default for store builds. Toggle on to inspect runtime health.</p>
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

function render() {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.loading) {
    root.innerHTML = `<div class="main-wrap"><div class="card"><span class="card-sub">Loading Browser Bridge...</span></div></div>`;
    return;
  }

  if (!state.signedIn) {
    root.innerHTML = renderSignedOut();
    bindShellEvents();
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

  root.innerHTML = `
    <div class="app-shell ${state.barsHidden ? 'bars-hidden' : ''}">
      ${renderTopbar()}
      ${renderControlsPopover()}
      ${renderBottomNav()}
      <main class="main-wrap">
        ${pausedBanner}
        ${revealedBox}
        ${renderRpcOutputCard()}
        ${renderLinkModal()}
        ${renderToolbar()}
        ${renderFolderBrowserCard()}
        <div id="listZone" style="display:flex; flex-direction:column; gap:12px;">
          ${renderListAreaHtml()}
        </div>
        ${renderDevTelemetry()}
      </main>
      <div class="toast" id="toastBox" style="display:${state.toast ? 'block' : 'none'}">${esc(state.toast)}</div>
    </div>
  `;

  // Sync select values cleanly
  const fsel = document.getElementById('filterSelect');
  if (fsel) fsel.value = state.filter;
  const gsel = document.getElementById('groupSelect');
  if (gsel) gsel.value = state.groupBy;

  bindShellEvents();
  bindListEvents(document.getElementById('listZone'));
}

function bindShellEvents() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.getAttribute('data-nav')));
  });

  document.querySelector('[data-action="sign-in"]')?.addEventListener('click', handleSignIn);
  document.querySelector('[data-action="sign-out"]')?.addEventListener('click', handleSignOut);
  document.querySelector('[data-action="toggle-controls"]')?.addEventListener('click', () => {
    state.controlsOpen = !state.controlsOpen;
    render();
  });
  document.querySelector('[data-action="close-controls"]')?.addEventListener('click', () => {
    state.controlsOpen = false;
    render();
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => updatePrefs({ theme: btn.getAttribute('data-set-theme') }));
  });
  document.querySelectorAll('[data-set-skin]').forEach((btn) => {
    btn.addEventListener('click', () => updatePrefs({ skin: btn.getAttribute('data-set-skin') }));
  });
  document.querySelectorAll('[data-set-hand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-set-hand');
      updatePrefs({ hand: next });
      showToast(`Switched to ${next === 'left' ? 'Left-Hand' : 'Right-Hand'} controls`);
    });
  });

  document.querySelector('[data-action="switch-tenant"]')?.addEventListener('change', (e) => {
    void switchTenant(e.target.value);
  });

  document.querySelector('[data-action="open-web"]')?.addEventListener('click', () => {
    const target = `${BRIDGE_ORIGIN}/?ui=${encodeURIComponent(buildUiQueryParam(state.prefs))}#${state.tab}`;
    if (IS_EXTENSION) chrome.tabs.create({ url: target });
    else window.open(target, '_blank', 'noopener,noreferrer');
  });

  document.querySelector('[data-action="open-full"]')?.addEventListener('click', () => {
    if (IS_EXTENSION) chrome.tabs.create({ url: chrome.runtime.getURL('popup/popup.html?full=1') });
  });

  document.querySelector('[data-action="select-folder"]')?.addEventListener('change', (e) => {
    void openFolder(e.target.value);
  });

  document.querySelectorAll('.breadcrumbs [data-open-folder], .card [data-open-folder]').forEach((btn) => {
    btn.addEventListener('click', () => void openFolder(btn.getAttribute('data-open-folder')));
  });

  document.querySelector('[data-action="toggle-pause"]')?.addEventListener('click', async () => {
    const curPaused = Boolean(state.effective?.folder?.paused);
    await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused: !curPaused }),
    });
    await loadAllFolders();
    await loadTabData();
    render();
    showToast(!curPaused ? `Paused ${state.effective.folder.path}` : `Resumed ${state.effective.folder.path}`);
  });

  document.querySelector('[data-action="resume-ancestor"]')?.addEventListener('click', async (e) => {
    const id = e.currentTarget.getAttribute('data-id');
    await apiFetch(`/api/v4/folders/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused: false }),
    });
    await loadAllFolders();
    await loadTabData();
    render();
    showToast('Folder resumed');
  });

  document.querySelector('[data-action="pair-browser"]')?.addEventListener('click', () => handlePairThisBrowser());
  document.querySelector('[data-action="allow-active-site"]')?.addEventListener('click', handleAllowActiveSite);
  document.querySelector('[data-action="toggle-filters"]')?.addEventListener('click', () => {
    state.showFilters = !state.showFilters;
    render();
  });
  document.querySelector('[data-action="toggle-create"]')?.addEventListener('click', () => {
    state.editingItem = null;
    state.showCreate = !state.showCreate;
    render();
  });
  document.querySelector('[data-action="close-create"]')?.addEventListener('click', () => {
    state.showFilters = false;
  state.showCreate = false;
    render();
  });
  document.querySelector('[data-action="close-edit"]')?.addEventListener('click', () => {
    state.editingItem = null;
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
  document.querySelector('[data-action="dismiss-rpc"]')?.addEventListener('click', () => {
    state.rpcOutput = null;
    render();
  });
  document.querySelector('[data-action="refresh"]')?.addEventListener('click', async () => {
    await loadTabData();
    renderListZone();
    showToast('Refreshed');
  });
  document.querySelector('[data-action="toggle-telemetry"]')?.addEventListener('click', () => {
    state.devTelemetry = !state.devTelemetry;
    localStorage.setItem('am_bridge_dev_telemetry', state.devTelemetry ? '1' : '0');
    render();
  });

  document.querySelectorAll('[data-copy-val]').forEach((btn) => {
    btn.addEventListener('click', () => copyToClipboard(btn.getAttribute('data-copy-val'), 'Copied'));
  });

  // Live debounced search that NEVER steals input focus!
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.q = e.target.value;
      state.page = 1;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        await loadTabData();
        renderListZone();
      }, 150);
    });
  }

  document.getElementById('filterSelect')?.addEventListener('change', async (e) => {
    state.filter = e.target.value;
    state.page = 1;
    await loadTabData();
    renderListZone();
  });
  document.getElementById('sortSelect')?.addEventListener('change', async (e) => {
    state.sort = e.target.value;
    state.page = 1;
    await loadTabData();
    renderListZone();
  });
  document.getElementById('scopeSelect')?.addEventListener('change', async (e) => {
    state.scope = e.target.value;
    state.page = 1;
    await loadTabData();
    renderListZone();
  });
  document.getElementById('groupSelect')?.addEventListener('change', async (e) => {
    state.groupBy = e.target.value;
    state.page = 1;
    await loadTabData();
    renderListZone();
  });

  // Create form submit
  document.getElementById('createForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      let body;
      if (state.tab === 'folders') {
        body = { name: fd.get('name'), parentId: fd.get('parentId') || state.activeFolderId };
      } else if (state.tab === 'users') {
        body = { name: fd.get('name'), kind: fd.get('kind'), email: fd.get('email'), folderId: state.activeFolderId };
      } else if (state.tab === 'browsers') {
        body = { name: fd.get('name'), device: 'Custom Client', os: 'Headless', folderId: state.activeFolderId };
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
      state.showFilters = false;
  state.showCreate = false;
      if (res.item?.apiKey) {
        state.revealedSecret = { label: `API Key for ${res.item.name}`, value: res.item.apiKey };
      } else if (res.item?.browserToken) {
        state.revealedSecret = { label: `Browser Token for ${res.item.name}`, value: res.item.browserToken };
      }
      await loadAllFolders();
      await loadTabData();
      render();
      showToast(`Created "${res.item?.name || 'item'}"`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Edit form submit
  document.getElementById('editForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.editingItem) return;
    const { entity, item } = state.editingItem;
    const fd = new FormData(e.target);
    try {
      let body = {};
      if (entity === 'folders') {
        body = { name: fd.get('name'), parentId: fd.get('parentId') };
      } else if (entity === 'users') {
        body = { name: fd.get('name'), email: fd.get('email'), status: fd.get('status') };
      } else if (entity === 'browsers') {
        body = { name: fd.get('name') };
      } else if (entity === 'permissions') {
        body = {
          name: fd.get('name'),
          mode: fd.get('mode'),
          domains: String(fd.get('domains') || '').split(','),
          actions: fd.getAll('actions'),
        };
      }
      await apiFetch(`/api/v4/${entity}/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      state.editingItem = null;
      await loadAllFolders();
      await loadTabData();
      render();
      showToast('Changes saved');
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
      render();
      showToast('Direct link added');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Attach @agentmine/ui-shell thumb-arc horizontal swipe gesture
  if (detachSwipe) detachSwipe();
  const nav = document.getElementById('bottomNav');
  if (nav) {
    detachSwipe = attachHandSwipeGesture(nav, {
      onHandChange(nextHand) {
        if (nextHand !== state.prefs.hand) {
          updatePrefs({ hand: nextHand });
          showToast(`Switched to ${nextHand === 'left' ? 'Left-Hand' : 'Right-Hand'} controls`);
        }
      },
    });
  }
}

function bindListEvents(container) {
  if (!container) return;

  container.querySelectorAll('[data-open-folder]').forEach((btn) => {
    btn.addEventListener('click', () => void openFolder(btn.getAttribute('data-open-folder')));
  });

  container.querySelectorAll('[data-edit-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-edit-item');
      const item = state.listData.items.find((x) => x.id === id);
      if (!item) return;
      state.showFilters = false;
  state.showCreate = false;
      state.editingItem = { entity: state.tab, item };
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  container.querySelectorAll('[data-pause-folder]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-pause-folder');
      const cur = btn.getAttribute('data-paused') === '1';
      await apiFetch(`/api/v4/folders/${encodeURIComponent(id)}/pause`, {
        method: 'POST',
        body: JSON.stringify({ paused: !cur }),
      });
      await loadAllFolders();
      await loadTabData();
      render();
      showToast(!cur ? 'Folder paused' : 'Folder resumed');
    });
  });

  container.querySelectorAll('[data-link-open]').forEach((btn) => {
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

  container.querySelectorAll('[data-unlink]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/v4/folders/${encodeURIComponent(state.activeFolderId)}/unlink`, {
          method: 'POST',
          body: JSON.stringify({ targetType: btn.getAttribute('data-unlink'), targetId: btn.getAttribute('data-id') }),
        });
        await loadAllFolders();
        await loadTabData();
        render();
        showToast('Unlinked from current folder');
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  container.querySelectorAll('[data-delete-item]').forEach((btn) => {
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
        render();
        showToast(`Deleted "${name}"`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  container.querySelectorAll('[data-cycle-mode]').forEach((btn) => {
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
      renderListZone();
      showToast(`Permission set to ${next}`);
    });
  });

  container.querySelectorAll('[data-test-rpc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void handleTestRpc(btn.getAttribute('data-id'), btn.getAttribute('data-name'), btn.getAttribute('data-test-rpc'));
    });
  });

  container.querySelectorAll('[data-copy-curl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-copy-curl');
      void copyToClipboard(buildCurlExample(id), 'Copied Direct API curl example');
    });
  });

  container.querySelectorAll('[data-select]').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      const id = chk.getAttribute('data-select');
      if (e.target.checked) state.selectedIds.add(id);
      else state.selectedIds.delete(id);
      renderListZone();
    });
  });

  container.querySelector('[data-action="clear-selection"]')?.addEventListener('click', () => {
    state.selectedIds.clear();
    renderListZone();
  });

  container.querySelectorAll('[data-batch]').forEach((btn) => {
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
        render();
        showToast(`Batch ${op} completed (${ids.length})`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  container.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.page = Math.max(1, Number(btn.getAttribute('data-page')));
      await loadTabData();
      renderListZone();
      window.scrollTo({ top: 0 });
    });
  });
}

// Scroll-aware auto-hide (pauses automatically when controls menu or input is active)
let lastY = 0;
window.addEventListener(
  'scroll',
  () => {
    if (state.controlsOpen || document.activeElement?.tagName === 'INPUT') return;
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
    if (msg?.type === 'SESSION_UPDATED') void bootstrap();
  });
}

void bootstrap();
