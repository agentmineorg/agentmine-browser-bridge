/**
 * AgentMine Browser Bridge v3.1 — Unified Folder-First UI Controller
 *
 * Replaces 4,330 lines of legacy v2.5+v3 UI with one clean, ultra-low-RAM module:
 *  - 100% Folder-only vocabulary (zero Workspace UI; maps to /api/v1/workspaces/:id/* under the hood)
 *  - Active-view-only rendering + 6/page pagination (minimal DOM & heap on Android Quetta)
 *  - Lazy-loaded Assistant chunk (ai-client.mjs never loads until Assistant is opened)
 *  - Build-strippable Health & Telemetry module (`__ENABLE_TELEMETRY__` -> 0 bytes in CWS builds)
 */
import { buildUiQueryParam, wireUiShell } from '../../../agentmine-kit/packages/ui-shell/src/runtime.mjs';
import {
  NODE_TYPES,
  OVERSIGHT_MODES,
  RULE_ACTIONS,
  VIEW_MODES,
  applyTemplate,
  createEmptyGraph,
  createFolder,
  createItem,
  createLink,
  createRule,
  ensureGraph,
  formatRuleSentence,
  getBacklinks,
  getFolderById,
  getTemplatesForDomain,
  projectView,
} from '../bridge-graph.mjs';
import { initHealthPanel } from './health-panel.mjs';

const STORAGE_KEY = 'abb_console_token_v1';
const LAST_FOLDER_KEY = 'abb_last_ws_v1';
const LOCAL_GRAPH_KEY = 'abb_v3_local_graph_v1';
const LOCAL_SECRETS_KEY = 'abb_v3_local_provider_secrets_v1';
const AUTH_ORIGIN = 'https://auth.agentmine.org';
const DEFAULT_RELAY_ORIGIN = 'https://bridge.agentmine.org';
const PAGE_SIZE = 6;

