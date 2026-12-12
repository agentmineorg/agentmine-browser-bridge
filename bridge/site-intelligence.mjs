/**
 * Site Customization & Time-Series Intelligence Bridge Module for agentmine-browser-bridge.
 * Enables per-site declarative adapter customization (JSON rules per website) and longitudinal
 * tracking of post, video, account, and repository metrics over time with velocity & breakout scoring.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILTIN_SITE_ADAPTERS,
  computeVelocityMetrics,
  createSiteAdapterRegistry,
  createTimeSeriesTracker,
  detectPageObstacle,
  extractSiteIntelligence,
  parseCompactNumber,
  validateSiteAdapter,
} from '../../agentmine-kit/packages/site-intelligence/src/index.mjs';

export {
  BUILTIN_SITE_ADAPTERS,
  computeVelocityMetrics,
  createSiteAdapterRegistry,
  createTimeSeriesTracker,
  detectPageObstacle,
  extractSiteIntelligence,
  parseCompactNumber,
  validateSiteAdapter,
};

export function resolveBridgeIntelPaths(dataDir = '') {
  const base = dataDir || path.join(os.homedir(), '.agentmine-browser-bridge');
  return {
    adaptersFile: path.join(base, 'site-adapters.json'),
    seriesFile: path.join(base, 'site-time-series.json'),
  };
}

export function createBridgeSiteIntelligence({ dataDir = '' } = {}) {
  const { adaptersFile, seriesFile } = resolveBridgeIntelPaths(dataDir);
  const registry = createSiteAdapterRegistry();
  const tracker = createTimeSeriesTracker({ filePath: seriesFile });

  // Load persisted user custom adapters if present
  if (fs.existsSync(adaptersFile)) {
    try {
      const saved = JSON.parse(fs.readFileSync(adaptersFile, 'utf8'));
      if (Array.isArray(saved)) {
        for (const a of saved) {
          try {
            registry.register(a);
          } catch {
            // skip invalid legacy custom adapter
          }
        }
      }
    } catch {
      // ignore corrupted file
    }
  }

  function persistCustomAdapters() {
    const custom = registry.list().filter((a) => !a.builtin);
    fs.mkdirSync(path.dirname(adaptersFile), { recursive: true });
    const tmp = `${adaptersFile}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(custom, null, 2));
    fs.renameSync(tmp, adaptersFile);
  }

  return {
    listAdapters() {
      return registry.list();
    },
    saveAdapter(adapter) {
      const saved = registry.register(adapter);
      persistCustomAdapters();
      return saved;
    },
    removeAdapter(id) {
      const removed = registry.remove(id);
      if (removed) persistCustomAdapters();
      return removed;
    },
    extractAndOptionallyTrack(snapshot, { url = '', title = '', track = false, entityId = '', entityLabel = '' } = {}) {
      const intel = extractSiteIntelligence(snapshot, { url, title, registry });
      const tracked = [];
      if (track && intel.ok && intel.items.length > 0) {
        if (entityId) {
          const top = intel.items[0];
          const rec = tracker.recordSnapshot({
            entityId,
            label: entityLabel || title || top.text.slice(0, 72),
            platform: intel.platform,
            entityType: top.entityType,
            url: top.url || url,
            metrics: top.stats,
          });
          tracked.push(rec);
        } else {
          for (const item of intel.items.slice(0, 10)) {
            const hash = crypto.createHash('sha256').update(`${intel.platform}|${item.author}|${item.text.slice(0, 120)}`).digest('hex').slice(0, 10);
            const autoId = `${intel.platform}:${item.entityType}:${hash}`;
            const rec = tracker.recordSnapshot({
              entityId: autoId,
              label: item.text.slice(0, 72),
              platform: intel.platform,
              entityType: item.entityType,
              url: item.url || url,
              metrics: item.stats,
            });
            tracked.push(rec);
          }
        }
      }
      return { ...intel, trackedCount: tracked.length, tracked };
    },
    recordManualSnapshot(payload) {
      return tracker.recordSnapshot(payload);
    },
    getSeries(entityId) {
      return tracker.getSeries(entityId);
    },
    listTrackedEntities() {
      return tracker.listEntities();
    },
  };
}
