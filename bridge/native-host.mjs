#!/usr/bin/env node
import { BridgeDaemon } from './daemon.mjs';

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--socket' && argv[i + 1]) opts.socketPath = argv[++i];
    else if (a.startsWith('--socket=')) opts.socketPath = a.slice('--socket='.length);
    else if (a === '--data-dir' && argv[i + 1]) opts.dataDir = argv[++i];
    else if (a.startsWith('--data-dir=')) opts.dataDir = a.slice('--data-dir='.length);
    else if (a === '--vault-data-dir' && argv[i + 1]) opts.vaultDataDir = argv[++i];
    else if (a.startsWith('--vault-data-dir=')) opts.vaultDataDir = a.slice('--vault-data-dir='.length);
  }
  return opts;
}

const daemon = new BridgeDaemon(parseArgs(process.argv.slice(2)));

process.on('SIGINT', async () => {
  await daemon.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await daemon.close();
  process.exit(0);
});

daemon.start().catch((err) => {
  process.stderr.write(`[browser-bridge-host] Fatal startup error: ${err.message}\n`);
  process.exit(1);
});
