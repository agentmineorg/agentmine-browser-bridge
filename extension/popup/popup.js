import { analyzeLocalPostNuance } from '../shared/nuance.js';

const RISK_LABELS = {
  autonomous: { label: 'Autónomo', badge: 'badge-green' },
  confirm: { label: 'Confirmación 1-clic', badge: 'badge-warn' },
  blocked: { label: 'Bloqueado', badge: 'badge-red' },
};

let latestState = null;

function sendBg(msg) {
  return chrome.runtime.sendMessage(msg);
}

function el(id) {
  return document.getElementById(id);
}

function render(state) {
  latestState = state;

  // Extension version badge in header + footer + per-tab script version
  const extVer = state.extensionVersion || chrome.runtime.getManifest?.()?.version || 'dev';
  const verBadge = el('ext-version-badge');
  if (verBadge) verBadge.textContent = `v${extVer}`;
  const footerHint = el('footer-hint');
  if (footerHint) footerHint.textContent = `Browser Bridge v${extVer} · RBAC + Tab Locks activos.`;

  const tabVerBadge = el('current-tab-version');
  if (tabVerBadge) {
    const sv = state.currentTab?.scriptVersion;
    if (state.currentTab?.policy?.hostname) {
      tabVerBadge.classList.remove('hidden');
      if (sv === extVer) {
        tabVerBadge.textContent = `Tab v${sv}`;
        tabVerBadge.className = 'badge badge-info';
        tabVerBadge.title = 'Esta pestaña ejecuta la última versión de la extensión.';
      } else if (sv) {
        tabVerBadge.textContent = `Tab v${sv} ⚠`;
        tabVerBadge.className = 'badge badge-warn';
        tabVerBadge.title = `Pestaña en v${sv} (extensión en v${extVer}). Recarga la pestaña (F5).`;
      } else {
        tabVerBadge.textContent = 'Sin script (F5)';
        tabVerBadge.className = 'badge badge-neutral';
        tabVerBadge.title = 'Pestaña abierta antes de recargar la extensión. Se inyectará al usarla o al pulsar F5.';
      }
    } else {
      tabVerBadge.classList.add('hidden');
    }
  }

  // Cloud Relay & Native Host status
  const cloudDot = el('cloud-dot');
  const cloudLabel = el('cloud-label');
  if (cloudDot && cloudLabel) {
    cloudDot.className = `dot ${state.cloudConnected ? 'dot-on' : 'dot-off'}`;
    cloudLabel.textContent = state.cloudConnected ? 'Cloud ON' : 'Cloud';
    cloudLabel.title = state.cloudLastError || state.cloudRelay?.relayOrigin || 'bridge.agentmine.org';
  }

  const dot = el('native-dot');
  const label = el('native-label');
  if (state.nativeConnected) {
    dot.className = 'dot dot-on';
    label.textContent = 'Host activo';
  } else if (state.cloudConnected) {
    dot.className = 'dot dot-muted';
    label.textContent = 'Local opc.';
  } else {
    dot.className = 'dot dot-off';
    label.textContent = 'Sin host';
  }
  label.title = state.nativeLastError || state.hostName;

  // Cloud Workspace card
  const cloudBadge = el('cloud-badge');
  const cloudDisc = el('cloud-disconnected-box');
  const cloudConn = el('cloud-connected-box');
  const relayCfg = state.cloudRelay || {};
  const isCloudConfigured = Boolean(relayCfg.enabled && relayCfg.hasBrowserToken);

  if (cloudBadge && cloudDisc && cloudConn) {
    if (isCloudConfigured) {
      cloudDisc.classList.add('hidden');
      cloudConn.classList.remove('hidden');
      cloudBadge.textContent = state.cloudConnected ? 'Conectado' : 'Reconectando…';
      cloudBadge.className = `badge ${state.cloudConnected ? 'badge-green' : 'badge-warn'}`;
      el('cloud-ws-id').textContent = relayCfg.workspaceId || 'Conectado';
      el('cloud-copy-admin-btn')?.classList.toggle('hidden', !relayCfg.ownerToken);
      el('cloud-copy-token-btn')?.classList.toggle('hidden', !relayCfg.defaultAgentToken);
    } else {
      cloudDisc.classList.remove('hidden');
      cloudConn.classList.add('hidden');
      cloudBadge.textContent = 'Desconectado';
      cloudBadge.className = 'badge badge-off';
    }
  }

  // Connected Apps (Browser-Owned Grants: MetaMask / OAuth mental model!)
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
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;';

      const info = document.createElement('div');
      info.style.minWidth = '0';
      const title = document.createElement('div');
      title.className = 'approval-title';
      title.style.fontSize = '12px';
      title.textContent = `⚡ ${app.appName || app.origin}`;
      const sub = document.createElement('div');
      sub.className = 'muted small';
      sub.style.wordBreak = 'break-all';
      sub.textContent = `${(app.domains || []).join(', ')} · ${app.role || 'operator'}`;
      info.append(title, sub);

      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'btn btn-danger';
      revBtn.style.cssText = 'font-size:11px;padding:4px 8px;flex-shrink:0;';
      revBtn.textContent = 'Revocar';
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
  pauseBtn.textContent = state.globalPaused ? 'Reanudar agentes' : 'Pausar agentes';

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
    title.textContent = item.agentName ? `${item.title} (${item.agentName} · ${item.agentRole || 'agent'})` : item.title;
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
    denyBtn.textContent = 'Rechazar';
    denyBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_resolve_approval', approvalId: item.id, approved: false });
      await refresh();
    });

    const okBtn = document.createElement('button');
    okBtn.className = 'btn btn-approve';
    okBtn.textContent = 'Aprobar 1-clic';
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
    title.textContent = `Paso humano: ${step.reason}`;
    card.appendChild(title);

    const desc = document.createElement('p');
    desc.className = 'muted small';
    desc.textContent = step.instructions;
    card.appendChild(desc);

    const actions = document.createElement('div');
    actions.className = 'approval-actions';

    const focusBtn = document.createElement('button');
    focusBtn.className = 'btn btn-secondary';
    focusBtn.textContent = 'Ver pestaña';
    focusBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_focus_tab', tabId: step.tabId });
    });

    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'btn btn-approve';
    resumeBtn.textContent = 'Reanudar';
    resumeBtn.addEventListener('click', async () => {
      await sendBg({ type: 'abb_resolve_human_step', stepId: step.id, resumed: true });
      await refresh();
    });

    actions.append(focusBtn, resumeBtn);
    card.appendChild(actions);
    humanList.appendChild(card);
  }

  // Current Tab section
  const tab = state.currentTab;
  const hostEl = el('current-host');
  const reasonEl = el('current-reason');
  const badgeEl = el('current-policy-badge');
  const controlsEl = el('current-controls');
  const toggleEl = el('current-enable-toggle');

  if (!tab || !tab.policy || !tab.policy.hostname) {
    hostEl.textContent = 'Pestaña del navegador (no web)';
    reasonEl.textContent = 'Abre una web http/https para gestionar su política.';
    badgeEl.textContent = 'Inactiva';
    badgeEl.className = 'badge badge-off';
    controlsEl.classList.add('hidden');
  } else {
    const policy = tab.policy;
    hostEl.textContent = policy.hostname;
    const entry = state.allowlist[policy.hostname];

    if (policy.hardBlocked) {
      badgeEl.textContent = 'Bloqueado (Política)';
      badgeEl.className = 'badge badge-red';
      reasonEl.textContent = policy.reason;
      controlsEl.classList.add('hidden');
    } else {
      controlsEl.classList.remove('hidden');
      const enabled = Boolean(entry?.enabled);
      const level = entry?.level || 'confirm';
      toggleEl.checked = enabled;

      if (!enabled) {
        badgeEl.textContent = 'Inactiva';
        badgeEl.className = 'badge badge-off';
        reasonEl.textContent = 'Inactiva por defecto. Activa el interruptor para permitir agentes.';
      } else {
        const meta = RISK_LABELS[level] || RISK_LABELS.confirm;
        badgeEl.textContent = meta.label;
        badgeEl.className = `badge ${meta.badge}`;
        reasonEl.textContent =
          level === 'autonomous'
            ? 'Verde: lectura ARIA y ejecución autónoma según rol RBAC (publicar siempre pide 1-clic).'
            : level === 'confirm'
              ? 'Amarillo: requiere aprobación 1-clic para acciones de escritura o clic.'
              : 'Rojo: dominio bloqueado explícitamente para agentes.';
      }

      for (const btn of document.querySelectorAll('#current-risk-group .risk-btn')) {
        btn.classList.toggle('active', btn.dataset.level === level);
      }
    }
  }

  // Allowlist entries
  const listEl = el('allowlist-list');
  listEl.textContent = '';
  const entries = Object.entries(state.allowlist || {}).sort((a, b) => a[0].localeCompare(b[0]));
  el('allowlist-count').textContent = String(entries.length);

  if (entries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted small';
    empty.textContent = 'Sin dominios activos todavía. Agrega x.com, labs.google o activa la pestaña actual.';
    listEl.appendChild(empty);
  } else {
    for (const [host, cfg] of entries) {
      const row = document.createElement('div');
      row.className = 'domain-row';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(cfg.enabled);
      chk.title = 'Activar/desactivar dominio';
      chk.addEventListener('change', async () => {
        await sendBg({ type: 'abb_set_domain', domain: host, enabled: chk.checked, level: cfg.level });
        await refresh();
      });

      const name = document.createElement('span');
      name.className = 'domain-host';
      name.textContent = cfg.syncedFromAdmin ? `${host} ☁` : host;

      const sel = document.createElement('select');
      sel.className = 'row-select';
      for (const [val, txt] of [
        ['autonomous', 'Autónomo'],
        ['confirm', '1-clic'],
        ['blocked', 'Bloqueado'],
      ]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = txt;
        if (cfg.level === val) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', async () => {
        await sendBg({ type: 'abb_set_domain', domain: host, enabled: cfg.enabled, level: sel.value });
        await refresh();
      });

      const del = document.createElement('button');
      del.className = 'icon-btn';
      del.textContent = '✕';
      del.title = 'Eliminar de allowlist';
      del.addEventListener('click', async () => {
        await sendBg({ type: 'abb_remove_domain', domain: host });
        await refresh();
      });

      row.append(chk, name, sel, del);
      listEl.appendChild(row);
    }
  }
}

