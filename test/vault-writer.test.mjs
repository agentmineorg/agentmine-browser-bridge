import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  decryptSecretValue,
  loadOrCreateMasterKey,
  maskSecret,
  saveSecretZeroExposure,
} from '../bridge/vault-writer.mjs';

test('saveSecretZeroExposure writes atomically with 0700 dir + 0600 file and returns only masked metadata', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-vault-test-'));
  const vaultDataDir = path.join(tmpRoot, 'vault-data');
  const rawSecret = 'ws_live_9876543210abcdef_TESTONLY';

  try {
    const res = saveSecretZeroExposure({
      name: 'wavespeed_api_key',
      rawValue: rawSecret,
      description: 'WaveSpeed API key from test',
      vaultDataDir,
    });

    // 1. Returned object MUST NOT contain raw secret
    const serialized = JSON.stringify(res);
    assert.equal(serialized.includes(rawSecret), false);
    assert.equal(res.saved, true);
    assert.equal(res.name, 'WAVESPEED_API_KEY');
    assert.equal(res.masked, maskSecret(rawSecret));
    assert.equal(res.masked, 'ws_l••••ONLY');

    // 2. Verify POSIX modes: dir 0700, file 0600
    const vaultFile = path.join(vaultDataDir, 'vault.json');
    const dirMode = fs.statSync(vaultDataDir).mode & 0o777;
    const fileMode = fs.statSync(vaultFile).mode & 0o777;
    assert.equal(dirMode, 0o700);
    assert.equal(fileMode, 0o600);

    // 3. Verify antigravity-secret-vault v2 AES-256-GCM encrypted format (never plaintext on disk)
    const rawDisk = fs.readFileSync(vaultFile, 'utf8');
    assert.equal(rawDisk.includes(rawSecret), false);
    const parsed = JSON.parse(rawDisk);
    assert.equal(parsed.version, 2);
    assert.equal(parsed.cipher, 'aes-256-gcm');
    assert.equal(parsed.secrets.WAVESPEED_API_KEY.value, undefined);
    assert.ok(parsed.secrets.WAVESPEED_API_KEY.encrypted.startsWith('v2:aes-256-gcm:'));
    assert.equal(parsed.secrets.WAVESPEED_API_KEY.masked, 'ws_l••••ONLY');
    assert.equal(parsed.secrets.WAVESPEED_API_KEY.description, 'WaveSpeed API key from test');
    assert.ok(parsed.secrets.WAVESPEED_API_KEY.updatedAt);

    const keyBuf = loadOrCreateMasterKey(vaultFile, { createIfMissing: false });
    assert.equal(
      decryptSecretValue(parsed.secrets.WAVESPEED_API_KEY.encrypted, 'WAVESPEED_API_KEY', keyBuf),
      rawSecret
    );

    // 4. Adding a second secret preserves existing secrets encrypted
    saveSecretZeroExposure({
      name: 'FAL_API_KEY',
      rawValue: 'fal_test_1122334455',
      description: 'fal.ai key',
      vaultDataDir,
    });
    const parsed2 = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
    assert.equal(
      decryptSecretValue(parsed2.secrets.WAVESPEED_API_KEY.encrypted, 'WAVESPEED_API_KEY', keyBuf),
      rawSecret
    );
    assert.equal(
      decryptSecretValue(parsed2.secrets.FAL_API_KEY.encrypted, 'FAL_API_KEY', keyBuf),
      'fal_test_1122334455'
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('saveSecretZeroExposure rejects invalid secret names and empty values', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-vault-invalid-'));
  try {
    assert.throws(
      () => saveSecretZeroExposure({ name: '123-bad', rawValue: 'abc', vaultDataDir: tmpRoot }),
      /Invalid secret name/i
    );
    assert.throws(
      () => saveSecretZeroExposure({ name: 'GOOD_NAME', rawValue: '   ', vaultDataDir: tmpRoot }),
      /empty/i
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
