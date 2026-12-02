#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NATIVE_HOST_NAME } from './protocol.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const LINUX_BROWSER_TARGETS = {
  chrome: path.join(os.homedir(), '.config', 'google-chrome', 'NativeMessagingHosts'),
  brave: path.join(os.homedir(), '.config', 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts'),
  chromium: path.join(os.homedir(), '.config', 'chromium', 'NativeMessagingHosts'),
};

export const MACOS_BROWSER_TARGETS = {
  chrome: path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts'),
  brave: path.join(os.homedir(), 'Library', 'Application Support', 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts'),
  chromium: path.join(os.homedir(), 'Library', 'Application Support', 'Chromium', 'NativeMessagingHosts'),
};

export function buildNativeHostManifest({ hostBinaryPath, extensionIds = [] }) {
  const allowedOrigins = extensionIds.map((id) => {
    const clean = String(id).trim();
    if (!/^[a-p]{32}$/.test(clean)) {
      throw new Error(
        `Invalid Chrome extension ID "${clean}". Copy the 32-character extension ID from chrome://extensions.`
      );
    }
    return `chrome-extension://${clean}/`;
  });

  if (allowedOrigins.length === 0) {
    throw new Error(
      'At least one --extension-id is required (copy the 32-char ID shown in chrome://extensions or brave://extensions after loading extension/ unpacked).'
    );
  }

  return {
    name: NATIVE_HOST_NAME,
    description: 'Autonomous Browser Bridge Native Messaging Host (MCP + Zero-Exposure Secret Vault)',
    path: hostBinaryPath,
    type: 'stdio',
    allowed_origins: allowedOrigins,
  };
}

export function getTargetDirs(browsers = ['chrome', 'brave', 'chromium'], platform = process.platform) {
  const table = platform === 'darwin' ? MACOS_BROWSER_TARGETS : LINUX_BROWSER_TARGETS;
  const result = [];
  for (const b of browsers) {
    const key = b.toLowerCase().trim();
    if (table[key]) {
      result.push({ browser: key, dir: table[key] });
    }
  }
  return result;
}

export function installNativeHost({
  extensionIds = [],
  browsers = ['chrome', 'brave', 'chromium'],
  hostBinaryPath = path.join(ROOT, 'bridge', 'bin', 'agentmine-native-host'),
  dryRun = false,
  customDir = null,
} = {}) {
  const manifest = buildNativeHostManifest({ hostBinaryPath, extensionIds });

  if (!dryRun && fs.existsSync(hostBinaryPath)) {
    try {
      fs.chmodSync(hostBinaryPath, 0o755);
    } catch {
      // ignore
    }
  }

  const targets = customDir
    ? [{ browser: 'custom', dir: path.resolve(customDir) }]
    : getTargetDirs(browsers);

  const installed = [];
  for (const { browser, dir } of targets) {
    const manifestPath = path.join(dir, `${NATIVE_HOST_NAME}.json`);
    if (!dryRun) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }
    installed.push({ browser, manifestPath, dryRun });
  }

  return { manifest, installed };
}

function parseCli(argv) {
  const opts = {
    extensionIds: [],
    browsers: ['chrome', 'brave', 'chromium'],
    dryRun: false,
    customDir: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--extension-id' && argv[i + 1]) opts.extensionIds.push(argv[++i]);
    else if (a.startsWith('--extension-id=')) opts.extensionIds.push(a.slice('--extension-id='.length));
    else if (a === '--browser' && argv[i + 1]) {
      opts.browsers = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a.startsWith('--browser=')) {
      opts.browsers = a.slice('--browser='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--dir' && argv[i + 1]) {
      opts.customDir = argv[++i];
    }
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const opts = parseCli(process.argv.slice(2));
  if (opts.help || opts.extensionIds.length === 0) {
    console.log(`Usage:
  node bridge/install-native-host.mjs --extension-id <32-char-id> [--browser chrome,brave,chromium] [--dry-run]

Examples:
  node bridge/install-native-host.mjs --extension-id abcdefghijklmnopabcdefghijklmnop
  node bridge/install-native-host.mjs --extension-id <id> --browser brave,chrome

Note:
  1. Load "${path.join(ROOT, 'extension')}" unpacked in chrome://extensions or brave://extensions.
  2. Copy the 32-character Extension ID and pass it to --extension-id.
  3. On Windows, save the generated JSON manifest and register it under:
     HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST_NAME}
`);
    process.exit(opts.help ? 0 : 1);
  }

  try {
    const res = installNativeHost(opts);
    for (const item of res.installed) {
      console.log(
        `${item.dryRun ? '[dry-run]' : '[installed]'} (${item.browser}) -> ${item.manifestPath}`
      );
    }
    if (opts.dryRun) {
      console.log('\nManifest preview:\n' + JSON.stringify(res.manifest, null, 2));
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