async function refresh() {
  const res = await sendBg({ type: 'abb_get_state' });
  if (res?.ok && res.state) {
    render(res.state);
  }
}

el('open-sidepanel-btn')?.addEventListener('click', () => {
  const windowId = latestState?.currentTab?.windowId;
  const openFallbackTab = () =>
    chrome.tabs
      .create({ url: chrome.runtime.getURL('sidepanel/sidepanel.html') })
      .catch(() => {});

  // Must invoke chrome.sidePanel.open() synchronously inside the user-click gesture
  // (calling it asynchronously from the Service Worker loses the user gesture in Chrome MV3).
  if (chrome.sidePanel?.open && Number.isInteger(windowId)) {
    chrome.sidePanel
      .open({ windowId })
      .then(() => window.close())
      .catch(() => {
        openFallbackTab().finally(() => window.close());
      });
    return;
  }

  openFallbackTab().finally(() => window.close());
});

el('cloud-create-btn')?.addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  const errEl = el('cloud-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Creando workspace…';
  try {
    const res = await sendBg({
      type: 'abb_cloud_create_workspace',
      workspaceName: 'My Browser Workspace',
      ownerName: 'Admin',
      browserName: navigator.userAgent.includes('Brave') ? 'Brave Browser' : 'Chrome Browser',
    });
    if (!res?.ok) {
      errEl.textContent = res?.error || 'No se pudo crear el workspace en bridge.agentmine.org.';
      errEl.classList.remove('hidden');
    } else {
      await refresh();
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Error de red conectando a bridge.agentmine.org.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Crear Workspace en 1 clic';
  }
});

