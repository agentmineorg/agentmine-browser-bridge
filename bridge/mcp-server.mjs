#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { BridgeIpcClient } from './ipc-client.mjs';
import { executeRecipe, loadRecipesFromDir } from './recipe-engine.mjs';
import { ALLOWED_ACT_TYPES, isActionBlocked } from './policy.mjs';
import { normalizeSecretName, validateSecretName } from './vault-writer.mjs';
import { analyzePostNuance, extractReadableTextFromSnapshot } from './nuance-analyzer.mjs';
import { createBridgeSiteIntelligence } from './site-intelligence.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliArgs(argv) {
  const opts = {
    dataDir: process.env.AGENTMINE_BRIDGE_DATA_DIR || '',
    socketPath: process.env.AGENTMINE_BRIDGE_SOCKET || '',
    recipesDir: process.env.AGENTMINE_RECIPES_DIR || path.resolve(__dirname, '../recipes'),
    agentId: process.env.AGENTMINE_AGENT_ID || 'local-mcp',
    agentName: process.env.AGENTMINE_AGENT_NAME || 'Local MCP Agent',
    agentRole: process.env.AGENTMINE_AGENT_ROLE || 'admin',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data-dir' && argv[i + 1]) opts.dataDir = argv[++i];
    else if (a.startsWith('--data-dir=')) opts.dataDir = a.slice('--data-dir='.length);
    else if (a === '--socket' && argv[i + 1]) opts.socketPath = argv[++i];
    else if (a.startsWith('--socket=')) opts.socketPath = a.slice('--socket='.length);
    else if (a === '--recipes-dir' && argv[i + 1]) opts.recipesDir = argv[++i];
    else if (a.startsWith('--recipes-dir=')) opts.recipesDir = a.slice('--recipes-dir='.length);
    else if (a === '--agent-id' && argv[i + 1]) opts.agentId = argv[++i];
    else if (a.startsWith('--agent-id=')) opts.agentId = a.slice('--agent-id='.length);
    else if (a === '--agent-name' && argv[i + 1]) opts.agentName = argv[++i];
    else if (a.startsWith('--agent-name=')) opts.agentName = a.slice('--agent-name='.length);
    else if (a === '--agent-role' && argv[i + 1]) opts.agentRole = argv[++i];
    else if (a.startsWith('--agent-role=')) opts.agentRole = a.slice('--agent-role='.length);
  }
  return opts;
}

