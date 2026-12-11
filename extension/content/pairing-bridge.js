(() => {
  if (window.__ABB_PAIRING_BRIDGE_LOADED__) return;
  window.__ABB_PAIRING_BRIDGE_LOADED__ = true;

  const PAIRING_MODAL_HOST_ID = 'agentmine-browser-bridge-pairing-modal-host';
  const EXT_VERSION = (() => {
    try {
      return chrome.runtime.getManifest()?.version || 'dev';
    } catch {
      return 'dev';
    }
  })();
  let pairingModalOpen = false;

  function showPairingConsentModal({ appName, requesterOrigin, allowDomains }) {
    return new Promise((resolve) => {
      if (pairingModalOpen) {
        resolve({ approved: false, reason: 'A permission request is already open.' });
        return;
      }
      pairingModalOpen = true;

      const existing = document.getElementById(PAIRING_MODAL_HOST_ID);
      if (existing) existing.remove();

      const host = document.createElement('div');
      host.id = PAIRING_MODAL_HOST_ID;
      host.style.all = 'initial';
      host.style.position = 'fixed';
      host.style.inset = '0';
      host.style.zIndex = '2147483647';

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .backdrop {
          position: fixed; inset: 0; background: rgba(2, 6, 23, 0.72);
          backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .modal {
          width: 100%; max-width: 420px; background: #0f172a; color: #f8fafc;
          border: 1px solid rgba(56, 189, 248, 0.45); border-radius: 16px; padding: 20px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
        .badge {
          display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700;
          padding: 4px 10px; border-radius: 999px; background: rgba(34, 197, 94, 0.16); color: #86efac;
          border: 1px solid rgba(34, 197, 94, 0.35); margin-bottom: 10px;
        }
        h2 { margin: 0 0 8px; font-size: 17px; line-height: 1.3; color: #ffffff; }
        p { margin: 0 0 12px; font-size: 13px; color: #cbd5e1; line-height: 1.45; }
        .box {
          background: rgba(15, 23, 42, 0.8); border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 12px; padding: 11px 12px; margin-bottom: 14px; font-size: 12.5px;
        }
        .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
        .row:last-child { margin-bottom: 0; }
        .lbl { color: #94a3b8; }
        .val { color: #38bdf8; font-weight: 700; word-break: break-all; text-align: right; }
        .safe { font-size: 11.5px; color: #94a3b8; margin-bottom: 16px; line-height: 1.4; }
        .actions { display: flex; gap: 8px; }
        button {
          flex: 1; border: none; border-radius: 10px; padding: 11px 14px; font-size: 13px;
          font-weight: 700; cursor: pointer;
        }
        .approve { background: linear-gradient(135deg, #22c55e, #10b981); color: #052e16; }
        .deny { background: #1e293b; color: #e2e8f0; border: 1px solid rgba(148, 163, 184, 0.28); flex: 0.65; }
      `;

      const backdrop = document.createElement('div');
      backdrop.className = 'backdrop';
      const modal = document.createElement('div');
      modal.className = 'modal';

      const badge = document.createElement('div');
      badge.className = 'badge';
      badge.textContent = `Browser Bridge v${EXT_VERSION} · 1-Click Approval`;

      const h2 = document.createElement('h2');
      h2.textContent = `Allow ${appName} to access ${allowDomains.length} site${allowDomains.length === 1 ? '' : 's'}?`;

      const desc = document.createElement('p');
      desc.textContent = `${requesterOrigin} is requesting permission to connect with your browser profile strictly on the sites listed below.`;

      const box = document.createElement('div');
      box.className = 'box';

      const r1 = document.createElement('div');
      r1.className = 'row';
      const l1 = document.createElement('span');
      l1.className = 'lbl';
      l1.textContent = 'Allowed sites';
      const v1 = document.createElement('span');
      v1.className = 'val';
      v1.textContent = allowDomains.join(', ');
      r1.append(l1, v1);

      const r2 = document.createElement('div');
      r2.className = 'row';
      const l2 = document.createElement('span');
      l2.className = 'lbl';
      l2.textContent = 'Requesting app';
      const v2 = document.createElement('span');
      v2.className = 'val';
      v2.textContent = requesterOrigin;
      r2.append(l2, v2);

      box.append(r1, r2);

      const safe = document.createElement('div');
      safe.className = 'safe';
      safe.textContent =
        'Only these sites are enabled. Other tabs, passwords, payments, and banking remain permanently blocked. Pause or revoke anytime in 1 click.';

      const actions = document.createElement('div');
      actions.className = 'actions';

      const denyBtn = document.createElement('button');
      denyBtn.type = 'button';
      denyBtn.className = 'deny';
      denyBtn.textContent = 'Cancel';

      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'approve';
      okBtn.textContent = 'Allow Access';

      const cleanup = (result) => {
        pairingModalOpen = false;
        host.remove();
        resolve(result);
      };

      denyBtn.addEventListener('click', () => cleanup({ approved: false, cancelled: true }));
      okBtn.addEventListener('click', () => cleanup({ approved: true }));
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) cleanup({ approved: false, cancelled: true });
      });

      actions.append(denyBtn, okBtn);
      modal.append(badge, h2, desc, box, safe, actions);
      backdrop.appendChild(modal);
      shadow.append(style, backdrop);
      (document.documentElement || document.body).appendChild(host);
    });
  }

  window.addEventListener('message', async (ev) => {
    if (ev.source !== window || !ev.data || typeof ev.data !== 'object') return;
    const msg = ev.data;

    if (msg.type === 'ABB_EXT_PING') {
      window.postMessage(
        {
          type: 'ABB_EXT_PONG',
          requestId: msg.requestId || '',
          installed: true,
          version: EXT_VERSION,
        },
        window.location.origin
      );
      return;
    }

    if (msg.type === 'ABB_RETURN_TO_EXTENSION') {
      const origin = window.location.origin;
      const trustedAuth =
        origin === 'https://auth.agentmine.org' ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (!trustedAuth) return;
      chrome.runtime.sendMessage({ type: 'abb_return_to_extension', inTab: Boolean(msg.inTab) }).catch(() => {});
      return;
    }

    if (msg.type === 'ABB_AUTH_HANDOFF') {
      const origin = window.location.origin;
      const trustedAuth =
        origin === 'https://auth.agentmine.org' ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (!trustedAuth) return;
      const requestId = String(msg.requestId || '');
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'abb_account_set_session',
          sessionToken: String(msg.sessionToken || '').trim(),
          user: msg.user || null,
          workspaces: Array.isArray(msg.workspaces) ? msg.workspaces : [],
        });
        window.postMessage(
          { type: 'ABB_AUTH_ACK', requestId, ok: Boolean(res?.ok), error: res?.error || null },
          window.location.origin
        );
      } catch (err) {
        window.postMessage(
          { type: 'ABB_AUTH_ACK', requestId, ok: false, error: err?.message || 'Auth handoff failed.' },
          window.location.origin
        );
      }
      return;
    }

    if (msg.type === 'ABB_PAIR_REQUEST') {
      const requestId = String(msg.requestId || '');
      const browserToken = String(msg.browserToken || '').trim();
      const relayOrigin = String(msg.relayOrigin || 'https://bridge.agentmine.org').trim();
      const appName = String(msg.appName || window.location.hostname || 'External App').slice(0, 60);
      const allowDomains = Array.isArray(msg.allowDomains)
        ? msg.allowDomains.map((d) => String(d || '').trim().toLowerCase()).filter(Boolean)
        : [];
      const openUrl = String(msg.openUrl || '').trim();
      const browserName = String(msg.browserName || '').trim();
      const isGrantMode = msg.mode === 'grant_app' || !browserToken;

      if (allowDomains.length === 0 || (!isGrantMode && !browserToken.startsWith('abb_ext_'))) {
        window.postMessage(
          { type: 'ABB_PAIR_RESULT', requestId, ok: false, error: 'Invalid pairing request.' },
          window.location.origin
        );
        return;
      }

      const decision = await showPairingConsentModal({
        appName,
        requesterOrigin: window.location.origin,
        allowDomains,
      });

      if (!decision.approved) {
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: false,
            cancelled: Boolean(decision.cancelled),
            error: decision.reason || 'Permission cancelled by user.',
          },
          window.location.origin
        );
        return;
      }

      try {
        const res = isGrantMode
          ? await chrome.runtime.sendMessage({
              type: 'abb_grant_app_access',
              appName,
              role: msg.role || 'operator',
              relayOrigin,
              allowDomains,
              openUrl,
              openActive: Boolean(msg.openActive),
              browserName,
              requesterOrigin: window.location.origin,
            })
          : await chrome.runtime.sendMessage({
              type: 'abb_approve_app_pairing',
              browserToken,
              relayOrigin,
              allowDomains,
              openUrl,
              openActive: Boolean(msg.openActive),
              browserName,
              requesterOrigin: window.location.origin,
            });
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: Boolean(res?.ok),
            error: res?.error || null,
            agentToken: res?.agentToken || null,
            agentId: res?.agentId || null,
            workspaceId: res?.workspaceId || null,
            relayOrigin: res?.relayOrigin || relayOrigin,
            browserId: res?.browserId || null,
            browserName: res?.browserName || browserName,
            allowedDomains: res?.allowedDomains || allowDomains,
            openedTabId: res?.openedTabId ?? null,
          },
          window.location.origin
        );
      } catch (err) {
        window.postMessage(
          {
            type: 'ABB_PAIR_RESULT',
            requestId,
            ok: false,
            error: err?.message || 'Error activating pairing in the extension.',
          },
          window.location.origin
        );
      }
    }
  });
})();
