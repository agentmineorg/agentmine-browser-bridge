import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

fs.mkdirSync(DIST, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(ROOT, 'bridge/mcp-server.mjs')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  outfile: path.join(DIST, 'mcp-server.mjs'),
});

for (const execFile of [
  path.join(ROOT, 'bridge/bin/agentmine-native-host'),
  path.join(ROOT, 'bridge/bin/agentmine-browser-mcp'),
  path.join(ROOT, 'bridge/native-host.mjs'),
  path.join(ROOT, 'bridge/mcp-server.mjs'),
  path.join(ROOT, 'bridge/install-native-host.mjs'),
]) {
  if (fs.existsSync(execFile)) {
    fs.chmodSync(execFile, 0o755);
  }
}

console.log(
  'Built dist/mcp-server.mjs (%d bytes)',
  fs.statSync(path.join(DIST, 'mcp-server.mjs')).size
);
