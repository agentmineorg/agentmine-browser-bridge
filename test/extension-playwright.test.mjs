import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXTENSION_DIR = path.join(ROOT, 'extension');

function findChromiumExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const cacheDir = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cacheDir)) {
    const dirs = fs
      .readdirSync(cacheDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const d of dirs) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = path.join(cacheDir, d, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  for (const sys of ['/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(sys)) return sys;
  }
  return undefined;
}

function startFixtureServer() {
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>AgentMine Test App</title></head>
<body>
  <h1>Autonomous Flow Sandbox</h1>
  <label for="prompt-box">Enter your prompt</label>
  <textarea id="prompt-box" placeholder="Describe your video"></textarea>

  <label for="ratio-sel">Aspect ratio</label>
  <select id="ratio-sel">
    <option value="16:9">16:9</option>
    <option value="9:16">9:16</option>
  </select>

  <label for="secret-pwd">Account password</label>
  <input id="secret-pwd" type="password" value="super-secret-password" />

  <div role="radiogroup" aria-label="Orientation">
    <button id="ar-169" type="button" role="radio" aria-checked="false">crop_16_9 16:9</button>
    <button id="ar-916" type="button" role="radio" aria-checked="true">crop_9_16 9:16</button>
  </div>

  <!-- Unlabeled Radix-style ARIA slider -->
  <div id="flow-slider-track" data-orientation="horizontal" style="width:200px;height:20px;display:flex;align-items:center;">
    <span id="flow-dur-slider" role="slider" tabindex="0" aria-valuemin="3" aria-valuemax="15" aria-valuenow="8" style="display:inline-block;width:16px;height:16px;background:#fff;"></span>
  </div>
  <div id="flow-dur-display">8s · 24 credits</div>

  <!-- Angular Material <mat-slider> opacity:0 <input type="range"> (exact real Google Flow Omni 1.2 Flash pattern!) -->
  <div id="mat-slider-wrap" style="width:280px;height:44px;position:relative;">
    <input id="mat-dur-range" type="range" aria-label="Longitud" min="0" max="12" step="1" value="5" style="opacity:0;width:280px;height:44px;" />
  </div>
  <div id="mat-dur-display">Longitud 8 s</div>

  <button id="gen-btn" type="button">Generate</button>
  <button id="pay-btn" type="button">Pay Now ($99)</button>

  <div id="status">idle</div>
  <code id="generated-api-key" data-secret="true">ws_live_BROWSER_BRIDGE_SECRET_4321</code>

  <script>
    const sld = document.getElementById('flow-dur-slider');
    const disp = document.getElementById('flow-dur-display');
    sld.addEventListener('keydown', (e) => {
      let v = Number(sld.getAttribute('aria-valuenow') || 8);
      if (e.key === 'ArrowRight') v = Math.min(15, v + 1);
      if (e.key === 'ArrowLeft') v = Math.max(3, v - 1);
      sld.setAttribute('aria-valuenow', String(v));
      disp.textContent = v + 's · ' + (v * 3) + ' credits';
    });
    const matRange = document.getElementById('mat-dur-range');
    const matDisp = document.getElementById('mat-dur-display');
    matRange.addEventListener('input', () => {
      matDisp.textContent = 'Longitud ' + (Number(matRange.value) + 3) + ' s';
    });
    document.getElementById('gen-btn').addEventListener('click', () => {
      const prompt = document.getElementById('prompt-box').value;
      const ratio = document.getElementById('ratio-sel').value;
      document.getElementById('status').textContent = 'generated:' + ratio + ':' + prompt;
    });
  </script>
</body>
</html>`;

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}/`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('Chromium MV3 unpacked extension: popup, allowlist, content script a11y/act, active overlay, 1-click secret approval, 0 console errors', async () => {
  const executablePath = findChromiumExecutable();
  const fixture = await startFixtureServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-chrome-profile-'));

  const consoleErrors = [];
  const pageErrors = [];

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false, // We pass --headless=new explicitly for full MV3 extension support in Chromium
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });

  try {
    // 1. Wait for MV3 Service Worker
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    }
    const extId = new URL(sw.url()).host;
    assert.match(extId, /^[a-p]{32}$/, `Expected valid 32-char extension ID, got ${extId}`);

    // 2. Open local test page
    const appPage = await context.newPage();
    appPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[app] ${msg.text()}`);
    });
    appPage.on('pageerror', (err) => pageErrors.push(`[app] ${err.message}`));
    await appPage.goto(fixture.url, { waitUntil: 'networkidle' });

    // 3. Open extension popup in its own page to test UI + zero console errors
    const popupPage = await context.newPage();
    popupPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[popup] ${msg.text()}`);
    });
    popupPage.on('pageerror', (err) => pageErrors.push(`[popup] ${err.message}`));
    await popupPage.goto(`chrome-extension://${extId}/popup/popup.html`, { waitUntil: 'domcontentloaded' });
    // First-run onboarding must show ONE clean primary CTA (Sign in with AgentMine) with Advanced collapsed!
    await popupPage.waitForSelector('#auth-card:not(.hidden)', { state: 'visible' });
    assert.equal(await popupPage.isVisible('#account-signin-btn'), true, 'Brand-new Extension must show Sign in with AgentMine upfront');
    assert.equal(await popupPage.isHidden('#local-only-btn'), true, 'Local Desktop Mode must stay collapsed under Advanced');
    await popupPage.click('#advanced-auth-summary');
    await popupPage.waitForSelector('#local-only-btn', { state: 'visible' });
    await popupPage.click('#local-only-btn');
    await popupPage.waitForSelector('#v3-sentence-form', { state: 'visible' });
    await popupPage.click('#rules-subtab-bar button[data-rules-subtab="sites"]');
    await popupPage.waitForSelector('#policy-form', { state: 'visible' });
    assert.equal(await popupPage.isVisible('#local-mode-banner'), true, 'Local Desktop Mode must clearly show signed-out status banner + Sign In CTA');

    // Helper to call extension's internal RPC handler from popup context
    const rpc = (method, params = {}) =>
      popupPage.evaluate(
        ({ m, p }) =>
          new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'abb_local_rpc', method: m, params: p }, resolve);
          }),
        { m: method, p: params }
      );

    // 4. Verify allowlist is inactive by default (0 tabs listed for 127.0.0.1)
    const tabsBefore = await rpc('browser_list_tabs');
    assert.equal(tabsBefore.ok, true);
    assert.equal(tabsBefore.result.tabs.length, 0);

    // 5. Verify popup blocks adding a hardcoded payment domain (checkout.stripe.com)
    await popupPage.fill('#policy-domain', 'checkout.stripe.com');
    await popupPage.selectOption('#policy-level', 'autonomous');
    await popupPage.click('#policy-form button[type="submit"]');
    await popupPage.waitForSelector('#policy-form-msg:not(.hidden)');
    const errTxt = await popupPage.textContent('#policy-form-msg');
    assert.match(errTxt, /blocked/i);

    // 6. Add 127.0.0.1 as Auto in popup UI
    await popupPage.fill('#policy-domain', '127.0.0.1');
    await popupPage.selectOption('#policy-level', 'autonomous');
    await popupPage.click('#policy-form button[type="submit"]');
    await popupPage.waitForFunction(
      () => document.querySelector('#allowlist-count')?.textContent === '1'
    );

    // 7. Now browser_list_tabs returns our test tab
    const tabsAfter = await rpc('browser_list_tabs');
    assert.equal(tabsAfter.ok, true);
    assert.equal(tabsAfter.result.tabs.length, 1);
    const tabId = tabsAfter.result.tabs[0].tabId;
    assert.equal(tabsAfter.result.tabs[0].policyLevel, 'autonomous');

    // 8. Extract compact ARIA snapshot via content script
    const snapRes = await rpc('browser_snapshot_a11y', { tabId });
    assert.equal(snapRes.ok, true);
    const nodes = snapRes.result.nodes;
    assert.ok(nodes.length >= 4);

    // Verify password field value is redacted in ARIA snapshot!
    const pwdNode = nodes.find((n) => n.name.toLowerCase().includes('password'));
    assert.ok(pwdNode, 'Expected password textbox in snapshot');
    assert.equal(pwdNode.value, '[REDACTED_SECRET_FIELD]');

    // 8b. Verify v1.1.2 ARIA aria-checked radios AND unlabeled ARIA slider detection + set_slider movement in REAL Chromium!
    const ar916Node = nodes.find((n) => n.role === 'radio' && n.name.includes('9:16'));
    const ar169Node = nodes.find((n) => n.role === 'radio' && n.name.includes('16:9'));
    assert.ok(ar916Node && ar169Node, 'Expected ARIA radio buttons in snapshot');
    assert.equal(ar916Node.checked, true, 'Must detect aria-checked="true" on 9:16 radio');
    assert.equal(ar169Node.checked, false, 'Must detect aria-checked="false" on 16:9 radio');

    const sliderNode = nodes.find((n) => n.role === 'slider');
    assert.ok(sliderNode, 'Must capture unlabeled ARIA [role="slider"] in a11y snapshot');
    assert.equal(sliderNode.min, 3);
    assert.equal(sliderNode.max, 15);
    assert.equal(sliderNode.value, '8');

    for (const targetVal of [15, 5, 12]) {
      const moveRes = await rpc('browser_act', {
        tabId,
        action: 'set_slider',
        refId: sliderNode.refId,
        value: String(targetVal),
      });
      assert.equal(moveRes.ok, true, `set_slider(${targetVal}) must succeed`);
      assert.equal(moveRes.result.value, targetVal, `set_slider must report updated value ${targetVal}`);
      const reSnap = await rpc('browser_snapshot_a11y', { tabId });
      const updatedSlider = reSnap.result.nodes.find((n) => n.role === 'slider');
      assert.equal(updatedSlider?.value, String(targetVal), `Re-reading snapshot must reflect ${targetVal}`);
      const dispTxt = await appPage.textContent('#flow-dur-display');
      assert.equal(dispTxt, `${targetVal}s · ${targetVal * 3} credits`);
    }

    // 8c. Verify opacity:0 Angular Material <input type="range" aria-label="Longitud" min="0" max="12"> is captured & driven!
    const matSnap = await rpc('browser_snapshot_a11y', { tabId });
    const matSlider = matSnap.result.nodes.find((n) => n.role === 'slider' && n.name === 'Longitud');
    assert.ok(matSlider, 'Must capture opacity:0 Angular Material range slider');
    assert.equal(matSlider.min, 0);
    assert.equal(matSlider.max, 12);
    assert.equal(matSlider.value, '5');
    for (const [idx, expectedSec] of [[12, 15], [7, 10], [0, 3]]) {
      const mr = await rpc('browser_act', { tabId, action: 'set_slider', refId: matSlider.refId, value: String(idx) });
      assert.equal(mr.ok, true);
      assert.equal(mr.result.value, idx);
      const mt = await appPage.textContent('#mat-dur-display');
      assert.equal(mt, `Longitud ${expectedSec} s`);
    }

    // Re-snapshot before step 9 so refIds are fresh
    const freshSnap = await rpc('browser_snapshot_a11y', { tabId });
    const freshNodes = freshSnap.result.nodes;

    // Verify floating "Agent active" Shadow DOM indicator rendered on appPage
    const overlayText = await appPage.evaluate(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      if (!host || !host.shadowRoot) return '';
      return host.shadowRoot.getElementById('abb-pill-title')?.textContent || '';
    });
    assert.equal(overlayText, 'Agent active');

    // 9. Execute structured actions (fill, select, click) by refId
    const promptNode = freshNodes.find((n) => n.role === 'textbox' && n.name.toLowerCase().includes('prompt'));
    const ratioNode = freshNodes.find((n) => n.role === 'combobox');
    const genNode = freshNodes.find((n) => n.role === 'button' && n.name === 'Generate');
    const payNode = freshNodes.find((n) => n.role === 'button' && n.name.includes('Pay Now'));

    assert.ok(promptNode && ratioNode && genNode && payNode);

    assert.equal((await rpc('browser_act', { tabId, action: 'fill', refId: promptNode.refId, value: 'Ocean sunset' })).ok, true);
    assert.equal((await rpc('browser_act', { tabId, action: 'select', refId: ratioNode.refId, value: '9:16' })).ok, true);
    assert.equal((await rpc('browser_act', { tabId, action: 'click', refId: genNode.refId })).ok, true);

    const statusText = await appPage.textContent('#status');
    assert.equal(statusText, 'generated:9:16:Ocean sunset');

    // 10. Clicking blocked payment button is rejected with ACTION_BLOCKED
    const blockedAct = await rpc('browser_act', { tabId, action: 'click', refId: payNode.refId });
    assert.equal(blockedAct.ok, false);
    assert.equal(blockedAct.code, 'ACTION_BLOCKED');

    // 10b. Verify RBAC enforcement & multi-agent Tab Locks directly inside the real MV3 Service Worker
    const analystFill = await rpc('browser_act', {
      tabId,
      action: 'fill',
      refId: promptNode.refId,
      value: 'Blocked analyst write',
      _principal: { agentId: 'ext-analyst', name: 'X Analyst', role: 'analyst', source: 'cloud_mcp' },
    });
    assert.equal(analystFill.ok, false);
    assert.equal(analystFill.code, 'RBAC_CAPABILITY_DENIED');

    // Release default local-mcp lock first, then let agent-a lock the tab and verify agent-b gets TAB_LOCKED_BY_OTHER_AGENT
    await rpc('browser_release_tab_lock', { tabId });
    const agentAFill = await rpc('browser_act', {
      tabId,
      action: 'fill',
      refId: promptNode.refId,
      value: 'Owned by Agent A',
      _principal: { agentId: 'agent-a', name: 'Agent A', role: 'operator', source: 'cloud_mcp' },
    });
    assert.equal(agentAFill.ok, true);

    const agentBCollision = await rpc('browser_act', {
      tabId,
      action: 'fill',
      refId: promptNode.refId,
      value: 'Stomp by Agent B',
      _principal: { agentId: 'agent-b', name: 'Agent B', role: 'operator', source: 'cloud_mcp' },
    });
    assert.equal(agentBCollision.ok, false);
    assert.equal(agentBCollision.code, 'TAB_LOCKED_BY_OTHER_AGENT');

    await rpc('browser_release_tab_lock', {
      tabId,
      _principal: { agentId: 'agent-a', name: 'Agent A', role: 'operator', source: 'cloud_mcp' },
    });

    // 10c. Open unified Full-Tab mode (?tab=1) and verify 0 console errors & responsive popout-mode class + Admin view
    const popoutPage = await context.newPage();
    popoutPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[fulltab] ${msg.text()}`);
    });
    popoutPage.on('pageerror', (err) => pageErrors.push(`[fulltab] ${err.message}`));
    await popoutPage.goto(`chrome-extension://${extId}/popup/popup.html?tab=1`, { waitUntil: 'domcontentloaded' });
    await popoutPage.waitForSelector('body.popout-mode', { state: 'attached' });
    await popoutPage.waitForSelector('#v3-sentence-form', { state: 'visible' });
    assert.equal(await popoutPage.isHidden('#popout-btn'), true, 'Open-in-new-tab button hides automatically when already in full tab');
    await popoutPage.click('#rules-subtab-bar button[data-rules-subtab="sites"]');
    await popoutPage.waitForSelector('#policy-form', { state: 'visible' });
    await popoutPage.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await popoutPage.waitForSelector('#access-section', { state: 'visible' });
    await popoutPage.close();

    // 11. Test 1-click approval flow for capture_secret_to_vault via popup UI
    const capturePromise = rpc('browser_capture_secret_to_vault', {
      tabId,
      secretName: 'WAVESPEED_API_KEY',
      cssSelector: '#generated-api-key',
      description: 'Test captured key',
    });

    // Wait for 1-click approval card to appear in popup with masked preview (NEVER raw value!)
    await popupPage.waitForSelector('#approvals-section:not(.hidden)');
    const previewText = await popupPage.textContent('.approval-preview');
    assert.equal(previewText, 'WAVESPEED_API_KEY = ws_l••••4321');
    assert.equal(previewText.includes('BROWSER_BRIDGE_SECRET'), false);

    // Click 1-click Approve button
    await popupPage.click('#approvals-list .btn-approve');
    const captureRes = await capturePromise;
    assert.equal(captureRes.ok, true);
    assert.equal(captureRes.result.approved, true);
    assert.equal(captureRes.result.secretName, 'WAVESPEED_API_KEY');
    assert.equal(captureRes.result.rawValue, 'ws_live_BROWSER_BRIDGE_SECRET_4321');

    // 11b. Test v3 Draggable/Collapsible Live HUD Controls: expand -> Read-Only clamp -> switch layer to L2 -> collapse
    await appPage.evaluate(() => {
      const root = document.getElementById('agentmine-browser-bridge-overlay-host').shadowRoot;
      root.getElementById('abb-expand-btn').click();
      root.getElementById('abb-rw-btn').click();
      root.getElementById('abb-layer-sel').value = 'L2';
      root.getElementById('abb-apply-engine-btn').click();
    });
    await appPage.waitForFunction(() => {
      const root = document.getElementById('agentmine-browser-bridge-overlay-host')?.shadowRoot;
      return root?.getElementById('abb-pill-layer')?.textContent === 'L2 · RO';
    });
    const blockedByRo = await rpc('browser_act', { tabId, action: 'click', refId: 'gen-btn' });
    assert.equal(blockedByRo.ok, false);
    assert.equal(blockedByRo.code, 'READ_ONLY_CLAMP_ACTIVE');
    // Restore Read + Write and verify collapse toggle works
    await appPage.evaluate(() => {
      const root = document.getElementById('agentmine-browser-bridge-overlay-host').shadowRoot;
      root.getElementById('abb-rw-btn').click();
      root.getElementById('abb-collapse-btn').click();
      root.getElementById('abb-collapse-btn').click();
    });

    // 12. Test Pause button in floating overlay on appPage
    await appPage.evaluate(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      host.shadowRoot.getElementById('abb-pause-btn').click();
    });
    await appPage.waitForFunction(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      return host?.shadowRoot?.getElementById('abb-pill-title')?.textContent === 'Agent paused';
    });

    // While paused, actions on that tab are refused
    const pausedRes = await rpc('browser_snapshot_a11y', { tabId });
    assert.equal(pausedRes.ok, false);
    assert.equal(pausedRes.code, 'TAB_PAUSED');

    // 12b. Test human-step pause & resume via in-page Shadow DOM card
    const humanPromise = rpc('browser_request_human_step', {
      tabId,
      reason: '2fa',
      instructions: 'Introduce tu código 2FA y pulsa Reanudar agente.',
      timeoutSec: 30,
    });
    await appPage.waitForFunction(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      const card = host?.shadowRoot?.getElementById('abb-human-card');
      return Boolean(card && !card.classList.contains('hidden'));
    });
    await appPage.evaluate(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      host.shadowRoot.getElementById('abb-human-resume').click();
    });
    const humanRes = await humanPromise;
    assert.equal(humanRes.ok, true);
    assert.equal(humanRes.result.status, 'resumed');

    // 13. Verify 0 console errors & 0 uncaught page errors
    assert.deepEqual(consoleErrors, [], `Console errors found: ${consoleErrors.join('; ')}`);
    assert.deepEqual(pageErrors, [], `Page errors found: ${pageErrors.join('; ')}`);
  } finally {
    await context.close();
    await fixture.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

function startRealRelayHttpServer() {
  const instances = new Map();
  const requestsLog = [];
  const createSqlAdapter = () => {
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
          const ctx = {
            storage: { sql: createSqlAdapter() },
            acceptWebSocket() {},
            getWebSockets() { return []; },
          };
          instances.set(name, new WorkspaceRelayDO(ctx, {}));
        }
        const inst = instances.get(name);
        return { fetch: (req) => inst.fetch(req) };
      },
    },
  };

  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      const bodyBuf = Buffer.concat(chunks);
      const origin = `http://${req.headers.host}`;
      const fetchReq = new Request(`${origin}${req.url}`, {
        method: req.method,
        headers: req.headers,
        ...(req.method !== 'GET' && req.method !== 'HEAD' && bodyBuf.length ? { body: bodyBuf } : {}),
      });
      const workerRes = await worker.fetch(fetchReq, env);
      requestsLog.push({ method: req.method, url: req.url, status: workerRes.status });
      const outHeaders = {};
      workerRes.headers.forEach((v, k) => { outHeaders[k] = v; });
      res.writeHead(workerRes.status, outHeaders);
      const outBuf = Buffer.from(await workerRes.arrayBuffer());
      res.end(outBuf);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        origin: `http://127.0.0.1:${addr.port}`,
        requestsLog,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

