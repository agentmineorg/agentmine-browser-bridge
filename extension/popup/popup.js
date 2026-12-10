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
let accessGrid = null;
let browsersGrid = null;
let auditGrid = null;
let auditServerMode = false;
let editingAccessKey = null;
let editingBrowserId = null;

function fmtLocalTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(11, 19);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtLocalDateTime(iso) {
  if (!iso) return 'Never seen';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).replace('T', ' ').slice(0, 16);
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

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

function ensureAuditGrid(serverMode = false) {
  const listEl = el('admin-audit-list');
  if (!listEl) return null;
  if (auditGrid && auditServerMode === serverMode) return auditGrid;
  auditServerMode = serverMode;
  auditGrid = createDataGrid(listEl, {
    compact: true,
    serverMode,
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
    onQueryChange: serverMode ? (q) => { loadServerAuditPage(q).catch(() => {}); } : null,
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
      const tsStr = fmtLocalTime(ev.ts);
      sub.textContent = `${tsStr ? `${tsStr} · ` : ''}${ev.actor || 'local'}${ev.detail ? ` · ${ev.detail}` : ''}`.trim();
      if (ev.ts) sub.title = ev.ts;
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

async function loadServerAuditPage(query = {}) {
  const relay = latestState?.cloudRelay || {};
  const wsId = relay.workspaceId || '';
  if (!wsId || !tokenMatchesWorkspace(relay.ownerToken, wsId, 'usr')) {
    renderLocalAuditFallback(latestState);
    return;
  }
  const pageSize = Number(query.pageSize) || 5;
  const page = Math.max(1, Number(query.page) || 1);
  const qs = new URLSearchParams({
    limit: String(pageSize),
    offset: String((page - 1) * pageSize),
  });
  if (query.search) qs.set('search', query.search);
  const f = query.filters || {};
  if (f.status === 'ok') qs.set('status', 'ok');
  else if (f.status === 'error') qs.set('status', 'errors');
  if (f.domain) qs.set('domain', typeof f.domain === 'object' ? (f.domain.value || '') : f.domain);
  if (f.ts?.lastMinutes) qs.set('lastMinutes', String(f.ts.lastMinutes));
  if (query.sorts?.[0]?.key) {
    qs.set('sortBy', query.sorts[0].key === 'actor' ? 'actor_name' : query.sorts[0].key);
    qs.set('sortDir', query.sorts[0].dir || 'desc');
  }
  try {
    const res = await relayApi(`/api/v1/workspaces/${encodeURIComponent(wsId)}/audit?${qs.toString()}`);
    const total = Number(res.total ?? (res.events || []).length);
    const normalized = (res.events || []).map((ev) => ({
      id: ev.id,
      ts: ev.ts || '',
      method: ev.method || 'event',
      domain: ev.domain || '',
      actor: `${ev.actor_name || 'actor'}${ev.actor_role ? ` (${ev.actor_role === 'analyst' ? 'viewer' : ev.actor_role})` : ''}`,
      status: ev.status === 'ok' ? 'ok' : 'error',
      statusLabel: ev.status || 'ok',
      detail: ev.detail || '',
    }));
    const countEl = el('admin-audit-count');
    if (countEl) countEl.textContent = String(total);
    const grid = ensureAuditGrid(true);
    if (grid) grid.setRows(normalized, { serverTotal: total, page });
  } catch {
    renderLocalAuditFallback(latestState);
  }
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
  const countEl = el('admin-audit-count');
  if (countEl) countEl.textContent = String(normalized.length);
  const grid = ensureAuditGrid(false);
  if (grid) grid.setRows(normalized);
}

function renderWorkspaceOverview(data) {
  latestOverview = data;
  const relay = latestState?.cloudRelay || {};
  const wsId = relay.workspaceId || data?.workspace?.id || '';
  const isAdmin = Boolean(data?.permissions ? data.permissions.isAdmin : true);
  const myId = data?.viewer?.agentId || '';
  const myBrowserId = relay.browserId || '';

  if (data?.workspace?.name && el('admin-ws-name')) {
    el('admin-ws-name').textContent = data.workspace.name;
  }
  el('admin-rename-toggle-btn')?.classList.toggle('hidden', !isAdmin);

  // 1. Unified Access & Keys (powered by @agentmine/data-grid with full Edit / Rotate / Reactivate / Bulk parity)
  const agentsCard = el('admin-agents-card');
  const agentsList = el('admin-agents-list');
  const members = Array.isArray(data?.members) ? data.members : [];
  const agents = Array.isArray(data?.agents) ? data.agents : [];
  const unifiedAccess = [
    ...members.map((m) => ({
      key: `member:${m.id}`,
      entity: 'member',
      id: m.id,
      name: m.name || 'Owner',
      role: m.role === 'analyst' ? 'viewer' : (m.role || 'admin'),
      allowedDomains: null,
      domainsText: 'all allowed sites',
      status: m.revoked_at ? 'revoked' : 'active',
      revokedAt: m.revoked_at || null,
      isSelf: m.id === myId,
    })),
    ...agents.map((a) => ({
      key: `agent:${a.id}`,
      entity: 'agent',
      id: a.id,
      name: a.name || 'Access Key',
      role: a.role === 'analyst' ? 'viewer' : (a.role || 'operator'),
      allowedDomains: a.allowedDomains || null,
      domainsText: a.allowedDomains?.length ? a.allowedDomains.join(', ') : 'all allowed sites',
      status: a.revokedAt ? 'revoked' : 'active',
      revokedAt: a.revokedAt || null,
      isSelf: a.id === myId,
    })),
  ];

  if (agentsCard && agentsList) {
    agentsCard.classList.remove('hidden');
    el('admin-agents-count').textContent = String(unifiedAccess.length);
    if (!accessGrid) {
      accessGrid = createDataGrid(agentsList, {
        compact: true,
        exportPrefix: 'workspace-access-keys',
        searchPlaceholder: 'Search keys by name, role, site…',
        emptyText: 'No access keys yet.',
        defaultPageSize: 5,
        pageSizes: [5, 10, 25],
        columns: [
          { key: 'name', label: 'Name', type: 'text' },
          {
            key: 'role',
            label: 'Role',
            type: 'enum',
            groupable: true,
            options: [
              { value: 'owner', label: 'Owner' },
              { value: 'admin', label: 'Admin' },
              { value: 'operator', label: 'Operator' },
              { value: 'viewer', label: 'Viewer' },
            ],
          },
          {
            key: 'status',
            label: 'Status',
            type: 'enum',
            groupable: true,
            options: [{ value: 'active', label: 'Active' }, { value: 'revoked', label: 'Revoked' }],
          },
          { key: 'domainsText', label: 'Sites', type: 'text' },
        ],
        quickFilters: [
          { key: 'role', value: '', label: 'All' },
          { key: 'role', value: 'owner', label: 'Owner' },
          { key: 'role', value: 'admin', label: 'Admin' },
          { key: 'role', value: 'operator', label: 'Operator' },
          { key: 'role', value: 'viewer', label: 'Viewer' },
        ],
        canSelectRow: (row) => !row.isSelf,
        bulkActions: [
          {
            label: 'Revoke',
            confirm: true,
            onClick: async (selected) => {
              const curWs = latestState?.cloudRelay?.workspaceId || '';
              for (const item of selected) {
                const path = item.entity === 'member' ? 'members' : 'agents';
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
              }
              setAdminMsg(`Revoked ${selected.length} access key(s).`);
              await loadWorkspaceOverview();
            },
          },
          {
            label: 'Delete',
            danger: true,
            onClick: async (selected) => {
              const curWs = latestState?.cloudRelay?.workspaceId || '';
              for (const item of selected) {
                const path = item.entity === 'member' ? 'members' : 'agents';
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}?permanent=1`, { method: 'DELETE' });
              }
              setAdminMsg(`Deleted ${selected.length} access key(s).`);
              await loadWorkspaceOverview();
            },
          },
        ],
        getRowId: (r) => r.key,
        renderRow: (item, { isSelected, selectable, toggleSelect }) => {
          const curWs = latestState?.cloudRelay?.workspaceId || '';
          const canAdmin = Boolean(latestOverview?.permissions ? latestOverview.permissions.isAdmin : true);
          const isEditing = canAdmin && editingAccessKey === item.key;

          const wrap = document.createElement('div');
          const row = document.createElement('div');
          row.className = 'admin-row';

          if (canAdmin && selectable) {
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.className = 'ag-chk';
            chk.checked = isSelected;
            chk.addEventListener('change', () => toggleSelect(chk.checked));
            row.appendChild(chk);
          }

          const main = document.createElement('div');
          main.className = 'admin-row-main';
          const title = document.createElement('div');
          title.className = 'admin-row-title';
          title.textContent = item.name;
          if (item.isSelf) {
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
          sub.textContent = `${item.role} · ${item.domainsText}`;
          main.append(title, sub);
          row.appendChild(main);

          if (canAdmin) {
            const acts = document.createElement('div');
            acts.style.cssText = 'display:flex;gap:4px;flex-shrink:0;';

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn btn-secondary';
            editBtn.style.cssText = 'padding:4px 7px;font-size:11px;';
            editBtn.textContent = isEditing ? 'Close' : 'Edit';
            editBtn.title = 'Edit key';
            editBtn.addEventListener('click', () => {
              editingAccessKey = isEditing ? null : item.key;
              accessGrid.refresh();
            });
            acts.appendChild(editBtn);

            if (!item.isSelf) {
              if (item.revokedAt) {
                const reBtn = document.createElement('button');
                reBtn.type = 'button';
                reBtn.className = 'btn btn-approve';
                reBtn.style.cssText = 'padding:4px 7px;font-size:11px;';
                reBtn.textContent = 'Restore';
                reBtn.addEventListener('click', async () => {
                  reBtn.disabled = true;
                  const path = item.entity === 'member' ? 'members' : 'agents';
                  await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ reactivate: true }),
                  });
                  setAdminMsg('Access key restored.');
                  await loadWorkspaceOverview();
                });
                acts.appendChild(reBtn);
              }
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'btn btn-danger';
              btn.style.cssText = 'padding:4px 7px;font-size:11px;';
              btn.textContent = item.revokedAt ? 'Delete' : 'Revoke';
              btn.addEventListener('click', async () => {
                btn.disabled = true;
                try {
                  const suffix = item.revokedAt ? '?permanent=1' : '';
                  const path = item.entity === 'member' ? 'members' : 'agents';
                  await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}${suffix}`, { method: 'DELETE' });
                  editingAccessKey = null;
                  setAdminMsg(item.revokedAt ? 'Access key deleted.' : 'Access key revoked.');
                  await loadWorkspaceOverview();
                } catch (err) {
                  setAdminMsg(err.message, true);
                  btn.disabled = false;
                }
              });
              acts.appendChild(btn);
            }
            row.appendChild(acts);
          }
          wrap.appendChild(row);

          if (isEditing) {
            const box = document.createElement('div');
            box.className = 'inline-edit-box';
            const nameInp = document.createElement('input');
            nameInp.value = item.name;
            nameInp.placeholder = 'Name';
            const roleSel = document.createElement('select');
            const roleOpts = item.entity === 'member' ? ['owner', 'admin', 'operator', 'viewer'] : ['viewer', 'operator', 'admin'];
            for (const r of roleOpts) {
              const o = document.createElement('option');
              o.value = r;
              o.textContent = r;
              if (item.role === r) o.selected = true;
              roleSel.appendChild(o);
            }
            box.append(nameInp, roleSel);
            let domInp = null;
            if (item.entity === 'agent') {
              domInp = document.createElement('input');
              domInp.value = (item.allowedDomains || []).join(', ');
              domInp.placeholder = 'Allowed sites (blank = all)';
              box.appendChild(domInp);
            }
            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'btn btn-primary';
            saveBtn.style.cssText = 'padding:4px 8px;font-size:11px;';
            saveBtn.textContent = 'Save';
            saveBtn.addEventListener('click', async () => {
              saveBtn.disabled = true;
              try {
                const path = item.entity === 'member' ? 'members' : 'agents';
                const payload = { name: nameInp.value.trim(), role: roleSel.value };
                if (domInp) {
                  payload.allowedDomains = domInp.value.split(',').map((s) => s.trim()).filter((s) => s && s !== '*');
                }
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}`, {
                  method: 'PATCH',
                  body: JSON.stringify(payload),
                });
                editingAccessKey = null;
                setAdminMsg(`Updated "${payload.name}" (${payload.role}).`);
                await loadWorkspaceOverview();
              } catch (err) {
                setAdminMsg(err.message, true);
                saveBtn.disabled = false;
              }
            });

            const rotBtn = document.createElement('button');
            rotBtn.type = 'button';
            rotBtn.className = 'btn btn-secondary';
            rotBtn.style.cssText = 'padding:4px 8px;font-size:11px;';
            rotBtn.textContent = 'Rotate Key';
            rotBtn.addEventListener('click', async () => {
              rotBtn.disabled = true;
              try {
                const path = item.entity === 'member' ? 'members' : 'agents';
                const res = await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/${path}/${encodeURIComponent(item.id)}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ rotateToken: true }),
                });
                const newTok = res?.member?.token || res?.agent?.token || '';
                if (newTok) {
                  el('admin-new-token-val').textContent = newTok;
                  el('admin-new-token-card').classList.remove('hidden');
                }
                editingAccessKey = null;
                setAdminMsg('Key rotated — save the new key shown above.');
                await loadWorkspaceOverview();
              } catch (err) {
                setAdminMsg(err.message, true);
                rotBtn.disabled = false;
              }
            });

            btnRow.append(saveBtn, rotBtn);
            box.appendChild(btnRow);
            wrap.appendChild(box);
          }

          return wrap;
        },
      });
    }
    accessGrid.setRows(unifiedAccess);
  }

  // 2. Connected Browsers (powered by @agentmine/data-grid with "this browser" badge + inline Rename/Revoke/Restore/Delete)
  const browsersCard = el('admin-browsers-card');
  const browsersList = el('admin-browsers-list');
  const browsers = (Array.isArray(data?.browsers) ? data.browsers : []).map((b) => ({
    ...b,
    status: b.revoked_at ? 'revoked' : b.online ? 'online' : 'offline',
    isCurrent: Boolean(myBrowserId && b.id === myBrowserId),
  }));
  if (browsersCard && browsersList) {
    browsersCard.classList.remove('hidden');
    el('admin-browsers-count').textContent = String(browsers.length);
    if (!browsersGrid) {
      browsersGrid = createDataGrid(browsersList, {
        compact: true,
        exportPrefix: 'workspace-browsers',
        searchPlaceholder: 'Search browsers…',
        emptyText: 'No paired browsers yet.',
        defaultPageSize: 5,
        pageSizes: [5, 10, 25],
        columns: [
          { key: 'name', label: 'Browser', type: 'text' },
          {
            key: 'status',
            label: 'Status',
            type: 'enum',
            groupable: true,
            options: [{ value: 'online', label: 'Online' }, { value: 'offline', label: 'Offline' }, { value: 'revoked', label: 'Revoked' }],
          },
          { key: 'last_seen_at', label: 'Last Seen', type: 'date' },
        ],
        quickFilters: [
          { key: 'status', value: '', label: 'All' },
          { key: 'status', value: 'online', label: 'Online' },
          { key: 'status', value: 'offline', label: 'Offline' },
        ],
        bulkActions: [
          {
            label: 'Revoke',
            confirm: true,
            onClick: async (selected) => {
              const curWs = latestState?.cloudRelay?.workspaceId || '';
              for (const b of selected) {
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/browsers/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
              }
              setAdminMsg(`Revoked ${selected.length} browser(s).`);
              await loadWorkspaceOverview();
            },
          },
          {
            label: 'Delete',
            danger: true,
            onClick: async (selected) => {
              const curWs = latestState?.cloudRelay?.workspaceId || '';
              for (const b of selected) {
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/browsers/${encodeURIComponent(b.id)}?permanent=1`, { method: 'DELETE' });
              }
              setAdminMsg(`Deleted ${selected.length} browser(s).`);
              await loadWorkspaceOverview();
            },
          },
        ],
        getRowId: (b) => b.id,
        renderRow: (b, { isSelected, toggleSelect }) => {
          const curWs = latestState?.cloudRelay?.workspaceId || '';
          const canAdmin = Boolean(latestOverview?.permissions ? latestOverview.permissions.isAdmin : true);
          const isEditing = canAdmin && editingBrowserId === b.id;

          const wrap = document.createElement('div');
          const row = document.createElement('div');
          row.className = 'admin-row';

          if (canAdmin) {
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.className = 'ag-chk';
            chk.checked = isSelected;
            chk.addEventListener('change', () => toggleSelect(chk.checked));
            row.appendChild(chk);
          }

          const main = document.createElement('div');
          main.className = 'admin-row-main';
          const title = document.createElement('div');
          title.className = 'admin-row-title';
          title.textContent = b.name || 'Browser';
          if (b.isCurrent) {
            const cur = document.createElement('span');
            cur.className = 'badge badge-info';
            cur.style.marginLeft = '6px';
            cur.textContent = 'this browser';
            title.appendChild(cur);
          }
          const sub = document.createElement('div');
          sub.className = 'admin-row-sub';
          sub.textContent = b.last_seen_at ? `Last seen ${fmtLocalDateTime(b.last_seen_at)}` : 'Never seen';
          if (b.last_seen_at) sub.title = b.last_seen_at;
          main.append(title, sub);
          row.appendChild(main);

          const right = document.createElement('div');
          right.style.cssText = 'display:flex;align-items:center;gap:4px;flex-shrink:0;';
          const badge = document.createElement('span');
          badge.className = `badge ${b.revoked_at ? 'badge-red' : b.online ? 'badge-green' : 'badge-neutral'}`;
          badge.textContent = b.revoked_at ? 'revoked' : b.online ? 'ONLINE' : 'offline';
          right.appendChild(badge);

          if (canAdmin) {
            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn btn-secondary';
            editBtn.style.cssText = 'padding:3px 6px;font-size:11px;';
            editBtn.textContent = isEditing ? 'Close' : 'Edit';
            editBtn.title = 'Rename or manage browser';
            editBtn.addEventListener('click', () => {
              editingBrowserId = isEditing ? null : b.id;
              browsersGrid.refresh();
            });
            right.appendChild(editBtn);
          }
          row.appendChild(right);
          wrap.appendChild(row);

          if (isEditing) {
            const box = document.createElement('div');
            box.className = 'inline-edit-box';
            const inp = document.createElement('input');
            inp.value = b.name || '';
            inp.placeholder = 'Browser name';
            const btns = document.createElement('div');
            btns.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'btn btn-primary';
            saveBtn.style.cssText = 'padding:4px 8px;font-size:11px;';
            saveBtn.textContent = 'Save';
            saveBtn.addEventListener('click', async () => {
              saveBtn.disabled = true;
              await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/browsers/${encodeURIComponent(b.id)}`, {
                method: 'PATCH',
                body: JSON.stringify({ name: inp.value.trim() }),
              });
              editingBrowserId = null;
              setAdminMsg(`Browser renamed to "${inp.value.trim()}".`);
              await loadWorkspaceOverview();
            });
            btns.appendChild(saveBtn);

            if (b.revoked_at) {
              const resBtn = document.createElement('button');
              resBtn.type = 'button';
              resBtn.className = 'btn btn-approve';
              resBtn.style.cssText = 'padding:4px 8px;font-size:11px;';
              resBtn.textContent = 'Restore';
              resBtn.addEventListener('click', async () => {
                resBtn.disabled = true;
                await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/browsers/${encodeURIComponent(b.id)}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ reactivate: true }),
                });
                editingBrowserId = null;
                setAdminMsg('Browser restored.');
                await loadWorkspaceOverview();
              });
              btns.appendChild(resBtn);
            }

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn btn-danger';
            delBtn.style.cssText = 'padding:4px 8px;font-size:11px;';
            delBtn.textContent = b.revoked_at ? 'Delete' : 'Revoke';
            delBtn.addEventListener('click', async () => {
              delBtn.disabled = true;
              const suffix = b.revoked_at ? '?permanent=1' : '';
              await relayApi(`/api/v1/workspaces/${encodeURIComponent(curWs)}/browsers/${encodeURIComponent(b.id)}${suffix}`, { method: 'DELETE' });
              editingBrowserId = null;
              setAdminMsg(b.revoked_at ? 'Browser deleted.' : 'Browser revoked.');
              await loadWorkspaceOverview();
            });
            btns.appendChild(delBtn);

            box.append(inp, btns);
            wrap.appendChild(box);
          }

          return wrap;
        },
      });
    }
    browsersGrid.setRows(browsers);
  }

  // 3. Server-side paginated Activity Log
  loadServerAuditPage({ page: 1, pageSize: auditGrid?.getState()?.pageSize || 5 }).catch(() => {});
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

  const extVer = state.extensionVersion || chrome.runtime.getManifest?.()?.version || '1.5.0';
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

  // Saved Workspaces Switcher (1-to-many workspaces)
  const savedBox = el('saved-ws-switcher-box');
  const savedSel = el('saved-ws-select');
  const savedList = Array.isArray(state.savedWorkspaces) ? state.savedWorkspaces : [];
  if (savedBox && savedSel) {
    if (savedList.length > 0) {
      savedBox.classList.remove('hidden');
      savedSel.textContent = '';
      if (!isCloudConfigured) {
        const ph = document.createElement('option');
        ph.value = '';
        ph.textContent = `Switch to a saved workspace (${savedList.length})…`;
        savedSel.appendChild(ph);
      }
      for (const w of savedList) {
        const opt = document.createElement('option');
        opt.value = w.workspaceId;
        opt.textContent = `${w.workspaceName} (${w.workspaceId.slice(0, 9)}…)${w.hasOwnerToken ? ' (Owner)' : ''}`;
        if (w.active) opt.selected = true;
        savedSel.appendChild(opt);
      }
    } else {
      savedBox.classList.add('hidden');
    }
  }

  // Connected Apps (with 1-tap Revoke OR Revoke + Remove Sites)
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
      row.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding:8px 10px;';

      const topRow = document.createElement('div');
      topRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;';

      const info = document.createElement('div');
      info.style.minWidth = '0';
      const title = document.createElement('div');
      title.className = 'approval-title';
      title.style.fontSize = '12px';
      title.textContent = `${app.appName || app.origin}`;
      const sub = document.createElement('div');
      sub.className = 'muted small';
      sub.style.wordBreak = 'break-all';
      sub.textContent = `${(app.domains || []).length} site(s) · ${app.role || 'operator'}`;
      info.append(title, sub);

      const actBtns = document.createElement('div');
      actBtns.style.cssText = 'display:flex;gap:4px;flex-shrink:0;';

      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'btn btn-danger';
      revBtn.style.cssText = 'font-size:11px;padding:4px 7px;';
      revBtn.textContent = 'Revoke';
      revBtn.title = 'Revoke app access (keep allowed sites)';
      revBtn.addEventListener('click', async () => {
        revBtn.disabled = true;
        await sendBg({ type: 'abb_revoke_connected_app', appId: app.id, removeDomains: false });
        await refresh();
      });
      actBtns.appendChild(revBtn);

      if ((app.domains || []).length > 0) {
        const revSitesBtn = document.createElement('button');
        revSitesBtn.type = 'button';
        revSitesBtn.className = 'btn btn-secondary';
        revSitesBtn.style.cssText = 'font-size:10.5px;padding:4px 7px;';
        revSitesBtn.textContent = `Revoke + ${app.domains.length} sites`;
        revSitesBtn.title = 'Revoke app and also remove the sites it added';
        revSitesBtn.addEventListener('click', async () => {
          revSitesBtn.disabled = true;
          await sendBg({ type: 'abb_revoke_connected_app', appId: app.id, removeDomains: true });
          await refresh();
        });
        actBtns.appendChild(revSitesBtn);
      }

      topRow.append(info, actBtns);
      row.appendChild(topRow);
      appsList.appendChild(row);
    }
  }

  // Global pause & Stop All smart idle/active styling
  const activeCount = Object.values(state.activeTabs || {}).filter((t) => t.status === 'active').length;
  const ctrlBar = el('control-bar');
  if (ctrlBar) {
    ctrlBar.classList.toggle('idle', activeCount === 0 && !state.globalPaused);
    ctrlBar.classList.toggle('has-active', activeCount > 0);
  }
  const pauseBtn = el('global-pause-btn');
  pauseBtn.textContent = state.globalPaused ? 'Resume Automation' : 'Pause';
  const stopBtn = el('stop-all-btn');
  if (stopBtn) stopBtn.textContent = activeCount > 0 ? `Stop All (${activeCount} active)` : 'Stop All';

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

  // Allowlist entries (powered by @agentmine/data-grid: search, filter, multi-sort, group by Mode/App, paginate, per-site switch + bulk update/delete)
  const listEl = el('allowlist-list');
  const entries = Object.entries(state.allowlist || {})
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([host, cfg]) => ({
      host,
      enabled: Boolean(cfg.enabled),
      level: cfg.level || 'confirm',
      addedBy: cfg.addedBy || (cfg.syncedFromAdmin ? 'Cloud Sync' : 'Manual'),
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
        { key: 'addedBy', label: 'Added By', type: 'text', groupable: true },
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
          confirm: true,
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
        name.textContent = item.syncedFromAdmin ? `${item.host} Cloud` : item.host;
        name.title = item.syncedFromAdmin
          ? `${item.host} — Synced with Cloud Workspace`
          : item.addedBy && item.addedBy !== 'Manual'
            ? `${item.host} — Added by ${item.addedBy}`
            : item.host;
        if (!item.enabled) name.style.opacity = '0.5';

        const activeToggle = document.createElement('label');
        activeToggle.className = 'site-switch';
        activeToggle.title = item.enabled ? 'Active (click to pause this site)' : 'Paused (click to re-enable)';
        const enChk = document.createElement('input');
        enChk.type = 'checkbox';
        enChk.checked = item.enabled;
        enChk.setAttribute('aria-label', `Enable ${item.host}`);
        enChk.addEventListener('change', async () => {
          await sendBg({ type: 'abb_set_domain', domain: item.host, enabled: enChk.checked, level: item.level });
          await refresh();
        });
        activeToggle.appendChild(enChk);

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

        row.append(selChk, name, activeToggle, sel, del);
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
  document.body.classList.add('popout-mode', 'tab-mode');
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
    defaultLabel: 'Copy Token',
    successMessage: '✓ Token copied to clipboard. Paste it into your AI app or MCP client.',
    previewTitle: 'Token (Manual Copy)',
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
    btn.textContent = 'Create Cloud Workspace (1 Click)';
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
    setAdminMsg('No Owner Key available for this workspace.', true);
    return;
  }
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: 'Copy Owner Key',
    successMessage: '✓ Owner Key copied. Paste it in the Workspace Console or another browser to manage this workspace. Keep it private.',
    previewTitle: 'Owner Key (Keep Private)',
  });
});

el('cloud-copy-token-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = tokenMatchesWorkspace(relay.defaultAgentToken, relay.workspaceId, 'agt') ? relay.defaultAgentToken : '';
  if (!token) {
    setAdminMsg('No default Viewer Key available. Create a key below.', true);
    return;
  }
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: 'Copy Viewer Key',
    successMessage: '✓ Viewer Key copied. Paste it into an AI app or API client for read-only access to your allowed sites.',
    previewTitle: 'Viewer Key',
  });
});

el('cloud-copy-mcp-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const validAgent = tokenMatchesWorkspace(relay.defaultAgentToken, relay.workspaceId, 'agt') ? relay.defaultAgentToken : '';
  const validOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  const token = validAgent || validOwner || '<YOUR_ACCESS_KEY>';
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
    defaultLabel: 'Copy MCP Config',
    successMessage: '✓ MCP JSON config copied. Paste it into Cursor, Claude Desktop, or Antigravity MCP settings to connect remotely.',
    previewTitle: 'MCP JSON Config',
  });
});

el('cloud-console-btn')?.addEventListener('click', async () => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const validOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  const hash = validOwner ? `#token=${encodeURIComponent(validOwner)}` : '';
  await chrome.tabs.create({ url: `${origin}/console${hash}` });
});

el('saved-ws-select')?.addEventListener('change', async (ev) => {
  const wsId = ev.target.value;
  if (!wsId) return;
  el('disconnect-guard-box')?.classList.add('hidden');
  latestOverview = null;
  setAdminMsg('');
  const res = await sendBg({ type: 'abb_cloud_switch_workspace', workspaceId: wsId });
  if (!res?.ok) {
    setAdminMsg(res?.error || 'Could not switch workspace.', true);
    return;
  }
  await refresh();
  await loadWorkspaceOverview();
});

el('saved-ws-add-btn')?.addEventListener('click', async () => {
  el('disconnect-guard-box')?.classList.add('hidden');
  latestOverview = null;
  setAdminMsg('');
  await sendBg({ type: 'abb_cloud_disconnect', forget: false });
  await refresh();
});

el('cloud-disconnect-btn')?.addEventListener('click', async () => {
  const relay = latestState?.cloudRelay || {};
  const hasOwner = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr');
  if (hasOwner && el('disconnect-guard-box')) {
    el('disconnect-guard-box').classList.remove('hidden');
    return;
  }
  latestOverview = null;
  setAdminMsg('');
  await sendBg({ type: 'abb_cloud_disconnect', forget: true });
  await refresh();
});

el('disc-copy-owner-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = tokenMatchesWorkspace(relay.ownerToken, relay.workspaceId, 'usr') ? relay.ownerToken : '';
  if (!token) return;
  await copyWithFeedback({
    text: token,
    btn: ev.currentTarget,
    defaultLabel: 'Copy Owner Key',
    successMessage: '✓ Owner Key copied safely! You can now disconnect or forget this workspace.',
    previewTitle: 'Owner Key (Keep Private)',
  });
});

el('disc-keep-btn')?.addEventListener('click', async () => {
  el('disconnect-guard-box')?.classList.add('hidden');
  latestOverview = null;
  setAdminMsg('');
  await sendBg({ type: 'abb_cloud_disconnect', forget: false });
  await refresh();
});

el('disc-forget-btn')?.addEventListener('click', async () => {
  el('disconnect-guard-box')?.classList.add('hidden');
  latestOverview = null;
  setAdminMsg('');
  await sendBg({ type: 'abb_cloud_disconnect', forget: true });
  await refresh();
});

el('disc-cancel-btn')?.addEventListener('click', () => {
  el('disconnect-guard-box')?.classList.add('hidden');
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
    btn.textContent = 'Reconnect';
  }
});

// ==================== @agentmine/ui-shell Runtime: Theme, 6 Skins, Thumb-Arc Hand & Scroll-Chrome ====================
(() => {
  const PREFS_KEY = 'agentmine_ui_prefs_v1';
  const VALID_SKINS = ['x', 'tiktok', 'google', 'reddit', 'facebook', 'microsoft'];
  const VALID_THEMES = ['dark', 'light'];
  const VALID_HANDS = ['right', 'left'];
  let uiPrefs = { skin: 'x', theme: 'dark', hand: 'right' };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    if (VALID_SKINS.includes(saved.skin)) uiPrefs.skin = saved.skin;
    if (VALID_THEMES.includes(saved.theme)) uiPrefs.theme = saved.theme;
    if (VALID_HANDS.includes(saved.hand)) uiPrefs.hand = saved.hand;
  } catch {}

  let toastTimer = null;
  function showHandToast(msg) {
    const toast = el('ui-hand-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1500);
  }

  function applyPrefs(save = true) {
    document.documentElement.setAttribute('data-skin', uiPrefs.skin);
    document.documentElement.setAttribute('data-theme', uiPrefs.theme);
    document.documentElement.setAttribute('data-hand', uiPrefs.hand);
    document.querySelectorAll('[data-set-theme]').forEach((b) => b.classList.toggle('active', b.dataset.setTheme === uiPrefs.theme));
    document.querySelectorAll('[data-set-skin]').forEach((b) => b.classList.toggle('active', b.dataset.setSkin === uiPrefs.skin));
    document.querySelectorAll('[data-set-hand]').forEach((b) => b.classList.toggle('active', b.dataset.setHand === uiPrefs.hand));
    if (save) {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(uiPrefs)); } catch {}
    }
  }
  applyPrefs(false);

  const menuBtn = el('ui-menu-btn');
  const drawer = el('ui-appearance-drawer');
  menuBtn?.addEventListener('click', () => {
    if (!drawer) return;
    const willOpen = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    menuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      el('connection-drawer')?.classList.add('hidden');
      el('status-pill-btn')?.setAttribute('aria-expanded', 'false');
    }
  });

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => { uiPrefs.theme = btn.dataset.setTheme; applyPrefs(true); });
  });
  document.querySelectorAll('[data-set-skin]').forEach((btn) => {
    btn.addEventListener('click', () => { uiPrefs.skin = btn.dataset.setSkin; applyPrefs(true); });
  });
  document.querySelectorAll('[data-set-hand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiPrefs.hand = btn.dataset.setHand;
      applyPrefs(true);
      showHandToast(uiPrefs.hand === 'left' ? 'Left-hand thumb arc' : 'Right-hand thumb arc');
    });
  });

  // Bottom-bar natural thumb-arc horizontal swipe in mobile tab mode
  const nav = el('ext-mode-tabs');
  if (nav) {
    let sx = 0, sy = 0, tracking = false;
    nav.addEventListener('touchstart', (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      sx = t.clientX; sy = t.clientY; tracking = true;
    }, { passive: true });
    nav.addEventListener('touchend', (e) => {
      if (!tracking) return;
      tracking = false;
      const t = e.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        const nextHand = dx > 0 ? 'right' : 'left';
        if (uiPrefs.hand !== nextHand) {
          uiPrefs.hand = nextHand;
          applyPrefs(true);
          showHandToast(nextHand === 'left' ? 'Left-hand thumb arc' : 'Right-hand thumb arc');
        }
      }
    }, { passive: true });
  }

  // Scroll-aware auto-hiding chrome in full-tab mode
  if (document.body.classList.contains('tab-mode')) {
    let lastY = 0, accDown = 0, accUp = 0, hidden = false, ticking = false;
    const updateChrome = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
      const delta = y - lastY;
      lastY = y;
      const tag = document.activeElement?.tagName;
      const paused = (drawer && !drawer.classList.contains('hidden')) || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const atBottom = maxScroll > 60 && y >= maxScroll - 24;
      if (paused || y <= 48 || atBottom) {
        accDown = 0; accUp = 0; hidden = false;
      } else if (delta > 0) {
        accDown += delta; accUp = 0;
        if (accDown >= 28) hidden = true;
      } else if (delta < 0) {
        accUp += -delta; accDown = 0;
        if (accUp >= 16) hidden = false;
      }
      document.body.classList.toggle('ui-chrome-hidden', hidden);
    };
    window.addEventListener('scroll', () => {
      if (!ticking) { ticking = true; requestAnimationFrame(updateChrome); }
    }, { passive: true });
  }
})();

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'abb_state_changed') {
    refresh().catch(() => {});
  }
});

refresh().catch(() => {});