el('cloud-pair-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = el('cloud-error');
  errEl.classList.add('hidden');
  const tokenInput = el('cloud-token-input');
  const token = tokenInput.value.trim();
  if (!token) return;
  const res = await sendBg({ type: 'abb_cloud_connect', browserToken: token });
  if (!res?.ok) {
    errEl.textContent = res?.error || 'Token inválido.';
    errEl.classList.remove('hidden');
    return;
  }
  tokenInput.value = '';
  await refresh();
});

el('cloud-copy-admin-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = relay.ownerToken || '';
  if (!token) return;
  try {
    await navigator.clipboard.writeText(token);
    ev.currentTarget.textContent = '✓ Admin copiado';
    setTimeout(() => { ev.currentTarget.textContent = '👑 Token Admin'; }, 1400);
  } catch {}
});

el('cloud-copy-token-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = relay.defaultAgentToken || '';
  if (!token) return;
  try {
    await navigator.clipboard.writeText(token);
    ev.currentTarget.textContent = '✓ Agente copiado';
    setTimeout(() => { ev.currentTarget.textContent = '🤖 Token Agente'; }, 1400);
  } catch {}
});

el('cloud-copy-mcp-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const token = relay.defaultAgentToken || relay.ownerToken || '<TU_AGENT_TOKEN>';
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
  try {
    await navigator.clipboard.writeText(cfg);
    ev.currentTarget.textContent = '✓ Copiado';
    setTimeout(() => { ev.currentTarget.textContent = '📋 MCP JSON'; }, 1400);
  } catch {}
});

