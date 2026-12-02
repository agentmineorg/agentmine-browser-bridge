import {
  BLOCKED_ACTION_TEXT_RE,
  CONFIRM_ACTION_TEXT_RE,
  evaluateDomainPolicy,
  isOriginBlocked,
  NATIVE_HOST_NAME,
  normalizeDomainKey,
  RISK_LEVELS,
} from '../shared/policy.js';

const STORAGE_KEY = 'abb_state_v1';

// In-memory runtime state
let nativePort = null;
let nativeConnected = false;
let nativeLastError = null;
let reconnectTimer = null;

// Persisted state mirrors
let state = {
  allowlist: {}, // Default empty -> inactive on all domains!
  globalPaused: false,
  activeTabs: {}, // tabId -> { status: 'active'|'paused'|'human_step', actionLabel, updatedAt }
};

// Pending interactive resolvers
const pendingApprovals = new Map(); // approvalId -> { item, resolve, timer }
const pendingHumanSteps = new Map(); // stepId -> { item, resolve, timer }
const pendingDownloads = new Map(); // key -> { tabId, filename, resolve, reject, timer, downloadId }

async function loadState() {
  try {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    const saved = res?.[STORAGE_KEY];
    if (saved && typeof saved === 'object') {
      state.allowlist = saved.allowlist && typeof saved.allowlist === 'object' ? saved.allowlist : {};
      state.globalPaused = Boolean(saved.globalPaused);
    }
  } catch {
    // Fallback to clean default state
  }
}

async function saveState() {
  try {
    await chrome.storage.local.set({
      [STORAGE_KEY]: {
        allowlist: state.allowlist,
        globalPaused: state.globalPaused,
      },
    });
  } catch {
    // Ignore storage write errors
  }
}

