const RISK_LABELS = {
  autonomous: { label: 'Auto', badge: 'badge-green' },
  confirm: { label: 'Ask First', badge: 'badge-warn' },
  blocked: { label: 'Blocked', badge: 'badge-red' },
};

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

let latestState = null;

function sendBg(msg) {
  return chrome.runtime.sendMessage(msg);
}

function el(id) {
  return document.getElementById(id);
}

function render(state) {
  latestState = state;

  const extVer = state.extensionVersion || chrome.runtime.getManifest?.()?.version || '1.2.0';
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
        tabVerBadge.textContent = `Ready`;
        tabVerBadge.className = 'badge badge-info';
        tabVerBadge.title = 'This tab is running the latest Browser Bridge version.';
      } else if (sv) {
        tabVerBadge.textContent = `Reload tab`;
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

  // Cloud Relay & Local Native Host status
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
    label.textContent = 'Local ON';
  } else if (state.cloudConnected) {
    dot.className = 'dot dot-muted';
    label.textContent = 'Local off';
  } else {
    dot.className = 'dot dot-off';
    label.textContent = 'Standby';
  }
  label.title = state.nativeLastError || state.hostName || 'Local Native Host';

  // Cloud Workspace controls (inside Advanced accordion)
  const cloudBadge = el('cloud-badge');
  const cloudDisc = el('cloud-disconnected-box');
  const cloudConn = el('cloud-connected-box');
  const relayCfg = state.cloudRelay || {};
  const isCloudConfigured = Boolean(relayCfg.enabled && relayCfg.hasBrowserToken);

  if (cloudBadge && cloudDisc && cloudConn) {
    if (isCloudConfigured) {
      cloudDisc.classList.add('hidden');
      cloudConn.classList.remove('hidden');
      cloudBadge.textContent = state.cloudConnected ? 'Connected' : 'Reconnecting…';
      cloudBadge.className = `badge ${state.cloudConnected ? 'badge-green' : 'badge-warn'}`;
      el('cloud-ws-id').textContent = relayCfg.workspaceId || 'Connected';
      el('cloud-copy-admin-btn')?.classList.toggle('hidden', !relayCfg.ownerToken);
      el('cloud-copy-token-btn')?.classList.toggle('hidden', !relayCfg.defaultAgentToken);
    } else {
      cloudDisc.classList.remove('hidden');
      cloudConn.classList.add('hidden');
      cloudBadge.textContent = 'Disconnected';
      cloudBadge.className = 'badge badge-off';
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

  // Current Site section
  const tab = state.currentTab;
  const hostEl = el('current-host');
  const reasonEl = el('current-reason');
  const badgeEl = el('current-policy-badge');
  const controlsEl = el('current-controls');
  const toggleEl = el('current-enable-toggle');

  if (!tab || !tab.policy || !tab.policy.hostname) {
    hostEl.textContent = 'Browser page (not a website)';
    reasonEl.textContent = 'Open any http/https website to configure permissions.';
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

  // Allowlist entries
  const listEl = el('allowlist-list');
  listEl.textContent = '';
  const entries = Object.entries(state.allowlist || {}).sort((a, b) => a[0].localeCompare(b[0]));
  el('allowlist-count').textContent = String(entries.length);

  // Update 1-click Google AI Ultra bundle button state
  const ultraBtn = el('enable-ultra-bundle-btn');
  if (ultraBtn) {
    const enabledCount = GOOGLE_AI_ULTRA_DOMAINS.filter((d) => state.allowlist?.[d]?.enabled).length;
    ultraBtn.textContent =
      enabledCount === GOOGLE_AI_ULTRA_DOMAINS.length
        ? '✅ Google AI Ultra Bundle Active (9/9)'
        : `💎 Enable Google AI Ultra (${enabledCount}/9 active)`;
  }

  if (entries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted small';
    empty.textContent = 'No allowed sites yet. Click Enable Google AI Ultra above or add a domain.';
    listEl.appendChild(empty);
  } else {
    for (const [host, cfg] of entries) {
      const row = document.createElement('div');
      row.className = 'domain-row';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(cfg.enabled);
      chk.title = 'Enable or disable site';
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
        ['autonomous', 'Auto'],
        ['confirm', 'Ask First'],
        ['blocked', 'Blocked'],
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
      del.title = 'Remove site';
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

const isPopout = new URLSearchParams(window.location.search).get('popout') === '1';
if (isPopout) {
  document.body.classList.add('popout-mode');
  el('popout-btn')?.classList.add('hidden');
}

el('popout-btn')?.addEventListener('click', () => {
  const url = chrome.runtime.getURL('popup/popup.html?popout=1');
  if (chrome.windows?.create) {
    chrome.windows
      .create({ url, type: 'popup', width: 430, height: 740 })
      .then(() => window.close())
      .catch(() => {
        chrome.tabs.create({ url }).finally(() => window.close());
      });
    return;
  }
  chrome.tabs.create({ url }).finally(() => window.close());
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
      workspaceName: 'My Browser Workspace',
      ownerName: 'Admin',
      browserName: navigator.userAgent.includes('Brave') ? 'Brave Browser' : 'Chrome Browser',
    });
    if (!res?.ok) {
      errEl.textContent = res?.error || 'Could not create workspace on bridge.agentmine.org.';
      errEl.classList.remove('hidden');
    } else {
      await refresh();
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
  const res = await sendBg({ type: 'abb_cloud_connect', browserToken: token });
  if (!res?.ok) {
    errEl.textContent = res?.error || 'Invalid token.';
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
    ev.currentTarget.textContent = '✓ Copied';
    setTimeout(() => { ev.currentTarget.textContent = '👑 Admin'; }, 1400);
  } catch {}
});

el('cloud-copy-token-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const token = relay.defaultAgentToken || '';
  if (!token) return;
  try {
    await navigator.clipboard.writeText(token);
    ev.currentTarget.textContent = '✓ Copied';
    setTimeout(() => { ev.currentTarget.textContent = '🤖 Agent'; }, 1400);
  } catch {}
});

el('cloud-copy-mcp-btn')?.addEventListener('click', async (ev) => {
  const relay = latestState?.cloudRelay || {};
  const origin = (relay.relayOrigin || 'https://bridge.agentmine.org').replace(/\/$/, '');
  const token = relay.defaultAgentToken || relay.ownerToken || '<YOUR_AGENT_TOKEN>';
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
    ev.currentTarget.textContent = '✓ Copied';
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

el('enable-ultra-bundle-btn')?.addEventListener('click', async () => {
  const btn = el('enable-ultra-bundle-btn');
  const errEl = el('add-domain-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = '⏳ Enabling 9 Google AI sites…';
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
  } catch (err) {
    errEl.textContent = err?.message || 'Could not enable Google AI Ultra sites.';
    errEl.classList.remove('hidden');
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
