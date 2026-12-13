import {
  BLOCKED_ACTION_TEXT_RE,
  CONFIRM_ACTION_TEXT_RE,
  evaluateDomainPolicy,
  isOriginBlocked,
  NATIVE_HOST_NAME,
  normalizeDomainKey,
  RISK_LEVELS,
} from '../shared/policy.js';
import {
  authorizePrincipalAction,
  isMutatingRpc,
  normalizePrincipal,
} from '../shared/rbac.js';
import { analyzeLocalPostNuance } from '../shared/nuance.js';

const STORAGE_KEY = 'abb_state_v1';
const AI_CONFIG_KEY = 'abb_ai_config_v1';
const DEFAULT_RELAY_ORIGIN = 'https://bridge.agentmine.org';
const TAB_LOCK_TTL_MS = 45_000;
const RELAY_ALARM_NAME = 'abb_cloud_relay_keepalive';

// In-memory runtime state
const IS_MOBILE_RUNTIME = /android|iphone|ipad|ipod|mobile|quetta|kiwi|lemur|mises/i.test(globalThis.navigator?.userAgent || '');
let nativePort = null;
let nativeConnected = false;
let nativeLastError = null;
let nativeHostUnavailable = false;
let nativeRetryCount = 0;
let reconnectTimer = null;

let cloudWs = null;
let cloudConnected = false;
let cloudLastError = null;
let cloudReconnectTimer = null;
let cloudReconnectAttempts = 0;
let cloudHeartbeatTimer = null;
let cloudIdleDisconnectTimer = null;

// Service Worker live resource & keepalive telemetry (in-memory, zero overhead)
const swTelemetry = {
  swStartedAt: new Date().toISOString(),
  wsConnectCount: 0,
  wsPingCount: 0,
  wsReconnectCount: 0,
  lastPingAt: null,
  lastDisconnectReason: '',
  recentErrors: [],
};

function recordSwError(context, err) {
  const message = String(err?.message || err || 'Unknown error').slice(0, 220);
  swTelemetry.recentErrors.unshift({
    ts: new Date().toISOString(),
    context: String(context || 'service-worker').slice(0, 48),
    message,
  });
  if (swTelemetry.recentErrors.length > 25) swTelemetry.recentErrors.length = 25;
}

// Persisted state mirrors
let state = {
  allowlist: {}, // Default empty -> inactive on all domains!
  globalPaused: false,
  localOnlyMode: false,
  keepalive: {
    mode: 'auto', // 'auto' (Android -> on_demand, Desktop -> always_on) | 'on_demand' | 'always_on'
    pingIntervalSec: 25, // 0 = off, or 15..120
  },
  activeTabs: {}, // tabId -> { status: 'active'|'paused'|'human_step', actionLabel, agentName, agentRole, updatedAt }
  cloudRelay: {
    enabled: false,
    relayOrigin: DEFAULT_RELAY_ORIGIN,
    workspaceId: '',
    workspaceName: '',
    browserId: '',
    browserName: 'My Browser',
    browserToken: '',
    ownerToken: '',
    defaultAgentToken: '',
  },
  account: {
    sessionToken: '',
    user: null,
    workspaces: [],
  },
  savedWorkspaces: [], // [{ workspaceId, workspaceName, relayOrigin, browserId, browserName, browserToken, ownerToken, defaultAgentToken, updatedAt }]
  connectedApps: [], // [{ id, appName, origin, domains, role, workspaceId, connectedAt }]
  auditLog: [], // Ring buffer of recent actions (max 100)
};

// Pending interactive resolvers & concurrency locks
const pendingApprovals = new Map(); // approvalId -> { item, resolve, timer }
const pendingHumanSteps = new Map(); // stepId -> { item, resolve, timer }
const pendingDownloads = new Map(); // key -> { tabId, filename, resolve, reject, timer, downloadId }
const tabLocks = new Map(); // tabId -> { agentId, name, role, acquiredAt, expiresAt }
const activeMediaProgress = new Map(); // progressId -> { tabId, progressUrl, progressToken, principal, lastPct }

function extractTokenWorkspaceId(rawToken, expectedKind = null) {
  const raw = String(rawToken || '').trim();
  const match = /^abb_(usr|agt|ext)_(ws_[a-f0-9]{8,32})_([a-f0-9]{24,80})$/i.exec(raw);
  if (!match) return '';
  if (expectedKind && match[1].toLowerCase() !== expectedKind) return '';
  return match[2].toLowerCase();
}

function sanitizeCloudRelayState(relay) {
  if (!relay || typeof relay !== 'object') return false;
  let changed = false;
  const browserWs = extractTokenWorkspaceId(relay.browserToken, 'ext');
  const currentWs = String(relay.workspaceId || '').trim().toLowerCase();
  const activeWs = browserWs || currentWs;

  if (activeWs !== (relay.workspaceId || '')) {
    relay.workspaceId = activeWs;
    changed = true;
  }

  if (relay.ownerToken) {
    const ownerWs = extractTokenWorkspaceId(relay.ownerToken, 'usr');
    if (!ownerWs || (activeWs && ownerWs !== activeWs)) {
      relay.ownerToken = '';
      if (activeWs && ownerWs && ownerWs !== activeWs && relay.workspaceName === 'My Browser Workspace') {
        relay.workspaceName = '';
      }
      changed = true;
    }
  }

  if (relay.defaultAgentToken) {
    const agentWs = extractTokenWorkspaceId(relay.defaultAgentToken, 'agt');
    if (!agentWs || (activeWs && agentWs !== activeWs)) {
      relay.defaultAgentToken = '';
      changed = true;
    }
  }

  return changed;
}

function upsertSavedWorkspace(relay) {
  if (!relay || !relay.workspaceId || !relay.browserToken) return;
  const wsId = String(relay.workspaceId).trim().toLowerCase();
  if (!wsId) return;
  const existing = (state.savedWorkspaces || []).find((w) => w.workspaceId === wsId);
  const entry = {
    workspaceId: wsId,
    workspaceName: relay.workspaceName || existing?.workspaceName || 'Cloud Workspace',
    relayOrigin: relay.relayOrigin || existing?.relayOrigin || DEFAULT_RELAY_ORIGIN,
    browserId: relay.browserId || existing?.browserId || '',
    browserName: relay.browserName || existing?.browserName || 'My Browser',
    browserToken: relay.browserToken,
    ownerToken: extractTokenWorkspaceId(relay.ownerToken, 'usr') === wsId ? relay.ownerToken : (extractTokenWorkspaceId(existing?.ownerToken, 'usr') === wsId ? existing.ownerToken : ''),
    defaultAgentToken: extractTokenWorkspaceId(relay.defaultAgentToken, 'agt') === wsId ? relay.defaultAgentToken : (extractTokenWorkspaceId(existing?.defaultAgentToken, 'agt') === wsId ? existing.defaultAgentToken : ''),
    updatedAt: new Date().toISOString(),
  };
  state.savedWorkspaces = [
    entry,
    ...(state.savedWorkspaces || []).filter((w) => w.workspaceId !== wsId),
  ].slice(0, 15);
}

function syncPoliciesToCloud(policiesMap) {
  const ownerToken = String(state.cloudRelay?.ownerToken || '').trim();
  const wsId = String(state.cloudRelay?.workspaceId || '').trim();
  if (!ownerToken || !wsId || extractTokenWorkspaceId(ownerToken, 'usr') !== wsId) return;
  const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
  fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/policies`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ policies: policiesMap }),
  }).catch(() => {});
}

let stateLoaded = false;
let internalSaveCount = 0;

chrome.storage?.onChanged?.addListener((changes, areaName) => {
  if (areaName === 'local' && changes?.[STORAGE_KEY]) {
    if (internalSaveCount > 0) {
      internalSaveCount -= 1;
      return;
    }
    stateLoaded = false;
  }
});

async function loadState(force = false) {
  if (stateLoaded && !force) return;
  try {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    const saved = res?.[STORAGE_KEY];
    if (saved && typeof saved === 'object') {
      state.allowlist = saved.allowlist && typeof saved.allowlist === 'object' ? saved.allowlist : {};
      state.globalPaused = Boolean(saved.globalPaused);
      state.localOnlyMode = Boolean(saved.localOnlyMode);
      if (saved.keepalive && typeof saved.keepalive === 'object') {
        const m = ['auto', 'on_demand', 'always_on'].includes(saved.keepalive.mode) ? saved.keepalive.mode : 'auto';
        const sec = Number(saved.keepalive.pingIntervalSec);
        state.keepalive = {
          mode: m,
          pingIntervalSec: Number.isFinite(sec) ? Math.max(0, Math.min(120, Math.round(sec))) : 25,
        };
      }
      if (Array.isArray(saved.savedWorkspaces)) {
        state.savedWorkspaces = saved.savedWorkspaces.slice(0, 15);
      }
      if (saved.cloudRelay && typeof saved.cloudRelay === 'object') {
        state.cloudRelay = {
          ...state.cloudRelay,
          ...saved.cloudRelay,
          relayOrigin: saved.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN,
        };
        const healed = sanitizeCloudRelayState(state.cloudRelay);
        if (state.cloudRelay.enabled && state.cloudRelay.workspaceId && state.cloudRelay.browserToken) {
          upsertSavedWorkspace(state.cloudRelay);
        }
        if (healed) {
          await saveState();
        }
      }
      if (saved.account && typeof saved.account === 'object') {
        state.account = {
          sessionToken: String(saved.account.sessionToken || '').trim(),
          user: saved.account.user || null,
          workspaces: Array.isArray(saved.account.workspaces) ? saved.account.workspaces : [],
        };
      }
      if (Array.isArray(saved.connectedApps)) {
        state.connectedApps = saved.connectedApps.slice(0, 50);
      }
      if (Array.isArray(saved.auditLog)) {
        state.auditLog = saved.auditLog.slice(0, 100);
      }
    }
    stateLoaded = true;
  } catch {
    // Fallback to clean default state
  }
}

async function saveState() {
  try {
    internalSaveCount += 1;
    await chrome.storage.local.set({
      [STORAGE_KEY]: {
        allowlist: state.allowlist,
        globalPaused: state.globalPaused,
        localOnlyMode: Boolean(state.localOnlyMode),
        keepalive: state.keepalive,
        cloudRelay: state.cloudRelay,
        account: state.account,
        savedWorkspaces: (state.savedWorkspaces || []).slice(0, 15),
        connectedApps: (state.connectedApps || []).slice(0, 50),
        auditLog: state.auditLog.slice(0, 100),
      },
    });
  } catch {
    internalSaveCount = Math.max(0, internalSaveCount - 1);
  }
}

function recordLocalAudit({ principal, method, tabId = null, domain = '', status, detail = '' }) {
  const p = normalizePrincipal(principal);
  state.auditLog.unshift({
    ts: new Date().toISOString(),
    agentId: p.agentId,
    agentName: p.name,
    role: p.role,
    source: p.source,
    method,
    tabId,
    domain,
    status,
    detail: String(detail || '').slice(0, 240),
  });
  if (state.auditLog.length > 100) {
    state.auditLog.length = 100;
  }
  saveState().catch(() => {});
}

function broadcastPopupUpdate() {
  chrome.runtime.sendMessage({ type: 'abb_state_changed' }).catch(() => {
    // No popup/sidepanel open; ignore cleanly.
  });
}

function updateBadge() {
  const pendingCount = pendingApprovals.size + pendingHumanSteps.size;
  if (pendingCount > 0) {
    chrome.action.setBadgeText({ text: String(pendingCount) }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' }).catch(() => {});
    return;
  }
  if (state.globalPaused) {
    chrome.action.setBadgeText({ text: 'II' }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ color: '#64748B' }).catch(() => {});
    return;
  }
  const activeCount = Object.values(state.activeTabs).filter((t) => t.status === 'active').length;
  if (activeCount > 0) {
    chrome.action.setBadgeText({ text: 'ON' }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ color: '#22C55E' }).catch(() => {});
  } else if (cloudConnected) {
    chrome.action.setBadgeText({ text: '☁' }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ color: '#0284C7' }).catch(() => {});
  } else {
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }
}

function pruneExpiredLocks() {
  const now = Date.now();
  for (const [tid, lock] of tabLocks.entries()) {
    if (lock.expiresAt <= now) {
      tabLocks.delete(tid);
    }
  }
}

function acquireTabLock(tabId, principal) {
  pruneExpiredLocks();
  const p = normalizePrincipal(principal);
  const existing = tabLocks.get(tabId);
  if (existing && existing.agentId !== p.agentId) {
    const err = new Error(
      `Tab ${tabId} is currently controlled by "${existing.name}" (${existing.role}). Wait or release the lock.`
    );
    err.code = 'TAB_LOCKED_BY_OTHER_AGENT';
    throw err;
  }
  const lock = {
    agentId: p.agentId,
    name: p.name,
    role: p.role,
    acquiredAt: existing ? existing.acquiredAt : Date.now(),
    expiresAt: Date.now() + TAB_LOCK_TTL_MS,
  };
  tabLocks.set(tabId, lock);
  return lock;
}

function releaseTabLock(tabId, principal = null, force = false) {
  const existing = tabLocks.get(tabId);
  if (!existing) return false;
  if (!force && principal) {
    const p = normalizePrincipal(principal);
    if (existing.agentId !== p.agentId && !['admin', 'owner'].includes(p.role)) {
      return false;
    }
  }
  tabLocks.delete(tabId);
  broadcastPopupUpdate();
  return true;
}

async function sendToTabContent(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // If tab was already open before extension loaded, inject content script on demand
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/content-script.js'],
    });
    return await chrome.tabs.sendMessage(tabId, message);
  }
}

const executionOverrides = {
  global: { readOnly: false, preferredLayer: null, preferredKeyId: null, engineLabel: '', stepMs: 0 },
  byTab: new Map(),
};

function getTabExecutionOverride(tabId) {
  const tabOv = tabId ? executionOverrides.byTab.get(tabId) : null;
  return {
    readOnly: Boolean(tabOv?.readOnly ?? executionOverrides.global.readOnly),
    preferredLayer: tabOv?.preferredLayer ?? executionOverrides.global.preferredLayer ?? null,
    preferredKeyId: tabOv?.preferredKeyId ?? executionOverrides.global.preferredKeyId ?? null,
    engineLabel: tabOv?.engineLabel || executionOverrides.global.engineLabel || '',
    stepMs: tabOv?.stepMs || executionOverrides.global.stepMs || 0,
  };
}

async function syncTabOverlay(tabId) {
  const tabState = state.activeTabs[tabId];
  const approval = [...pendingApprovals.values()].find((a) => a.item.tabId === tabId)?.item || null;
  const humanStep = [...pendingHumanSteps.values()].find((h) => h.item.tabId === tabId)?.item || null;
  const visible = Boolean(tabState || approval || humanStep);
  const ov = getTabExecutionOverride(tabId);
  const message = {
    type: 'abb_overlay_update',
    payload: {
      visible,
      paused: state.globalPaused || tabState?.status === 'paused',
      status: tabState?.status || (humanStep ? 'human_step' : approval ? 'approval' : 'idle'),
      actionLabel: tabState?.actionLabel || '',
      agentName: tabState?.agentName || '',
      agentRole: tabState?.agentRole || '',
      readOnly: ov.readOnly,
      preferredLayer: ov.preferredLayer,
      activeLayer: ov.preferredLayer || 'L1',
      engineLabel: ov.engineLabel || (ov.preferredLayer === 'L2' ? 'L2 Decision' : ov.preferredLayer === 'L3' ? 'L3 LLM' : 'L1 Script'),
      stepMs: ov.stepMs,
      approval,
      humanStep,
    },
  };
  try {
    if (visible) {
      await sendToTabContent(tabId, message);
    } else {
      // Never inject the content script into an untouched tab just to clear an idle overlay.
      await chrome.tabs.sendMessage(tabId, message);
    }
  } catch {
    // Tab may not accept content scripts or has no injected script yet
  }
}

function setTabActive(tabId, actionLabel, principal = null) {
  const p = normalizePrincipal(principal);
  const labelWithActor =
    p.source === 'local_mcp' && p.agentId === 'local-mcp'
      ? actionLabel || 'Working'
      : `[${p.name} · ${p.role}] ${actionLabel || 'Working'}`;
  state.activeTabs[tabId] = {
    status: state.globalPaused ? 'paused' : 'active',
    actionLabel: labelWithActor,
    agentId: p.agentId,
    agentName: p.name,
    agentRole: p.role,
    updatedAt: Date.now(),
  };
  updateBadge();
  syncTabOverlay(tabId);
  broadcastPopupUpdate();
}

function clearTabActive(tabId) {
  delete state.activeTabs[tabId];
  tabLocks.delete(tabId);
  updateBadge();
  syncTabOverlay(tabId);
  broadcastPopupUpdate();
}

function requireNotPaused(tabId) {
  if (state.globalPaused) {
    const err = new Error('Agent paused globally by user.');
    err.code = 'AGENT_PAUSED';
    throw err;
  }
  if (tabId && state.activeTabs[tabId]?.status === 'paused') {
    const err = new Error(`Agent paused on tab ${tabId} by user.`);
    err.code = 'TAB_PAUSED';
    throw err;
  }
}

async function getAllowlistedTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const policy = evaluateDomainPolicy(tab.url || '', state.allowlist);
  if (!policy.allowed) {
    const err = new Error(policy.reason || 'Domain not authorized.');
    err.code = policy.hardBlocked ? 'ORIGIN_BLOCKED' : 'DOMAIN_NOT_ALLOWLISTED';
    throw err;
  }
  return { tab, policy };
}

function createApprovalRequest({
  tabId,
  kind,
  title,
  summary,
  principal = null,
  secretName = null,
  maskedPreview = null,
  timeoutMs = 180_000,
}) {
  const id = crypto.randomUUID();
  const p = normalizePrincipal(principal);
  const item = {
    id,
    tabId,
    kind, // 'action' | 'capture_secret' | 'recipe_confirm'
    title,
    summary,
    agentName: p.name,
    agentRole: p.role,
    secretName,
    maskedPreview,
    createdAt: Date.now(),
  };

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingApprovals.delete(id);
      updateBadge();
      if (tabId) syncTabOverlay(tabId);
      broadcastPopupUpdate();
      resolve({ approved: false, reason: 'Confirmation timed out.' });
    }, timeoutMs);

    pendingApprovals.set(id, { item, resolve, timer });
    updateBadge();
    if (tabId) syncTabOverlay(tabId);
    broadcastPopupUpdate();

    chrome.notifications
      .create(`abb-approval-${id}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon128.png'),
        title: `Browser Bridge — ${title}`,
        message: `[${p.name} (${p.role})] ${summary}`,
        priority: 2,
      })
      .catch(() => {});
  });
}

