import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { findChromiumExecutable } from '../scripts/launch-agent-browser.mjs';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXTENSION_DIR = path.resolve(__dirname, '../extension');

const SKINS = ['x', 'tiktok', 'google', 'reddit', 'facebook', 'microsoft'];
const THEMES = ['dark', 'light'];

function startRelayServer() {
  const instances = new Map();
  const createSqlAdapter = () => {
    const db = new DatabaseSync(':memory:');
    return {
      exec(sql, ...params) {
        if (params.length === 0 && sql.trim().includes(';\n')) {
          db.exec(sql);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(sql);
        if (/^\s*SELECT\b/i.test(sql)) {
          const rows = stmt.all(...params);
          return { toArray: () => rows, one: () => rows[0] };
        }
        stmt.run(...params);
        return { toArray: () => [] };
      },
    };
  };
  const env = {
    WORKSPACE_RELAY: {
      getByName(name) {
        if (!instances.has(name)) {
          const ctx = { storage: { sql: createSqlAdapter() }, getWebSockets: () => [] };
          instances.set(name, new WorkspaceRelayDO(ctx, {}));
        }
        const inst = instances.get(name);
        return { fetch: (req) => inst.fetch(req) };
      },
    },
  };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const origin = `http://127.0.0.1:${server.address().port}`;
    const webRes = await worker.fetch(
      new Request(origin + req.url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
      }),
      env
    );
    res.statusCode = webRes.status;
    webRes.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(Buffer.from(await webRes.arrayBuffer()));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

/**
 * Fast batched in-page WCAG 2.1 contrast sweep:
 * Evaluates ALL 12 (6 skins x 2 themes) combinations in ONE single page.evaluate() call
 * per tab/view (zero sleeps, zero Node<->Chromium round-trip overhead, $0 LLM tokens).
 */
async function auditAllSkinsAndThemesInPage(page, surfaceName, tabName, minRatio = 4.3) {
  return page.evaluate(({ skins, themes, threshold, surface, tab }) => {
    function parseRgba(str) {
      const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(str || '');
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    }
    function blend(fg, bg) {
      const a = fg.a;
      return {
        r: Math.round(fg.r * a + bg.r * (1 - a)),
        g: Math.round(fg.g * a + bg.g * (1 - a)),
        b: Math.round(fg.b * a + bg.b * (1 - a)),
        a: 1,
      };
    }
    function lum(c) {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }
    function contrast(c1, c2) {
      const l1 = lum(c1);
      const l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function effectiveBg(el, theme) {
      const stack = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgba(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) stack.push(bg);
        cur = cur.parentElement;
      }
      let acc = theme === 'light' ? { r: 255, g: 255, b: 255, a: 1 } : { r: 0, g: 0, b: 0, a: 1 };
      for (let i = stack.length - 1; i >= 0; i--) acc = blend(stack[i], acc);
      return acc;
    }

    const selectors = [
      'h1', 'h2', 'button', 'input:not([type="checkbox"])', 'select',
      '.badge', '.dg-pill', '.dg-chip', '.cell-name', '.cell-sub',
      '.status-pill-btn', '.seg-btn', '.muted',
    ];
    const failures = [];
    for (const skin of skins) {
      for (const theme of themes) {
        document.documentElement.setAttribute('data-skin', skin);
        document.documentElement.setAttribute('data-theme', theme);
        const seen = new Set();
        for (const sel of selectors) {
          for (const el of document.querySelectorAll(sel)) {
            if (seen.has(el)) continue;
            seen.add(el);
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.7) continue;
            if (el.disabled) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width < 4 || rect.height < 4) continue;
            const text = (el.value || el.textContent || '').trim();
            if (!text) continue;
            const fgRaw = parseRgba(st.color);
            if (!fgRaw) continue;
            const bg = effectiveBg(el, theme);
            const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
            const ratio = contrast(fg, bg);
            if (ratio < threshold) {
              failures.push({
                surface, skin, theme, tab,
                tag: el.tagName.toLowerCase(),
                id: el.id || '',
                cls: String(el.className || '').slice(0, 60),
                text: text.slice(0, 40),
                fg: `rgb(${fg.r},${fg.g},${fg.b})`,
                bg: `rgb(${bg.r},${bg.g},${bg.b})`,
                ratio: Number(ratio.toFixed(2)),
              });
            }
          }
        }
      }
    }
    return failures;
  }, { skins: SKINS, themes: THEMES, threshold: minRatio, surface: surfaceName, tab: tabName });
}

