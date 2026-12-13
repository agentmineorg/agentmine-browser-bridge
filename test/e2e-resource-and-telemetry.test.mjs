import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { findChromiumExecutable } from '../scripts/launch-agent-browser.mjs';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';
import { createRepairBatcher } from '../../agentmine-kit/packages/telemetry-repair/src/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');

function startLocalRelay() {
  const instances = new Map();
  const makeSql = () => {
    const db = new DatabaseSync(':memory:');
    return {
      exec(sql, ...params) {
        if (params.length === 0 && sql.trim().includes(';\n')) {
          db.exec(sql);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(sql);
        if (/^\s*SELECT\b/i.test(sql)) {
          const rows = stmt.all(...params);
          return { toArray: () => rows, one: () => rows[0] };
        }
        stmt.run(...params);
        return { toArray: () => [] };
      },
    };
  };
  const env = {
    WORKSPACE_RELAY: {
      getByName(name) {
        if (!instances.has(name)) {
          instances.set(name, new WorkspaceRelayDO({ storage: { sql: makeSql() }, getWebSockets: () => [] }, {}));
        }
        const inst = instances.get(name);
        return { fetch: (req) => inst.fetch(req) };
      },
    },
  };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const origin = `http://127.0.0.1:${server.address().port}`;
    const webRes = await worker.fetch(
      new Request(origin + req.url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      }),
      env
    );
    res.statusCode = webRes.status;
    webRes.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(Buffer.from(await webRes.arrayBuffer()));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('Layer-1 E2E: Zero Workspace UI, Resource Budgets, Lazy Assistant, Health Keepalive, & Telemetry Auto-Repair Pipeline', async (t) => {
  const exe = findChromiumExecutable();
  if (!exe) {
    t.skip('No local Chromium binary found');
    return;
  }

  // 1. Static bundle budget check (must stay lean for Android Quetta)
  const mainJsBytes = fs.statSync(path.join(EXT_DIR, 'popup/bridge-ui.js')).size;
  const cssBytes = fs.statSync(path.join(EXT_DIR, 'popup/bridge-ui.css')).size;
  assert.ok(mainJsBytes <= 85_000, `bridge-ui.js (${mainJsBytes}B) exceeded 85KB mobile budget`);
  assert.ok(cssBytes <= 28_000, `bridge-ui.css (${cssBytes}B) exceeded 28KB budget`);

  const relay = await startLocalRelay();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-e2e-res-'));
  const tmpInbox = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-tel-inbox-'));

  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: exe,
    headless: true,
    viewport: { width: 390, height: 844 },
    args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`, '--no-sandbox'],
  });

  try {
    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const extId = new URL(sw.url()).host;

    const page = await ctx.newPage();
    const pageErrors = [];
    const loadedChunkUrls = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (r) => {
      if (r.url().includes('/popup/chunks/')) loadedChunkUrls.push(r.url());
    });

    await page.goto(`chrome-extension://${extId}/popup/popup.html?tab=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#auth-card:not(.hidden)');

    // 2. Zero "Workspace" anywhere in visible UI text
    const authText = await page.evaluate(() => document.body.innerText);
    assert.doesNotMatch(authText, /\bworkspace(s)?\b/i, 'Sign-In screen must NOT contain legacy "Workspace" copy');

    // Enter Local Mode (1-tap inside Advanced)
    await page.click('#advanced-auth-summary');
    await page.click('#local-only-btn');
    await page.waitForSelector('#dash:not(.hidden)');

    const dashText = await page.evaluate(() => document.body.innerText);
    assert.doesNotMatch(dashText, /\bworkspace(s)?\b/i, 'Folders dashboard must NOT contain legacy "Workspace" copy');

    // 3. Mobile DOM & Heap Resource Budgets + Zero Mobile Backdrop Blur
    const stats = await page.evaluate(() => {
      const all = [...document.querySelectorAll('*')];
      const blurEls = all.filter((el) => {
        const bf = getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter || '';
        return bf && bf !== 'none';
      });
      return {
        domCount: all.length,
        heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : 0,
        blurCount: blurEls.length,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    assert.ok(stats.domCount <= 600, `DOM element count (${stats.domCount}) exceeded 600 budget`);
    assert.ok(stats.heapMB <= 12, `JS Heap (${stats.heapMB}MB) exceeded 12MB budget`);
    assert.equal(stats.blurCount, 0, 'Mobile viewport must have 0 GPU backdrop-filter blur layers');
    assert.ok(stats.overflowX <= 1, `Horizontal overflow detected: ${stats.overflowX}px`);

    // 4. Lazy-Loaded Assistant Check: assistant chunk NOT loaded yet!
    assert.equal(
      loadedChunkUrls.some((u) => u.includes('assistant-lazy')),
      false,
      'assistant-lazy chunk must NOT load on initial Folders view'
    );
    await page.click('[data-mobile-tab="assistant"]');
    await page.waitForSelector('#v3-asst-folder option', { state: 'attached' });
    assert.equal(
      loadedChunkUrls.some((u) => u.includes('assistant-lazy')),
      true,
      'assistant-lazy chunk must load on demand when Assistant tab is opened'
    );

    // 5. Health Tab: Resource Monitor + Configurable Keepalive + UX Friction Detection
    await page.click('[data-mobile-tab="health"]');
    await page.waitForSelector('#health-resources-grid .ag-kv-item');
    await page.selectOption('#health-keepalive-mode', 'on_demand');
    await page.click('#health-save-keepalive-btn');
    await page.waitForTimeout(200);
    const badgeText = (await page.textContent('#health-keepalive-badge')) || '';
    assert.match(badgeText, /Low-RAM On-Demand/i);

    // Trigger rage click (3 rapid clicks) on Refresh button and verify telemetry captures it
    for (let i = 0; i < 3; i += 1) {
      await page.click('#health-refresh-btn');
    }
    await page.waitForTimeout(200);
    const eventsText = (await page.textContent('#health-events-list')) || '';
    assert.match(eventsText, /ux_rage_click/i, 'Telemetry must capture Layer-1 rage clicks automatically');

    // 6. Cloud Telemetry Ingest -> SQLite -> Disk Batching E2E
    const createRes = await fetch(`${relay.origin}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Telemetry Test Folder', ownerName: 'Tester' }),
    });
    const created = await createRes.json();
    const folderId = created.workspace.id;
    const ownerToken = created.owner.token;

    const ingestRes = await fetch(`${relay.origin}/api/v1/workspaces/${encodeURIComponent(folderId)}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        app: 'agentmine-browser-bridge',
        version: '3.1.0',
        platform: 'Android Quetta (Mobile)',
        events: [
          { category: 'ux_rage_click', severity: 'warn', message: 'User rage-clicked #save with Bearer abb_usr_ws_12345678_secretsecretsecretsecretsecret' },
          { category: 'tab_eviction', severity: 'warn', message: 'Page evicted by Android Quetta' },
        ],
      }),
    });
    assert.equal(ingestRes.status, 200);
    const pullRes = await fetch(`${relay.origin}/api/v1/workspaces/${encodeURIComponent(folderId)}/telemetry`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const pulled = await pullRes.json();
    assert.equal(pulled.events.length, 2);
    assert.ok(!JSON.stringify(pulled.events).includes('abb_usr_'), 'Cloud telemetry must redact tokens');

    // Batch to disk via @agentmine/telemetry-repair
    const batcher = createRepairBatcher({
      app: 'agentmine-browser-bridge',
      version: '3.1.0',
      config: { adapter: 'disk_only', inboxRoot: tmpInbox, autoDispatch: false },
    });
    batcher.ingest(pulled.events);
    const flushed = await batcher.flushBatch({ dispatch: false });
    assert.ok(fs.existsSync(flushed.batch.diskPath));
    assert.equal(flushed.batch.issues.length, 2);

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
  } finally {
    await ctx.close();
    await relay.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    fs.rmSync(tmpInbox, { recursive: true, force: true });
  }
});

test('Layer-1 Build Guard: Chrome Web Store build (--cws) strips 100% of telemetry code and Health UI', () => {
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-ui.mjs'), '--cws'], { cwd: ROOT, stdio: 'pipe' });
    const cwsHtml = fs.readFileSync(path.join(EXT_DIR, 'popup/popup.html'), 'utf8');
    const cwsJs = fs.readFileSync(path.join(EXT_DIR, 'popup/bridge-ui.js'), 'utf8');
    assert.doesNotMatch(cwsHtml, /health-resources-grid|data-mobile-tab="health"/);
    assert.doesNotMatch(cwsJs, /abb_telemetry_buf_v1|ux_rage_click|health-resources-grid/);
    assert.ok(Buffer.byteLength(cwsJs, 'utf8') <= 65_000, `CWS bridge-ui.js should stay <= 65KB (got ${Buffer.byteLength(cwsJs, 'utf8')}B)`);
  } finally {
    // Always restore default dev/telemetry build
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-ui.mjs')], { cwd: ROOT, stdio: 'pipe' });
  }
});
