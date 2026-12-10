import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../site/src/index.js';

test('bridge.agentmine.org Worker serves bilingual homepage, /privacy, /api/recipes, /api/release, /llms.txt, /sitemap.xml', async () => {
  const esRes = await worker.fetch(new Request('https://bridge.agentmine.org/'), {});
  assert.equal(esRes.status, 200);
  const esHtml = await esRes.text();
  assert.match(esHtml, /\/downloads\/agentmine-browser-bridge\.crx/);
  assert.match(esHtml, /\/downloads\/agentmine-browser-bridge\.zip/);
  assert.match(esHtml, /\/updates\.xml/);
  assert.match(esHtml, /google-flow\.generate-short/);

  // Validate inline script syntax
  const m = esHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, 'Inline script should exist');
  new Function(m[1]);

  const enRes = await worker.fetch(new Request('https://bridge.agentmine.org/?lang=en'), {});
  assert.equal(enRes.status, 200);
  assert.match(await enRes.text(), /<html lang="en">/);

  const privRes = await worker.fetch(new Request('https://bridge.agentmine.org/privacy'), {});
  assert.equal(privRes.status, 200);
  assert.match(await privRes.text(), /Zero Telemetry/);

  const recRes = await worker.fetch(new Request('https://bridge.agentmine.org/api/recipes'), {});
  assert.equal(recRes.status, 200);
  const recJson = await recRes.json();
  assert.equal(recJson.count, 4);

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
  assert.match(consoleHtml, /Workspace Console/);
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
