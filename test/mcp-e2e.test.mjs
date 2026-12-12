import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createNativeMessageDecoder, encodeNativeMessage } from '../bridge/protocol.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('Full E2E: Mock Chrome Extension <-> Real Native Host <-> Unix Socket <-> Real MCP Server (all 7 tools + zero-exposure vault)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-e2e-'));
  const socketPath = path.join(tmpDir, 'bridge.sock');
  const vaultDataDir = path.join(tmpDir, 'vault');
  const downloadsInbox = path.join(tmpDir, 'shortforge-media');
  const chromeRawDownload = path.join(tmpDir, 'chrome-dl.mp4');
  fs.writeFileSync(chromeRawDownload, Buffer.from('FAKE_MP4_BINARY_CONTENT'));

  const RAW_SECRET = 'ws_live_ZERO_EXPOSURE_SECRET_778899';

  // 1. Spawn REAL Native Messaging Host child process
  const nativeHost = spawn(
    process.execPath,
    [
      path.join(ROOT, 'bridge/native-host.mjs'),
      '--socket',
      socketPath,
      '--vault-data-dir',
      vaultDataDir,
    ],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        AGENTMINE_ALLOWED_DOWNLOAD_DIRS: tmpDir,
      },
    }
  );

  let hostReadyResolve;
  const hostReady = new Promise((r) => (hostReadyResolve = r));
  let generatedMedia = false;

  // Wire mock Chrome extension on Native Host's stdin/stdout using real 4-byte LE framing
  const decoder = createNativeMessageDecoder((msg) => {
    if (msg.type === 'host_ready') {
      hostReadyResolve(msg);
      return;
    }
    if (msg.type === 'request') {
      const reply = (ok, payload) => {
        const frame = encodeNativeMessage(
          ok
            ? { type: 'response', id: msg.id, ok: true, result: payload }
            : { type: 'response', id: msg.id, ok: false, error: payload }
        );
        nativeHost.stdin.write(frame);
      };

      switch (msg.method) {
        case 'browser_list_tabs':
          return reply(true, {
            paused: false,
            tabs: [
              {
                tabId: 101,
                title: 'Google Flow',
                url: 'https://labs.google/fx/tools/flow',
                origin: 'https://labs.google',
                hostname: 'labs.google',
                policyLevel: 'autonomous',
              },
            ],
          });

        case 'browser_ensure_tab':
          return reply(true, { tabId: 101, url: msg.params.url, reused: true });

        case 'browser_snapshot_a11y':
          return reply(true, {
            tabId: 101,
            origin: 'https://labs.google',
            url: 'https://labs.google/fx/tools/flow',
            title: 'Google Flow',
            nodes: [
              { refId: 'e1', role: 'textbox', name: 'Enter your prompt' },
              { refId: 'e2', role: 'button', name: 'Generate' },
              ...(generatedMedia ? [{ refId: 'e3', role: 'button', name: 'Download' }] : []),
            ],
            media: { ready: generatedMedia, durationSec: generatedMedia ? 6.5 : null },
            humanChallenge: { detected: false },
          });

        case 'browser_act':
          if (msg.params.action === 'click' && msg.params.refId === 'e2') {
            generatedMedia = true;
          }
          return reply(true, { ok: true, status: 'executed', action: msg.params.action });

        case 'browser_download_to': {
          // Recreate source download each time so move works for both direct call & recipe call
          fs.writeFileSync(chromeRawDownload, Buffer.from('FAKE_MP4_BINARY_CONTENT'));
          return reply(true, {
            downloadedPath: chromeRawDownload,
            filename: 'flow_out.mp4',
            bytes: 23,
            mime: 'video/mp4',
          });
        }

        case 'browser_capture_secret_to_vault':
          return reply(true, {
            approved: true,
            secretName: msg.params.secretName,
            rawValue: RAW_SECRET,
            description: msg.params.description || 'Captured from console',
          });

        case 'browser_request_human_step':
          return reply(true, {
            status: 'resumed',
            reason: msg.params.reason,
            resumedAt: new Date().toISOString(),
          });

        default:
          return reply(false, `Unsupported mock method: ${msg.method}`);
      }
    }
  });

  nativeHost.stdout.on('data', (chunk) => decoder.push(chunk));
  await hostReady;

  // Send extension_ready handshake
  nativeHost.stdin.write(encodeNativeMessage({ type: 'extension_ready', version: '0.1.0' }));

  // 2. Connect REAL MCP Client to bundled dist/mcp-server.mjs over stdio
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      path.join(ROOT, 'dist/mcp-server.mjs'),
      '--data-dir',
      path.dirname(socketPath),
      '--socket',
      socketPath,
      '--recipes-dir',
      path.join(ROOT, 'recipes'),
    ],
  });

  const mcpClient = new Client({ name: 'abb-e2e-test', version: '0.1.0' });

  try {
    await mcpClient.connect(transport);

    // Verify all 13 tools are registered (9 core + 4 Site Customization & Time-Series Intelligence tools)
    const listedTools = await mcpClient.listTools();
    const names = listedTools.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'browser_act',
      'browser_analyze_post_nuance',
      'browser_capture_secret_to_vault',
      'browser_download_to',
      'browser_extract_site_intel',
      'browser_get_entity_series',
      'browser_list_site_adapters',
      'browser_list_tabs',
      'browser_release_tab_lock',
      'browser_request_human_step',
      'browser_run_recipe',
      'browser_save_site_adapter',
      'browser_snapshot_a11y',
    ]);

    // Site Intelligence MCP tools E2E check
    const adaptersRes = await mcpClient.callTool({ name: 'browser_list_site_adapters', arguments: {} });
    assert.equal(adaptersRes.isError, undefined);
    assert.ok(adaptersRes.structuredContent.count >= 6);

    const saveAdapterRes = await mcpClient.callTool({
      name: 'browser_save_site_adapter',
      arguments: { id: 'hn', name: 'Hacker News', domains: ['news.ycombinator.com'], entityType: 'post', trackedMetrics: ['likes', 'replies'] },
    });
    assert.equal(saveAdapterRes.isError, undefined);

    const extractRes = await mcpClient.callTool({
      name: 'browser_extract_site_intel',
      arguments: {
        url: 'https://x.com/home',
        text: '@agentmine launched Site Intelligence MCP tools — 11.2K views 380 likes 29 replies',
        track: true,
        entityId: 'x:post:e2e_1',
        entityLabel: 'E2E Tracked Post',
      },
    });
    assert.equal(extractRes.isError, undefined);
    assert.equal(extractRes.structuredContent.trackedCount, 1);

    const seriesRes = await mcpClient.callTool({
      name: 'browser_get_entity_series',
      arguments: { entityId: 'x:post:e2e_1' },
    });
    assert.equal(seriesRes.isError, undefined);
    assert.equal(seriesRes.structuredContent.snapshots.length, 1);

    // Tool 1: browser_list_tabs
    const tabsRes = await mcpClient.callTool({ name: 'browser_list_tabs', arguments: {} });
    assert.equal(tabsRes.isError, undefined);
    assert.equal(tabsRes.structuredContent.count, 1);
    assert.equal(tabsRes.structuredContent.tabs[0].hostname, 'labs.google');

    // Tool 2: browser_snapshot_a11y (untrusted web content tag)
    const snapRes = await mcpClient.callTool({
      name: 'browser_snapshot_a11y',
      arguments: { tabId: 101 },
    });
    assert.equal(snapRes.structuredContent.trust, 'untrusted_web_content');
    assert.ok(snapRes.structuredContent.data.nodes.length >= 2);

    // Tool 3: browser_act (valid + blocked)
    const actOk = await mcpClient.callTool({
      name: 'browser_act',
      arguments: { tabId: 101, action: 'fill', refId: 'e1', value: 'Neon cyber cat' },
    });
    assert.equal(actOk.isError, undefined);

    const actBlocked = await mcpClient.callTool({
      name: 'browser_act',
      arguments: { tabId: 101, action: 'fill', refId: 'e1', value: 'javascript:alert(1)' },
    });
    assert.equal(actBlocked.isError, true);

    // Tool 4: browser_download_to (allowed + blocked path traversal)
    const dlOk = await mcpClient.callTool({
      name: 'browser_download_to',
      arguments: { tabId: 101, destinationDir: downloadsInbox, filename: 'short.mp4' },
    });
    assert.equal(dlOk.isError, undefined);
    assert.equal(fs.existsSync(path.join(downloadsInbox, 'short.mp4')), true);

    const dlBad = await mcpClient.callTool({
      name: 'browser_download_to',
      arguments: { tabId: 101, destinationDir: '/etc', filename: 'oops.mp4' },
    });
    assert.equal(dlBad.isError, true);

    // Tool 5: browser_run_recipe (google-flow.generate-short)
    const recipeRes = await mcpClient.callTool({
      name: 'browser_run_recipe',
      arguments: {
        recipeId: 'google-flow.generate-short',
        inputs: {
          prompt: 'Golden hour desert drone shot',
          aspectRatio: '9:16',
          outputPath: path.join(downloadsInbox, 'flow-short.mp4'),
        },
      },
    });
    assert.equal(recipeRes.isError, undefined);
    assert.equal(recipeRes.structuredContent.ok, true);
    assert.equal(recipeRes.structuredContent.outputs.provider, 'google_flow_browser');
    assert.equal(fs.existsSync(path.join(downloadsInbox, 'flow-short.mp4')), true);

    // Tool 6: browser_capture_secret_to_vault (ZERO-EXPOSURE VERIFICATION!)
    const capRes = await mcpClient.callTool({
      name: 'browser_capture_secret_to_vault',
      arguments: {
        tabId: 101,
        secretName: 'WAVESPEED_API_KEY',
        cssSelector: '#api-key-code',
        description: 'E2E zero-exposure test key',
      },
    });
    assert.equal(capRes.isError, undefined);
    assert.equal(capRes.structuredContent.saved, true);
    assert.equal(capRes.structuredContent.name, 'WAVESPEED_API_KEY');
    assert.equal(capRes.structuredContent.masked, 'ws_l••••8899');

    // CRITICAL: Raw secret MUST NEVER appear anywhere in MCP response text or structuredContent!
    const entireMcpReply = JSON.stringify(capRes);
    assert.equal(entireMcpReply.includes(RAW_SECRET), false);

    // Verify atomic 0600 AES-256-GCM encrypted write in isolated temp vault
    const vaultFile = path.join(vaultDataDir, 'vault.json');
    assert.equal(fs.statSync(vaultFile).mode & 0o777, 0o600);
    const rawVaultDisk = fs.readFileSync(vaultFile, 'utf8');
    assert.equal(rawVaultDisk.includes(RAW_SECRET), false);
    const stored = JSON.parse(rawVaultDisk);
    assert.equal(stored.version, 2);
    assert.equal(stored.cipher, 'aes-256-gcm');
    assert.equal(stored.secrets.WAVESPEED_API_KEY.value, undefined);
    assert.ok(stored.secrets.WAVESPEED_API_KEY.encrypted.startsWith('v2:aes-256-gcm:'));
    assert.equal(stored.secrets.WAVESPEED_API_KEY.masked, 'ws_l••••8899');

    // Tool 7: browser_request_human_step
    const humanRes = await mcpClient.callTool({
      name: 'browser_request_human_step',
      arguments: {
        tabId: 101,
        reason: '2fa',
        instructions: 'Enter your 6-digit authenticator code',
      },
    });
    assert.equal(humanRes.isError, undefined);
    assert.equal(humanRes.structuredContent.status, 'resumed');
  } finally {
    await mcpClient.close().catch(() => {});
    nativeHost.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
