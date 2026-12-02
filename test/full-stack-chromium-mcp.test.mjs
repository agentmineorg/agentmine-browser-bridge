import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { launchManagedBridgeBrowser } from '../scripts/launch-agent-browser.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function startFixtureApp() {
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Full-Stack Real Chromium MCP App</title></head>
<body>
  <h1>Real Chromium <-> Native Host <-> MCP</h1>
  <label for="msg-input">Video Prompt</label>
  <input id="msg-input" type="text" placeholder="Type prompt here" />
  <button id="run-btn" type="button">Render Clip</button>
  <div id="result-box">waiting</div>
  <script>
    document.getElementById('run-btn').addEventListener('click', () => {
      const v = document.getElementById('msg-input').value;
      document.getElementById('result-box').textContent = 'rendered:' + v;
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

test('TRUE FULL-STACK E2E: Real Chromium + Real MV3 Extension + Real Native Host + Real Unix Socket + Real MCP Server (zero human intervention)', async () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-fullstack-'));
  const userDataDir = path.join(tmpBase, 'chrome-profile');
  const bridgeDir = path.join(tmpBase, 'bridge-state');
  const vaultPath = path.join(tmpBase, 'vault', 'vault.json');
  const fixture = await startFixtureApp();

  let session = null;
  let mcpClient = null;
  let transport = null;

  try {
    // 1. Agent autonomously launches Chromium with MV3 extension + Native Host manifest (no mocks!)
    session = await launchManagedBridgeBrowser({
      userDataDir,
      bridgeDir,
      vaultPath,
      headless: true,
      initialUrl: fixture.url,
      allowDomains: [{ domain: '127.0.0.1', level: 'autonomous' }],
    });

    assert.equal(
      session.socketReady,
      true,
      `Expected real Native Messaging Host to open Unix socket at ${session.socketPath}`
    );

    // 2. Connect a REAL MCP Client over stdio to the REAL built MCP Server
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [
        path.join(ROOT, 'dist', 'mcp-server.mjs'),
        '--socket',
        session.socketPath,
        '--recipes-dir',
        path.join(ROOT, 'recipes'),
      ],
      env: {
        ...process.env,
        AGENTMINE_BROWSER_BRIDGE_DIR: bridgeDir,
        AGENTMINE_SECRET_VAULT_PATH: vaultPath,
      },
    });
    mcpClient = new Client({ name: 'fullstack-e2e-agent', version: '1.0.0' });
    await mcpClient.connect(transport);

    const parseTool = (res) => {
      assert.notEqual(res.isError, true, `MCP tool error: ${res.content?.[0]?.text}`);
      return res.structuredContent || JSON.parse(res.content[0].text);
    };

    // 3. Call browser_list_tabs through MCP -> Unix Socket -> Native Host -> Real Chromium MV3 SW!
    const tabsData = parseTool(await mcpClient.callTool({ name: 'browser_list_tabs', arguments: {} }));
    assert.ok(Array.isArray(tabsData.tabs) && tabsData.tabs.length >= 1, 'Expected real Chromium tab via MCP');
    const tab = tabsData.tabs.find((t) => String(t.url || '').includes('127.0.0.1'));
    assert.ok(tab, 'Expected allowlisted 127.0.0.1 tab');

    // 4. Call browser_snapshot_a11y through MCP -> Real Chromium Content Script!
    const snap = parseTool(await mcpClient.callTool({ name: 'browser_snapshot_a11y', arguments: { tabId: tab.tabId } }));
    assert.equal(snap.trust, 'untrusted_web_content');
    const nodes = snap.nodes || snap.data?.nodes || snap.snapshot?.nodes || [];
    const inputNode = nodes.find((n) => n.role === 'textbox');
    const btnNode = nodes.find((n) => n.role === 'button' && n.name === 'Render Clip');
    assert.ok(inputNode && btnNode, 'Expected textbox and button in real Chromium ARIA tree');

    // 5. Call browser_act (fill + click) through MCP and assert DOM mutation in Real Chromium!
    await mcpClient.callTool({
      name: 'browser_act',
      arguments: { tabId: tab.tabId, action: 'fill', refId: inputNode.refId, value: 'AgentMine live test' },
    });
    await mcpClient.callTool({
      name: 'browser_act',
      arguments: { tabId: tab.tabId, action: 'click', refId: btnNode.refId },
    });

    const resultText = await session.page.textContent('#result-box');
    assert.equal(resultText, 'rendered:AgentMine live test');
  } finally {
    if (mcpClient) await mcpClient.close().catch(() => {});
    if (session) await session.close().catch(() => {});
    await fixture.close().catch(() => {});
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
