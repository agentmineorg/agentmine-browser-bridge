#!/usr/bin/env node
/**
 * Packages extension/ into:
 *  1) site/public/downloads/agentmine-browser-bridge.zip  (Chrome Web Store upload, Desktop Load Unpacked, Mobile Kiwi/Mises/Quetta)
 *  2) site/public/downloads/agentmine-browser-bridge.crx  (Official CRX3 signed with out-of-repo RSA key for self-hosted / mobile / enterprise)
 *  3) site/public/updates.xml                             (Chrome Extension Auto-Update XML manifest)
 *  4) site/public/downloads/manifest-meta.json            (Version, SHA-256 checksums, CRX Extension ID, sizes)
 *
 * SECURITY: The private signing key (.pem) is stored STRICTLY outside the git repository
 * at ~/.config/agentmine-browser-bridge/crx-signing.pem (mode 0600) and is NEVER committed.
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChromiumExecutable } from './launch-agent-browser.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const OUT_DIR = path.join(ROOT, 'site', 'public', 'downloads');
const SITE_PUBLIC = path.join(ROOT, 'site', 'public');
const KEY_DIR = path.join(os.homedir(), '.config', 'agentmine-browser-bridge');
const KEY_PATH = process.env.CRX_SIGNING_KEY_PATH || path.join(KEY_DIR, 'crx-signing.pem');
const BASE_URL = (process.env.BRIDGE_SITE_URL || 'https://bridge.agentmine.org').replace(/\/$/, '');

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function deriveCrxIdFromPublicKeyPem(privateKeyPem) {
  const pubKeyDer = crypto.createPublicKey(privateKeyPem).export({ type: 'spki', format: 'der' });
  const hex = crypto.createHash('sha256').update(pubKeyDer).digest('hex').slice(0, 32);
  return [...hex].map((ch) => String.fromCharCode(97 + Number.parseInt(ch, 16))).join('');
}

function ensureSigningKey() {
  fs.mkdirSync(KEY_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(KEY_PATH)) {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    fs.writeFileSync(KEY_PATH, privateKey, { mode: 0o600 });
    fs.chmodSync(KEY_PATH, 0o600);
  }
  return fs.readFileSync(KEY_PATH, 'utf8');
}

function createZip(srcDir, outZipPath) {
  fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
  if (fs.existsSync(outZipPath)) fs.unlinkSync(outZipPath);
  execFileSync('python3', [
    '-c',
    `
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, dirs, files in os.walk(src):
        dirs.sort()
        for f in sorted(files):
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src)
            zf.write(full, rel)
`,
    srcDir,
    outZipPath,
  ]);
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  const version = manifest.version || '0.1.0';
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Clean .zip package (for Chrome Web Store, Desktop Load Unpacked, Android Kiwi/Mises/Quetta)
  const zipPath = path.join(OUT_DIR, 'agentmine-browser-bridge.zip');
  createZip(EXT_DIR, zipPath);

  // 2. Official CRX3 package via Chromium --pack-extension with out-of-repo RSA key
  const pem = ensureSigningKey();
  const crxExtensionId = deriveCrxIdFromPublicKeyPem(pem);
  const tmpWork = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-pack-'));
  const tmpExtCopy = path.join(tmpWork, 'extension');
  fs.cpSync(EXT_DIR, tmpExtCopy, { recursive: true });

  // Inject update_url into the self-hosted CRX copy ONLY (keep Chrome Web Store manifest clean!)
  const crxManifestPath = path.join(tmpExtCopy, 'manifest.json');
  const crxManifest = JSON.parse(fs.readFileSync(crxManifestPath, 'utf8'));
  crxManifest.update_url = `${BASE_URL}/updates.xml`;
  fs.writeFileSync(crxManifestPath, `${JSON.stringify(crxManifest, null, 2)}\n`, 'utf8');

  const crxOutPath = path.join(OUT_DIR, 'agentmine-browser-bridge.crx');
  let crxBuilt = false;
  const chromeBin = findChromiumExecutable();
  if (chromeBin) {
    try {
      execFileSync(
        chromeBin,
        [
          '--headless=new',
          '--no-sandbox',
          `--pack-extension=${tmpExtCopy}`,
          `--pack-extension-key=${KEY_PATH}`,
        ],
        { stdio: 'pipe', timeout: 20_000 }
      );
      const producedCrx = path.join(tmpWork, 'extension.crx');
      if (fs.existsSync(producedCrx)) {
        fs.copyFileSync(producedCrx, crxOutPath);
        crxBuilt = true;
      }
    } catch (err) {
      console.error('Warning: Chromium --pack-extension failed:', err.message);
    }
  }
  fs.rmSync(tmpWork, { recursive: true, force: true });

  // 3. Chrome self-hosted auto-update manifest (updates.xml)
  const updatesXml = `<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='${crxExtensionId}'>
    <updatecheck codebase='${BASE_URL}/downloads/agentmine-browser-bridge.crx' version='${version}' />
  </app>
</gupdate>
`;
  fs.writeFileSync(path.join(SITE_PUBLIC, 'updates.xml'), updatesXml, 'utf8');

  // 4. Public release metadata JSON (no secrets!)
  const meta = {
    name: manifest.name,
    version,
    crx_extension_id: crxExtensionId,
    updated_at: new Date().toISOString().slice(0, 10),
    zip: {
      url: `${BASE_URL}/downloads/agentmine-browser-bridge.zip`,
      size_bytes: fs.statSync(zipPath).size,
      sha256: sha256File(zipPath),
    },
    crx: crxBuilt
      ? {
          url: `${BASE_URL}/downloads/agentmine-browser-bridge.crx`,
          updates_xml: `${BASE_URL}/updates.xml`,
          size_bytes: fs.statSync(crxOutPath).size,
          sha256: sha256File(crxOutPath),
        }
      : null,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest-meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(meta, null, 2));
}

main();
