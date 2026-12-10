import { createDataGrid } from '../shared/data-grid-ui.js';

const RISK_LABELS = {
  autonomous: { label: 'Auto', badge: 'badge-green' },
  confirm: { label: 'Ask First', badge: 'badge-warn' },
  blocked: { label: 'Blocked', badge: 'badge-red' },
};

let latestState = null;
let activeView = 'sites';
let latestOverview = null;
let adminLoading = false;
let allowlistGrid = null;
let auditGrid = null;

function sendBg(msg) {
  return chrome.runtime.sendMessage(msg);
}

function el(id) {
  return document.getElementById(id);
}

function extractTokenWorkspaceId(rawToken, expectedKind = null) {
  const raw = String(rawToken || '').trim();
  const match = /^abb_(usr|agt|ext)_(ws_[a-f0-9]{8,32})_([a-f0-9]{24,80})$/i.exec(raw);
  if (!match) return '';
  if (expectedKind && match[1].toLowerCase() !== expectedKind) return '';
  return match[2].toLowerCase();
}

function tokenMatchesWorkspace(rawToken, workspaceId, expectedKind = null) {
  const ws = String(workspaceId || '').trim().toLowerCase();
  const tokWs = extractTokenWorkspaceId(rawToken, expectedKind);
  return Boolean(tokWs && (!ws || tokWs === ws));
}

function setAdminMsg(text, isError = false) {
  const msgEl = el('admin-status-msg');
  if (!msgEl) return;
  if (!text) {
    msgEl.textContent = '';
    msgEl.dataset.isError = '0';
    msgEl.classList.remove('status-callout-err');
    msgEl.classList.add('hidden');
    return;
  }
  msgEl.textContent = text;
  msgEl.dataset.isError = isError ? '1' : '0';
  msgEl.classList.toggle('status-callout-err', Boolean(isError));
  msgEl.classList.remove('hidden');
}

