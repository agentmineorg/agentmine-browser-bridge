import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  createIpcLineDecoder,
  createNativeMessageDecoder,
  encodeIpcMessage,
  encodeNativeMessage,
  ensurePrivateDir,
  NATIVE_HOST_NAME,
  resolveSocketPath,
} from './protocol.mjs';
import {
  ensureDownloadDir,
  isActionBlocked,
  isOriginBlocked,
  resolveSafeDownloadPath,
  sanitizeForLogs,
  wrapUntrustedDomData,
} from './policy.mjs';
import { saveSecretZeroExposure } from './vault-writer.mjs';

export class BridgeDaemon {
  constructor(options = {}) {
    this.inStream = options.inStream || process.stdin;
    this.outStream = options.outStream || process.stdout;
    this.errStream = options.errStream || process.stderr;
    this.socketPath = resolveSocketPath(options.socketPath, options.dataDir);
    this.vaultDataDir = options.vaultDataDir || process.env.SECRET_VAULT_DATA_DIR || '';
    this.allowedDownloadRoots = options.allowedDownloadRoots || undefined;
    this.requestTimeoutMs = options.requestTimeoutMs || 180_000;

    this.extensionConnected = true; // Native Host is spawned by Chrome when extension connects
    this.extensionInfo = {
      hostName: NATIVE_HOST_NAME,
      connectedAt: new Date().toISOString(),
      extensionVersion: null,
    };

    this.pendingNative = new Map();
    this.ipcClients = new Set();
    this.ipcServer = null;
    this.started = false;
    this.closed = false;

    this.nativeDecoder = createNativeMessageDecoder(
      (msg) => this._handleNativeMessage(msg),
      (err) => this._logError('Native message decode error:', err.message)
    );
  }

  _logError(...args) {
    try {
      const safe = args.map((a) => (typeof a === 'object' ? JSON.stringify(sanitizeForLogs(a)) : String(a)));
      this.errStream.write(`[browser-bridge-host] ${safe.join(' ')}\n`);
    } catch {
      // Never throw from logging.
    }
  }

  async start() {
    if (this.started) return;
    this.started = true;

    // Prepare private Unix domain socket
    ensurePrivateDir(path.dirname(this.socketPath));
    if (fs.existsSync(this.socketPath)) {
      try {
        fs.unlinkSync(this.socketPath);
      } catch {
        // Ignore stale socket cleanup race
      }
    }

    this.ipcServer = net.createServer((socket) => this._handleIpcConnection(socket));

    await new Promise((resolve, reject) => {
      this.ipcServer.once('error', reject);
      this.ipcServer.listen(this.socketPath, () => {
        this.ipcServer.removeListener('error', reject);
        try {
          fs.chmodSync(this.socketPath, 0o600);
        } catch {
          // Non-POSIX fallback
        }
        resolve();
      });
    });

    this.inStream.on('data', (chunk) => this.nativeDecoder.push(chunk));
    this.inStream.on('end', () => {
      this.extensionConnected = false;
      this.close();
    });
    this.inStream.on('error', (err) => {
      this._logError('Native stdin error:', err.message);
      this.extensionConnected = false;
    });

    // Greet extension with host ready metadata
    this._sendNative({
      type: 'host_ready',
      hostName: NATIVE_HOST_NAME,
      protocolVersion: 1,
      socketPath: this.socketPath,
    });
  }

  _sendNative(message) {
    if (this.closed) {
      throw new Error('Native messaging bridge is closed.');
    }
    const framed = encodeNativeMessage(message);
    this.outStream.write(framed);
  }

