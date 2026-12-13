/**
 * Lean OS File Explorer Renderer (v3.2 — eager boot chunk; composers lazy-loaded in explorer-composers.mjs)
 */
import {
  NODE_TYPES,
  VIEW_MODES,
  formatRuleSentence,
  getBacklinks,
  getFolderById,
  getFolderPath,
  isFolderEffectivelyPaused,
  isSystemFolder,
  projectView,
  resolveProviderChain,
} from '../bridge-graph.mjs';

export function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const FOLDER_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ic"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
const LOCK_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ic"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;

export function renderBreadcrumbsHtml(graph, currentFolderId) {
  const pathNodes = getFolderPath(graph, currentFolderId || graph.rootFolderId);
  return pathNodes
    .map((node, idx) => {
      const isLast = idx === pathNodes.length - 1;
      const label = idx === 0 ? '/' : node.name;
      const sep = idx > 0 ? `<span class="exp-crumb-sep">/</span>` : '';
      return `${sep}<button type="button" class="exp-crumb ${isLast ? 'active' : ''}" data-exp-nav="${esc(node.id)}">${esc(label)}</button>`;
    })
    .join('');
}

function renderRuleCardHtml(graph, r) {
  const fmt = formatRuleSentence(graph, r);
  const stats = r.executionStats || { l1Runs: 0, l2Runs: 0, l3Runs: 0, totalCostUsd: 0, lastLayer: null, lastError: null };
  const statusCls = fmt.expired ? 'warn' : fmt.active ? 'ok' : 'err';
  const statusTxt = fmt.expired ? 'Expired' : fmt.active ? 'Active' : 'Paused';
  const expText = r.expiresAt ? `Expires ${new Date(r.expiresAt).toLocaleString()}` : '';
  return `
    <div class="v3-rule-row">
      <div class="item-head">
        <div class="v3-rule-sentence">${esc(fmt.text)}</div>
        <span class="status-tag ${statusCls}">${statusTxt}</span>
      </div>
      ${expText ? `<div class="muted small">${esc(expText)}</div>` : ''}
      <details class="adv-details" style="margin-top:2px;padding-top:6px;">
        <summary class="muted small">Engine &amp; History (${esc(r.preferredLayer || 'Auto L1→L2→L3')} · $${Number(stats.totalCostUsd || 0).toFixed(4)})</summary>
        <div class="ag-kv-grid" style="margin-top:6px;">
          <div class="ag-kv-item"><span class="ag-kv-label">L1 / L2 / L3 Runs</span><span class="ag-kv-val">${Number(stats.l1Runs || 0)} / ${Number(stats.l2Runs || 0)} / ${Number(stats.l3Runs || 0)}</span></div>
          <div class="ag-kv-item"><span class="ag-kv-label">Last Engine</span><span class="ag-kv-val">${esc(stats.lastLayer || 'Not run yet')}</span></div>
          <div class="ag-kv-item"><span class="ag-kv-label">Est. Cost</span><span class="ag-kv-val">$${Number(stats.totalCostUsd || 0).toFixed(4)}</span></div>
          <div class="ag-kv-item"><span class="ag-kv-label">Last Escalation</span><span class="ag-kv-val">${esc(stats.lastError || 'None')}</span></div>
        </div>
      </details>
      <div class="item-actions">
        <div class="item-actions-safe">
          <button type="button" class="sm" data-v3-toggle-rule="${esc(r.id)}">${r.paused ? 'Resume' : 'Pause'}</button>
          <button type="button" class="sm ok-btn" data-v3-run-rule="${esc(r.id)}" data-v3-run-folder="${esc(r.folderId)}">Run</button>
        </div>
        <button type="button" class="sm danger" data-v3-del-rule="${esc(r.id)}">Delete</button>
      </div>
    </div>`;
}

function renderSharedMembersHtml(folder) {
  const members = Array.isArray(folder?.members) ? folder.members : [];
  if (members.length === 0) return '';
  return `
    <div class="exp-sec-label">Shared With (${members.length})</div>
    <div class="stack" style="gap:5px;">
      ${members
        .map(
          (m) => `
          <div class="v3-kv-row">
            <div style="min-width:0;flex:1;">
              <strong>${esc(m.name || m.email)}</strong>
              ${m.email && m.email !== m.name ? `<span class="muted small"> (${esc(m.email)})</span>` : ''}
              <span class="status-tag info">${esc(m.role || 'operator')}</span>
            </div>
            <div class="row" style="gap:4px;">
              <button type="button" class="sm" data-copy-invite="${esc(folder.id)}" data-invite-member="${esc(m.email || m.name)}">Copy Invite</button>
              <button type="button" class="sm danger" data-rm-member="${esc(m.id)}" data-member-folder="${esc(folder.id)}">Remove</button>
            </div>
          </div>`
        )
        .join('')}
    </div>`;
}