async function copyTextReliable(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

async function copyWithFeedback({ text, btn, defaultLabel, successMessage, previewTitle }) {
  const copied = await copyTextReliable(text);
  if (copied) {
    setAdminMsg(successMessage, false);
    if (btn) {
      btn.textContent = '✓ Copied!';
      clearTimeout(btn._copyResetTimer);
      btn._copyResetTimer = setTimeout(() => {
        btn.textContent = defaultLabel;
      }, 1800);
    }
    return true;
  }
  // Fallback: reveal value in the inline box so the user can manually select & copy
  const card = el('admin-new-token-card');
  const titleEl = card?.querySelector('h2');
  const valEl = el('admin-new-token-val');
  if (card && valEl) {
    if (titleEl && previewTitle) titleEl.textContent = previewTitle;
    valEl.textContent = text;
    card.classList.remove('hidden');
  }
  setAdminMsg('Clipboard access was blocked by the browser — select and copy the value shown below.', true);
  return false;
}

function setView(viewName) {
  activeView = viewName === 'admin' ? 'admin' : 'sites';
  for (const btn of document.querySelectorAll('.mode-tab')) {
    const on = btn.dataset.view === activeView;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  el('view-sites')?.classList.toggle('hidden', activeView !== 'sites');
  el('view-admin')?.classList.toggle('hidden', activeView !== 'admin');
  if (activeView === 'admin') {
    loadWorkspaceOverview().catch(() => {});
  }
}

async function relayApi(path, opts = {}) {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const wsId = relay.workspaceId || '';
  const token = tokenMatchesWorkspace(relay.ownerToken, wsId, 'usr')
    ? relay.ownerToken
    : tokenMatchesWorkspace(relay.defaultAgentToken, wsId, 'agt')
      ? relay.defaultAgentToken
      : '';
  if (!token) throw new Error('Connect a Cloud Workspace with an Admin token first.');
  const headers = Object.assign(
    { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    opts.headers || {}
  );
  const res = await fetch(`${origin}${path}`, Object.assign({}, opts, { headers }));
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function ensureAuditGrid() {
  const listEl = el('admin-audit-list');
  if (!listEl) return null;
  if (auditGrid) return auditGrid;
  auditGrid = createDataGrid(listEl, {
    compact: true,
    exportPrefix: 'browser-bridge-activity',
    searchPlaceholder: 'Search activity by action, site, actor…',
    emptyText: 'No matching activity recorded.',
    defaultPageSize: 5,
    pageSizes: [5, 10, 25, 50],
    columns: [
      { key: 'method', label: 'Action', type: 'text', groupable: true },
      { key: 'domain', label: 'Site', type: 'text', groupable: true },
      { key: 'actor', label: 'Actor', type: 'text', groupable: true },
      { key: 'status', label: 'Status', type: 'enum', options: [{ value: 'ok', label: 'OK' }, { value: 'error', label: 'Error' }], groupable: true },
      { key: 'ts', label: 'Time', type: 'date' },
      { key: 'detail', label: 'Detail', type: 'text' },
    ],
    quickFilters: [
      { key: 'status', value: '', label: 'All' },
      { key: 'status', value: 'ok', label: 'OK' },
      { key: 'status', value: 'error', label: 'Errors' },
    ],
    getRowId: (row, idx) => String(row.id ?? `${row.ts || ''}-${idx}`),
    renderRow: (ev) => {
      const row = document.createElement('div');
      row.className = 'audit-row';
      const left = document.createElement('div');
      left.style.minWidth = '0';
      const title = document.createElement('div');
      title.style.fontWeight = '600';
      title.textContent = `${ev.method || 'event'}${ev.domain ? ` · ${ev.domain}` : ''}`;
      const sub = document.createElement('div');
      sub.className = 'muted small';
      const tsStr = ev.ts ? String(ev.ts).slice(11, 19) : '';
      sub.textContent = `${tsStr ? `${tsStr} · ` : ''}${ev.actor || 'local'}${ev.detail ? ` · ${ev.detail}` : ''}`.trim();
      left.append(title, sub);
      const badge = document.createElement('span');
      badge.className = `badge ${ev.status === 'ok' ? 'badge-green' : 'badge-red'}`;
      badge.textContent = ev.statusLabel || ev.status || 'ok';
      row.append(left, badge);
      return row;
    },
  });
  return auditGrid;
}

function renderAuditItems(items) {
  const countEl = el('admin-audit-count');
  if (countEl) countEl.textContent = String(items.length);
  const grid = ensureAuditGrid();
  if (grid) grid.setRows(items);
}

function renderLocalAuditFallback(state) {
  const raw = Array.isArray(state?.auditLog) ? state.auditLog : [];
  const normalized = raw.map((ev, idx) => ({
    id: `local-${idx}-${ev.ts || ''}`,
    ts: ev.ts || '',
    method: ev.method || 'event',
    domain: ev.domain || '',
    actor: ev.agentName || ev.actorName || ev.actor || 'local',
    status: ev.status === 'ok' ? 'ok' : 'error',
    statusLabel: ev.status || 'ok',
    detail: ev.detail || '',
  }));
  renderAuditItems(normalized);
}

function renderWorkspaceOverview(data) {
  latestOverview = data;
  const relay = latestState?.cloudRelay || {};
  const wsId = relay.workspaceId || data?.workspace?.id || '';
  const isAdmin = Boolean(data?.permissions ? data.permissions.isAdmin : true);

  if (data?.workspace?.name && el('admin-ws-name')) {
    el('admin-ws-name').textContent = data.workspace.name;
  }
  el('admin-rename-toggle-btn')?.classList.toggle('hidden', !isAdmin);

  // Unified Access & Keys (Members + Agents in one clean list)
  const agentsCard = el('admin-agents-card');
  const agentsList = el('admin-agents-list');
  const myId = data?.viewer?.agentId || '';
  const members = Array.isArray(data?.members) ? data.members : [];
  const agents = Array.isArray(data?.agents) ? data.agents : [];
  const unifiedAccess = [
    ...members.map((m) => ({
      entity: 'member',
      id: m.id,
      name: m.name || 'Owner',
      role: m.role === 'analyst' ? 'viewer' : (m.role || 'admin'),
      allowedDomains: null,
      revokedAt: m.revoked_at || null,
    })),
    ...agents.map((a) => ({
      entity: 'agent',
      id: a.id,
      name: a.name || 'Access Key',
      role: a.role === 'analyst' ? 'viewer' : (a.role || 'operator'),
      allowedDomains: a.allowedDomains || null,
      revokedAt: a.revokedAt || null,
    })),
  ];

  if (agentsCard && agentsList) {
    agentsCard.classList.remove('hidden');
    el('admin-agents-count').textContent = String(unifiedAccess.length);
    agentsList.textContent = '';
    if (unifiedAccess.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = 'No access keys yet.';
      agentsList.appendChild(empty);
    } else {
      for (const item of unifiedAccess) {
        const isSelf = item.id === myId;
        const row = document.createElement('div');
        row.className = 'admin-row';

        const main = document.createElement('div');
        main.className = 'admin-row-main';
        const title = document.createElement('div');
        title.className = 'admin-row-title';
        title.textContent = item.name;
        if (isSelf) {
          const you = document.createElement('span');
          you.className = 'badge badge-green';
          you.style.marginLeft = '6px';
          you.textContent = 'you';
          title.appendChild(you);
        }
        if (item.revokedAt) {
          const rev = document.createElement('span');
          rev.className = 'badge badge-red';
          rev.style.marginLeft = '6px';
          rev.textContent = 'revoked';
          title.appendChild(rev);
        }
        const sub = document.createElement('div');
        sub.className = 'admin-row-sub';
        const doms = item.allowedDomains?.length ? item.allowedDomains.join(', ') : 'all allowed sites';
        sub.textContent = `${item.role} · ${doms}`;
        main.append(title, sub);
        row.appendChild(main);

        if (isAdmin && !isSelf) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-danger';
          btn.style.cssText = 'padding:4px 8px;font-size:11px;flex-shrink:0;';
          btn.textContent = item.revokedAt ? 'Delete' : 'Revoke';
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
              const suffix = item.revokedAt ? '?permanent=1' : '';
              const path = item.entity === 'member' ? 'members' : 'agents';
              await relayApi(
                `/api/v1/workspaces/${encodeURIComponent(wsId)}/${path}/${encodeURIComponent(item.id)}${suffix}`,
                { method: 'DELETE' }
              );
              setAdminMsg(item.revokedAt ? 'Access key deleted.' : 'Access key revoked.');
              await loadWorkspaceOverview();
            } catch (err) {
              setAdminMsg(err.message, true);
              btn.disabled = false;
            }
          });
          row.appendChild(btn);
        }
        agentsList.appendChild(row);
      }
    }
  }

  // Browsers
  const browsersCard = el('admin-browsers-card');
  const browsersList = el('admin-browsers-list');
  const browsers = Array.isArray(data?.browsers) ? data.browsers : [];
  if (browsersCard && browsersList) {
    browsersCard.classList.remove('hidden');
    el('admin-browsers-count').textContent = String(browsers.length);
    browsersList.textContent = '';
    if (browsers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = 'No paired browsers yet.';
      browsersList.appendChild(empty);
    } else {
      for (const b of browsers) {
        const row = document.createElement('div');
        row.className = 'admin-row';
        const main = document.createElement('div');
        main.className = 'admin-row-main';
        const title = document.createElement('div');
        title.className = 'admin-row-title';
        title.textContent = b.name || 'Browser';
        const sub = document.createElement('div');
        sub.className = 'admin-row-sub';
        sub.textContent = b.last_seen_at ? `Last seen ${b.last_seen_at.replace('T', ' ').slice(0, 16)}` : 'Never seen';
        main.append(title, sub);

        const badge = document.createElement('span');
        badge.className = `badge ${b.revoked_at ? 'badge-red' : b.online ? 'badge-green' : 'badge-neutral'}`;
        badge.textContent = b.revoked_at ? 'revoked' : b.online ? 'ONLINE' : 'offline';
        row.append(main, badge);
        browsersList.appendChild(row);
      }
    }
  }

  // Audit Log (powered by @agentmine/data-grid with search, filters, sort, grouping & pagination)
  const audit = Array.isArray(data?.audit) ? data.audit : [];
  if (audit.length === 0) {
    renderLocalAuditFallback(latestState);
  } else {
    const normalized = audit.map((ev) => ({
      id: ev.id,
      ts: ev.ts || '',
      method: ev.method || 'event',
      domain: ev.domain || '',
      actor: `${ev.actor_name || 'actor'}${ev.actor_role ? ` (${ev.actor_role === 'analyst' ? 'viewer' : ev.actor_role})` : ''}`,
      status: ev.status === 'ok' ? 'ok' : 'error',
      statusLabel: ev.status || 'ok',
      detail: ev.detail || '',
    }));
    renderAuditItems(normalized);
  }
}