  _requestExtension(method, params = {}, timeoutMs = this.requestTimeoutMs) {
    if (!this.extensionConnected || this.closed) {
      return Promise.reject(
        new Error('Chrome extension is not connected to the Native Messaging Host.')
      );
    }
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingNative.delete(id);
        reject(new Error(`Extension request "${method}" timed out after ${Math.round(timeoutMs / 1000)}s.`));
      }, timeoutMs);

      this.pendingNative.set(id, { resolve, reject, timer, method });
      try {
        this._sendNative({
          type: 'request',
          id,
          method,
          params,
        });
      } catch (err) {
        clearTimeout(timer);
        this.pendingNative.delete(id);
        reject(err);
      }
    });
  }

  _handleNativeMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'hello' || msg.type === 'extension_ready') {
      this.extensionConnected = true;
      this.extensionInfo.extensionVersion = msg.version || null;
      this.extensionInfo.lastSeenAt = new Date().toISOString();
      return;
    }

    if (msg.type === 'ping') {
      this._sendNative({ type: 'pong', ts: Date.now() });
      return;
    }

    if (msg.type === 'response' && msg.id && this.pendingNative.has(msg.id)) {
      const entry = this.pendingNative.get(msg.id);
      this.pendingNative.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        const err = new Error(msg.error || `Extension error in ${entry.method}`);
        err.code = msg.code || 'EXTENSION_ERROR';
        entry.reject(err);
      }
      return;
    }

    if (msg.type === 'event') {
      // Broadcast non-sensitive status events to IPC clients if needed
      const safeEvent = { type: 'event', event: msg.event, payload: sanitizeForLogs(msg.payload) };
      for (const client of this.ipcClients) {
        try {
          client.write(encodeIpcMessage(safeEvent));
        } catch {
          // Ignore disconnected client
        }
      }
    }
  }

  _handleIpcConnection(socket) {
    this.ipcClients.add(socket);
    const decoder = createIpcLineDecoder(
      (msg) => this._handleIpcRequest(socket, msg),
      (err) => {
        this._logError('IPC decode error:', err.message);
      }
    );

    socket.on('data', (chunk) => decoder.push(chunk));
    socket.on('close', () => this.ipcClients.delete(socket));
    socket.on('error', () => this.ipcClients.delete(socket));
  }

  async _handleIpcRequest(socket, req) {
    const id = req?.id || crypto.randomUUID();
    const method = req?.method;
    const params = req?.params || {};

    const replyOk = (result) => {
      if (!socket.destroyed) {
        socket.write(encodeIpcMessage({ type: 'response', id, ok: true, result }));
      }
    };
    const replyErr = (err) => {
      if (!socket.destroyed) {
        socket.write(
          encodeIpcMessage({
            type: 'response',
            id,
            ok: false,
            code: err?.code || 'BRIDGE_ERROR',
            error: err?.message || String(err),
          })
        );
      }
    };

    try {
      const result = await this._dispatchMethod(method, params);
      replyOk(result);
    } catch (err) {
      replyErr(err);
    }
  }

  async _dispatchMethod(method, params = {}) {
    switch (method) {
      case 'bridge_status': {
        return {
          connected: this.extensionConnected,
          hostName: NATIVE_HOST_NAME,
          socketPath: this.socketPath,
          extension: this.extensionInfo,
        };
      }

      case 'browser_list_tabs': {
        return await this._requestExtension('browser_list_tabs', params, 30_000);
      }

      case 'browser_ensure_tab': {
        if (params.url) {
          const blocked = isOriginBlocked(params.url);
          if (blocked.blocked) {
            const err = new Error(blocked.reason);
            err.code = 'ORIGIN_BLOCKED';
            throw err;
          }
        }
        return await this._requestExtension('browser_ensure_tab', params, 45_000);
      }

      case 'browser_snapshot_a11y': {
        const raw = await this._requestExtension('browser_snapshot_a11y', params, 45_000);
        // Tag all DOM/ARIA snapshots explicitly as untrusted web content (prompt-injection defense)
        return wrapUntrustedDomData(raw, {
          tabId: raw?.tabId ?? params.tabId,
          origin: raw?.origin ?? null,
          url: raw?.url ?? null,
          title: raw?.title ?? null,
        });
      }

      case 'browser_act': {
        const check = isActionBlocked({
          url: params.url,
          action: params.action,
          targetLabel: params.targetLabel,
          value: params.value,
        });
        if (check.blocked) {
          const err = new Error(check.reason);
          err.code = 'ACTION_BLOCKED';
          throw err;
        }
        const timeoutMs = Math.max(45_000, Number(params.timeoutMs || 0) + 15_000);
        return await this._requestExtension('browser_act', params, timeoutMs);
      }

      case 'browser_confirm_action': {
        return await this._requestExtension('browser_confirm_action', params, 180_000);
      }

      case 'browser_request_human_step': {
        const timeoutMs = Math.max(60_000, Number(params.timeoutSec || 300) * 1000 + 10_000);
        return await this._requestExtension('browser_request_human_step', params, timeoutMs);
      }

      case 'browser_download_to': {
        const safe = resolveSafeDownloadPath(
          params.destinationDir,
          params.filename,
          this.allowedDownloadRoots
        );
        ensureDownloadDir(safe.destinationDir);

        const timeoutMs = Math.max(60_000, Number(params.timeoutSec || 120) * 1000 + 15_000);
        const dl = await this._requestExtension(
          'browser_download_to',
          {
            tabId: params.tabId,
            filename: safe.filename,
            timeoutSec: params.timeoutSec || 120,
          },
          timeoutMs
        );

        let finalFilePath = safe.targetPath;
        if (dl?.downloadedPath && fs.existsSync(dl.downloadedPath)) {
          const resolvedName = safe.filename || path.basename(dl.downloadedPath);
          const validated = resolveSafeDownloadPath(
            safe.destinationDir,
            resolvedName,
            this.allowedDownloadRoots
          );
          finalFilePath = validated.targetPath;
          if (path.resolve(dl.downloadedPath) !== path.resolve(finalFilePath)) {
            fs.copyFileSync(dl.downloadedPath, finalFilePath);
            if (params.moveFile !== false) {
              try {
                fs.unlinkSync(dl.downloadedPath);
              } catch {
                // Keep original if unlinking fails across devices/permissions
              }
            }
          }
        } else if (!safe.filename && dl?.filename) {
          const validated = resolveSafeDownloadPath(
            safe.destinationDir,
            path.basename(dl.filename),
            this.allowedDownloadRoots
          );
          finalFilePath = validated.targetPath;
        }

        return {
          ok: true,
          filePath: finalFilePath,
          destinationDir: safe.destinationDir,
          filename: path.basename(finalFilePath),
          bytes: dl?.bytes ?? (fs.existsSync(finalFilePath) ? fs.statSync(finalFilePath).size : null),
          mime: dl?.mime || null,
          durationSec: dl?.durationSec ?? undefined,
        };
      }

      case 'browser_capture_secret_to_vault': {
        // ZERO-EXPOSURE PIPELINE:
        // 1. Extension requests 1-click user confirmation in popup/overlay & extracts rawValue locally.
        // 2. Native Host receives rawValue directly over Native Messaging stdin.
        // 3. Native Host writes atomically (0600 in 0700 dir) to Secret Vault.
        // 4. Native Host discards rawValue and returns ONLY { saved: true, name, masked } to MCP/LLM.
        const cap = await this._requestExtension(
          'browser_capture_secret_to_vault',
          {
            tabId: params.tabId,
            secretName: params.secretName,
            refId: params.refId,
            cssSelector: params.cssSelector,
            description: params.description || '',
          },
          180_000
        );

        if (!cap || !cap.approved) {
          return {
            saved: false,
            approved: false,
            name: params.secretName,
            masked: null,
            reason: cap?.reason || 'User denied 1-click secret capture approval.',
          };
        }

        const rawValue = cap.rawValue;
        // Immediately drop reference on the response object so nothing else can inspect it
        delete cap.rawValue;

        const saved = saveSecretZeroExposure({
          name: cap.secretName || params.secretName,
          rawValue,
          description: cap.description || params.description || `Captured via Autonomous Browser Bridge`,
          vaultDataDir: this.vaultDataDir,
        });

        // Explicitly construct minimal return payload — raw value is NEVER returned
        return {
          saved: true,
          name: saved.name,
          masked: saved.masked,
          description: saved.description,
          updatedAt: saved.updatedAt,
        };
      }

      default: {
        const err = new Error(`Unknown bridge method "${method}".`);
        err.code = 'UNKNOWN_METHOD';
        throw err;
      }
    }
  }

  async close() {
    if (this.closed) return;
    this.closed = true;

    for (const [id, entry] of this.pendingNative.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Native Messaging Host shut down before response arrived.'));
      this.pendingNative.delete(id);
    }

    for (const client of this.ipcClients) {
      try {
        client.destroy();
      } catch {
        // ignore
      }
    }
    this.ipcClients.clear();

    if (this.ipcServer) {
      await new Promise((resolve) => this.ipcServer.close(() => resolve()));
      this.ipcServer = null;
    }

    if (fs.existsSync(this.socketPath)) {
      try {
        fs.unlinkSync(this.socketPath);
      } catch {
        // ignore
      }
    }
  }
}
