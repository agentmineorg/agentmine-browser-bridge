/**
 * Lazy-loaded OS File Explorer Composers & Dynamic AI Model Catalog (v3.2)
 * Dynamically imported on first + Add / Templates tap — keeps initial Android Quetta boot ultra-lean!
 */
import {
  NODE_TYPES,
  OVERSIGHT_MODES,
  RULE_ACTIONS,
  auditGraphOrganization,
  autoOrganizeGraph,
  getFolderById,
  getFolderPath,
  getStandardFolder,
  getTemplatesForDomain,
} from '../bridge-graph.mjs';

export { autoOrganizeGraph };

export function renderTidyPanelHtml(graph) {
  const audit = auditGraphOrganization(graph);
  if (audit.clean) {
    return `
      <div class="exp-composer-head">
        <strong>Directory Tree is Clean</strong>
        <button type="button" class="sm" data-close-tidy="1">Close</button>
      </div>
      <div class="muted small">All folders follow the protected standard layout (/projects, /sites, /ai, /templates) with zero misplaced items, duplicates, or expired active rules.</div>`;
  }
  return `
    <div class="exp-composer-head">
      <strong>Auto-Organizer (${audit.issues.length} suggestion${audit.issues.length === 1 ? '' : 's'})</strong>
      <button type="button" class="sm" data-close-tidy="1">Close</button>
    </div>
    <div class="stack" style="gap:5px;">
      ${audit.issues
        .slice(0, 8)
        .map((i) => `<div class="v3-kv-row"><span>${esc(i.message)}</span><span class="status-tag ${i.severity === 'warn' ? 'warn' : 'info'}">${esc(i.code.replaceAll('_', ' ').toLowerCase())}</span></div>`)
        .join('')}
    </div>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:4px;">
      <label class="check-row"><input type="checkbox" id="exp-tidy-prune" /> Also remove empty folders</label>
      <button type="button" id="exp-tidy-apply-btn" class="primary sm">Auto-Organize Now ($0)</button>
    </div>`;
}

export const AI_PROVIDERS = {
  gemini_decisions: {
    label: 'Gemini Decisions (L2)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    layer: 'L2',
    requiresKey: true,
    models: [{ id: 'decisions-v1', label: 'decisions-v1 (Non-autoregressive L2)' }],
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    layer: 'L3',
    requiresKey: true,
    models: [
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Fast · Cost-Efficient)' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Balanced)' },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Deep Reasoning)' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Legacy)' },
    ],
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    layer: 'L3',
    requiresKey: true,
    models: [
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (Cost-Efficient)' },
      { id: 'gpt-4.1', label: 'GPT-4.1 (Reasoning)' },
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
    ],
  },
  anthropic: {
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    layer: 'L3',
    requiresKey: true,
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (Fast)' },
    ],
  },
  ollama: {
    label: 'Local Ollama ($0)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    layer: 'L3',
    requiresKey: false,
    models: [
      { id: 'llama3.2', label: 'Llama 3.2 (Local $0)' },
      { id: 'qwen2.5:7b', label: 'Qwen 2.5 7B (Local $0)' },
    ],
  },
  custom: {
    label: 'Custom HTTP Endpoint',
    baseUrl: '',
    layer: 'L3',
    requiresKey: true,
    models: [],
  },
};

export const BUILTIN_ACTORS = [
  { id: 'assistant', kind: 'assistant', label: 'Assistant' },
  { id: 'claude', kind: 'app', label: 'Claude' },
  { id: 'chatgpt', kind: 'app', label: 'ChatGPT' },
  { id: 'antigravity', kind: 'app', label: 'Antigravity' },
];

export const ACTION_OPTIONS = [
  { id: RULE_ACTIONS.READ, label: 'Read' },
  { id: RULE_ACTIONS.DRAFT, label: 'Draft' },
  { id: RULE_ACTIONS.ACT, label: 'Click & Automate' },
  { id: RULE_ACTIONS.PUBLISH, label: 'Schedule & Publish' },
];

function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