async function loadWorkspaceOverview() {
  const relay = latestState?.cloudRelay || {};
  const isCloudConfigured = Boolean(relay.enabled && relay.hasBrowserToken && relay.workspaceId);
  const hasValidOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr');
  if (!isCloudConfigured || !hasValidOwner) {
    latestOverview = null;
    el('admin-agents-card')?.classList.add('hidden');
    el('admin-browsers-card')?.classList.add('hidden');
    if (el('admin-status-msg')?.dataset.isError === '1') setAdminMsg('');
    renderLocalAuditFallback(latestState);
    return;
  }
  if (adminLoading) return;
  adminLoading = true;
  try {
    const data = await relayApi(`/api/v1/workspaces/${encodeURIComponent(relay.workspaceId)}/overview`);
    if (el('admin-status-msg')?.dataset.isError === '1') setAdminMsg('');
    renderWorkspaceOverview(data);
  } catch (err) {
    setAdminMsg(`Could not load workspace details: ${err.message}`, true);
    renderLocalAuditFallback(latestState);
  } finally {
    adminLoading = false;
  }
}

function render(state) {
  latestState = state;

  const extVer = state.extensionVersion || chrome.runtime.getManifest?.()?.version || '1.4.0';
  const verBadge = el('ext-version-badge');
  if (verBadge) verBadge.textContent = `v${extVer}`;
  const footerHint = el('footer-hint');
  if (footerHint) footerHint.textContent = `Browser Bridge v${extVer} · Default-deny · Payments blocked.`;

  const tabVerBadge = el('current-tab-version');
  if (tabVerBadge) {
    const sv = state.currentTab?.scriptVersion;
    if (state.currentTab?.policy?.hostname) {
      tabVerBadge.classList.remove('hidden');
      if (sv === extVer) {
        tabVerBadge.textContent = 'Ready';
        tabVerBadge.className = 'badge badge-info';
        tabVerBadge.title = 'This tab is running the latest Browser Bridge version.';
      } else if (sv) {
        tabVerBadge.textContent = 'Reload tab';
        tabVerBadge.className = 'badge badge-warn';
        tabVerBadge.title = `Tab is on v${sv} (extension is v${extVer}). Refresh tab to update.`;
      } else {
        tabVerBadge.textContent = 'Refresh';
        tabVerBadge.className = 'badge badge-neutral';
        tabVerBadge.title = 'Tab opened before extension reload. Refresh once if needed.';
      }
    } else {
      tabVerBadge.classList.add('hidden');
    }
  }

  // Unified Header Status Pill + Expandable Connection Drawer
  const relayCfg = state.cloudRelay || {};
  const isCloudConfigured = Boolean(relayCfg.enabled && relayCfg.hasBrowserToken);
  const isCloudReconnecting = Boolean(isCloudConfigured && !state.cloudConnected);
  const relayHost = (() => {
    try {
      return new URL(relayCfg.relayOrigin || 'https://bridge.agentmine.org').host;
    } catch {
      return 'bridge.agentmine.org';
    }
  })();

  const pillDot = el('status-pill-dot');
  const pillLabel = el('status-pill-label');
  if (pillDot && pillLabel) {
    if (state.cloudConnected && state.nativeConnected) {
      pillDot.className = 'dot dot-on';
      pillLabel.textContent = 'Cloud + Local';
    } else if (state.cloudConnected) {
      pillDot.className = 'dot dot-on';
      pillLabel.textContent = 'Cloud ON';
    } else if (state.nativeConnected) {
      pillDot.className = 'dot dot-on';
      pillLabel.textContent = 'Local ON';
    } else if (isCloudReconnecting) {
      pillDot.className = 'dot dot-warn';
      pillLabel.textContent = 'Reconnecting…';
    } else {
      pillDot.className = 'dot dot-muted';
      pillLabel.textContent = 'Offline';
    }
  }

  const cloudDot = el('cloud-dot');
  const cloudLabel = el('cloud-label');
  if (cloudDot && cloudLabel) {
    if (state.cloudConnected) {
      cloudDot.className = 'dot dot-on';
      cloudLabel.textContent = `Connected · ${relayHost}`;
    } else if (isCloudReconnecting) {
      cloudDot.className = 'dot dot-warn';
      cloudLabel.textContent = state.cloudConnecting ? `Reconnecting to ${relayHost}…` : `Waiting to sync with ${relayHost}…`;
    } else {
      cloudDot.className = 'dot dot-muted';
      cloudLabel.textContent = 'Not connected';
    }
    cloudLabel.title = state.cloudLastError || relayCfg.relayOrigin || 'bridge.agentmine.org';
  }

  const dot = el('native-dot');
  const label = el('native-label');
  if (dot && label) {
    if (state.nativeConnected) {
      dot.className = 'dot dot-on';
      label.textContent = 'Connected';
    } else {
      dot.className = 'dot dot-muted';
      label.textContent = state.cloudConnected ? 'Desktop-only (optional)' : 'Not installed (optional)';
    }
    label.title = state.nativeLastError || state.hostName || 'Local Native Host';
  }

  // Cloud Workspace controls (inside unified Admin view)
  const cloudBadge = el('cloud-badge');
  const cloudDisc = el('cloud-disconnected-box');
  const cloudConn = el('cloud-connected-box');

  if (cloudBadge && cloudDisc && cloudConn) {
    if (isCloudConfigured) {
      const hasValidOwner = tokenMatchesWorkspace(relayCfg.ownerToken, relayCfg.workspaceId, 'usr');
      const hasValidAgent = tokenMatchesWorkspace(relayCfg.defaultAgentToken, relayCfg.workspaceId, 'agt');
      cloudDisc.classList.add('hidden');
      cloudConn.classList.remove('hidden');
      cloudBadge.textContent = state.cloudConnected ? 'ON' : 'Sync';
      cloudBadge.className = `badge ${state.cloudConnected ? 'badge-green' : 'badge-warn'}`;
      el('cloud-ws-id').textContent = relayCfg.workspaceId || 'Connected';
      if (!latestOverview?.workspace?.name && el('admin-ws-name')) {
        el('admin-ws-name').textContent = relayCfg.workspaceName || 'Cloud Workspace';
      }
      el('admin-rename-toggle-btn')?.classList.toggle('hidden', !hasValidOwner);
      if (!hasValidOwner) el('admin-rename-form')?.classList.add('hidden');
      el('cloud-copy-hint')?.classList.toggle('hidden', !(hasValidOwner || hasValidAgent));
      el('cloud-copy-admin-btn')?.classList.toggle('hidden', !hasValidOwner);
      el('cloud-copy-token-btn')?.classList.toggle('hidden', !hasValidAgent);
      el('cloud-copy-mcp-btn')?.classList.toggle('hidden', !(hasValidAgent || hasValidOwner));
      el('admin-unlock-box')?.classList.toggle('hidden', hasValidOwner);
    } else {
      cloudDisc.classList.remove('hidden');
      cloudConn.classList.add('hidden');
      cloudBadge.textContent = 'Off';
      cloudBadge.className = 'badge badge-off';
      el('admin-agents-card')?.classList.add('hidden');
      el('admin-browsers-card')?.classList.add('hidden');
      el('admin-unlock-box')?.classList.add('hidden');
    }
  }

  // Connected Apps
  const appsSec = el('connected-apps-section');
  const appsList = el('connected-apps-list');
  const apps = Array.isArray(state.connectedApps) ? state.connectedApps : [];
  if (appsSec && appsList) {
    appsList.textContent = '';
    el('connected-apps-count').textContent = String(apps.length);
    appsSec.classList.toggle('hidden', apps.length === 0);
    for (const app of apps) {
      const row = document.createElement('div');
      row.className = 'approval-item';
      row.style.cssText = 'display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;';

      const info = document.createElement('div');
      info.style.minWidth = '0';
      const title = document.createElement('div');
      title.className = 'approval-title';
      title.style.fontSize = '12px';
      title.textContent = `⚡ ${app.appName || app.origin}`;
      const sub = document.createElement('div');
      sub.className = 'muted small';
      sub.style.wordBreak = 'break-all';
      sub.textContent = `${(app.domains || []).length} site(s) · ${app.role || 'operator'}`;
      info.append(title, sub);

      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'btn btn-danger';
      revBtn.style.cssText = 'font-size:11px;padding:4px 8px;flex-shrink:0;';
      revBtn.textContent = 'Revoke';
      revBtn.addEventListener('click', async () => {
        revBtn.disabled = true;
        await sendBg({ type: 'abb_revoke_connected_app', appId: app.id });
        await refresh();
      });

      row.append(info, revBtn);
      appsList.appendChild(row);
    }
  }

  // Global pause button
  const pauseBtn = el('global-pause-btn');
  pauseBtn.textContent = state.globalPaused ? '▶ Resume' : '⏸ Pause';

  // Pending 1-click approvals
  const approvalsSec = el('approvals-section');
  const approvalsList = el('approvals-list');
  approvalsList.textContent = '';
  const approvals = state.pendingApprovals || [];
  el('approvals-count').textContent = String(approvals.length);
  approvalsSec.classList.toggle('hidden', approvals.length === 0);

  for (const item of approvals) {
    const card = document.createElement('div');
    card.className = 'approval-item';

    const title = document.createElement('div');
    title.className = 'approval-title';
    title.textContent = item.agentName ? `${item.title} (${item.agentName})` : item.title;
    card.appendChild(title);

    const summary = document.createElement('p');
    summary.className = 'muted small';
    summary.textContent = item.summary;
    card.appendChild(summary);

    if (item.secretName && item.maskedPreview) {
      const prev = document.createElement('div');
      prev.className = 'approval-preview';
      prev.textContent = `${item.secretName} = ${item.maskedPreview}`;
      card.appendChild(prev);
    }

    const actions = document.createElement('div');
    actions.className = 'approval-actions';

    const denyBtn = document.createElement('button');
    denyBtn.className = 'btn btn-danger';
    denyBtn.textContent = 'Reject';
    denyBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_resolve_approval', approvalId: item.id, approved: false });
      await refresh();
    });

    const okBtn = document.createElement('button');
    okBtn.className = 'btn btn-approve';
    okBtn.textContent = 'Approve';
    okBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_resolve_approval', approvalId: item.id, approved: true });
      await refresh();
    });

    actions.append(denyBtn, okBtn);
    card.appendChild(actions);
    approvalsList.appendChild(card);
  }

  // Pending human steps
  const humanSec = el('human-section');
  const humanList = el('human-list');
  humanList.textContent = '';
  const steps = state.pendingHumanSteps || [];
  el('human-count').textContent = String(steps.length);
  humanSec.classList.toggle('hidden', steps.length === 0);

  for (const step of steps) {
    const card = document.createElement('div');
    card.className = 'approval-item';

    const title = document.createElement('div');
    title.className = 'approval-title';
    title.textContent = `Human step: ${step.reason}`;
    card.appendChild(title);

    const desc = document.createElement('p');
    desc.className = 'muted small';
    desc.textContent = step.instructions;
    card.appendChild(desc);

    const actions = document.createElement('div');
    actions.className = 'approval-actions';

    const focusBtn = document.createElement('button');
    focusBtn.className = 'btn btn-secondary';
    focusBtn.textContent = 'Open Tab';
    focusBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_focus_tab', tabId: step.tabId });
    });

    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'btn btn-approve';
    resumeBtn.textContent = 'Resume';
    resumeBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_resolve_human_step', stepId: step.id, resumed: true });
      await refresh();
    });

    actions.append(focusBtn, resumeBtn);
    card.appendChild(actions);
    humanList.appendChild(card);
  }

  // Current Site section (or Last Active Site when running in a full tab)
  const tab = state.currentTab;
  const headingEl = el('current-site-heading');
  const hostEl = el('current-host');
  const reasonEl = el('current-reason');
  const badgeEl = el('current-policy-badge');
  const controlsEl = el('current-controls');
  const toggleEl = el('current-enable-toggle');

  if (headingEl) {
    headingEl.textContent = tab?.isLastWebTab ? 'Last Active Site' : 'This Site';
  }

  if (!tab || !tab.policy || !tab.policy.hostname) {
    hostEl.textContent = 'No website tab open yet';
    reasonEl.textContent = 'Open any website tab (or enable sites below) to configure permissions.';
    badgeEl.textContent = 'Inactive';
    badgeEl.className = 'badge badge-off';
    controlsEl.classList.add('hidden');
  } else {
    const policy = tab.policy;
    hostEl.textContent = policy.hostname;
    const entry = state.allowlist[policy.hostname];

    if (policy.hardBlocked) {
      badgeEl.textContent = 'Protected';
      badgeEl.className = 'badge badge-red';
      reasonEl.textContent = policy.reason;
      controlsEl.classList.add('hidden');
    } else {
      controlsEl.classList.remove('hidden');
      const enabled = Boolean(entry?.enabled);
      const level = entry?.level || 'confirm';
      toggleEl.checked = enabled;

      if (!enabled) {
        badgeEl.textContent = 'Inactive';
        badgeEl.className = 'badge badge-off';
        reasonEl.textContent = 'Blocked by default. Toggle on to allow connected tools on this site.';
      } else {
        const meta = RISK_LABELS[level] || RISK_LABELS.confirm;
        badgeEl.textContent = meta.label;
        badgeEl.className = `badge ${meta.badge}`;
        reasonEl.textContent =
          level === 'autonomous'
            ? 'Auto: allows reading UI state and running approved workflows.'
            : level === 'confirm'
              ? 'Ask First: prompts for 1-click confirmation before clicking or typing.'
              : 'Blocked: disabled for all agents on this site.';
      }

      for (const btn of document.querySelectorAll('#current-risk-group .risk-btn')) {
        btn.classList.toggle('active', btn.dataset.level === level);
      }
    }
  }

  // Allowlist entries (powered by @agentmine/data-grid: search, filter, sort, group, paginate, bulk update/delete)
  const listEl = el('allowlist-list');
  const entries = Object.entries(state.allowlist || {})
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([host, cfg]) => ({
      host,
      enabled: Boolean(cfg.enabled),
      level: cfg.level || 'confirm',
      syncedFromAdmin: Boolean(cfg.syncedFromAdmin),
      updatedAt: cfg.updatedAt ? new Date(cfg.updatedAt).toISOString() : '',
    }));
  el('allowlist-count').textContent = String(entries.length);

  if (!allowlistGrid && listEl) {
    allowlistGrid = createDataGrid(listEl, {
      compact: true,
      exportPrefix: 'browser-bridge-allowed-sites',
      searchPlaceholder: 'Search allowed sites…',
      emptyText: 'No allowed sites yet. Toggle on the current site or add a domain above.',
      defaultPageSize: 10,
      pageSizes: [5, 10, 25, 50],
      columns: [
        { key: 'host', label: 'Site', type: 'text' },
        {
          key: 'level',
          label: 'Mode',
          type: 'enum',
          groupable: true,
          options: [
            { value: 'autonomous', label: 'Auto' },
            { value: 'confirm', label: 'Ask First' },
            { value: 'blocked', label: 'Blocked' },
          ],
        },
        { key: 'enabled', label: 'Active', type: 'boolean' },
      ],
      quickFilters: [
        { key: 'level', value: '', label: 'All' },
        { key: 'level', value: 'autonomous', label: 'Auto' },
        { key: 'level', value: 'confirm', label: 'Ask First' },
        { key: 'level', value: 'blocked', label: 'Blocked' },
      ],
      bulkActions: [
        {
          label: 'Auto',
          onClick: async (selectedRows) => {
            await sendBg({ type: 'abb_bulk_domains', action: 'set_level', level: 'autonomous', domains: selectedRows.map((r) => r.host) });
            await refresh();
          },
        },
        {
          label: 'Ask First',
          onClick: async (selectedRows) => {
            await sendBg({ type: 'abb_bulk_domains', action: 'set_level', level: 'confirm', domains: selectedRows.map((r) => r.host) });
            await refresh();
          },
        },
        {
          label: 'Delete',
          danger: true,
          onClick: async (selectedRows) => {
            await sendBg({ type: 'abb_bulk_domains', action: 'delete', domains: selectedRows.map((r) => r.host) });
            await refresh();
          },
        },
      ],
      getRowId: (r) => r.host,
      renderRow: (item, { isSelected, toggleSelect }) => {
        const row = document.createElement('div');
        row.className = 'domain-row';

        const selChk = document.createElement('input');
        selChk.type = 'checkbox';
        selChk.className = 'ag-chk';
        selChk.checked = isSelected;
        selChk.title = 'Select site for bulk action';
        selChk.setAttribute('aria-label', `Select ${item.host}`);
        selChk.addEventListener('change', () => toggleSelect(selChk.checked));

        const name = document.createElement('span');
        name.className = 'domain-host';
        name.textContent = item.syncedFromAdmin ? `${item.host} ☁` : item.host;
        if (!item.enabled) name.style.opacity = '0.55';

        const sel = document.createElement('select');
        sel.className = 'row-select';
        for (const [val, txt] of [
          ['autonomous', 'Auto'],
          ['confirm', 'Ask First'],
          ['blocked', 'Blocked'],
        ]) {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = txt;
          if (item.level === val) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener('change', async () => {
          await sendBg({ type: 'abb_set_domain', domain: item.host, enabled: sel.value !== 'blocked', level: sel.value });
          await refresh();
        });

        const del = document.createElement('button');
        del.className = 'icon-btn';
        del.textContent = '✕';
        del.title = 'Remove site';
        del.addEventListener('click', async () => {
          await sendBg({ type: 'abb_remove_domain', domain: item.host });
          await refresh();
        });

        row.append(selChk, name, sel, del);
        return row;
      },
    });
  }
  if (allowlistGrid) allowlistGrid.setRows(entries);

  if (activeView === 'admin') {
    loadWorkspaceOverview().catch(() => {});
  }
}

