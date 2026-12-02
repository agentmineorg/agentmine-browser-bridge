import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { executeRecipe, loadRecipesFromDir } from '../bridge/recipe-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RECIPES_DIR = path.resolve(__dirname, '../recipes');

test('All bundled Site Recipes load and validate cleanly', () => {
  const recipes = loadRecipesFromDir(RECIPES_DIR);
  assert.ok(recipes.has('google-flow.generate-short'));
  assert.ok(recipes.has('provider-api-key.provision'));
  assert.ok(recipes.has('youtube-studio.upload-short'));

  const flow = recipes.get('google-flow.generate-short');
  assert.equal(flow.provider, 'google_flow_browser');
  assert.equal(flow.shortforgeAdapter.providerId, 'google_flow_browser');
});

test('google-flow.generate-short executes end-to-end with ShortForge outputs', async () => {
  const recipes = loadRecipesFromDir(RECIPES_DIR);
  const flow = recipes.get('google-flow.generate-short');
  let generated = false;
  const calls = [];

  const result = await executeRecipe({
    recipe: flow,
    inputs: {
      prompt: 'Cinematic aerial shot of snow mountains at sunrise',
      aspectRatio: '9:16',
      outputPath: '/tmp/shortforge/clip-001.mp4',
    },
    sleep: async () => {},
    bridgeCall: async (method, params) => {
      calls.push({ method, params });
      if (method === 'browser_ensure_tab') return { tabId: 42, url: params.url };
      if (method === 'browser_snapshot_a11y') {
        return {
          trust: 'untrusted_web_content',
          data: {
            nodes: [
              { refId: 'e1', role: 'combobox', name: 'Aspect ratio' },
              { refId: 'e2', role: 'textbox', name: 'Enter your prompt' },
              { refId: 'e3', role: 'button', name: 'Generate' },
              ...(generated ? [{ refId: 'e4', role: 'button', name: 'Download MP4' }] : []),
            ],
            media: { ready: generated, durationSec: generated ? 8.0 : null },
            humanChallenge: { detected: false },
          },
        };
      }
      if (method === 'browser_act') {
        if (params.action === 'click' && params.refId === 'e3') generated = true;
        return { ok: true, status: 'ok' };
      }
      if (method === 'browser_download_to') {
        return { ok: true, filePath: '/tmp/shortforge/clip-001.mp4', bytes: 123456 };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.outputs.filePath, '/tmp/shortforge/clip-001.mp4');
  assert.equal(result.outputs.durationSec, 8.0);
  assert.equal(result.outputs.provider, 'google_flow_browser');
  assert.ok(calls.some((c) => c.method === 'browser_download_to'));
});

test('provider-api-key.provision runs 1-click confirmation and zero-exposure capture', async () => {
  const recipes = loadRecipesFromDir(RECIPES_DIR);
  const prov = recipes.get('provider-api-key.provision');

  const result = await executeRecipe({
    recipe: prov,
    inputs: {
      secretName: 'WAVESPEED_API_KEY',
      consoleUrl: 'https://wavespeed.ai/accesskey',
      keyLabel: 'shortforge-prod',
    },
    bridgeCall: async (method, params) => {
      if (method === 'browser_ensure_tab') return { tabId: 11, url: params.url };
      if (method === 'browser_snapshot_a11y') {
        return {
          data: {
            nodes: [
              { refId: 'e1', role: 'button', name: 'Create New Key' },
              { refId: 'e2', role: 'textbox', name: 'Key Name' },
              { refId: 'e3', role: 'button', name: 'Confirm' },
            ],
            humanChallenge: { detected: false },
          },
        };
      }
      if (method === 'browser_confirm_action') return { approved: true };
      if (method === 'browser_act') return { ok: true, status: 'ok' };
      if (method === 'browser_capture_secret_to_vault') {
        return { saved: true, name: params.secretName, masked: 'ws_a••••9999' };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.outputs.saved, true);
  assert.equal(result.outputs.secretName, 'WAVESPEED_API_KEY');
  assert.equal(result.outputs.masked, 'ws_a••••9999');
});

test('Recipe engine pauses cleanly when CAPTCHA/2FA challenge is detected', async () => {
  const recipes = loadRecipesFromDir(RECIPES_DIR);
  const flow = recipes.get('google-flow.generate-short');
  let humanStepCalled = false;

  const result = await executeRecipe({
    recipe: flow,
    inputs: { prompt: 'Test', aspectRatio: '9:16', outputPath: '/tmp/a.mp4' },
    bridgeCall: async (method) => {
      if (method === 'browser_ensure_tab') return { tabId: 9, url: 'https://labs.google/fx/tools/flow' };
      if (method === 'browser_snapshot_a11y') {
        return {
          data: {
            nodes: [],
            humanChallenge: { detected: true, type: '2fa', message: '2FA prompt visible' },
          },
        };
      }
      if (method === 'browser_request_human_step') {
        humanStepCalled = true;
        return { status: 'waiting', reason: '2fa' };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, 'paused_for_human');
  assert.equal(humanStepCalled, true);
});

test('Recipe engine returns ui_drift_fallback with latestSnapshot when UI changes', async () => {
  const recipes = loadRecipesFromDir(RECIPES_DIR);
  const flow = recipes.get('google-flow.generate-short');

  const result = await executeRecipe({
    recipe: flow,
    inputs: { prompt: 'Test', aspectRatio: '9:16', outputPath: '/tmp/a.mp4' },
    bridgeCall: async (method) => {
      if (method === 'browser_ensure_tab') return { tabId: 9, url: 'https://labs.google/fx/tools/flow' };
      if (method === 'browser_snapshot_a11y') {
        return {
          data: {
            nodes: [{ refId: 'e1', role: 'button', name: 'Renamed Action' }],
            humanChallenge: { detected: false },
          },
        };
      }
      throw new Error(`Unexpected call: ${method}`);
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, 'ui_drift_fallback');
  assert.ok(result.latestSnapshot);
  assert.ok(result.suggestedPatchHint);
});