function resolveApproval(approvalId, approved, reason = null) {
  const entry = pendingApprovals.get(approvalId);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pendingApprovals.delete(approvalId);
  updateBadge();
  if (entry.item.tabId) syncTabOverlay(entry.item.tabId);
  broadcastPopupUpdate();
  entry.resolve({
    approved: Boolean(approved),
    reason: approved ? null : reason || 'Rechazado por el usuario.',
  });
  return true;
}

function resolveHumanStep(stepId, resumed, reason = null) {
  const entry = pendingHumanSteps.get(stepId);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pendingHumanSteps.delete(stepId);
  if (entry.item.tabId && state.activeTabs[entry.item.tabId]) {
    state.activeTabs[entry.item.tabId].status = resumed ? 'active' : 'paused';
  }
  updateBadge();
  if (entry.item.tabId) syncTabOverlay(entry.item.tabId);
  broadcastPopupUpdate();
  entry.resolve({
    status: resumed ? 'resumed' : 'cancelled',
    reason: reason || null,
    resumedAt: resumed ? new Date().toISOString() : null,
  });
  return true;
}

// --- Unified RPC Handlers (Local Native Host + Cloud Relay + Side Panel AI) ---

async function handleRpc(method, params = {}) {
  await loadState();
  const principal = normalizePrincipal(params?._principal || null);
  const targetTabId = params?.tabId ? Number(params.tabId) : null;
  const liveOv = getTabExecutionOverride(targetTabId);

  // Enforce Live HUD Read-Only clamp immediately on mutating actions
  const isMutatingCall =
    method === 'browser_attach_file' ||
    (method === 'browser_act' && !['scroll', 'wait_for'].includes(String(params?.action || '').toLowerCase()));
  if (liveOv.readOnly && isMutatingCall) {
    const err = new Error('Live HUD Read-Only clamp is active. Switch back to Read + Write in the tab overlay to resume writes.');
    err.code = 'READ_ONLY_CLAMP_ACTIVE';
    throw err;
  }

  // Pre-check base RBAC capability before touching tabs
  const baseAuth = authorizePrincipalAction({
    principal,
    method,
    params,
  });
  if (!baseAuth.allowed) {
    recordLocalAudit({
      principal,
      method,
      tabId: params?.tabId ?? null,
      status: 'denied_rbac',
      detail: baseAuth.reason,
    });
    const err = new Error(baseAuth.reason);
    err.code = baseAuth.code;
    throw err;
  }

  switch (method) {
    case 'browser_attach_file': {
      const tabId = Number(params.tabId);
      if (!Number.isInteger(tabId)) throw new Error('browser_attach_file requires a valid integer tabId.');
      const tab = await chrome.tabs.get(tabId);
      const policy = evaluateDomainPolicy(tab.url || '', state.allowlist);
      if (!policy.allowed) {
        const err = new Error(`Domain "${policy.hostname || tab.url}" is not enabled in Browser Bridge.`);
        err.code = 'DOMAIN_NOT_ALLOWLISTED';
        throw err;
      }
      let base64 = String(params.base64 || '');
      let fileName = String(params.fileName || 'media.mp4');
      let mimeType = String(params.mimeType || 'video/mp4');
      if (!base64 && params.signedUrl) {
        const sUrl = String(params.signedUrl);
        if (!/^https:\/\//i.test(sUrl) && !/^http:\/\/127\.0\.0\.1(?::\d+)?\//i.test(sUrl)) {
          throw new Error('signedUrl must be an HTTPS URL or local 127.0.0.1 URL.');
        }
        const resp = await fetch(sUrl);
        if (!resp.ok) throw new Error(`Could not fetch signed media URL (HTTP ${resp.status}).`);
        const buf = new Uint8Array(await resp.arrayBuffer());
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < buf.length; i += chunk) {
          binary += String.fromCharCode(...buf.subarray(i, i + chunk));
        }
        base64 = btoa(binary);
        mimeType = resp.headers.get('content-type') || mimeType;
      }
      if (!base64) throw new Error('Provide either base64 file bytes or a signedUrl.');
      setTabActive(tabId, `Attaching ${fileName}`, principal);
      const t0 = Date.now();
      const res = await sendToTabContent(tabId, {
        type: 'abb_attach_file',
        fileName,
        mimeType,
        base64,
        selector: params.selector || 'input[type="file"]',
      });
      if (targetTabId) {
        const curOv = getTabExecutionOverride(targetTabId);
        executionOverrides.byTab.set(targetTabId, { ...curOv, stepMs: Date.now() - t0 });
      }
      syncTabOverlay(tabId);
      return {
        ...res,
        executionDirective: liveOv.preferredLayer || liveOv.readOnly ? liveOv : undefined,
      };
    }

    case 'browser_list_tabs': {
      pruneExpiredLocks();
      const allTabs = await chrome.tabs.query({});
      const domainFilter = params.domainFilter ? String(params.domainFilter).toLowerCase() : '';
      const tabs = [];
      for (const tab of allTabs) {
        const policy = evaluateDomainPolicy(tab.url || '', state.allowlist);
        if (!policy.allowed) continue;
        if (domainFilter && !policy.hostname.includes(domainFilter)) continue;
        const domainAuth = authorizePrincipalAction({
          principal,
          method,
          params,
          hostname: policy.hostname,
        });
        if (!domainAuth.allowed) continue;
        const lock = tabLocks.get(tab.id) || null;
        tabs.push({
          tabId: tab.id,
          windowId: tab.windowId,
          active: Boolean(tab.active),
          title: tab.title || '',
          url: tab.url || '',
          origin: policy.origin,
          hostname: policy.hostname,
          policyLevel: policy.level,
          lockedBy: lock ? { agentId: lock.agentId, name: lock.name, role: lock.role } : null,
        });
      }
      return { tabs, paused: state.globalPaused, principal: { agentId: principal.agentId, role: principal.role } };
    }

    case 'browser_release_tab_lock': {
      const tabId = Number(params.tabId);
      const released = releaseTabLock(tabId, principal, false);
      recordLocalAudit({ principal, method, tabId, status: 'ok', detail: released ? 'lock released' : 'no lock' });
      return { ok: true, tabId, released };
    }

    case 'browser_ensure_tab': {
      requireNotPaused(params.tabId);
      const targetUrl = params.url || params.origin;
      const policy = evaluateDomainPolicy(targetUrl, state.allowlist);
      if (!policy.allowed) {
        const err = new Error(policy.reason || 'Target domain is not on the allowlist.');
        err.code = policy.hardBlocked ? 'ORIGIN_BLOCKED' : 'DOMAIN_NOT_ALLOWLISTED';
        throw err;
      }
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }

      if (params.tabId) {
        try {
          const existing = await chrome.tabs.get(params.tabId);
          if (existing && evaluateDomainPolicy(existing.url || '', state.allowlist).hostname === policy.hostname) {
            if (params.activate === true) {
              await chrome.tabs.update(existing.id, { active: true }).catch(() => {});
            }
            return { tabId: existing.id, url: existing.url, reused: true };
          }
        } catch {
          // Tab no longer exists; search or open
        }
      }

      const tabs = await chrome.tabs.query({});
      const match = tabs.find(
        (t) => t.url && evaluateDomainPolicy(t.url, state.allowlist).hostname === policy.hostname
      );
      if (match) {
        if (params.activate === true) {
          await chrome.tabs.update(match.id, { active: true }).catch(() => {});
        }
        return { tabId: match.id, url: match.url, reused: true };
      }

      const created = await chrome.tabs.create({ url: targetUrl, active: params.activate === true });
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        };
        const listener = (tid, info) => {
          if (tid === created.id && info.status === 'complete') finish();
        };
        chrome.tabs.onUpdated.addListener(listener);
        setTimeout(finish, 15_000);
      });
      const updated = await chrome.tabs.get(created.id);
      return { tabId: updated.id, url: updated.url || targetUrl, reused: false };
    }

    case 'browser_snapshot_a11y': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'denied_rbac', detail: domAuth.reason });
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }
      setTabActive(tab.id, 'Reading ARIA tree', principal);
      const snap = await sendToTabContent(tab.id, {
        type: 'abb_snapshot_a11y',
        maxNodes: params.maxNodes || 180,
        includePopoverDebug: Boolean(params.includePopoverDebug),
      });
      recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'ok', detail: `${snap?.nodes?.length || 0} nodes` });
      return {
        ...snap,
        tabId: tab.id,
        origin: policy.origin,
        hostname: policy.hostname,
        policyLevel: policy.level,
      };
    }

    case 'browser_analyze_post_nuance': {
      let text = String(params.text || '').trim();
      let title = '';
      let url = '';
      let domain = '';
      if (!text && params.tabId) {
        requireNotPaused(params.tabId);
        const { tab, policy } = await getAllowlistedTab(params.tabId);
        domain = policy.hostname;
        const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
        if (!domAuth.allowed) {
          const err = new Error(domAuth.reason);
          err.code = domAuth.code;
          throw err;
        }
        setTabActive(tab.id, 'Analizando con matiz', principal);
        const snap = await sendToTabContent(tab.id, {
          type: 'abb_snapshot_a11y',
          maxNodes: 160,
        });
        text = (snap?.nodes || [])
          .map((n) => String(n?.name || n?.value || '').trim())
          .filter((s) => s.length >= 10 && s !== '[REDACTED_SECRET_FIELD]')
          .slice(0, 18)
          .join('\n');
        title = snap?.title || tab.title || '';
        url = snap?.url || tab.url || '';
      }
      const analysis = analyzeLocalPostNuance({ text: text || title, title, url, tone: params.tone || 'empathetic' });
      recordLocalAudit({ principal, method, tabId: params.tabId ?? null, domain, status: 'ok', detail: 'nuance read-only' });
      return analysis;
    }

    case 'browser_act': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);

      // Inspect target metadata before performing action so RBAC, blocked & confirm checks apply accurately
      let targetMeta = null;
      if (params.refId) {
        targetMeta = await sendToTabContent(tab.id, {
          type: 'abb_inspect_ref',
          refId: params.refId,
        });
        const label = targetMeta?.label || '';
        if (label && BLOCKED_ACTION_TEXT_RE.test(label)) {
          const err = new Error(
            `Action permanently blocked on "${label}" (payments, transfers, or account deletion).`
          );
          err.code = 'ACTION_BLOCKED';
          recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'blocked', detail: err.message });
          throw err;
        }
      }

      const targetLabel = targetMeta?.label || params.targetLabel || params.refId || params.action;

      // Full RBAC check with domain + resolved target label (catches publish/post buttons for non-publishers!)
      const fineAuth = authorizePrincipalAction({
        principal,
        method,
        params,
        hostname: policy.hostname,
        targetLabel,
      });
      if (!fineAuth.allowed) {
        recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'denied_rbac', detail: fineAuth.reason });
        const err = new Error(fineAuth.reason);
        err.code = fineAuth.code;
        throw err;
      }

      // Acquire concurrency lock on mutating actions
      if (isMutatingRpc(method, params)) {
        acquireTabLock(tab.id, principal);
      }

      setTabActive(tab.id, `Action: ${params.action}`, principal);

      const needsConfirm =
        policy.level === RISK_LEVELS.CONFIRM ||
        Boolean(params.requiresConfirm) ||
        (params.action === 'click' && CONFIRM_ACTION_TEXT_RE.test(targetLabel));

      if (needsConfirm && params.action !== 'wait_for' && params.action !== 'scroll') {
        const decision = await createApprovalRequest({
          tabId: tab.id,
          kind: 'action',
          title: '1-Click Confirmation Required',
          summary: `[${principal.name} · ${principal.role}] ${policy.hostname}: run "${params.action}" on "${targetLabel}"`,
          principal,
        });
        if (!decision.approved) {
          recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'denied_user', detail: decision.reason });
          return { ok: false, status: 'denied', reason: decision.reason };
        }
      }

      const res = await sendToTabContent(tab.id, {
        type: 'abb_act',
        action: params.action,
        refId: params.refId,
        value: params.value,
        timeoutMs: params.timeoutMs || 15_000,
      });
      recordLocalAudit({
        principal,
        method,
        tabId: tab.id,
        domain: policy.hostname,
        status: 'ok',
        detail: `${params.action} on ${targetLabel}`,
      });
      return { ...res, hostname: policy.hostname, agentId: principal.agentId };
    }

    case 'browser_confirm_action': {
      requireNotPaused(params.tabId);
      if (params.tabId) {
        await getAllowlistedTab(params.tabId);
      }
      return await createApprovalRequest({
        tabId: params.tabId || null,
        kind: 'recipe_confirm',
        title: '1-Click Confirmation',
        summary: params.summary || 'Confirm sensitive recipe step',
        principal,
      });
    }

    case 'browser_download_to': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }
      setTabActive(tab.id, 'Esperando descarga', principal);

      const timeoutMs = Number(params.timeoutSec || 120) * 1000;
      const key = crypto.randomUUID();
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingDownloads.delete(key);
          reject(new Error(`Timed out (${params.timeoutSec || 120}s) waiting for download.`));
        }, timeoutMs);

        pendingDownloads.set(key, {
          tabId: tab.id,
          filename: params.filename || null,
          downloadId: null,
          resolve,
          reject,
          timer,
        });
      });
    }

    case 'browser_wait_for_media': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }

      let progressId = '';
      const rawProgressUrl = String(params.progressUrl || '').trim();
      if (rawProgressUrl && /^https?:\/\//i.test(rawProgressUrl)) {
        const progressHardBlock = isOriginBlocked(rawProgressUrl);
        if (!progressHardBlock.blocked) {
          progressId = crypto.randomUUID();
          activeMediaProgress.set(progressId, {
            tabId: tab.id,
            progressUrl: rawProgressUrl,
            progressToken: String(params.progressToken || '').trim(),
            principal,
            lastPct: null,
          });
        }
      }

      setTabActive(tab.id, 'Esperando evento de video listo', principal);
      let waited;
      try {
        waited = await sendToTabContent(tab.id, {
          type: 'abb_wait_for_media',
          excludeUrls: Array.isArray(params.excludeUrls) ? params.excludeUrls : [],
          excludeCardLabels: Array.isArray(params.excludeCardLabels) ? params.excludeCardLabels : [],
          autoOpenCard: params.autoOpenCard !== false,
          timeoutMs: Math.min(280_000, Math.max(5000, Number(params.timeoutMs || 180_000))),
          progressId,
        });
      } finally {
        if (progressId) activeMediaProgress.delete(progressId);
      }
      recordLocalAudit({
        principal,
        method,
        tabId: tab.id,
        domain: policy.hostname,
        status: waited?.ok ? 'ok' : waited?.status || 'timeout',
        detail: waited?.mediaUrl ? 'event-driven media ready' : waited?.error || 'no media',
      });
      return {
        ...waited,
        tabId: tab.id,
        hostname: policy.hostname,
      };
    }

    case 'browser_upload_tab_media': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }

      const uploadUrl = String(params.uploadUrl || '').trim();
      if (!/^https?:\/\//i.test(uploadUrl)) {
        const err = new Error('uploadUrl must be a valid http:// or https:// URL.');
        err.code = 'INVALID_UPLOAD_URL';
        throw err;
      }
      const uploadHardBlock = isOriginBlocked(uploadUrl);
      if (uploadHardBlock.blocked) {
        const err = new Error(`Destino uploadUrl bloqueado: ${uploadHardBlock.reason}`);
        err.code = 'ORIGIN_BLOCKED';
        throw err;
      }

      const maxBytes = Math.min(120 * 1024 * 1024, Math.max(1024 * 1024, Number(params.maxBytes || 80 * 1024 * 1024)));
      setTabActive(tab.id, 'Capturando y subiendo video MP4', principal);

      const cap = await sendToTabContent(tab.id, {
        type: 'abb_capture_tab_media',
        mediaSelector: params.mediaSelector || '',
        targetMediaUrl: params.targetMediaUrl || '',
        excludeUrls: Array.isArray(params.excludeUrls) ? params.excludeUrls : [],
        maxBytes,
      });
      if (!cap?.ok) {
        const err = new Error(cap?.error || 'Could not capture video from tab.');
        err.code = 'MEDIA_NOT_FOUND';
        throw err;
      }

      let binaryBytes;
      let contentType = cap.contentType || 'video/mp4';

      if (cap.mode === 'inline_base64' && cap.base64) {
        const rawStr = atob(cap.base64);
        binaryBytes = new Uint8Array(rawStr.length);
        for (let i = 0; i < rawStr.length; i++) binaryBytes[i] = rawStr.charCodeAt(i);
      } else if (cap.mediaUrl && /^https?:\/\//i.test(cap.mediaUrl)) {
        const mediaResp = await fetch(cap.mediaUrl, { credentials: 'include' });
        if (!mediaResp.ok) {
          const err = new Error(`Error descargando el video origen (HTTP ${mediaResp.status}).`);
          err.code = 'MEDIA_FETCH_FAILED';
          throw err;
        }
        const buf = await mediaResp.arrayBuffer();
        if (buf.byteLength === 0) {
          const err = new Error('Downloaded video is empty (0 bytes).');
          err.code = 'MEDIA_EMPTY';
          throw err;
        }
        if (buf.byteLength > maxBytes) {
          const err = new Error(`Video (${Math.round(buf.byteLength / 1048576)} MB) exceeds the size limit.`);
          err.code = 'MEDIA_TOO_LARGE';
          throw err;
        }
        binaryBytes = new Uint8Array(buf);
        contentType = mediaResp.headers.get('content-type') || contentType;
      } else {
        const err = new Error('Origen de video no soportado para subida remota.');
        err.code = 'MEDIA_UNSUPPORTED';
        throw err;
      }

      const headers = {
        'Content-Type': contentType,
        'X-Filename': String(params.filename || 'short.mp4').slice(0, 120),
      };
      if (params.uploadToken) {
        headers.Authorization = `Bearer ${String(params.uploadToken).trim()}`;
      }
      if (cap.durationSec) {
        headers['X-Media-Duration-Sec'] = String(cap.durationSec);
      }

      const upResp = await fetch(uploadUrl, {
        method: 'POST',
        headers,
        body: binaryBytes,
      });
      const upJson = await upResp.json().catch(() => ({}));
      if (!upResp.ok) {
        const err = new Error(upJson?.error || `Error subiendo MP4 al servidor (HTTP ${upResp.status}).`);
        err.code = 'UPLOAD_FAILED';
        throw err;
      }

      recordLocalAudit({
        principal,
        method,
        tabId: tab.id,
        domain: policy.hostname,
        status: 'ok',
        detail: `uploaded ${binaryBytes.byteLength} bytes`,
      });
      return {
        ok: true,
        bytes: binaryBytes.byteLength,
        contentType,
        durationSec: cap.durationSec ?? null,
        uploadResponse: upJson,
      };
    }

    case 'browser_capture_secret_to_vault': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      const domAuth = authorizePrincipalAction({ principal, method, params, hostname: policy.hostname });
      if (!domAuth.allowed) {
        const err = new Error(domAuth.reason);
        err.code = domAuth.code;
        throw err;
      }
      acquireTabLock(tab.id, principal);
      setTabActive(tab.id, `Capturar ${params.secretName} (1-clic)`, principal);

      const preview = await sendToTabContent(tab.id, {
        type: 'abb_extract_secret_preview',
        refId: params.refId,
        cssSelector: params.cssSelector,
      });

      if (!preview?.found) {
        const err = new Error(
          `Secret element (${params.refId || params.cssSelector}) not found on ${policy.hostname}.`
        );
        err.code = 'SECRET_ELEMENT_NOT_FOUND';
        throw err;
      }

      const decision = await createApprovalRequest({
        tabId: tab.id,
        kind: 'capture_secret',
        title: 'Save secret to Secret Vault',
        summary: `Save ${params.secretName} (${preview.masked}) from ${policy.hostname} directly to Secret Vault? The raw value is never sent to the LLM.`,
        principal,
        secretName: params.secretName,
        maskedPreview: preview.masked,
      });

      if (!decision.approved) {
        recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'denied_user', detail: params.secretName });
        return {
          approved: false,
          secretName: params.secretName,
          reason: decision.reason || 'Approval declined by user.',
        };
      }

      const extracted = await sendToTabContent(tab.id, {
        type: 'abb_extract_secret_value',
        refId: params.refId,
        cssSelector: params.cssSelector,
      });

      if (!extracted?.found || !extracted.rawValue) {
        const err = new Error('Secret value is no longer available in the DOM after approval.');
        err.code = 'SECRET_EMPTY';
        throw err;
      }

      recordLocalAudit({ principal, method, tabId: tab.id, domain: policy.hostname, status: 'ok', detail: `saved ${params.secretName} (${preview.masked})` });
      return {
        approved: true,
        secretName: params.secretName,
        rawValue: extracted.rawValue,
        description: params.description || `Capturado desde ${policy.hostname}`,
      };
    }

    case 'browser_request_human_step': {
      const tab = await chrome.tabs.get(params.tabId);
      if (tab.windowId) {
        await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
      }
      await chrome.tabs.update(tab.id, { active: true }).catch(() => {});

      const stepId = crypto.randomUUID();
      const item = {
        id: stepId,
        tabId: tab.id,
        url: tab.url || '',
        reason: params.reason || 'human_verification',
        agentName: principal.name,
        agentRole: principal.role,
        instructions:
          params.instructions ||
          'Completa el paso humano (login, 2FA o CAPTCHA) y pulsa "Reanudar agente".',
        createdAt: Date.now(),
      };

      state.activeTabs[tab.id] = {
        status: 'human_step',
        actionLabel: `Paso humano: ${item.reason}`,
        agentName: principal.name,
        agentRole: principal.role,
        updatedAt: Date.now(),
      };

      const timeoutMs = Number(params.timeoutSec || 300) * 1000;
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingHumanSteps.delete(stepId);
          updateBadge();
          syncTabOverlay(tab.id);
          broadcastPopupUpdate();
          resolve({ status: 'timeout', reason: 'User did not resume before timeout.' });
        }, timeoutMs);

        pendingHumanSteps.set(stepId, { item, resolve, timer });
        updateBadge();
        syncTabOverlay(tab.id);
        broadcastPopupUpdate();

        chrome.notifications
          .create(`abb-human-${stepId}`, {
            type: 'basic',
            iconUrl: chrome.runtime.getURL('icons/icon128.png'),
            title: `Browser Bridge — Paso humano (${item.reason})`,
            message: item.instructions,
            priority: 2,
          })
          .catch(() => {});
      });
    }

    default: {
      const err = new Error(`Unknown RPC method: ${method}`);
      err.code = 'UNKNOWN_METHOD';
      throw err;
    }
  }
}

