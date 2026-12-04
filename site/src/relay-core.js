import {
  AGENT_ROLES,
  CAPABILITIES,
  MEMBER_ROLES,
  ROLE_CAPABILITIES,
  authorizePrincipalAction,
  getEffectiveCapabilities,
  normalizePrincipal,
} from '../../extension/shared/rbac.js';
import {
  BLOCKED_ACTION_TEXT_RE,
  RISK_LEVELS,
  isOriginBlocked,
  normalizeDomainKey,
} from '../../extension/shared/policy.js';
import { analyzeLocalPostNuance } from '../../extension/shared/nuance.js';

export {
  AGENT_ROLES,
  CAPABILITIES,
  MEMBER_ROLES,
  ROLE_CAPABILITIES,
  RISK_LEVELS,
  BLOCKED_ACTION_TEXT_RE,
  authorizePrincipalAction,
  getEffectiveCapabilities,
  normalizePrincipal,
  isOriginBlocked,
  normalizeDomainKey,
  analyzeLocalPostNuance,
};

export const TOKEN_KINDS = Object.freeze({
  USER: 'usr',
  AGENT: 'agt',
  EXTENSION: 'ext',
});

export function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateWorkspaceId() {
  return `ws_${randomHex(6)}`;
}

export function generateScopedToken(kind, workspaceId) {
  if (!Object.values(TOKEN_KINDS).includes(kind)) {
    throw new Error(`Invalid token kind: ${kind}`);
  }
  const cleanWs = String(workspaceId || '').trim();
  if (!/^ws_[a-f0-9]{8,32}$/i.test(cleanWs)) {
    throw new Error(`Invalid workspace ID: ${workspaceId}`);
  }
  return `abb_${kind}_${cleanWs}_${randomHex(20)}`;
}

export function parseScopedToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const token = rawToken.replace(/^Bearer\s+/i, '').trim();
  const match = /^abb_(usr|agt|ext)_(ws_[a-f0-9]{8,32})_([a-f0-9]{24,80})$/i.exec(token);
  if (!match) return null;
  return {
    raw: token,
    kind: match[1].toLowerCase(),
    workspaceId: match[2].toLowerCase(),
    prefix: `${token.slice(0, 18)}••••${token.slice(-4)}`,
  };
}

export async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const alt = request.headers.get('X-Bridge-Token') || request.headers.get('x-bridge-token') || '';
  if (alt.trim()) return alt.trim();
  const url = new URL(request.url);
  return (url.searchParams.get('token') || '').trim();
}