async function refresh() {
  const res = await sendBg({ type: 'abb_get_state' });
  if (res?.ok && res.state) {
    render(res.state);
  }
}

// Detect full-tab mode (?tab=1 or legacy ?popout=1)
const params = new URLSearchParams(window.location.search);
const isFullTab = params.get('tab') === '1' || params.get('popout') === '1';
if (isFullTab) {
  document.body.classList.add('popout-mode');
  el('popout-btn')?.classList.add('hidden');
}
if (params.get('view') === 'admin') {
  setView('admin');
}

// Mode tab switcher (Sites & Apps | Admin & Relay)
for (const btn of document.querySelectorAll('.mode-tab')) {
  btn.addEventListener('click', () => setView(btn.dataset.view));
}

// Open or focus real browser tab (works identically on Android mobile & Desktop Chrome)
el('popout-btn')?.addEventListener('click', async () => {
  const baseUrl = chrome.runtime.getURL('popup/popup.html');
  const targetUrl = `${baseUrl}?tab=1${activeView === 'admin' ? '&view=admin' : ''}`;
  try {
    const existing = await chrome.tabs.query({ url: `${baseUrl}*` });
    if (existing.length > 0 && existing[0].id) {
      await chrome.tabs.update(existing[0].id, { active: true, url: targetUrl });
      window.close();
      return;
    }
  } catch {}
  await chrome.tabs.create({ url: targetUrl });
  window.close();
});

