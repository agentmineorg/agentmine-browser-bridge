import {
  BUILTIN_TEMPLATES,
  ENGINE_LAYERS,
  FOLDER_ROLES,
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
  isFolderEffectivelyPaused,
  projectView,
  resolveProviderChain,
} from '../bridge-graph.mjs';
import { PROVIDER_PRESETS, runBrowserAgentTurn } from '../ai-client.mjs';

const LOCAL_GRAPH_KEY = 'abb_v3_local_graph_v1';
const LOCAL_SECRETS_KEY = 'abb_v3_local_provider_secrets_v1';

const $ = (id) => document.getElementById(id);

function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtBytes(n) {
  const num = Number(n || 0);
  if (num >= 1024 * 1024 * 1024) return `${(num / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  if (num >= 1024) return `${Math.round(num / 1024)} KB`;
  return `${num} B`;
}

function maskKey(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.length <= 8 ? `${s.slice(0, 2)}••••` : `${s.slice(0, 4)}••••${s.slice(-4)}`;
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

async function loadLocalSecrets() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const res = await chrome.storage.local.get([LOCAL_SECRETS_KEY]);
      if (res?.[LOCAL_SECRETS_KEY]) return res[LOCAL_SECRETS_KEY];
    }
  } catch {}
  try {
    const raw = localStorage.getItem(LOCAL_SECRETS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

async function saveLocalSecret(keyId, rawKey) {
  const map = await loadLocalSecrets();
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

/**
 * Initializes the Bridge v3 Filesystem-Graph UI + Side Panel Assistant inside the unified shell.
 * Works identically in Extension Popup, Chrome Side Panel, and Web Dashboard (bridge.agentmine.org/console).
 */
export function initBridgeV3Ui(ctx) {
  const state = {
    graph: createEmptyGraph('Personal'),
    viewMode: VIEW_MODES.BY_FOLDER,
    activeDomain: '',
    activeTabId: null,
    selectedFolderId: 'fld_root',
    pickedFiles: [], // [{ name, size, type, file }]
    pickedFolderName: '',
    assistantHistory: [],
    assistantRunning: false,
    liveReadOnly: false,
    livePreferredLayer: '',
    livePreferredKeyId: '',
    showTemplates: false,
  };

  function isCloudReady() {
    return Boolean(ctx.getWorkspaceId && ctx.getWorkspaceId() && !ctx.isLocalOnly?.());
  }

  function wsPath(suffix) {
    return `/api/v1/workspaces/${encodeURIComponent(ctx.getWorkspaceId())}${suffix}`;
  }

  async function detectActiveTab() {
    if (!ctx.isExt || typeof chrome === 'undefined' || !chrome.tabs?.query) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.url && /^https?:\/\//i.test(tab.url)) {
        const u = new URL(tab.url);
        state.activeDomain = u.hostname.replace(/^www\./, '');
        state.activeTabId = tab.id || null;
      }
    } catch {}
  }

  async function mutateGraph(cloudPath, method, payload, localUpdater) {
    if (isCloudReady()) {
      const res = await ctx.api(wsPath(cloudPath), {
        method,
        body: payload ? JSON.stringify(payload) : undefined,
      });
      if (res?.graph) {
        state.graph = ensureGraph(res.graph);
      }
      renderAll();
      if (typeof ctx.onGraphSynced === 'function') {
        ctx.onGraphSynced(res);
      }
      return res;
    }
    const g = ensureGraph(state.graph);
    const out = await localUpdater(g);
    state.graph = g;
    await saveLocalGraph(g);
    renderAll();
    return { ok: true, graph: g, ...out };
  }

  function populateFolderSelects() {
    const folders = state.graph.folders || [];
    const ids = ['v3-rule-folder', 'v3-key-folder', 'v3-link-src-folder', 'v3-link-dst-folder', 'v3-asst-folder'];
    for (const id of ids) {
      const sel = $(id);
      if (!sel) continue;
      const prev = sel.value;
      sel.innerHTML = folders
        .map((f) => `<option value="${esc(f.id)}">${esc(f.name)}${f.shared ? ' (Shared)' : ''}</option>`)
        .join('');
      if (prev && folders.some((f) => f.id === prev)) {
        sel.value = prev;
      } else if (id === 'v3-asst-folder' && folders.some((f) => f.id === state.selectedFolderId)) {
        sel.value = state.selectedFolderId;
      }
    }

    // Populate "Target Site or Linked Folder" datalist / dropdown
    const siteSel = $('v3-rule-site-folder');
    if (siteSel) {
      const prev = siteSel.value;
      siteSel.innerHTML =
        `<option value="">Direct site domain</option>` +
        folders
          .filter((f) => f.id !== state.graph.rootFolderId)
          .map((f) => `<option value="${esc(f.id)}">Link Folder: ${esc(f.name)}</option>`)
          .join('');
      if (prev) siteSel.value = prev;
    }
  }

  function renderTopTemplateSuggestion() {
    const slot = $('v3-template-suggest');
    if (!slot) return;
    const templates = getTemplatesForDomain(state.activeDomain);
    const top = templates[0];
    if (!top) {
      slot.classList.add('hidden');
      return;
    }
    slot.classList.remove('hidden');
    const heading = top.recommended && state.activeDomain
      ? `Suggested for ${state.activeDomain}`
      : 'Quick Start Template';
    slot.innerHTML = `
      <div class="v3-tpl-banner">
        <div class="v3-tpl-copy">
          <div class="row" style="gap:6px;align-items:center;">
            <span class="badge info">${esc(heading)}</span>
            <strong>${esc(top.name)}</strong>
          </div>
          <p class="muted small" style="margin-top:3px;">${esc(top.tagline)}</p>
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="primary sm" data-v3-apply-tpl="${esc(top.id)}">Use Template</button>
          <button type="button" class="sm" id="v3-toggle-templates-btn">${state.showTemplates ? 'Hide Templates' : 'All Templates'}</button>
        </div>
      </div>
      <div id="v3-templates-drawer" class="v3-template-grid ${state.showTemplates ? '' : 'hidden'}">
        ${templates
          .map(
            (t) => `
          <div class="v3-tpl-card">
            <div class="row" style="justify-content:space-between;align-items:center;gap:6px;">
              <strong>${esc(t.name)}</strong>
              ${t.shared ? '<span class="badge warn">Shared</span>' : ''}
            </div>
            <p class="muted small" style="margin:4px 0 8px;">${esc(t.tagline)}</p>
            <button type="button" class="sm primary" data-v3-apply-tpl="${esc(t.id)}">Use Template</button>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  function renderPauseAllButton() {
    const btn = $('v3-pause-all-btn');
    if (!btn) return;
    const paused = Boolean(state.graph.globalPaused);
    btn.textContent = paused ? 'Resume All' : 'Pause All';
    btn.classList.toggle('warn-btn', paused);
    btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
  }

  function renderGraphView() {
    const container = $('v3-graph-list');
    if (!container) return;

    document.querySelectorAll('[data-v3-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.v3View === state.viewMode);
    });

    const buckets = projectView(state.graph, state.viewMode);
    if (buckets.length === 0) {
      container.innerHTML = `<div class="muted small" style="padding:10px 2px;">No rules yet. Use a Template above or click Allow on the sentence builder.</div>`;
      return;
    }

    if (state.viewMode === VIEW_MODES.BY_FOLDER) {
      container.innerHTML = buckets
        .map((b) => {
          const f = b.folder;
          const bl = getBacklinks(state.graph, f.id);
          const prov = b.providers;
          const provSummary =
            prov.providers.length > 0
              ? prov.providers
                  .map((p) => `#${p.priority} ${p.label} (${p.layer}${p.modelId ? ' · ' + p.modelId : ''})`)
                  .join(' -> ')
              : 'No provider key yet';

          const rulesHtml =
            b.rules.length > 0
              ? b.rules
                  .map((r) => {
                    const fmt = formatRuleSentence(state.graph, r);
                    return `
                      <div class="v3-rule-row ${fmt.active ? '' : 'is-paused'}">
                        <div class="v3-rule-main">
                          <div class="v3-rule-sentence">${esc(fmt.text)}</div>
                          <div class="muted small">
                            ${fmt.active ? 'Active' : fmt.expired ? 'Expired' : 'Paused'}
                            ${r.scriptId ? ` · Script: ${esc(r.scriptId)}` : ''}
                            ${r.expiresAt ? ` · Expires ${esc(r.expiresAt.slice(0, 16).replace('T', ' '))}` : ''}
                          </div>
                        </div>
                        <div class="row" style="gap:5px;">
                          <button type="button" class="sm" data-v3-toggle-rule="${esc(r.id)}">${r.paused ? 'Resume' : 'Pause'}</button>
                          <button type="button" class="sm ok-btn" data-v3-run-rule="${esc(r.id)}" data-v3-run-folder="${esc(f.id)}">Run</button>
                          <button type="button" class="sm danger" data-v3-del-rule="${esc(r.id)}">Delete</button>
                        </div>
                      </div>`;
                  })
                  .join('')
              : `<div class="muted small">No rules inside this folder yet.</div>`;

          const sitesInFolder = b.items.filter((it) => it.type === NODE_TYPES.SITE);
          const keysInFolder = b.items
            .filter((it) => it.type === NODE_TYPES.KEY)
            .sort((a, c) => Number(a.sortOrder ?? 0) - Number(c.sortOrder ?? 0));

          const keysHtml = keysInFolder
            .map(
              (k, idx) => `
                <div class="v3-kv-row">
                  <span><strong>#${idx + 1} ${esc(k.meta?.label || k.name)}</strong> <span class="badge">${esc(k.meta?.layer || 'L3')}</span> <span class="muted small">${esc(k.meta?.modelId || '')} ${esc(k.meta?.keyMasked || '')}</span></span>
                  <span class="row" style="gap:4px;">
                    ${idx > 0 ? `<button type="button" class="sm" data-v3-key-up="${esc(k.id)}">Up</button>` : ''}
                    <button type="button" class="sm danger" data-v3-del-item="${esc(k.id)}">Remove</button>
                  </span>
                </div>`
            )
            .join('');

          const linksHtml = b.links
            .map((l) => {
              const targetName =
                l.targetType === 'folder'
                  ? getFolderById(state.graph, l.targetId)?.name || l.targetId
                  : state.graph.items.find((it) => it.id === l.targetId)?.name || l.targetId;
              return `
                <div class="v3-kv-row">
                  <span>Link -> <strong>${esc(targetName)}</strong> <span class="muted small">(${esc(l.targetType)})</span></span>
                  <button type="button" class="sm" data-v3-del-link="${esc(l.id)}">Unlink</button>
                </div>`;
            })
            .join('');

          const membersHtml = (f.members || [])
            .map((m) => `<span class="badge">${esc(m.name)} (${esc(m.role)})</span>`)
            .join(' ');

          return `
            <article class="v3-folder-card ${b.paused ? 'is-paused' : ''}" data-folder-id="${esc(f.id)}">
              <div class="v3-folder-head">
                <div style="min-width:0;flex:1;">
                  <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap;">
                    <strong>${esc(f.name)}</strong>
                    ${f.shared ? '<span class="badge warn">Shared</span>' : ''}
                    ${b.paused ? '<span class="badge err">Paused</span>' : '<span class="badge ok">Active</span>'}
                    ${bl.totalCount > 0 ? `<span class="badge info">Used by ${bl.totalCount}</span>` : ''}
                  </div>
                  <div class="muted small">${esc(b.subtitle)}</div>
                </div>
                <div class="row" style="gap:5px;">
                  <button type="button" class="sm" data-v3-toggle-folder="${esc(f.id)}">${f.paused ? 'Resume' : 'Pause'}</button>
                  <button type="button" class="sm" data-v3-share-folder="${esc(f.id)}">Share</button>
                  ${f.id !== state.graph.rootFolderId ? `<button type="button" class="sm danger" data-v3-del-folder="${esc(f.id)}">Delete</button>` : ''}
                </div>
              </div>

              <div class="ag-kv-grid v3-folder-meta">
                <div class="ag-kv-item">
                  <span class="ag-kv-label">Provider Chain</span>
                  <span class="ag-kv-val">${esc(provSummary)}${prov.inherited ? ` (inherited from ${esc(prov.sourceFolderName)})` : ''}</span>
                </div>
                <div class="ag-kv-item">
                  <span class="ag-kv-label">Sites in Folder</span>
                  <span class="ag-kv-val">${sitesInFolder.length > 0 ? esc(sitesInFolder.map((s) => s.meta?.domain || s.name).join(', ')) : 'None'}</span>
                </div>
              </div>

              ${membersHtml ? `<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap;"><span class="muted small">Members:</span> ${membersHtml}</div>` : ''}
              ${keysHtml ? `<div class="v3-sublist">${keysHtml}</div>` : ''}
              ${linksHtml ? `<div class="v3-sublist">${linksHtml}</div>` : ''}
              <div class="v3-sublist">${rulesHtml}</div>
            </article>
          `;
        })
        .join('');
      return;
    }

    // Dynamic Smart Views (By Site / By App / By Browser / Active)
    container.innerHTML = buckets
      .map(
        (b) => `
        <article class="v3-folder-card">
          <div class="v3-folder-head">
            <div>
              <strong>${esc(b.title)}</strong>
              ${b.subtitle ? `<span class="muted small" style="margin-left:6px;">${esc(b.subtitle)}</span>` : ''}
            </div>
            <span class="badge">${b.rules.length} rule${b.rules.length === 1 ? '' : 's'}</span>
          </div>
          <div class="v3-sublist">
            ${b.rules
              .map((r) => {
                const fmt = formatRuleSentence(state.graph, r);
                return `
                  <div class="v3-rule-row ${fmt.active ? '' : 'is-paused'}">
                    <div class="v3-rule-main">
                      <div class="v3-rule-sentence">${esc(fmt.text)}</div>
                      <div class="muted small">${fmt.active ? 'Active' : 'Paused'}</div>
                    </div>
                    <div class="row" style="gap:5px;">
                      <button type="button" class="sm" data-v3-toggle-rule="${esc(r.id)}">${r.paused ? 'Resume' : 'Pause'}</button>
                      <button type="button" class="sm ok-btn" data-v3-run-rule="${esc(r.id)}" data-v3-run-folder="${esc(r.folderId)}">Run</button>
                    </div>
                  </div>`;
              })
              .join('')}
          </div>
        </article>`
      )
      .join('');
  }

  function renderAssistantState() {
    const folderId = $('v3-asst-folder')?.value || state.selectedFolderId || state.graph.rootFolderId;
    const resolved = resolveProviderChain(state.graph, folderId, state.livePreferredKeyId || null);

    const chainEl = $('v3-asst-provider-chain');
    if (chainEl) {
      if (resolved.providers.length === 0) {
        chainEl.innerHTML = `<span class="muted small">No Provider Key in this Folder yet. Add one under Rules -> Folders -> Add Provider Key.</span>`;
      } else {
        chainEl.innerHTML = `
          <div class="ag-kv-grid">
            <div class="ag-kv-item">
              <span class="ag-kv-label">Active Chain</span>
              <span class="ag-kv-val">${esc(resolved.providers.map((p) => `#${p.priority} ${p.label} [${p.layer}]`).join(' -> '))}</span>
            </div>
            <div class="ag-kv-item">
              <span class="ag-kv-label">Source</span>
              <span class="ag-kv-val">${resolved.inherited ? `Inherited from ${esc(resolved.sourceFolderName)}` : esc(resolved.sourceFolderName || 'Folder')}</span>
            </div>
          </div>`;
      }
    }

    const keySel = $('v3-asst-key-override');
    if (keySel) {
      const prev = state.livePreferredKeyId || '';
      keySel.innerHTML =
        `<option value="">Folder Default</option>` +
        resolved.providers
          .map((p) => `<option value="${esc(p.id)}">${esc(p.label)} (${esc(p.layer)} · ${esc(p.modelId || p.provider)})</option>`)
          .join('');
      if (prev) keySel.value = prev;
    }

    const filesEl = $('v3-picked-files-list');
    if (filesEl) {
      if (state.pickedFiles.length === 0) {
        filesEl.innerHTML = `<span class="muted small">No local video folder chosen yet.</span>`;
      } else {
        filesEl.innerHTML = `
          <div class="muted small" style="margin-bottom:4px;"><strong>${esc(state.pickedFolderName || 'Selected Folder')}</strong> (${state.pickedFiles.length} file${state.pickedFiles.length === 1 ? '' : 's'})</div>
          <div class="v3-file-list">
            ${state.pickedFiles
              .slice(0, 8)
              .map((f) => `<div class="v3-kv-row"><span>${esc(f.name)}</span><span class="muted small">${esc(fmtBytes(f.size))}</span></div>`)
              .join('')}
          </div>`;
      }
    }
  }

  function renderAll() {
    populateFolderSelects();
    renderPauseAllButton();
    renderTopTemplateSuggestion();
    renderGraphView();
    renderAssistantState();
  }

  // Send live HUD directive (Read-Only clamp / Engine Hot-Swap) to active tab
  async function syncLiveHudOverrides({ saveForFuture = false } = {}) {
    const folderId = $('v3-asst-folder')?.value || state.graph.rootFolderId;
    if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime
        .sendMessage({
          type: 'abb_set_execution_override',
          readOnly: state.liveReadOnly,
          preferredLayer: state.livePreferredLayer || null,
          preferredKeyId: state.livePreferredKeyId || null,
          folderId,
          saveForFuture,
        })
        .catch(() => {});
    }
    if (saveForFuture) {
      // Save preferred layer/key onto the first matching rule in the selected folder
      const targetRule = state.graph.rules.find((r) => r.folderId === folderId) || state.graph.rules[0];
      if (targetRule) {
        await mutateGraph(
          '/graph/rules',
          'POST',
          {
            id: targetRule.id,
            preferredLayer: state.livePreferredLayer || null,
            preferredKeyId: state.livePreferredKeyId || null,
          },
          (g) => {
            const r = g.rules.find((x) => x.id === targetRule.id);
            if (r) {
              r.preferredLayer = state.livePreferredLayer || null;
              r.preferredKeyId = state.livePreferredKeyId || null;
            }
            return { rule: r };
          }
        );
        ctx.showBanner?.('ok', 'Saved engine preference for future runs.', 3000);
      }
    }
  }

  async function pickLocalVideoFolder() {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        const files = [];
        for await (const entry of dirHandle.values()) {
          if (entry.kind === 'file') {
            const file = await entry.getFile();
            if (/\.(mp4|mov|webm|m4v|mkv|png|jpg|jpeg)$/i.test(file.name) || file.type.startsWith('video/')) {
              files.push({ name: file.name, size: file.size, type: file.type || 'video/mp4', file });
            }
          }
        }
        files.sort((a, b) => a.name.localeCompare(b.name));
        state.pickedFolderName = dirHandle.name || 'Selected Folder';
        state.pickedFiles = files;
        renderAssistantState();
        ctx.showBanner?.('ok', `Loaded ${files.length} media file(s) from "${state.pickedFolderName}".`, 3500);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    // Graceful fallback via hidden <input type="file" webkitdirectory multiple>
    const input = $('v3-folder-file-input');
    if (input) input.click();
  }

  async function executeToolForAssistant(toolName, args) {
    if (toolName === 'browser_attach_file') {
      const targetName = String(args?.fileName || '').trim();
      const picked = state.pickedFiles.find((f) => f.name === targetName) || state.pickedFiles[0];
      if (!picked && !args?.signedUrl) {
        return { ok: false, code: 'NO_FILE_SELECTED', error: 'Choose a local video folder first.' };
      }
      if (picked && picked.file && ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        const buf = await picked.file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        // Chunk-safe base64 encoding for MV3 messaging
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        const base64 = btoa(binary);
        return chrome.runtime.sendMessage({
          type: 'abb_rpc_local',
          method: 'browser_attach_file',
          params: {
            tabId: args.tabId || state.activeTabId,
            fileName: picked.name,
            mimeType: picked.type || 'video/mp4',
            base64,
            selector: args.selector || 'input[type="file"]',
          },
        });
      }
    }

    if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return chrome.runtime.sendMessage({
        type: 'abb_rpc_local',
        method: toolName,
        params: args || {},
      });
    }
    if (isCloudReady()) {
      return ctx.api(wsPath('/rpc'), {
        method: 'POST',
        body: JSON.stringify({ method: toolName, params: args || {} }),
      });
    }
    return { ok: false, code: 'NO_BROWSER', error: 'Connect a browser or open the extension Side Panel to run actions.' };
  }

  async function runAssistantPrompt(promptText) {
    const clean = String(promptText || '').trim();
    if (!clean || state.assistantRunning) return;
    const logEl = $('v3-asst-log');
    const folderId = $('v3-asst-folder')?.value || state.graph.rootFolderId;
    const resolved = resolveProviderChain(state.graph, folderId, state.livePreferredKeyId || null);

    if (resolved.providers.length === 0) {
      ctx.showBanner?.('warn', 'Add a Provider Key in this Folder (or Root Folder) before running the Assistant.', 4500);
      return;
    }

    state.assistantRunning = true;
    const runBtn = $('v3-asst-run-btn');
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = 'Running...';
    }

    const localSecrets = await loadLocalSecrets();
    const providersWithKeys = resolved.providers.map((p) => ({
      ...p,
      apiKey: localSecrets[p.id] || '',
    }));

    const mediaContext =
      state.pickedFiles.length > 0
        ? `\n\nAuthorized local folder "${state.pickedFolderName}" contains ${state.pickedFiles.length} video file(s): ${state.pickedFiles.map((f) => `${f.name} (${fmtBytes(f.size)})`).join(', ')}.`
        : '';

    const appendLine = (kind, text) => {
      if (!logEl) return;
      const div = document.createElement('div');
      div.className = `v3-asst-msg v3-asst-${kind}`;
      div.textContent = text;
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
    };

    appendLine('user', clean);

    try {
      const turn = await runBrowserAgentTurn({
        providers: providersWithKeys,
        getLiveOverrides: () => ({
          readOnly: state.liveReadOnly,
          preferredLayer: state.livePreferredLayer || null,
          preferredKeyId: state.livePreferredKeyId || null,
        }),
        history: state.assistantHistory,
        userPrompt: clean + mediaContext,
        role: state.liveReadOnly ? 'analyst' : 'operator',
        executeTool: executeToolForAssistant,
        onToolEvent: (ev) => {
          if (ev.phase === 'done') {
            appendLine(
              'tool',
              `[${ev.provider?.layer || 'L3'} · ${ev.latencyMs || 0}ms] ${ev.name} -> ${ev.result?.ok === false ? ev.result?.error || 'blocked' : 'ok'}`
            );
          }
        },
      });
      state.assistantHistory = turn.messages || [];
      appendLine('ai', turn.finalText || '(Done)');
    } catch (err) {
      appendLine('err', err?.message || String(err));
    } finally {
      state.assistantRunning = false;
      if (runBtn) {
        runBtn.disabled = false;
        runBtn.textContent = 'Run Assistant';
      }
    }
  }

  // --- Wire Event Listeners ---
  $('v3-pause-all-btn')?.addEventListener('click', async () => {
    try {
      await mutateGraph('/graph/pause-all', 'POST', { paused: !state.graph.globalPaused }, (g) => {
        g.globalPaused = !g.globalPaused;
        return { globalPaused: g.globalPaused };
      });
      if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: 'abb_set_global_pause', paused: state.graph.globalPaused }).catch(() => {});
      }
      ctx.showBanner?.('ok', state.graph.globalPaused ? 'All rules paused.' : 'Rules resumed.', 2500);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 4000);
    }
  });

  // View Switcher (Smart Lenses inside Rules)
  document.querySelectorAll('[data-v3-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.dataset.v3View || VIEW_MODES.BY_FOLDER;
      renderGraphView();
    });
  });

  // Interactive Sentence Builder submit
  $('v3-sentence-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const actor = $('v3-rule-actor')?.value || 'assistant';
    const actorLabel = $('v3-rule-actor')?.selectedOptions?.[0]?.textContent || 'Assistant';
    const rawActionVal = String($('v3-rule-action')?.value || 'draft:ask');
    const [actionPart, oversightPart] = rawActionVal.includes(':')
      ? rawActionVal.split(':')
      : [rawActionVal, $('v3-rule-oversight')?.value || OVERSIGHT_MODES.ASK];
    const action = actionPart || RULE_ACTIONS.DRAFT;
    const oversight = oversightPart === OVERSIGHT_MODES.AUTO ? OVERSIGHT_MODES.AUTO : OVERSIGHT_MODES.ASK;
    const linkedFolderId = $('v3-rule-site-folder')?.value || '';
    const rawDomain = ($('v3-rule-domain')?.value || state.activeDomain || '').trim();
    const folderId = $('v3-rule-folder')?.value || state.graph.rootFolderId;
    const preferredLayer = $('v3-rule-layer')?.value || '';
    const ttlHours = Number($('v3-rule-ttl')?.value || 0);

    const siteRefs = [];
    if (linkedFolderId) {
      const f = getFolderById(state.graph, linkedFolderId);
      siteRefs.push({ kind: 'folder_link', id: linkedFolderId, label: f?.name || linkedFolderId });
    } else if (rawDomain) {
      for (const part of rawDomain.split(',').map((s) => s.trim()).filter(Boolean)) {
        siteRefs.push(part);
      }
    }
    if (siteRefs.length === 0) {
      ctx.showBanner?.('warn', 'Enter a site domain (e.g. business.facebook.com) or link a Sites Folder.', 3500);
      return;
    }
    const expiresAt = ttlHours > 0 ? new Date(Date.now() + ttlHours * 3600_000).toISOString() : null;
    const payload = {
      folderId,
      actorRef: { kind: actor === 'assistant' ? 'assistant' : 'app', id: actor, label: actorLabel },
      action,
      oversight,
      siteRefs,
      mediaRef: state.pickedFolderName ? { kind: 'item', id: 'media_picked', label: `Folder: ${state.pickedFolderName}` } : null,
      preferredLayer: preferredLayer || null,
      expiresAt,
    };
    try {
      await mutateGraph('/graph/rules', 'POST', payload, (g) => ({ rule: createRule(g, payload) }));
      if ($('v3-rule-domain')) $('v3-rule-domain').value = '';
      ctx.showBanner?.('ok', 'Permission rule saved.', 3000);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 4500);
    }
  });

  // New Folder form
  $('v3-folder-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ($('v3-folder-name')?.value || '').trim();
    const shared = Boolean($('v3-folder-shared')?.checked);
    if (!name) return;
    try {
      await mutateGraph('/graph/folders', 'POST', { name, shared }, (g) => ({
        folder: createFolder(g, { name, shared }),
      }));
      if ($('v3-folder-name')) $('v3-folder-name').value = '';
      ctx.showBanner?.('ok', `Folder "${name}" created.`, 2500);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 4000);
    }
  });

  // Provider Key preset autofill
  $('v3-key-provider')?.addEventListener('change', () => {
    const p = PROVIDER_PRESETS[$('v3-key-provider').value];
    if (!p) return;
    if ($('v3-key-url')) $('v3-key-url').value = p.baseUrl;
    if ($('v3-key-model')) $('v3-key-model').value = p.defaultModel;
    if ($('v3-key-layer')) $('v3-key-layer').value = p.layer || 'L3';
  });

  // Add Folder-Scoped Provider Key (API URL + Model ID + Layer + API Key)
  $('v3-key-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const folderId = $('v3-key-folder')?.value || state.graph.rootFolderId;
    const provider = $('v3-key-provider')?.value || 'gemini_decisions';
    const label = ($('v3-key-label')?.value || '').trim() || PROVIDER_PRESETS[provider]?.label || provider;
    const apiUrl = ($('v3-key-url')?.value || PROVIDER_PRESETS[provider]?.baseUrl || '').trim();
    const modelId = ($('v3-key-model')?.value || PROVIDER_PRESETS[provider]?.defaultModel || '').trim();
    const layer = $('v3-key-layer')?.value || 'L3';
    const apiKey = ($('v3-key-secret')?.value || '').trim();
    const payload = {
      folderId,
      type: NODE_TYPES.KEY,
      name: label,
      apiKey,
      meta: {
        label,
        provider,
        apiUrl,
        modelId,
        layer,
        requiresKey: provider !== 'ollama',
        keyMasked: maskKey(apiKey),
        hasSecret: Boolean(apiKey),
      },
    };
    try {
      const res = await mutateGraph('/graph/items', 'POST', payload, (g) => ({
        item: createItem(g, payload),
      }));
      const itemId = res?.item?.id;
      if (itemId && apiKey) {
        await saveLocalSecret(itemId, apiKey);
      }
      if ($('v3-key-secret')) $('v3-key-secret').value = '';
      if ($('v3-key-label')) $('v3-key-label').value = '';
      ctx.showBanner?.('ok', `Provider Key "${label}" added to folder.`, 3000);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 4500);
    }
  });

  // Create Link (Pass-by-Reference)
  $('v3-link-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const folderId = $('v3-link-src-folder')?.value || state.graph.rootFolderId;
    const targetId = $('v3-link-dst-folder')?.value || '';
    if (!targetId) return;
    const payload = { folderId, targetType: 'folder', targetId };
    try {
      await mutateGraph('/graph/links', 'POST', payload, (g) => ({
        link: createLink(g, payload),
      }));
      ctx.showBanner?.('ok', 'Folder link created (live pass-by-reference).', 2500);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 5000);
    }
  });

  // Delegated click handlers inside Templates + Graph List
  document.addEventListener('click', async (e) => {
    const toggleTpl = e.target.closest?.('#v3-toggle-templates-btn');
    if (toggleTpl) {
      state.showTemplates = !state.showTemplates;
      renderTopTemplateSuggestion();
      return;
    }

    const applyTplBtn = e.target.closest?.('[data-v3-apply-tpl]');
    if (applyTplBtn) {
      const templateId = applyTplBtn.dataset.v3ApplyTpl;
      try {
        await mutateGraph(
          '/graph/templates/apply',
          'POST',
          { templateId, activeDomain: state.activeDomain, mediaLabel: state.pickedFolderName },
          (g) => applyTemplate(g, templateId, { activeDomain: state.activeDomain, mediaLabel: state.pickedFolderName })
        );
        ctx.showBanner?.('ok', 'Template applied — ready to run.', 3000);
      } catch (err) {
        ctx.showBanner?.('err', err?.message || String(err), 4500);
      }
      return;
    }

    const toggleFolderBtn = e.target.closest?.('[data-v3-toggle-folder]');
    if (toggleFolderBtn) {
      const fId = toggleFolderBtn.dataset.v3ToggleFolder;
      const f = getFolderById(state.graph, fId);
      if (!f) return;
      await mutateGraph('/graph/folders', 'POST', { id: fId, paused: !f.paused }, (g) => {
        const target = getFolderById(g, fId);
        if (target) target.paused = !target.paused;
        return { folder: target };
      });
      return;
    }

    const shareFolderBtn = e.target.closest?.('[data-v3-share-folder]');
    if (shareFolderBtn) {
      const fId = shareFolderBtn.dataset.v3ShareFolder;
      const email = window.prompt('Enter teammate name or email to share this folder with:');
      if (!email) return;
      const role = window.prompt('Role (owner / operator / viewer):', 'operator') || 'operator';
      try {
        await mutateGraph(`/graph/folders/${encodeURIComponent(fId)}/members`, 'POST', { name: email, email, role }, (g) => {
          const target = getFolderById(g, fId);
          if (target) {
            target.shared = true;
            target.members = target.members || [];
            target.members.push({ id: `fm_${Date.now()}`, name: email, email, role });
          }
          return { folder: target };
        });
        ctx.showBanner?.('ok', `Shared folder with ${email} (${role}).`, 3000);
      } catch (err) {
        ctx.showBanner?.('err', err?.message || String(err), 4500);
      }
      return;
    }

    const delFolderBtn = e.target.closest?.('[data-v3-del-folder]');
    if (delFolderBtn) {
      const fId = delFolderBtn.dataset.v3DelFolder;
      try {
        await mutateGraph(`/graph/folders/${encodeURIComponent(fId)}?force=1`, 'DELETE', null, (g) => {
          g.folders = g.folders.filter((x) => x.id !== fId);
          g.items = g.items.filter((x) => x.folderId !== fId);
          g.links = g.links.filter((x) => x.folderId !== fId && x.targetId !== fId);
          g.rules = g.rules.filter((x) => x.folderId !== fId);
          return {};
        });
      } catch (err) {
        ctx.showBanner?.('err', err?.message || String(err), 4500);
      }
      return;
    }

    const toggleRuleBtn = e.target.closest?.('[data-v3-toggle-rule]');
    if (toggleRuleBtn) {
      const rId = toggleRuleBtn.dataset.v3ToggleRule;
      const r = state.graph.rules.find((x) => x.id === rId);
      if (!r) return;
      await mutateGraph('/graph/rules', 'POST', { id: rId, paused: !r.paused }, (g) => {
        const target = g.rules.find((x) => x.id === rId);
        if (target) target.paused = !target.paused;
        return { rule: target };
      });
      return;
    }

    const delRuleBtn = e.target.closest?.('[data-v3-del-rule]');
    if (delRuleBtn) {
      const rId = delRuleBtn.dataset.v3DelRule;
      await mutateGraph(`/graph/rules/${encodeURIComponent(rId)}`, 'DELETE', null, (g) => {
        g.rules = g.rules.filter((x) => x.id !== rId);
        return {};
      });
      return;
    }

    const runRuleBtn = e.target.closest?.('[data-v3-run-rule]');
    if (runRuleBtn) {
      state.selectedFolderId = runRuleBtn.dataset.v3RunFolder || state.graph.rootFolderId;
      ctx.switchTab?.('assistant');
      renderAssistantState();
      return;
    }

    const delItemBtn = e.target.closest?.('[data-v3-del-item]');
    if (delItemBtn) {
      const itId = delItemBtn.dataset.v3DelItem;
      await mutateGraph(`/graph/items/${encodeURIComponent(itId)}`, 'DELETE', null, (g) => {
        g.items = g.items.filter((x) => x.id !== itId);
        return {};
      });
      return;
    }

    const keyUpBtn = e.target.closest?.('[data-v3-key-up]');
    if (keyUpBtn) {
      const itId = keyUpBtn.dataset.v3KeyUp;
      const item = state.graph.items.find((x) => x.id === itId);
      if (!item) return;
      const nextOrder = Math.max(0, Number(item.sortOrder || 1) - 1.5);
      await mutateGraph('/graph/items', 'POST', { id: itId, sortOrder: nextOrder }, (g) => {
        const target = g.items.find((x) => x.id === itId);
        if (target) target.sortOrder = nextOrder;
        return { item: target };
      });
      return;
    }

    const delLinkBtn = e.target.closest?.('[data-v3-del-link]');
    if (delLinkBtn) {
      const lId = delLinkBtn.dataset.v3DelLink;
      await mutateGraph(`/graph/links/${encodeURIComponent(lId)}`, 'DELETE', null, (g) => {
        g.links = g.links.filter((x) => x.id !== lId);
        return {};
      });
    }
  });

  // Assistant controls
  $('v3-asst-folder')?.addEventListener('change', () => {
    state.selectedFolderId = $('v3-asst-folder').value;
    renderAssistantState();
  });

  $('v3-pick-folder-btn')?.addEventListener('click', pickLocalVideoFolder);

  $('v3-folder-file-input')?.addEventListener('change', (e) => {
    const list = Array.from(e.target.files || []);
    if (list.length === 0) return;
    state.pickedFolderName = list[0].webkitRelativePath?.split('/')?.[0] || 'Selected Files';
    state.pickedFiles = list.map((file) => ({ name: file.name, size: file.size, type: file.type || 'video/mp4', file }));
    renderAssistantState();
    ctx.showBanner?.('ok', `Loaded ${list.length} file(s).`, 3000);
  });

  $('v3-asst-readonly-chk')?.addEventListener('change', (e) => {
    state.liveReadOnly = Boolean(e.target.checked);
    syncLiveHudOverrides({ saveForFuture: false });
  });

  $('v3-asst-apply-engine-btn')?.addEventListener('click', () => {
    state.livePreferredLayer = $('v3-asst-layer-override')?.value || '';
    state.livePreferredKeyId = $('v3-asst-key-override')?.value || '';
    const saveForFuture = Boolean($('v3-asst-save-future')?.checked);
    syncLiveHudOverrides({ saveForFuture });
    if (!saveForFuture) {
      ctx.showBanner?.('ok', `Applied engine override (${state.livePreferredLayer || 'default'}) for this run.`, 2500);
    }
  });

  $('v3-asst-fb-quick-btn')?.addEventListener('click', () => {
    const input = $('v3-asst-prompt');
    if (input) {
      input.value =
        'Inspect my past scheduled posts on Meta Business Suite to learn my weekly time slots, then propose a schedule for the videos in my selected folder and draft them (ask me before clicking Schedule).';
      input.focus();
    }
  });

  $('v3-asst-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('v3-asst-prompt');
    const txt = input?.value || '';
    if (input) input.value = '';
    runAssistantPrompt(txt);
  });

  // Side Panel button (Extension mode)
  $('sidepanel-btn')?.addEventListener('click', async () => {
    try {
      if (typeof chrome !== 'undefined' && chrome.sidePanel?.open) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.windowId) {
          await chrome.sidePanel.open({ windowId: tab.windowId });
          window.close();
          return;
        }
      }
      ctx.showBanner?.('warn', 'Side Panel requires Chrome 116+.', 3000);
    } catch (err) {
      ctx.showBanner?.('err', err?.message || String(err), 3500);
    }
  });

  // Listen for live HUD hot-swap messages pushed back from content-script -> service-worker
  if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'abb_execution_override_changed') {
        if (typeof msg.readOnly === 'boolean') state.liveReadOnly = msg.readOnly;
        if (msg.preferredLayer !== undefined) state.livePreferredLayer = msg.preferredLayer || '';
        if (msg.preferredKeyId !== undefined) state.livePreferredKeyId = msg.preferredKeyId || '';
        if ($('v3-asst-readonly-chk')) $('v3-asst-readonly-chk').checked = state.liveReadOnly;
        if ($('v3-asst-layer-override')) $('v3-asst-layer-override').value = state.livePreferredLayer;
        renderAssistantState();
      }
    });
  }

  // Initial local bootstrap
  (async () => {
    await detectActiveTab();
    if (state.activeDomain && $('v3-rule-domain') && !$('v3-rule-domain').value) {
      $('v3-rule-domain').placeholder = state.activeDomain;
    }
    if (!isCloudReady()) {
      state.graph = await loadLocalGraph();
    }
    renderAll();
  })();

  return {
    setGraph(graphData) {
      if (graphData) {
        state.graph = ensureGraph(graphData);
        renderAll();
      }
    },
    refreshLocal: async () => {
      await detectActiveTab();
      if (!isCloudReady()) {
        state.graph = await loadLocalGraph();
      }
      renderAll();
    },
    getState: () => state,
  };
}
