import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createFlowApiServer } from '../bridge/flow-api-server.mjs';
import {
  classifyUltraSurfaceTabs,
  createGoogleFlowDriver,
  estimateFlowCredits,
  parseAiStudioBillingFromNodes,
  parseCreditsFromNodes,
  parseFlowMusicCreditsFromNodes,
  parseGoogleOnePlanFromNodes,
} from '../bridge/flow-driver.mjs';
import { createFlowRecipeHealer } from '../bridge/flow-recipe-healer.mjs';

test('estimateFlowCredits reflects 360p vs 720p credit savings accurately', () => {
  const low = estimateFlowCredits({ resolution: '360p', durationSec: 8, count: 1, modelHint: 'omni-1.2-flash' });
  const hd = estimateFlowCredits({ resolution: '720p', durationSec: 8, count: 1, modelHint: 'omni-1.2-flash' });
  assert.equal(low.estimatedCredits, 8);
  assert.equal(hd.estimatedCredits, 24);
  assert.ok(low.estimatedCredits * 3 === hd.estimatedCredits);
});

test('parseCreditsFromNodes extracts live Google Flow credit balance', () => {
  const parsed = parseCreditsFromNodes([
    { refId: 'n1', role: 'button', name: 'Home' },
    { refId: 'n2', role: 'status', name: '940 credits' },
  ]);
  assert.equal(parsed.credits, 940);
  assert.equal(parsed.refId, 'n2');

  // Must ignore per-clip price links ("10 créditos", "60 créditos") and parse space/NBSP thousands ("9 710 créditos de Google Flow")
  const parsedEs = parseCreditsFromNodes([
    { refId: 'e108', role: 'link', name: '10 créditos' },
    { refId: 'e109', role: 'link', name: '60 créditos' },
    { refId: 'e73', role: 'link', name: '9\u00a0710 créditos de Google Flow' },
  ]);
  assert.equal(parsedEs.credits, 9710);
  assert.equal(parsedEs.refId, 'e73');

  const onlyClipCost = parseCreditsFromNodes([{ refId: 'e108', role: 'link', name: '10 créditos' }]);
  assert.equal(onlyClipCost.credits, null);
});

