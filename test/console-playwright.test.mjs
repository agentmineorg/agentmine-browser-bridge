import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { findChromiumExecutable } from '../scripts/launch-agent-browser.mjs';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';

function createFakeDoEnv() {
  const instances = new Map();
  function createSqlAdapter() {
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
  }
  return {
    WORKSPACE_RELAY: {
      getByName(name) {
        if (!instances.has(name)) {
          const ctx = {
            storage: { sql: createSqlAdapter() },
            getWebSockets: () => [],
          };
          instances.set(name, new WorkspaceRelayDO(ctx, {}));
        }
        const inst = instances.get(name);
        return { fetch: (req) => inst.fetch(req) };
      },
    },
  };
}

function startWorkerHttpServer(env) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
      const origin = `http://127.0.0.1:${server.address().port}`;
      const webReq = new Request(origin + req.url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      });
      const webRes = await worker.fetch(webReq, env);
      res.statusCode = webRes.status;
      webRes.headers.forEach((v, k) => res.setHeader(k, v));
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test('Bridge Web Console (/console) E2E in Chromium: Folder-only UX, Templates, Sites, Keys, Browsers, Mobile QA & zero Workspace copy', async (t) => {
  const executablePath = findChromiumExecutable();
  if (!executablePath) {
    t.skip('No local Chromium binary found');
    return;
  }

  const env = createFakeDoEnv();
  const { server, baseUrl } = await startWorkerHttpServer(env);
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });

  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${baseUrl}/console`, { waitUntil: 'networkidle' });

    // 1. Calm 1-CTA front door, Advanced collapsed, ZERO "Workspace" copy
    assert.equal(await page.isVisible('#account-signin-btn'), true);
    assert.equal(await page.isVisible('#create-folder-root-form'), false);
    await page.click('#advanced-auth-summary');
    await page.waitForSelector('#login-token', { state: 'visible' });
    const authText = (await page.textContent('#auth-card')) || '';
    assert.match(authText, /Join via Access Key|Join Folder/);
    assert.doesNotMatch(authText, /\bworkspace(s)?\b/i, 'Closed Vocabulary: zero Workspace text in UI');

    // Provision root Shared Folder via API and join via Advanced -> Join Folder
    const createRes = await fetch(`${baseUrl}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'E2E Team Folder', ownerName: 'Owner Uno' }),
    });
    const createdJson = await createRes.json();
    const ownerToken = createdJson.owner.token;
    const browserToken = createdJson.browser.token;

    await page.fill('#login-token', ownerToken);
    await page.click('#login-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    assert.equal(await page.isVisible('#guest-folder-banner'), true);
    assert.equal(await page.isVisible('#guest-copy-key-btn'), true);

    // 2. Apply Facebook Video Scheduler template inside Explorer -> Templates (auto-files into /projects)
    await page.waitForSelector('#exp-breadcrumbs', { state: 'visible' });
    await page.click('[data-open-composer="templates"]');
    await page.waitForSelector('[data-v3-apply-tpl="facebook-video-scheduler"]', { state: 'visible' });
    await page.click('[data-v3-apply-tpl="facebook-video-scheduler"]');
    await page.click('[data-exp-nav="fld_sys_projects"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('Facebook Scheduling'));

    // 3. Sites sub-tab: add valid site, toggle Ask First -> Auto, remove, and verify paypal.com hard-block error!
    await page.click('#folders-subtab-bar button[data-folder-subtab="sites"]');
    await page.fill('#site-domain-input', 'x.com');
    await page.selectOption('#site-level-select', 'confirm');
    await page.click('#add-site-form button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector('#sites-list')?.textContent || '').includes('x.com'));
    await page.click('[data-site-level="x.com"]');
    await page.waitForFunction(() => (document.querySelector('#sites-list')?.textContent || '').includes('Auto'));
    await page.click('[data-site-remove="x.com"]');
    await page.waitForFunction(() => !(document.querySelector('#sites-list')?.textContent || '').includes('x.com'));

    await page.fill('#site-domain-input', 'paypal.com');
    await page.click('#add-site-form button[type="submit"]');
    await page.waitForFunction(() => /blocked|payment/i.test(document.querySelector('#status-banner-text')?.textContent || ''));

    // 4. Access sub-tab: create Access Key, see token banner, revoke
    await page.click('#folders-subtab-bar button[data-folder-subtab="access"]');
    await page.fill('#agent-name-input', 'Flow Operator');
    await page.selectOption('#agent-role-select', 'operator');
    await page.click('#add-agent-form button[type="submit"]');
    await page.waitForSelector('#new-token-banner:not(.hidden)');
    await page.waitForFunction(() => (document.querySelector('#access-list')?.textContent || '').includes('Flow Operator'));
    await page.click('#access-list [data-revoke-agent]');
    await page.waitForFunction(() => !(document.querySelector('#access-list')?.textContent || '').includes('Flow Operator'));

    // 5. Browsers sub-tab: pair new browser and revoke
    await page.click('#folders-subtab-bar button[data-folder-subtab="browsers"]');
    await page.fill('#browser-name-input', 'Android Quetta');
    await page.click('#add-browser-form button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector('#browsers-list')?.textContent || '').includes('Android Quetta'));
    await page.click('#browsers-list [data-revoke-browser]');
    await page.waitForFunction(() => !(document.querySelector('#browsers-list')?.textContent || '').includes('Android Quetta'));

    // 6. Reload -> session persists via sessionStorage
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#dash:not(.hidden)');

    // 7. Mobile 390x844 Founder QA: slim <= 48px top bar, bottom thumb-zone nav, 6 skins, Dark/Light, Left/Right hand, 0 overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const topRect = await page.locator('#top-bar').boundingBox();
    assert.ok(topRect && topRect.height <= 48, `Expected slim top bar <= 48px, got ${topRect?.height}`);
    const navRect = await page.locator('#mobile-bottom-nav').boundingBox();
    assert.ok(navRect && navRect.y >= 700, `Expected bottom nav in thumb zone, got y=${navRect?.y}`);

    await page.click('#ui-menu-btn');
    await page.waitForSelector('#ui-menu-popover:not(.hidden)', { state: 'visible' });
    await page.click('[data-set-theme="light"]');
    await page.click('[data-set-skin="google"]');
    await page.click('[data-set-hand="left"]');
    const uiAttrs = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      skin: document.documentElement.getAttribute('data-skin'),
      hand: document.documentElement.getAttribute('data-hand'),
    }));
    assert.deepEqual(uiAttrs, { theme: 'light', skin: 'google', hand: 'left' });
    await page.click('#ui-menu-btn');

    for (const sub of ['rules', 'sites', 'access', 'browsers']) {
      await page.click('#mobile-bottom-nav button[data-mobile-tab="folders"]');
      await page.click(`#folders-subtab-bar button[data-folder-subtab="${sub}"]`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= 390, `Mobile overflow on folders/${sub}: ${sw}px`);
    }
    for (const tab of ['assistant', 'activity', 'health']) {
      await page.click(`#mobile-bottom-nav button[data-mobile-tab="${tab}"]`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= 390, `Mobile overflow on ${tab}: ${sw}px`);
    }

    // 8. Sign out & verify Browser Key (abb_ext_...) is rejected cleanly on Web Console
    await page.click('#ui-menu-btn');
    await page.click('#pop-disconnect-btn');
    await page.waitForSelector('#auth-card:not(.hidden)');
    await page.click('#advanced-auth-summary');
    await page.fill('#login-token', browserToken);
    await page.click('#login-btn');
    assert.match((await page.textContent('#auth-error')) || '', /browser key/i);

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  } finally {
    await browser.close();
    server.close();
  }
});
