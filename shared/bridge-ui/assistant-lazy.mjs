/**
 * Lazy-loaded Assistant module (dynamically imported ONLY when the user opens the Assistant tab or Side Panel).
 * Keeps shared/ai-client.mjs completely out of RAM during normal Popup / Folders usage on Android Quetta!
 */
import { resolveProviderChain } from '../bridge-graph.mjs';
import { runBrowserAgentTurn } from '../ai-client.mjs';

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
  if (num >= 1073741824) return `${(num / 1073741824).toFixed(1)} GB`;
  if (num >= 1048576) return `${(num / 1048576).toFixed(1)} MB`;
  if (num >= 1024) return `${Math.round(num / 1024)} KB`;
  return `${num} B`;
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

export function mountAssistantModule(ctx) {
  const state = {
    selectedFolderId: 'fld_root',
    pickedFiles: [],
    pickedFolderName: '',
    history: [],
    running: false,
    liveReadOnly: false,
    livePreferredLayer: '',
    livePreferredKeyId: '',
  };

  function render() {
    const graph = ctx.getGraph();
    const folders = graph.folders || [];
    const sel = $('v3-asst-folder');
    if (sel) {
      const prev = sel.value || state.selectedFolderId;
      sel.innerHTML = folders
        .map((f) => `<option value="${esc(f.id)}">${esc(f.name)}${f.shared ? ' (Shared)' : ''}</option>`)
        .join('');
      if (prev && folders.some((f) => f.id === prev)) sel.value = prev;
      state.selectedFolderId = sel.value || graph.rootFolderId;
    }

    const resolved = resolveProviderChain(graph, state.selectedFolderId, state.livePreferredKeyId || null);
    const chainEl = $('v3-asst-provider-chain');
    if (chainEl) {
      chainEl.innerHTML =
        resolved.providers.length === 0
          ? `<div class="muted small">No Provider Key in this Folder yet. Add one under Folders -> Add Provider Key.</div>`
          : `<div class="ag-kv-grid">
               <div class="ag-kv-item"><span class="ag-kv-label">Provider Chain</span><span class="ag-kv-val">${esc(resolved.providers.map((p) => `#${p.priority} ${p.label} [${p.layer}]`).join(' -> '))}</span></div>
               <div class="ag-kv-item"><span class="ag-kv-label">Source</span><span class="ag-kv-val">${resolved.inherited ? `Inherited from ${esc(resolved.sourceFolderName)}` : esc(resolved.sourceFolderName || 'Folder')}</span></div>
             </div>`;
    }

    const keySel = $('v3-asst-key-override');
    if (keySel) {
      keySel.innerHTML =
        `<option value="">Folder Default</option>` +
        resolved.providers.map((p) => `<option value="${esc(p.id)}">${esc(p.label)} (${esc(p.layer)})</option>`).join('');
      if (state.livePreferredKeyId) keySel.value = state.livePreferredKeyId;
    }

    const filesEl = $('v3-picked-files-list');
    if (filesEl) {
      filesEl.innerHTML =
        state.pickedFiles.length === 0
          ? `<span class="muted small">No local video folder chosen yet.</span>`
          : `<div class="muted small" style="margin-bottom:4px;"><strong>${esc(state.pickedFolderName || 'Folder')}</strong> (${state.pickedFiles.length} files)</div>` +
            state.pickedFiles
              .slice(0, 6)
              .map((f) => `<div class="v3-kv-row"><span>${esc(f.name)}</span><span class="muted small">${esc(fmtBytes(f.size))}</span></div>`)
              .join('');
    }
  }

  async function syncOverrides({ saveForFuture = false } = {}) {
    if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime
        .sendMessage({
          type: 'abb_set_execution_override',
          readOnly: state.liveReadOnly,
          preferredLayer: state.livePreferredLayer || null,
          preferredKeyId: state.livePreferredKeyId || null,
          folderId: state.selectedFolderId,
          saveForFuture,
        })
        .catch(() => {});
    }
    if (saveForFuture) {
      const g = ctx.getGraph();
      const target = g.rules.find((r) => r.folderId === state.selectedFolderId) || g.rules[0];
      if (target) {
        await ctx.mutateGraph(
          '/graph/rules',
          'POST',
          { id: target.id, preferredLayer: state.livePreferredLayer || null, preferredKeyId: state.livePreferredKeyId || null },
          (draft) => {
            const r = draft.rules.find((x) => x.id === target.id);
            if (r) {
              r.preferredLayer = state.livePreferredLayer || null;
              r.preferredKeyId = state.livePreferredKeyId || null;
            }
          }
        );
        ctx.showBanner('ok', 'Saved engine preference for future runs.', 2800);
      }
    }
  }

  async function pickFolder() {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'read' });
        const files = [];
        for await (const entry of dir.values()) {
          if (entry.kind === 'file') {
            const file = await entry.getFile();
            if (/\.(mp4|mov|webm|m4v|mkv|png|jpg|jpeg)$/i.test(file.name) || file.type.startsWith('video/')) {
              files.push({ name: file.name, size: file.size, type: file.type || 'video/mp4', file });
            }
          }
        }
        files.sort((a, b) => a.name.localeCompare(b.name));
        state.pickedFolderName = dir.name || 'Selected Folder';
        state.pickedFiles = files;
        render();
        ctx.showBanner('ok', `Loaded ${files.length} file(s) from "${state.pickedFolderName}".`, 3000);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    $('v3-folder-file-input')?.click();
  }

  async function executeTool(toolName, args) {
    if (toolName === 'browser_attach_file') {
      const targetName = String(args?.fileName || '').trim();
      const picked = state.pickedFiles.find((f) => f.name === targetName) || state.pickedFiles[0];
      if (!picked && !args?.signedUrl) return { ok: false, code: 'NO_FILE_SELECTED', error: 'Choose a local video folder first.' };
      if (picked?.file && ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        const bytes = new Uint8Array(await picked.file.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return chrome.runtime.sendMessage({
          type: 'abb_rpc_local',
          method: 'browser_attach_file',
          params: {
            tabId: args.tabId || ctx.getActiveTabId(),
            fileName: picked.name,
            mimeType: picked.type || 'video/mp4',
            base64: btoa(binary),
            selector: args.selector || 'input[type="file"]',
          },
        });
      }
    }
    if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      return chrome.runtime.sendMessage({ type: 'abb_rpc_local', method: toolName, params: args || {} });
    }
    if (ctx.isCloudReady()) {
      return ctx.api(ctx.folderPath('/rpc'), { method: 'POST', body: JSON.stringify({ method: toolName, params: args || {} }) });
    }
    return { ok: false, code: 'NO_BROWSER', error: 'Connect a browser or open the extension Side Panel.' };
  }

  async function runPrompt(promptText) {
    const clean = String(promptText || '').trim();
    if (state.running) return;
    if (!clean) {
      ctx.showBanner('warn', 'Enter a task prompt or tap Facebook Schedule Preset first.', 3000);
      $('v3-asst-prompt')?.focus();
      return;
    }
    const graph = ctx.getGraph();
    const resolved = resolveProviderChain(graph, state.selectedFolderId, state.livePreferredKeyId || null);
    if (resolved.providers.length === 0) {
      ctx.showBanner('warn', 'Add a Provider Key inside this Folder (or root Folder) first.', 4000);
      return;
    }

    state.running = true;
    const runBtn = $('v3-asst-run-btn');
    if (runBtn) { runBtn.disabled = true; runBtn.textContent = 'Running...'; }

    const logEl = $('v3-asst-log');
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
      const secrets = await loadLocalSecrets();
      const providers = resolved.providers.map((p) => ({ ...p, apiKey: secrets[p.id] || '' }));
      const mediaCtx = state.pickedFiles.length
        ? `\n\nAuthorized folder "${state.pickedFolderName}" has ${state.pickedFiles.length} file(s): ${state.pickedFiles.map((f) => `${f.name} (${fmtBytes(f.size)})`).join(', ')}.`
        : '';
      const turn = await runBrowserAgentTurn({
        providers,
        getLiveOverrides: () => ({
          readOnly: state.liveReadOnly,
          preferredLayer: state.livePreferredLayer || null,
          preferredKeyId: state.livePreferredKeyId || null,
        }),
        history: state.history,
        userPrompt: clean + mediaCtx,
        role: state.liveReadOnly ? 'analyst' : 'operator',
        executeTool,
        onToolEvent: (ev) => {
          if (ev.phase === 'done') {
            appendLine('tool', `[${ev.provider?.layer || 'L3'} · ${ev.latencyMs || 0}ms] ${ev.name} -> ${ev.result?.ok === false ? ev.result?.error || 'blocked' : 'ok'}`);
          }
        },
      });
      state.history = turn.messages || [];
      appendLine('ai', turn.finalText || '(Done)');
    } catch (err) {
      ctx.recordTelemetryError?.('assistant_run', err);
      appendLine('err', err?.message || String(err));
    } finally {
      state.running = false;
      if (runBtn) { runBtn.disabled = false; runBtn.textContent = 'Run Assistant'; }
    }
  }

  // Event bindings
  $('v3-asst-folder')?.addEventListener('change', () => { state.selectedFolderId = $('v3-asst-folder').value; render(); });
  $('v3-pick-folder-btn')?.addEventListener('click', pickFolder);
  $('v3-folder-file-input')?.addEventListener('change', (e) => {
    const list = Array.from(e.target.files || []);
    if (!list.length) return;
    state.pickedFolderName = list[0].webkitRelativePath?.split('/')?.[0] || 'Selected Files';
    state.pickedFiles = list.map((file) => ({ name: file.name, size: file.size, type: file.type || 'video/mp4', file }));
    render();
  });
  $('v3-asst-readonly-chk')?.addEventListener('change', (e) => { state.liveReadOnly = Boolean(e.target.checked); syncOverrides(); });
  $('v3-asst-apply-engine-btn')?.addEventListener('click', () => {
    state.livePreferredLayer = $('v3-asst-layer-override')?.value || '';
    state.livePreferredKeyId = $('v3-asst-key-override')?.value || '';
    const saveForFuture = Boolean($('v3-asst-save-future')?.checked);
    syncOverrides({ saveForFuture });
    if (!saveForFuture) ctx.showBanner('ok', `Switched live (${state.livePreferredLayer || 'default'}).`, 2500);
  });
  $('v3-asst-fb-quick-btn')?.addEventListener('click', () => {
    const input = $('v3-asst-prompt');
    if (input) {
      input.value = 'Inspect my past scheduled posts on Meta Business Suite to learn my weekly slots, then draft the videos in my selected folder (ask me before clicking Schedule).';
      input.focus();
    }
  });
  $('v3-asst-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('v3-asst-prompt');
    const txt = input?.value || '';
    if (input) input.value = '';
    runPrompt(txt);
  });

  if (ctx.isExt && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'abb_execution_override_changed') {
        if (typeof msg.readOnly === 'boolean') state.liveReadOnly = msg.readOnly;
        if (msg.preferredLayer !== undefined) state.livePreferredLayer = msg.preferredLayer || '';
        if (msg.preferredKeyId !== undefined) state.livePreferredKeyId = msg.preferredKeyId || '';
        if ($('v3-asst-readonly-chk')) $('v3-asst-readonly-chk').checked = state.liveReadOnly;
        if ($('v3-asst-layer-override')) $('v3-asst-layer-override').value = state.livePreferredLayer;
        render();
      }
    });
  }

  render();
  return {
    render,
    selectFolder(folderId) {
      state.selectedFolderId = folderId || 'fld_root';
      render();
    },
  };
}