function renderInlineShareFormHtml(folderId) {
  return `
    <form class="inline-share-form" data-inline-share-form="${esc(folderId)}">
      <div class="v3-limits-grid" style="margin-top:0;">
        <input type="email" name="email" placeholder="Teammate email (e.g. alex@team.com)" required autocomplete="off" />
        <input type="text" name="name" placeholder="Display name (optional)" autocomplete="off" />
        <select name="role">
          <option value="operator">Operator (Run rules)</option>
          <option value="viewer">Viewer (Read only)</option>
          <option value="owner">Owner (Full control)</option>
        </select>
      </div>
      <div class="row" style="gap:6px;">
        <button type="submit" class="primary sm">Invite &amp; Share</button>
        <button type="button" class="sm" data-cancel-share="1">Cancel</button>
      </div>
    </form>`;
}

function renderInlineRenameFormHtml(folder) {
  return `
    <form class="inline-share-form" data-inline-rename-form="${esc(folder.id)}">
      <div class="row" style="gap:6px;">
        <input type="text" name="name" value="${esc(folder.name)}" required autocomplete="off" style="flex:1;" />
        <button type="submit" class="primary sm">Save Name</button>
        <button type="button" class="sm" data-cancel-rename="1">Cancel</button>
      </div>
    </form>`;
}

