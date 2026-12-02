import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const NATIVE_HOST_NAME = 'com.agentmine.browser_bridge';
export const MAX_NATIVE_MESSAGE_BYTES = 1024 * 1024; // 1 MiB Chrome Native Messaging host->ext limit
export const MAX_IPC_LINE_BYTES = 4 * 1024 * 1024;

/**
 * Encode a JSON message with Chrome Native Messaging 4-byte uint32 LE framing.
 * @param {unknown} message
 * @param {number} [maxBytes]
 * @returns {Buffer}
 */
export function encodeNativeMessage(message, maxBytes = MAX_NATIVE_MESSAGE_BYTES) {
  const payload = Buffer.from(JSON.stringify(message), 'utf8');
  if (payload.length > maxBytes) {
    throw new RangeError(
      `Native message payload (${payload.length} bytes) exceeds max limit (${maxBytes} bytes).`
    );
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(payload.length, 0);
  return Buffer.concat([header, payload]);
}

/**
 * Create a streaming decoder for Chrome Native Messaging 4-byte uint32 LE frames.
 * Handles arbitrarily chunked buffers and multiple frames per chunk.
 */
export function createNativeMessageDecoder(onMessage, onError = () => {}, maxBytes = MAX_NATIVE_MESSAGE_BYTES) {
  let buffer = Buffer.alloc(0);

  return {
    push(chunk) {
      if (!chunk || chunk.length === 0) return;
      buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk]);

      while (buffer.length >= 4) {
        const msgLength = buffer.readUInt32LE(0);
        if (msgLength === 0) {
          buffer = buffer.subarray(4);
          continue;
        }
        if (msgLength > maxBytes) {
          const err = new RangeError(
            `Incoming native message (${msgLength} bytes) exceeds max limit (${maxBytes} bytes).`
          );
          buffer = Buffer.alloc(0);
          onError(err);
          return;
        }
        if (buffer.length < 4 + msgLength) {
          return; // wait for remaining bytes
        }
        const jsonBuf = buffer.subarray(4, 4 + msgLength);
        buffer = buffer.subarray(4 + msgLength);
        try {
          const parsed = JSON.parse(jsonBuf.toString('utf8'));
          onMessage(parsed);
        } catch (err) {
          onError(new SyntaxError(`Malformed JSON in native message: ${err.message}`));
        }
      }
    },
    reset() {
      buffer = Buffer.alloc(0);
    },
    bufferedBytes() {
      return buffer.length;
    },
  };
}

/**
 * Encode a local IPC message (NDJSON over Unix domain socket).
 */
export function encodeIpcMessage(message) {
  return `${JSON.stringify(message)}\n`;
}

/**
 * Chunk-safe NDJSON decoder for local IPC socket streams.
 */
export function createIpcLineDecoder(onMessage, onError = () => {}, maxLineBytes = MAX_IPC_LINE_BYTES) {
  let acc = '';

  return {
    push(chunk) {
      if (!chunk || chunk.length === 0) return;
      acc += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      if (Buffer.byteLength(acc, 'utf8') > maxLineBytes && !acc.includes('\n')) {
        acc = '';
        onError(new RangeError(`IPC message exceeds ${maxLineBytes} bytes.`));
        return;
      }

      let nlIndex = acc.indexOf('\n');
      while (nlIndex !== -1) {
        const line = acc.slice(0, nlIndex).trim();
        acc = acc.slice(nlIndex + 1);
        if (line.length > 0) {
          try {
            onMessage(JSON.parse(line));
          } catch (err) {
            onError(new SyntaxError(`Malformed JSON in IPC line: ${err.message}`));
          }
        }
        nlIndex = acc.indexOf('\n');
      }
    },
    reset() {
      acc = '';
    },
  };
}

export function ensurePrivateDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dirPath, 0o700);
  } catch {
    // Ignore on filesystems without POSIX chmod support.
  }
}

export function resolveRuntimeDir(overrideDir) {
  const raw =
    overrideDir ||
    process.env.AGENTMINE_BRIDGE_DATA_DIR ||
    path.join(os.homedir(), '.config', 'agentmine-browser-bridge');
  ensurePrivateDir(raw);
  return raw;
}

export function resolveSocketPath(overrideSocket, dataDir) {
  if (overrideSocket && String(overrideSocket).trim()) {
    const p = String(overrideSocket).trim();
    ensurePrivateDir(path.dirname(p));
    return p;
  }
  if (process.env.AGENTMINE_BRIDGE_SOCKET && process.env.AGENTMINE_BRIDGE_SOCKET.trim()) {
    const p = process.env.AGENTMINE_BRIDGE_SOCKET.trim();
    ensurePrivateDir(path.dirname(p));
    return p;
  }
  const dir = resolveRuntimeDir(dataDir);
  return path.join(dir, 'bridge.sock');
}