export function createBrowserBridgeMcpServer(options = {}) {
  const client = options.client || new BridgeIpcClient({
    socketPath: options.socketPath,
    dataDir: options.dataDir,
  });
  const recipesDir = options.recipesDir || path.resolve(__dirname, '../recipes');
  const siteIntel = options.siteIntelligence || createBridgeSiteIntelligence({ dataDir: options.dataDir || '' });
  const principal = {
    agentId: options.agentId || 'local-mcp',
    name: options.agentName || 'Local MCP Agent',
    role: options.agentRole || 'admin',
    source: 'local_mcp',
  };
  const callWithPrincipal = (method, params = {}) =>
    client.call(method, { ...(params || {}), _principal: principal });

  const server = new McpServer({
    name: 'autonomous-browser-bridge',
    version: '1.0.0',
  });

  function okResult(summary, structuredContent) {
    return {
      content: [{ type: 'text', text: summary }],
      structuredContent,
    };
  }

  function errResult(err, extra = {}) {
    const message = err?.message || String(err);
    const code = err?.code || 'ERROR';
    return {
      isError: true,
      content: [{ type: 'text', text: `[${code}] ${message}` }],
      structuredContent: { ok: false, code, error: message, ...extra },
    };
  }

  // 1. browser_list_tabs
  server.registerTool(
    'browser_list_tabs',
    {
      title: 'List allowlisted browser tabs',
      description:
        'Lists currently open tabs in the user\'s real Chrome/Brave browser restricted exclusively to domains enabled in the Autonomous Browser Bridge allowlist.',
      inputSchema: {
        domainFilter: z
          .string()
          .optional()
          .describe('Optional hostname substring filter (e.g. "labs.google" or "youtube.com").'),
      },
    },
    async (args = {}) => {
      try {
        const res = await callWithPrincipal('browser_list_tabs', {
          domainFilter: args.domainFilter || undefined,
        });
        const tabs = Array.isArray(res?.tabs) ? res.tabs : [];
        const lines =
          tabs.length === 0
            ? 'No allowlisted tabs currently open. Enable the target domain in the Autonomous Browser Bridge popup first.'
            : tabs
                .map(
                  (t) =>
                    `- [tab ${t.tabId}] (${t.policyLevel}) ${t.title || '(untitled)'} — ${t.url}`
                )
                .join('\n');
        return okResult(lines, { tabs, count: tabs.length, paused: Boolean(res?.paused) });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 2. browser_snapshot_a11y
  server.registerTool(
    'browser_snapshot_a11y',
    {
      title: 'Capture semantic ARIA snapshot',
      description:
        'Extracts a compact semantic accessibility/ARIA tree (roles, labels, buttons, inputs, refIds) from an allowlisted tab instead of raw HTML. Output is explicitly tagged as untrusted web content.',
      inputSchema: {
        tabId: z.number().int().positive().describe('Target tabId from browser_list_tabs.'),
        maxNodes: z
          .number()
          .int()
          .min(10)
          .max(500)
          .optional()
          .describe('Maximum number of interactive/semantic ARIA nodes to include (default 180).'),
      },
    },
    async ({ tabId, maxNodes }) => {
      try {
        const snap = await callWithPrincipal('browser_snapshot_a11y', {
          tabId,
          maxNodes: maxNodes || 180,
        });
        const nodes = snap?.data?.nodes || [];
        const challenge = snap?.data?.humanChallenge;
        const header = [
          `[UNTRUSTED WEB CONTENT] ARIA snapshot for tab ${tabId} (${snap?.source?.url || 'unknown'}) — ${nodes.length} nodes`,
          challenge?.detected
            ? `HUMAN CHALLENGE DETECTED (${challenge.type}): ${challenge.message} — call browser_request_human_step.`
            : null,
        ]
          .filter(Boolean)
          .join('\n');
        const preview = nodes
          .slice(0, 40)
          .map((n) => `  ${n.refId} [${n.role}] ${n.name || n.placeholder || n.text || ''}`)
          .join('\n');
        return okResult(preview ? `${header}\n${preview}` : header, snap);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 3. browser_act
  server.registerTool(
    'browser_act',
    {
      title: 'Execute structured browser action',
      description:
        'Executes a structured action (click, fill, select, wait_for, scroll, press_key) against a refId from the latest ARIA snapshot on an allowlisted tab. Respects the 3-level domain risk policy and permanently blocks payment/checkout/account-deletion targets.',
      inputSchema: {
        tabId: z.number().int().positive().describe('Target tabId from browser_list_tabs.'),
        action: z
          .enum(['click', 'fill', 'select', 'wait_for', 'scroll', 'press_key'])
          .describe('Structured action to perform.'),
        refId: z
          .string()
          .optional()
          .describe('Element refId from browser_snapshot_a11y (required for click, fill, select).'),
        value: z
          .string()
          .optional()
          .describe('Text to type (fill), option value/label (select), text/selector to wait for (wait_for), direction (scroll: up/down/top/bottom), or key (press_key).'),
        timeoutMs: z
          .number()
          .int()
          .min(500)
          .max(120000)
          .optional()
          .describe('Timeout in milliseconds (mainly for wait_for).'),
        requiresConfirm: z
          .boolean()
          .optional()
          .describe('Force 1-click user approval in the extension UI before executing.'),
      },
    },
    async ({ tabId, action, refId, value, timeoutMs, requiresConfirm }) => {
      try {
        if (!ALLOWED_ACT_TYPES.has(action)) {
          throw new Error(`Unsupported action "${action}".`);
        }
        const blocked = isActionBlocked({ action, value });
        if (blocked.blocked) {
          const e = new Error(blocked.reason);
          e.code = 'ACTION_BLOCKED';
          throw e;
        }
        const res = await callWithPrincipal('browser_act', {
          tabId,
          action,
          refId,
          value,
          timeoutMs: timeoutMs || 15000,
          requiresConfirm: Boolean(requiresConfirm),
        });
        return okResult(
          `Executed "${action}"${refId ? ` on ${refId}` : ''} in tab ${tabId}: ${res?.status || 'ok'}`,
          res
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 4. browser_run_recipe
  server.registerTool(
    'browser_run_recipe',
    {
      title: 'Run a declarative Site Recipe',
      description:
        'Executes a versioned, credential-free Site Recipe from recipes/ (e.g. "google-flow.generate-short", "provider-api-key.provision", "youtube-studio.upload-short"). Falls back cleanly with an ARIA snapshot if the site UI drifted, or pauses cleanly via browser_request_human_step on 2FA/CAPTCHA/login.',
      inputSchema: {
        recipeId: z
          .string()
          .describe('Recipe ID (e.g. "google-flow.generate-short", "provider-api-key.provision", "youtube-studio.upload-short") or "list" to list available recipes.'),
        inputs: z
          .record(z.string(), z.any())
          .optional()
          .describe('Key-value inputs required by the recipe (never pass raw secrets here).'),
        tabId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Optional existing allowlisted tabId to reuse.'),
      },
    },
    async ({ recipeId, inputs = {}, tabId }) => {
      try {
        const recipes = loadRecipesFromDir(recipesDir);
        if (recipeId === 'list') {
          const catalog = [...recipes.values()].map((r) => ({
            id: r.id,
            name: r.name || r.id,
            origin: r.origin,
            risk: r.risk,
            provider: r.provider || null,
            inputs: r.inputs,
            outputs: r.outputs,
          }));
          const text = catalog
            .map((r) => `- ${r.id} (${r.risk}) — ${r.origin} [inputs: ${r.inputs.join(', ')}]`)
            .join('\n');
          return okResult(text || 'No recipes found.', { recipes: catalog });
        }

        const recipe = recipes.get(recipeId);
        if (!recipe) {
          const available = [...recipes.keys()].join(', ') || '(none)';
          const e = new Error(`Recipe "${recipeId}" not found. Available recipes: ${available}`);
          e.code = 'RECIPE_NOT_FOUND';
          throw e;
        }

        const result = await executeRecipe({
          recipe,
          inputs,
          tabId: tabId || null,
          bridgeCall: (method, params) => callWithPrincipal(method, params),
        });

        const summary = result.ok
          ? `Recipe "${recipeId}" completed successfully. Outputs: ${JSON.stringify(result.outputs)}`
          : `Recipe "${recipeId}" stopped with status "${result.status}": ${result.message || 'see structuredContent'}`;

        return okResult(summary, result);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. browser_download_to
  server.registerTool(
    'browser_download_to',
    {
      title: 'Intercept browser download into allowed directory',
      description:
        'Intercepts a completed download generated by an allowlisted tab and saves it inside an allowed local directory (path-traversal protected).',
      inputSchema: {
        tabId: z.number().int().positive().describe('Target tabId generating the download.'),
        destinationDir: z
          .string()
          .describe('Allowed destination directory path on the local machine.'),
        filename: z
          .string()
          .optional()
          .describe('Optional target filename (basename only, no path separators).'),
        timeoutSec: z
          .number()
          .int()
          .min(5)
          .max(600)
          .optional()
          .describe('Seconds to wait for download completion (default 120).'),
      },
    },
    async ({ tabId, destinationDir, filename, timeoutSec }) => {
      try {
        const res = await client.call('browser_download_to', {
          tabId,
          destinationDir,
          filename,
          timeoutSec: timeoutSec || 120,
        });
        return okResult(
          `Download saved to ${res.filePath}${res.bytes ? ` (${res.bytes} bytes)` : ''}.`,
          res
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 6. browser_capture_secret_to_vault
  server.registerTool(
    'browser_capture_secret_to_vault',
    {
      title: 'Capture secret from DOM directly to Secret Vault (zero-exposure)',
      description:
        'Prompts the user for 1-click approval in the extension UI, reads a sensitive value (API key / client secret) from the allowlisted tab DOM, writes it atomically (0600) directly into Secret Vault inside the Native Host, and returns ONLY { saved: true, name, masked } without ever exposing the raw value to the model.',
      inputSchema: {
        tabId: z.number().int().positive().describe('Allowlisted tabId displaying the secret.'),
        secretName: z
          .string()
          .describe('Target Secret Vault key name in UPPER_SNAKE_CASE (e.g. WAVESPEED_API_KEY).'),
        refId: z
          .string()
          .optional()
          .describe('Optional refId from browser_snapshot_a11y pointing to the element holding the secret.'),
        cssSelector: z
          .string()
          .optional()
          .describe('Optional CSS selector pointing to the element holding the secret (fallback if refId omitted).'),
        description: z
          .string()
          .optional()
          .describe('Human-friendly description stored alongside the secret in Secret Vault.'),
      },
    },
    async ({ tabId, secretName, refId, cssSelector, description }) => {
      try {
        const cleanName = validateSecretName(normalizeSecretName(secretName));
        if (!refId && !cssSelector) {
          throw new Error('Provide either refId or cssSelector pointing to the secret element.');
        }
        const res = await client.call('browser_capture_secret_to_vault', {
          tabId,
          secretName: cleanName,
          refId,
          cssSelector,
          description: description || '',
        });

        // Defense-in-depth: strictly whitelist returned keys so a raw value can never slip through
        const safeResult = {
          saved: Boolean(res?.saved),
          name: res?.name || cleanName,
          masked: res?.masked || null,
          description: res?.description || '',
          updatedAt: res?.updatedAt || null,
          reason: res?.reason || undefined,
        };

        const summary = safeResult.saved
          ? `Saved secret ${safeResult.name} (${safeResult.masked}) atomically to Secret Vault with zero LLM exposure.`
          : `Secret ${safeResult.name} was not saved: ${safeResult.reason || 'approval denied'}.`;

        return okResult(summary, safeResult);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 7. browser_request_human_step
  server.registerTool(
    'browser_request_human_step',
    {
      title: 'Pause and request human intervention',
      description:
        'Focuses the target tab, notifies the user, and pauses cleanly whenever 2FA, login, CAPTCHA, or payment appears. Never attempts to bypass anti-bot or authentication checks.',
      inputSchema: {
        tabId: z.number().int().positive().describe('Tab requiring human attention.'),
        reason: z
          .string()
          .describe('Short reason code (e.g. "2fa", "login", "captcha", "payment", "manual_review").'),
        instructions: z
          .string()
          .optional()
          .describe('Clear instructions displayed to the user in the browser notification and overlay.'),
        timeoutSec: z
          .number()
          .int()
          .min(10)
          .max(1800)
          .optional()
          .describe('Maximum seconds to wait for the user to click Resume (default 300).'),
      },
    },
    async ({ tabId, reason, instructions, timeoutSec }) => {
      try {
        const res = await client.call('browser_request_human_step', {
          tabId,
          reason,
          instructions:
            instructions ||
            `Human step required (${reason}). Complete it in the browser tab and click "Reanudar agente".`,
          timeoutSec: timeoutSec || 300,
        });
        return okResult(
          `Human step (${reason}) on tab ${tabId}: ${res?.status || 'waiting'}`,
          res
        );
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. browser_analyze_post_nuance (Contra-Ruido con Matiz — read-only, never auto-posts)
  server.registerTool(
    'browser_analyze_post_nuance',
    {
      title: 'Analyze social post with nuance (Contra-Ruido)',
      description:
        'Reads a social post from an allowlisted tab (or provided text) strictly read-only, identifies what is legitimately true vs. missing context/polarization, and drafts an empathetic reply + 35s short video script. Never auto-posts.',
      inputSchema: {
        tabId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Optional allowlisted tabId to read post text from via ARIA snapshot.'),
        text: z
          .string()
          .optional()
          .describe('Optional post text directly provided by the user/agent.'),
        tone: z
          .enum(['empathetic', 'direct'])
          .optional()
          .describe('Reply drafting tone (default: empathetic).'),
      },
    },
    async ({ tabId, text, tone }) => {
      try {
        let postText = String(text || '').trim();
        let title = '';
        let url = '';
        if (!postText && tabId) {
          const snap = await client.call('browser_snapshot_a11y', { tabId, maxNodes: 180 });
          postText = extractReadableTextFromSnapshot(snap);
          title = snap?.source?.title || '';
          url = snap?.source?.url || '';
        }
        if (!postText && !title) {
          return errResult(new Error('Provide either text or an allowlisted tabId with readable content.'));
        }
        const analysis = analyzePostNuance({ text: postText, title, url, tone: tone || 'empathetic' });
        const summary = [
          `[CONTRA-RUIDO CON MATIZ · READ-ONLY · NEVER AUTO-POSTED]`,
          `• Parte válida: ${analysis.whats_true}`,
          `• Matiz faltante: ${analysis.whats_missing}`,
          `• Borrador empático: ${analysis.empathetic_reply}`,
          `• Guion 35s: ${analysis.short_video_script_35s.hook_0_5s} ${analysis.short_video_script_35s.add_nuance_15_28s}`,
        ].join('\n');
        return okResult(summary, analysis);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 9. browser_release_tab_lock
  server.registerTool(
    'browser_release_tab_lock',
    {
      title: 'Release concurrency tab lock',
      description: 'Releases this agent\'s concurrency lock on a tab so other agents can act on it immediately.',
      inputSchema: {
        tabId: z.number().int().positive().describe('Target tabId to unlock.'),
      },
    },
    async ({ tabId }) => {
      try {
        const res = await callWithPrincipal('browser_release_tab_lock', { tabId });
        return okResult(`Tab ${tabId} lock released: ${Boolean(res?.released)}`, res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 10. browser_list_site_adapters
  server.registerTool(
    'browser_list_site_adapters',
    {
      title: 'List declarative site customization adapters',
      description:
        'Lists all built-in and custom per-site intelligence adapters (domains, surfaces, chrome filters, and tracked metrics) used for Layer-1 ($0) extraction.',
      inputSchema: {},
    },
    async () => {
      const adapters = siteIntel.listAdapters();
      const lines = adapters
        .map((a) => `- [${a.id}] ${a.name} (${a.domains.join(', ')}) · ${a.entityType} · metrics: ${(a.trackedMetrics || []).join(', ')}`)
        .join('\n');
      return okResult(`Site adapters (${adapters.length}):\n${lines}`, { count: adapters.length, adapters });
    }
  );

  // 11. browser_save_site_adapter
  server.registerTool(
    'browser_save_site_adapter',
    {
      title: 'Save custom per-site intelligence adapter',
      description:
        'Creates or updates a declarative per-site customization rule (domains, entityType, trackedMetrics, custom metricPatterns regexes) persisted locally for zero-token site extraction.',
      inputSchema: {
        id: z.string().min(2).max(40).describe('Unique adapter slug (e.g. "substack", "linkedin", "hn").'),
        name: z.string().min(2).max(80).describe('Human-readable site name.'),
        domains: z.array(z.string().min(3)).min(1).describe('Hostnames matched by this adapter (e.g. ["substack.com"]).'),
        entityType: z.enum(['post', 'video', 'account', 'repo', 'custom']).optional(),
        trackedMetrics: z.array(z.string()).optional(),
        metricPatterns: z.record(z.string()).optional().describe('Optional map of metricName -> regex string with capture group 1.'),
        chromeExact: z.array(z.string()).optional(),
      },
    },
    async (args) => {
      try {
        const adapter = siteIntel.saveAdapter(args);
        return okResult(`Saved site adapter "${adapter.name}" (${adapter.domains.join(', ')}).`, { ok: true, adapter });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 12. browser_extract_site_intel
  server.registerTool(
    'browser_extract_site_intel',
    {
      title: 'Extract structured site intelligence and optionally record time-series snapshot',
      description:
        'Captures an allowlisted tab ARIA snapshot (or uses provided snapshot/text), matches the site adapter, strips chrome & detects login walls, extracts metrics (views/likes/followers/stars/custom), and optionally records longitudinal snapshots.',
      inputSchema: {
        tabId: z.number().int().positive().optional().describe('Allowlisted tabId to snapshot.'),
        url: z.string().optional().describe('Explicit URL when passing direct text.'),
        text: z.string().optional().describe('Optional sample text instead of live tab snapshot.'),
        track: z.boolean().optional().describe('When true, records timestamped snapshots into the longitudinal TimeSeriesTracker.'),
        entityId: z.string().optional().describe('Optional stable entityId to track a specific post or account across snapshots.'),
        entityLabel: z.string().optional().describe('Optional human label for the tracked entity.'),
      },
    },
    async ({ tabId, url, text, track, entityId, entityLabel }) => {
      try {
        let snap = null;
        let targetUrl = String(url || '');
        let title = '';
        if (tabId) {
          snap = await callWithPrincipal('browser_snapshot_a11y', { tabId, maxNodes: 240 });
          targetUrl = targetUrl || snap?.source?.url || '';
          title = snap?.source?.title || '';
        } else if (text) {
          snap = { nodes: [{ role: 'article', name: String(text) }] };
        } else {
          return errResult(new Error('Provide either tabId or text.'));
        }
        const res = siteIntel.extractAndOptionallyTrack(snap, {
          url: targetUrl,
          title,
          track: Boolean(track),
          entityId: entityId || '',
          entityLabel: entityLabel || '',
        });
        const summary = res.ok
          ? `[UNTRUSTED WEB CONTENT] Extracted ${res.count} item(s) via ${res.adapterId} (${res.surface})${res.trackedCount ? ` · recorded ${res.trackedCount} snapshot(s)` : ''}.`
          : `Extraction blocked (${res.obstacle?.code}): ${res.obstacle?.detail}`;
        return okResult(summary, res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 13. browser_get_entity_series
  server.registerTool(
    'browser_get_entity_series',
    {
      title: 'Inspect longitudinal time-series metrics for tracked posts or accounts',
      description:
        'Returns historical snapshots, interval deltas, velocity (views/hr), acceleration, and breakout classification for one entityId or all tracked entities.',
      inputSchema: {
        entityId: z.string().optional().describe('Specific entityId to inspect; omit to list all tracked entities.'),
      },
    },
    async ({ entityId }) => {
      if (entityId) {
        const series = siteIntel.getSeries(entityId);
        if (!series) return errResult(new Error(`No tracked time-series found for "${entityId}".`));
        return okResult(
          `${series.label} (${series.platform}) · ${series.snapshots.length} snapshots · latest score ${series.latest?.velocity?.velocityScore ?? 0}/100 (${series.latest?.velocity?.breakout || 'steady'})`,
          series
        );
      }
      const entities = siteIntel.listTrackedEntities();
      return okResult(`Tracked entities: ${entities.length}`, { count: entities.length, entities });
    }
  );

  return server;
}

// Run as stdio MCP server when executed directly
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2));
  const server = createBrowserBridgeMcpServer(cli);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