const PROVIDER_DEFAULTS = {
  gemini_decisions: { label: 'Gemini Decisions (L2)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'decisions-v1', layer: 'L2' },
  gemini: { label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', layer: 'L3' },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', layer: 'L3' },
  anthropic: { label: 'Anthropic Claude', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-3-5-haiku-latest', layer: 'L3' },
  ollama: { label: 'Local Ollama ($0)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', layer: 'L3' },
  custom: { label: 'Custom Endpoint', baseUrl: '', model: '', layer: 'L3' },
};

const $ = (id) => document.getElementById(id);

function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function maskKey(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.length <= 8 ? `${s.slice(0, 2)}••••` : `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function parseTokenInfo(raw) {
  const clean = String(raw || '').trim();
  const m = /^abb_(usr|agt|ext)_(ws_[a-f0-9]{8,32})_([a-f0-9]{24,80})$/i.exec(clean);
  if (!m) return null;
  return { raw: clean, kind: m[1].toLowerCase(), folderId: m[2].toLowerCase() };
}

function displayRole(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'analyst') return 'viewer';
  return r || 'viewer';
}

async function copyText(text) {
  const str = String(text || '');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

async function loadLocalGraph() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const res = await chrome.storage.local.get([LOCAL_GRAPH_KEY]);
      if (res?.[LOCAL_GRAPH_KEY]) return ensureGraph(res[LOCAL_GRAPH_KEY]);
    }
  } catch {}
  try {
    const raw = localStorage.getItem(LOCAL_GRAPH_KEY);
    if (raw) return ensureGraph(JSON.parse(raw));
  } catch {}
  return createEmptyGraph('Personal');
}

async function saveLocalGraph(graph) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [LOCAL_GRAPH_KEY]: graph });
    }
  } catch {}
  try {
    localStorage.setItem(LOCAL_GRAPH_KEY, JSON.stringify(graph));
  } catch {}
}

async function saveLocalSecret(keyId, rawKey) {
  let map = {};
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const res = await chrome.storage.local.get([LOCAL_SECRETS_KEY]);
      map = res?.[LOCAL_SECRETS_KEY] || {};
    } else {
      map = JSON.parse(localStorage.getItem(LOCAL_SECRETS_KEY) || '{}');
    }
  } catch {}
  map[keyId] = String(rawKey || '');
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [LOCAL_SECRETS_KEY]: map });
    }
  } catch {}
  try {
    localStorage.setItem(LOCAL_SECRETS_KEY, JSON.stringify(map));
  } catch {}
}

export function initBridgeUi({ mode = 'web', baseUrl = '' } = {}) {
  const isExt = mode === 'extension';
  document.body.classList.add(isExt ? 'mode-extension' : 'mode-web');
  const urlParams = new URLSearchParams(window.location.search);
  const isSidePanel = isExt && urlParams.get('sidepanel') === '1';
  const isFullTab = isExt && (urlParams.get('tab') === '1' || isSidePanel);
  if (isFullTab) {
    document.body.classList.add('popout-mode', 'tab-mode');
    if (isSidePanel) document.body.classList.add('sidepanel-mode');
  }

  wireUiShell({
    menuBtn: $('ui-menu-btn'),
    popover: $('ui-menu-popover'),
    bottomNav: $('mobile-bottom-nav'),
    subtabBar: $('folders-subtab-bar'),
    toastEl: $('ui-hand-toast'),
    enableScrollChrome: !isExt || isFullTab,
  });

  // Runtime state (single source of truth, zero duplicate v2.5/v3 copies)
  let relayOrigin = baseUrl || (isExt ? DEFAULT_RELAY_ORIGIN : window.location.origin);
  let activeFolderRootId = ''; // Maps to isolated Durable Object ID (ws_*) under the hood
  let sessionToken = ''; // abb_usr_* or abb_agt_*
  let accountSessionToken = ''; // am_ses_*
  let accountUser = null;
  let accountFolders = []; // Top-level Personal / Shared folders
  let extState = null;
  let latestData = null;
  let graph = createEmptyGraph('Personal');
  let activeDomain = '';
  let activeTabId = null;
  let activeTab = isSidePanel ? 'assistant' : 'folders';
  let activeSubtab = 'rules';
  let graphViewMode = VIEW_MODES.BY_FOLDER;
  let showAllTemplates = false;
  let sharingFolderId = '';
  let manualAuthOpen = false;
  let pendingEmail = '';
  let lastSyncAt = 0;
  let lastAccountSyncAt = 0;
  let isSyncing = false;
  let pages = { folders: 1, sites: 1, access: 1, browsers: 1, audit: 1 };
  let search = { sites: '', audit: '' };
  let auditRows = [];
  let auditTotal = 0;
  let assistantApi = null;
  let assistantLoading = false;
  let bannerTimer = null;

  // Modular Health & Telemetry Panel (100% dead-code-eliminated when __ENABLE_TELEMETRY__ is false!)
  let healthApi = null;

  function getApiOrigin() {
    return String(relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
  }

  function isCloudReady() {
    return Boolean(activeFolderRootId && !extState?.localOnlyMode && (sessionToken || accountSessionToken || accountUser));
  }

  function folderPath(suffix) {
    return `/api/v1/workspaces/${encodeURIComponent(activeFolderRootId)}${suffix}`;
  }

  function showBanner(kind, text, ms = 3200) {
    const el = $('status-banner');
    const txt = $('status-banner-text');
    if (!el || !txt) return;
    txt.textContent = text;
    el.className = `status-banner ${kind || ''}`;
    if (bannerTimer) clearTimeout(bannerTimer);
    if (ms > 0) bannerTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }
  $('status-banner-close')?.addEventListener('click', () => $('status-banner')?.classList.add('hidden'));

  async function sendBg(msg) {
    if (!isExt || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
    try {
      return await chrome.runtime.sendMessage(msg);
    } catch (err) {
      healthApi?.recordRpcError(msg?.type || 'bg_msg', err?.message || String(err), 0);
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async function api(path, opts = {}) {
    healthApi?.markNetworkActivity();
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
    else if (accountSessionToken) headers.Authorization = `Bearer ${accountSessionToken}`;
    const res = await fetch(getApiOrigin() + path, {
      ...opts,
      headers,
      credentials: isExt ? 'omit' : 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      const err = new Error(data?.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data?.code || '';
      healthApi?.recordRpcError(path, err.message, res.status);
      throw err;
    }
    return data;
  }

  if (__ENABLE_TELEMETRY__) {
    healthApi = initHealthPanel({
      isExt,
      version: $('ext-version-badge')?.textContent?.replace(/^Bridge v/i, '') || '3.1.0',
      sendBg,
      getApiOrigin,
      folderPath,
      isCloudReady,
      showBanner,
      getActiveRoute: () => `${activeTab}/${activeSubtab}`,
      isHealthVisible: () => activeTab === 'health',
    });
  }

  // Lazy-load Assistant ONLY on first open (keeps ai-client.mjs out of Quetta RAM!)
  async function ensureAssistantLoaded() {
    if (assistantApi) {
      assistantApi.render();
      return assistantApi;
    }
    if (assistantLoading) return null;
    assistantLoading = true;
    try {
      const mod = await import('./assistant-lazy.mjs');
      assistantApi = mod.mountAssistantModule({
        isExt,
        api,
        folderPath,
        isCloudReady,
        showBanner,
        getGraph: () => graph,
        getActiveTabId: () => activeTabId,
        mutateGraph,
        recordTelemetryError: (tag, err) => healthApi?.recordError(`[${tag}] ${err?.message || err}`),
      });
      return assistantApi;
    } catch (err) {
      healthApi?.recordError(`Assistant load failed: ${err?.message || err}`);
      showBanner('err', 'Could not load Assistant module.', 3500);
      return null;
    } finally {
      assistantLoading = false;
    }
  }

  function renderPager(el, page, total, onPage) {
    if (!el) return;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (total === 0) { el.innerHTML = ''; return; }
    el.innerHTML =
      totalPages > 1
        ? `<span>Page ${page} / ${totalPages} (${total})</span><div class="row"><button type="button" class="sm" data-pg="prev" ${page <= 1 ? 'disabled' : ''}>Prev</button><button type="button" class="sm" data-pg="next" ${page >= totalPages ? 'disabled' : ''}>Next</button></div>`
        : `<span>Showing ${total}</span>`;
    el.querySelector('[data-pg="prev"]')?.addEventListener('click', () => onPage(Math.max(1, page - 1)));
    el.querySelector('[data-pg="next"]')?.addEventListener('click', () => onPage(Math.min(totalPages, page + 1)));
  }

  function showTokenBanner(title, token, note = '') {
    const sec = $('new-token-banner');
    const quick = $('new-token-quick');
    if (!sec || !quick) return;
    if ($('new-token-title')) $('new-token-title').textContent = title;
    quick.innerHTML = `
      <div class="ag-kv-item"><span class="ag-kv-label">Access Key</span><span class="ag-kv-val" style="font-family:monospace;">${esc(token)}</span></div>
      ${note ? `<div class="muted small">${esc(note)}</div>` : ''}
      <div class="row"><button type="button" id="copy-generated-token-btn" class="primary sm">Copy Access Key</button></div>`;
    sec.classList.remove('hidden');
    $('copy-generated-token-btn')?.addEventListener('click', async () => {
      await copyText(token);
      showBanner('ok', 'Access Key copied.', 2200);
    });
  }
  $('close-token-banner-btn')?.addEventListener('click', () => $('new-token-banner')?.classList.add('hidden'));

  // --- Navigation (Active-View-Only Rendering!) ---
  function setSubtab(sub) {
    activeSubtab = sub || 'rules';
    document.querySelectorAll('.folder-subview').forEach((el) => {
      el.classList.toggle('active', el.dataset.folderSubview === activeSubtab);
    });
    document.querySelectorAll('#folders-subtab-bar button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.folderSubtab === activeSubtab);
    });
    renderActiveView();
  }

  function setPrimaryTab(tab, { refresh = true } = {}) {
    if (tab === 'rules' || tab === 'sites' || tab === 'access' || tab === 'browsers') {
      activeSubtab = tab;
      tab = 'folders';
    }
    if (tab === 'health' && !__ENABLE_TELEMETRY__) tab = 'folders';
    activeTab = tab;
    document.querySelectorAll('.console-section').forEach((el) => {
      el.classList.toggle('mobile-active', el.dataset.mobileSection === tab);
    });
    document.querySelectorAll('#mobile-bottom-nav button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mobileTab === tab);
    });
    $('folders-subtab-bar')?.classList.toggle('hidden', tab !== 'folders');
    if (tab === 'folders') {
      document.querySelectorAll('.folder-subview').forEach((el) => {
        el.classList.toggle('active', el.dataset.folderSubview === activeSubtab);
      });
      document.querySelectorAll('#folders-subtab-bar button').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.folderSubtab === activeSubtab);
      });
    }
    if (tab === 'assistant') ensureAssistantLoaded();
    else if (tab === 'activity') loadAuditPage();
    else if (tab === 'health') healthApi?.render();
    else renderActiveView();
    if (refresh && Date.now() - lastSyncAt > 4000 && !isSyncing) reloadAll().catch(() => {});
  }

  function renderActiveView() {
    renderPauseAllButton();
    if (activeTab === 'folders') {
      if (activeSubtab === 'rules') renderRulesAndFoldersView();
      else if (activeSubtab === 'sites') renderSitesView();
      else if (activeSubtab === 'access') renderAccessView();
      else if (activeSubtab === 'browsers') renderBrowsersView();
    } else if (activeTab === 'assistant') {
      assistantApi?.render();
    } else if (activeTab === 'activity') {
      renderAuditList();
    } else if (activeTab === 'health') {
      healthApi?.render();
    }
  }

  function closeMenuPopover() {
    $('ui-menu-popover')?.classList.add('hidden');
    $('ui-menu-btn')?.setAttribute('aria-expanded', 'false');
    $('ui-menu-btn')?.blur?.();
  }

  // --- Auth & Top-Level Shared Folder Switcher ---
  function openAuthCard({ manual = false, openAdvanced = false } = {}) {
    closeMenuPopover();
    manualAuthOpen = manual;
    $('auth-card')?.classList.remove('hidden');
    $('dash')?.classList.add('hidden');
    $('mobile-bottom-nav')?.classList.add('hidden');
    $('v3-pause-all-btn')?.classList.add('hidden');
    $('top-refresh-btn')?.classList.add('hidden');
    $('auth-cancel-btn')?.classList.toggle('hidden', !activeFolderRootId && !extState?.localOnlyMode);
    if (openAdvanced && $('advanced-auth-details')) {
      $('advanced-auth-details').open = true;
      setTimeout(() => $('login-token')?.focus(), 50);
    }
    renderAccountSection();
  }

  function closeAuthCard() {
    manualAuthOpen = false;
    $('auth-card')?.classList.add('hidden');
    $('dash')?.classList.remove('hidden');
    $('mobile-bottom-nav')?.classList.remove('hidden');
    $('v3-pause-all-btn')?.classList.remove('hidden');
    $('top-refresh-btn')?.classList.remove('hidden');
    renderFolderSwitcher();
  }

  function renderFolderSwitcher() {
    const sel = $('folder-switcher');
    if (!sel) return;
    const list = [];
    const seen = new Set();
    for (const f of accountFolders) {
      if (f.workspaceId && !seen.has(f.workspaceId)) {
        seen.add(f.workspaceId);
        list.push({ id: f.workspaceId, name: f.workspaceName || f.workspaceId });
      }
    }
    if (activeFolderRootId && !seen.has(activeFolderRootId)) {
      list.unshift({ id: activeFolderRootId, name: latestData?.workspace?.name || extState?.cloudRelay?.workspaceName || 'Personal' });
    }
    if (list.length === 0) {
      sel.classList.add('hidden');
      document.body.classList.remove('has-folder-switcher');
      return;
    }
    sel.classList.remove('hidden');
    document.body.classList.add('has-folder-switcher');
    sel.innerHTML =
      list.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('') +
      `<option value="__manage__">+ New / Manage Folders</option>`;
    if (activeFolderRootId) sel.value = activeFolderRootId;
  }

  function renderAccountSection() {
    const signedIn = Boolean(accountUser || accountSessionToken);
    $('pop-account-signedin')?.classList.toggle('hidden', !signedIn);
    $('pop-account-signedout')?.classList.toggle('hidden', signedIn);
    $('account-signin-box')?.classList.toggle('hidden', signedIn);
    $('account-signedin-box')?.classList.toggle('hidden', !signedIn);

    const displayName = accountUser?.name || accountUser?.email || 'AgentMine Account';
    if ($('pop-account-name')) $('pop-account-name').textContent = displayName;
    if ($('pop-account-email')) $('pop-account-email').textContent = accountUser?.email || '';
    if ($('account-signedin-name')) $('account-signedin-name').textContent = displayName;
    if ($('account-signedin-email')) $('account-signedin-email').textContent = accountUser?.email || '';
    if ($('auth-card-title-text')) $('auth-card-title-text').textContent = signedIn ? 'Your Folders' : 'Sign In to Browser Bridge';
    if ($('advanced-auth-summary')) $('advanced-auth-summary').textContent = signedIn ? 'Advanced: Join Folder via Key or Local Mode' : 'Advanced: Join Folder or Local Mode';
    $('pop-disconnect-btn')?.classList.toggle('hidden', !activeFolderRootId);

    // Extension connection mode segmented pills
    if (isExt) {
      const isLocal = Boolean(extState?.localOnlyMode);
      if ($('pop-mode-badge')) $('pop-mode-badge').textContent = isLocal ? 'Local' : 'Cloud';
      document.querySelectorAll('[data-set-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.setMode === (isLocal ? 'local' : 'cloud'));
      });
      $('local-mode-banner')?.classList.toggle('hidden', !isLocal);
    }

    // Honest Guest Folder banner when joined by Access Key without account sign-in
    const isGuest = Boolean(!signedIn && activeFolderRootId && !extState?.localOnlyMode);
    $('guest-folder-banner')?.classList.toggle('hidden', !isGuest);

    // Saved local folders inside Join Folder drawer
    const saved = extState?.savedWorkspaces || [];
    $('saved-folders-section')?.classList.toggle('hidden', saved.length === 0);
    if ($('saved-folders-list') && saved.length > 0) {
      $('saved-folders-list').innerHTML = saved
        .slice(0, 6)
        .map((w) => `<button type="button" class="sm" data-switch-saved-folder="${esc(w.workspaceId)}">${esc(w.workspaceName || w.workspaceId)}</button>`)
        .join('');
    }

    // Top-level Folders list when signed in
    if (signedIn && $('root-folders-list')) {
      if ($('root-folders-count')) $('root-folders-count').textContent = String(accountFolders.length);
      if (accountFolders.length === 0) {
        $('root-folders-list').innerHTML = `<div class="muted small">No folders yet. Create your first folder above.</div>`;
        if ($('root-folders-pager')) $('root-folders-pager').innerHTML = '';
      } else {
        const start = (pages.folders - 1) * PAGE_SIZE;
        const slice = accountFolders.slice(start, start + PAGE_SIZE);
        $('root-folders-list').innerHTML = slice
          .map(
            (f) => `
            <div class="item-card">
              <div class="item-head">
                <strong>${esc(f.workspaceName || f.workspaceId)}</strong>
                <span class="badge ${f.workspaceId === activeFolderRootId ? 'ok' : ''}">${f.workspaceId === activeFolderRootId ? 'Active' : esc(displayRole(f.role))}</span>
              </div>
              <div class="item-actions">
                <div class="item-actions-safe">
                  <button type="button" class="primary sm" data-open-root-folder="${esc(f.workspaceId)}">Open</button>
                </div>
                <button type="button" class="danger sm" data-del-root-folder="${esc(f.workspaceId)}">Delete</button>
              </div>
            </div>`
          )
          .join('');
        renderPager($('root-folders-pager'), pages.folders, accountFolders.length, (p) => {
          pages.folders = p;
          renderAccountSection();
        });
      }
    }
  }

  // --- Sub-View 1: Folders & Permission Sentences ---
  function renderPauseAllButton() {
    const btn = $('v3-pause-all-btn');
    if (!btn) return;
    const paused = Boolean(graph.globalPaused || extState?.globalPaused);
    btn.textContent = paused ? 'Resume All' : 'Pause All';
    btn.classList.toggle('warn-btn', paused);
    btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  }

  function populateFolderSelects() {
    const folders = graph.folders || [];
    for (const id of ['v3-rule-folder', 'v3-key-folder', 'v3-link-src-folder', 'v3-link-dst-folder']) {
      const sel = $(id);
      if (!sel) continue;
      const prev = sel.value;
      sel.innerHTML = folders.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}${f.shared ? ' (Shared)' : ''}</option>`).join('');
      if (prev && folders.some((f) => f.id === prev)) sel.value = prev;
    }
    const siteSel = $('v3-rule-site-folder');
    if (siteSel) {
      const prev = siteSel.value;
      siteSel.innerHTML =
        `<option value="">Direct site domain</option>` +
        folders.filter((f) => f.id !== graph.rootFolderId).map((f) => `<option value="${esc(f.id)}">Link Folder: ${esc(f.name)}</option>`).join('');
      if (prev) siteSel.value = prev;
    }
    const needSecond = folders.length < 2;
    $('v3-link-hint')?.classList.toggle('hidden', !needSecond);
    if ($('v3-link-submit-btn')) $('v3-link-submit-btn').disabled = needSecond;
  }

  function renderTemplatesBanner() {
    const slot = $('v3-template-suggest');
    if (!slot) return;
    const templates = getTemplatesForDomain(activeDomain);
    const top = templates[0];
    if (!top) { slot.classList.add('hidden'); return; }
    slot.classList.remove('hidden');
    const heading = top.recommended && activeDomain ? `Suggested for ${activeDomain}` : 'Quick Start Template';
    slot.innerHTML = `
      <div class="v3-tpl-banner">
        <div style="min-width:0;flex:1;">
          <div class="row" style="gap:6px;flex-wrap:wrap;"><span class="badge info">${esc(heading)}</span><strong>${esc(top.name)}</strong></div>
          <div class="muted small" style="margin-top:3px;">${esc(top.tagline)}</div>
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="primary sm" data-v3-apply-tpl="${esc(top.id)}">Use Template</button>
          <button type="button" class="sm" id="v3-toggle-templates-btn">${showAllTemplates ? 'Hide' : 'Templates'}</button>
        </div>
      </div>
      ${showAllTemplates ? `<div class="v3-template-grid">
        ${templates
          .map(
            (t) => `<div class="item-card"><div class="item-head"><strong>${esc(t.name)}</strong>${t.shared ? '<span class="badge warn">Shared</span>' : ''}</div><div class="muted small">${esc(t.tagline)}</div><div class="item-actions"><button type="button" class="primary sm" data-v3-apply-tpl="${esc(t.id)}">Use Template</button></div></div>`
          )
          .join('')}
      </div>` : ''}`;
  }

  function renderRulesAndFoldersView() {
    populateFolderSelects();
    renderTemplatesBanner();
    if ($('v3-folders-count')) $('v3-folders-count').textContent = String((graph.folders || []).length);
    document.querySelectorAll('[data-v3-view]').forEach((b) => b.classList.toggle('active', b.dataset.v3View === graphViewMode));

    const container = $('v3-graph-list');
    if (!container) return;
    const buckets = projectView(graph, graphViewMode);
    if (buckets.length === 0) {
      container.innerHTML = `<div class="muted small">No rules yet. Apply a Template or click Allow above.</div>`;
      return;
    }

    if (graphViewMode === VIEW_MODES.BY_FOLDER) {
      container.innerHTML = buckets
        .map((b) => {
          const f = b.folder;
          const bl = getBacklinks(graph, f.id);
          const prov = b.providers;
          const provSummary = prov.providers.length
            ? prov.providers.map((p) => `#${p.priority} ${p.label} [${p.layer}]`).join(' -> ')
            : 'None';
          const sites = b.items.filter((it) => it.type === NODE_TYPES.SITE);
          const keys = b.items.filter((it) => it.type === NODE_TYPES.KEY).sort((a, c) => Number(a.sortOrder ?? 0) - Number(c.sortOrder ?? 0));

          return `
            <article class="item-card ${b.paused ? 'is-paused' : ''}">
              <div class="item-head">
                <div style="min-width:0;flex:1;">
                  <div class="row" style="gap:6px;flex-wrap:wrap;">
                    <strong>${esc(f.name)}</strong>
                    ${f.shared ? '<span class="badge warn">Shared</span>' : ''}
                    <span class="badge ${b.paused ? 'err' : 'ok'}">${b.paused ? 'Paused' : 'Active'}</span>
                    ${bl.totalCount > 0 ? `<span class="badge info">Used by ${bl.totalCount}</span>` : ''}
                  </div>
                  <div class="muted small">${esc(b.subtitle)}</div>
                </div>
              </div>
              <div class="ag-kv-grid">
                <div class="ag-kv-item"><span class="ag-kv-label">Provider Chain</span><span class="ag-kv-val">${esc(provSummary)}${prov.inherited ? ` (inherited)` : ''}</span></div>
                <div class="ag-kv-item"><span class="ag-kv-label">Sites</span><span class="ag-kv-val">${sites.length ? esc(sites.map((s) => s.meta?.domain || s.name).join(', ')) : 'None'}</span></div>
              </div>
              ${keys.map((k, i) => `<div class="v3-kv-row"><span><strong>#${i + 1} ${esc(k.meta?.label || k.name)}</strong> <span class="badge">${esc(k.meta?.layer || 'L3')}</span></span><span class="row">${i > 0 ? `<button type="button" class="sm" data-v3-key-up="${esc(k.id)}">Up</button>` : ''}<button type="button" class="sm danger" data-v3-del-item="${esc(k.id)}">Remove</button></span></div>`).join('')}
              ${b.links.map((l) => {
                const tName = l.targetType === 'folder' ? getFolderById(graph, l.targetId)?.name || l.targetId : l.targetId;
                return `<div class="v3-kv-row"><span>Link -> <strong>${esc(tName)}</strong></span><button type="button" class="sm" data-v3-del-link="${esc(l.id)}">Unlink</button></div>`;
              }).join('')}
              ${b.rules.length
                ? b.rules.map((r) => {
                    const fmt = formatRuleSentence(graph, r);
                    return `<div class="v3-rule-row">
                      <div class="v3-rule-sentence">${esc(fmt.text)}</div>
                      <div class="item-actions">
                        <div class="item-actions-safe">
                          <button type="button" class="sm" data-v3-toggle-rule="${esc(r.id)}">${r.paused ? 'Resume' : 'Pause'}</button>
                          <button type="button" class="sm ok-btn" data-v3-run-rule="${esc(r.id)}" data-v3-run-folder="${esc(f.id)}">Run</button>
                        </div>
                        <button type="button" class="sm danger" data-v3-del-rule="${esc(r.id)}">Delete</button>
                      </div>
                    </div>`;
                  }).join('')
                : `<div class="muted small">No rules in this folder yet.</div>`}
              ${sharingFolderId === f.id ? `
                <form class="inline-share-form" data-inline-share-form="${esc(f.id)}">
                  <div class="v3-limits-grid" style="margin-top:0;">
                    <input type="text" name="member" placeholder="Teammate name or email" required autocomplete="off" />
                    <select name="role">
                      <option value="operator">Operator (Run rules)</option>
                      <option value="viewer">Viewer (Read only)</option>
                      <option value="owner">Owner (Full control)</option>
                    </select>
                  </div>
                  <div class="row" style="gap:6px;">
                    <button type="submit" class="primary sm">Send Invite</button>
                    <button type="button" class="sm" data-cancel-share="1">Cancel</button>
                  </div>
                </form>` : ''}
              <div class="item-actions">
                <div class="item-actions-safe">
                  <button type="button" class="sm" data-v3-toggle-folder="${esc(f.id)}">${f.paused ? 'Resume' : 'Pause'}</button>
                  <button type="button" class="sm" data-v3-share-folder="${esc(f.id)}">Share</button>
                </div>
                ${f.id !== graph.rootFolderId ? `<button type="button" class="sm danger" data-v3-del-folder="${esc(f.id)}">Delete</button>` : '<span></span>'}
              </div>
            </article>`;
        })
        .join('');
      return;
    }

    // Smart Views (By Site / By App / By Browser / Active)
    container.innerHTML = buckets
      .map(
        (b) => `
        <article class="item-card">
          <div class="item-head"><strong>${esc(b.title)}</strong><span class="badge">${b.rules.length} rule${b.rules.length === 1 ? '' : 's'}</span></div>
          ${b.rules
            .map((r) => {
              const fmt = formatRuleSentence(graph, r);
              return `<div class="v3-rule-row">
                <div class="v3-rule-sentence">${esc(fmt.text)}</div>
                <div class="item-actions">
                  <div class="item-actions-safe">
                    <button type="button" class="sm" data-v3-toggle-rule="${esc(r.id)}">${r.paused ? 'Resume' : 'Pause'}</button>
                    <button type="button" class="sm ok-btn" data-v3-run-rule="${esc(r.id)}" data-v3-run-folder="${esc(r.folderId)}">Run</button>
                  </div>
                </div>
              </div>`;
            })
            .join('')}
        </article>`
      )
      .join('');
  }

  // --- Sub-View 2: Sites (Bounded 6/page) ---
  function renderSitesView() {
    if (isExt) {
      const cur = extState?.currentTab;
      const host = cur?.policy?.hostname || activeDomain || '';
      if ($('cur-domain')) $('cur-domain').textContent = host || 'No website tab';
      const allowed = Boolean(cur?.policy?.allowed);
      if ($('cur-tab-badge')) {
        $('cur-tab-badge').textContent = host ? (allowed ? (cur.policy.level === 'autonomous' ? 'Auto' : 'Ask First') : 'Inactive') : 'No Tab';
        $('cur-tab-badge').className = `badge ${allowed ? 'ok' : ''}`;
      }
      if ($('cur-tab-status')) {
        $('cur-tab-status').textContent = host
          ? (cur?.policy?.reason || (allowed ? 'Allowed' : 'Default-deny'))
          : 'Switch to a website tab, or add a domain below.';
      }
      for (const id of ['cur-allow-confirm-btn', 'cur-allow-auto-btn', 'cur-block-btn']) {
        if ($(id)) $(id).disabled = !host;
      }
    }

    const source = isExt && !isCloudReady() ? (extState?.allowlist || {}) : (latestData?.policies || extState?.allowlist || {});
    const q = search.sites.toLowerCase();
    const rows = Object.entries(source)
      .map(([domain, cfg]) => ({ domain, level: cfg?.level || 'confirm', enabled: cfg?.enabled !== false }))
      .filter((r) => !q || r.domain.toLowerCase().includes(q))
      .sort((a, b) => a.domain.localeCompare(b.domain));

    if ($('sites-count')) $('sites-count').textContent = String(rows.length);
    const listEl = $('sites-list');
    if (!listEl) return;
    if (rows.length === 0) {
      listEl.innerHTML = `<div class="muted small">No sites allowed yet (default-deny).</div>`;
      renderPager($('sites-pager'), 1, 0, () => {});
      return;
    }
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    pages.sites = Math.min(pages.sites, totalPages);
    const slice = rows.slice((pages.sites - 1) * PAGE_SIZE, pages.sites * PAGE_SIZE);
    listEl.innerHTML = slice
      .map(
        (r) => `
        <div class="item-card">
          <div class="item-head">
            <strong>${esc(r.domain)}</strong>
            <span class="badge ${r.level === 'autonomous' ? 'ok' : r.level === 'blocked' ? 'err' : 'warn'}">${r.level === 'autonomous' ? 'Auto' : r.level === 'blocked' ? 'Blocked' : 'Ask First'}</span>
          </div>
          <div class="item-actions">
            <div class="item-actions-safe">
              <button type="button" class="sm" data-site-level="${esc(r.domain)}" data-next-level="${r.level === 'autonomous' ? 'confirm' : 'autonomous'}">${r.level === 'autonomous' ? 'Set Ask First' : 'Set Auto'}</button>
            </div>
            <button type="button" class="sm danger" data-site-remove="${esc(r.domain)}">Remove</button>
          </div>
        </div>`
      )
      .join('');
    renderPager($('sites-pager'), pages.sites, rows.length, (p) => { pages.sites = p; renderSitesView(); });
  }

  // --- Sub-View 3: Access Keys (Bounded 6/page) ---
  function renderAccessView() {
    const cloud = isCloudReady();
    $('access-local-cta')?.classList.toggle('hidden', cloud);
    $('add-agent-form')?.classList.toggle('hidden', !cloud);
    const agents = (latestData?.agents || []).filter((a) => !a.revokedAt);
    if ($('access-count')) $('access-count').textContent = String(agents.length);
    const listEl = $('access-list');
    if (!listEl) return;
    if (!cloud) {
      listEl.innerHTML = '';
      renderPager($('access-pager'), 1, 0, () => {});
      return;
    }
    if (agents.length === 0) {
      listEl.innerHTML = `<div class="muted small">No active Access Keys yet.</div>`;
      renderPager($('access-pager'), 1, 0, () => {});
      return;
    }
    const slice = agents.slice((pages.access - 1) * PAGE_SIZE, pages.access * PAGE_SIZE);
    listEl.innerHTML = slice
      .map(
        (a) => `
        <div class="item-card">
          <div class="item-head">
            <strong>${esc(a.name)}</strong>
            <span class="badge info">${esc(displayRole(a.role))}</span>
          </div>
          <div class="ag-kv-grid">
            <div class="ag-kv-item"><span class="ag-kv-label">Key Prefix</span><span class="ag-kv-val">${esc(a.tokenPrefix || a.id)}</span></div>
            <div class="ag-kv-item"><span class="ag-kv-label">Domains</span><span class="ag-kv-val">${a.allowedDomains?.length ? esc(a.allowedDomains.join(', ')) : 'All allowed sites'}</span></div>
          </div>
          <div class="item-actions">
            <span></span>
            <button type="button" class="sm danger" data-revoke-agent="${esc(a.id)}">Revoke</button>
          </div>
        </div>`
      )
      .join('');
    renderPager($('access-pager'), pages.access, agents.length, (p) => { pages.access = p; renderAccessView(); });
  }

  // --- Sub-View 4: Connected Browsers (Bounded 6/page) ---
  function renderBrowsersView() {
    const cloud = isCloudReady();
    $('browsers-local-cta')?.classList.toggle('hidden', cloud);
    $('add-browser-form')?.classList.toggle('hidden', !cloud);
    const browsers = (latestData?.browsers || []).filter((b) => !b.revoked_at);
    if ($('browsers-count')) $('browsers-count').textContent = String(browsers.length);
    const listEl = $('browsers-list');
    if (!listEl) return;
    if (!cloud) {
      listEl.innerHTML = '';
      renderPager($('browsers-pager'), 1, 0, () => {});
      return;
    }
    if (browsers.length === 0) {
      listEl.innerHTML = `<div class="muted small">No browsers paired yet.</div>`;
      renderPager($('browsers-pager'), 1, 0, () => {});
      return;
    }
    const slice = browsers.slice((pages.browsers - 1) * PAGE_SIZE, pages.browsers * PAGE_SIZE);
    listEl.innerHTML = slice
      .map(
        (b) => `
        <div class="item-card">
          <div class="item-head">
            <strong>${esc(b.name)}</strong>
            <span class="badge ${b.online ? 'ok' : ''}">${b.online ? 'Online' : 'Idle'}</span>
          </div>
          <div class="ag-kv-grid">
            <div class="ag-kv-item"><span class="ag-kv-label">Device</span><span class="ag-kv-val">${esc(b.device?.summary || b.token_prefix || 'Browser')}</span></div>
            <div class="ag-kv-item"><span class="ag-kv-label">Last Seen</span><span class="ag-kv-val">${esc((b.last_seen_at || '').slice(0, 16).replace('T', ' ') || '—')}</span></div>
          </div>
          <div class="item-actions">
            <span></span>
            <button type="button" class="sm danger" data-revoke-browser="${esc(b.id)}">Revoke</button>
          </div>
        </div>`
      )
      .join('');
    renderPager($('browsers-pager'), pages.browsers, browsers.length, (p) => { pages.browsers = p; renderBrowsersView(); });
  }

  // --- Tab 3: Activity (Bounded 6/page, loaded only when Activity tab is active) ---
  async function loadAuditPage() {
    if (isCloudReady()) {
      try {
        const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((pages.audit - 1) * PAGE_SIZE) });
        if (search.audit) qs.set('q', search.audit);
        const res = await api(folderPath(`/audit?${qs.toString()}`));
        auditRows = res.events || [];
        auditTotal = Number(res.total ?? auditRows.length);
      } catch {
        auditRows = latestData?.audit || [];
        auditTotal = auditRows.length;
      }
    } else {
      const local = (extState?.auditLog || []).filter((e) => !search.audit || JSON.stringify(e).toLowerCase().includes(search.audit.toLowerCase()));
      auditTotal = local.length;
      auditRows = local.slice((pages.audit - 1) * PAGE_SIZE, pages.audit * PAGE_SIZE);
    }
    renderAuditList();
  }

  function renderAuditList() {
    if ($('audit-count')) $('audit-count').textContent = String(auditTotal);
    const listEl = $('audit-list');
    if (!listEl) return;
    if (auditRows.length === 0) {
      listEl.innerHTML = `<div class="muted small">No activity recorded yet.</div>`;
      renderPager($('audit-pager'), 1, 0, () => {});
      return;
    }
    listEl.innerHTML = auditRows
      .map(
        (ev) => `
        <div class="item-card">
          <div class="item-head">
            <strong>${esc(ev.method || 'event')}</strong>
            <span class="badge ${ev.status === 'ok' ? 'ok' : ev.status === 'blocked' ? 'err' : 'warn'}">${esc(ev.status || 'ok')}</span>
          </div>
          <div class="ag-kv-grid">
            <div class="ag-kv-item"><span class="ag-kv-label">Actor</span><span class="ag-kv-val">${esc(ev.agent_name || ev.agentName || 'System')}</span></div>
            <div class="ag-kv-item"><span class="ag-kv-label">Site / Detail</span><span class="ag-kv-val">${esc(ev.domain || ev.detail || '—')}</span></div>
          </div>
          <div class="muted small">${esc((ev.ts || '').slice(0, 19).replace('T', ' '))}</div>
        </div>`
      )
      .join('');
    renderPager($('audit-pager'), pages.audit, auditTotal, (p) => { pages.audit = p; loadAuditPage(); });
  }

  function renderExtensionPrompts() {
    if (!isExt || !extState) return;
    const approvals = extState.pendingApprovals || [];
    $('approvals-section')?.classList.toggle('hidden', approvals.length === 0);
    if ($('approvals-count')) $('approvals-count').textContent = String(approvals.length);
    if ($('approvals-list')) {
      $('approvals-list').innerHTML = approvals
        .map(
          (a) =>
            `<div class="item-card"><strong>${esc(a.title)}</strong>${a.secretName && a.maskedPreview ? `<div class="approval-preview small" style="font-family:monospace;">${esc(a.secretName)} = ${esc(a.maskedPreview)}</div>` : ''}<div class="muted small">${esc(a.summary)}</div><div class="item-actions"><button type="button" class="primary sm btn-approve" data-approve-id="${esc(a.id)}">Approve</button><button type="button" class="danger sm" data-deny-id="${esc(a.id)}">Deny</button></div></div>`
        )
        .join('');
    }
    const humans = extState.pendingHumanSteps || [];
    $('human-section')?.classList.toggle('hidden', humans.length === 0);
    if ($('human-count')) $('human-count').textContent = String(humans.length);
    if ($('human-list')) {
      $('human-list').innerHTML = humans
        .map((h) => `<div class="item-card"><strong>${esc(h.reason)}</strong><div class="muted small">${esc(h.instructions)}</div><div class="item-actions"><button type="button" class="primary sm" data-resume-human="${esc(h.id)}">Resume</button><button type="button" class="danger sm" data-cancel-human="${esc(h.id)}">Cancel</button></div></div>`)
        .join('');
    }
  }

  // --- Graph Mutation (Cloud DO or Local Storage) ---
  async function mutateGraph(cloudPath, method, payload, localUpdater) {
    if (isCloudReady()) {
      const res = await api(folderPath(cloudPath), { method, body: payload ? JSON.stringify(payload) : undefined });
      if (res?.graph) graph = ensureGraph(res.graph);
      healthApi?.markFlowCompleted();
      renderActiveView();
      return res;
    }
    const draft = ensureGraph(graph);
    const out = (await localUpdater(draft)) || {};
    graph = draft;
    await saveLocalGraph(draft);
    healthApi?.markFlowCompleted();
    renderActiveView();
    return { ok: true, graph: draft, ...out };
  }

  // --- Account & Overview Sync (Zero Redundant Fetches!) ---
  async function fetchAccountMe() {
    try {
      const headers = {};
      if (accountSessionToken) headers.Authorization = `Bearer ${accountSessionToken}`;
      const res = await fetch(`${getApiOrigin()}/api/v1/me`, { headers, credentials: isExt ? 'omit' : 'include' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.authenticated) {
        accountUser = data.user || null;
        accountFolders = Array.isArray(data.workspaces) ? data.workspaces : [];
        return 'ok';
      }
      accountUser = null;
      return 'unauthenticated';
    } catch {
      return 'error';
    }
  }

  async function reloadAll() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      if (isExt) {
        const res = await sendBg({ type: 'abb_get_state' });
        extState = res?.state || res || {};
        relayOrigin = extState.cloudRelay?.relayOrigin || DEFAULT_RELAY_ORIGIN;
        activeDomain = extState.currentTab?.policy?.hostname || '';
        activeTabId = extState.currentTab?.tabId || null;
        if (activeDomain && $('v3-rule-domain') && !$('v3-rule-domain').value) $('v3-rule-domain').placeholder = activeDomain;

        accountSessionToken = extState.account?.sessionToken || '';
        accountUser = extState.account?.authenticated ? (extState.account.user || null) : null;
        accountFolders = Array.isArray(extState.account?.workspaces) ? extState.account.workspaces : [];

        if (accountSessionToken && (!accountFolders.length || Date.now() - lastAccountSyncAt > 45_000)) {
          const st = await fetchAccountMe();
          lastAccountSyncAt = Date.now();
          if (st === 'unauthenticated') {
            await sendBg({ type: 'abb_account_logout' });
            accountSessionToken = ''; accountUser = null; accountFolders = []; activeFolderRootId = ''; sessionToken = '';
          }
        }

        activeFolderRootId = extState.localOnlyMode ? '' : (extState.cloudRelay?.workspaceId || accountFolders[0]?.workspaceId || '');
        sessionToken = extState.localOnlyMode ? '' : (extState.cloudRelay?.ownerToken || '');
        renderExtensionPrompts();

        const isLocal = !activeFolderRootId && Boolean(extState.localOnlyMode || extState.nativeConnected);
        if (!activeFolderRootId && !isLocal) {
          openAuthCard({ manual: false });
          lastSyncAt = Date.now();
          return;
        }
        if (!manualAuthOpen) closeAuthCard();
      }

      if (isCloudReady()) {
        const data = await api(folderPath('/overview'));
        latestData = data;
        graph = data.graph ? ensureGraph(data.graph) : await loadLocalGraph();
        if (!isExt && !manualAuthOpen) closeAuthCard();
        if (!isExt) connectConsoleEvents();
      } else {
        latestData = null;
        graph = await loadLocalGraph();
      }

      renderFolderSwitcher();
      renderAccountSection();
      renderActiveView();
      if (activeTab === 'activity') await loadAuditPage();
      lastSyncAt = Date.now();
    } catch (err) {
      showBanner('err', err?.message || 'Sync error.', 4000);
    } finally {
      isSyncing = false;
    }
  }

  // --- Web Console Hibernatable WebSocket (Zero Polling!) ---
  let consoleWs = null;
  let consoleWsTimer = null;
  function disconnectConsoleEvents() {
    if (consoleWsTimer) { clearTimeout(consoleWsTimer); consoleWsTimer = null; }
    if (consoleWs) { try { consoleWs.close(1000, 'cleanup'); } catch {} consoleWs = null; }
  }
  function connectConsoleEvents() {
    if (isExt || document.hidden || !isCloudReady()) { disconnectConsoleEvents(); return; }
    if (consoleWs && (consoleWs.readyState === WebSocket.OPEN || consoleWs.readyState === WebSocket.CONNECTING)) return;
    try {
      const origin = getApiOrigin();
      const wsProto = origin.startsWith('https://') ? 'wss://' : 'ws://';
      let wsUrl = `${wsProto}${origin.replace(/^https?:\/\//i, '')}/ws/console?workspaceId=${encodeURIComponent(activeFolderRootId)}`;
      if (!accountUser && sessionToken) wsUrl += `&token=${encodeURIComponent(sessionToken)}`;
      const ws = new WebSocket(wsUrl);
      consoleWs = ws;
      ws.addEventListener('message', (ev) => {
        if (consoleWs !== ws || document.hidden) return;
        try {
          const msg = JSON.parse(String(ev.data || ''));
          if (msg?.type === 'workspace_changed' && !consoleWsTimer) {
            consoleWsTimer = setTimeout(() => { consoleWsTimer = null; if (!document.hidden) reloadAll().catch(() => {}); }, 280);
          }
        } catch {}
      });
      ws.addEventListener('close', () => { if (consoleWs === ws) consoleWs = null; });
    } catch {}
  }

  // --- Event Wiring ---
  document.querySelectorAll('#mobile-bottom-nav button').forEach((btn) => {
    btn.addEventListener('click', () => setPrimaryTab(btn.dataset.mobileTab));
  });
  document.querySelectorAll('#folders-subtab-bar button').forEach((btn) => {
    btn.addEventListener('click', () => setSubtab(btn.dataset.folderSubtab));
  });
  document.querySelectorAll('[data-v3-view]').forEach((btn) => {
    btn.addEventListener('click', () => { graphViewMode = btn.dataset.v3View || VIEW_MODES.BY_FOLDER; renderRulesAndFoldersView(); });
  });

  $('top-refresh-btn')?.addEventListener('click', async () => {
    const btn = $('top-refresh-btn');
    btn?.classList.add('is-spinning');
    if (btn) btn.disabled = true;
    try {
      await reloadAll();
      if (activeTab === 'health') await healthApi?.render();
      showBanner('ok', 'Synced.', 1800);
    } finally {
      btn?.classList.remove('is-spinning');
      if (btn) btn.disabled = false;
    }
  });
  $('folder-switcher')?.addEventListener('change', async (e) => {
    const val = e.target.value;
    if (val === '__manage__') {
      e.target.value = activeFolderRootId || '';
      openAuthCard({ manual: true });
      return;
    }
    if (isExt) {
      await sendBg({ type: 'abb_account_switch_workspace', workspaceId: val });
    } else {
      activeFolderRootId = val;
      try { localStorage.setItem(LAST_FOLDER_KEY, val); } catch {}
    }
    await reloadAll();
  });

  $('v3-pause-all-btn')?.addEventListener('click', async () => {
    const currentPaused = Boolean(graph.globalPaused || extState?.globalPaused);
    const nextPaused = !currentPaused;
    if (extState) extState.globalPaused = nextPaused;
    graph.globalPaused = nextPaused;
    renderPauseAllButton();
    if (isExt) await sendBg({ type: 'abb_set_global_paused', paused: nextPaused });
    await mutateGraph('/graph/pause-all', 'POST', { paused: nextPaused }, (g) => { g.globalPaused = nextPaused; });
    renderPauseAllButton();
    showBanner('ok', nextPaused ? 'All rules paused.' : 'Rules resumed.', 2500);
  });

  $('v3-sentence-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const actor = $('v3-rule-actor')?.value || 'assistant';
    const actorLabel = $('v3-rule-actor')?.selectedOptions?.[0]?.textContent || 'Assistant';
    const [actionPart, oversightPart] = String($('v3-rule-action')?.value || 'draft:ask').split(':');
    const linkedFolderId = $('v3-rule-site-folder')?.value || '';
    const rawDomain = ($('v3-rule-domain')?.value || activeDomain || '').trim();
    const folderId = $('v3-rule-folder')?.value || graph.rootFolderId;
    const siteRefs = linkedFolderId
      ? [{ kind: 'folder_link', id: linkedFolderId, label: getFolderById(graph, linkedFolderId)?.name || linkedFolderId }]
      : rawDomain.split(',').map((s) => s.trim()).filter(Boolean);
    if (!siteRefs.length) { showBanner('warn', 'Enter a site domain or link a Sites Folder.', 3200); return; }
    const ttlHours = Number($('v3-rule-ttl')?.value || 0);
    const payload = {
      folderId,
      actorRef: { kind: actor === 'assistant' ? 'assistant' : 'app', id: actor, label: actorLabel },
      action: actionPart || RULE_ACTIONS.DRAFT,
      oversight: oversightPart === OVERSIGHT_MODES.AUTO ? OVERSIGHT_MODES.AUTO : OVERSIGHT_MODES.ASK,
      siteRefs,
      preferredLayer: $('v3-rule-layer')?.value || null,
      expiresAt: ttlHours > 0 ? new Date(Date.now() + ttlHours * 3600_000).toISOString() : null,
    };
    await mutateGraph('/graph/rules', 'POST', payload, (g) => ({ rule: createRule(g, payload) }));
    if ($('v3-rule-domain')) $('v3-rule-domain').value = '';
    showBanner('ok', 'Permission rule saved.', 2600);
  });

  $('v3-folder-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ($('v3-folder-name')?.value || '').trim();
    const shared = Boolean($('v3-folder-shared')?.checked);
    if (!name) return;
    await mutateGraph('/graph/folders', 'POST', { name, shared }, (g) => ({ folder: createFolder(g, { name, shared }) }));
    if ($('v3-folder-name')) $('v3-folder-name').value = '';
    showBanner('ok', `Folder "${name}" created.`, 2500);
  });

  $('v3-key-provider')?.addEventListener('change', () => {
    const d = PROVIDER_DEFAULTS[$('v3-key-provider').value];
    if (!d) return;
    if ($('v3-key-url')) $('v3-key-url').value = d.baseUrl;
    if ($('v3-key-model')) $('v3-key-model').value = d.model;
    if ($('v3-key-layer')) $('v3-key-layer').value = d.layer;
  });

  $('v3-key-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const folderId = $('v3-key-folder')?.value || graph.rootFolderId;
    const provider = $('v3-key-provider')?.value || 'gemini_decisions';
    const label = ($('v3-key-label')?.value || '').trim() || PROVIDER_DEFAULTS[provider]?.label || provider;
    const apiKey = ($('v3-key-secret')?.value || '').trim();
    const payload = {
      folderId,
      type: NODE_TYPES.KEY,
      name: label,
      apiKey,
      meta: {
        label,
        provider,
        apiUrl: ($('v3-key-url')?.value || '').trim(),
        modelId: ($('v3-key-model')?.value || '').trim(),
        layer: $('v3-key-layer')?.value || 'L3',
        requiresKey: provider !== 'ollama',
        keyMasked: maskKey(apiKey),
        hasSecret: Boolean(apiKey),
      },
    };
    const res = await mutateGraph('/graph/items', 'POST', payload, (g) => ({ item: createItem(g, payload) }));
    if (res?.item?.id && apiKey) await saveLocalSecret(res.item.id, apiKey);
    if ($('v3-key-secret')) $('v3-key-secret').value = '';
    if ($('v3-key-label')) $('v3-key-label').value = '';
    showBanner('ok', `Provider Key "${label}" saved to Folder.`, 2800);
  });

  $('v3-link-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const folderId = $('v3-link-src-folder')?.value || graph.rootFolderId;
    const targetId = $('v3-link-dst-folder')?.value || '';
    if (!targetId) return;
    try {
      await mutateGraph('/graph/links', 'POST', { folderId, targetType: 'folder', targetId }, (g) => ({ link: createLink(g, { folderId, targetType: 'folder', targetId }) }));
      showBanner('ok', 'Folder link created.', 2500);
    } catch (err) {
      showBanner('err', err?.message || String(err), 4000);
    }
  });

  // Sites / Access / Browsers / Audit forms
  $('add-site-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const domain = ($('site-domain-input')?.value || '').trim();
    const level = $('site-level-select')?.value || 'confirm';
    if (!domain) return;
    try {
      if (isExt) {
        const res = await sendBg({ type: 'abb_set_domain', domain, enabled: level !== 'blocked', level });
        if (res && res.ok === false) throw new Error(res.error || 'Domain blocked.');
      }
      if (isCloudReady()) await api(folderPath(`/policies/${encodeURIComponent(domain)}`), { method: 'PUT', body: JSON.stringify({ enabled: level !== 'blocked', level }) });
      if ($('site-domain-input')) $('site-domain-input').value = '';
      await reloadAll();
      showBanner('ok', `Site rule saved for ${domain}.`, 2500);
    } catch (err) { showBanner('err', err?.message || String(err), 4500); }
  });
  $('sites-search')?.addEventListener('input', (e) => { search.sites = e.target.value || ''; pages.sites = 1; renderSitesView(); });
  $('audit-search')?.addEventListener('input', (e) => { search.audit = e.target.value || ''; pages.audit = 1; loadAuditPage(); });

  $('cur-allow-confirm-btn')?.addEventListener('click', async () => {
    if (!activeDomain) { showBanner('warn', 'Switch to a website tab first.', 2400); return; }
    await sendBg({ type: 'abb_set_domain', domain: activeDomain, enabled: true, level: 'confirm' });
    await reloadAll();
    showBanner('ok', `${activeDomain} set to Ask First.`, 2400);
  });
  $('cur-allow-auto-btn')?.addEventListener('click', async () => {
    if (!activeDomain) { showBanner('warn', 'Switch to a website tab first.', 2400); return; }
    await sendBg({ type: 'abb_set_domain', domain: activeDomain, enabled: true, level: 'autonomous' });
    await reloadAll();
    showBanner('ok', `${activeDomain} set to Auto.`, 2400);
  });
  $('cur-block-btn')?.addEventListener('click', async () => {
    if (!activeDomain) { showBanner('warn', 'Switch to a website tab first.', 2400); return; }
    await sendBg({ type: 'abb_set_domain', domain: activeDomain, enabled: false, level: 'blocked' });
    await reloadAll();
    showBanner('ok', `${activeDomain} blocked.`, 2400);
  });

  $('copy-mcp-url-btn')?.addEventListener('click', async () => {
    const ok = await copyText(`${getApiOrigin()}/mcp`);
    showBanner(ok ? 'ok' : 'warn', ok ? 'MCP URL copied.' : 'Could not copy automatically.', 2200);
  });
  $('copy-rpc-url-btn')?.addEventListener('click', async () => {
    const u = activeFolderRootId ? `${getApiOrigin()}${folderPath('/rpc')}` : `${getApiOrigin()}/api/v1/workspaces/<folderId>/rpc`;
    const ok = await copyText(u);
    showBanner(ok ? 'ok' : 'warn', ok ? 'Direct RPC URL copied.' : 'Could not copy automatically.', 2200);
  });

  $('add-agent-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ($('agent-name-input')?.value || '').trim();
    const role = $('agent-role-select')?.value || 'operator';
    if (!name || !isCloudReady()) return;
    try {
      const res = await api(folderPath('/agents'), { method: 'POST', body: JSON.stringify({ name, role }) });
      if ($('agent-name-input')) $('agent-name-input').value = '';
      if (res?.agent?.token) showTokenBanner(`Access Key for ${name}`, res.agent.token, 'Save this key now — shown once.');
      await reloadAll();
    } catch (err) { showBanner('err', err?.message || String(err), 4000); }
  });

  $('add-browser-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ($('browser-name-input')?.value || '').trim();
    if (!name || !isCloudReady()) return;
    try {
      const res = await api(folderPath('/browsers'), { method: 'POST', body: JSON.stringify({ name }) });
      if ($('browser-name-input')) $('browser-name-input').value = '';
      if (res?.browser?.token) showTokenBanner(`Browser Key for ${name}`, res.browser.token, 'Paste this key in Advanced -> Join Folder on that browser.');
      await reloadAll();
    } catch (err) { showBanner('err', err?.message || String(err), 4000); }
  });

  // --- Auth & Account Actions ---
  const openAuthUrl = (path) => {
    const target = `${AUTH_ORIGIN}${path}`;
    if (isExt && chrome.tabs?.create) chrome.tabs.create({ url: target });
    else window.location.href = target;
  };
  $('account-signin-btn')?.addEventListener('click', () => openAuthUrl(isExt ? '/login?next=ext-bridge' : `/login?next=${encodeURIComponent(window.location.href)}`));
  $('account-passkey-btn')?.addEventListener('click', () => openAuthUrl(isExt ? '/login?mode=passkey&next=ext-bridge' : `/login?mode=passkey&next=${encodeURIComponent(window.location.href)}`));
  $('pop-account-signin-btn')?.addEventListener('click', () => openAuthCard({ manual: true }));
  $('pop-account-manage-btn')?.addEventListener('click', () => openAuthUrl('/account'));
  $('auth-cancel-btn')?.addEventListener('click', () => closeAuthCard());
  $('guest-copy-key-btn')?.addEventListener('click', async () => { if (sessionToken) { await copyText(sessionToken); showBanner('ok', 'Folder Access Key copied.', 2400); } });
  $('guest-claim-signin-btn')?.addEventListener('click', () => {
    try { if (sessionToken) sessionStorage.setItem('abb_pending_claim_token', sessionToken); } catch {}
    openAuthUrl(isExt ? '/login?next=ext-bridge' : `/login?next=${encodeURIComponent(window.location.href)}`);
  });

  $('inline-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = ($('inline-email-input')?.value || '').trim();
    if (!email) return;
    try {
      const res = await fetch(`${AUTH_ORIGIN}/api/auth/email/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }), credentials: isExt ? 'omit' : 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      pendingEmail = email;
      if ($('inline-code-hint')) $('inline-code-hint').textContent = `Enter the 6-digit code sent to ${email}`;
      $('inline-email-form')?.classList.add('hidden');
      $('inline-code-form')?.classList.remove('hidden');
    } catch (err) { if ($('auth-error')) $('auth-error').textContent = err.message; }
  });
  $('inline-code-back-btn')?.addEventListener('click', () => {
    $('inline-code-form')?.classList.add('hidden');
    $('inline-email-form')?.classList.remove('hidden');
  });
  $('inline-code-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = ($('inline-code-input')?.value || '').trim();
    if (!pendingEmail || !code) return;
    try {
      const res = await fetch(`${AUTH_ORIGIN}/api/auth/email/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: pendingEmail, code }), credentials: isExt ? 'omit' : 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.sessionToken) throw new Error(data?.error || 'Invalid code');
      if (isExt) await sendBg({ type: 'abb_account_set_session', sessionToken: data.sessionToken, user: data.user, workspaces: data.workspaces || [] });
      else { accountSessionToken = data.sessionToken; await fetchAccountMe(); }
      manualAuthOpen = false;
      await reloadAll();
      showBanner('ok', 'Signed in.', 2600);
    } catch (err) { if ($('auth-error')) $('auth-error').textContent = err.message; }
  });

  $('create-folder-root-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ($('new-root-folder-name')?.value || '').trim();
    const ownerName = ($('new-root-owner-name')?.value || '').trim();
    if (!name) return;
    try {
      if (isExt) {
        const res = await sendBg({ type: 'abb_cloud_create_workspace', relayOrigin: getApiOrigin(), workspaceName: name, ownerName });
        if (!res?.ok) throw new Error(res?.error || 'Could not create folder');
      } else {
        const res = await api('/api/v1/workspaces', { method: 'POST', body: JSON.stringify({ name, ownerName }) });
        activeFolderRootId = res.workspace.id;
        try { localStorage.setItem(LAST_FOLDER_KEY, activeFolderRootId); } catch {}
        await fetchAccountMe();
      }
      if ($('new-root-folder-name')) $('new-root-folder-name').value = '';
      manualAuthOpen = false;
      await reloadAll();
      showBanner('ok', `Folder "${name}" created.`, 2800);
    } catch (err) { if ($('auth-error')) $('auth-error').textContent = err.message; }
  });

  $('login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = ($('login-token')?.value || '').trim();
    const info = parseTokenInfo(raw);
    if (!info) { if ($('auth-error')) $('auth-error').textContent = 'Invalid Folder Access Key format.'; return; }
    if (!isExt && info.kind === 'ext') {
      if ($('auth-error')) $('auth-error').textContent = 'Browser Keys (abb_ext_...) are for linking the extension. Use a Folder Owner/Admin Key (abb_usr_...) here.';
      return;
    }
    try {
      if (isExt) {
        const res = await sendBg({ type: 'abb_cloud_connect', relayOrigin: getApiOrigin(), browserToken: raw });
        if (!res?.ok) throw new Error(res?.error || 'Could not join folder');
      } else {
        sessionToken = info.raw;
        activeFolderRootId = info.folderId;
        await api(folderPath('/overview'));
        try { sessionStorage.setItem(STORAGE_KEY, sessionToken); } catch {}
      }
      if ($('login-token')) $('login-token').value = '';
      if ($('auth-error')) $('auth-error').textContent = '';
      manualAuthOpen = false;
      await reloadAll();
    } catch (err) {
      if (!isExt) { sessionToken = ''; activeFolderRootId = ''; }
      if ($('auth-error')) $('auth-error').textContent = err.message;
    }
  });

  const handleSignOut = async () => {
    if (isExt) {
      await sendBg({ type: 'abb_account_logout' });
    } else {
      fetch(`${getApiOrigin()}/api/v1/me/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
      try { sessionStorage.removeItem(STORAGE_KEY); localStorage.removeItem(STORAGE_KEY); } catch {}
      disconnectConsoleEvents();
    }
    accountUser = null; accountSessionToken = ''; accountFolders = []; sessionToken = ''; activeFolderRootId = ''; latestData = null;
    openAuthCard({ manual: false });
  };
  $('pop-account-logout-btn')?.addEventListener('click', handleSignOut);
  $('pop-disconnect-btn')?.addEventListener('click', handleSignOut);

  // Extension mode switches & popout / desktop-only sidepanel
  if (isExt) {
    const isMobileBrowser = /Android|Mobile|iPhone|iPad|Quetta|Kiwi|Lemur|Mises/i.test(navigator.userAgent || '');
    if (isFullTab || isMobileBrowser) $('popout-btn')?.classList.add('hidden');
    $('popout-btn')?.addEventListener('click', () => chrome.tabs?.create?.({ url: chrome.runtime.getURL('popup/popup.html?tab=1') }));
    $('cloud-console-btn')?.addEventListener('click', () => {
      closeMenuPopover();
      const ui = `?ui=${encodeURIComponent(buildUiQueryParam())}`;
      chrome.tabs?.create?.({ url: `${getApiOrigin()}/console${ui}` });
    });
    const canUseSidePanel = !isSidePanel && !isMobileBrowser && typeof chrome !== 'undefined' && typeof chrome.sidePanel?.open === 'function';
    if (canUseSidePanel) $('sidepanel-btn')?.classList.remove('hidden');
    $('sidepanel-btn')?.addEventListener('click', async () => {
      closeMenuPopover();
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.windowId && chrome.sidePanel?.open) {
          await chrome.sidePanel.open({ windowId: tab.windowId });
          if (!isFullTab) window.close();
          else showBanner('ok', 'Side Panel opened.', 2200);
          return;
        }
        showBanner('warn', 'Side Panel is only available on Desktop Chrome 116+.', 3000);
      } catch (err) { showBanner('err', err?.message || String(err), 3000); }
    });
    const setLocalMode = async (enabled) => {
      closeMenuPopover();
      const res = await sendBg({ type: 'abb_set_local_only_mode', enabled, reconnectCloud: !enabled });
      manualAuthOpen = false;
      await reloadAll();
      if (!enabled && !res?.reconnected && !activeFolderRootId) {
        showBanner('info', 'Sign in or join a Folder to connect Cloud Sync.', 3200);
      } else {
        showBanner('ok', enabled ? 'Switched to Local Mode (offline, low RAM).' : 'Connected to Cloud Sync.', 2400);
      }
    };
    $('local-only-btn')?.addEventListener('click', () => setLocalMode(true));
    $('local-mode-exit-btn')?.addEventListener('click', () => openAuthCard({ manual: true, openAdvanced: true }));
    $('local-mode-signin-btn')?.addEventListener('click', () => openAuthCard({ manual: true }));
    document.querySelectorAll('[data-set-mode]').forEach((b) => {
      b.addEventListener('click', () => setLocalMode(b.dataset.setMode === 'local'));
    });

    // Pause refreshes while hidden or actively typing in a form (prevents wiping user input!)
    let pendingBgRefresh = false;
    let bgTimer = null;
    chrome.runtime?.onMessage?.addListener((msg) => {
      if (msg?.type !== 'abb_state_changed') return;
      if (document.hidden || document.activeElement?.matches?.('input, textarea') || sharingFolderId) {
        pendingBgRefresh = true;
        return;
      }
      if (bgTimer) return;
      bgTimer = setTimeout(() => {
        bgTimer = null;
        if (document.hidden || document.activeElement?.matches?.('input, textarea') || sharingFolderId) {
          pendingBgRefresh = true;
          return;
        }
        pendingBgRefresh = false;
        reloadAll().catch(() => {});
      }, 300);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && pendingBgRefresh) { pendingBgRefresh = false; reloadAll().catch(() => {}); }
    });
  } else {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) disconnectConsoleEvents();
      else { connectConsoleEvents(); if (Date.now() - lastSyncAt > 3000) reloadAll().catch(() => {}); }
    });
  }

  // Delegated inline Share Folder submit (replaces window.prompt which kills Chrome popups!)
  document.addEventListener('submit', async (e) => {
    const shareForm = e.target?.closest?.('[data-inline-share-form]');
    if (!shareForm) return;
    e.preventDefault();
    const fId = shareForm.dataset.inlineShareForm;
    const fd = new FormData(shareForm);
    const name = String(fd.get('member') || '').trim();
    const role = String(fd.get('role') || 'operator').trim();
    if (!name || !fId) return;
    try {
      await mutateGraph(`/graph/folders/${encodeURIComponent(fId)}/members`, 'POST', { name, email: name, role }, (g) => {
        const x = getFolderById(g, fId);
        if (x) { x.shared = true; x.members = [...(x.members || []), { id: `fm_${Date.now()}`, name, email: name, role }]; }
      });
      sharingFolderId = '';
      renderRulesAndFoldersView();
      showBanner('ok', `Shared folder with ${name} (${role}).`, 2800);
    } catch (err) {
      showBanner('err', err?.message || 'Could not share folder.', 3500);
    }
  });

  // Delegated click handlers for dynamic lists
  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest?.('#v3-toggle-templates-btn')) { showAllTemplates = !showAllTemplates; renderTemplatesBanner(); return; }

    const tpl = t.closest?.('[data-v3-apply-tpl]')?.dataset.v3ApplyTpl;
    if (tpl) {
      await mutateGraph('/graph/templates/apply', 'POST', { templateId: tpl, activeDomain }, (g) => applyTemplate(g, tpl, { activeDomain }));
      showBanner('ok', 'Template applied.', 2500);
      return;
    }

    const togF = t.closest?.('[data-v3-toggle-folder]')?.dataset.v3ToggleFolder;
    if (togF) {
      const f = getFolderById(graph, togF);
      if (f) await mutateGraph('/graph/folders', 'POST', { id: togF, paused: !f.paused }, (g) => { const x = getFolderById(g, togF); if (x) x.paused = !x.paused; });
      return;
    }

    const shareF = t.closest?.('[data-v3-share-folder]')?.dataset.v3ShareFolder;
    if (shareF) {
      sharingFolderId = sharingFolderId === shareF ? '' : shareF;
      renderRulesAndFoldersView();
      return;
    }
    if (t.closest?.('[data-cancel-share]')) {
      sharingFolderId = '';
      renderRulesAndFoldersView();
      return;
    }
    if (t.closest?.('[data-open-signin]')) {
      openAuthCard({ manual: true });
      return;
    }

    const delF = t.closest?.('[data-v3-del-folder]')?.dataset.v3DelFolder;
    if (delF) {
      await mutateGraph(`/graph/folders/${encodeURIComponent(delF)}?force=1`, 'DELETE', null, (g) => {
        g.folders = g.folders.filter((x) => x.id !== delF);
        g.items = g.items.filter((x) => x.folderId !== delF);
        g.links = g.links.filter((x) => x.folderId !== delF && x.targetId !== delF);
        g.rules = g.rules.filter((x) => x.folderId !== delF);
      });
      return;
    }

    const togR = t.closest?.('[data-v3-toggle-rule]')?.dataset.v3ToggleRule;
    if (togR) {
      const r = graph.rules.find((x) => x.id === togR);
      if (r) await mutateGraph('/graph/rules', 'POST', { id: togR, paused: !r.paused }, (g) => { const x = g.rules.find((y) => y.id === togR); if (x) x.paused = !x.paused; });
      return;
    }

    const delR = t.closest?.('[data-v3-del-rule]')?.dataset.v3DelRule;
    if (delR) { await mutateGraph(`/graph/rules/${encodeURIComponent(delR)}`, 'DELETE', null, (g) => { g.rules = g.rules.filter((x) => x.id !== delR); }); return; }

    const runBtn = t.closest?.('[data-v3-run-rule]');
    if (runBtn) {
      const folderId = runBtn.dataset.v3RunFolder || graph.rootFolderId;
      setPrimaryTab('assistant', { refresh: false });
      const apiAsst = await ensureAssistantLoaded();
      apiAsst?.selectFolder(folderId);
      return;
    }

    const delItem = t.closest?.('[data-v3-del-item]')?.dataset.v3DelItem;
    if (delItem) { await mutateGraph(`/graph/items/${encodeURIComponent(delItem)}`, 'DELETE', null, (g) => { g.items = g.items.filter((x) => x.id !== delItem); }); return; }

    const keyUp = t.closest?.('[data-v3-key-up]')?.dataset.v3KeyUp;
    if (keyUp) {
      const item = graph.items.find((x) => x.id === keyUp);
      if (item) {
        const nextOrder = Math.max(0, Number(item.sortOrder || 1) - 1.5);
        await mutateGraph('/graph/items', 'POST', { id: keyUp, sortOrder: nextOrder }, (g) => { const x = g.items.find((y) => y.id === keyUp); if (x) x.sortOrder = nextOrder; });
      }
      return;
    }

    const delLink = t.closest?.('[data-v3-del-link]')?.dataset.v3DelLink;
    if (delLink) { await mutateGraph(`/graph/links/${encodeURIComponent(delLink)}`, 'DELETE', null, (g) => { g.links = g.links.filter((x) => x.id !== delLink); }); return; }

    const siteLvlBtn = t.closest?.('[data-site-level]');
    if (siteLvlBtn) {
      const domain = siteLvlBtn.dataset.siteLevel;
      const level = siteLvlBtn.dataset.nextLevel;
      if (isExt) await sendBg({ type: 'abb_set_domain', domain, enabled: true, level });
      if (isCloudReady()) await api(folderPath(`/policies/${encodeURIComponent(domain)}`), { method: 'PUT', body: JSON.stringify({ enabled: true, level }) });
      await reloadAll();
      return;
    }
    const siteRem = t.closest?.('[data-site-remove]')?.dataset.siteRemove;
    if (siteRem) {
      if (isExt) await sendBg({ type: 'abb_remove_domain', domain: siteRem });
      if (isCloudReady()) await api(folderPath(`/policies/${encodeURIComponent(siteRem)}`), { method: 'DELETE' });
      await reloadAll();
      return;
    }
    const revAgent = t.closest?.('[data-revoke-agent]')?.dataset.revokeAgent;
    if (revAgent && isCloudReady()) { await api(folderPath(`/agents/${encodeURIComponent(revAgent)}`), { method: 'DELETE' }); await reloadAll(); return; }
    const revBr = t.closest?.('[data-revoke-browser]')?.dataset.revokeBrowser;
    if (revBr && isCloudReady()) { await api(folderPath(`/browsers/${encodeURIComponent(revBr)}`), { method: 'DELETE' }); await reloadAll(); return; }

    const openRoot = t.closest?.('[data-open-root-folder]')?.dataset.openRootFolder;
    if (openRoot) {
      if (isExt) await sendBg({ type: 'abb_account_switch_workspace', workspaceId: openRoot });
      else { activeFolderRootId = openRoot; try { localStorage.setItem(LAST_FOLDER_KEY, openRoot); } catch {} }
      manualAuthOpen = false;
      await reloadAll();
      return;
    }
    const delRoot = t.closest?.('[data-del-root-folder]')?.dataset.delRootFolder;
    if (delRoot) {
      try {
        await api(`/api/v1/workspaces/${encodeURIComponent(delRoot)}`, { method: 'DELETE' });
        await fetchAccountMe();
        if (activeFolderRootId === delRoot) activeFolderRootId = accountFolders[0]?.workspaceId || '';
        renderAccountSection();
        renderFolderSwitcher();
        showBanner('ok', 'Folder deleted.', 2400);
      } catch (err) { showBanner('err', err.message, 3500); }
      return;
    }
    const savedSwitch = t.closest?.('[data-switch-saved-folder]')?.dataset.switchSavedFolder;
    if (savedSwitch && isExt) { await sendBg({ type: 'abb_cloud_switch_workspace', workspaceId: savedSwitch }); manualAuthOpen = false; await reloadAll(); return; }

    const approveId = t.closest?.('[data-approve-id]')?.dataset.approveId;
    if (approveId) { await sendBg({ type: 'abb_resolve_approval', approvalId: approveId, approved: true }); await reloadAll(); return; }
    const denyId = t.closest?.('[data-deny-id]')?.dataset.denyId;
    if (denyId) { await sendBg({ type: 'abb_resolve_approval', approvalId: denyId, approved: false }); await reloadAll(); return; }
    const resHuman = t.closest?.('[data-resume-human]')?.dataset.resumeHuman;
    if (resHuman) { await sendBg({ type: 'abb_resolve_human_step', stepId: resHuman, resumed: true }); await reloadAll(); return; }
    const canHuman = t.closest?.('[data-cancel-human]')?.dataset.cancelHuman;
    if (canHuman) { await sendBg({ type: 'abb_resolve_human_step', stepId: canHuman, resumed: false }); await reloadAll(); return; }
  });

  // --- Initial Bootstrap (Single Clean Path!) ---
  setPrimaryTab(isSidePanel ? 'assistant' : 'folders', { refresh: false });
  if (isExt) {
    reloadAll();
  } else {
    (async () => {
      const hashMatch = /token=([^&]+)/.exec(window.location.hash || '');
      if (hashMatch) {
        const info = parseTokenInfo(decodeURIComponent(hashMatch[1]));
        history.replaceState(null, '', '/console');
        if (info && info.kind !== 'ext') {
          sessionToken = info.raw;
          activeFolderRootId = info.folderId;
          try { sessionStorage.setItem(STORAGE_KEY, sessionToken); } catch {}
          await reloadAll();
          return;
        }
      }
      if ((await fetchAccountMe()) === 'ok') {
        let pref = '';
        try { pref = localStorage.getItem(LAST_FOLDER_KEY) || ''; } catch {}
        activeFolderRootId = accountFolders.find((f) => f.workspaceId === pref)?.workspaceId || accountFolders[0]?.workspaceId || '';
        if (activeFolderRootId) { await reloadAll(); return; }
        openAuthCard({ manual: false });
        return;
      }
      const savedTok = (() => { try { return sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } })();
      const info = parseTokenInfo(savedTok);
      if (info && info.kind !== 'ext') {
        sessionToken = info.raw;
        activeFolderRootId = info.folderId;
        await reloadAll();
      } else {
        openAuthCard({ manual: false });
      }
    })();
  }
}
