export const NATIVE_HOST_NAME = 'com.agentmine.browser_bridge';

export const RISK_LEVELS = Object.freeze({
  AUTONOMOUS: 'autonomous',
  CONFIRM: 'confirm',
  BLOCKED: 'blocked',
});

export const BLOCKED_HOSTS = [
  /(^|\.)checkout\.stripe\.com$/i,
  /(^|\.)billing\.stripe\.com$/i,
  /(^|\.)pay\.google\.com$/i,
  /(^|\.)payments\.google\.com$/i,
  /(^|\.)paypal\.com$/i,
  /(^|\.)paypal\.me$/i,
  /(^|\.)venmo\.com$/i,
  /(^|\.)wise\.com$/i,
  /(^|\.)revolut\.com$/i,
  /(^|\.)coinbase\.com$/i,
  /(^|\.)binance\.com$/i,
  /(^|\.)kraken\.com$/i,
  /(^|\.)chase\.com$/i,
  /(^|\.)bankofamerica\.com$/i,
  /(^|\.)wellsfargo\.com$/i,
  /(^|\.)citibank\.com$/i,
  /(^|\.)bbva\.[a-z.]+$/i,
  /(^|\.)santander\.[a-z.]+$/i,
  /(^|\.)hsbc\.[a-z.]+$/i,
  /(^|\.)bancolombia\.com$/i,
  /(^|\.)nu\.com\.co$/i,
  /(^|\.)nubank\.com\.br$/i,
  /(^|\.)onlinebanking\./i,
];

export const BLOCKED_URL_PATHS = [
  /\/(checkout|pay|payment|payments|billing\/pay|purchase|wire-transfer|transfer-funds|send-money)\b/i,
  /\/(delete-account|close-account|deactivate-account|terminate-account|account\/delete)\b/i,
];

export const BLOCKED_ACTION_TEXT_RE =
  /\b(pay\s*now|place\s*order|confirm\s*payment|complete\s*purchase|submit\s*payment|wire\s*transfer|send\s*money|transfer\s*funds|delete\s*(my\s*)?account|permanently\s*delete\s*account|close\s*(my\s*)?account|deactivate\s*account|checkout\s*now)\b/i;

export const CONFIRM_ACTION_TEXT_RE =
  /\b(publish|publicar|post(\s*now)?|postear|tweet|twittear|reply|responder|repost|retweet|send(\s*now)?|enviar|schedule\s*(video|short|post)?|programar|create\s*(new\s*)?api\s*key|generate\s*(new\s*)?(api\s*)?key|rotate\s*key|revoke\s*key|oauth|authorize\s*app|grant\s*access|save\s*permissions|delete\s*key)\b/i;

export function parseUrlSafe(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const withScheme = rawUrl.includes('://') ? rawUrl : `https://${rawUrl}`;
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

export function normalizeDomainKey(urlOrHost) {
  const parsed = parseUrlSafe(urlOrHost);
  if (!parsed) return null;
  return parsed.hostname.toLowerCase();
}

export function isOriginBlocked(rawUrl) {
  const parsed = parseUrlSafe(rawUrl);
  if (!parsed) {
    return { blocked: true, reason: 'Solo orígenes http/https son compatibles.' };
  }
  const host = parsed.hostname.toLowerCase();
  for (const re of BLOCKED_HOSTS) {
    if (re.test(host)) {
      return {
        blocked: true,
        reason: `Dominio "${host}" bloqueado permanentemente por política de pagos/banca.`,
      };
    }
  }
  const pathAndQuery = `${parsed.pathname}${parsed.search}`;
  for (const re of BLOCKED_URL_PATHS) {
    if (re.test(pathAndQuery)) {
      return {
        blocked: true,
        reason: `Ruta "${parsed.pathname}" bloqueada permanentemente (checkout/pagos/borrado de cuenta).`,
      };
    }
  }
  return { blocked: false, reason: null };
}

export function evaluateDomainPolicy(rawUrl, allowlist = {}) {
  const parsed = parseUrlSafe(rawUrl);
  if (!parsed) {
    return {
      allowed: false,
      hardBlocked: true,
      level: RISK_LEVELS.BLOCKED,
      origin: null,
      hostname: null,
      reason: 'URL no elegible (chrome://, about:, etc.).',
    };
  }

  const hardBlock = isOriginBlocked(rawUrl);
  if (hardBlock.blocked) {
    return {
      allowed: false,
      hardBlocked: true,
      level: RISK_LEVELS.BLOCKED,
      origin: parsed.origin,
      hostname: parsed.hostname.toLowerCase(),
      reason: hardBlock.reason,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const entry = allowlist[host];
  if (!entry || !entry.enabled) {
    return {
      allowed: false,
      hardBlocked: false,
      level: RISK_LEVELS.BLOCKED,
      origin: parsed.origin,
      hostname: host,
      reason: `Domain "${host}" is not enabled yet. Click "Approve Ultra Domains" in the app or enable it in the Browser Bridge popup.`,
    };
  }

  const level = Object.values(RISK_LEVELS).includes(entry.level)
    ? entry.level
    : RISK_LEVELS.CONFIRM;

  if (level === RISK_LEVELS.BLOCKED) {
    return {
      allowed: false,
      hardBlocked: false,
      level: RISK_LEVELS.BLOCKED,
      origin: parsed.origin,
      hostname: host,
      reason: `Dominio "${host}" configurado como Bloqueado (rojo).`,
    };
  }

  return {
    allowed: true,
    hardBlocked: false,
    level,
    origin: parsed.origin,
    hostname: host,
    reason: null,
  };
}

export function maskSecret(value) {
  const str = String(value ?? '');
  if (!str) return '';
  if (str.length <= 8) return '••••••••';
  return `${str.slice(0, 4)}••••${str.slice(-4)}`;
}