function broadcastPopupUpdate() {
  chrome.runtime.sendMessage({ type: 'abb_state_changed' }).catch(() => {
    // No popup open; ignore cleanly.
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
  } else {
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }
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

async function syncTabOverlay(tabId) {
  const tabState = state.activeTabs[tabId];
  const approval = [...pendingApprovals.values()].find((a) => a.item.tabId === tabId)?.item || null;
  const humanStep = [...pendingHumanSteps.values()].find((h) => h.item.tabId === tabId)?.item || null;
  try {
    await sendToTabContent(tabId, {
      type: 'abb_overlay_update',
      payload: {
        visible: Boolean(tabState || approval || humanStep),
        paused: state.globalPaused || tabState?.status === 'paused',
        status: tabState?.status || (humanStep ? 'human_step' : approval ? 'approval' : 'idle'),
        actionLabel: tabState?.actionLabel || '',
        approval,
        humanStep,
      },
    });
  } catch {
    // Tab may not accept content scripts
  }
}

function setTabActive(tabId, actionLabel) {
  state.activeTabs[tabId] = {
    status: state.globalPaused ? 'paused' : 'active',
    actionLabel: actionLabel || 'Procesando',
    updatedAt: Date.now(),
  };
  updateBadge();
  syncTabOverlay(tabId);
  broadcastPopupUpdate();
}

function clearTabActive(tabId) {
  delete state.activeTabs[tabId];
  updateBadge();
  syncTabOverlay(tabId);
  broadcastPopupUpdate();
}

function requireNotPaused(tabId) {
  if (state.globalPaused) {
    const err = new Error('Agente pausado globalmente por el usuario.');
    err.code = 'AGENT_PAUSED';
    throw err;
  }
  if (tabId && state.activeTabs[tabId]?.status === 'paused') {
    const err = new Error(`Agente pausado en la pestaña ${tabId} por el usuario.`);
    err.code = 'TAB_PAUSED';
    throw err;
  }
}

async function getAllowlistedTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const policy = evaluateDomainPolicy(tab.url || '', state.allowlist);
  if (!policy.allowed) {
    const err = new Error(policy.reason || 'Dominio no autorizado.');
    err.code = policy.hardBlocked ? 'ORIGIN_BLOCKED' : 'DOMAIN_NOT_ALLOWLISTED';
    throw err;
  }
  return { tab, policy };
}

function createApprovalRequest({ tabId, kind, title, summary, secretName = null, maskedPreview = null, timeoutMs = 180_000 }) {
  const id = crypto.randomUUID();
  const item = {
    id,
    tabId,
    kind, // 'action' | 'capture_secret' | 'recipe_confirm'
    title,
    summary,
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
      resolve({ approved: false, reason: 'Tiempo de espera de confirmación agotado.' });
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
        message: summary,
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

// --- Native Host RPC Handlers ---

async function handleRpc(method, params = {}) {
  await loadState();

  switch (method) {
    case 'browser_list_tabs': {
      const allTabs = await chrome.tabs.query({});
      const domainFilter = params.domainFilter ? String(params.domainFilter).toLowerCase() : '';
      const tabs = [];
      for (const tab of allTabs) {
        const policy = evaluateDomainPolicy(tab.url || '', state.allowlist);
        if (!policy.allowed) continue;
        if (domainFilter && !policy.hostname.includes(domainFilter)) continue;
        tabs.push({
          tabId: tab.id,
          windowId: tab.windowId,
          active: Boolean(tab.active),
          title: tab.title || '',
          url: tab.url || '',
          origin: policy.origin,
          hostname: policy.hostname,
          policyLevel: policy.level,
        });
      }
      return { tabs, paused: state.globalPaused };
    }

    case 'browser_ensure_tab': {
      requireNotPaused(params.tabId);
      const targetUrl = params.url || params.origin;
      const policy = evaluateDomainPolicy(targetUrl, state.allowlist);
      if (!policy.allowed) {
        const err = new Error(policy.reason || 'Dominio destino no está en la allowlist.');
        err.code = policy.hardBlocked ? 'ORIGIN_BLOCKED' : 'DOMAIN_NOT_ALLOWLISTED';
        throw err;
      }

      if (params.tabId) {
        try {
          const existing = await chrome.tabs.get(params.tabId);
          if (existing && evaluateDomainPolicy(existing.url || '', state.allowlist).hostname === policy.hostname) {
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
        return { tabId: match.id, url: match.url, reused: true };
      }

      const created = await chrome.tabs.create({ url: targetUrl, active: true });
      // Wait briefly for tab load completion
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
      setTabActive(tab.id, 'Leyendo árbol ARIA');
      const snap = await sendToTabContent(tab.id, {
        type: 'abb_snapshot_a11y',
        maxNodes: params.maxNodes || 180,
      });
      return {
        ...snap,
        tabId: tab.id,
        origin: policy.origin,
        policyLevel: policy.level,
      };
    }

    case 'browser_act': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      setTabActive(tab.id, `Acción: ${params.action}`);

      // Inspect target metadata before performing action so blocked/confirm checks apply accurately
      let targetMeta = null;
      if (params.refId) {
        targetMeta = await sendToTabContent(tab.id, {
          type: 'abb_inspect_ref',
          refId: params.refId,
        });
        const label = targetMeta?.label || '';
        if (label && BLOCKED_ACTION_TEXT_RE.test(label)) {
          const err = new Error(
            `Acción bloqueada permanentemente sobre "${label}" (pagos, transferencias o borrado de cuenta).`
          );
          err.code = 'ACTION_BLOCKED';
          throw err;
        }
      }

      const targetLabel = targetMeta?.label || params.targetLabel || params.refId || params.action;
      const needsConfirm =
        policy.level === RISK_LEVELS.CONFIRM ||
        Boolean(params.requiresConfirm) ||
        (params.action === 'click' && CONFIRM_ACTION_TEXT_RE.test(targetLabel));

      if (needsConfirm && params.action !== 'wait_for' && params.action !== 'scroll') {
        const decision = await createApprovalRequest({
          tabId: tab.id,
          kind: 'action',
          title: 'Confirmación 1-clic requerida',
          summary: `${policy.hostname}: ejecutar "${params.action}" en "${targetLabel}"`,
        });
        if (!decision.approved) {
          return { ok: false, status: 'denied', reason: decision.reason };
        }
      }

      return await sendToTabContent(tab.id, {
        type: 'abb_act',
        action: params.action,
        refId: params.refId,
        value: params.value,
        timeoutMs: params.timeoutMs || 15_000,
      });
    }

    case 'browser_confirm_action': {
      requireNotPaused(params.tabId);
      if (params.tabId) {
        await getAllowlistedTab(params.tabId);
      }
      return await createApprovalRequest({
        tabId: params.tabId || null,
        kind: 'recipe_confirm',
        title: 'Confirmación 1-clic',
        summary: params.summary || 'Confirmar paso sensible de receta',
      });
    }

    case 'browser_download_to': {
      requireNotPaused(params.tabId);
      const { tab } = await getAllowlistedTab(params.tabId);
      setTabActive(tab.id, 'Esperando descarga');

      const timeoutMs = Number(params.timeoutSec || 120) * 1000;
      const key = crypto.randomUUID();
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingDownloads.delete(key);
          reject(new Error(`Tiempo de espera agotado (${params.timeoutSec || 120}s) esperando descarga.`));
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

    case 'browser_capture_secret_to_vault': {
      requireNotPaused(params.tabId);
      const { tab, policy } = await getAllowlistedTab(params.tabId);
      setTabActive(tab.id, `Capturar ${params.secretName} (1-clic)`);

      // Step 1: Read masked preview ONLY so the user sees what they are approving
      const preview = await sendToTabContent(tab.id, {
        type: 'abb_extract_secret_preview',
        refId: params.refId,
        cssSelector: params.cssSelector,
      });

      if (!preview?.found) {
        const err = new Error(
          `No se encontró el elemento secreto (${params.refId || params.cssSelector}) en ${policy.hostname}.`
        );
        err.code = 'SECRET_ELEMENT_NOT_FOUND';
        throw err;
      }

      // Step 2: Mandatory 1-click approval in popup / overlay
      const decision = await createApprovalRequest({
        tabId: tab.id,
        kind: 'capture_secret',
        title: 'Guardar secreto en Secret Vault',
        summary: `¿Guardar ${params.secretName} (${preview.masked}) desde ${policy.hostname} directo en Secret Vault? El valor real nunca se envía al LLM.`,
        secretName: params.secretName,
        maskedPreview: preview.masked,
      });

      if (!decision.approved) {
        return {
          approved: false,
          secretName: params.secretName,
          reason: decision.reason || 'Aprobación rechazada por el usuario.',
        };
      }

      // Step 3: Read raw value AFTER approval and hand directly to Native Host (zero-exposure)
      const extracted = await sendToTabContent(tab.id, {
        type: 'abb_extract_secret_value',
        refId: params.refId,
        cssSelector: params.cssSelector,
      });

      if (!extracted?.found || !extracted.rawValue) {
        const err = new Error('El valor del secreto ya no está disponible en el DOM tras la aprobación.');
        err.code = 'SECRET_EMPTY';
        throw err;
      }

      return {
        approved: true,
        secretName: params.secretName,
        rawValue: extracted.rawValue,
        description: params.description || `Capturado desde ${policy.hostname}`,
      };
    }

    case 'browser_request_human_step': {
      const tab = await chrome.tabs.get(params.tabId);
      // Note: human step is permitted even if the user hit login/2FA/CAPTCHA on an allowlisted tab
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
        instructions:
          params.instructions ||
          'Completa el paso humano (login, 2FA o CAPTCHA) y pulsa "Reanudar agente".',
        createdAt: Date.now(),
      };

      state.activeTabs[tab.id] = {
        status: 'human_step',
        actionLabel: `Paso humano: ${item.reason}`,
        updatedAt: Date.now(),
      };

      const timeoutMs = Number(params.timeoutSec || 300) * 1000;
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingHumanSteps.delete(stepId);
          updateBadge();
          syncTabOverlay(tab.id);
          broadcastPopupUpdate();
          resolve({ status: 'timeout', reason: 'El usuario no reanudó antes del timeout.' });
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
      const err = new Error(`Método RPC desconocido: ${method}`);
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

// --- Native Messaging Connection ---

function connectNativeHost() {
  if (nativePort) return;
  try {
    const port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    nativePort = port;
    nativeConnected = true;
    nativeLastError = null;

    port.onMessage.addListener(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'host_ready') {
        nativeConnected = true;
        nativeLastError = null;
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
      const errMsg = chrome.runtime.lastError?.message || 'Native Host desconectado.';
      nativePort = null;
      nativeConnected = false;
      nativeLastError = errMsg;
      broadcastPopupUpdate();
      // Backoff reconnect
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectNativeHost();
      }, 15_000);
    });

    port.postMessage({
      type: 'extension_ready',
      version: chrome.runtime.getManifest().version,
    });
    broadcastPopupUpdate();
  } catch (err) {
    nativePort = null;
    nativeConnected = false;
    nativeLastError = err?.message || 'No se pudo conectar al Native Host.';
    broadcastPopupUpdate();
  }
}

// --- Popup & Content Script UI Messages ---

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    await loadState();
    switch (msg?.type) {
      case 'abb_get_state': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const currentPolicy = activeTab?.url
          ? evaluateDomainPolicy(activeTab.url, state.allowlist)
          : null;
        sendResponse({
          ok: true,
          state: {
            allowlist: state.allowlist,
            globalPaused: state.globalPaused,
            activeTabs: state.activeTabs,
            nativeConnected,
            nativeLastError,
            hostName: NATIVE_HOST_NAME,
            pendingApprovals: [...pendingApprovals.values()].map((e) => e.item),
            pendingHumanSteps: [...pendingHumanSteps.values()].map((e) => e.item),
            currentTab: activeTab
              ? {
                  tabId: activeTab.id,
                  url: activeTab.url || '',
                  title: activeTab.title || '',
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
          sendResponse({ ok: false, error: 'Dominio inválido.' });
          return;
        }
        const hard = isOriginBlocked(`https://${host}`);
        if (hard.blocked) {
          sendResponse({ ok: false, error: hard.reason });
          return;
        }
        const prev = state.allowlist[host] || { enabled: false, level: RISK_LEVELS.CONFIRM };
        state.allowlist[host] = {
          enabled: msg.enabled !== undefined ? Boolean(msg.enabled) : prev.enabled,
          level: Object.values(RISK_LEVELS).includes(msg.level) ? msg.level : prev.level,
          updatedAt: Date.now(),
        };
        await saveState();
        broadcastPopupUpdate();
        sendResponse({ ok: true, host, entry: state.allowlist[host] });
        return;
      }

      case 'abb_remove_domain': {
        const host = normalizeDomainKey(msg.domain);
        if (host) {
          delete state.allowlist[host];
          await saveState();
          broadcastPopupUpdate();
        }
        sendResponse({ ok: true });
        return;
      }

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

      case 'abb_stop_all': {
        state.globalPaused = true;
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

      case 'abb_tab_pause': {
        const tabId = msg.tabId ?? sender?.tab?.id;
        if (tabId) {
          const cur = state.activeTabs[tabId];
          const nextPaused = cur ? cur.status !== 'paused' : true;
          state.activeTabs[tabId] = {
            status: nextPaused ? 'paused' : 'active',
            actionLabel: nextPaused ? 'Pausado por usuario' : 'Agente reanudado',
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
            if (entry.item.tabId === tabId) resolveApproval(id, false, 'Detenido desde la pestaña.');
          }
          for (const [id, entry] of pendingHumanSteps.entries()) {
            if (entry.item.tabId === tabId) resolveHumanStep(id, false, 'Detenido desde la pestaña.');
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
        connectNativeHost();
        sendResponse({ ok: true, nativeConnected, nativeLastError });
        return;
      }

      case 'abb_local_rpc': {
        // Internal RPC dispatch for extension pages/automated tests only — NEVER web content scripts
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
        sendResponse({ ok: false, error: 'Mensaje no reconocido.' });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete state.activeTabs[tabId];
  updateBadge();
});

// Initialize on service worker startup
loadState().then(() => {
  updateBadge();
  connectNativeHost();
});
