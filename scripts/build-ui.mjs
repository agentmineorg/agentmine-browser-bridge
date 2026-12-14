#!/usr/bin/env node
/**
 * Builds the single Unified UI (`ui/`) composed directly with `@agentmine/ui-shell`
 * into BOTH:
 *  - site/public/        (https://bridge.agentmine.org)
 *  - extension/popup/    (Chrome MV3 Popup, Side Panel, and Full Tab)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const UI_DIR = path.join(ROOT, 'ui');
const SITE_PUBLIC = path.join(ROOT, 'site', 'public');
const EXT_POPUP = path.join(ROOT, 'extension', 'popup');
const UI_SHELL_DIR = path.resolve(ROOT, '..', 'agentmine-kit', 'packages', 'ui-shell', 'src');

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#0f6fbf"/>
  <path d="M32 14L48 20V33C48 43 41 50 32 53C23 50 16 43 16 33V20L32 14Z" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>
  <path d="M25 33L30 38L40 27" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

async function main() {
  fs.mkdirSync(SITE_PUBLIC, { recursive: true });
  fs.mkdirSync(EXT_POPUP, { recursive: true });

  const result = await esbuild.build({
    entryPoints: [path.join(UI_DIR, 'app.js')],
    bundle: true,
    format: 'esm',
    minify: true,
    target: ['chrome114', 'safari16', 'firefox115'],
    alias: {
      '@agentmine/ui-shell': path.join(UI_SHELL_DIR, 'runtime.mjs'),
    },
    write: false,
  });
  const appJs = result.outputFiles[0].text;
  const shellTokensCss = fs.readFileSync(path.join(UI_SHELL_DIR, 'tokens.css'), 'utf8');
  const bridgeCss = fs.readFileSync(path.join(UI_DIR, 'styles.css'), 'utf8');
  const stylesCss = `${shellTokensCss}\n\n${bridgeCss}`;
  const bootJs = fs.readFileSync(path.join(UI_DIR, 'boot.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(UI_DIR, 'index.html'), 'utf8');

  // 1. Write to site/public/
  fs.writeFileSync(path.join(SITE_PUBLIC, 'index.html'), indexHtml, 'utf8');
  fs.writeFileSync(path.join(SITE_PUBLIC, 'app.js'), appJs, 'utf8');
  fs.writeFileSync(path.join(SITE_PUBLIC, 'styles.css'), stylesCss, 'utf8');
  fs.writeFileSync(path.join(SITE_PUBLIC, 'boot.js'), bootJs, 'utf8');
  fs.writeFileSync(path.join(SITE_PUBLIC, 'favicon.svg'), FAVICON_SVG, 'utf8');

  // 2. Write byte-for-byte identical UI to extension/popup/
  const popupHtml = indexHtml.replace('href="/favicon.svg"', 'href="../icons/icon48.png"');
  fs.writeFileSync(path.join(EXT_POPUP, 'popup.html'), popupHtml, 'utf8');
  fs.writeFileSync(path.join(EXT_POPUP, 'app.js'), appJs, 'utf8');
  fs.writeFileSync(path.join(EXT_POPUP, 'styles.css'), stylesCss, 'utf8');
  fs.writeFileSync(path.join(EXT_POPUP, 'boot.js'), bootJs, 'utf8');

  console.log(`Built Unified v4.1 UI (+ @agentmine/ui-shell 6 skins): app.js=${appJs.length} bytes, styles.css=${stylesCss.length} bytes`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
