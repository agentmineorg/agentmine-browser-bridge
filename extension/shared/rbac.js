export const CAPABILITIES = Object.freeze({
  LIST_TABS: 'list_tabs',
  READ_SNAPSHOT: 'read_snapshot',
  ANALYZE_NUANCE: 'analyze_nuance',
  SCROLL_NAV: 'scroll_nav',
  FILL_DRAFT: 'fill_draft',
  ACT_CLICK: 'act_click',
  PUBLISH: 'publish',
  DOWNLOAD: 'download',
  CAPTURE_SECRET: 'capture_secret',
  REQUEST_HUMAN_STEP: 'request_human_step',
  MANAGE_POLICIES: 'manage_policies',
  MANAGE_AGENTS: 'manage_agents',
  MANAGE_MEMBERS: 'manage_members',
});

export const AGENT_ROLES = Object.freeze({
  VIEWER: 'viewer',
  ANALYST: 'analyst',
  DRAFTER: 'drafter',
  OPERATOR: 'operator',
  PUBLISHER: 'publisher',
  ADMIN: 'admin',
  OWNER: 'owner',
});

export const MEMBER_ROLES = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  OPERATOR: 'operator',
  VIEWER: 'viewer',
});

export const ROLE_CAPABILITIES = Object.freeze({
  analyst: [
    CAPABILITIES.LIST_TABS,
    CAPABILITIES.READ_SNAPSHOT,
    CAPABILITIES.ANALYZE_NUANCE,
    CAPABILITIES.SCROLL_NAV,
  ],
  viewer: [
    CAPABILITIES.LIST_TABS,
    CAPABILITIES.READ_SNAPSHOT,
    CAPABILITIES.ANALYZE_NUANCE,
    CAPABILITIES.SCROLL_NAV,
  ],
  drafter: [
    CAPABILITIES.LIST_TABS,
    CAPABILITIES.READ_SNAPSHOT,
    CAPABILITIES.ANALYZE_NUANCE,
    CAPABILITIES.SCROLL_NAV,
    CAPABILITIES.FILL_DRAFT,
    CAPABILITIES.REQUEST_HUMAN_STEP,
  ],
  operator: [
    CAPABILITIES.LIST_TABS,
    CAPABILITIES.READ_SNAPSHOT,
    CAPABILITIES.ANALYZE_NUANCE,
    CAPABILITIES.SCROLL_NAV,
    CAPABILITIES.FILL_DRAFT,
    CAPABILITIES.ACT_CLICK,
    CAPABILITIES.DOWNLOAD,
    CAPABILITIES.REQUEST_HUMAN_STEP,
  ],
  publisher: [
    CAPABILITIES.LIST_TABS,
    CAPABILITIES.READ_SNAPSHOT,
    CAPABILITIES.ANALYZE_NUANCE,
    CAPABILITIES.SCROLL_NAV,
    CAPABILITIES.FILL_DRAFT,
    CAPABILITIES.ACT_CLICK,
    CAPABILITIES.PUBLISH,
    CAPABILITIES.DOWNLOAD,
    CAPABILITIES.REQUEST_HUMAN_STEP,
  ],
  admin: Object.values(CAPABILITIES),
  owner: Object.values(CAPABILITIES),
});

export const PUBLISH_OR_SENSITIVE_TEXT_RE =
  /\b(publish|publicar|post(\s*now)?|postear|tweet|twittear|reply|responder|repost|retweet|send(\s*now)?|enviar|schedule\s*(video|short|post)?|programar|create\s*(new\s*)?api\s*key|generate\s*(new\s*)?(api\s*)?key|rotate\s*key|revoke\s*key|oauth|authorize\s*app|grant\s*access|save\s*permissions|delete\s*key)\b/i;

export function normalizePrincipal(raw = null) {
  if (!raw || typeof raw !== 'object') {
    return {
      agentId: 'local-mcp',
      name: 'Local MCP Agent',
      role: AGENT_ROLES.ADMIN,
      capabilities: null,
      allowedDomains: null,
      source: 'local_mcp',
    };
  }
  const role = Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES, String(raw.role || '').toLowerCase())
    ? String(raw.role).toLowerCase()
    : AGENT_ROLES.ANALYST;

  const customCaps = Array.isArray(raw.capabilities) && raw.capabilities.length > 0
    ? raw.capabilities.filter((c) => Object.values(CAPABILITIES).includes(c))
    : null;

  const allowedDomains = Array.isArray(raw.allowedDomains) && raw.allowedDomains.length > 0
    ? raw.allowedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
    : null;

  return {
    agentId: String(raw.agentId || raw.id || 'unknown-agent').slice(0, 80),
    name: String(raw.name || raw.agentId || 'Agent').slice(0, 80),
    role,
    capabilities: customCaps,
    allowedDomains,
    source: String(raw.source || 'external'),
  };
}

