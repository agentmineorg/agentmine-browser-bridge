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
    assert.ok(Buffer.byteLength(cwsJs, 'utf8') <= 75_000, `CWS bridge-ui.js should stay <= 75KB (got ${Buffer.byteLength(cwsJs, 'utf8')}B)`);
  } finally {
    // Always restore default dev/telemetry build
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-ui.mjs')], { cwd: ROOT, stdio: 'pipe' });
  }
});

test('Layer-1 Interactive Gate (Android Quetta 360px & 390px): 0 clipped top-bar buttons, real Pause/Resume toggle, Refresh feedback, non-sticky Folder switcher, inline Share, & 0 dead clicks', async (t) => {
  const exe = findChromiumExecutable();
  if (!exe) {
    t.skip('No local Chromium binary found');
    return;
  }

  const relay = await startLocalRelay();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-e2e-inter-'));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: exe,
    headless: true,
    viewport: { width: 360, height: 800 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Quetta/1.4.0 Chrome/128.0.0.0 Mobile Safari/537.36',
    args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`, '--no-sandbox'],
  });

  const assertCleanTopBar = async (page, label) => {
    const res = await page.evaluate(() => {
      const bar = document.getElementById('top-bar');
      const br = bar.getBoundingClientRect();
      const items = [...bar.querySelectorAll('h1, select, button')]
        .filter((el) => !el.classList.contains('hidden') && el.offsetParent !== null)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.id || el.className, x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) };
        })
        .sort((a, b) => a.x - b.x);
      const clipped = items.filter((i) => i.x < 0 || i.right > window.innerWidth + 1);
      const overlaps = [];
      for (let k = 1; k < items.length; k += 1) {
        if (items[k - 1].right > items[k].x + 1) overlaps.push([items[k - 1].id, items[k].id]);
      }
      return {
        vw: window.innerWidth,
        scrollW: document.documentElement.scrollWidth,
        barH: Math.round(br.height),
        clipped,
        overlaps,
        items,
      };
    });
    assert.ok(res.barH <= 48, `[${label}] Top bar height ${res.barH} > 48px`);
    assert.ok(res.scrollW <= res.vw + 1, `[${label}] Horizontal overflow ${res.scrollW} > ${res.vw}`);
    assert.deepEqual(res.clipped, [], `[${label}] Clipped top-bar controls: ${JSON.stringify(res.clipped)}`);
    assert.deepEqual(res.overlaps, [], `[${label}] Overlapping top-bar controls: ${JSON.stringify(res.overlaps)}`);
  };

  try {
    let [sw] = ctx.serviceWorkers();
    if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const extId = new URL(sw.url()).host;

    const ws = await (
      await fetch(`${relay.origin}/api/v1/workspaces`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Very Long Mobile Folder Name', ownerName: 'Founder' }),
      })
    ).json();

    const page = await ctx.newPage();
    const pageErrors = [];
    let promptCalled = false;
    await page.addInitScript(() => {
      window.prompt = () => {
        window.__PROMPT_CALLED__ = true;
        return null;
      };
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // 1. Signed-Out screen at 360px (Quetta mobile): Pause/Refresh/SidePanel/Popout MUST be hidden, 0 clipped items
    await page.goto(`chrome-extension://${extId}/popup/popup.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#auth-card:not(.hidden)');
    await assertCleanTopBar(page, 'Signed-Out 360px');
    assert.equal(await page.isHidden('#v3-pause-all-btn'), true, 'Pause All must stay hidden on Sign-In screen');
    assert.equal(await page.isHidden('#top-refresh-btn'), true, 'Refresh must stay hidden on Sign-In screen');
    assert.equal(await page.isHidden('#sidepanel-btn'), true, 'Side Panel must stay hidden on Android Quetta');
    assert.equal(await page.isHidden('#popout-btn'), true, 'Popout must stay hidden on mobile viewports');

    // 2. Local Mode at 360px: verify Linux-style protected tree, 0 top-bar folder split, status-tag vs button separation, & 0 dead clicks
    await page.click('#advanced-auth-summary');
    await page.click('#local-only-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    await assertCleanTopBar(page, 'Local Mode 360px');

    // ZERO competing top-bar folder dropdown!
    assert.equal(await page.locator('#top-bar select').count(), 0, 'Top bar must NOT have a competing second-tier folder dropdown');

    // Linux-style protected standard tree exists at Root (/projects, /sites, /ai, /templates) and has NO Delete button on system folders
    const rootText = (await page.textContent('#v3-graph-list')) || '';
    for (const dir of ['/projects', '/sites', '/ai', '/templates']) {
      assert.ok(rootText.includes(dir), `Root Explorer must show protected standard directory ${dir}`);
    }
    assert.equal(await page.locator('[data-v3-del-folder="fld_sys_projects"]').count(), 0, 'Protected system folder /projects must NOT expose Delete');

    // Status tags must be visually distinct from clickable buttons (borderless & pointer-events: none)
    const tagStyle = await page.evaluate(() => {
      const el = document.querySelector('#v3-graph-list .status-tag');
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { borderStyle: cs.borderTopStyle, pointerEvents: cs.pointerEvents };
    });
    assert.deepEqual(tagStyle, { borderStyle: 'none', pointerEvents: 'none' }, 'Status tags must be borderless non-interactive indicators');

    // OS File Explorer navigation: Open /projects -> create subfolder inside /projects (no flat folder <select>!) -> Rename -> Share -> verify member visibly renders!
    await page.click('[data-exp-nav="fld_sys_projects"]');
    await page.waitForFunction(() => (document.querySelector('#exp-breadcrumbs')?.textContent || '').includes('projects'));
    await page.click('[data-open-composer="folder"]');
    await page.waitForSelector('#v3-folder-form', { state: 'visible' });
    await page.fill('#v3-folder-name', 'Weekly Content');
    await page.click('#v3-folder-form button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('Weekly Content'));

    // Rename subfolder inline
    await page.click('[data-v3-rename-folder]');
    await page.waitForSelector('[data-inline-rename-form]', { state: 'visible' });
    await page.fill('[data-inline-rename-form] input[name="name"]', 'Weekly Shorts');
    await page.click('[data-inline-rename-form] button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('Weekly Shorts'));

    // Multi-actor + multi-action + multi-site + duration expiry Rule Builder inside /projects
    await page.click('[data-open-composer="rule"]');
    await page.waitForSelector('#v3-sentence-form', { state: 'visible' });
    await page.click('[data-rule-toggle-actor="claude"]');
    await page.click('[data-rule-toggle-action="publish"]');
    await page.click('[data-rule-expiry-mode="duration"]');
    await page.fill('#v3-rule-domain', 'business.facebook.com, studio.youtube.com');
    await page.click('#v3-rule-save-btn');
    await page.waitForFunction(() => {
      const txt = document.querySelector('#v3-graph-list')?.textContent || '';
      return txt.includes('Assistant, Claude') && txt.includes('business.facebook.com');
    });

    // Dynamic AI Model Composer in /ai (no duplicate Layer picker, auto-named label, modern Gemini 4 Neon selector!)
    await page.click('[data-exp-nav="fld_root"]');
    await page.click('[data-exp-nav="fld_sys_ai"]');
    await page.click('[data-open-composer="ai"]');
    await page.waitForSelector('#v3-key-form', { state: 'visible' });
    assert.equal(await page.isVisible('#v3-key-model-select'), true, 'AI Model composer must offer a live model dropdown');
    assert.equal(await page.isVisible('#v3-key-url'), false, 'Raw API Base URL must stay collapsed under Advanced for standard providers');
    await page.click('#v3-key-form button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('gemini-4-neon'));

    // Verify Sites current-tab buttons are disabled when no website tab is active (zero silent dead clicks!)
    await page.click('#folders-subtab-bar button[data-folder-subtab="sites"]');
    assert.equal(await page.isDisabled('#cur-allow-confirm-btn'), true);
    assert.equal(await page.isDisabled('#cur-allow-auto-btn'), true);
    assert.equal(await page.isDisabled('#cur-block-btn'), true);

    // Verify Access & Browsers hide Cloud-only forms in Local Mode and show 1-tap Sign In CTA
    await page.click('#folders-subtab-bar button[data-folder-subtab="access"]');
    assert.equal(await page.isHidden('#add-agent-form'), true);
    assert.equal(await page.isVisible('#access-local-cta'), true);
    await page.click('#copy-mcp-url-btn');
    await page.waitForSelector('#status-banner:not(.hidden)');
    await page.click('#folders-subtab-bar button[data-folder-subtab="browsers"]');
    assert.equal(await page.isHidden('#add-browser-form'), true);
    assert.equal(await page.isVisible('#browsers-local-cta'), true);

    // Verify Assistant empty submit shows warning banner (zero silent dead click!)
    await page.click('[data-mobile-tab="assistant"]');
    await page.waitForSelector('#v3-asst-folder option', { state: 'attached' });
    await page.click('#v3-asst-run-btn');
    await page.waitForFunction(() => /enter a task prompt/i.test(document.querySelector('#status-banner-text')?.textContent || ''));

    // 3. Cloud Mode at 360px AND 390px: 0 clipped buttons!
    await page.evaluate(
      async ({ origin, ws }) => {
        await chrome.storage.local.set({
          abb_state_v1: {
            allowlist: { 'business.facebook.com': { enabled: true, level: 'confirm' } },
            globalPaused: false,
            localOnlyMode: false,
            cloudRelay: {
              enabled: true,
              relayOrigin: origin,
              workspaceId: ws.workspace.id,
              workspaceName: ws.workspace.name,
              browserId: ws.browser.id,
              browserName: 'Android Quetta',
              browserToken: ws.browser.token,
              ownerToken: ws.owner.token,
              defaultAgentToken: ws.defaultAgent.token,
            },
            savedWorkspaces: [],
            connectedApps: [],
            auditLog: [],
          },
        });
      },
      { origin: relay.origin, ws }
    );
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#dash:not(.hidden)');
    await assertCleanTopBar(page, 'Cloud Mode 360px');

    await page.setViewportSize({ width: 390, height: 844 });
    await assertCleanTopBar(page, 'Cloud Mode 390px');

    // 4. Pause All -> Resume All -> Pause All MUST toggle both directions cleanly!
    assert.equal((await page.textContent('#v3-pause-all-btn')).trim(), 'Pause All');
    await page.click('#v3-pause-all-btn');
    await page.waitForFunction(() => document.getElementById('v3-pause-all-btn')?.textContent?.trim() === 'Resume All');
    await page.click('#v3-pause-all-btn');
    await page.waitForFunction(() => document.getElementById('v3-pause-all-btn')?.textContent?.trim() === 'Pause All');

    // 5. Refresh button gives visible "Synced." confirmation!
    await page.click('#top-refresh-btn');
    await page.waitForFunction(() => /synced/i.test(document.querySelector('#status-banner-text')?.textContent || ''));

    // 6. Inline Share Folder works WITHOUT window.prompt() AND visibly renders invited member + Copy Invite + Remove!
    await page.click('#mobile-bottom-nav button[data-mobile-tab="folders"]');
    await page.click('#folders-subtab-bar button[data-folder-subtab="rules"]');
    await page.click('[data-exp-nav="fld_root"]');
    await page.click('[data-v3-share-folder="fld_sys_projects"]');
    await page.waitForSelector('.inline-share-form', { state: 'visible' });
    await page.fill('.inline-share-form input[name="email"]', 'teammate@example.com');
    await page.fill('.inline-share-form input[name="name"]', 'Alex');
    await page.click('.inline-share-form button[type="submit"]');
    await page.waitForFunction(() => {
      const txt = document.querySelector('#v3-graph-list')?.textContent || '';
      return txt.includes('Alex') && txt.includes('teammate@example.com') && txt.includes('Copy Invite');
    });
    promptCalled = await page.evaluate(() => Boolean(window.__PROMPT_CALLED__));
    assert.equal(promptCalled, false, 'Share Folder must NEVER use window.prompt()');

    // 7. Active Smart View shows active folders cleanly when 0 rules exist (never hides active folders!)
    await page.click('[data-v3-view="active"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('/projects'));

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(' | ')}`);
  } finally {
    await ctx.close();
    await relay.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
