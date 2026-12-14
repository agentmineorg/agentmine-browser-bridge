/**
 * AgentMine Browser Bridge v4.0 — Featherweight Event-Driven MV3 Service Worker
 *
 * - Zero tight polling loops (uses Cloudflare Hibernatable WebSocket + 1-min wake alarm only if paired)
 * - Zero idle content scripts across tabs (uses on-demand chrome.scripting.executeScript)
 * - Auto-detects Device, OS, Browser, and persistent Browser ID
 * - Translucent Shadow-DOM 1-tap approval overlay for mode === 'ask'
 */

const DEFAULT_ORIGIN = 'https://bridge.agentmine.org';
const WAKE_ALARM = 'bridge-v4-wake';

let ws = null;
let wsState = 'disconnected';
let reconnectCount = 0;
let reconnectTimer = null;
let authTabId = null;

function randomId(prefix) {
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  return `${prefix}_${Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

function detectDeviceInfo() {
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  let os = 'Unknown OS';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Mac/i.test(platform) || /Mac OS/i.test(ua)) os = 'macOS';
  else if (/Win/i.test(platform) || /Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(platform) || /Linux/i.test(ua)) os = 'Linux';

  let browserName = 'Chrome';
  if (/Quetta/i.test(ua)) browserName = 'Quetta';
  else if (/Brave/i.test(ua)) browserName = 'Brave';
  else if (/Edg\//i.test(ua)) browserName = 'Edge';
  else if (/Kiwi/i.test(ua)) browserName = 'Kiwi';

  const device = os === 'Android' || os === 'iOS' ? `${os} Phone` : `${os} Desktop`;
  const extVersion = chrome.runtime.getManifest().version || '4.0.0';
  return { device, os, browserName, extVersion };
}

async function ensureBrowserId() {
  const { am_browser_id } = await chrome.storage.local.get(['am_browser_id']);
  if (am_browser_id) return am_browser_id;
  const id = randomId('brw');
  await chrome.storage.local.set({ am_browser_id: id });
  return id;
}

async function connectWebSocket() {
  const stored = await chrome.storage.local.get(['am_browser_token', 'am_bridge_origin']);
  const token = stored.am_browser_token;
  if (!token) {
    wsState = 'unpaired';
    return;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const origin = (stored.am_bridge_origin || DEFAULT_ORIGIN).replace(/^http/, 'ws');
  const version = chrome.runtime.getManifest().version || '4.0.0';
  wsState = 'connecting';

  try {
    const socket = new WebSocket(`${origin}/ws/browser?token=${encodeURIComponent(token)}&v=${encodeURIComponent(version)}`);
    ws = socket;

    socket.onopen = () => {
      wsState = 'connected';
      chrome.alarms.create(WAKE_ALARM, { periodInMinutes: 1 });
    };

    socket.onmessage = async (event) => {
      if (event.data === 'pong') return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'rpc_request' && msg.callId) {
        const res = await handleRpcRequest(msg);
        try {
          socket.send(JSON.stringify({ type: 'rpc_response', callId: msg.callId, ...res }));
        } catch {
          // ignore send errors on closing socket
        }
      }
    };

    socket.onclose = () => {
      if (ws === socket) ws = null;
      wsState = 'disconnected';
      scheduleGentleReconnect();
    };

    socket.onerror = () => {
      wsState = 'error';
    };
  } catch {
    wsState = 'error';
    scheduleGentleReconnect();
  }
}

function scheduleGentleReconnect() {
  if (reconnectTimer) return;
  reconnectCount += 1;
  const delayMs = Math.min(60_000, 3000 * Math.pow(1.6, Math.min(reconnectCount, 6)));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void connectWebSocket();
  }, delayMs);
}

function disconnectWebSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ws) {
    try {
      ws.close(1000, 'Signed out');
    } catch {
      // ignore
    }
    ws = null;
  }
  wsState = 'disconnected';
  chrome.alarms.clear(WAKE_ALARM);
}

async function resolveTargetTab(payload = {}, url = '') {
  if (payload.tabId) {
    return chrome.tabs.get(Number(payload.tabId));
  }
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs[0]) return tabs[0];
  if (url) return chrome.tabs.create({ url, active: false });
  throw new Error('No active browser tab found.');
}

async function requestAskConfirmation(tabId, { callerName, action, folderPath }) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [{ callerName, action, folderPath }],
    func: ({ callerName: caller, action: act, folderPath: path }) =>
      new Promise((resolve) => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:end center;padding:16px;pointer-events:auto;';
        const shadow = host.attachShadow({ mode: 'closed' });
        shadow.innerHTML = `
          <style>
            .card {
              font-family: Inter, system-ui, sans-serif;
              width: min(360px, 92vw);
              background: rgba(18, 18, 22, 0.64);
              backdrop-filter: blur(14px);
              color: #f4f4f5;
              border: 1px solid rgba(255,255,255,0.18);
              border-radius: 14px;
              padding: 14px;
              box-shadow: 0 12px 32px rgba(0,0,0,0.35);
            }
            .title { font-weight: 700; font-size: 14px; margin: 0 0 6px; }
            .sub { font-size: 12px; color: #d4d4d8; margin: 0 0 12px; line-height: 1.4; }
            .row { display: flex; gap: 8px; }
            button { flex: 1; height: 34px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); font-weight: 700; font-size: 12px; cursor: pointer; }
            .allow { background: #10b981; color: #052e16; border-color: #10b981; }
            .deny { background: rgba(255,255,255,0.08); color: #f4f4f5; }
          </style>
          <div class="card">
            <p class="title">Approve Browser Action?</p>
            <p class="sub"><strong>${caller || 'API Caller'}</strong> wants to run <code>${act}</code> inside <code>${path || '/'}</code>.</p>
            <div class="row">
              <button class="allow" id="allowBtn">Allow Once</button>
              <button class="deny" id="denyBtn">Deny</button>
            </div>
          </div>
        `;
        const cleanup = (ok) => {
          host.remove();
          resolve(ok);
        };
        shadow.getElementById('allowBtn').onclick = () => cleanup(true);
        shadow.getElementById('denyBtn').onclick = () => cleanup(false);
        setTimeout(() => cleanup(false), 18_000);
        document.documentElement.appendChild(host);
      }),
  });
  return Boolean(result);
}

async function handleRpcRequest(msg) {
  const { action, url, mode, callerName, folderPath, payload = {} } = msg;
  try {
    if (action === 'list_tabs') {
      const tabs = await chrome.tabs.query({});
      return {
        ok: true,
        result: tabs.slice(0, 50).map((t) => ({ id: t.id, title: t.title, url: t.url, active: t.active })),
      };
    }

    if (action === 'open_tab') {
      const targetUrl = url || payload.url;
      if (!targetUrl) throw new Error('url is required for open_tab');
      const created = await chrome.tabs.create({ url: targetUrl, active: Boolean(payload.active) });
      return { ok: true, result: { id: created.id, url: created.pendingUrl || created.url } };
    }

    const tab = await resolveTargetTab(payload, url);
    if (!tab?.id) throw new Error('Target tab unavailable.');

    if (mode === 'ask') {
      const approved = await requestAskConfirmation(tab.id, { callerName, action, folderPath });
      if (!approved) return { ok: false, error: 'Denied by user confirmation prompt.' };
    }

    if (action === 'screenshot') {
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 65 });
      return { ok: true, result: { tabId: tab.id, dataUrl } };
    }

    if (action === 'read_page') {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const items = [];
          const nodes = document.querySelectorAll('a,button,input,textarea,select,h1,h2,h3,[role="button"],[role="link"]');
          let idx = 0;
          for (const el of nodes) {
            if (idx >= 120) break;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) continue;
            const tag = el.tagName.toLowerCase();
            const isSecret = tag === 'input' && (el.type === 'password' || /password|secret|token|cvv|card/i.test(el.name || el.id || ''));
            const text = isSecret
              ? '[REDACTED_SECRET_FIELD]'
              : (el.innerText || el.getAttribute('aria-label') || el.placeholder || el.value || '').trim().slice(0, 120);
            if (!text && tag !== 'input') continue;
            items.push({ ref: idx++, tag, text, href: tag === 'a' ? el.href : undefined });
          }
          return { title: document.title, url: location.href, elements: items };
        },
      });
      return { ok: true, result };
    }

    if (action === 'click' || action === 'type' || action === 'scroll') {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [{ action, payload }],
        func: ({ action: act, payload: p }) => {
          if (act === 'scroll') {
            window.scrollBy({ top: Number(p.deltaY || 400), behavior: 'smooth' });
            return { scrolled: true, y: window.scrollY };
          }
          const el = p.selector ? document.querySelector(p.selector) : null;
          if (!el) throw new Error(`Element not found for selector "${p.selector || ''}".`);
          if (act === 'click') {
            el.click();
            return { clicked: true };
          }
          if (act === 'type') {
            if (el.tagName === 'INPUT' && el.type === 'password') {
              throw new Error('Typing into password fields is permanently blocked.');
            }
            el.focus();
            el.value = String(p.text || '');
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return { typed: true };
          }
          return { ok: true };
        },
      });
      return { ok: true, result };
    }

    return { ok: false, error: `Unsupported action "${action}".` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// Capture AgentMine SSO handoff tab cleanly and close it automatically
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const urlStr = changeInfo.url || tab?.url || '';
  if (!urlStr.startsWith(`${DEFAULT_ORIGIN}/auth/extension-complete`)) return;
  const hashIdx = urlStr.indexOf('#am_token=');
  if (hashIdx === -1) return;
  const token = decodeURIComponent(urlStr.slice(hashIdx + 10));
  if (token.startsWith('am_ses_')) {
    await chrome.storage.local.set({ am_session_token: token });
    chrome.runtime.sendMessage({ type: 'SESSION_UPDATED' }).catch(() => {});
    if (tabId === authTabId || tabId) {
      chrome.tabs.remove(tabId).catch(() => {});
      authTabId = null;
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'GET_DEVICE_INFO') {
      const browserId = await ensureBrowserId();
      sendResponse({ browserId, ...detectDeviceInfo() });
      return;
    }
    if (msg?.type === 'GET_STATUS') {
      const stored = await chrome.storage.local.get(['am_browser_id', 'am_browser_token']);
      sendResponse({
        wsState,
        reconnectCount,
        paired: Boolean(stored.am_browser_token),
        browserId: stored.am_browser_id || '',
      });
      return;
    }
    if (msg?.type === 'START_SIGN_IN' && msg.url) {
      const tab = await chrome.tabs.create({ url: msg.url, active: true });
      authTabId = tab.id;
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'SAVE_BROWSER_PAIRING') {
      await chrome.storage.local.set({
        am_browser_id: msg.browserId,
        am_browser_token: msg.browserToken,
        am_bridge_origin: msg.bridgeOrigin || DEFAULT_ORIGIN,
      });
      reconnectCount = 0;
      disconnectWebSocket();
      void connectWebSocket();
      sendResponse({ ok: true });
      return;
    }
    if (msg?.type === 'SIGN_OUT') {
      disconnectWebSocket();
      await chrome.storage.local.remove(['am_session_token', 'am_browser_token']);
      sendResponse({ ok: true });
      return;
    }
    sendResponse({ ok: false });
  })();
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WAKE_ALARM) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      void connectWebSocket();
    } else {
      try {
        ws.send('ping');
      } catch {
        void connectWebSocket();
      }
    }
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureBrowserId().then(() => connectWebSocket());
});

chrome.runtime.onStartup.addListener(() => {
  void connectWebSocket();
});

void connectWebSocket();