test('24-combination WCAG contrast matrix: 6 skins x 2 themes on BOTH Bridge Dashboard and Extension Panel', async () => {
  const executablePath = findChromiumExecutable();
  const relay = await startRelayServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-contrast-'));

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false,
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });

  try {
    // Seed a rich workspace on the real relay
    const ws = await (await fetch(`${relay.origin}/api/v1/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Contrast QA Workspace', ownerName: 'Browser Owner', browserName: 'Chrome Browser' }),
    })).json();
    await fetch(`${relay.origin}/api/v1/workspaces/${ws.workspace.id}/policies/flow.google.com`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ws.owner.token}` },
      body: JSON.stringify({ enabled: true, level: 'autonomous' }),
    });

    // 1. Audit Bridge Dashboard (/console) across all 12 skin x theme combos at 390x844
    const dashPage = await context.newPage();
    await dashPage.setViewportSize({ width: 390, height: 844 });
    await dashPage.goto(`${relay.origin}/console#token=${encodeURIComponent(ws.owner.token)}`, { waitUntil: 'networkidle' });
    await dashPage.waitForSelector('#dash:not(.hidden)');

    const allDashFailures = [];
    for (const sub of ['rules', 'sites', 'access', 'browsers']) {
      await dashPage.click('#mobile-bottom-nav button[data-mobile-tab="folders"]');
      await dashPage.click(`#folders-subtab-bar button[data-folder-subtab="${sub}"]`);
      const fails = await auditAllSkinsAndThemesInPage(dashPage, 'Bridge Dashboard', `folders/${sub}`, 4.3);
      allDashFailures.push(...fails);
    }
    for (const tab of ['assistant', 'activity', 'health']) {
      await dashPage.click(`#mobile-bottom-nav button[data-mobile-tab="${tab}"]`);
      const fails = await auditAllSkinsAndThemesInPage(dashPage, 'Bridge Dashboard', tab, 4.3);
      allDashFailures.push(...fails);
    }
    assert.deepEqual(
      allDashFailures,
      [],
      `Bridge Dashboard contrast failures (${allDashFailures.length}):\n${JSON.stringify(allDashFailures.slice(0, 15), null, 2)}`
    );

    // 2. Audit Extension Panel (popup.html?tab=1) across all 12 skin x theme combos at 390x844
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const extId = new URL(sw.url()).host;

    const extPage = await context.newPage();
    await extPage.setViewportSize({ width: 390, height: 844 });
    await extPage.goto(`chrome-extension://${extId}/popup/popup.html?tab=1`, { waitUntil: 'domcontentloaded' });
    await extPage.evaluate(async ({ origin, ws }) => {
      await chrome.storage.local.set({
        abb_state_v1: {
          allowlist: { 'flow.google.com': { enabled: true, level: 'autonomous', syncedFromAdmin: true } },
          globalPaused: false,
          cloudRelay: {
            enabled: true,
            relayOrigin: origin,
            workspaceId: ws.workspace.id,
            workspaceName: ws.workspace.name,
            browserId: ws.browser.id,
            browserName: ws.browser.name,
            browserToken: ws.browser.token,
            ownerToken: ws.owner.token,
            defaultAgentToken: ws.defaultAgent.token,
          },
          savedWorkspaces: [{
            workspaceId: ws.workspace.id,
            workspaceName: ws.workspace.name,
            relayOrigin: origin,
            browserId: ws.browser.id,
            browserName: ws.browser.name,
            browserToken: ws.browser.token,
            ownerToken: ws.owner.token,
            defaultAgentToken: ws.defaultAgent.token,
          }],
          connectedApps: [],
          auditLog: [],
        },
      });
    }, { origin: relay.origin, ws });
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    await extPage.waitForSelector('#mobile-bottom-nav');

    const allExtFailures = [];
    for (const sub of ['rules', 'sites', 'access', 'browsers']) {
      await extPage.click('#mobile-bottom-nav button[data-mobile-tab="folders"]');
      await extPage.click(`#folders-subtab-bar button[data-folder-subtab="${sub}"]`);
      const fails = await auditAllSkinsAndThemesInPage(extPage, 'Extension Panel', `folders/${sub}`, 4.3);
      allExtFailures.push(...fails);
    }
    for (const tab of ['assistant', 'activity', 'health']) {
      await extPage.click(`#mobile-bottom-nav button[data-mobile-tab="${tab}"]`);
      const fails = await auditAllSkinsAndThemesInPage(extPage, 'Extension Panel', tab, 4.3);
      allExtFailures.push(...fails);
    }
    assert.deepEqual(
      allExtFailures,
      [],
      `Extension Panel contrast failures (${allExtFailures.length}):\n${JSON.stringify(allExtFailures.slice(0, 15), null, 2)}`
    );
  } finally {
    await context.close();
    await relay.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
