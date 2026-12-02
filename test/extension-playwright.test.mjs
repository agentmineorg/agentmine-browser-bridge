import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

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

  <button id="gen-btn" type="button">Generate</button>
  <button id="pay-btn" type="button">Pay Now ($99)</button>

  <div id="status">idle</div>
  <code id="generated-api-key" data-secret="true">ws_live_BROWSER_BRIDGE_SECRET_4321</code>

  <script>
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
    await popupPage.waitForSelector('#add-domain-form');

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
    await popupPage.fill('#add-domain-input', 'checkout.stripe.com');
    await popupPage.selectOption('#add-domain-level', 'autonomous');
    await popupPage.click('#add-domain-form button[type="submit"]');
    await popupPage.waitForSelector('#add-domain-error:not(.hidden)');
    const errTxt = await popupPage.textContent('#add-domain-error');
    assert.match(errTxt, /bloqueado/i);

    // 6. Add 127.0.0.1 as Autónomo in popup UI
    await popupPage.fill('#add-domain-input', '127.0.0.1');
    await popupPage.selectOption('#add-domain-level', 'autonomous');
    await popupPage.click('#add-domain-form button[type="submit"]');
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

    // Verify floating "Agente activo" Shadow DOM indicator rendered on appPage
    const overlayText = await appPage.evaluate(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      if (!host || !host.shadowRoot) return '';
      return host.shadowRoot.getElementById('abb-pill-title')?.textContent || '';
    });
    assert.equal(overlayText, 'Agente activo');

    // 9. Execute structured actions (fill, select, click) by refId
    const promptNode = nodes.find((n) => n.role === 'textbox' && n.name.toLowerCase().includes('prompt'));
    const ratioNode = nodes.find((n) => n.role === 'combobox');
    const genNode = nodes.find((n) => n.role === 'button' && n.name === 'Generate');
    const payNode = nodes.find((n) => n.role === 'button' && n.name.includes('Pay Now'));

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

    // 10c. Open the built-in AI Side Panel page and verify 0 console errors & provider presets
    const spPage = await context.newPage();
    spPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[sidepanel] ${msg.text()}`);
    });
    spPage.on('pageerror', (err) => pageErrors.push(`[sidepanel] ${err.message}`));
    await spPage.goto(`chrome-extension://${extId}/sidepanel/sidepanel.html`, { waitUntil: 'domcontentloaded' });
    await spPage.click('.sp-tab[data-tab="creds"]');
    await spPage.waitForSelector('#cfg-provider', { state: 'visible' });
    await spPage.waitForSelector('#cfg-provider option[value="openrouter"]', { state: 'attached' });
    await spPage.waitForSelector('#cfg-provider option[value="ollama"]', { state: 'attached' });
    await spPage.close();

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

    // 12. Test Pause button in floating overlay on appPage
    await appPage.evaluate(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      host.shadowRoot.getElementById('abb-pause-btn').click();
    });
    await appPage.waitForFunction(() => {
      const host = document.getElementById('agentmine-browser-bridge-overlay-host');
      return host?.shadowRoot?.getElementById('abb-pill-title')?.textContent === 'Agente pausado';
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