el('admin-refresh-btn')?.addEventListener('click', async () => {
  setAdminMsg('');
  await refresh();
  await loadWorkspaceOverview();
});

el('admin-rename-toggle-btn')?.addEventListener('click', () => {
  const form = el('admin-rename-form');
  const willShow = form.classList.contains('hidden');
  form.classList.toggle('hidden', !willShow);
  if (willShow) {
    el('admin-rename-input').value = el('admin-ws-name')?.textContent || '';
    el('admin-rename-input').focus();
  }
});

el('admin-rename-cancel-btn')?.addEventListener('click', () => {
  el('admin-rename-form')?.classList.add('hidden');
});

el('admin-rename-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const wsId = latestState?.cloudRelay?.workspaceId;
  const name = el('admin-rename-input').value.trim();
  if (!wsId || !name) return;
  try {
    await relayApi(`/api/v1/workspaces/${encodeURIComponent(wsId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
    el('admin-rename-form').classList.add('hidden');
    el('admin-ws-name').textContent = name;
    setAdminMsg(`Workspace renamed to "${name}".`);
    await loadWorkspaceOverview();
  } catch (err) {
    setAdminMsg(err.message, true);
  }
});

el('admin-create-agent-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const wsId = latestState?.cloudRelay?.workspaceId;
  const name = el('admin-agent-name').value.trim();
  const role = el('admin-agent-role').value;
  if (!wsId || !name) return;
  try {
    const res = await relayApi(`/api/v1/workspaces/${encodeURIComponent(wsId)}/agents`, {
      method: 'POST',
      body: JSON.stringify({ name, role, allowedDomains: [] }),
    });
    el('admin-agent-name').value = '';
    if (res?.agent?.token) {
      el('admin-new-token-val').textContent = res.agent.token;
      el('admin-new-token-card').classList.remove('hidden');
    }
    setAdminMsg(`Created agent "${name}" (${role}).`);
    await loadWorkspaceOverview();
  } catch (err) {
    setAdminMsg(err.message, true);
  }
});

el('admin-close-token-btn')?.addEventListener('click', () => {
  el('admin-new-token-card')?.classList.add('hidden');
});

el('admin-copy-new-token-btn')?.addEventListener('click', async (ev) => {
  const token = el('admin-new-token-val')?.textContent || '';
  if (!token) return;
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: '📋 Copy Token',
    successMessage: '✓ Token copied to clipboard. Paste it into your AI app or MCP client.',
    previewTitle: '🔑 Token (Manual Copy)',
  });
});

el('cloud-create-btn')?.addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  const errEl = el('cloud-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Creating workspace…';
  try {
    const res = await sendBg({
      type: 'abb_cloud_create_workspace',
      workspaceName: 'My Browser (Personal)',
      ownerName: 'Browser Owner',
      browserName: navigator.userAgent.includes('Brave') ? 'Brave Browser' : 'Chrome Browser',
    });
    if (!res?.ok) {
      errEl.textContent = res?.error || 'Could not create workspace on bridge.agentmine.org.';
      errEl.classList.remove('hidden');
    } else {
      latestOverview = null;
      setAdminMsg('');
      await refresh();
      await loadWorkspaceOverview();
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Network error connecting to bridge.agentmine.org.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Create Cloud Workspace (1 Click)';
  }
});

el('cloud-pair-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = el('cloud-error');
  errEl.classList.add('hidden');
  const tokenInput = el('cloud-token-input');
  const token = tokenInput.value.trim();
  if (!token) return;
  const res = await sendBg({
    type: 'abb_cloud_connect',
    browserToken: token,
    browserName: navigator.userAgent.includes('Brave') ? 'Brave Browser' : 'Chrome Browser',
  });
  if (!res?.ok) {
    errEl.textContent = res?.error || 'Invalid token.';
    errEl.classList.remove('hidden');
    return;
  }
  tokenInput.value = '';
  latestOverview = null;
  setAdminMsg('');
  await refresh();
  await loadWorkspaceOverview();
});

el('admin-unlock-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = el('admin-unlock-input');
  const token = input?.value.trim() || '';
  if (!token) return;
  setAdminMsg('');
  const res = await sendBg({ type: 'abb_cloud_set_owner_token', ownerToken: token });
  if (!res?.ok) {
    setAdminMsg(res?.error || 'Invalid Admin Token.', true);
    return;
  }
  input.value = '';
  setAdminMsg('Admin controls unlocked for this workspace.');
  await refresh();
  if (res.overview) {
    renderWorkspaceOverview(res.overview);
  } else {
    await loadWorkspaceOverview();
  }
});

el('cloud-copy-admin-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  if (!token) {
    setAdminMsg('No Admin Key available for this workspace.', true);
    return;
  }
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: '📋 Copy Admin Key',
    successMessage: '✓ Admin Key copied (abb_usr_...). Paste it in the Team Web Console or another browser to manage this workspace. Keep it private.',
    previewTitle: '👑 Admin Key (Keep Private)',
  });
});

el('cloud-copy-token-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = tokenMatchesWorkspace(relay.defaultAgentToken, relay.workspaceId, 'agt') ? relay.defaultAgentToken : '';
  if (!token) {
    setAdminMsg('No default Agent Key available. Create a scoped agent below.', true);
    return;
  }
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: '🤖 Copy Agent Key',
    successMessage: '✓ Agent Key copied (abb_agt_...). Paste it into an AI app or API client to let it control your allowed sites.',
    previewTitle: '🤖 Agent Key',
  });
});

el('cloud-copy-mcp-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const validAgent = tokenMatchesWorkspace(relay.defaultAgentToken, relay.workspaceId, 'agt') ? relay.defaultAgentToken : '';
  const validOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  const token = validAgent || validOwner || '<YOUR_AGENT_TOKEN>';
  const cfg = JSON.stringify(
    {
      mcpServers: {
        'browser-bridge-cloud': {
          url: `${origin}/mcp`,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2
  );
  await copyWithFeedback({
    text: cfg,
    btn: ev.currentTarget,
    defaultLabel: '🔌 Copy MCP Config',
    successMessage: '✓ MCP JSON config copied. Paste it into Cursor, Claude Desktop, or Antigravity MCP settings to connect remotely.',
    previewTitle: '🔌 MCP JSON Config',
  });
});

el('cloud-console-btn')?.addEventListener('click', async () => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const validOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  const hash = validOwner ? `#token=${encodeURIComponent(validOwner)}` : '';
  await chrome.tabs.create({ url: `${origin}/console${hash}` });
});

el('cloud-disconnect-btn')?.addEventListener('click', async () => {
  latestOverview = null;
  setAdminMsg('');
  await sendBg({ type: 'abb_cloud_disconnect' });
  await refresh();
});

el('current-enable-toggle').addEventListener('change', async (e) => {
  const host = latestState?.currentTab?.policy?.hostname;
  if (!host) return;
  const currentLevel = latestState?.allowlist?.[host]?.level || 'confirm';
  await sendBg({
    type: 'abb_set_domain',
    domain: host,
    enabled: e.target.checked,
    level: currentLevel,
  });
  await refresh();
});

for (const btn of document.querySelectorAll('#current-risk-group .risk-btn')) {
  btn.addEventListener('click', async () => {
    const host = latestState?.currentTab?.policy?.hostname;
    if (!host) return;
    const enabled = btn.dataset.level !== 'blocked' ? true : Boolean(latestState?.allowlist?.[host]?.enabled);
    await sendBg({
      type: 'abb_set_domain',
      domain: host,
      enabled,
      level: btn.dataset.level,
    });
    await refresh();
  });
}

el('add-domain-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = el('add-domain-input');
  const level = el('add-domain-level').value;
  const errEl = el('add-domain-error');
  errEl.classList.add('hidden');

  const raw = input.value.trim();
  if (!raw) return;

  const res = await sendBg({
    type: 'abb_set_domain',
    domain: raw,
    enabled: level !== 'blocked',
    level,
  });
  if (!res?.ok) {
    errEl.textContent = res?.error || 'Could not add domain.';
    errEl.classList.remove('hidden');
    return;
  }
  input.value = '';
  await refresh();
});

