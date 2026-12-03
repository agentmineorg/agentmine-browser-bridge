import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{0,127}$/;
export const VAULT_VERSION = 2;
export const VAULT_CIPHER = 'aes-256-gcm';
const ENCRYPTED_PREFIX = 'v2:aes-256-gcm:';
const AAD_PREFIX = 'antigravity-secret-vault:v2:';

const POINTER_DIR = path.join(os.homedir(), '.config', 'antigravity-secret-vault');
const POINTER_FILE = path.join(POINTER_DIR, 'active-vault-path');
const DEFAULT_DATA_DIR = path.join(POINTER_DIR, 'data');
const PLUGIN_DATA_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'secret-vault');
const DEFAULT_MASTER_KEY_FILE = path.join(POINTER_DIR, '.master.key');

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

function isInsideDir(targetPath, parentDir) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function deriveKeyFromRawInput(raw) {
  const trimmed = String(raw ?? '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(trimmed, 'utf8'),
      Buffer.from('antigravity-secret-vault:salt:v2', 'utf8'),
      Buffer.from('antigravity-secret-vault:master-key:v2', 'utf8'),
      32
    )
  );
}

export function computeKeyId(keyBuf) {
  return crypto.createHash('sha256').update(keyBuf).digest('hex').slice(0, 8);
}

export function resolveKeyFilePath(vaultPath) {
  const explicitKeyPath = process.env.SECRET_VAULT_KEY_PATH && process.env.SECRET_VAULT_KEY_PATH.trim();
  if (explicitKeyPath) {
    return path.resolve(explicitKeyPath);
  }
  const absVault = path.resolve(vaultPath);
  if (isInsideDir(absVault, PLUGIN_DATA_DIR) || isInsideDir(absVault, POINTER_DIR)) {
    return DEFAULT_MASTER_KEY_FILE;
  }
  return path.join(path.dirname(absVault), '.vault.key');
}

export function loadOrCreateMasterKey(vaultPath, { createIfMissing = true } = {}) {
  if (process.env.SECRET_VAULT_KEY && process.env.SECRET_VAULT_KEY.trim()) {
    return deriveKeyFromRawInput(process.env.SECRET_VAULT_KEY);
  }
  const keyPath = resolveKeyFilePath(vaultPath);
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8').trim();
    if (!raw) {
      throw new Error(`Secret Vault key file is empty: ${keyPath}`);
    }
    return deriveKeyFromRawInput(raw);
  }
  if (!createIfMissing) {
    throw new Error(`Secret Vault master key not found at ${keyPath}.`);
  }
  const keyDir = path.dirname(keyPath);
  ensurePrivateDir(keyDir);
  const keyBuf = crypto.randomBytes(32);
  const tmpKeyPath = path.join(keyDir, `.key.${crypto.randomBytes(6).toString('hex')}.tmp`);
  fs.writeFileSync(tmpKeyPath, `${keyBuf.toString('hex')}\n`, { mode: 0o600 });
  try {
    fs.chmodSync(tmpKeyPath, 0o600);
  } catch {
    // Ignore
  }
  fs.renameSync(tmpKeyPath, keyPath);
  try {
    fs.chmodSync(keyPath, 0o600);
  } catch {
    // Ignore
  }
  return keyBuf;
}

export function encryptSecretValue(plaintext, name, keyBuf) {
  const cleanName = validateSecretName(normalizeSecretName(name));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(VAULT_CIPHER, keyBuf, iv);
  cipher.setAAD(Buffer.from(`${AAD_PREFIX}${cleanName}`, 'utf8'));
  const ct = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${ct.toString('hex')}`;
}

export function decryptSecretValue(encryptedPayload, name, keyBuf) {
  const cleanName = validateSecretName(normalizeSecretName(name));
  const str = String(encryptedPayload ?? '');
  if (!str.startsWith(ENCRYPTED_PREFIX)) {
    throw new Error(`Unsupported encrypted secret format for ${cleanName}.`);
  }
  const [ivHex, tagHex, ctHex] = str.slice(ENCRYPTED_PREFIX.length).split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const ct = Buffer.from(ctHex, 'hex');
  const decipher = crypto.createDecipheriv(VAULT_CIPHER, keyBuf, iv);
  decipher.setAAD(Buffer.from(`${AAD_PREFIX}${cleanName}`, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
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
    return { version: VAULT_VERSION, cipher: VAULT_CIPHER, keyId: null, secrets: {} };
  }
  const text = fs.readFileSync(vaultPath, 'utf8');
  if (!text.trim()) {
    return { version: VAULT_VERSION, cipher: VAULT_CIPHER, keyId: null, secrets: {} };
  }
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || typeof parsed.secrets !== 'object') {
    return { version: VAULT_VERSION, cipher: VAULT_CIPHER, keyId: null, secrets: {} };
  }
  return {
    version: parsed.version || 1,
    cipher: parsed.cipher || null,
    keyId: parsed.keyId || null,
    secrets: parsed.secrets,
  };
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
 * Zero-exposure atomic write to Secret Vault (format v2, AES-256-GCM encrypted at rest).
 * Accepts the raw secret value inside the Native Host process, encrypts it with AES-256-GCM,
 * writes atomically (0600 in 0700 dir), and returns ONLY non-sensitive metadata.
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
  const keyBuf = loadOrCreateMasterKey(vaultPath, { createIfMissing: true });
  const keyId = computeKeyId(keyBuf);
  const data = readRawVault(vaultPath);
  if (data.keyId && data.keyId !== keyId) {
    throw new Error(`Secret Vault master key mismatch (expected keyId ${data.keyId}, got ${keyId}).`);
  }

  const nextSecrets = {};
  for (const [k, existing] of Object.entries(data.secrets)) {
    if (!existing || typeof existing !== 'object') continue;
    if (existing.encrypted && !existing.value) {
      nextSecrets[k] = existing;
    } else if (existing.value) {
      const cleanK = validateSecretName(normalizeSecretName(k));
      const cleanExisting = String(existing.value).trim();
      nextSecrets[cleanK] = {
        encrypted: encryptSecretValue(cleanExisting, cleanK, keyBuf),
        masked: maskSecret(cleanExisting),
        length: cleanExisting.length,
        description: String(existing.description ?? '').trim(),
        updatedAt: existing.updatedAt || new Date().toISOString(),
      };
    }
  }

  const updatedAt = new Date().toISOString();
  const cleanDesc = String(description ?? '').trim();

  nextSecrets[name] = {
    encrypted: encryptSecretValue(cleanValue, name, keyBuf),
    masked: maskSecret(cleanValue),
    length: cleanValue.length,
    description: cleanDesc,
    updatedAt,
  };

  writeRawVaultAtomic(vaultPath, {
    version: VAULT_VERSION,
    cipher: VAULT_CIPHER,
    keyId,
    secrets: nextSecrets,
  });

  return {
    saved: true,
    name,
    masked: nextSecrets[name].masked,
    description: cleanDesc,
    updatedAt,
    encrypted: true,
  };
}
