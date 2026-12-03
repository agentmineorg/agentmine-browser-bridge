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

    // 1. Create workspace
    await page.fill('#new-ws-name', 'E2E Team');
    await page.fill('#new-owner-name', 'Owner Uno');
    await page.click('#create-ws-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    await page.waitForSelector('#new-token-banner:not(.hidden)');

    const createdJson = JSON.parse(await page.textContent('#new-token-pre'));
    const analystToken = createdJson.defaultAgent.token;
    const browserToken = createdJson.browser.token;
    assert.ok(analystToken.startsWith('abb_agt_'));
    assert.ok(browserToken.startsWith('abb_ext_'));

    // Role warning must be hidden for owner
    assert.equal(await page.isVisible('#role-warning-banner'), false);

    // 1b. Rename workspace inline
    await page.click('#ws-rename-toggle-btn');
    await page.fill('#ws-rename-input', 'E2E Team Renamed');
    await page.click('#ws-rename-save-btn');
    await page.waitForFunction(() => document.querySelector('#ws-title')?.textContent.includes('E2E Team Renamed'));

    // 2. Add new agent token, edit its role/domains/custom capabilities, rotate token, revoke, reactivate, and delete
    await page.fill('#agent-name', 'X Publisher Bot');
    await page.selectOption('#agent-role', 'publisher');
    await page.fill('#agent-domains', 'x.com');
    await page.click('#create-agent-btn');
    await page.waitForFunction(() => document.querySelector('#agents-tbody')?.textContent.includes('X Publisher Bot'));
    assert.match(await page.textContent('#agent-form-msg'), /creado/i);

    const newAgentId = await page.getAttribute('[data-edit-agent]', 'data-edit-agent');
    await page.click(`[data-edit-agent="${newAgentId}"]`);
    await page.fill(`#edit-agent-name-${newAgentId}`, 'X Operator Pro');
    await page.selectOption(`#edit-agent-role-${newAgentId}`, 'operator');
    await page.fill(`#edit-agent-domains-${newAgentId}`, 'x.com, labs.google');
    await page.check(`#edit-agent-custom-caps-${newAgentId}`);
    await page.check(`#edit-agent-caps-box-${newAgentId} input[data-edit-agent-cap="list_tabs"]`);
    await page.check(`#edit-agent-caps-box-${newAgentId} input[data-edit-agent-cap="act_click"]`);
    await page.click(`[data-save-agent="${newAgentId}"]`);
    await page.waitForFunction(() => document.querySelector('#agents-tbody')?.textContent.includes('X Operator Pro'));
    assert.match(await page.textContent('#agents-tbody'), /operator/);
    assert.match(await page.textContent('#agents-tbody'), /2 permisos custom/);

    // 3. Add new member and edit their role
    await page.fill('#member-name', 'Co-Admin Dos');
    await page.selectOption('#member-role', 'admin');
    await page.click('#create-member-btn');
    await page.waitForFunction(() => document.querySelector('#members-tbody')?.textContent.includes('Co-Admin Dos'));
    assert.match(await page.textContent('#member-form-msg'), /agregado/i);

    const memberIds = await page.$$eval('[data-edit-member]', (els) => els.map((e) => e.getAttribute('data-edit-member')));
    const coAdminId = memberIds[memberIds.length - 1];
    await page.click(`[data-edit-member="${coAdminId}"]`);
    await page.fill(`#edit-member-name-${coAdminId}`, 'Operador Dos');
    await page.selectOption(`#edit-member-role-${coAdminId}`, 'operator');
    await page.click(`[data-save-member="${coAdminId}"]`);
    await page.waitForFunction(() => document.querySelector('#members-tbody')?.textContent.includes('Operador Dos'));

    // 4. Pair new browser and rename it
    await page.fill('#browser-name', 'Chrome Oficina');
    await page.click('#pair-browser-btn');
    await page.waitForFunction(() => document.querySelector('#browsers-tbody')?.textContent.includes('Chrome Oficina'));
    assert.match(await page.textContent('#browser-form-msg'), /creado/i);

    const browserId = await page.getAttribute('[data-edit-browser]', 'data-edit-browser');
    await page.click(`[data-edit-browser="${browserId}"]`);
    await page.fill(`#edit-browser-name-${browserId}`, 'Brave Oficina');
    await page.click(`[data-save-browser="${browserId}"]`);
    await page.waitForFunction(() => document.querySelector('#browsers-tbody')?.textContent.includes('Brave Oficina'));

    // 5. Add valid policy, change its level inline, and delete it!
    await page.fill('#policy-domain', 'x.com');
    await page.selectOption('#policy-level', 'confirm');
    await page.click('#policy-submit-btn');
    await page.waitForFunction(() => document.querySelector('#policies-tbody')?.textContent.includes('x.com'));
    assert.match(await page.textContent('#policy-form-msg'), /guardada/i);

    await page.selectOption('[data-update-policy-level="x.com"]', 'autonomous');
    await page.waitForFunction(() => document.querySelector('#policy-form-msg')?.textContent.includes('autonomous'));

    await page.click('[data-delete-policy="x.com"]');
    await page.waitForFunction(() => !document.querySelector('#policies-tbody')?.textContent.includes('x.com'));
    assert.match(await page.textContent('#policy-form-msg'), /eliminada/i);

    // 6. Attempt hard-blocked policy (paypal.com) -> must show visible error on screen (never silent!)
    await page.fill('#policy-domain', 'paypal.com');
    await page.click('#policy-submit-btn');
    await page.waitForFunction(() => document.querySelector('#policy-form-msg')?.className.includes('err'));
    assert.equal(await page.isVisible('#status-banner'), true);
    assert.match(await page.textContent('#status-banner-text'), /No se pudo guardar/i);

    // 7. Revoke, reactivate, and permanently delete agent, member, and browser
    await page.click(`[data-revoke-agent="${newAgentId}"]`);
    await page.waitForFunction(() => document.querySelector('#agents-tbody')?.textContent.includes('revocado'));
    await page.click(`[data-reactivate-agent="${newAgentId}"]`);
    await page.waitForFunction(() => !document.querySelector('#agents-tbody')?.textContent.includes('revocado'));
    await page.click(`[data-revoke-agent="${newAgentId}"]`);
    await page.waitForSelector(`[data-delete-agent="${newAgentId}"]`);
    await page.click(`[data-delete-agent="${newAgentId}"]`);
    await page.waitForFunction(() => !document.querySelector('#agents-tbody')?.textContent.includes('X Operator Pro'));

    await page.click(`[data-revoke-member="${coAdminId}"]`);
    await page.waitForSelector(`[data-delete-member="${coAdminId}"]`);
    await page.click(`[data-delete-member="${coAdminId}"]`);
    await page.waitForFunction(() => !document.querySelector('#members-tbody')?.textContent.includes('Operador Dos'));

    await page.click(`[data-revoke-browser="${browserId}"]`);
    await page.waitForSelector(`[data-delete-browser="${browserId}"]`);
    await page.click(`[data-delete-browser="${browserId}"]`);
    await page.waitForFunction(() => !document.querySelector('#browsers-tbody')?.textContent.includes('Brave Oficina'));

    // 8. Reload page -> session persists via sessionStorage
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#dash:not(.hidden)');
    assert.match(await page.textContent('#ws-title'), /E2E Team Renamed/);

    // 9. Logout and attempt login with browser token (abb_ext_...) -> clear Spanish error
    await page.click('#logout-btn');
    await page.waitForSelector('#auth-card:not(.hidden)');
    await page.fill('#login-token', browserToken);
    await page.click('#login-btn');
    assert.match(await page.textContent('#auth-error'), /token de navegador/i);

    // 10. Login with analyst agent token (abb_agt_...) -> prominent read-only banner + locked admin buttons
    await page.fill('#login-token', analystToken);
    await page.click('#login-btn');
    await page.waitForSelector('#dash:not(.hidden)');
    await page.waitForSelector('#role-warning-banner:not(.hidden)');
    assert.match(await page.textContent('#role-warning-title'), /Token de Agente \(analyst\)/i);
    assert.equal(await page.isDisabled('#create-agent-btn'), true);
    assert.equal(await page.isDisabled('#create-member-btn'), true);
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
