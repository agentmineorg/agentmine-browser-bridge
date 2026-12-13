import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../site/src/index.js';

test('bridge.agentmine.org Worker serves English homepage, /privacy, /api/recipes, /api/release, /llms.txt, /sitemap.xml', async () => {
  const homeRes = await worker.fetch(new Request('https://bridge.agentmine.org/'), {});
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.match(homeHtml, /<html lang="en">/);
  assert.match(homeHtml, /\/downloads\/agentmine-browser-bridge\.crx/);
  assert.match(homeHtml, /\/downloads\/agentmine-browser-bridge\.zip/);
  assert.match(homeHtml, /\/updates\.xml/);
  assert.match(homeHtml, /google-flow\.generate-short/);

  // Validate inline script syntax
  const m = homeHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, 'Inline script should exist');
  new Function(m[1]);

  const privRes = await worker.fetch(new Request('https://bridge.agentmine.org/privacy'), {});
  assert.equal(privRes.status, 200);
  const privHtml = await privRes.text();
  assert.match(privHtml, /Zero Telemetry/);
  assert.match(privHtml, /Limited Use/);
  assert.match(privHtml, /Optional Cloud Relay Mode/);

  const recRes = await worker.fetch(new Request('https://bridge.agentmine.org/api/recipes'), {});
  assert.equal(recRes.status, 200);
  const recJson = await recRes.json();
  assert.equal(recJson.count, 5);

  const relRes = await worker.fetch(new Request('https://bridge.agentmine.org/api/release'), {});
  assert.equal(relRes.status, 200);
  const relJson = await relRes.json();
  assert.ok(relJson.zip?.sha256);
  assert.ok(relJson.crx?.sha256);

  const llmsRes = await worker.fetch(new Request('https://bridge.agentmine.org/llms.txt'), {});
  assert.equal(llmsRes.status, 200);
  const llmsTxt = await llmsRes.text();
  assert.match(llmsTxt, /updates\.xml/);
  assert.match(llmsTxt, /\/mcp/);

  const consoleRes = await worker.fetch(new Request('https://bridge.agentmine.org/console'), {});
  assert.equal(consoleRes.status, 200);
  const consoleHtml = await consoleRes.text();
  assert.match(consoleHtml, /Bridge Dashboard/);
  assert.match(consoleHtml, /Access &amp; Keys/);
  assert.doesNotMatch(consoleHtml, /Multi-Admin/);
  assert.match(consoleHtml, /id="status-banner"/);
  assert.match(consoleHtml, /id="role-warning-banner"/);
  assert.match(consoleHtml, /id="create-ws-form"/);
  assert.match(consoleHtml, /id="login-form"/);
  const cm = consoleHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(cm, 'Console inline script should exist');
  new Function(cm[1]);
});
