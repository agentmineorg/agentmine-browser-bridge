import crypto from 'node:crypto';
import net from 'node:net';
import { createIpcLineDecoder, encodeIpcMessage, resolveSocketPath } from './protocol.mjs';

export class BridgeIpcClient {
  constructor(options = {}) {
    this.socketPath = resolveSocketPath(options.socketPath, options.dataDir);
    this.connectTimeoutMs = options.connectTimeoutMs || 5000;
    this.requestTimeoutMs = options.requestTimeoutMs || 180_000;
  }

  call(method, params = {}, timeoutMs = this.requestTimeoutMs) {
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = net.createConnection({ path: this.socketPath });

      const finish = (err, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(connectTimer);
        clearTimeout(reqTimer);
        try {
          socket.end();
          socket.destroy();
        } catch {
          // ignore
        }
        if (err) reject(err);
        else resolve(result);
      };

      const connectTimer = setTimeout(() => {
        finish(
          new Error(
            `Could not connect to Autonomous Browser Bridge Native Host at ${this.socketPath}. Make sure Chrome/Brave is open with the Autonomous Browser Bridge extension loaded and Native Host installed (npm run install:host).`
          )
        );
      }, this.connectTimeoutMs);

      const reqTimer = setTimeout(() => {
        finish(new Error(`Bridge call "${method}" timed out after ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);

      const decoder = createIpcLineDecoder(
        (msg) => {
          if (msg.type === 'response' && msg.id === id) {
            if (msg.ok) {
              finish(null, msg.result);
            } else {
              const err = new Error(msg.error || `Bridge error in "${method}".`);
              err.code = msg.code || 'BRIDGE_ERROR';
              finish(err);
            }
          }
        },
        (err) => finish(err)
      );

      socket.on('connect', () => {
        clearTimeout(connectTimer);
        socket.write(encodeIpcMessage({ type: 'request', id, method, params }));
      });

      socket.on('data', (chunk) => decoder.push(chunk));

      socket.on('error', (err) => {
        if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
          finish(
            new Error(
              `Autonomous Browser Bridge Native Host is not running (socket ${this.socketPath} unavailable). Open Chrome/Brave with the Autonomous Browser Bridge extension enabled and verify Native Host installation via "npm run install:host".`
            )
          );
        } else {
          finish(err);
        }
      });

      socket.on('close', () => {
        if (!settled) {
          finish(new Error(`Bridge IPC socket closed before response arrived for "${method}".`));
        }
      });
    });
  }
}