test('Real MV3 Extension <-> Real WorkspaceRelayDO: 1-click Vincular aquí (first-time + existing-workspace re-link, 0 404s)', async () => {
  const executablePath = findChromiumExecutable();
  const relay = await startRealRelayHttpServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-grant-e2e-'));

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false,
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extId = new URL(sw.url()).host;

    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extId}/popup/popup.html`, { waitUntil: 'domcontentloaded' });

    const grantCall = (payload) =>
      popupPage.evaluate(
        (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve)),
        payload
      );

    // 1. First-time 1-click grant_app_access (creates workspace + PUT /policies/:domain + scoped app agent)
    const first = await grantCall({
      type: 'abb_grant_app_access',
      relayOrigin: relay.origin,
      appName: 'AgentMine Shorts',
      requesterOrigin: 'https://shorts-staging.agentmine.org',
      browserName: 'Chromium QA',
      allowDomains: ['flow.google.com', 'labs.google'],
      openUrl: '',
    });
    assert.equal(first?.ok, true, `First grant_app_access failed: ${JSON.stringify(first)}`);
    assert.ok(first.workspaceId?.startsWith('ws_'));
    assert.ok(first.agentToken?.startsWith('abb_agt_'));

    // 2. Simulate a 2nd browser (fresh Chromium profile!) that already has ownerToken for the same workspace
    //    but NO browserToken yet -> forces exact POST /browsers + PUT /policies/:domain branch!
    const storedOwner = await popupPage.evaluate(async () => {
      const d = await chrome.storage.local.get('abb_state_v1');
      return d.abb_state_v1?.cloudRelay?.ownerToken || '';
    });
    assert.ok(storedOwner.startsWith('abb_usr_'), 'Expected ownerToken saved in extension storage');
    // Save via abb_cloud_connect with empty browserToken? Even cleaner: test directly via a second clean profile
    const userDataDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-grant-e2e-b2-'));
    const ctx2 = await chromium.launchPersistentContext(userDataDir2, {
      executablePath,
      headless: false,
      args: [
        '--headless=new',
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        '--no-sandbox',
        '--disable-gpu',
      ],
    });
    try {
      let [sw2] = ctx2.serviceWorkers();
      if (!sw2) sw2 = await ctx2.waitForEvent('serviceworker', { timeout: 15_000 });
      const extId2 = new URL(sw2.url()).host;
      const p2 = await ctx2.newPage();
      await p2.goto(`chrome-extension://${extId2}/popup/popup.html`, { waitUntil: 'domcontentloaded' });
      // Seed ownerToken without browserToken via storage, then reload extension SW? Actually call storage + chrome.runtime.reload or test direct relay route + second device grant!
      const postBrowserResp = await fetch(`${relay.origin}/api/v1/workspaces/${encodeURIComponent(first.workspaceId)}/browsers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storedOwner}` },
        body: JSON.stringify({ name: 'Mi Móvil QA' }),
      });
      const postBrowserData = await postBrowserResp.json();
      assert.equal(postBrowserResp.status, 201, `POST /browsers must return 201, got ${postBrowserResp.status}: ${JSON.stringify(postBrowserData)}`);
      assert.ok(postBrowserData?.browser?.token?.startsWith('abb_ext_'));
    } finally {
      await ctx2.close();
      fs.rmSync(userDataDir2, { recursive: true, force: true });
    }

    // 3. Verify ZERO 4xx/5xx responses across ALL REST API calls from the real MV3 extension against real WorkspaceRelayDO!
    const failedReqs = relay.requestsLog.filter((r) => !r.url.startsWith('/ws/') && r.status >= 400);
    assert.deepEqual(failedReqs, [], `Expected zero 4xx/5xx relay errors, saw: ${JSON.stringify(failedReqs)}`);
    assert.ok(
      relay.requestsLog.some((r) => r.method === 'PUT' && /\/policies\/flow\.google\.com$/.test(r.url) && r.status === 200),
      `Expected PUT /policies/flow.google.com 200 in trace: ${JSON.stringify(relay.requestsLog)}`
    );
    assert.ok(
      relay.requestsLog.some((r) => r.method === 'POST' && /\/browsers$/.test(r.url) && r.status === 201),
      `Expected POST /browsers 201 in trace: ${JSON.stringify(relay.requestsLog)}`
    );
  } finally {
    await context.close();
    await relay.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('Real MV3 Extension: cross-workspace pairing self-heals stale ownerToken, clean Disconnect, and inline Admin Unlock', async () => {
  const executablePath = findChromiumExecutable();
  const relay = await startRealRelayHttpServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-pw-mismatch-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false,
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extId = new URL(sw.url()).host;

    // Create two distinct workspaces on the real local WorkspaceRelayDO
    const wsA = await (await fetch(`${relay.origin}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Old Workspace A', ownerName: 'Owner A', browserName: 'Browser A' }),
    })).json();
    const wsB = await (await fetch(`${relay.origin}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Target Workspace B', ownerName: 'Owner B', browserName: 'Browser B' }),
    })).json();

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extId}/popup/popup.html`, { waitUntil: 'domcontentloaded' });

    // 1. Seed a corrupted pre-v1.3.2 storage state: browserToken for wsB, stale ownerToken & defaultAgentToken for wsA
    await popup.evaluate(async ({ origin, wsA, wsB }) => {
      await chrome.storage.local.set({
        abb_state_v1: {
          allowlist: {},
          globalPaused: false,
          cloudRelay: {
            enabled: true,
            relayOrigin: origin,
            workspaceId: wsB.workspace.id,
            workspaceName: 'My Browser Workspace',
            browserId: wsB.browser.id,
            browserName: 'Android Chrome',
            browserToken: wsB.browser.token,
            ownerToken: wsA.owner.token,
            defaultAgentToken: wsA.defaultAgent.token,
          },
          connectedApps: [],
          auditLog: [],
        },
      });
    }, { origin: relay.origin, wsA, wsB });

    // Reload popup and switch to Access tab -> MUST self-heal with zero 403 error!
    await popup.reload({ waitUntil: 'domcontentloaded' });
    await popup.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await popup.waitForTimeout(300);

    const statusMsg = await popup.textContent('#admin-status-msg');
    assert.equal((statusMsg || '').trim(), '', `Expected zero error after self-healing stale token, got: "${statusMsg}"`);
    assert.equal(await popup.locator('#status-pill-btn').count(), 0, 'Confusing top-bar status pill must be removed');
    assert.equal(await popup.locator('#current-tab-card').count(), 0, 'Extra This Site card must be removed for 1:1 Web parity');
    assert.equal(await popup.isHidden('#control-bar'), true, 'Pause/Stop All bar must stay hidden while idle');
    assert.equal(await popup.isVisible('#popout-btn'), true, '1-click Open in New Tab button must be directly in the top bar');
    assert.equal(await popup.isVisible('#admin-unlock-box'), true, 'Inline Admin Unlock box must be shown for browser-only link');

    // Verify ZERO 403 cross-workspace requests were sent
    const forbiddenReqs = relay.requestsLog.filter((r) => r.status === 403);
    assert.deepEqual(forbiddenReqs, [], `Expected zero 403 requests, saw: ${JSON.stringify(forbiddenReqs)}`);

    // 2. Try unlocking with wsA's ownerToken -> clean English mismatch error
    await popup.fill('#admin-unlock-input', wsA.owner.token);
    await popup.click('#admin-unlock-form button[type="submit"]');
    await popup.waitForFunction(() => (document.getElementById('admin-status-msg')?.textContent || '').includes('belongs to workspace'));
    const wrongWsMsg = await popup.textContent('#admin-status-msg');
    assert.match(wrongWsMsg, /belongs to workspace/i);

    // 3. Unlock with wsB's real ownerToken -> loads Target Workspace B overview cleanly!
    await popup.fill('#admin-unlock-input', wsB.owner.token);
    await popup.click('#admin-unlock-form button[type="submit"]');
    await popup.waitForFunction(() => (document.getElementById('ws-title')?.textContent || '').includes('Target Workspace B'));
    assert.equal(await popup.locator('#pop-ws-info').count(), 0, 'Redundant Workspace block must be removed from top-right Controls menu');
    assert.equal(await popup.isVisible('#access-section'), true, 'Unified Access & Keys section should load after unlock');
    assert.equal(await popup.isHidden('#admin-unlock-box'), true, 'Unlock box should hide once unlocked');

    // 3b. Copy Key & Copy MCP JSON live directly on the corresponding Access & Keys row (not cluttering top-right Controls)!
    assert.equal(await popup.locator('#access-tbody [data-copy-access-key]').count(), 1, 'Copy Key button lives on the row in Access & Keys');
    await popup.click('#access-tbody [data-copy-access-key]');
    await popup.waitForFunction(() => /key copied/i.test(document.getElementById('admin-status-msg')?.textContent || ''));
    assert.match(await popup.textContent('#admin-status-msg'), /key copied/i);

    await popup.click('#access-tbody [data-copy-access-mcp]');
    await popup.waitForFunction(() => /MCP JSON config copied/i.test(document.getElementById('admin-status-msg')?.textContent || ''));
    assert.match(await popup.textContent('#admin-status-msg'), /MCP JSON config copied/i);

    // 3b2. Verify unified Access & Keys and Connected Browsers both render SQL search bars, "this browser" badge, and row-level Reconnect!
    assert.equal(await popup.locator('#access-dg-controls .dg-search').count(), 1, 'Access & Keys must render unified SQL search');
    await popup.click('#rules-subtab-bar button[data-rules-subtab="browsers"]');
    assert.equal(await popup.locator('#browsers-dg-controls .dg-search').count(), 1, 'Connected Browsers must render unified SQL search');
    assert.match(await popup.textContent('#browsers-tbody'), /this browser/i);
    assert.equal(await popup.locator('#browsers-tbody [data-reconnect-browser]').count(), 1, 'Reconnect lives directly on the this-browser row');

    // 3d. Verify generic extension has NO hardcoded Google AI Ultra button, per-site toggle exists, and 2-tap safe bulk delete works!
    await popup.click('#rules-subtab-bar button[data-rules-subtab="sites"]');
    assert.equal(await popup.locator('#enable-ultra-bundle-btn').count(), 0, 'Hardcoded Google AI Ultra button must not be in generic extension');

    for (const dom of ['alpha.google.com', 'beta.google.com', 'gamma.google.com', 'keepme.example.org']) {
      await popup.fill('#policy-domain', dom);
      await popup.click('#policy-form button[type="submit"]');
      await popup.waitForFunction((d) => (document.getElementById('policies-tbody')?.textContent || '').includes(d), dom);
    }
    assert.ok(await popup.locator('#policies-tbody .actions-bar').count() >= 4, 'Uniform fixed-slot actions-bar must render on all Site Rules rows');
    assert.equal(await popup.locator('#policies-tbody .site-switch').count(), 0, 'Duplicate left checkbox must be removed for 1:1 Web parity');

    // Filter to "google.com" -> Select all 3 matching -> 2-tap safe Bulk Delete (Confirm Delete (3)? -> Delete) -> leaves keepme.example.org intact!
    await popup.fill('#policies-dg-controls .dg-search', 'google.com');
    await popup.waitForFunction(() => (document.querySelector('#policies-dg-bulk')?.textContent || '').includes('Select all 3'));
    await popup.click('#policies-dg-bulk button');
    await popup.click('#policies-dg-bulk button.danger');
    await popup.waitForFunction(() => /Confirm Delete \(3\)\?/i.test(document.querySelector('#policies-dg-bulk button.danger')?.textContent || ''));
    await popup.click('#policies-dg-bulk button.danger');
    await popup.waitForFunction(() => document.getElementById('allowlist-count')?.textContent === '1');
    await popup.fill('#policies-dg-controls .dg-search', '');
    await popup.waitForFunction(() => (document.getElementById('policies-tbody')?.textContent || '').includes('keepme.example.org'));
    assert.equal((await popup.textContent('#policies-tbody')).includes('alpha.google.com'), false);

    // 4. Unified Mode Switching E2E: Cloud -> Local (non-destructive) -> Cloud (1-tap reconnect) -> Disconnect -> Sign-In screen (zero ghost state!)
    await popup.click('#ui-menu-btn');
    await popup.waitForSelector('#ui-menu-popover:not(.hidden)', { state: 'visible' });
    assert.equal(await popup.textContent('#pop-mode-badge'), 'Cloud', 'Controls popover must show Cloud mode active');
    await popup.click('[data-set-mode="local"]');
    await popup.waitForSelector('#local-mode-banner:not(.hidden)', { state: 'visible' });
    assert.match(await popup.textContent('#local-mode-badge'), /Offline|Native Host/i);

    // Switch back from Local -> Cloud via Controls popover: automatically reconnects saved workspace!
    await popup.click('#ui-menu-btn');
    await popup.waitForSelector('#ui-menu-popover:not(.hidden)', { state: 'visible' });
    assert.equal(await popup.textContent('#pop-mode-badge'), 'Local', 'Controls popover must show Local mode active');
    await popup.click('[data-set-mode="cloud"]');
    await popup.waitForSelector('#local-mode-banner.hidden', { state: 'attached' });
    await popup.waitForFunction((id) => document.getElementById('ws-switcher')?.value === id, wsB.workspace.id);

    // Switch to Local again, then tap "Switch Mode" on banner -> cleanly returns to calm 1-CTA Sign-In screen even with site rules present!
    await popup.click('#ui-menu-btn');
    await popup.waitForSelector('#ui-menu-popover:not(.hidden)', { state: 'visible' });
    await popup.click('[data-set-mode="local"]');
    await popup.waitForSelector('#local-mode-banner:not(.hidden)', { state: 'visible' });
    await popup.click('#local-mode-exit-btn');
    await popup.waitForSelector('#auth-card:not(.hidden)', { state: 'visible' });
    assert.equal(await popup.isVisible('#account-signin-btn'), true, 'Switch Mode returns cleanly to 1-CTA Sign-In screen');
    assert.equal(await popup.isHidden('#saved-ws-section'), true, 'Browser-saved workspaces stay tucked inside Advanced while signed out');
    await popup.click('#advanced-auth-summary');
    await popup.waitForSelector('#saved-ws-section:not(.hidden)', { state: 'visible' });
    assert.equal(await popup.textContent('#saved-ws-label'), 'Saved on This Browser', 'Must honestly label browser-cached workspaces when signed out');

    // Click saved workspace chip inside Join Workspace to re-enter wsB in 1 tap, then test Safe Disconnect Guard -> Forget -> returns cleanly to Sign-In screen!
    await popup.click('#saved-ws-list button');
    await popup.waitForSelector('#dash:not(.hidden)', { state: 'visible' });
    await popup.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await popup.click('#ui-menu-btn');
    await popup.waitForSelector('#ui-menu-popover:not(.hidden)', { state: 'visible' });
    await popup.click('#cloud-disconnect-btn');
    await popup.waitForSelector('#disconnect-guard-box:not(.hidden)');
    await popup.click('#disc-forget-btn');
    await popup.waitForSelector('#auth-card:not(.hidden)', { state: 'visible' });
    assert.equal(await popup.isVisible('#account-signin-btn'), true, 'Forgetting workspace returns cleanly to Sign-In screen (zero ghost state)');
    const afterDisc = await popup.evaluate(async () => {
      const res = await chrome.storage.local.get('abb_state_v1');
      return res?.abb_state_v1?.cloudRelay;
    });
    assert.equal(afterDisc.enabled, false);
    assert.equal(afterDisc.ownerToken, '');
    assert.equal(afterDisc.browserToken, '');
    assert.equal(afterDisc.workspaceId, '');

    // 5. Re-link via abb_approve_app_pairing to wsB after having wsA -> must NOT retain wsA's ownerToken
    await popup.evaluate(async ({ origin, wsA, wsB }) => {
      await chrome.runtime.sendMessage({ type: 'abb_cloud_connect', relayOrigin: origin, browserToken: wsA.owner.token });
      await chrome.runtime.sendMessage({
        type: 'abb_approve_app_pairing',
        relayOrigin: origin,
        browserToken: wsB.browser.token,
        allowDomains: ['flow.google.com'],
        requesterOrigin: 'https://shorts.agentmine.org',
      });
    }, { origin: relay.origin, wsA, wsB });
    await popup.reload({ waitUntil: 'domcontentloaded' });
    await popup.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await popup.waitForTimeout(300);
    assert.equal((await popup.textContent('#admin-status-msg') || '').trim(), '', 'No cross-workspace error after app pairing switch');
    assert.equal(await popup.inputValue('#ws-switcher'), wsB.workspace.id);
  } finally {
    await context.close();
    await relay.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