// --- Downloads Listener ---

chrome.downloads.onCreated.addListener((downloadItem) => {
  for (const [, waiter] of pendingDownloads.entries()) {
    if (waiter.downloadId === null) {
      waiter.downloadId = downloadItem.id;
      break;
    }
  }
});

chrome.downloads.onChanged.addListener(async (delta) => {
  if (!delta.state || delta.state.current !== 'complete') return;
  for (const [key, waiter] of pendingDownloads.entries()) {
    if (waiter.downloadId === delta.id || waiter.downloadId === null) {
      const items = await chrome.downloads.search({ id: delta.id });
      const info = items?.[0];
      if (!info) continue;
      clearTimeout(waiter.timer);
      pendingDownloads.delete(key);
      waiter.resolve({
        downloadId: info.id,
        downloadedPath: info.filename,
        filename: info.filename ? info.filename.split(/[\\/]/).pop() : waiter.filename,
        bytes: info.fileSize || info.bytesReceived || null,
        mime: info.mime || null,
      });
      break;
    }
  }
});

// --- Cloud Relay Outbound WebSocket (bridge.agentmine.org) ---

let cachedDeviceProfile = null;

async function detectDeviceProfile() {
  if (cachedDeviceProfile) return cachedDeviceProfile;
  const ua = String(globalThis.navigator?.userAgent || '');
  const uad = globalThis.navigator?.userAgentData || null;
  let plat = { os: '', arch: '' };
  try {
    if (typeof chrome?.runtime?.getPlatformInfo === 'function') {
      plat = (await chrome.runtime.getPlatformInfo()) || {};
    }
  } catch {}
  const osMap = {
    linux: 'Linux',
    android: 'Android',
    win: 'Windows',
    mac: 'macOS',
    cros: 'ChromeOS',
    openbsd: 'OpenBSD',
  };
  let os = osMap[String(plat.os || '').toLowerCase()] || '';
  if (!os) {
    if (/Android/i.test(ua)) os = 'Android';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/CrOS/i.test(ua)) os = 'ChromeOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    else os = String(uad?.platform || 'Unknown OS');
  }
  const arch = String(plat.arch || '').replace(/_/g, '-');
  const isAndroid = String(plat.os || '').toLowerCase() === 'android' || /Android/i.test(ua);
  const isMobile = isAndroid || Boolean(uad?.mobile) || /Mobile|iPhone|iPad|Quetta|Kiwi|Lemur|Mises/i.test(ua);
  const formFactor = isMobile ? 'Mobile' : 'Desktop';

  let browser = 'Chrome';
  const quetta = /Quetta\/(\d+)/i.exec(ua);
  const kiwi = /Kiwi\/(\d+)/i.exec(ua);
  const edg = /Edg(?:A|iOS)?\/(\d+)/.exec(ua);
  const fx = /Firefox\/(\d+)/.exec(ua);
  const opr = /OPR\/(\d+)/.exec(ua);
  const chr = /Chrome\/(\d+)/.exec(ua);
  if (quetta || /Quetta/i.test(ua)) browser = quetta ? `Quetta ${quetta[1]}` : 'Quetta';
  else if (kiwi || /Kiwi/i.test(ua)) browser = kiwi ? `Kiwi ${kiwi[1]}` : 'Kiwi';
  else if (/Lemur/i.test(ua)) browser = 'Lemur';
  else if (/Mises/i.test(ua)) browser = 'Mises';
  else if (edg) browser = `Edge ${edg[1]}`;
  else if (fx) browser = `Firefox ${fx[1]}`;
  else if (opr) browser = `Opera ${opr[1]}`;
  else if (chr) browser = `Chrome ${chr[1]}`;

  let deviceModel = '';
  const androidModel = /Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i.exec(ua);
  if (androidModel && androidModel[1] && !/^K$/i.test(androidModel[1].trim())) {
    deviceModel = androidModel[1].trim().slice(0, 40);
  }
  const extVersion = String(chrome?.runtime?.getManifest?.()?.version || '2.4.7');
  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {}
  const summaryParts = [
    deviceModel ? `${deviceModel} (${os})` : `${os} ${formFactor}`,
    arch ? arch : '',
    browser,
  ].filter(Boolean);
  const summary = summaryParts.join(' · ');
  const suggestedName = `${browser.split(' ')[0]} · ${deviceModel || `${os} ${formFactor}`}`.slice(0, 64);

  cachedDeviceProfile = {
    os,
    arch,
    formFactor,
    isAndroid,
    isMobile,
    browser,
    deviceModel,
    extVersion,
    timezone,
    summary,
    suggestedName,
  };
  return cachedDeviceProfile;
}