export function getEffectiveCapabilities(principal) {
  const p = normalizePrincipal(principal);
  if (p.capabilities && p.capabilities.length > 0) {
    return new Set(p.capabilities);
  }
  return new Set(ROLE_CAPABILITIES[p.role] || ROLE_CAPABILITIES.analyst);
}

export function requiredCapabilityForRpc(method, params = {}, targetLabel = '') {
  switch (method) {
    case 'browser_list_tabs':
    case 'browser_release_tab_lock':
      return CAPABILITIES.LIST_TABS;
    case 'browser_ensure_tab':
    case 'browser_snapshot_a11y':
    case 'browser_wait_for_media':
      return CAPABILITIES.READ_SNAPSHOT;
    case 'browser_analyze_post_nuance':
      return CAPABILITIES.ANALYZE_NUANCE;
    case 'browser_download_to':
    case 'browser_upload_tab_media':
      return CAPABILITIES.DOWNLOAD;
    case 'browser_attach_file':
      return CAPABILITIES.FILL_DRAFT;
    case 'browser_capture_secret_to_vault':
      return CAPABILITIES.CAPTURE_SECRET;
    case 'browser_request_human_step':
      return CAPABILITIES.REQUEST_HUMAN_STEP;
    case 'browser_confirm_action':
      return CAPABILITIES.ACT_CLICK;
    case 'browser_act': {
      const action = String(params?.action || '').toLowerCase();
      if (action === 'scroll' || action === 'wait_for') return CAPABILITIES.SCROLL_NAV;
      if (action === 'fill' || action === 'select') return CAPABILITIES.FILL_DRAFT;
      if (action === 'click' || action === 'press_key') {
        const label = String(targetLabel || params?.targetLabel || '');
        if (label && PUBLISH_OR_SENSITIVE_TEXT_RE.test(label)) {
          return CAPABILITIES.PUBLISH;
        }
        return CAPABILITIES.ACT_CLICK;
      }
      return CAPABILITIES.ACT_CLICK;
    }
    default:
      return CAPABILITIES.ACT_CLICK;
  }
}

export function isDomainAllowedForPrincipal(hostname, principal) {
  const p = normalizePrincipal(principal);
  if (!p.allowedDomains || p.allowedDomains.length === 0) return true;
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  return p.allowedDomains.some((pattern) => {
    if (pattern === '*') return true;
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(2);
      return host === suffix || host.endsWith(`.${suffix}`);
    }
    return host === pattern || host.endsWith(`.${pattern}`);
  });
}

export function authorizePrincipalAction({ principal, method, params = {}, hostname = '', targetLabel = '' }) {
  const p = normalizePrincipal(principal);
  const required = requiredCapabilityForRpc(method, params, targetLabel);
  const caps = getEffectiveCapabilities(p);

  if (!caps.has(required)) {
    return {
      allowed: false,
      code: 'RBAC_CAPABILITY_DENIED',
      requiredCapability: required,
      principal: p,
      reason: `Agent "${p.name}" (role: ${p.role}) does not have permission "${required}" to run "${method}".`,
    };
  }

  if (hostname && !isDomainAllowedForPrincipal(hostname, p)) {
    return {
      allowed: false,
      code: 'RBAC_DOMAIN_DENIED',
      requiredCapability: required,
      principal: p,
      reason: `Agent "${p.name}" (role: ${p.role}) is not authorized on domain "${hostname}".`,
    };
  }

  return {
    allowed: true,
    code: null,
    requiredCapability: required,
    principal: p,
    reason: null,
  };
}

export function isMutatingRpc(method, params = {}) {
  if (method === 'browser_capture_secret_to_vault' || method === 'browser_request_human_step') {
    return true;
  }
  if (method === 'browser_act') {
    const action = String(params?.action || '').toLowerCase();
    return ['click', 'fill', 'select', 'press_key'].includes(action);
  }
  return false;
}
