import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{0,127}$/;

const POINTER_DIR = path.join(os.homedir(), '.config', 'antigravity-secret-vault');
const POINTER_FILE = path.join(POINTER_DIR, 'active-vault-path');
const DEFAULT_DATA_DIR = path.join(POINTER_DIR, 'data');

export function normalizeSecretName(raw) {
  return String(raw ?? '').trim().toUpperCase();
}

export function validateSecretName(name) {
  if (!SECRET_NAME_RE.test(name)) {
    throw new Error(
      `Invalid secret name "${name}". Use UPPER_SNAKE_CASE starting with a letter (e.g. WAVESPEED_API_KEY).`
    );
  }
  return name;
}

export function maskSecret(value) {
  const str = String(value ?? '');
  if (!str) return '';
  if (str.length <= 8) return '••••••••';
  return `${str.slice(0, 4)}••••${str.slice(-4)}`;
}

export function ensurePrivateDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dirPath, 0o700);
  } catch {
    // Ignore on filesystems without POSIX chmod.
  }
}

/**
 * Discover the active Secret Vault file compatible with antigravity-secret-vault.
 * Explicit vaultDataDir or SECRET_VAULT_DATA_DIR always takes precedence (ideal for tests and isolation).
 */
export function discoverVaultFile(explicitDataDir) {
  const explicit =
    (explicitDataDir && String(explicitDataDir).trim()) ||
    (process.env.SECRET_VAULT_DATA_DIR && process.env.SECRET_VAULT_DATA_DIR.trim());
  if (explicit) {
    return path.join(explicit, 'vault.json');
  }
  try {
    const pointed = fs.readFileSync(POINTER_FILE, 'utf8').trim();
    if (pointed) {
      return pointed;
    }
  } catch {
    // Pointer file not present; fall back to default path.
  }
  return path.join(DEFAULT_DATA_DIR, 'vault.json');
}

function readRawVault(vaultPath) {
  if (!fs.existsSync(vaultPath)) {
    return { version: 1, secrets: {} };
  }
  const text = fs.readFileSync(vaultPath, 'utf8');
  if (!text.trim()) return { version: 1, secrets: {} };
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || typeof parsed.secrets !== 'object') {
    return { version: 1, secrets: {} };
  }
  return { version: 1, secrets: parsed.secrets };
}

function writeRawVaultAtomic(vaultPath, data) {
  const dir = path.dirname(vaultPath);
  ensurePrivateDir(dir);
  const tmpPath = path.join(dir, `.vault.${crypto.randomBytes(8).toString('hex')}.tmp`);
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  fs.writeFileSync(tmpPath, payload, { mode: 0o600 });
  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Ignore on unsupported filesystems.
  }
  fs.renameSync(tmpPath, vaultPath);
  try {
    fs.chmodSync(vaultPath, 0o600);
  } catch {
    // Ignore on unsupported filesystems.
  }
}

/**
 * Zero-exposure atomic write to Secret Vault.
 * Accepts the raw secret value inside the Native Host process, writes it atomically (0600 in 0700 dir),
 * and returns ONLY non-sensitive metadata: { saved: true, name, masked, description, updatedAt }.
 */
export function saveSecretZeroExposure({
  name: rawName,
  rawValue,
  description = '',
  vaultDataDir = '',
}) {
  const name = validateSecretName(normalizeSecretName(rawName));
  const cleanValue = String(rawValue ?? '').trim();
  if (!cleanValue) {
    throw new Error('Captured secret value is empty; refusing to write to Secret Vault.');
  }

  const vaultPath = discoverVaultFile(vaultDataDir);
  const data = readRawVault(vaultPath);
  const updatedAt = new Date().toISOString();
  const cleanDesc = String(description ?? '').trim();

  data.secrets[name] = {
    value: cleanValue,
    description: cleanDesc,
    updatedAt,
  };

  writeRawVaultAtomic(vaultPath, data);

  return {
    saved: true,
    name,
    masked: maskSecret(cleanValue),
    description: cleanDesc,
    updatedAt,
  };
}
