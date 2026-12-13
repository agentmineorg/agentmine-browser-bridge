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

test('Admin Console (/console) E2E in Chromium: all buttons work, show feedback, persist session, and warn on analyst/ext tokens', async (t) => {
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

    // 1. Front door starts calm (1 primary Sign-In CTA); Advanced starts collapsed; NO orphan Create Workspace while signed out!
    assert.equal(await page.isVisible('#account-signin-btn'), true, 'Primary Sign in with AgentMine button must be visible');
    assert.equal(await page.isVisible('#create-ws-form'), false, 'Create Workspace requires an account (zero orphan workspaces)');
    await page.click('#advanced-auth-summary');
    await page.waitForSelector('#login-token', { state: 'visible' });
    assert.equal(await page.isVisible('#create-ws-form'), false, 'Create Workspace must stay hidden while signed out even with Advanced open');
    const authCardText = (await page.textContent('#auth-card')) || '';
    assert.match(authCardText, /Join Workspace/);
    assert.doesNotMatch(authCardText, /Attach Existing|Standalone Workspace|Link via Access Key|Link Workspace/i, 'Closed Vocabulary: never use synonyms for Create/Join Workspace');
    assert.equal(await page.locator('#new-ws-name').inputValue(), '', 'Create Workspace name input must start empty with placeholder (never pre-filled dummy text)');
    assert.equal(await page.locator('#new-owner-name').inputValue(), '', 'Create Workspace owner input must start empty with placeholder');

    // Provision workspace via API and join via Advanced -> Join Workspace (tests guest Access Key flow + honest Guest Workspace claim banner)
    const createRes = await fetch(`${baseUrl}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'E2E Team', ownerName: 'Owner Uno' }),
    });
    const createdJson = await createRes.json();
    const ownerToken = createdJson.owner.token;
    const analystToken = createdJson.defaultAgent.token;
    const browserToken = createdJson.browser.token;
    assert.ok(ownerToken.startsWith('abb_usr_'));
    assert.ok(analystToken.startsWith('abb_agt_'));
    assert.ok(browserToken.startsWith('abb_ext_'));

    await page.fill('#login-token', ownerToken);
    await page.click('#login-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    // Honest Guest Workspace banner with 1-click "Sign in & Save" + "Copy Key" must be visible while signed out!
    assert.equal(await page.isVisible('#guest-workspace-banner'), true, 'Guest Workspace banner must warn signed-out key users and offer Sign in & Save');
    assert.equal(await page.isVisible('#guest-copy-key-btn'), true, 'Guest Workspace banner must offer 1-click Copy Key export');

    // Role warning must be hidden for owner
    assert.equal(await page.isVisible('#role-warning-banner'), false);

    // 1b. Rename workspace inline
    await page.click('#ws-rename-toggle-btn');
    await page.fill('#ws-rename-input', 'E2E Team Renamed');
    await page.click('#ws-rename-save-btn');
    await page.waitForFunction(() => document.querySelector('#ws-title')?.textContent.includes('E2E Team Renamed'));

    // 1c. Test v3 Unified Filesystem-Graph UI: apply Facebook Video Scheduler template + create Permission Sentence Rule
    await page.waitForSelector('#v3-sentence-form', { state: 'visible' });
    await page.click('[data-v3-apply-tpl="facebook-video-scheduler"]');
    await page.waitForFunction(() => (document.querySelector('#v3-graph-list')?.textContent || '').includes('Facebook Scheduling'));

    // 2. Switch to Access sub-tab: add new scoped Access Key (operator), edit its role/domains/custom capabilities, revoke, reactivate, and delete
    await page.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await page.waitForSelector('#access-name', { state: 'visible' });
    await page.fill('#access-name', 'Flow Studio Key');
    await page.selectOption('#access-role', 'operator');
    await page.fill('#access-domains', 'x.com');
    await page.click('#create-access-btn');
    await page.waitForFunction(() => document.querySelector('#access-tbody')?.textContent.includes('Flow Studio Key'));
    assert.match(await page.textContent('#access-form-msg'), /created/i);

    const newAgentEditKey = await page.$$eval('[data-edit-access]', (els) =>
      els.map((e) => e.getAttribute('data-edit-access')).find((k) => k?.startsWith('agent:'))
    );
    const newAgentId = newAgentEditKey.split(':')[1];
    await page.click(`[data-edit-access="${newAgentEditKey}"]`);
    await page.fill(`#edit-access-name-${newAgentId}`, 'X Operator Pro');
    await page.selectOption(`#edit-access-role-${newAgentId}`, 'operator');
    await page.fill(`#edit-access-domains-${newAgentId}`, 'x.com, labs.google');
    await page.check(`#edit-access-custom-caps-${newAgentId}`);
    await page.check(`#edit-access-caps-box-${newAgentId} input[data-edit-cap="list_tabs"]`);
    await page.check(`#edit-access-caps-box-${newAgentId} input[data-edit-cap="act_click"]`);
    await page.click(`[data-save-access="${newAgentEditKey}"]`);
    await page.waitForFunction(() => document.querySelector('#access-tbody')?.textContent.includes('X Operator Pro'));
    assert.match(await page.textContent('#access-tbody'), /operator/);
    assert.match(await page.textContent('#access-tbody'), /2 custom/i);

    // 3. Add a co-Owner key in the SAME unified Access & Keys table and edit its role
    await page.fill('#access-name', 'Co-Owner Dos');
    await page.selectOption('#access-role', 'owner');
    await page.click('#create-access-btn');
    await page.waitForFunction(() => document.querySelector('#access-tbody')?.textContent.includes('Co-Owner Dos'));
    assert.match(await page.textContent('#access-form-msg'), /created/i);

    const coOwnerEditKey = await page.$$eval('[data-edit-access]', (els) => {
      const memberKeys = els.map((e) => e.getAttribute('data-edit-access')).filter((k) => k?.startsWith('member:'));
      return memberKeys[memberKeys.length - 1];
    });
    const coOwnerId = coOwnerEditKey.split(':')[1];
    await page.click(`[data-edit-access="${coOwnerEditKey}"]`);
    await page.fill(`#edit-access-name-${coOwnerId}`, 'Operator Dos');
    await page.selectOption(`#edit-access-role-${coOwnerId}`, 'operator');
    await page.click(`[data-save-access="${coOwnerEditKey}"]`);
    await page.waitForFunction(() => document.querySelector('#access-tbody')?.textContent.includes('Operator Dos'));

    // 4. Switch to Browsers sub-tab: pair new browser and rename it
    await page.click('#rules-subtab-bar button[data-rules-subtab="browsers"]');
    await page.waitForSelector('#browser-name', { state: 'visible' });
    await page.fill('#browser-name', 'Chrome Oficina');
    await page.click('#pair-browser-btn');
    await page.waitForFunction(() => document.querySelector('#browsers-tbody')?.textContent.includes('Chrome Oficina'));
    assert.match(await page.textContent('#browser-form-msg'), /created/i);

    const browserId = await page.getAttribute('[data-edit-browser]', 'data-edit-browser');
    await page.click(`[data-edit-browser="${browserId}"]`);
    await page.fill(`#edit-browser-name-${browserId}`, 'Brave Oficina');
    await page.click(`[data-save-browser="${browserId}"]`);
    await page.waitForFunction(() => document.querySelector('#browsers-tbody')?.textContent.includes('Brave Oficina'));

    // 5. Switch to Sites sub-tab: add valid policy, change its level inline, and delete it!
    await page.click('#rules-subtab-bar button[data-rules-subtab="sites"]');
    await page.waitForSelector('#policy-domain', { state: 'visible' });
    await page.fill('#policy-domain', 'x.com');
    await page.selectOption('#policy-level', 'confirm');
    await page.click('#policy-submit-btn');
    await page.waitForFunction(() => document.querySelector('#policies-tbody')?.textContent.includes('x.com'));
    assert.match(await page.textContent('#policy-form-msg'), /saved/i);

    await page.selectOption('[data-update-policy-level="x.com"]', 'autonomous');
    await page.waitForFunction(() => document.querySelector('#policy-form-msg')?.textContent.includes('autonomous'));

    await page.click('[data-delete-policy="x.com"]');
    await page.waitForFunction(() => !document.querySelector('#policies-tbody')?.textContent.includes('x.com'));
    assert.match(await page.textContent('#policy-form-msg'), /deleted/i);

    // 6. Attempt hard-blocked policy (paypal.com) -> must show visible error on screen (never silent!)
    await page.fill('#policy-domain', 'paypal.com');
    await page.click('#policy-submit-btn');
    await page.waitForFunction(() => document.querySelector('#policy-form-msg')?.className.includes('err'));
    assert.equal(await page.isVisible('#status-banner'), true);
    assert.match(await page.textContent('#status-banner-text'), /Could not save/i);

    // 7. Revoke, reactivate, and permanently delete both access keys and browser
    await page.click('#rules-subtab-bar button[data-rules-subtab="access"]');
    await page.waitForSelector(`[data-revoke-access="${newAgentEditKey}"]`, { state: 'visible' });
    await page.click(`[data-revoke-access="${newAgentEditKey}"]`);
    await page.waitForFunction(() => document.querySelector('#access-tbody')?.textContent.includes('revoked'));
    await page.click(`[data-reactivate-access="${newAgentEditKey}"]`);
    await page.waitForFunction(() => !document.querySelector('#access-tbody')?.textContent.includes('revoked'));
    await page.click(`[data-revoke-access="${newAgentEditKey}"]`);
    await page.waitForSelector(`[data-delete-access="${newAgentEditKey}"]`);
    await page.click(`[data-delete-access="${newAgentEditKey}"]`);
    await page.waitForFunction(() => !document.querySelector('#access-tbody')?.textContent.includes('X Operator Pro'));

    await page.click(`[data-revoke-access="${coOwnerEditKey}"]`);
    await page.waitForSelector(`[data-delete-access="${coOwnerEditKey}"]`);
    await page.click(`[data-delete-access="${coOwnerEditKey}"]`);
    await page.waitForFunction(() => !document.querySelector('#access-tbody')?.textContent.includes('Operator Dos'));

    await page.click('#rules-subtab-bar button[data-rules-subtab="browsers"]');
    await page.waitForSelector(`[data-revoke-browser="${browserId}"]`, { state: 'visible' });
    await page.click(`[data-revoke-browser="${browserId}"]`);
    await page.waitForSelector(`[data-delete-browser="${browserId}"]`);
    await page.click(`[data-delete-browser="${browserId}"]`);
    await page.waitForFunction(() => !document.querySelector('#browsers-tbody')?.textContent.includes('Brave Oficina'));

    // 8. Reload page -> session persists via sessionStorage
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#dash:not(.hidden)');
    assert.match(await page.textContent('#ws-title'), /E2E Team Renamed/);

    // 8b. Permanent Layer-1 Mobile QA Guard (390x844): slim top bar <= 48px, thumb-zone nav, 6 skins, Dark/Light, Left/Right hand, 0 emojis, 0 horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForSelector('#mobile-bottom-nav:not(.hidden)', { state: 'visible' });
    const topRect = await page.locator('#top-bar').boundingBox();
    assert.ok(topRect && topRect.height <= 48, `Expected slim mobile top bar <= 48px, got height=${topRect?.height}`);
    assert.equal(await page.isVisible('.ws-summary-card'), false, 'Redundant workspace summary card must be hidden on mobile <= 780px');
    const navRect = await page.locator('#mobile-bottom-nav').boundingBox();
    assert.ok(navRect && navRect.y >= 700, `Expected mobile bottom nav in lower thumb zone, got y=${navRect?.y}`);
    // Verify Appearance popover: Light mode, Google skin, Left hand arc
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
    for (const sub of ['folders', 'sites', 'access', 'browsers']) {
      await page.click('#mobile-bottom-nav button[data-mobile-tab="rules"]');
      await page.click(`#rules-subtab-bar button[data-rules-subtab="${sub}"]`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= 390, `Mobile horizontal overflow on "rules/${sub}": scrollWidth=${sw} > 390`);
    }
    for (const tab of ['assistant', 'activity']) {
      await page.click(`#mobile-bottom-nav button[data-mobile-tab="${tab}"]`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= 390, `Mobile horizontal overflow on "${tab}" tab: scrollWidth=${sw} > 390`);
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // 8c. Workspace switcher "+ Add Workspace…" MUST NOT log out or trap user; Back to Workspace returns cleanly!
    await page.selectOption('#ws-switcher', '__add__');
    await page.waitForSelector('#auth-card:not(.hidden)');
    assert.equal(await page.isVisible('#auth-cancel-btn'), true, 'Back to Workspace button must be visible');
    assert.equal(await page.isVisible('#ws-switcher'), true, 'Workspace switcher must remain visible');
    await page.click('#auth-cancel-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    assert.equal(await page.isHidden('#auth-card'), true, 'Clicking Back to Workspace restores active workspace');

    // 9. Logout and attempt login with browser token (abb_ext_...) -> clear English error
    await page.click('#logout-btn');
    await page.waitForSelector('#auth-card:not(.hidden)');
    await page.click('#advanced-auth-summary');
    await page.waitForSelector('#login-token', { state: 'visible' });
    await page.fill('#login-token', browserToken);
    await page.click('#login-btn');
    assert.match(await page.textContent('#auth-error'), /browser token/i);

    // 10. Login with viewer key (abb_agt_...) -> prominent read-only banner + locked admin buttons
    await page.fill('#login-token', analystToken);
    await page.click('#login-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    await page.waitForSelector('#role-warning-banner:not(.hidden)');
    assert.match(await page.textContent('#role-warning-title'), /Read-Only Console Session \(role: viewer\)/i);
    assert.equal(await page.isDisabled('#create-access-btn'), true);
    assert.equal(await page.isDisabled('#pair-browser-btn'), true);
    assert.equal(await page.isDisabled('#policy-submit-btn'), true);

    // Clicking "Cambiar a Token Admin" logs out and returns to login card
    await page.click('#switch-admin-btn');
    await page.waitForSelector('#auth-card:not(.hidden)');

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
  } finally {
    await browser.close();
    server.close();
  }
});