export function renderExplorerBodyHtml({
  graph,
  currentFolderId,
  graphViewMode,
  sharingFolderId,
  renamingFolderId,
}) {
  if (graphViewMode !== VIEW_MODES.BY_FOLDER) {
    const buckets = projectView(graph, graphViewMode);
    if (graphViewMode === VIEW_MODES.ACTIVE && buckets.length === 0) {
      const activeFolders = (graph.folders || []).filter((f) => f.id !== graph.rootFolderId && !isFolderEffectivelyPaused(graph, f.id));
      return `
        <div class="muted small">No active rules yet. Active folders ready for rules:</div>
        ${activeFolders
          .map(
            (f) => `
            <article class="item-card">
              <div class="folder-row-head">
                <button type="button" class="folder-open-trigger" data-exp-nav="${esc(f.id)}">${FOLDER_SVG}<span>/${esc(f.name)}</span></button>
                <span class="status-tag ok">Active</span>
              </div>
            </article>`
          )
          .join('')}`;
    }
    if (buckets.length === 0) {
      return `<div class="muted small">No rules match this view yet. Tap <strong>+ Rule</strong> or <strong>Templates</strong> above.</div>`;
    }
    return buckets
      .map(
        (b) => `
        <article class="item-card">
          <div class="item-head">
            <strong>${esc(b.title)}</strong>
            <span class="status-tag info">${b.rules.length} rule${b.rules.length === 1 ? '' : 's'}</span>
          </div>
          ${b.rules.map((r) => renderRuleCardHtml(graph, r)).join('')}
        </article>`
      )
      .join('');
  }

  const cur = getFolderById(graph, currentFolderId) || getFolderById(graph, graph.rootFolderId);
  if (!cur) return `<div class="muted small">Empty directory.</div>`;

  const childFolders = (graph.folders || []).filter((f) => f.parentId === cur.id);
  const ownRules = (graph.rules || []).filter((r) => r.folderId === cur.id);
  const ownItems = (graph.items || []).filter((it) => it.folderId === cur.id);
  const ownSites = ownItems.filter((it) => it.type === NODE_TYPES.SITE);
  const ownModels = ownItems
    .filter((it) => it.type === NODE_TYPES.KEY)
    .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
  const ownLinks = (graph.links || []).filter((l) => l.folderId === cur.id);
  const resolvedAi = resolveProviderChain(graph, cur.id);
  const curPaused = isFolderEffectivelyPaused(graph, cur.id);
  const curSys = isSystemFolder(cur);
  const parts = [];

  if (cur.id !== graph.rootFolderId || sharingFolderId === cur.id || (cur.members && cur.members.length > 0)) {
    parts.push(`
      <div class="item-card ${curPaused ? 'is-paused' : ''}">
        <div class="item-head">
          <div style="min-width:0;flex:1;">
            <div class="row" style="gap:6px;flex-wrap:wrap;">
              <strong>${FOLDER_SVG} ${esc(cur.name)}</strong>
              ${curSys ? `<span class="status-tag info">${LOCK_SVG} System</span>` : ''}
              ${cur.shared ? `<span class="status-tag warn">Shared</span>` : ''}
              <span class="status-tag ${curPaused ? 'err' : 'ok'}">${curPaused ? 'Paused' : 'Active'}</span>
            </div>
            ${cur.description ? `<div class="muted small">${esc(cur.description)}</div>` : ''}
          </div>
        </div>
        ${cur.id !== graph.rootFolderId ? `
          <div class="ag-kv-grid">
            <div class="ag-kv-item">
              <span class="ag-kv-label">AI Models</span>
              <span class="ag-kv-val">${resolvedAi.providers.length ? esc(resolvedAi.providers.map((p) => `#${p.priority} ${p.label}`).join(' → ')) + (resolvedAi.inherited ? ` (from /${esc(resolvedAi.sourceFolderName)})` : '') : 'None (add in /ai)'}</span>
            </div>
            <div class="ag-kv-item">
              <span class="ag-kv-label">Contents</span>
              <span class="ag-kv-val">${childFolders.length} folder${childFolders.length === 1 ? '' : 's'} · ${ownRules.length} rule${ownRules.length === 1 ? '' : 's'} · ${ownSites.length} site${ownSites.length === 1 ? '' : 's'}</span>
            </div>
          </div>` : ''}
        ${renderSharedMembersHtml(cur)}
        ${renamingFolderId === cur.id ? renderInlineRenameFormHtml(cur) : ''}
        ${sharingFolderId === cur.id ? renderInlineShareFormHtml(cur.id) : ''}
        <div class="item-actions">
          <div class="item-actions-safe">
            <button type="button" class="sm" data-v3-toggle-folder="${esc(cur.id)}">${cur.paused ? 'Resume' : 'Pause'}</button>
            <button type="button" class="sm" data-v3-share-folder="${esc(cur.id)}">Share</button>
            ${!curSys ? `<button type="button" class="sm" data-v3-rename-folder="${esc(cur.id)}">Rename</button>` : ''}
          </div>
          ${!curSys ? `<button type="button" class="sm danger" data-v3-del-folder="${esc(cur.id)}">Delete</button>` : '<span></span>'}
        </div>
      </div>`);
  }

  if (childFolders.length > 0) {
    parts.push(`<div class="exp-sec-label">Folders (${childFolders.length})</div>`);
    for (const f of childFolders) {
      const fRules = (graph.rules || []).filter((r) => r.folderId === f.id);
      const fSites = (graph.items || []).filter((it) => it.folderId === f.id && it.type === NODE_TYPES.SITE);
      const fAi = (graph.items || []).filter((it) => it.folderId === f.id && it.type === NODE_TYPES.KEY);
      const fSubs = (graph.folders || []).filter((c) => c.parentId === f.id);
      const fPaused = isFolderEffectivelyPaused(graph, f.id);
      const fSys = isSystemFolder(f);
      const bl = getBacklinks(graph, f.id);
      const counts = [
        fSubs.length ? `${fSubs.length} folder${fSubs.length === 1 ? '' : 's'}` : '',
        fRules.length ? `${fRules.length} rule${fRules.length === 1 ? '' : 's'}` : '',
        fSites.length ? `${fSites.length} site${fSites.length === 1 ? '' : 's'}` : '',
        fAi.length ? `${fAi.length} AI model${fAi.length === 1 ? '' : 's'}` : '',
      ].filter(Boolean);

      parts.push(`
        <article class="item-card ${fPaused ? 'is-paused' : ''}">
          <div class="folder-row-head">
            <button type="button" class="folder-open-trigger" data-exp-nav="${esc(f.id)}">
              ${FOLDER_SVG}
              <span>${fSys ? '/' : ''}${esc(f.name)}</span>
            </button>
            <div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              ${fSys ? `<span class="status-tag info">System</span>` : ''}
              ${f.shared ? `<span class="status-tag warn">Shared</span>` : ''}
              <span class="status-tag ${fPaused ? 'err' : 'ok'}">${fPaused ? 'Paused' : 'Active'}</span>
            </div>
          </div>
          <div class="muted small">${esc(counts.length ? counts.join(' · ') : (f.description || 'Empty folder'))}${bl.totalCount > 0 ? ` · Referenced by ${bl.totalCount}` : ''}</div>
          ${renderSharedMembersHtml(f)}
          ${renamingFolderId === f.id ? renderInlineRenameFormHtml(f) : ''}
          ${sharingFolderId === f.id ? renderInlineShareFormHtml(f.id) : ''}
          <div class="item-actions">
            <div class="item-actions-safe">
              <button type="button" class="sm primary" data-exp-nav="${esc(f.id)}">Open</button>
              <button type="button" class="sm" data-v3-toggle-folder="${esc(f.id)}">${f.paused ? 'Resume' : 'Pause'}</button>
              <button type="button" class="sm" data-v3-share-folder="${esc(f.id)}">Share</button>
              ${!fSys ? `<button type="button" class="sm" data-v3-rename-folder="${esc(f.id)}">Rename</button>` : ''}
            </div>
            ${!fSys ? `<button type="button" class="sm danger" data-v3-del-folder="${esc(f.id)}">Delete</button>` : '<span></span>'}
          </div>
        </article>`);
    }
  }

  if (ownRules.length > 0) {
    parts.push(`<div class="exp-sec-label">Permission Rules (${ownRules.length})</div>`);
    for (const r of ownRules) parts.push(renderRuleCardHtml(graph, r));
  }

  if (ownSites.length > 0) {
    parts.push(`<div class="exp-sec-label">Websites (${ownSites.length})</div>`);
    for (const s of ownSites) {
      const lvl = s.meta?.level === 'autonomous' ? 'Auto' : 'Ask First';
      parts.push(`
        <div class="v3-kv-row">
          <span><strong>${esc(s.meta?.domain || s.name)}</strong> <span class="status-tag ${lvl === 'Auto' ? 'ok' : 'warn'}">${lvl}</span></span>
          <button type="button" class="sm danger" data-v3-del-item="${esc(s.id)}">Remove</button>
        </div>`);
    }
  }

  if (ownModels.length > 0) {
    parts.push(`<div class="exp-sec-label">AI Models — Priority Order (${ownModels.length})</div>`);
    ownModels.forEach((k, i) => {
      parts.push(`
        <div class="v3-kv-row">
          <div style="min-width:0;flex:1;">
            <strong>#${i + 1} ${esc(k.meta?.label || k.name)}</strong>
            <div class="muted small">${esc(k.meta?.modelId || 'default')} <span class="status-tag info">${esc(k.meta?.layer || 'L3')}</span>${k.meta?.keyMasked ? ` · ${esc(k.meta.keyMasked)}` : ''}</div>
          </div>
          <span class="row" style="gap:4px;">
            ${i > 0 ? `<button type="button" class="sm" data-v3-key-up="${esc(k.id)}">Up</button>` : ''}
            ${i < ownModels.length - 1 ? `<button type="button" class="sm" data-v3-key-down="${esc(k.id)}">Down</button>` : ''}
            <button type="button" class="sm danger" data-v3-del-item="${esc(k.id)}">Remove</button>
          </span>
        </div>`);
    });
  }

  if (ownLinks.length > 0) {
    parts.push(`<div class="exp-sec-label">Folder Shortcuts (${ownLinks.length})</div>`);
    for (const l of ownLinks) {
      const target = l.targetType === 'folder' ? getFolderById(graph, l.targetId) : null;
      parts.push(`
        <div class="v3-kv-row">
          <span>Shortcut → <strong>/${esc(target?.name || l.targetId)}</strong></span>
          <span class="row" style="gap:4px;">
            ${target ? `<button type="button" class="sm" data-exp-nav="${esc(target.id)}">Open</button>` : ''}
            <button type="button" class="sm danger" data-v3-del-link="${esc(l.id)}">Unlink</button>
          </span>
        </div>`);
    }
  }

  if (childFolders.length === 0 && ownRules.length === 0 && ownSites.length === 0 && ownModels.length === 0 && ownLinks.length === 0) {
    const hint =
      cur.slug === 'ai'
        ? 'No AI Models configured yet. Tap <strong>+ AI Model</strong> above — every folder under /projects inherits from /ai automatically.'
        : cur.slug === 'sites'
          ? 'No websites added yet. Tap <strong>+ Site</strong> or create a subfolder (e.g. Social) to group websites.'
          : cur.slug === 'templates'
            ? 'Tap <strong>Templates</strong> above to stamp a starter workflow into /projects.'
            : 'This folder is empty. Use the <strong>+ Add</strong> toolbar above to add a Rule, Subfolder, Website, or AI Model directly here.';
    parts.push(`<div class="muted small" style="padding:8px 2px;">${hint}</div>`);
  }

  return parts.join('');
}
