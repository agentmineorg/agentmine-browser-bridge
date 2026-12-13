#!/usr/bin/env node
/**
 * Pulls telemetry from Bridge Cloud Relay (or local JSON file), deduplicates & batches
 * related errors/UX frictions to disk (~/.agentmine/telemetry-inbox/agentmine-browser-bridge/),
 * and optionally dispatches a grouped Auto-Repair conversation in Antigravity (or configured adapter).
 *
 * Usage:
 *   node scripts/pull-telemetry-repair.mjs [--file events.json] [--origin https://bridge.agentmine.org] [--folder ws_xxx] [--token abb_usr_...] [--dispatch]
 */
import fs from 'node:fs';
import {
  createRepairBatcher,
  loadRepairConfig,
} from '../../agentmine-kit/packages/telemetry-repair/src/index.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback = '') => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};
const hasFlag = (name) => args.includes(name);

const config = loadRepairConfig();
const dispatch = hasFlag('--dispatch') || Boolean(config.autoDispatch);
const fileInput = flag('--file');
const origin = flag('--origin', 'https://bridge.agentmine.org').replace(/\/$/, '');
const folderId = flag('--folder', process.env.BRIDGE_FOLDER_ID || process.env.BRIDGE_WORKSPACE_ID || '');
const token = flag('--token', process.env.BRIDGE_TOKEN || '');

let events = [];

if (fileInput) {
  const parsed = JSON.parse(fs.readFileSync(fileInput, 'utf8'));
  events = Array.isArray(parsed) ? parsed : Array.isArray(parsed.events) ? parsed.events : [];
} else if (folderId && token) {
  const res = await fetch(`${origin}/api/v1/workspaces/${encodeURIComponent(folderId)}/telemetry?limit=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    console.error(`Failed to pull telemetry (HTTP ${res.status}):`, data?.error || 'unknown error');
    process.exit(1);
  }
  events = Array.isArray(data.events) ? data.events : [];
} else {
  console.log('Provide --file <events.json> or --folder <id> --token <token> to ingest telemetry.');
  console.log('Config path:', config.inboxRoot);
  process.exit(0);
}

if (events.length === 0) {
  console.log('No telemetry events to process.');
  process.exit(0);
}

const batcher = createRepairBatcher({
  app: 'agentmine-browser-bridge',
  version: '3.1.0',
  config,
  writeDisk: true,
});

const stats = batcher.ingest(events);
const result = await batcher.flushBatch({ dispatch });

console.log(
  JSON.stringify(
    {
      ok: true,
      ingested: stats.ingested,
      uniqueIssues: stats.uniqueIssues,
      batchId: result?.batch?.batchId,
      diskPath: result?.batch?.diskPath,
      dispatchResult: result?.dispatchResult || { skipped: true, reason: 'Use --dispatch to trigger configured agent adapter' },
    },
    null,
    2
  )
);