export const REMOTE_MCP_TOOLS = [
  {
    name: 'browser_list_browsers',
    description: 'Lists all Chrome/Brave browser instances currently connected to this workspace.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'browser_list_tabs',
    description: 'Lists open tabs restricted exclusively to allowlisted domains in a connected browser.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId (defaults to first connected browser).' },
        domainFilter: { type: 'string', description: 'Optional hostname substring filter (e.g. "x.com", "labs.google").' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'browser_snapshot_a11y',
    description: 'Extracts a compact semantic ARIA accessibility tree from an allowlisted tab with secret fields redacted.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer', description: 'Target tabId from browser_list_tabs.' },
        maxNodes: { type: 'integer', minimum: 10, maximum: 500, description: 'Max ARIA nodes (default 180).' },
      },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_act',
    description: 'Executes a structured action (click, fill, select, wait_for, scroll, press_key) subject to RBAC role, domain risk policy, tab locks, and hard safety blocks.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer', description: 'Target tabId.' },
        action: { type: 'string', enum: ['click', 'fill', 'select', 'wait_for', 'scroll', 'press_key'] },
        refId: { type: 'string', description: 'Element refId from browser_snapshot_a11y.' },
        value: { type: 'string', description: 'Text to type, option value, wait text, scroll direction, or key.' },
        timeoutMs: { type: 'integer', minimum: 500, maximum: 120000 },
        requiresConfirm: { type: 'boolean', description: 'Force 1-click human approval before executing.' },
      },
      required: ['tabId', 'action'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_analyze_post_nuance',
    description: 'Reads a social post strictly read-only, separates valid truth vs. missing nuance, and drafts an empathetic reply + 35s video script (never auto-posts).',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer', description: 'Optional allowlisted tabId to read via ARIA snapshot.' },
        text: { type: 'string', description: 'Optional post text provided directly.' },
        tone: { type: 'string', enum: ['empathetic', 'direct'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'browser_request_human_step',
    description: 'Focuses the tab, notifies the user, and pauses cleanly whenever 2FA, login, CAPTCHA, or payment appears.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer' },
        reason: { type: 'string' },
        instructions: { type: 'string' },
        timeoutSec: { type: 'integer', minimum: 10, maximum: 1800 },
      },
      required: ['tabId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_ensure_tab',
    description: 'Finds an existing allowlisted tab for a target URL/origin or opens one automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        url: { type: 'string', description: 'Target URL to reuse or open (must be allowlisted).' },
        origin: { type: 'string', description: 'Optional origin fallback.' },
        tabId: { type: 'integer', description: 'Optional preferred tabId to reuse.' },
        activate: { type: 'boolean', description: 'Whether to bring reused tab to foreground (default true).' },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_wait_for_media',
    description: 'Event-driven DOM MutationObserver watcher that resolves the exact millisecond a new rendered <video> appears in an allowlisted tab (zero network polling).',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer', description: 'Target allowlisted tabId.' },
        excludeUrls: { type: 'array', items: { type: 'string' }, description: 'Already-existing video URLs to ignore.' },
        excludeCardLabels: { type: 'array', items: { type: 'string' }, description: 'Already-existing Flow card aria-labels to ignore.' },
        autoOpenCard: { type: 'boolean', description: 'Automatically click a newly finished Flow card to mount <video>.' },
        timeoutMs: { type: 'integer', minimum: 2000, maximum: 280000 },
        progressUrl: { type: 'string', description: 'Optional HTTP/HTTPS webhook URL to receive live render percentage ticks (0-100).' },
        progressToken: { type: 'string', description: 'Optional Bearer token for authenticating progressUrl POSTs.' },
      },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_upload_tab_media',
    description: 'Captures the rendered video (<video> blob or authenticated URL) from an allowlisted tab and uploads the MP4 directly to a signed server uploadUrl.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer', description: 'Target allowlisted tabId.' },
        uploadUrl: { type: 'string', description: 'Destination HTTP/HTTPS upload endpoint URL.' },
        uploadToken: { type: 'string', description: 'Optional single-use Bearer upload token.' },
        mediaSelector: { type: 'string', description: 'Optional CSS selector for the target <video> element.' },
        targetMediaUrl: { type: 'string', description: 'Exact media URL emitted by browser_wait_for_media.' },
        excludeUrls: { type: 'array', items: { type: 'string' }, description: 'Older media URLs to skip.' },
        filename: { type: 'string', description: 'Optional filename hint (e.g. short.mp4).' },
        maxBytes: { type: 'integer', minimum: 1048576, maximum: 125829120 },
      },
      required: ['tabId', 'uploadUrl'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_release_tab_lock',
    description: 'Explicitly releases this agent\'s concurrency lock on a tab so another agent can immediately act on it.',
    inputSchema: {
      type: 'object',
      properties: {
        browserId: { type: 'string', description: 'Optional target browserId.' },
        tabId: { type: 'integer' },
      },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
];

export function extractTextFromSnapshot(snap) {
  const nodes = snap?.nodes || snap?.data?.nodes || [];
  const lines = [];
  const seen = new Set();
  for (const n of nodes) {
    const candidate = String(n?.name || n?.value || '').trim();
    if (!candidate || candidate === '[REDACTED_SECRET_FIELD]' || candidate.length < 4) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(candidate);
    if (lines.length >= 24) break;
  }
  return lines.join('\n');
}

export async function handleMcpJsonRpc(payload, { principal, workspaceId, dispatchTool }) {
  if (!payload || typeof payload !== 'object' || payload.jsonrpc !== '2.0') {
    return {
      status: 400,
      body: {
        jsonrpc: '2.0',
        id: payload?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      },
    };
  }

  const { id, method, params = {} } = payload;

  if (method === 'notifications/initialized') {
    return { status: 202, body: null };
  }

  if (method === 'ping') {
    return { status: 200, body: { jsonrpc: '2.0', id, result: {} } };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: 'agentmine-browser-bridge-cloud',
            version: '1.0.0',
          },
          instructions: `Connected to workspace ${workspaceId} as "${principal.name}" (role: ${principal.role}). All browser actions enforce workspace RBAC, domain allowlists, tab locks, and hard safety blocks.`,
        },
      },
    };
  }

  if (method === 'tools/list') {
    const caps = getEffectiveCapabilities(principal);
    const filtered = REMOTE_MCP_TOOLS.filter((tool) => {
      if (tool.name === 'browser_list_browsers' || tool.name === 'browser_release_tab_lock') return true;
      if (tool.name === 'browser_list_tabs') return caps.has(CAPABILITIES.LIST_TABS);
      if (tool.name === 'browser_ensure_tab') return caps.has(CAPABILITIES.READ_SNAPSHOT);
      if (tool.name === 'browser_snapshot_a11y') return caps.has(CAPABILITIES.READ_SNAPSHOT);
      if (tool.name === 'browser_wait_for_media') return caps.has(CAPABILITIES.READ_SNAPSHOT);
      if (tool.name === 'browser_upload_tab_media') return caps.has(CAPABILITIES.DOWNLOAD);
      if (tool.name === 'browser_analyze_post_nuance') return caps.has(CAPABILITIES.ANALYZE_NUANCE);
      if (tool.name === 'browser_request_human_step') return caps.has(CAPABILITIES.REQUEST_HUMAN_STEP);
      if (tool.name === 'browser_act') {
        return (
          caps.has(CAPABILITIES.SCROLL_NAV) ||
          caps.has(CAPABILITIES.FILL_DRAFT) ||
          caps.has(CAPABILITIES.ACT_CLICK) ||
          caps.has(CAPABILITIES.PUBLISH)
        );
      }
      return false;
    });
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: { tools: filtered },
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '');
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    if (!toolName) {
      return {
        status: 400,
        body: { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing tool name.' } },
      };
    }
    try {
      const outcome = await dispatchTool(toolName, args);
      const summary =
        typeof outcome?.summary === 'string'
          ? outcome.summary
          : JSON.stringify(outcome?.data ?? outcome, null, 2);
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: summary }],
            structuredContent: outcome?.data ?? outcome,
            isError: Boolean(outcome?.isError),
          },
        },
      };
    } catch (err) {
      return {
        status: 200,
        body: {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: `[${err?.code || 'ERROR'}] ${err?.message || String(err)}` }],
            structuredContent: {
              ok: false,
              code: err?.code || 'ERROR',
              error: err?.message || String(err),
            },
          },
        },
      };
    }
  }

  return {
    status: 404,
    body: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    },
  };
}