el('cloud-console-btn')?.addEventListener('click', async () => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const hash = relay.ownerToken ? `#token=${encodeURIComponent(relay.ownerToken)}` : '';
  await chrome.tabs.create({ url: `${origin}/console${hash}` });
});

el('cloud-disconnect-btn')?.addEventListener('click', async () => {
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

const GOOGLE_AI_ULTRA_DOMAINS = [
  'flow.google.com',
  'labs.google',
  'aistudio.google.com',
  'one.google.com',
  'developers.google.com',
  'gemini.google.com',
  'notebooklm.google.com',
  'docs.google.com',
  'jules.google.com',
];

el('enable-ultra-bundle-btn')?.addEventListener('click', async () => {
  const btn = el('enable-ultra-bundle-btn');
  const errEl = el('add-domain-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = '⏳ Enabling 9 Google AI domains…';
  try {
    for (const domain of GOOGLE_AI_ULTRA_DOMAINS) {
      await sendBg({
        type: 'abb_set_domain',
        domain,
        enabled: true,
        level: 'autonomous',
      });
    }
    await refresh();
    btn.textContent = '✅ Google AI Ultra Bundle Enabled (9/9)';
  } catch (err) {
    errEl.textContent = err?.message || 'Could not enable Google AI Ultra domains.';
    errEl.classList.remove('hidden');
    btn.textContent = '💎 Enable Google AI Ultra Bundle (9 domains)';
  } finally {
    btn.disabled = false;
  }
});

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
    errEl.textContent = res?.error || 'No se pudo agregar el dominio.';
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

let lastNuanceResult = null;
el('nuance-run-btn')?.addEventListener('click', async () => {
  const inputEl = el('nuance-input');
  const outEl = el('nuance-out');
  let text = (inputEl?.value || '').trim();
  const title = latestState?.currentTab?.title || '';
  const url = latestState?.currentTab?.url || '';

  if (!text && latestState?.currentTab?.tabId && latestState?.currentTab?.policy?.allowed) {
    try {
      const snap = await sendBg({
        type: 'abb_local_rpc',
        method: 'browser_snapshot_a11y',
        params: { tabId: latestState.currentTab.tabId, maxNodes: 140 },
      });
      const nodes = snap?.result?.nodes || snap?.result?.data?.nodes || [];
      text = nodes
        .map((n) => String(n?.name || n?.value || '').trim())
        .filter((s) => s.length >= 12 && s !== '[REDACTED_SECRET_FIELD]')
        .slice(0, 14)
        .join(' ');
    } catch {
      // Fallback to title/manual input
    }
  }

  lastNuanceResult = analyzeLocalPostNuance({ text: text || title, title, url });
  el('nuance-true').textContent = lastNuanceResult.whatsTrue;
  el('nuance-missing').textContent = lastNuanceResult.whatsMissing;
  outEl.classList.remove('hidden');
});

el('nuance-copy-reply')?.addEventListener('click', async (ev) => {
  if (!lastNuanceResult?.reply) return;
  try {
    await navigator.clipboard.writeText(lastNuanceResult.reply);
    ev.currentTarget.textContent = '✓ Copiado';
    setTimeout(() => { ev.currentTarget.textContent = '📋 Copiar respuesta'; }, 1200);
  } catch {}
});

el('nuance-copy-script')?.addEventListener('click', async (ev) => {
  if (!lastNuanceResult?.script35s) return;
  try {
    await navigator.clipboard.writeText(lastNuanceResult.script35s);
    ev.currentTarget.textContent = '✓ Copiado';
    setTimeout(() => { ev.currentTarget.textContent = '🎬 Copiar guion 35s'; }, 1200);
  } catch {}
});

el('reconnect-btn').addEventListener('click', async () => {
  await sendBg({ type: 'abb_reconnect_native' });
  setTimeout(refresh, 300);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'abb_state_changed') {
    refresh().catch(() => {});
  }
});

refresh().catch(() => {});
