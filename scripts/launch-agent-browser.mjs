#!/usr/bin/env node
/**
 * Autonomous Agent Browser Launcher for AgentMine Browser Bridge.
 *
 * Allows an AI agent (or CI/test harness) to launch its OWN Chromium browser with the
 * Autonomous Browser Bridge MV3 extension pre-loaded AND connected to the REAL Native
 * Messaging Host + Unix Socket (bridge.sock) — 100% autonomously, zero manual clicks.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { NATIVE_HOST_NAME, resolveSocketPath } from '../bridge/protocol.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_EXTENSION_DIR = path.join(ROOT, 'extension');

/**
 * Computes Chrome's deterministic 32-char (a-p) Extension ID from an unpacked directory path.
 */
export function computeUnpackedExtensionId(extensionDir = DEFAULT_EXTENSION_DIR) {
  const realDir = fs.realpathSync(path.resolve(extensionDir));
  const hex = crypto.createHash('sha256').update(realDir, 'utf8').digest('hex').slice(0, 32);
  return [...hex].map((ch) => String.fromCharCode(97 + Number.parseInt(ch, 16))).join('');
}

export function findChromiumExecutable() {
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
  for (const sys of ['/usr/bin/google-chrome', '/usr/local/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(sys)) return sys;
  }
  return undefined;
}

function writeWrapperHostScript({ wrapperPath, bridgeDir, vaultPath, downloadsDir, nodeBin }) {
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `export AGENTMINE_BRIDGE_DATA_DIR=${JSON.stringify(bridgeDir)}`,
    `export AGENTMINE_BROWSER_BRIDGE_DIR=${JSON.stringify(bridgeDir)}`,
    ...(vaultPath ? [`export AGENTMINE_SECRET_VAULT_PATH=${JSON.stringify(vaultPath)}`] : []),
    ...(downloadsDir ? [`export AGENTMINE_BRIDGE_DOWNLOADS_DIR=${JSON.stringify(downloadsDir)}`] : []),
    `export AGENTMINE_NODE_BIN=${JSON.stringify(nodeBin || process.execPath)}`,
    `exec ${JSON.stringify(path.join(ROOT, 'bridge', 'bin', 'agentmine-native-host'))} "$@"`,
    '',
  ];
  fs.mkdirSync(path.dirname(wrapperPath), { recursive: true });
  fs.writeFileSync(wrapperPath, lines.join('\n'), { mode: 0o755 });
  fs.chmodSync(wrapperPath, 0o755);
}