test('FlowRecipeHealer blocks unsafe hints and locks safe Layer 2 Decisions API recoveries into Layer 1', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-healer-'));
  const storePath = path.join(tmpDir, 'hints.json');

  const healer = createFlowRecipeHealer({
    storePath,
    geminiApiKey: 'test-key-mock',
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {
          answers: {
            target_ref: { choice: 'e9', confidence: 0.94 },
            page_state: { choice: 'editor_ready' },
            is_safe_action: { noul: 0.98 },
          },
        };
      },
    }),
  });

  // Unsafe hint must be rejected
  assert.equal(healer.recordHint('submit_generation', 'Delete account'), false);

  // Layer 2 recovery must succeed and lock back into Layer 1 store
  const res = await healer.healStep({
    stepKey: 'submit_generation',
    goalDescription: 'Submit video generation',
    nodes: [
      { refId: 'e1', role: 'button', name: 'Sign out' },
      { refId: 'e9', role: 'button', name: 'Renderizar escena' },
    ],
  });
  assert.equal(res.healed, true);
  assert.equal(res.layer, 'layer2_decisions');
  assert.equal(res.refId, 'e9');

  const hintsAfter = healer.getHints('submit_generation');
  assert.equal(hintsAfter[0], 'Renderizar escena');
  const snap = healer.getSnapshot();
  assert.equal(snap.heal_history.length, 1);
  assert.ok(snap.heal_history[0].detected_at);
  assert.ok(snap.heal_history[0].resolved_at);
  assert.ok(snap.heal_history[0].causal_link.includes('Renderizar escena'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createGoogleFlowDriver configures model-first, x1, 360p, 9:16, enforces FIFO lock, and downloads clip', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-driver-'));
  const outPath = path.join(tmpDir, 'out.mp4');
  let popoverOpen = false;
  let generated = false;
  const actions = [];

  const driver = createGoogleFlowDriver({
    healerOptions: { storePath: path.join(tmpDir, 'hints.json') },
    sleep: async () => {},
    transportCall: async (method, params) => {
      actions.push({ method, params });
      if (method === 'browser_list_tabs') {
        return { tabs: [{ tabId: 7, url: 'https://flow.google.com/project/demo' }] };
      }
      if (method === 'browser_snapshot_a11y') {
        const baseNodes = [
          { refId: 'c1', role: 'status', name: '850 credits' },
          { refId: 'p1', role: 'textbox', name: 'What do you want to create?' },
          { refId: 's1', role: 'button', name: 'Video · 720p · x2' },
          { refId: 'g1', role: 'button', name: 'Start generation' },
          ...(generated ? [{ refId: 'd1', role: 'button', name: 'Download' }] : []),
        ];
        const popNodes = popoverOpen
          ? [
              { refId: 'm1', role: 'button', name: 'Omni 1.2 Flash' },
              { refId: 'q1', role: 'radio', name: 'x1' },
              { refId: 'r1', role: 'radio', name: '9:16' },
              { refId: 'res360', role: 'radio', name: '360p' },
              { refId: 'dur8', role: 'radio', name: '8s' },
            ]
          : [];
        return {
          data: {
            url: 'https://flow.google.com/project/demo',
            nodes: [...baseNodes, ...popNodes],
            media: { ready: generated, durationSec: generated ? 8 : null },
            humanChallenge: { detected: false },
          },
        };
      }
      if (method === 'browser_act') {
        if (params.refId === 's1') popoverOpen = true;
        if (params.action === 'press_key' && params.key === 'Escape') popoverOpen = false;
        if (params.refId === 'g1') generated = true;
        return { ok: true };
      }
      if (method === 'browser_download_to') {
        assert.ok(params.destinationDir, 'destinationDir is required by BridgeDaemon');
        assert.ok(params.filename, 'filename is required by BridgeDaemon');
        const fullOut = path.join(params.destinationDir, params.filename);
        fs.writeFileSync(fullOut, Buffer.from('FAKE_MP4'));
        return { ok: true, filePath: fullOut, bytes: 8 };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  const credits = await driver.readCreditsBalance();
  assert.equal(credits.ok, true);
  assert.equal(credits.credits, 850);

  const res = await driver.generateVideo({
    prompt: 'Neon cyberpunk alley in rain, cinematic dolly shot',
    resolution: '360p',
    aspectRatio: '9:16',
    durationSec: 8,
    count: 1,
    modelHint: 'omni-1.2-flash',
    outputPath: outPath,
    pollIntervalMs: 1,
  });

  assert.equal(res.ok, true);
  assert.equal(res.appliedControls.resolution, '360p');
  assert.equal(res.appliedControls.count, 'x1');
  assert.equal(res.appliedControls.aspectRatio, '9:16');
  assert.equal(res.creditsEstimate.estimatedCredits, 8);
  assert.deepEqual(res.layersUsed, ['layer1_deterministic']);
  assert.ok(fs.existsSync(outPath));

  // Verify HTTP Flow API server exposes endpoints cleanly
  const { server } = createFlowApiServer({ driver });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    const credRes = await fetch(`http://127.0.0.1:${port}/v1/flow/credits`).then((r) => r.json());
    assert.equal(credRes.credits, 850);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createGoogleFlowDriver pauses honestly on login/CAPTCHA challenge', async () => {
  let humanRequested = false;
  const driver = createGoogleFlowDriver({
    sleep: async () => {},
    transportCall: async (method) => {
      if (method === 'browser_list_tabs') return { tabs: [{ tabId: 3, url: 'https://flow.google.com/' }] };
      if (method === 'browser_snapshot_a11y') {
        return { data: { url: 'https://accounts.google.com/', nodes: [], humanChallenge: { detected: true, reason: 'Google sign-in required' } } };
      }
      if (method === 'browser_request_human_step') {
        humanRequested = true;
        return { ok: true };
      }
      return { ok: true };
    },
  });

  const res = await driver.generateVideo({ prompt: 'Test' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'needs_human_step');
  assert.equal(humanRequested, true);
});

test('createGoogleFlowDriver generates Flow Music (Lyria 3.5) tracks safely via Browser Bridge', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-music-'));
  const outMp3 = path.join(tmpDir, 'track.mp3');
  let onMusicTab = false;
  let generated = false;

  const driver = createGoogleFlowDriver({
    healerOptions: { storePath: path.join(tmpDir, 'hints.json') },
    sleep: async () => {},
    transportCall: async (method, params) => {
      if (method === 'browser_list_tabs') return { tabs: [{ tabId: 9, url: 'https://flow.google.com/project/demo' }] };
      if (method === 'browser_snapshot_a11y') {
        return {
          data: {
            url: 'https://flow.google.com/project/demo',
            nodes: [
              { refId: 'tab_m', role: 'button', name: 'Flow Music' },
              ...(onMusicTab
                ? [
                    { refId: 'mp1', role: 'textbox', name: 'Describe your track' },
                    { refId: 'mg1', role: 'button', name: 'Generate music' },
                  ]
                : []),
              ...(generated ? [{ refId: 'dl1', role: 'button', name: 'Download' }] : []),
            ],
            media: { ready: generated },
            humanChallenge: { detected: false },
          },
        };
      }
      if (method === 'browser_act') {
        if (params.refId === 'tab_m') onMusicTab = true;
        if (params.refId === 'mg1') generated = true;
        return { ok: true };
      }
      if (method === 'browser_download_to') {
        assert.ok(params.destinationDir, 'destinationDir is required by BridgeDaemon');
        assert.ok(params.filename, 'filename is required by BridgeDaemon');
        const fullOut = path.join(params.destinationDir, params.filename);
        fs.writeFileSync(fullOut, Buffer.from('FAKE_MP3'));
        return { ok: true, filePath: fullOut, bytes: 8 };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  const res = await driver.generateMusic({
    prompt: 'Ambient synthwave pulse with soft rain texture',
    mood: 'cinematic',
    durationSec: 30,
    outputPath: outMp3,
    pollIntervalMs: 1,
  });

  assert.equal(res.ok, true);
  assert.equal(res.provider, 'google_flow_music_lyria');
  assert.equal(res.musicCreditsEstimate.estimatedCredits, 15);
  assert.ok(fs.existsSync(outMp3));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Ultra auto-discovery parsers detect tier, account identity, storage, Flow Music credits, and AI Studio $40/$100 claim banner', async () => {
  const oneParsed = parseGoogleOnePlanFromNodes([
    { refId: 'a1', role: 'button', name: 'Google Account: Alex Rivera (alex@agentmine.org)' },
    { refId: 'a2', role: 'heading', name: 'Google AI Ultra 5x' },
    { refId: 'a3', role: 'text', name: '1.4 TB of 20 TB used' },
  ]);
  assert.equal(oneParsed.tier, 'ultra_5x');
  assert.equal(oneParsed.storageUsedTb, 1.4);
  assert.equal(oneParsed.storageTotalTb, 20);
  assert.equal(oneParsed.identity.email, 'alex@agentmine.org');

  const aiParsed = parseAiStudioBillingFromNodes([
    { refId: 'b1', role: 'button', name: 'Claim your monthly API credits' },
    { refId: 'b2', role: 'text', name: '$40/month promotional credits included' },
    { refId: 'b3', role: 'text', name: 'Available credit balance: $80.00' },
  ]);
  assert.equal(aiParsed.balanceUsd, 80);
  assert.equal(aiParsed.claimPromptDetected, true);
  assert.equal(aiParsed.claimRefId, 'b1');
  assert.equal(aiParsed.inferredTier, 'ultra_5x');

  const musicParsed = parseFlowMusicCreditsFromNodes([
    { refId: 'm1', role: 'text', name: '29,450 Flow Music credits remaining' },
  ]);
  assert.equal(musicParsed.credits, 29450);

  const surfaces = classifyUltraSurfaceTabs([
    { tabId: 1, url: 'https://flow.google.com/project/abc', title: 'Flow' },
    { tabId: 2, url: 'https://aistudio.google.com/billing', title: 'AI Studio Billing' },
    { tabId: 3, url: 'https://notebooklm.google.com/notebook/123', title: 'NotebookLM' },
    { tabId: 4, url: 'https://docs.google.com/videos/d/xyz', title: 'Google Vids' },
  ]);
  assert.equal(surfaces.flow_video.length, 1);
  assert.equal(surfaces.ai_studio.length, 1);
  assert.equal(surfaces.notebooklm.length, 1);
  assert.equal(surfaces.google_vids.length, 1);

  const driver = createGoogleFlowDriver({
    sleep: async () => {},
    transportCall: async (method, params) => {
      if (method === 'browser_list_tabs') {
        return {
          tabs: [
            { tabId: 10, url: 'https://flow.google.com/project/xyz', title: 'Flow' },
            { tabId: 20, url: 'https://aistudio.google.com/billing', title: 'Billing' },
            { tabId: 30, url: 'https://one.google.com/storage', title: 'Google One' },
          ],
        };
      }
      if (method === 'browser_snapshot_a11y' && params.tabId === 10) {
        return { data: { url: 'https://flow.google.com/project/xyz', nodes: [{ refId: 'f1', role: 'text', name: '24,320 AI credits remaining' }] } };
      }
      if (method === 'browser_snapshot_a11y' && params.tabId === 20) {
        return {
          data: {
            url: 'https://aistudio.google.com/billing',
            nodes: [
              { refId: 'c1', role: 'button', name: 'Claim your monthly API credits' },
              { refId: 'c2', role: 'text', name: '$100/month included · Available credit balance: $140.00' },
            ],
          },
        };
      }
      if (method === 'browser_snapshot_a11y' && params.tabId === 30) {
        return {
          data: {
            url: 'https://one.google.com/storage',
            nodes: [
              { refId: 'o1', role: 'button', name: 'Google Account: Studio Two (studio2@agentmine.org)' },
              { refId: 'o2', role: 'text', name: 'Google AI Ultra 20x · 2.5 TB of 30 TB' },
            ],
          },
        };
      }
      return { ok: true };
    },
  });
  const probed = await driver.probeUltraAccount({ allowOpenTabs: false });
  assert.equal(probed.ok, true);
  assert.equal(probed.detected_tier, 'ultra_20x');
  assert.equal(probed.identity.email, 'studio2@agentmine.org');
  assert.equal(probed.flow_video.credits, 24320);
  assert.equal(probed.ai_studio.balanceUsd, 140);
  assert.equal(probed.ai_studio.claimPromptDetected, true);
  assert.equal(probed.google_one.storageTotalTb, 30);

  // Real localized COP AI Studio Billing screen with expiry date ("Fecha de vencimiento:29 nov 2027")
  const copParsed = parseAiStudioBillingFromNodes([
    { refId: 'x1', role: 'link', name: 'COP 71.03 k créditos de Google Cloud aptos' },
    { refId: 'x2', role: 'text', name: 'Google Developer Program premi...' },
    { refId: 'x3', role: 'text', name: 'Fecha de vencimiento:29 nov 2027' },
    { refId: 'x4', role: 'text', name: 'COP71,031.29 of COP126,539.00 disponible' },
  ]);
  assert.equal(copParsed.currency, 'COP');
  assert.equal(copParsed.balanceAmount, 71031.29);
  assert.equal(copParsed.grantTotalAmount, 126539);
  assert.equal(copParsed.hasDeveloperProgramCredit, true);
  assert.ok(copParsed.expiresAt?.startsWith('2027-11-29'));
});