function resolveEffectiveKeepalive(deviceProfile = cachedDeviceProfile) {
  const mode = state.keepalive?.mode || 'auto';
  const pingIntervalSec = Number.isFinite(Number(state.keepalive?.pingIntervalSec))
    ? Math.max(0, Math.min(120, Math.round(Number(state.keepalive.pingIntervalSec))))
    : 25;
  const isMobile = Boolean(deviceProfile?.isMobile ?? IS_MOBILE_RUNTIME);
  const label = deviceProfile ? `${deviceProfile.os} ${deviceProfile.browser}` : (isMobile ? 'Mobile Browser' : 'Desktop Browser');

  if (mode === 'on_demand') {
    return {
      mode,
      effectiveMode: 'on_demand',
      pingIntervalSec: 0,
      reason: `Manual Low-RAM On-Demand (${label} — zero background pings)`,
    };
  }
  if (mode === 'always_on') {
    return {
      mode,
      effectiveMode: 'always_on',
      pingIntervalSec,
      reason: `Manual Always-On (${label}${pingIntervalSec > 0 ? ` · ping every ${pingIntervalSec}s` : ' · ping timer off'})`,
    };
  }
  // mode === 'auto': default mobile/Android (e.g., Quetta) to Low-RAM On-Demand so background tabs never reload!
  if (isMobile) {
    return {
      mode: 'auto',
      effectiveMode: 'on_demand',
      pingIntervalSec: 0,
      reason: `Auto: Low-RAM On-Demand on ${label} (prevents background tab reloads)`,
    };
  }
  return {
    mode: 'auto',
    effectiveMode: 'always_on',
    pingIntervalSec,
    reason: `Auto: Always-On on ${label} (ping every ${pingIntervalSec}s)`,
  };
}

function scheduleOnDemandIdleDisconnect() {
  if (cloudIdleDisconnectTimer) {
    clearTimeout(cloudIdleDisconnectTimer);
    cloudIdleDisconnectTimer = null;
  }
  const eff = resolveEffectiveKeepalive(cachedDeviceProfile);
  if (eff.effectiveMode !== 'on_demand') return;
  cloudIdleDisconnectTimer = setTimeout(() => {
    cloudIdleDisconnectTimer = null;
    const stillActive =
      Object.keys(state.activeTabs || {}).length > 0 ||
      pendingApprovals.size > 0 ||
      pendingHumanSteps.size > 0;
    if (stillActive) {
      scheduleOnDemandIdleDisconnect();
      return;
    }
    if (cloudWs) {
      swTelemetry.lastDisconnectReason = 'idle_low_ram_sleep';
      disconnectCloudRelay({ reason: 'idle_low_ram_sleep' });
    }
  }, 90_000);
}

function buildRelayWsUrl(deviceProfile = cachedDeviceProfile) {
  const origin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
  const wsOrigin = origin.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  const token = state.cloudRelay.browserToken || '';
  const name = state.cloudRelay.browserName || deviceProfile?.suggestedName || 'Browser';
  let url = `${wsOrigin}/ws/extension?token=${encodeURIComponent(token)}&browserName=${encodeURIComponent(name)}`;
  if (deviceProfile) {
    try {
      url += `&deviceMeta=${encodeURIComponent(JSON.stringify(deviceProfile))}`;
    } catch {}
  }
  return url;
}

async function applySyncedAdminPolicies(policies = {}) {
  if (!policies || typeof policies !== 'object') return;
  let changed = false;
  const incomingHosts = new Set();
  for (const [rawDomain, cfg] of Object.entries(policies)) {
    const host = normalizeDomainKey(rawDomain);
    if (!host) continue;
    const hard = isOriginBlocked(`https://${host}`);
    if (hard.blocked) continue;
    incomingHosts.add(host);
    state.allowlist[host] = {
      enabled: Boolean(cfg.enabled),
      level: Object.values(RISK_LEVELS).includes(cfg.level) ? cfg.level : RISK_LEVELS.CONFIRM,
      syncedFromAdmin: true,
      updatedAt: Date.now(),
    };
    changed = true;
  }
  for (const [host, existing] of Object.entries(state.allowlist)) {
    if (existing?.syncedFromAdmin && !incomingHosts.has(host)) {
      delete state.allowlist[host];
      changed = true;
    }
  }
  if (changed) {
    await saveState();
    broadcastPopupUpdate();
  }
}

function disconnectCloudRelay({ reason = 'user_disconnect' } = {}) {
  const wasActive = Boolean(cloudConnected || cloudWs);
  if (cloudHeartbeatTimer) {
    clearInterval(cloudHeartbeatTimer);
    cloudHeartbeatTimer = null;
  }
  if (cloudIdleDisconnectTimer) {
    clearTimeout(cloudIdleDisconnectTimer);
    cloudIdleDisconnectTimer = null;
  }
  if (cloudReconnectTimer) {
    clearTimeout(cloudReconnectTimer);
    cloudReconnectTimer = null;
  }
  cloudReconnectAttempts = 0;
  try {
    chrome.alarms?.clear(RELAY_ALARM_NAME)?.catch?.(() => {});
  } catch {
    // ignore
  }
  if (cloudWs) {
    try {
      cloudWs.close(1000, reason);
    } catch {
      // ignore
    }
    cloudWs = null;
  }
  cloudConnected = false;
  updateBadge();
  if (wasActive) broadcastPopupUpdate();
}

async function connectCloudRelay({ onDemandWake = false } = {}) {
  if (!state.cloudRelay?.enabled || !state.cloudRelay?.browserToken) {
    disconnectCloudRelay();
    return;
  }
  const deviceProfile = await detectDeviceProfile().catch(() => null);
  const effKeepalive = resolveEffectiveKeepalive(deviceProfile);
  // On mobile/Android Quetta in Low-RAM On-Demand mode, never auto-connect in background on cold boot
  if (effKeepalive.effectiveMode === 'on_demand' && !onDemandWake) {
    disconnectCloudRelay({ reason: 'on_demand_idle' });
    return;
  }
  if (cloudWs && (cloudWs.readyState === WebSocket.OPEN || cloudWs.readyState === WebSocket.CONNECTING)) {
    if (effKeepalive.effectiveMode === 'on_demand') scheduleOnDemandIdleDisconnect();
    return;
  }
  try {
    const ws = new WebSocket(buildRelayWsUrl(deviceProfile));
    cloudWs = ws;
    cloudLastError = null;
    swTelemetry.wsConnectCount += 1;

    ws.addEventListener('open', () => {
      if (cloudWs !== ws) {
        try { ws.close(1000, 'superseded'); } catch {}
        return;
      }
      cloudConnected = true;
      cloudLastError = null;
      cloudReconnectAttempts = 0;
      updateBadge();
      broadcastPopupUpdate();

      const liveKeepalive = resolveEffectiveKeepalive(deviceProfile);
      if (cloudHeartbeatTimer) {
        clearInterval(cloudHeartbeatTimer);
        cloudHeartbeatTimer = null;
      }
      if (liveKeepalive.effectiveMode === 'always_on' && liveKeepalive.pingIntervalSec > 0) {
        cloudHeartbeatTimer = setInterval(() => {
          if (cloudWs === ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send('ping');
              swTelemetry.wsPingCount += 1;
              swTelemetry.lastPingAt = new Date().toISOString();
            } catch {
              // Close handler will reconnect
            }
          }
        }, liveKeepalive.pingIntervalSec * 1000);
        try {
          chrome.alarms?.create(RELAY_ALARM_NAME, { periodInMinutes: deviceProfile?.isMobile ? 3 : 1 });
        } catch {
          // ignore
        }
      } else {
        // Low-RAM On-Demand mode: zero periodic pings, zero alarms -> MV3 worker sleeps cleanly!
        try { chrome.alarms?.clear(RELAY_ALARM_NAME)?.catch?.(() => {}); } catch {}
        scheduleOnDemandIdleDisconnect();
      }
    });

    ws.addEventListener('message', async (ev) => {
      if (cloudWs !== ws) return;
      const raw = typeof ev.data === 'string' ? ev.data : '';
      if (!raw || raw === 'pong') return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }

      if (msg.type === 'relay_ready') {
        cloudConnected = true;
        if (msg.workspaceId) state.cloudRelay.workspaceId = String(msg.workspaceId).toLowerCase();
        if (msg.workspaceName) state.cloudRelay.workspaceName = String(msg.workspaceName);
        if (msg.browserId) state.cloudRelay.browserId = msg.browserId;
        sanitizeCloudRelayState(state.cloudRelay);
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        if (msg.policies) await applySyncedAdminPolicies(msg.policies);
        updateBadge();
        broadcastPopupUpdate();
        return;
      }

      if (msg.type === 'policy_sync') {
        await applySyncedAdminPolicies(msg.policies || {});
        return;
      }

      if (msg.type === 'rpc_request' && msg.id) {
        try {
          const result = await handleRpc(msg.method, msg.params || {});
          ws.send(JSON.stringify({ type: 'rpc_response', id: msg.id, ok: true, result }));
        } catch (err) {
          ws.send(
            JSON.stringify({
              type: 'rpc_response',
              id: msg.id,
              ok: false,
              code: err?.code || 'EXTENSION_ERROR',
              error: err?.message || String(err),
            })
          );
        }
      }
    });

    ws.addEventListener('close', (ev) => {
      // CRITICAL: Ignore async close events from a superseded/stale socket so it NEVER
      // clobbers a newer open socket or starts an infinite 10-second reconnect ping-pong loop!
      if (cloudWs !== ws) return;
      const wasConnected = cloudConnected;
      if (cloudHeartbeatTimer) {
        clearInterval(cloudHeartbeatTimer);
        cloudHeartbeatTimer = null;
      }
      cloudWs = null;
      cloudConnected = false;
      const replaced = ev?.reason === 'replaced_by_new_connection';
      swTelemetry.lastDisconnectReason = ev?.reason || `code_${ev?.code || 0}`;
      if (replaced) {
        cloudLastError = 'Another browser or extension instance is using this same browser key.';
      }
      updateBadge();
      if (wasConnected || replaced) broadcastPopupUpdate();
      const eff = resolveEffectiveKeepalive(cachedDeviceProfile);
      if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken && eff.effectiveMode === 'always_on') {
        if (cloudReconnectTimer) clearTimeout(cloudReconnectTimer);
        const delayMs = replaced
          ? 120_000
          : Math.min(60_000, 8_000 * Math.pow(2, Math.min(cloudReconnectAttempts, 3)));
        cloudReconnectAttempts += 1;
        swTelemetry.wsReconnectCount += 1;
        cloudReconnectTimer = setTimeout(() => {
          cloudReconnectTimer = null;
          connectCloudRelay();
        }, delayMs);
      }
    });

    ws.addEventListener('error', () => {
      if (cloudWs !== ws) return;
      const nextErr = 'Could not connect to Cloud Relay.';
      recordSwError('cloud_ws', nextErr);
      if (cloudLastError !== nextErr) {
        cloudLastError = nextErr;
        broadcastPopupUpdate();
      }
    });
  } catch (err) {
    cloudConnected = false;
    cloudLastError = err?.message || 'Error connecting to Cloud Relay.';
    recordSwError('cloud_connect', err);
    broadcastPopupUpdate();
  }
}