let catalogModelsCache = null;
export async function fetchCatalogModels() {
  if (catalogModelsCache) return catalogModelsCache;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch('https://models.agentmine.org/api/models', { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const rows = Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : [];
      if (rows.length) {
        catalogModelsCache = rows;
        return rows;
      }
    }
  } catch {}
  return [];
}

export async function fetchLiveProviderModels(provider, apiUrl, apiKey) {
  const cleanUrl = String(apiUrl || AI_PROVIDERS[provider]?.baseUrl || '').replace(/\/$/, '');
  if (!cleanUrl) return [];
  try {
    if (provider === 'gemini' || provider === 'gemini_decisions') {
      if (!apiKey) return [];
      const res = await fetch(`${cleanUrl}/models?key=${encodeURIComponent(apiKey)}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.models || [])
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((id) => /gemini|decision/i.test(id))
        .slice(0, 30)
        .map((id) => ({ id, label: id }));
    }
    if (provider === 'ollama') {
      const base = cleanUrl.replace(/\/v1$/, '');
      const res = await fetch(`${base}/api/tags`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.models || []).map((m) => ({ id: m.name, label: `${m.name} (Local $0)` }));
    }
    const headers = {};
    if (apiKey) {
      if (provider === 'anthropic') {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else {
        headers.Authorization = `Bearer ${apiKey}`;
      }
    }
    const res = await fetch(`${cleanUrl}/models`, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    return list
      .map((m) => {
        const id = typeof m === 'string' ? m : m.id || m.name || '';
        return id ? { id, label: m.display_name ? `${m.display_name} (${id})` : id } : null;
      })
      .filter(Boolean)
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function getModelsForProvider(provider, dynamicModelsByProvider = {}, catalogRows = []) {
  const seen = new Set();
  const out = [];
  const push = (id, label) => {
    const clean = String(id || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push({ id: clean, label: label || clean });
  };
  for (const m of dynamicModelsByProvider[provider] || []) push(m.id, m.label);
  for (const m of AI_PROVIDERS[provider]?.models || []) push(m.id, m.label);
  const provKey = provider === 'gemini' ? 'google' : provider;
  for (const row of catalogRows || []) {
    const p = String(row.provider || row.vendor || '').toLowerCase();
    const id = row.id || row.model_id || row.modelId || '';
    if (id && (p.includes(provKey) || (provider === 'gemini' && /gemini/i.test(id)))) {
      push(id, row.name ? `${row.name} (${id})` : id);
    }
  }
  return out;
}

export function renderComposerHtml({
  kind,
  graph,
  currentFolderId,
  activeDomain,
  ruleDraft,
  aiDraft,
  dynamicModelsByProvider,
  catalogRows,
}) {
  const curFolder = getFolderById(graph, currentFolderId) || getFolderById(graph, graph.rootFolderId);
  const pathLabel = getFolderPath(graph, curFolder?.id)
    .map((f, i) => (i === 0 ? '' : f.name))
    .join('/') || '/';

  if (kind === 'folder') {
    return `
      <div class="exp-composer-head">
        <strong>New Folder in <code>${esc(pathLabel)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-folder-form" class="stack" style="gap:8px;">
        <input id="v3-folder-name" placeholder="Folder name (e.g. Weekly Content, Social Sites)" required autocomplete="off" />
        <div class="muted small">To share this folder with teammates, open it and tap Share anytime.</div>
        <div class="row"><button type="submit" class="primary sm">Create Folder</button></div>
      </form>`;
  }

  if (kind === 'site') {
    const dest = curFolder?.id === graph.rootFolderId ? '/sites' : pathLabel;
    return `
      <div class="exp-composer-head">
        <strong>Add Website to <code>${esc(dest)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="exp-site-form" class="stack" style="gap:8px;">
        <div class="v3-limits-grid">
          <input id="exp-site-domain" placeholder="e.g. business.facebook.com" value="${esc(activeDomain || '')}" required autocomplete="off" />
          <select id="exp-site-level">
            <option value="confirm">Ask First</option>
            <option value="autonomous">Auto</option>
          </select>
        </div>
        <div class="row"><button type="submit" class="primary sm">Save Website</button></div>
      </form>`;
  }

  if (kind === 'rule') {
    const dest = curFolder?.id === graph.rootFolderId ? '/projects' : pathLabel;
    const siteFolders = (graph.folders || []).filter(
      (f) =>
        f.id !== graph.rootFolderId &&
        (f.slug === 'sites' ||
          f.parentId === getStandardFolder(graph, 'sites')?.id ||
          graph.items.some((it) => it.folderId === f.id && it.type === NODE_TYPES.SITE))
    );
    const knownSites = [...new Set([
      ...(activeDomain ? [activeDomain] : []),
      ...(graph.items || []).filter((it) => it.type === NODE_TYPES.SITE).map((it) => it.meta?.domain || it.name),
    ])]
      .filter(Boolean)
      .slice(0, 8);

    return `
      <div class="exp-composer-head">
        <strong>New Permission Rule in <code>${esc(dest)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-sentence-form" class="stack" style="gap:8px;">
        <div class="v3-field">
          <span class="exp-sec-label">Who (Select one or more)</span>
          <div class="chip-group">
            ${BUILTIN_ACTORS.map((a) => {
              const sel = ruleDraft.actors.some((x) => x.id === a.id);
              return `<button type="button" class="chip-btn ${sel ? 'selected' : ''}" data-rule-toggle-actor="${esc(a.id)}">${esc(a.label)}</button>`;
            }).join('')}
            ${ruleDraft.actors
              .filter((x) => !BUILTIN_ACTORS.some((b) => b.id === x.id))
              .map((a) => `<button type="button" class="chip-btn selected" data-rule-toggle-actor="${esc(a.id)}">${esc(a.label)} ×</button>`)
              .join('')}
          </div>
          <div class="row" style="margin-top:4px;">
            <input id="rule-custom-actor-input" placeholder="Add custom app or agent name..." autocomplete="off" />
            <button type="button" id="rule-add-custom-actor-btn" class="sm">Add</button>
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Allowed Actions (Multi-select)</span>
          <div class="chip-group">
            ${ACTION_OPTIONS.map((a) => {
              const sel = ruleDraft.actions.includes(a.id);
              return `<button type="button" class="chip-btn ${sel ? 'selected' : ''}" data-rule-toggle-action="${esc(a.id)}">${esc(a.label)}</button>`;
            }).join('')}
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Confirmation Mode</span>
          <div class="seg-row">
            <button type="button" class="seg-btn ${ruleDraft.oversight === OVERSIGHT_MODES.ASK ? 'active' : ''}" data-rule-oversight="ask">Ask First</button>
            <button type="button" class="seg-btn ${ruleDraft.oversight === OVERSIGHT_MODES.AUTO ? 'active' : ''}" data-rule-oversight="auto">Auto</button>
          </div>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Target Websites</span>
          ${ruleDraft.sites.length ? `<div class="chip-group">${ruleDraft.sites.map((d) => `<span class="site-chip">${esc(d)}<button type="button" data-rule-rm-site="${esc(d)}" aria-label="Remove">×</button></span>`).join('')}</div>` : ''}
          <div class="row" style="margin-top:4px;">
            <input id="v3-rule-domain" placeholder="${esc(activeDomain || 'business.facebook.com, x.com')}" autocomplete="off" />
            <button type="button" id="rule-add-site-chip-btn" class="sm">Add</button>
          </div>
          ${knownSites.length ? `<div class="chip-group" style="margin-top:4px;">${knownSites.map((d) => `<button type="button" class="chip-btn ${ruleDraft.sites.includes(d) ? 'selected' : ''}" data-rule-quick-site="${esc(d)}">+ ${esc(d)}</button>`).join('')}</div>` : ''}
        </div>

        <div class="v3-limits-grid">
          <label class="v3-field">
            <span class="muted small">Include Site Folder</span>
            <select id="v3-rule-site-folder">
              <option value="">None (use websites above)</option>
              ${siteFolders.map((f) => `<option value="${esc(f.id)}" ${ruleDraft.siteFolderId === f.id ? 'selected' : ''}>/${esc(f.name)}</option>`).join('')}
            </select>
          </label>
          <label class="v3-field">
            <span class="muted small">Engine Layer</span>
            <select id="v3-rule-layer">
              <option value="" ${!ruleDraft.preferredLayer ? 'selected' : ''}>Auto (L1 → L2 → L3)</option>
              <option value="L1" ${ruleDraft.preferredLayer === 'L1' ? 'selected' : ''}>L1 Script ($0 · instant)</option>
              <option value="L2" ${ruleDraft.preferredLayer === 'L2' ? 'selected' : ''}>L2 Decision (non-autoregressive)</option>
              <option value="L3" ${ruleDraft.preferredLayer === 'L3' ? 'selected' : ''}>L3 LLM (autoregressive)</option>
            </select>
          </label>
        </div>

        <div class="v3-field">
          <span class="exp-sec-label">Auto-Expire</span>
          <div class="chip-group">
            <button type="button" class="chip-btn ${ruleDraft.expiryMode === 'none' ? 'selected' : ''}" data-rule-expiry-mode="none">No expiry</button>
            <button type="button" class="chip-btn ${ruleDraft.expiryMode === 'duration' ? 'selected' : ''}" data-rule-expiry-mode="duration">Duration</button>
            <button type="button" class="chip-btn ${ruleDraft.expiryMode === 'datetime' ? 'selected' : ''}" data-rule-expiry-mode="datetime">Exact Date &amp; Time</button>
          </div>
          ${ruleDraft.expiryMode === 'duration' ? `
            <div class="v3-limits-grid" style="margin-top:6px;">
              <input id="rule-expiry-amount" type="number" min="1" max="999" value="${esc(ruleDraft.expiryAmount || 24)}" />
              <select id="rule-expiry-unit">
                <option value="hours" ${ruleDraft.expiryUnit === 'hours' ? 'selected' : ''}>Hours</option>
                <option value="days" ${ruleDraft.expiryUnit === 'days' ? 'selected' : ''}>Days</option>
                <option value="weeks" ${ruleDraft.expiryUnit === 'weeks' ? 'selected' : ''}>Weeks</option>
              </select>
            </div>` : ''}
          ${ruleDraft.expiryMode === 'datetime' ? `<input id="rule-expiry-datetime" type="datetime-local" value="${esc(ruleDraft.expiryDatetime || '')}" style="margin-top:6px;" />` : ''}
        </div>

        <div class="row" style="justify-content:flex-end;">
          <button type="submit" id="v3-rule-save-btn" class="primary">Save Permission Rule</button>
        </div>
      </form>`;
  }

  if (kind === 'ai') {
    const dest = curFolder?.id === graph.rootFolderId ? '/ai' : pathLabel;
    const prov = AI_PROVIDERS[aiDraft.provider] || AI_PROVIDERS.gemini;
    const models = getModelsForProvider(aiDraft.provider, dynamicModelsByProvider, catalogRows);
    const isCustomProv = aiDraft.provider === 'custom';
    const isCustomModel = aiDraft.modelId === '__custom__' || isCustomProv || (aiDraft.modelId && !models.some((m) => m.id === aiDraft.modelId));
    const selectedModel = isCustomModel ? '__custom__' : (aiDraft.modelId || models[0]?.id || '');

    return `
      <div class="exp-composer-head">
        <strong>Add AI Model to <code>${esc(dest)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-key-form" class="stack" style="gap:8px;">
        <div class="v3-limits-grid">
          <label class="v3-field">
            <span class="muted small">AI / Inference Provider</span>
            <select id="v3-key-provider">
              ${Object.entries(AI_PROVIDERS)
                .map(([id, cfg]) => `<option value="${esc(id)}" ${aiDraft.provider === id ? 'selected' : ''}>${esc(cfg.label)}</option>`)
                .join('')}
            </select>
          </label>
          <label class="v3-field">
            <span class="muted small">Model (${esc(prov.layer)} · Auto-assigned)</span>
            <select id="v3-key-model-select" ${isCustomProv ? 'class="hidden"' : ''}>
              ${models.map((m) => `<option value="${esc(m.id)}" ${selectedModel === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
              <option value="__custom__" ${isCustomModel ? 'selected' : ''}>Custom model ID...</option>
            </select>
          </label>
        </div>
        ${isCustomModel ? `<input id="v3-key-model-custom" placeholder="Enter custom model ID (e.g. gemini-4-neon)" value="${esc(aiDraft.customModelId || '')}" autocomplete="off" />` : ''}
        <div class="row" style="gap:6px;">
          <input id="v3-key-secret" type="password" placeholder="${prov.requiresKey ? 'Provider API Key (encrypted at rest)' : 'API Key (optional for local Ollama)'}" autocomplete="off" style="flex:1;" />
          <button type="button" id="ai-fetch-models-btn" class="sm" title="Fetch available models directly from provider API">Fetch Models</button>
        </div>
        <input id="v3-key-label" placeholder="Nickname (optional — auto-named from provider & model)" value="${esc(aiDraft.label || '')}" autocomplete="off" />
        <details class="adv-details" ${isCustomProv ? 'open' : ''}>
          <summary class="muted small">Advanced (API Base URL &amp; Layer Override)</summary>
          <div class="v3-limits-grid" style="margin-top:8px;">
            <label class="v3-field">
              <span class="muted small">API Base URL</span>
              <input id="v3-key-url" placeholder="https://api.example.com/v1" value="${esc(aiDraft.apiUrl ?? prov.baseUrl)}" autocomplete="off" />
            </label>
            <label class="v3-field">
              <span class="muted small">Engine Layer</span>
              <select id="v3-key-layer">
                <option value="L2" ${(aiDraft.layer || prov.layer) === 'L2' ? 'selected' : ''}>L2 Decision (non-autoregressive)</option>
                <option value="L3" ${(aiDraft.layer || prov.layer) === 'L3' ? 'selected' : ''}>L3 LLM (autoregressive)</option>
              </select>
            </label>
          </div>
        </details>
        <div class="row" style="justify-content:flex-end;">
          <button type="submit" class="primary sm">Save AI Model</button>
        </div>
      </form>`;
  }

  if (kind === 'shortcut') {
    const targets = (graph.folders || []).filter((f) => f.id !== currentFolderId && f.id !== graph.rootFolderId);
    return `
      <div class="exp-composer-head">
        <strong>Add Folder Shortcut inside <code>${esc(pathLabel)}</code></strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <form id="v3-link-form" class="stack" style="gap:8px;">
        ${targets.length === 0
          ? `<div class="muted small">No other folders available to shortcut yet.</div>`
          : `<label class="v3-field">
               <span class="muted small">Target Folder (live reference)</span>
               <select id="v3-link-dst-folder">
                 ${targets.map((f) => `<option value="${esc(f.id)}">/${esc(f.name)}</option>`).join('')}
               </select>
             </label>`}
        <div class="row" style="justify-content:flex-end;">
          <button type="submit" id="v3-link-submit-btn" class="primary sm" ${targets.length === 0 ? 'disabled' : ''}>Create Shortcut</button>
        </div>
      </form>`;
  }

  if (kind === 'templates') {
    const templates = getTemplatesForDomain(activeDomain);
    return `
      <div class="exp-composer-head">
        <strong>Starter Templates</strong>
        <button type="button" class="sm" data-close-composer="1">Close</button>
      </div>
      <div class="v3-template-grid">
        ${templates
          .map(
            (t) => `
            <div class="item-card">
              <div class="item-head">
                <strong>${esc(t.name)}</strong>
                ${t.recommended ? '<span class="status-tag info">Suggested</span>' : t.shared ? '<span class="status-tag warn">Shared</span>' : ''}
              </div>
              <div class="muted small">${esc(t.tagline)}</div>
              <div class="item-actions">
                <button type="button" class="primary sm" data-v3-apply-tpl="${esc(t.id)}">Use Template</button>
              </div>
            </div>`
          )
          .join('')}
      </div>`;
  }

  return '';
}
