import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createIpcLineDecoder,
  createNativeMessageDecoder,
  encodeIpcMessage,
  encodeNativeMessage,
  NATIVE_HOST_NAME,
} from '../bridge/protocol.mjs';
import { buildNativeHostManifest, installNativeHost } from '../bridge/install-native-host.mjs';

test('Native Messaging 4-byte LE framing round-trip with UTF-8 and chunked delivery', () => {
  const m1 = { type: 'request', id: '1', text: 'Hola mundo — acción 1-clic 🔒' };
  const m2 = { type: 'response', id: '2', ok: true, nested: { a: [1, 2, 3] } };

  const combined = Buffer.concat([encodeNativeMessage(m1), encodeNativeMessage(m2)]);
  const received = [];
  const errors = [];
  const decoder = createNativeMessageDecoder(
    (msg) => received.push(msg),
    (err) => errors.push(err)
  );

  // Feed 1 byte at a time to stress header/body boundaries
  for (let i = 0; i < combined.length; i++) {
    decoder.push(combined.subarray(i, i + 1));
  }

  assert.equal(errors.length, 0);
  assert.deepEqual(received, [m1, m2]);
  assert.equal(decoder.bufferedBytes(), 0);
});

test('Native Messaging rejects oversized messages cleanly', () => {
  assert.throws(() => encodeNativeMessage({ data: 'x'.repeat(200) }, 64), RangeError);

  const errors = [];
  const decoder = createNativeMessageDecoder(() => {}, (err) => errors.push(err), 32);
  const badHeader = Buffer.alloc(8);
  badHeader.writeUInt32LE(1024, 0);
  decoder.push(badHeader);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /exceeds max limit/i);
});

test('IPC NDJSON line decoder handles split chunks and multiple lines', () => {
  const msgs = [{ id: 'a', method: 'ping' }, { id: 'b', method: 'browser_list_tabs' }];
  const raw = msgs.map(encodeIpcMessage).join('');
  const out = [];
  const decoder = createIpcLineDecoder((m) => out.push(m));
  decoder.push(raw.slice(0, 11));
  decoder.push(raw.slice(11, 29));
  decoder.push(raw.slice(29));
  assert.deepEqual(out, msgs);
});

test('Native Host installer validates 32-char extension ID and writes manifest', () => {
  assert.throws(
    () => buildNativeHostManifest({ hostBinaryPath: '/tmp/host', extensionIds: ['bad-id'] }),
    /Invalid Chrome extension ID/i
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-host-install-'));
  try {
    const extId = 'abcdefghijklmnopabcdefghijklmnop';
    const res = installNativeHost({
      extensionIds: [extId],
      customDir: tmpDir,
      hostBinaryPath: '/opt/agentmine/agentmine-native-host',
    });
    assert.equal(res.installed.length, 1);
    const written = JSON.parse(fs.readFileSync(path.join(tmpDir, `${NATIVE_HOST_NAME}.json`), 'utf8'));
    assert.equal(written.name, NATIVE_HOST_NAME);
    assert.equal(written.type, 'stdio');
    assert.deepEqual(written.allowed_origins, [`chrome-extension://${extId}/`]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
