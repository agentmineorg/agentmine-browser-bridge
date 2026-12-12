import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBridgeSiteIntelligence } from '../bridge/site-intelligence.mjs';

test('bridge site-intelligence persists custom site adapters and tracks post stats over time', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abb-intel-'));
  try {
    const intel = createBridgeSiteIntelligence({ dataDir: dir });
    assert.ok(intel.listAdapters().length >= 6);

    // Register a custom adapter for Substack
    intel.saveAdapter({
      id: 'substack',
      name: 'Substack',
      domains: ['substack.com'],
      entityType: 'post',
      trackedMetrics: ['likes', 'replies', 'restacks'],
      metricPatterns: { restacks: '(\\d+(?:\\.\\d+)?[kmb]?)\\s*restacks?' },
    });

    // Reload from disk to confirm persistence
    const intel2 = createBridgeSiteIntelligence({ dataDir: dir });
    assert.ok(intel2.listAdapters().some((a) => a.id === 'substack'));

    // Extract & track 2 longitudinal snapshots of the same post
    const snap1 = {
      nodes: [{ role: 'article', name: 'Deep dive into Layer-1 frameworks — 2.4K views 95 likes 12 replies 30 restacks' }],
    };
    const r1 = intel2.extractAndOptionallyTrack(snap1, {
      url: 'https://agentmine.substack.com/p/layer-1',
      track: true,
      entityId: 'substack:post:layer-1',
      entityLabel: 'Layer-1 Frameworks Essay',
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.adapterId, 'substack');
    assert.equal(r1.items[0].stats.restacks, 30);
    assert.equal(r1.trackedCount, 1);

    // Record second snapshot 2 hours later
    const s2 = intel2.recordManualSnapshot({
      entityId: 'substack:post:layer-1',
      platform: 'substack',
      entityType: 'post',
      metrics: { views: 8900, likes: 410, replies: 48, restacks: 112 },
      capturedAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    });
    assert.equal(s2.deltas.views.delta, 6500);
    assert.equal(s2.deltas.restacks.delta, 82);

    const series = intel2.getSeries('substack:post:layer-1');
    assert.equal(series.snapshots.length, 2);
    assert.equal(series.totalGrowth.restacks.delta, 82);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