chrome.alarms?.onAlarm.addListener(async (alarm) => {
  if (alarm?.name !== RELAY_ALARM_NAME) return;
  // Avoid redundant storage reads when service worker is already warm in memory
  if (!state.cloudRelay?.browserToken) {
    await loadState();
  }
  const eff = resolveEffectiveKeepalive(cachedDeviceProfile);
  if (!state.cloudRelay?.enabled || !state.cloudRelay?.browserToken || eff.effectiveMode !== 'always_on') {
    chrome.alarms?.clear(RELAY_ALARM_NAME)?.catch?.(() => {});
    return;
  }
  if (cloudWs && cloudWs.readyState === WebSocket.OPEN) {
    try {
      cloudWs.send('ping');
      swTelemetry.wsPingCount += 1;
      swTelemetry.lastPingAt = new Date().toISOString();
    } catch {
      connectCloudRelay();
    }
  } else {
    connectCloudRelay();
  }
});

// --- Native Messaging Connection (Local Mode) ---

function connectNativeHost({ manual = false } = {}) {
  if (nativePort) return;
  if (!manual && (IS_MOBILE_RUNTIME || nativeHostUnavailable)) return;
  if (manual) {
    nativeHostUnavailable = false;
    nativeRetryCount = 0;
  }
  try {
    const port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    nativePort = port;
    let hostConfirmedReady = false;

    port.onMessage.addListener(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'host_ready') {
        hostConfirmedReady = true;
        nativeConnected = true;
        nativeLastError = null;
        nativeHostUnavailable = false;
        nativeRetryCount = 0;
        broadcastPopupUpdate();
        return;
      }
      if (msg.type === 'request' && msg.id) {
        try {
          const result = await handleRpc(msg.method, msg.params || {});
          port.postMessage({ type: 'response', id: msg.id, ok: true, result });
        } catch (err) {
          port.postMessage({
            type: 'response',
            id: msg.id,
            ok: false,
            code: err?.code || 'EXTENSION_ERROR',
            error: err?.message || String(err),
          });
        }
      }
    });

    port.onDisconnect.addListener(() => {
      const errMsg = chrome.runtime.lastError?.message || 'Native Host disconnected.';
      const wasConnected = nativeConnected;
      const prevErr = nativeLastError;
      nativePort = null;
      nativeConnected = false;
      nativeLastError = errMsg;
      if (wasConnected || prevErr !== errMsg) {
        broadcastPopupUpdate();
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      // On mobile browsers or when no desktop Native Host is installed, stop retrying
      // so the MV3 service worker and background UI tabs do not wake up every 15 seconds.
      const permanentlyMissing =
        IS_MOBILE_RUNTIME ||
        /not found|not supported|not available|forbidden|disabled/i.test(errMsg);
      if (permanentlyMissing) {
        nativeHostUnavailable = true;
        return;
      }
      // On desktop where a host exists, retry with capped backoff (max 3 attempts unless previously ready).
      if (!hostConfirmedReady && nativeRetryCount >= 3) {
        nativeHostUnavailable = true;
        return;
      }
      const delayMs = Math.min(60_000, 15_000 * Math.pow(2, Math.min(nativeRetryCount, 2)));
      nativeRetryCount += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectNativeHost();
      }, delayMs);
    });

    port.postMessage({
      type: 'extension_ready',
      version: chrome.runtime.getManifest().version,
    });
  } catch (err) {
    nativePort = null;
    nativeConnected = false;
    const errMsg = err?.message || 'Could not connect to Native Host.';
    if (IS_MOBILE_RUNTIME || /not found|not supported|not available/i.test(errMsg)) {
      nativeHostUnavailable = true;
    }
    if (nativeLastError !== errMsg) {
      nativeLastError = errMsg;
      broadcastPopupUpdate();
    }
  }
}

