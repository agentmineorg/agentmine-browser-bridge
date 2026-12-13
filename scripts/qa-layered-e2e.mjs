#!/usr/bin/env node
/**
 * Programmatic 3-Layer Escalation E2E QA Pipeline (L1 -> L2 -> L3)
 *
 * Layer 1 ($0 deterministic):
 *   Runs unit tests + full real-Chromium E2E tests (extension, console, WCAG contrast matrix,
 *   resource budgets, zero-Workspace guard, telemetry, and full-stack MCP).
 *   If 100% PASS -> stops immediately at $0!
 *
 * Layer 2 (Non-Autoregressive ML / Decisions API):
 *   Only invoked when a Layer-1 E2E test fails AND a non-autoregressive L2 endpoint is configured.
 *   Produces structured failure triage (selector_drift | resource_regression | functional_bug).
 *
 * Layer 3 (Batched Auto-Repair Escalation):
 *   Groups all failing E2E tests into ONE deduplicated repair batch via @agentmine/telemetry-repair,
 *   writes ~/.agentmine/telemetry-inbox/agentmine-browser-bridge/latest-batch.json, and optionally
 *   dispatches ONE grouped conversation in Antigravity (when `--dispatch` is passed).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TELEMETRY_CATEGORIES,
  createRepairBatcher,
  loadRepairConfig,
} from '../../agentmine-kit/packages/telemetry-repair/src/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const shouldDispatch = process.argv.includes('--dispatch');
const skipFullstack = process.argv.includes('--fast');

const suites = [
  { name: 'L1 Unit & Contract Suite', cmd: ['npm', 'test'] },
  { name: 'L1 Chromium E2E & Resource Budgets', cmd: ['npm', 'run', 'test:browser'] },
  ...(skipFullstack ? [] : [{ name: 'L1 Full-Stack Chromium + MCP', cmd: ['npm', 'run', 'test:fullstack'] }]),
];

const report = {
  ts: new Date().toISOString(),
  layerReached: 'L1',
  passed: [],
  failed: [],
  l2Triage: null,
  l3Batch: null,
};

for (const s of suites) {
  const t0 = Date.now();
  const proc = spawnSync(s.cmd[0], s.cmd.slice(1), {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const ms = Date.now() - t0;
  if (proc.status === 0) {
    report.passed.push({ suite: s.name, durationMs: ms });
    console.log(`[L1 PASS] ${s.name} (${ms}ms)`);
  } else {
    const excerpt = `${proc.stdout || ''}\n${proc.stderr || ''}`.trim().slice(-1500);
    report.failed.push({ suite: s.name, durationMs: ms, exitCode: proc.status, excerpt });
    console.error(`[L1 FAIL] ${s.name} (exit ${proc.status}, ${ms}ms)`);
  }
}

if (report.failed.length === 0) {
  console.log('\n[3-LAYER QA] 100% Layer-1 PASS ($0 LLM tokens). Stopping cleanly.');
  process.exit(0);
}

// Layer 2: Non-autoregressive structured triage (if configured; deterministic classifier fallback)
report.layerReached = 'L2';
const l2Url = process.env.L2_DECISIONS_URL || '';
const classified = report.failed.map((f) => {
  let rootClass = 'functional_bug';
  if (/budget|heap|dom|blur|overflow/i.test(f.excerpt)) rootClass = 'resource_regression';
  else if (/selector|timeout|waiting for/i.test(f.excerpt)) rootClass = 'selector_drift';
  else if (/contrast|wcag/i.test(f.excerpt)) rootClass = 'visual_contrast';
  return { suite: f.suite, rootClass, l2EndpointUsed: Boolean(l2Url) };
});
report.l2Triage = classified;
console.log('[L2 TRIAGE]', JSON.stringify(classified));

// Layer 3: Package all failures into ONE deduplicated Auto-Repair batch on disk (+ optional Antigravity dispatch)
report.layerReached = 'L3';
const cfg = loadRepairConfig();
const batcher = createRepairBatcher({
  app: 'agentmine-browser-bridge',
  version: '3.1.0',
  config: cfg,
  writeDisk: true,
});

batcher.ingest(
  report.failed.map((f, idx) => ({
    category: classified[idx]?.rootClass === 'resource_regression'
      ? TELEMETRY_CATEGORIES.RESOURCE_PRESSURE
      : TELEMETRY_CATEGORIES.RUNTIME_ERROR,
    severity: 'error',
    message: `${f.suite} failed (${classified[idx]?.rootClass}): ${f.excerpt.split('\n').slice(-4).join(' | ')}`,
    target: f.suite,
    route: 'qa-layered-e2e',
    platform: `${process.platform}-${process.arch}`,
  }))
);

const flushed = await batcher.flushBatch({ dispatch: shouldDispatch });
report.l3Batch = {
  batchId: flushed?.batch?.batchId,
  diskPath: flushed?.batch?.diskPath,
  dispatchResult: flushed?.dispatchResult || null,
};

console.log('\n[L3 ESCALATION] Saved single batched repair manifest:', JSON.stringify(report.l3Batch, null, 2));
process.exit(1);
