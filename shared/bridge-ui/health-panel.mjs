/**
 * Modular Health & Telemetry Panel (built on @agentmine/telemetry-repair/client).
 * Wrapped behind `if (__ENABLE_TELEMETRY__)` in app.mjs so Chrome Web Store builds
 * (`BUILD_TELEMETRY=0`) strip 100% of this module with zero runtime bytes.
 */
import { createTelemetryClient } from '../../../agentmine-kit/packages/telemetry-repair/src/client.mjs';

const $ = (id) => document.getElementById(id);

function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function initHealthPanel(ctx) {
  let page = 1;
  const pageSize = 6;

  const client = createTelemetryClient({
    app: 'agentmine-browser-bridge',
    version: ctx.version || '3.1.0',
    storageKey: 'abb_telemetry_buf_v1',
    getRoute: () => ctx.getActiveRoute(),
    enableUxFriction: true,
    enableEvictionCheck: true,
    autoFlushIntervalMs: 0, // Zero idle polling timers (Android Quetta safe!)
    onEvent: () => {
      if (ctx.isHealthVisible()) render();
    },
  });

  async function render() {
    const resSnap = client.snapshotResources();
    let swTel = null;
    if (ctx.isExt) {
      try {
        const res = await ctx.sendBg({ type: 'abb_get_telemetry' });
        swTel = res?.telemetry || null;
      } catch {}
    }

    const platformLabel = swTel?.platform?.summary || client.platform.label;
    const keepalive = swTel?.keepalive || {
      mode: 'auto',
      effectiveMode: client.platform.isMobile ? 'on_demand' : 'always_on',
      pingIntervalSec: client.platform.isMobile ? 0 : 25,
      reason: ctx.isExt ? 'Detecting keepalive state...' : 'Web Dashboard uses hibernatable WebSockets (0 polling).',
    };

    if ($('health-platform-badge')) $('health-platform-badge').textContent = platformLabel;
    if ($('health-keepalive-badge')) {
      const isLowRam = keepalive.effectiveMode === 'on_demand';
      $('health-keepalive-badge').textContent = isLowRam ? 'Low-RAM On-Demand' : 'Always-On';
      $('health-keepalive-badge').className = `badge ${isLowRam ? 'ok' : 'info'}`;
    }
    if ($('health-keepalive-reason')) $('health-keepalive-reason').textContent = keepalive.reason || '';
    if ($('health-keepalive-mode')) $('health-keepalive-mode').value = keepalive.mode || 'auto';
    if ($('health-ping-interval')) $('health-ping-interval').value = String(keepalive.pingIntervalSec ?? 25);

    const grid = $('health-resources-grid');
    if (grid) {
      const cells = [
        { k: 'JS Heap', v: resSnap.heapUsedMB !== null ? `${resSnap.heapUsedMB} MB / ${resSnap.heapTotalMB} MB` : 'N/A (Browser restricted)' },
        { k: 'DOM Elements', v: `${resSnap.domTotal} total (${resSnap.domVisible} visible)` },
        { k: 'Background Pings', v: swTel ? `${swTel.wsPingCount} sent (${keepalive.pingIntervalSec ? `${keepalive.pingIntervalSec}s` : 'Off'})` : 'Web Mode (0)' },
        { k: 'WS Reconnects', v: swTel ? `${swTel.wsReconnectCount} (connects: ${swTel.wsConnectCount})` : '—' },
        { k: 'Relay Socket', v: swTel ? (swTel.cloudConnected ? 'Connected' : `Sleeping (${swTel.lastDisconnectReason || 'idle'})`) : 'Console WS' },
        { k: 'Active Tabs', v: swTel ? String(swTel.activeTabsCount || 0) : '—' },
      ];
      grid.innerHTML = cells
        .map((c) => `<div class="ag-kv-item"><span class="ag-kv-label">${esc(c.k)}</span><span class="ag-kv-val">${esc(c.v)}</span></div>`)
        .join('');
    }

    const events = client.getEvents();
    const swErrors = (swTel?.recentErrors || []).map((e, i) => ({
      id: `sw_${i}`,
      ts: e.ts,
      category: 'runtime_error',
      severity: 'error',
      message: `[SW:${e.context}] ${e.message}`,
      target: e.context,
    }));
    const combined = [...events, ...swErrors];
    if ($('health-events-count')) $('health-events-count').textContent = String(combined.length);

    const listEl = $('health-events-list');
    const pagerEl = $('health-events-pager');
    if (listEl) {
      if (combined.length === 0) {
        listEl.innerHTML = `<div class="muted small">Zero errors or UX frictions captured in this session.</div>`;
        if (pagerEl) pagerEl.innerHTML = '';
        return;
      }
      const totalPages = Math.max(1, Math.ceil(combined.length / pageSize));
      page = Math.min(page, totalPages);
      const slice = combined.slice((page - 1) * pageSize, page * pageSize);
      listEl.innerHTML = slice
        .map(
          (ev) => `
          <div class="item-card">
            <div class="item-head">
              <strong>${esc(ev.category)}</strong>
              <span class="badge ${ev.severity === 'error' || ev.severity === 'critical' ? 'err' : ev.severity === 'warn' ? 'warn' : 'info'}">${esc(ev.severity)}</span>
            </div>
            <div class="small">${esc(ev.message)}</div>
            <div class="muted small">${esc(ev.ts?.slice(0, 19).replace('T', ' ') || '')}${ev.target ? ` · ${esc(ev.target)}` : ''}${ev.platform ? ` · ${esc(ev.platform)}` : ''}</div>
          </div>`
        )
        .join('');
      if (pagerEl) {
        pagerEl.innerHTML =
          totalPages > 1
            ? `<span>Page ${page} of ${totalPages}</span><div class="row"><button type="button" class="sm" id="health-prev-btn" ${page <= 1 ? 'disabled' : ''}>Prev</button><button type="button" class="sm" id="health-next-btn" ${page >= totalPages ? 'disabled' : ''}>Next</button></div>`
            : `<span>Showing ${slice.length} of ${combined.length}</span>`;
        $('health-prev-btn')?.addEventListener('click', () => { page = Math.max(1, page - 1); render(); });
        $('health-next-btn')?.addEventListener('click', () => { page = Math.min(totalPages, page + 1); render(); });
      }
    }
  }

  $('health-refresh-btn')?.addEventListener('click', () => render());

  $('health-save-keepalive-btn')?.addEventListener('click', async () => {
    if (!ctx.isExt) {
      ctx.showBanner('ok', 'Web Dashboard uses hibernatable WebSockets with zero polling.', 2800);
      return;
    }
    const mode = $('health-keepalive-mode')?.value || 'auto';
    const pingIntervalSec = Number($('health-ping-interval')?.value ?? 25);
    const res = await ctx.sendBg({ type: 'abb_set_keepalive', mode, pingIntervalSec });
    if (res?.ok) {
      ctx.showBanner('ok', `Keepalive updated: ${res.keepalive?.reason || mode}`, 3200);
      render();
    } else {
      ctx.showBanner('err', res?.error || 'Could not update keepalive.', 3500);
    }
  });

  $('health-flush-btn')?.addEventListener('click', async () => {
    if (!ctx.isCloudReady()) {
      ctx.showBanner('warn', 'Sign in to Cloud Sync to upload telemetry, or tap Export JSON.', 3500);
      return;
    }
    const url = `${ctx.getApiOrigin()}${ctx.folderPath('/telemetry')}`;
    const res = await client.flush({ customUrl: url });
    if (res.ok) {
      ctx.showBanner('ok', res.sent > 0 ? `Sent ${res.sent} event(s) to Auto-Repair Cloud Inbox.` : 'All captured events were already uploaded.', 3200);
    } else {
      ctx.showBanner('err', `Upload failed (${res.error || res.status || 'network'}).`, 3500);
    }
  });

  $('health-export-btn')?.addEventListener('click', () => {
    const payload = JSON.stringify({ app: 'agentmine-browser-bridge', exportedAt: new Date().toISOString(), resources: client.snapshotResources(), events: client.getEvents() }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bridge-telemetry-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    ctx.showBanner('ok', 'Telemetry JSON exported.', 2500);
  });

  $('health-clear-btn')?.addEventListener('click', () => {
    client.clear();
    page = 1;
    render();
    ctx.showBanner('ok', 'Telemetry buffer cleared.', 2000);
  });

  return {
    client,
    render,
    recordError: (msg, meta) => client.recordError(msg, meta),
    recordRpcError: (method, err, status) => client.recordRpcError(method, err, status),
    markNetworkActivity: () => client.markNetworkActivity(),
    markFlowCompleted: () => client.markFlowCompleted(),
  };
}