// --- Popup, Side Panel & Content Script UI Messages ---

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    await loadState();
    switch (msg?.type) {
      case 'abb_get_state': {
        pruneExpiredLocks();
        const [rawActiveTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        let activeTab = rawActiveTab || null;
        let isLastWebTab = false;
        if (!activeTab?.url || !/^https?:\/\//i.test(activeTab.url)) {
          const allTabs = await chrome.tabs.query({});
          const webTabs = allTabs
            .filter((t) => t?.url && /^https?:\/\//i.test(t.url))
            .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
          if (webTabs.length > 0) {
            activeTab = webTabs[0];
            isLastWebTab = true;
          }
        }
        const currentPolicy = activeTab?.url
          ? evaluateDomainPolicy(activeTab.url, state.allowlist)
          : null;
        const extensionVersion = chrome.runtime.getManifest()?.version || 'dev';
        let tabScriptVersion = null;
        if (activeTab?.id && activeTab?.url && /^https?:\/\//i.test(activeTab.url)) {
          try {
            const vRes = await chrome.tabs.sendMessage(activeTab.id, { type: 'abb_get_version' });
            tabScriptVersion = vRes?.version || null;
          } catch {
            tabScriptVersion = null;
          }
        }
        const deviceProfile = await detectDeviceProfile().catch(() => null);
        const effKeepalive = resolveEffectiveKeepalive(deviceProfile);
        sendResponse({
          ok: true,
          state: {
            extensionVersion,
            allowlist: state.allowlist,
            globalPaused: state.globalPaused,
            localOnlyMode: Boolean(state.localOnlyMode),
            keepalive: effKeepalive,
            platform: deviceProfile,
            telemetry: {
              ...swTelemetry,
              activeTabsCount: Object.keys(state.activeTabs || {}).length,
              cloudConnected,
            },
            activeTabs: state.activeTabs,
            tabLocks: Object.fromEntries(tabLocks.entries()),
            nativeConnected,
            nativeLastError,
            cloudConnected,
            cloudConnecting: Boolean(cloudWs && cloudWs.readyState === WebSocket.CONNECTING),
            cloudLastError,
            account: {
              authenticated: Boolean(state.account?.sessionToken),
              sessionToken: state.account?.sessionToken || '',
              user: state.account?.user || null,
              workspaces: state.account?.workspaces || [],
            },
            cloudRelay: {
              enabled: Boolean(state.cloudRelay.enabled),
              relayOrigin: state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN,
              workspaceId: state.cloudRelay.workspaceId || '',
              workspaceName: state.cloudRelay.workspaceName || '',
              browserId: state.cloudRelay.browserId || '',
              browserName: state.cloudRelay.browserName || 'My Browser',
              hasBrowserToken: Boolean(state.cloudRelay.browserToken),
              ownerToken: state.cloudRelay.ownerToken || '',
              defaultAgentToken: state.cloudRelay.defaultAgentToken || '',
            },
            savedWorkspaces: (state.savedWorkspaces || []).map((w) => ({
              workspaceId: w.workspaceId,
              workspaceName: w.workspaceName || 'Cloud Workspace',
              relayOrigin: w.relayOrigin || DEFAULT_RELAY_ORIGIN,
              browserId: w.browserId || '',
              browserName: w.browserName || 'My Browser',
              hasOwnerToken: Boolean(w.ownerToken),
              active: Boolean(state.cloudRelay.enabled && state.cloudRelay.workspaceId === w.workspaceId),
            })),
            connectedApps: (state.connectedApps || []).slice(0, 50),
            auditLog: state.auditLog.slice(0, 30),
            hostName: NATIVE_HOST_NAME,
            pendingApprovals: [...pendingApprovals.values()].map((e) => e.item),
            pendingHumanSteps: [...pendingHumanSteps.values()].map((e) => e.item),
            currentTab: activeTab
              ? {
                  tabId: activeTab.id,
                  windowId: activeTab.windowId,
                  url: activeTab.url || '',
                  title: activeTab.title || '',
                  isLastWebTab,
                  scriptVersion: tabScriptVersion,
                  policy: currentPolicy,
                }
              : null,
          },
        });
        return;
      }

      case 'abb_set_domain': {
        const host = normalizeDomainKey(msg.domain);
        if (!host) {
          sendResponse({ ok: false, error: 'Invalid domain.' });
          return;
        }
        const hard = isOriginBlocked(`https://${host}`);
        if (hard.blocked) {
          sendResponse({ ok: false, error: hard.reason });
          return;
        }
        const prev = state.allowlist[host] || { enabled: false, level: RISK_LEVELS.CONFIRM };
        const nextEnabled = msg.enabled !== undefined ? Boolean(msg.enabled) : prev.enabled;
        const nextLevel = Object.values(RISK_LEVELS).includes(msg.level) ? msg.level : prev.level;
        state.allowlist[host] = {
          ...prev,
          enabled: nextEnabled,
          level: nextLevel,
          updatedAt: Date.now(),
        };
        await saveState();
        syncPoliciesToCloud({ [host]: { enabled: nextEnabled, level: nextLevel } });
        broadcastPopupUpdate();
        sendResponse({ ok: true, host, entry: state.allowlist[host] });
        return;
      }

      case 'abb_remove_domain': {
        const host = normalizeDomainKey(msg.domain);
        if (host) {
          delete state.allowlist[host];
          await saveState();
          syncPoliciesToCloud({ [host]: { remove: true } });
          broadcastPopupUpdate();
        }
        sendResponse({ ok: true });
        return;
      }

      case 'abb_bulk_domains': {
        const action = String(msg.action || '').toLowerCase();
        const rawList = Array.isArray(msg.domains) ? msg.domains : [];
        const updatedHosts = [];
        for (const raw of rawList) {
          const host = normalizeDomainKey(raw);
          if (!host) continue;
          if (action === 'delete') {
            if (state.allowlist[host]) {
              delete state.allowlist[host];
              updatedHosts.push(host);
            }
          } else if (action === 'set_level' && Object.values(RISK_LEVELS).includes(msg.level)) {
            const hard = isOriginBlocked(`https://${host}`);
            if (hard.blocked) continue;
            state.allowlist[host] = {
              enabled: msg.level !== RISK_LEVELS.BLOCKED,
              level: msg.level,
              updatedAt: Date.now(),
            };
            updatedHosts.push(host);
          }
        }
        if (updatedHosts.length > 0) {
          await saveState();
          broadcastPopupUpdate();
          // Also sync bulk change to Cloud Workspace policies if this browser owns the workspace
          const ownerToken = String(state.cloudRelay.ownerToken || '').trim();
          const wsId = String(state.cloudRelay.workspaceId || '').trim();
          if (ownerToken && wsId && extractTokenWorkspaceId(ownerToken, 'usr') === wsId) {
            const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
            const policies = {};
            for (const h of updatedHosts) {
              policies[h] = action === 'delete'
                ? { remove: true }
                : { enabled: msg.level !== RISK_LEVELS.BLOCKED, level: msg.level };
            }
            fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/policies`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${ownerToken}`,
              },
              body: JSON.stringify({ policies }),
            }).catch(() => {});
          }
        }
        sendResponse({ ok: true, count: updatedHosts.length, hosts: updatedHosts });
        return;
      }

      case 'abb_set_global_pause':
      case 'abb_set_global_paused': {
        state.globalPaused = Boolean(msg.paused);
        await saveState();
        for (const tid of Object.keys(state.activeTabs)) {
          state.activeTabs[tid].status = state.globalPaused ? 'paused' : 'active';
          syncTabOverlay(Number(tid));
        }
        updateBadge();
        broadcastPopupUpdate();
        sendResponse({ ok: true, globalPaused: state.globalPaused });
        return;
      }

      case 'abb_get_telemetry': {
        const deviceProfile = await detectDeviceProfile().catch(() => null);
        sendResponse({
          ok: true,
          telemetry: {
            ...swTelemetry,
            activeTabsCount: Object.keys(state.activeTabs || {}).length,
            cloudConnected,
            nativeConnected,
            platform: deviceProfile,
            keepalive: resolveEffectiveKeepalive(deviceProfile),
          },
        });
        return;
      }

      case 'abb_set_keepalive': {
        const nextMode = ['auto', 'on_demand', 'always_on'].includes(msg.mode) ? msg.mode : state.keepalive.mode;
        const nextSec = msg.pingIntervalSec !== undefined
          ? Math.max(0, Math.min(120, Math.round(Number(msg.pingIntervalSec) || 0)))
          : state.keepalive.pingIntervalSec;
        state.keepalive = { mode: nextMode, pingIntervalSec: nextSec };
        await saveState();
        const deviceProfile = await detectDeviceProfile().catch(() => null);
        const eff = resolveEffectiveKeepalive(deviceProfile);
        if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken) {
          disconnectCloudRelay({ reason: 'keepalive_changed' });
          if (eff.effectiveMode === 'always_on' || msg.wakeNow === true) {
            await connectCloudRelay({ onDemandWake: true });
          }
        }
        broadcastPopupUpdate();
        sendResponse({ ok: true, keepalive: eff });
        return;
      }

      case 'abb_wake_relay': {
        if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken) {
          await connectCloudRelay({ onDemandWake: true });
        }
        sendResponse({ ok: true, cloudConnected });
        return;
      }

      case 'abb_stop_all': {
        state.globalPaused = true;
        tabLocks.clear();
        await saveState();
        for (const [id] of pendingApprovals.entries()) {
          resolveApproval(id, false, 'Detenido por el usuario.');
        }
        for (const [id] of pendingHumanSteps.entries()) {
          resolveHumanStep(id, false, 'Detenido por el usuario.');
        }
        for (const tid of Object.keys(state.activeTabs)) {
          clearTabActive(Number(tid));
        }
        updateBadge();
        broadcastPopupUpdate();
        sendResponse({ ok: true });
        return;
      }

      case 'abb_set_execution_override': {
        const tabId = msg.tabId ?? sender?.tab?.id ?? null;
        const patch = {
          readOnly: typeof msg.readOnly === 'boolean' ? msg.readOnly : executionOverrides.global.readOnly,
          preferredLayer: msg.preferredLayer !== undefined ? msg.preferredLayer || null : executionOverrides.global.preferredLayer,
          preferredKeyId: msg.preferredKeyId !== undefined ? msg.preferredKeyId || null : executionOverrides.global.preferredKeyId,
          engineLabel: msg.engineLabel || (msg.preferredLayer === 'L2' ? 'L2 Decision' : msg.preferredLayer === 'L1' ? 'L1 Script' : msg.preferredLayer === 'L3' ? 'L3 LLM' : ''),
          stepMs: Number(msg.stepMs || 0),
        };
        if (tabId) {
          executionOverrides.byTab.set(tabId, patch);
          syncTabOverlay(tabId);
        } else {
          executionOverrides.global = patch;
          for (const tid of Object.keys(state.activeTabs)) {
            executionOverrides.byTab.set(Number(tid), patch);
            syncTabOverlay(Number(tid));
          }
        }
        // Notify open popup / Side Panel UI so controls stay 100% in sync
        chrome.runtime
          .sendMessage({
            type: 'abb_execution_override_changed',
            tabId,
            ...patch,
            saveForFuture: Boolean(msg.saveForFuture),
          })
          .catch(() => {});
        sendResponse({ ok: true, override: patch });
        return;
      }

      case 'abb_rpc_local': {
        const extOrigin = chrome.runtime.getURL('');
        if (sender.id !== chrome.runtime.id || !String(sender.url || '').startsWith(extOrigin)) {
          sendResponse({ ok: false, error: 'Unauthorized caller' });
          return;
        }
        try {
          const result = await handleRpc(String(msg.method || ''), msg.params || {});
          sendResponse({ ok: true, ...result });
        } catch (err) {
          recordSwError(`rpc:${msg.method}`, err);
          sendResponse({ ok: false, code: err?.code || 'ERROR', error: err?.message || String(err) });
        }
        return;
      }

      case 'abb_tab_pause': {
        const tabId = msg.tabId ?? sender?.tab?.id;
        if (tabId) {
          const cur = state.activeTabs[tabId];
          const nextPaused = cur ? cur.status !== 'paused' : true;
          state.activeTabs[tabId] = {
            status: nextPaused ? 'paused' : 'active',
            actionLabel: nextPaused ? 'Paused by user' : 'Agent resumed',
            updatedAt: Date.now(),
          };
          updateBadge();
          syncTabOverlay(tabId);
          broadcastPopupUpdate();
        }
        sendResponse({ ok: true });
        return;
      }

      case 'abb_tab_stop': {
        const tabId = msg.tabId ?? sender?.tab?.id;
        if (tabId) {
          for (const [id, entry] of pendingApprovals.entries()) {
            if (entry.item.tabId === tabId) resolveApproval(id, false, 'Stopped from tab.');
          }
          for (const [id, entry] of pendingHumanSteps.entries()) {
            if (entry.item.tabId === tabId) resolveHumanStep(id, false, 'Stopped from tab.');
          }
          clearTabActive(tabId);
        }
        sendResponse({ ok: true });
        return;
      }

      case 'abb_resolve_approval': {
        const ok = resolveApproval(msg.approvalId, Boolean(msg.approved), msg.reason);
        sendResponse({ ok });
        return;
      }

      case 'abb_resolve_human_step': {
        const ok = resolveHumanStep(msg.stepId, Boolean(msg.resumed), msg.reason);
        sendResponse({ ok });
        return;
      }

      case 'abb_media_progress': {
        const pid = String(msg.progressId || '').trim();
        const rawPct = Number(msg.percent);
        const statusText = String(msg.statusText || '').trim().slice(0, 120);
        const entry = pid ? activeMediaProgress.get(pid) : null;
        if (entry && (!sender?.tab?.id || sender.tab.id === entry.tabId) && Number.isFinite(rawPct)) {
          const clamped = Math.max(0, Math.min(100, Math.round(rawPct)));
          entry.lastPct = clamped;
          setTabActive(entry.tabId, `Google Flow: ${clamped}%`, entry.principal);
          const headers = { 'Content-Type': 'application/json' };
          if (entry.progressToken) {
            headers.Authorization = `Bearer ${entry.progressToken}`;
          }
          fetch(entry.progressUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              percent: clamped,
              status_text: statusText || `${clamped}%`,
              source: 'google_flow',
              tab_id: entry.tabId,
            }),
          }).catch(() => {});
        }
        sendResponse({ ok: true });
        return;
      }

      case 'abb_focus_tab': {
        if (msg.tabId) {
          const t = await chrome.tabs.get(msg.tabId);
          if (t.windowId) await chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
          await chrome.tabs.update(t.id, { active: true }).catch(() => {});
        }
        sendResponse({ ok: true });
        return;
      }

      case 'abb_reconnect_native': {
        if (nativePort) {
          try {
            nativePort.disconnect();
          } catch {
            // ignore
          }
          nativePort = null;
        }
        connectNativeHost({ manual: true });
        if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken) {
          disconnectCloudRelay();
          connectCloudRelay();
        }
        sendResponse({ ok: true, nativeConnected, nativeLastError, cloudConnected, cloudLastError });
        return;
      }

      case 'abb_cloud_create_workspace': {
        const relayOrigin = String(msg.relayOrigin || state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        const reqHeaders = { 'Content-Type': 'application/json' };
        if (state.account?.sessionToken) {
          reqHeaders.Authorization = `Bearer ${state.account.sessionToken}`;
        }
        const res = await fetch(`${relayOrigin}/api/v1/workspaces`, {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({
            name: msg.workspaceName || 'My Browser Workspace',
            ownerName: msg.ownerName || state.account?.user?.name || 'Workspace Admin',
            browserName: msg.browserName || 'Chrome Browser',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          sendResponse({ ok: false, error: data?.error || `HTTP ${res.status}` });
          return;
        }
        state.localOnlyMode = false;
        state.cloudRelay = {
          enabled: true,
          relayOrigin,
          workspaceId: data.workspace.id,
          workspaceName: data.workspace.name,
          browserId: data.browser.id,
          browserName: data.browser.name,
          browserToken: data.browser.token,
          ownerToken: data.owner.token,
          defaultAgentToken: data.defaultAgent.token,
        };
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });
        sendResponse({ ok: true, created: data });
        return;
      }

      case 'abb_cloud_connect': {
        const relayOrigin = String(msg.relayOrigin || state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        const rawToken = String(msg.browserToken || '').trim();
        const browserName = String(msg.browserName || state.cloudRelay.browserName || 'Browser').slice(0, 80);

        if (rawToken.startsWith('abb_usr_')) {
          const wsId = extractTokenWorkspaceId(rawToken, 'usr');
          if (!wsId) {
            sendResponse({ ok: false, error: 'Invalid Owner/Admin Key format (expected abb_usr_ws_...).' });
            return;
          }
          const brRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/browsers`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${rawToken}`,
            },
            body: JSON.stringify({ name: browserName }),
          });
          const brData = await brRes.json().catch(() => ({}));
          if (!brRes.ok || !brData?.ok || !brData?.browser?.token) {
            sendResponse({ ok: false, error: brData?.error || `Could not link browser to workspace (HTTP ${brRes.status}).` });
            return;
          }
          let workspaceName = '';
          try {
            const ovRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/overview`, {
              headers: { Authorization: `Bearer ${rawToken}` },
            });
            const ovData = await ovRes.json().catch(() => ({}));
            if (ovRes.ok && ovData?.workspace?.name) workspaceName = ovData.workspace.name;
          } catch {}
          state.localOnlyMode = false;
          state.cloudRelay = {
            enabled: true,
            relayOrigin,
            workspaceId: wsId,
            workspaceName,
            browserId: brData.browser.id || '',
            browserName: brData.browser.name || browserName,
            browserToken: brData.browser.token,
            ownerToken: rawToken,
            defaultAgentToken: '',
          };
          sanitizeCloudRelayState(state.cloudRelay);
          upsertSavedWorkspace(state.cloudRelay);
          await saveState();
          disconnectCloudRelay();
          connectCloudRelay();
          broadcastPopupUpdate();
          sendResponse({ ok: true, workspaceId: wsId });
          return;
        }

        const wsId = extractTokenWorkspaceId(rawToken, 'ext');
        if (!wsId) {
          sendResponse({ ok: false, error: 'Invalid key. Paste a Browser Key (abb_ext_...) or Owner/Admin Key (abb_usr_...).' });
          return;
        }
        const savedMatch = (state.savedWorkspaces || []).find((w) => w.workspaceId === wsId);
        const sameWorkspace = state.cloudRelay.workspaceId === wsId;
        state.localOnlyMode = false;
        state.cloudRelay = {
          enabled: true,
          relayOrigin,
          workspaceId: wsId,
          workspaceName: sameWorkspace ? state.cloudRelay.workspaceName || '' : (savedMatch?.workspaceName || ''),
          browserId: sameWorkspace ? state.cloudRelay.browserId || '' : (savedMatch?.browserId || ''),
          browserName,
          browserToken: rawToken,
          ownerToken: sameWorkspace ? state.cloudRelay.ownerToken || '' : (savedMatch?.ownerToken || ''),
          defaultAgentToken: sameWorkspace ? state.cloudRelay.defaultAgentToken || '' : (savedMatch?.defaultAgentToken || ''),
        };
        sanitizeCloudRelayState(state.cloudRelay);
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });
        broadcastPopupUpdate();
        sendResponse({ ok: true, workspaceId: wsId });
        return;
      }

      case 'abb_cloud_set_owner_token': {
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        const ownerToken = String(msg.ownerToken || '').trim();
        const ownerWs = extractTokenWorkspaceId(ownerToken, 'usr');
        if (!ownerWs) {
          sendResponse({ ok: false, error: 'Invalid Owner/Admin Key format (expected abb_usr_ws_...).' });
          return;
        }
        const currentWs = state.cloudRelay.workspaceId || extractTokenWorkspaceId(state.cloudRelay.browserToken, 'ext');
        if (currentWs && ownerWs !== currentWs) {
          sendResponse({
            ok: false,
            error: `That key belongs to workspace ${ownerWs}, but this browser is connected to ${currentWs}.`,
          });
          return;
        }
        const res = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(ownerWs)}/overview`, {
          headers: { Authorization: `Bearer ${ownerToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.ok === false) {
          sendResponse({ ok: false, error: data?.error || `Could not verify Owner/Admin Key (HTTP ${res.status}).` });
          return;
        }
        state.cloudRelay.workspaceId = ownerWs;
        state.cloudRelay.ownerToken = ownerToken;
        if (data?.workspace?.name) state.cloudRelay.workspaceName = data.workspace.name;
        sanitizeCloudRelayState(state.cloudRelay);
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        broadcastPopupUpdate();
        sendResponse({ ok: true, overview: data });
        return;
      }

      case 'abb_cloud_switch_workspace': {
        const targetId = String(msg.workspaceId || '').trim().toLowerCase();
        const entry = (state.savedWorkspaces || []).find((w) => w.workspaceId === targetId);
        if (!entry || !entry.browserToken) {
          sendResponse({ ok: false, error: 'Saved workspace not found.' });
          return;
        }
        state.localOnlyMode = false;
        state.cloudRelay = {
          enabled: true,
          relayOrigin: entry.relayOrigin || DEFAULT_RELAY_ORIGIN,
          workspaceId: entry.workspaceId,
          workspaceName: entry.workspaceName || 'Cloud Workspace',
          browserId: entry.browserId || '',
          browserName: entry.browserName || state.cloudRelay.browserName || 'My Browser',
          browserToken: entry.browserToken,
          ownerToken: entry.ownerToken || '',
          defaultAgentToken: entry.defaultAgentToken || '',
        };
        sanitizeCloudRelayState(state.cloudRelay);
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });
        broadcastPopupUpdate();
        sendResponse({ ok: true, workspaceId: entry.workspaceId });
        return;
      }

      case 'abb_cloud_forget_workspace': {
        const targetId = String(msg.workspaceId || '').trim().toLowerCase();
        state.savedWorkspaces = (state.savedWorkspaces || []).filter((w) => w.workspaceId !== targetId);
        if (state.cloudRelay.workspaceId === targetId) {
          state.cloudRelay = {
            enabled: false,
            relayOrigin: state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN,
            workspaceId: '',
            workspaceName: '',
            browserId: '',
            browserName: state.cloudRelay.browserName || 'My Browser',
            browserToken: '',
            ownerToken: '',
            defaultAgentToken: '',
          };
          disconnectCloudRelay();
        }
        await saveState();
        broadcastPopupUpdate();
        sendResponse({ ok: true });
        return;
      }

      case 'abb_cloud_disconnect': {
        const prevWs = state.cloudRelay.workspaceId;
        if (msg.forget === true && prevWs) {
          state.savedWorkspaces = (state.savedWorkspaces || []).filter((w) => w.workspaceId !== prevWs);
        } else if (prevWs && state.cloudRelay.browserToken) {
          upsertSavedWorkspace(state.cloudRelay);
        }
        state.localOnlyMode = false;
        state.cloudRelay = {
          enabled: false,
          relayOrigin: state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN,
          workspaceId: '',
          workspaceName: '',
          browserId: '',
          browserName: state.cloudRelay.browserName || 'My Browser',
          browserToken: '',
          ownerToken: '',
          defaultAgentToken: '',
        };
        cloudLastError = null;
        await saveState();
        disconnectCloudRelay();
        broadcastPopupUpdate();
        sendResponse({ ok: true });
        return;
      }

      case 'abb_grant_app_access': {
        const relayOrigin = String(msg.relayOrigin || state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(relayOrigin)) {
          sendResponse({ ok: false, error: 'Invalid relayOrigin (must be https://).' });
          return;
        }
        const rawDomains = Array.isArray(msg.allowDomains) ? msg.allowDomains : [];
        const allowedDomains = [];
        for (const rawDom of rawDomains) {
          const host = normalizeDomainKey(rawDom);
          if (!host) continue;
          const hard = isOriginBlocked(`https://${host}`);
          if (hard.blocked) {
            sendResponse({ ok: false, error: `Domain permanently blocked: ${host}` });
            return;
          }
          allowedDomains.push(host);
        }
        if (allowedDomains.length === 0) {
          sendResponse({ ok: false, error: 'App must request at least one valid domain.' });
          return;
        }

        const appName = String(msg.appName || msg.requesterOrigin || 'External App').slice(0, 60);
        const requesterOrigin = String(msg.requesterOrigin || '').trim();
        const reqHost = (() => {
          try {
            return new URL(requesterOrigin).hostname;
          } catch {
            return requesterOrigin || 'app';
          }
        })();
        const requestedRole = ['analyst', 'drafter', 'operator', 'publisher'].includes(String(msg.role || '').toLowerCase())
          ? String(msg.role).toLowerCase()
          : 'operator';

        // 1. Ensure this browser owns a single personal workspace (auto-created silently on first grant; never overwrites an existing owner workspace!)
        let ownerToken = String(state.cloudRelay.ownerToken || '').trim();
        let ownerWsMatch = /^abb_usr_(ws_[a-f0-9]+)_/i.exec(ownerToken);
        let workspaceId = ownerWsMatch ? ownerWsMatch[1].toLowerCase() : '';
        let browserToken = String(state.cloudRelay.browserToken || '').trim();
        let browserWsMatch = /^abb_ext_(ws_[a-f0-9]+)_/i.exec(browserToken);
        const browserName = String(msg.browserName || state.cloudRelay.browserName || 'My Browser').slice(0, 80);

        if (!ownerToken || !workspaceId) {
          const createRes = await fetch(`${relayOrigin}/api/v1/workspaces`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'My Browser (Personal)',
              ownerName: 'Browser Owner',
              browserName,
            }),
          });
          const created = await createRes.json().catch(() => ({}));
          if (!createRes.ok || !created?.ok) {
            sendResponse({ ok: false, error: created?.error || `Could not initialize your browser on Cloud Relay (HTTP ${createRes.status}).` });
            return;
          }
          workspaceId = created.workspace.id;
          ownerToken = created.owner.token;
          browserToken = created.browser.token;
          state.cloudRelay = {
            enabled: true,
            relayOrigin,
            workspaceId,
            workspaceName: created.workspace.name,
            browserId: created.browser.id,
            browserName: created.browser.name,
            browserToken,
            ownerToken,
            defaultAgentToken: created.defaultAgent?.token || '',
          };
        } else {
          // Owner workspace already exists! Make sure THIS browser's token belongs to the owner's workspace
          if (!browserToken || !browserWsMatch || browserWsMatch[1].toLowerCase() !== workspaceId) {
            const brRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/browsers`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${ownerToken}`,
              },
              body: JSON.stringify({ name: browserName }),
            });
            const brData = await brRes.json().catch(() => ({}));
            if (!brRes.ok || !brData?.ok || !brData?.browser?.token) {
              sendResponse({ ok: false, error: brData?.error || `Could not link browser to workspace (HTTP ${brRes.status}).` });
              return;
            }
            browserToken = brData.browser.token;
            state.cloudRelay.browserId = brData.browser.id;
            state.cloudRelay.browserName = brData.browser.name || browserName;
            state.cloudRelay.browserToken = browserToken;
          }
          state.cloudRelay.enabled = true;
          state.cloudRelay.relayOrigin = relayOrigin;
          state.cloudRelay.workspaceId = workspaceId;
        }

        // 2. Allowlist requested domains locally AND sync domain policies to the user's own workspace
        for (const host of allowedDomains) {
          state.allowlist[host] = {
            enabled: true,
            level: RISK_LEVELS.AUTONOMOUS,
            addedBy: appName,
            updatedAt: Date.now(),
          };
          await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/policies/${encodeURIComponent(host)}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${ownerToken}`,
            },
            body: JSON.stringify({ enabled: true, level: 'autonomous' }),
          }).catch(() => {});
        }

        // 3. If this exact app origin was already connected earlier, revoke its previous agent to avoid duplicate clutter
        const existingApp = (state.connectedApps || []).find(
          (a) => a.origin === requesterOrigin && a.workspaceId === workspaceId
        );
        if (existingApp?.id) {
          await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/agents/${encodeURIComponent(existingApp.id)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${ownerToken}` },
          }).catch(() => {});
        }

        // 4. Mint a scoped App Agent inside the user's OWN workspace (visible & revocable in Popup + Admin Console!)
        const agentRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(workspaceId)}/agents`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          body: JSON.stringify({
            name: `${appName} (${reqHost})`.slice(0, 72),
            role: requestedRole,
            allowedDomains,
          }),
        });
        const agentData = await agentRes.json().catch(() => ({}));
        if (!agentRes.ok || !agentData?.ok || !agentData?.agent?.token) {
          sendResponse({ ok: false, error: agentData?.error || `Could not authorize agent for ${appName} (HTTP ${agentRes.status}).` });
          return;
        }

        const appEntry = {
          id: agentData.agent.id,
          appName,
          origin: requesterOrigin,
          domains: allowedDomains,
          role: requestedRole,
          workspaceId,
          connectedAt: new Date().toISOString(),
        };
        state.connectedApps = [
          appEntry,
          ...(state.connectedApps || []).filter((a) => a.origin !== requesterOrigin || a.workspaceId !== workspaceId),
        ].slice(0, 50);

        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });

        let openedTabId = null;
        const openUrl = String(msg.openUrl || '').trim();
        if (openUrl && /^https?:\/\//i.test(openUrl)) {
          const openHost = normalizeDomainKey(openUrl);
          if (openHost && allowedDomains.includes(openHost)) {
            const existingTabs = await chrome.tabs.query({});
            const match = existingTabs.find(
              (t) => t.url && normalizeDomainKey(t.url) === openHost
            );
            if (match) {
              openedTabId = match.id;
              if (msg.openActive) {
                await chrome.tabs.update(match.id, { active: true }).catch(() => {});
              }
            } else {
              const createdTab = await chrome.tabs.create({ url: openUrl, active: Boolean(msg.openActive) });
              openedTabId = createdTab?.id ?? null;
            }
          }
        }

        recordLocalAudit({
          principal: { agentId: agentData.agent.id, name: appName, role: requestedRole, source: 'browser_owned_grant' },
          method: 'app_access_granted',
          tabId: openedTabId,
          domain: allowedDomains.join(','),
          status: 'ok',
          detail: `App authorized in personal workspace ${workspaceId}`,
        });
        broadcastPopupUpdate();
        sendResponse({
          ok: true,
          agentToken: agentData.agent.token,
          agentId: agentData.agent.id,
          workspaceId,
          relayOrigin,
          browserId: state.cloudRelay.browserId || '',
          browserName: state.cloudRelay.browserName || browserName,
          allowedDomains,
          openedTabId,
        });
        return;
      }

      case 'abb_revoke_connected_app': {
        const appId = String(msg.appId || '').trim();
        const entry = (state.connectedApps || []).find((a) => a.id === appId);
        const ownerToken = String(state.cloudRelay.ownerToken || '').trim();
        const wsId = entry?.workspaceId || state.cloudRelay.workspaceId || '';
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');

        if (appId && ownerToken && wsId) {
          await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/agents/${encodeURIComponent(appId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${ownerToken}` },
          }).catch(() => {});
        }
        state.connectedApps = (state.connectedApps || []).filter((a) => a.id !== appId);
        const removedDomains = [];
        if (msg.removeDomains === true && Array.isArray(entry?.domains)) {
          const policyPatch = {};
          for (const d of entry.domains) {
            const host = normalizeDomainKey(d);
            if (host && state.allowlist[host]) {
              delete state.allowlist[host];
              removedDomains.push(host);
              policyPatch[host] = { remove: true };
            }
          }
          if (removedDomains.length > 0) syncPoliciesToCloud(policyPatch);
        }
        await saveState();
        recordLocalAudit({
          principal: { agentId: 'user-popup', name: 'Owner', role: 'owner', source: 'popup' },
          method: 'app_access_revoked',
          domain: entry?.origin || '',
          status: 'ok',
          detail: `Revoked access for ${entry?.appName || appId}${removedDomains.length ? ` (+ removed ${removedDomains.length} site(s))` : ''}`,
        });
        broadcastPopupUpdate();
        sendResponse({ ok: true, removedDomains });
        return;
      }

      case 'abb_approve_app_pairing': {
        const relayOrigin = String(msg.relayOrigin || state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(relayOrigin)) {
          sendResponse({ ok: false, error: 'Invalid relayOrigin (must be https://).' });
          return;
        }
        const browserToken = String(msg.browserToken || '').trim();
        const nextWsId = extractTokenWorkspaceId(browserToken, 'ext');
        if (!nextWsId) {
          sendResponse({ ok: false, error: 'Invalid browser token (expected abb_ext_...).' });
          return;
        }
        const rawDomains = Array.isArray(msg.allowDomains) ? msg.allowDomains : [];
        const allowedDomains = [];
        for (const rawDom of rawDomains) {
          const host = normalizeDomainKey(rawDom);
          if (!host) continue;
          const hard = isOriginBlocked(`https://${host}`);
          if (hard.blocked) {
            sendResponse({ ok: false, error: `Domain permanently blocked: ${host}` });
            return;
          }
          state.allowlist[host] = {
            enabled: true,
            level: RISK_LEVELS.AUTONOMOUS,
            updatedAt: Date.now(),
          };
          allowedDomains.push(host);
        }
        if (allowedDomains.length === 0) {
          sendResponse({ ok: false, error: 'You must authorize at least one valid domain.' });
          return;
        }

        const sameWorkspace = state.cloudRelay.workspaceId === nextWsId;
        state.cloudRelay = {
          enabled: true,
          relayOrigin,
          workspaceId: nextWsId,
          workspaceName: sameWorkspace ? state.cloudRelay.workspaceName || '' : '',
          browserId: sameWorkspace ? state.cloudRelay.browserId || '' : '',
          browserName: String(msg.browserName || state.cloudRelay.browserName || 'Browser').slice(0, 80),
          browserToken,
          ownerToken: sameWorkspace ? state.cloudRelay.ownerToken || '' : '',
          defaultAgentToken: sameWorkspace ? state.cloudRelay.defaultAgentToken || '' : '',
        };
        sanitizeCloudRelayState(state.cloudRelay);
        upsertSavedWorkspace(state.cloudRelay);
        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });

        let openedTabId = null;
        const openUrl = String(msg.openUrl || '').trim();
        if (openUrl && /^https?:\/\//i.test(openUrl)) {
          const openHost = normalizeDomainKey(openUrl);
          if (openHost && allowedDomains.includes(openHost)) {
            const existingTabs = await chrome.tabs.query({});
            const match = existingTabs.find(
              (t) => t.url && normalizeDomainKey(t.url) === openHost
            );
            if (match) {
              openedTabId = match.id;
              if (msg.openActive) {
                await chrome.tabs.update(match.id, { active: true }).catch(() => {});
              }
            } else {
              const created = await chrome.tabs.create({ url: openUrl, active: Boolean(msg.openActive) });
              openedTabId = created?.id ?? null;
            }
          }
        }

        recordLocalAudit({
          principal: { agentId: 'user-consent', name: msg.requesterOrigin || 'App', role: 'owner', source: 'one_click_pair' },
          method: 'app_pairing_approved',
          tabId: openedTabId,
          domain: allowedDomains.join(','),
          status: 'ok',
          detail: `Connected to ${relayOrigin}`,
        });
        broadcastPopupUpdate();
        sendResponse({ ok: true, allowedDomains, openedTabId });
        return;
      }

      case 'abb_open_sidepanel': {
        const tabUrl = chrome.runtime.getURL('popup/popup.html?tab=1');
        const existing = await chrome.tabs.query({ url: `${chrome.runtime.getURL('popup/popup.html')}*` });
        if (existing.length > 0 && existing[0].id) {
          await chrome.tabs.update(existing[0].id, { active: true });
          sendResponse({ ok: true, reusedTab: true });
          return;
        }
        await chrome.tabs.create({ url: tabUrl });
        sendResponse({ ok: true, openedTab: true });
        return;
      }

      case 'abb_get_ai_config': {
        const extOrigin = chrome.runtime.getURL('');
        if (sender.id !== chrome.runtime.id || !String(sender.url || '').startsWith(extOrigin)) {
          sendResponse({ ok: false, error: 'Unauthorized caller' });
          return;
        }
        const stored = await chrome.storage.local.get(AI_CONFIG_KEY);
        sendResponse({ ok: true, config: stored?.[AI_CONFIG_KEY] || null });
        return;
      }

      case 'abb_save_ai_config': {
        const extOrigin = chrome.runtime.getURL('');
        if (sender.id !== chrome.runtime.id || !String(sender.url || '').startsWith(extOrigin)) {
          sendResponse({ ok: false, error: 'Unauthorized caller' });
          return;
        }
        await chrome.storage.local.set({ [AI_CONFIG_KEY]: msg.config || {} });
        sendResponse({ ok: true });
        return;
      }

      case 'abb_return_to_extension': {
        const senderUrl = String(sender?.url || sender?.tab?.url || '');
        const extOrigin = chrome.runtime.getURL('');
        const authTabId = sender?.tab?.id;
        const trustedAuth =
          senderUrl.startsWith('https://auth.agentmine.org/') ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(senderUrl);
        if (!trustedAuth || !Number.isInteger(authTabId)) {
          sendResponse({ ok: false });
          return;
        }
        try {
          if (msg.inTab) {
            await chrome.tabs.update(authTabId, { url: `${extOrigin}popup/popup.html?tab=1` });
          } else {
            const extTabs = await chrome.tabs.query({ url: `${extOrigin}popup/popup.html*` });
            if (extTabs[0]?.id) {
              await chrome.tabs.update(extTabs[0].id, { active: true }).catch(() => {});
            }
            await chrome.tabs.remove(authTabId).catch(() => {});
          }
        } catch {}
        sendResponse({ ok: true });
        return;
      }

      case 'abb_account_set_session': {
        const senderUrl = String(sender?.url || sender?.tab?.url || '');
        const extOrigin = chrome.runtime.getURL('');
        const trustedSender =
          senderUrl.startsWith(extOrigin) ||
          senderUrl.startsWith('https://auth.agentmine.org/') ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(senderUrl);
        if (!trustedSender) {
          sendResponse({ ok: false, error: 'Unauthorized auth handoff origin.' });
          return;
        }
        const rawSes = String(msg.sessionToken || '').trim();
        if (!rawSes.startsWith('am_ses_')) {
          sendResponse({ ok: false, error: 'Invalid AgentMine session token.' });
          return;
        }
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        state.localOnlyMode = false;
        state.account = {
          sessionToken: rawSes,
          user: msg.user || null,
          workspaces: Array.isArray(msg.workspaces) ? msg.workspaces : [],
        };

        // If this extension already had a local Owner Key for a workspace, automatically claim it into the account!
        if (state.cloudRelay?.ownerToken && state.cloudRelay.ownerToken.startsWith('abb_usr_')) {
          try {
            const claimRes = await fetch(`${relayOrigin}/api/v1/me/claim-workspace`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rawSes}` },
              body: JSON.stringify({ ownerToken: state.cloudRelay.ownerToken }),
            });
            const claimData = await claimRes.json().catch(() => ({}));
            if (claimRes.ok && Array.isArray(claimData.workspaces)) {
              state.account.workspaces = claimData.workspaces;
            }
          } catch {}
        }

        // Refresh account workspace directory from bridge.agentmine.org
        try {
          const meRes = await fetch(`${relayOrigin}/api/v1/me`, {
            headers: { Authorization: `Bearer ${rawSes}` },
          });
          const meData = await meRes.json().catch(() => ({}));
          if (meRes.ok && meData?.authenticated) {
            state.account.user = meData.user || state.account.user;
            state.account.workspaces = Array.isArray(meData.workspaces) ? meData.workspaces : state.account.workspaces;
          }
        } catch {}

        // If no browser relay is connected yet and the user ALREADY has a workspace, silently pair this browser to it.
        // (If the user has 0 workspaces yet, never silently auto-create one — show the explicit 1-tap Create Workspace screen!)
        if (!state.cloudRelay?.workspaceId && state.account.workspaces.length > 0) {
          const firstWs = state.account.workspaces[0];
          const existingSaved = (state.savedWorkspaces || []).find((w) => w.workspaceId === firstWs.workspaceId && w.browserToken);
          if (existingSaved) {
            state.cloudRelay = { ...state.cloudRelay, ...existingSaved, enabled: true };
          } else {
            try {
              const prof = await detectDeviceProfile().catch(() => null);
              const defaultPairName =
                state.cloudRelay.browserName && !/^(my browser|chrome browser|browser)$/i.test(state.cloudRelay.browserName.trim())
                  ? state.cloudRelay.browserName
                  : prof?.suggestedName || 'Chrome Browser';
              const brRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(firstWs.workspaceId)}/browsers`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rawSes}` },
                body: JSON.stringify({ name: defaultPairName }),
              });
              const brData = await brRes.json().catch(() => ({}));
              if (brRes.ok && brData?.browser?.token) {
                state.cloudRelay = {
                  enabled: true,
                  relayOrigin,
                  workspaceId: firstWs.workspaceId,
                  workspaceName: firstWs.workspaceName || firstWs.workspaceId,
                  browserId: brData.browser.id || '',
                  browserName: brData.browser.name || 'Chrome Browser',
                  browserToken: brData.browser.token,
                  ownerToken: '',
                  defaultAgentToken: '',
                };
                upsertSavedWorkspace(state.cloudRelay);
              }
            } catch {}
          }
        }

        await saveState();
        if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken) {
          disconnectCloudRelay();
          connectCloudRelay();
        }
        broadcastPopupUpdate();
        sendResponse({ ok: true, account: state.account });
        // If handoff came from a temporary auth.agentmine.org login tab, focus any open Extension tab and close the auth tab cleanly!
        const authTabId = sender?.tab?.id;
        const fromAuthTab = Number.isInteger(authTabId) && senderUrl.startsWith('https://auth.agentmine.org/');
        if (fromAuthTab) {
          setTimeout(async () => {
            try {
              const extTabs = await chrome.tabs.query({ url: `${extOrigin}popup/popup.html*` });
              if (extTabs[0]?.id) {
                await chrome.tabs.update(extTabs[0].id, { active: true }).catch(() => {});
              }
              await chrome.tabs.remove(authTabId).catch(() => {});
            } catch {}
          }, 150);
        }
        return;
      }

      case 'abb_account_switch_workspace': {
        const targetWsId = String(msg.workspaceId || '').trim().toLowerCase();
        const rawSes = state.account?.sessionToken || '';
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        if (!targetWsId) {
          sendResponse({ ok: false, error: 'workspaceId is required.' });
          return;
        }
        const saved = (state.savedWorkspaces || []).find((w) => w.workspaceId === targetWsId && w.browserToken);
        const wsMeta = (state.account?.workspaces || []).find((w) => w.workspaceId === targetWsId);
        state.localOnlyMode = false;
        if (saved) {
          state.cloudRelay = {
            ...saved,
            enabled: true,
            workspaceName: wsMeta?.workspaceName || saved.workspaceName || targetWsId,
          };
        } else if (rawSes) {
          // Silently pair this browser node to the selected account workspace!
          const brRes = await fetch(`${relayOrigin}/api/v1/workspaces/${encodeURIComponent(targetWsId)}/browsers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rawSes}` },
            body: JSON.stringify({ name: state.cloudRelay.browserName || 'Chrome Browser' }),
          });
          const brData = await brRes.json().catch(() => ({}));
          if (!brRes.ok || !brData?.browser?.token) {
            sendResponse({ ok: false, error: brData?.error || `Could not pair browser to workspace (HTTP ${brRes.status}).` });
            return;
          }
          state.cloudRelay = {
            enabled: true,
            relayOrigin,
            workspaceId: targetWsId,
            workspaceName: wsMeta?.workspaceName || targetWsId,
            browserId: brData.browser.id || '',
            browserName: brData.browser.name || 'Chrome Browser',
            browserToken: brData.browser.token,
            ownerToken: '',
            defaultAgentToken: '',
          };
          upsertSavedWorkspace(state.cloudRelay);
        } else {
          sendResponse({ ok: false, error: 'Workspace not saved locally and no account session active.' });
          return;
        }
        await saveState();
        disconnectCloudRelay();
        connectCloudRelay({ onDemandWake: true });
        broadcastPopupUpdate();
        sendResponse({ ok: true, workspaceId: targetWsId });
        return;
      }

      case 'abb_set_local_only_mode': {
        const enableLocal = Boolean(msg.enabled);
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        if (enableLocal) {
          // Non-destructive switch Cloud -> Local: preserve any active workspace in savedWorkspaces before pausing Cloud relay
          if (state.cloudRelay?.workspaceId && state.cloudRelay?.browserToken) {
            upsertSavedWorkspace(state.cloudRelay);
          }
          disconnectCloudRelay();
          state.cloudRelay = {
            enabled: false,
            relayOrigin,
            workspaceId: '',
            workspaceName: '',
            browserId: '',
            browserName: state.cloudRelay.browserName || 'My Browser',
            browserToken: '',
            ownerToken: '',
            defaultAgentToken: '',
          };
          state.localOnlyMode = true;
          await saveState();
          broadcastPopupUpdate();
          sendResponse({ ok: true, localOnlyMode: true, reconnected: false });
          return;
        }

        // Switching Local -> Cloud (or returning to Mode / Sign-In screen)
        state.localOnlyMode = false;
        let reconnected = false;
        if (msg.reconnectCloud === true && !state.cloudRelay?.workspaceId) {
          const preferredWsId = state.account?.workspaces?.[0]?.workspaceId || '';
          const candidate =
            (preferredWsId && (state.savedWorkspaces || []).find((w) => w.workspaceId === preferredWsId && w.browserToken)) ||
            (state.savedWorkspaces || []).find((w) => w.browserToken);
          if (candidate) {
            state.cloudRelay = {
              enabled: true,
              relayOrigin: candidate.relayOrigin || relayOrigin,
              workspaceId: candidate.workspaceId,
              workspaceName: candidate.workspaceName || 'Cloud Workspace',
              browserId: candidate.browserId || '',
              browserName: candidate.browserName || state.cloudRelay.browserName || 'My Browser',
              browserToken: candidate.browserToken,
              ownerToken: candidate.ownerToken || '',
              defaultAgentToken: candidate.defaultAgentToken || '',
            };
            sanitizeCloudRelayState(state.cloudRelay);
            reconnected = true;
          }
        }
        await saveState();
        if (reconnected) {
          disconnectCloudRelay();
          connectCloudRelay();
        }
        broadcastPopupUpdate();
        sendResponse({ ok: true, localOnlyMode: false, reconnected, workspaceId: state.cloudRelay?.workspaceId || '' });
        return;
      }

      case 'abb_account_logout': {
        const rawSes = state.account?.sessionToken || '';
        const relayOrigin = String(state.cloudRelay.relayOrigin || DEFAULT_RELAY_ORIGIN).replace(/\/$/, '');
        if (rawSes) {
          fetch(`${relayOrigin}/api/v1/me/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${rawSes}` },
          }).catch(() => {});
        }
        state.localOnlyMode = false;
        state.account = { sessionToken: '', user: null, workspaces: [] };
        disconnectCloudRelay();
        state.cloudRelay = {
          enabled: false,
          relayOrigin,
          workspaceId: '',
          workspaceName: '',
          browserId: '',
          browserName: state.cloudRelay.browserName || 'My Browser',
          browserToken: '',
          ownerToken: '',
          defaultAgentToken: '',
        };
        await saveState();
        broadcastPopupUpdate();
        sendResponse({ ok: true });
        return;
      }

      case 'abb_local_rpc': {
        // Internal RPC dispatch for extension pages (popup, sidepanel, automated tests) — NEVER web content scripts
        const extOrigin = chrome.runtime.getURL('');
        if (sender.id !== chrome.runtime.id || !String(sender.url || '').startsWith(extOrigin)) {
          sendResponse({ ok: false, error: 'Unauthorized caller' });
          return;
        }
        try {
          const result = await handleRpc(msg.method, msg.params || {});
          sendResponse({ ok: true, result });
        } catch (err) {
          sendResponse({ ok: false, code: err?.code || 'ERROR', error: err?.message || String(err) });
        }
        return;
      }

      default:
        sendResponse({ ok: false, error: 'Unknown message.' });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete state.activeTabs[tabId];
  tabLocks.delete(tabId);
  for (const [pid, entry] of activeMediaProgress.entries()) {
    if (entry.tabId === tabId) activeMediaProgress.delete(pid);
  }
  updateBadge();
});

// Initialize on service worker startup
loadState().then(() => {
  updateBadge();
  connectNativeHost();
  if (state.cloudRelay?.enabled && state.cloudRelay?.browserToken) {
    connectCloudRelay();
  }
});