async function waitForFile(filePath, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

/**
 * Launches a real Chromium persistent context with the MV3 extension loaded and wired
 * to the real Native Messaging Host + Unix Socket (bridge.sock).
 */
export async function launchManagedBridgeBrowser({
  userDataDir = path.join(os.homedir(), '.config', 'agentmine-browser-bridge', 'agent-chrome-profile'),
  bridgeDir = path.join(os.homedir(), '.config', 'agentmine-browser-bridge'),
  vaultPath = '',
  downloadsDir = '',
  extensionDir = DEFAULT_EXTENSION_DIR,
  headless = true,
  initialUrl = 'about:blank',
  allowDomains = [],
  cdpPort = 0,
} = {}) {
  const resolvedProfile = path.resolve(userDataDir);
  const resolvedBridgeDir = path.resolve(bridgeDir);
  const resolvedExtDir = path.resolve(extensionDir);
  const expectedExtId = computeUnpackedExtensionId(resolvedExtDir);
  const socketPath = resolveSocketPath('', resolvedBridgeDir);

  fs.mkdirSync(resolvedProfile, { recursive: true });
  fs.mkdirSync(resolvedBridgeDir, { recursive: true });
  try {
    if (fs.existsSync(socketPath)) fs.unlinkSync(socketPath);
  } catch {
    // ignore stale socket removal error
  }

  // Write an isolated native host wrapper so Chrome GUI/headless spawns with exact Node & env
  const wrapperPath = path.join(resolvedBridgeDir, 'native-host-launcher.sh');
  writeWrapperHostScript({
    wrapperPath,
    bridgeDir: resolvedBridgeDir,
    vaultPath,
    downloadsDir,
    nodeBin: process.execPath,
  });

  // Register Native Messaging Host in isolated XDG_CONFIG_HOME for both chromium & google-chrome
  // (Linux Chromium resolves NativeMessagingHosts via $XDG_CONFIG_HOME/chromium/NativeMessagingHosts/)
  const xdgConfigHome = path.join(resolvedProfile, '.xdg-config');
  const manifest = {
    name: NATIVE_HOST_NAME,
    description: 'Autonomous Browser Bridge Native Messaging Host (Agent-Managed Chromium)',
    path: wrapperPath,
    type: 'stdio',
    allowed_origins: [`chrome-extension://${expectedExtId}/`],
  };
  const manifestDirs = [
    path.join(xdgConfigHome, 'chromium', 'NativeMessagingHosts'),
    path.join(xdgConfigHome, 'google-chrome', 'NativeMessagingHosts'),
    path.join(resolvedProfile, 'NativeMessagingHosts'),
  ];
  const manifestPaths = [];
  for (const dir of manifestDirs) {
    fs.mkdirSync(dir, { recursive: true });
    const mp = path.join(dir, `${NATIVE_HOST_NAME}.json`);
    fs.writeFileSync(mp, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    manifestPaths.push(mp);
  }
  const manifestPath = manifestPaths[0];

  const args = [
    ...(headless ? ['--headless=new'] : []),
    `--disable-extensions-except=${resolvedExtDir}`,
    `--load-extension=${resolvedExtDir}`,
    '--no-sandbox',
    '--disable-gpu',
    ...(cdpPort > 0 ? [`--remote-debugging-port=${cdpPort}`] : []),
  ];

  const context = await chromium.launchPersistentContext(resolvedProfile, {
    executablePath: findChromiumExecutable(),
    headless: false, // Required by Chromium to load MV3 extensions even with --headless=new
    env: {
      ...process.env,
      XDG_CONFIG_HOME: xdgConfigHome,
    },
    args,
  });

  let [sw] = context.serviceWorkers();
  if (!sw) {
    sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  }
  const actualExtId = new URL(sw.url()).host;

  // If Chromium derived a different ID (e.g. symlink difference), rewrite manifests and reconnect
  if (actualExtId !== expectedExtId) {
    manifest.allowed_origins = [`chrome-extension://${actualExtId}/`];
    for (const mp of manifestPaths) {
      fs.writeFileSync(mp, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }
  }

  // Open popup briefly if needed to allow initial domains and trigger native host handshake
  const popupPage = await context.newPage();
  await popupPage.goto(`chrome-extension://${actualExtId}/popup/popup.html`, { waitUntil: 'domcontentloaded' });

  // Wait for Native Host socket to come online (if not immediately up, trigger reconnect)
  let socketReady = await waitForFile(socketPath, 4000);
  if (!socketReady) {
    await popupPage
      .evaluate(() => chrome.runtime.sendMessage({ type: 'abb_reconnect_native' }))
      .catch(() => {});
    socketReady = await waitForFile(socketPath, 10_000);
  }

  // Optionally allowlist domains explicitly requested by the caller
  if (allowDomains.length > 0 && (await popupPage.isVisible('#advanced-auth-summary').catch(() => false))) {
    await popupPage.click('#advanced-auth-summary').catch(() => {});
    await popupPage.click('#local-only-btn').catch(() => {});
  }
  if (allowDomains.length > 0) {
    await popupPage.click('#folders-subtab-bar button[data-folder-subtab="sites"]').catch(() => {});
  }
  for (const entry of allowDomains) {
    const domain = typeof entry === 'string' ? entry : entry.domain;
    const level = typeof entry === 'string' ? 'autonomous' : (entry.level || 'autonomous');
    await popupPage.fill('#site-domain-input', domain);
    await popupPage.selectOption('#site-level-select', level);
    await popupPage.click('#add-site-form button[type="submit"]');
    await new Promise((r) => setTimeout(r, 150));
  }

  const page = context.pages().find((p) => p !== popupPage) || (await context.newPage());
  if (initialUrl && initialUrl !== 'about:blank') {
    await page.goto(initialUrl, { waitUntil: 'domcontentloaded' });
  }

  return {
    context,
    page,
    popupPage,
    extensionId: actualExtId,
    socketPath,
    socketReady,
    manifestPath,
    userDataDir: resolvedProfile,
    async close() {
      await context.close();
    },
  };
}

// CLI execution mode
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const headless = !args.includes('--headed');
  const allowDomains = [];
  let cdpPort = 0;
  let initialUrl = 'about:blank';
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--allow' && args[i + 1]) allowDomains.push(args[++i]);
    if (args[i] === '--cdp-port' && args[i + 1]) cdpPort = Number(args[++i]) || 0;
    if (args[i] === '--url' && args[i + 1]) initialUrl = args[++i];
  }

  const session = await launchManagedBridgeBrowser({
    headless,
    allowDomains,
    cdpPort,
    initialUrl,
  });

  console.log(
    JSON.stringify(
      {
        ok: session.socketReady,
        extensionId: session.extensionId,
        socketPath: session.socketPath,
        manifestPath: session.manifestPath,
        userDataDir: session.userDataDir,
        headless,
        cdpPort: cdpPort || null,
      },
      null,
      2
    )
  );

  if (!session.socketReady) {
    console.error('Native Messaging Host socket did not come online.');
    await session.close();
    process.exit(1);
  }

  const shutdown = async () => {
    await session.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