el('global-pause-btn').addEventListener('click', async () => {
  await sendBg({ type: 'abb_set_global_paused', paused: !latestState?.globalPaused });
  await refresh();
});

el('stop-all-btn').addEventListener('click', async () => {
  await sendBg({ type: 'abb_stop_all' });
  await refresh();
});

el('status-pill-btn')?.addEventListener('click', () => {
  const drawer = el('connection-drawer');
  const btn = el('status-pill-btn');
  if (!drawer || !btn) return;
  const willOpen = drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !willOpen);
  btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
});

el('drawer-manage-cloud-btn')?.addEventListener('click', () => {
  el('connection-drawer')?.classList.add('hidden');
  el('status-pill-btn')?.setAttribute('aria-expanded', 'false');
  setView('admin');
});

el('reconnect-btn')?.addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  btn.disabled = true;
  btn.textContent = 'Reconnecting…';
  try {
    await sendBg({ type: 'abb_reconnect_native' });
    await refresh();
    setTimeout(() => {
      refresh().catch(() => {});
      btn.textContent = '✓ Refreshed';
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = '↻ Reconnect';
      }, 1200);
    }, 450);
  } catch {
    btn.disabled = false;
    btn.textContent = '↻ Reconnect';
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'abb_state_changed') {
    refresh().catch(() => {});
  }
});

refresh().catch(() => {});
