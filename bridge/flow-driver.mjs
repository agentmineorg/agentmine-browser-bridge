import fs from 'node:fs';
import path from 'node:path';
import { BridgeIpcClient } from './ipc-client.mjs';
import { createFlowRecipeHealer } from './flow-recipe-healer.mjs';

export const DEFAULT_CLOUD_RELAY_ORIGIN = 'https://bridge.agentmine.org';
export const DEFAULT_FLOW_URL = 'https://flow.google.com/';
export const FLOW_DOMAINS = ['flow.google.com', 'labs.google'];
export const GOOGLE_AI_ULTRA_DOMAINS = [
  'flow.google.com',
  'labs.google',
  'aistudio.google.com',
  'one.google.com',
  'developers.google.com',
  'gemini.google.com',
  'notebooklm.google.com',
  'docs.google.com',
  'jules.google.com',
];

const flowBrowserLocks = new Map();

/**
 * Process-wide FIFO mutex per connected Flow browser/workspace so concurrent jobs
 * never drive the same Chrome tab simultaneously or mix up downloaded clips.
 */
export async function withFlowBrowserLock(lockKey, fn, onWait = null) {
  const key = String(lockKey || 'default').trim() || 'default';
  const prevTail = flowBrowserLocks.get(key) || null;
  let releaseSelf;
  const selfDone = new Promise((resolve) => {
    releaseSelf = resolve;
  });
  const nextTail = prevTail ? prevTail.then(() => selfDone, () => selfDone) : selfDone;
  flowBrowserLocks.set(key, nextTail);

  try {
    if (prevTail) {
      if (typeof onWait === 'function') {
        try {
          onWait();
        } catch {
          // non-fatal
        }
      }
      await prevTail.catch(() => {});
    }
    return await fn();
  } finally {
    releaseSelf();
    if (flowBrowserLocks.get(key) === nextTail) {
      flowBrowserLocks.delete(key);
    }
  }
}

export function parseRelayToken(rawToken) {
  const clean = String(rawToken || '').replace(/^Bearer\s+/i, '').trim();
  const match = /^abb_(usr|agt)_(ws_[a-f0-9]{8,32})_([a-f0-9]{24,80})$/i.exec(clean);
  if (!match) return null;
  return {
    raw: clean,
    kind: match[1].toLowerCase(),
    workspaceId: match[2].toLowerCase(),
  };
}

export function matchSnapshotNode(nodes = [], { role, hints = [], excludeHints = [], skipDisabled = false } = {}) {
  const wantRole = role ? String(role).toLowerCase() : null;
  const roleAliases = {
    textbox: ['textbox', 'searchbox', 'textarea', 'input'],
    button: ['button', 'menuitem', 'tab', 'option'],
    combobox: ['combobox', 'listbox', 'select'],
    radio: ['radio', 'menuitemradio', 'button', 'tab'],
  };
  const acceptable = wantRole ? roleAliases[wantRole] || [wantRole] : null;
  const cleanExcludes = excludeHints.map((h) => String(h || '').toLowerCase().trim()).filter(Boolean);

  const candidates = (nodes || []).filter((n) => {
    if (!n || !n.refId) return false;
    if (skipDisabled && n.disabled) return false;
    if (acceptable && !acceptable.includes(String(n.role || '').toLowerCase())) return false;
    if (cleanExcludes.length > 0) {
      const hay = [n.name, n.label, n.placeholder, n.text].filter(Boolean).join(' ').toLowerCase();
      if (cleanExcludes.some((ex) => hay.includes(ex))) return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;

  const cleanHints = hints.map((h) => String(h || '').toLowerCase().trim()).filter(Boolean);
  if (cleanHints.length === 0) return candidates[0];

  for (const hint of cleanHints) {
    const exact = candidates.find((n) =>
      [n.name, n.label, n.placeholder, n.text]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().trim() === hint)
    );
    if (exact) return exact;
  }
  for (const hint of cleanHints) {
    const partial = candidates.find((n) =>
      [n.name, n.label, n.placeholder, n.text]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(hint)
    );
    if (partial) return partial;
  }
  return null;
}

export function findFlowPromptNode(nodes = [], hints = []) {
  const nonSearchTextboxes = (nodes || []).filter((n) => {
    if (!n || !n.refId || n.disabled) return false;
    const role = String(n.role || '').toLowerCase();
    if (!['textbox', 'textarea', 'input'].includes(role)) return false;
    const hay = [n.name, n.label, n.placeholder, n.text].filter(Boolean).join(' ').toLowerCase();
    if (/\bsearch\b|\bbuscar\b|filter|filtrar|editable text|texto editable|editar este video|edit this video/.test(hay)) {
      return false;
    }
    return true;
  });
  if (nonSearchTextboxes.length === 0) return null;
  const hinted = matchSnapshotNode(nonSearchTextboxes, { hints });
  return hinted || nonSearchTextboxes[nonSearchTextboxes.length - 1];
}

export function listFlowMediaCards(nodes = []) {
  const cards = [];
  const seen = new Set();
  for (let i = 0; i < (nodes || []).length - 1; i += 1) {
    const a = nodes[i];
    const b = nodes[i + 1];
    if (!a || !b) continue;
    const nameA = String(a.name || '').trim();
    const nameB = String(b.name || '').trim();
    const isMediaGroup =
      String(a.role || '').toLowerCase() === 'group' &&
      String(b.role || '').toLowerCase() === 'button' &&
      Boolean(nameA) &&
      !/\b\d{1,3}%/.test(nameA) &&
      !/^(home|página principal|pagina principal|search|buscar|more options|más opciones|settings|configuración|start generation|iniciar generación|add media|add ingredients)/i.test(
        nameA
      ) &&
      (nameA === nameB || /^(download|descargar|reuse|volver a usar|delete|enviar lote a la papelera)/i.test(nameB));
    if (isMediaGroup) {
      const key = nameA.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cards.push({ refId: b.refId, groupRefId: a.refId, name: nameA });
      }
    }
  }
  return cards;
}

export function parseCreditsFromNodes(nodes = []) {
  const candidates = [];
  for (const n of nodes || []) {
    const text = [n?.name, n?.text, n?.label].filter(Boolean).join(' ').trim();
    if (!text) continue;
    const role = String(n?.role || '').toLowerCase();
    const isMusicContext = /\b(music|m[uú]sica|lyria|audio\s*credits?)\b/i.test(text);
    if (isMusicContext) continue;
    const isBalanceContext = /cuenta|saldo|balance|disponible|remaining|ultra|pro|plan|membres|de google flow|ai credits|cr[eé]ditos de ia|monthly/i.test(text);
    const match = /(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d[\d,.]*)\s*(?:(?:google\s+)?(?:flow|ai|video|image)\s+){0,3}(credits?|cr[eé]ditos?|pts?|points?|puntos?)/i.exec(text)
      || /(credits?|cr[eé]ditos?)\s*[:·-]?\s*(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d[\d,.]*)/i.exec(text);
    if (match) {
      const rawNum = /^\d/.test(match[1]) ? match[1] : match[2];
      const value = Number(String(rawNum).replace(/[.,\u00a0\u202f ]/g, ''));
      if (Number.isFinite(value)) {
        // Ignore small per-clip generation cost chips (e.g. "10 credits", "20 créditos", "60 credits") when not in an explicit account balance context
        if (!isBalanceContext && value <= 60) continue;
        if (!isBalanceContext && (role === 'button' || role === 'link') && value <= 100) continue;
        candidates.push({ credits: value, rawText: text, refId: n.refId || null, score: isBalanceContext ? 10 : value >= 200 ? 6 : 2 });
      }
    }
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || b.credits - a.credits);
    const top = candidates[0];
    return { credits: top.credits, rawText: top.rawText, refId: top.refId };
  }
  return { credits: null, rawText: '', refId: null };
}

export function parseFlowMusicCreditsFromNodes(nodes = []) {
  const candidates = [];
  for (const n of nodes || []) {
    const text = [n?.name, n?.text, n?.label].filter(Boolean).join(' ').trim();
    if (!text) continue;
    const isMusicContext = /\b(music|m[uú]sica|lyria|audio)\b/i.test(text);
    if (!isMusicContext) continue;
    const match = /(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d[\d,.]*)\s*(?:(?:google\s+)?(?:flow|music|m[uú]sica|lyria|audio|ai)\s+){0,4}(credits?|cr[eé]ditos?)/i.exec(text)
      || /(credits?|cr[eé]ditos?)\s*[:·-]?\s*(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d[\d,.]*)/i.exec(text);
    if (match) {
      const rawNum = /^\d/.test(match[1]) ? match[1] : match[2];
      const value = Number(String(rawNum).replace(/[.,\u00a0\u202f ]/g, ''));
      if (Number.isFinite(value) && value > 60) {
        candidates.push({ credits: value, rawText: text, refId: n.refId || null });
      }
    }
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.credits - a.credits);
    return candidates[0];
  }
  return { credits: null, rawText: '', refId: null };
}

export function parseAccountIdentityFromNodes(nodes = []) {
  for (const n of nodes || []) {
    const text = [n?.name, n?.text, n?.label].filter(Boolean).join(' ').trim();
    if (!text) continue;
    const emailMatch = /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/.exec(text);
    if (emailMatch) {
      const email = emailMatch[1].toLowerCase();
      const nameMatch = /Google\s+(?:Account|Cuenta)\s*[:·-]?\s*([^(<\n]+?)(?:\s*\(|$)/i.exec(text);
      return {
        email,
        displayName: nameMatch ? nameMatch[1].trim() : email.split('@')[0],
        rawText: text.slice(0, 120),
      };
    }
  }
  return { email: null, displayName: null, rawText: '' };
}

export function parseGoogleOnePlanFromNodes(nodes = []) {
  const fullText = (nodes || [])
    .map((n) => [n?.name, n?.text, n?.label].filter(Boolean).join(' ').trim())
    .filter(Boolean)
    .join('\n');

  let tier = null;
  let confidence = 'none';
  if (/google\s*ai\s*ultra[^\n]{0,30}20\s*x|ultra\s*20\s*x|\$100\s*(?:\/\s*mo|per\s*month|monthly)/i.test(fullText)) {
    tier = 'ultra_20x';
    confidence = 'high';
  } else if (/google\s*ai\s*ultra[^\n]{0,30}5\s*x|ultra\s*5\s*x|\$40\s*(?:\/\s*mo|per\s*month|monthly)/i.test(fullText)) {
    tier = 'ultra_5x';
    confidence = 'high';
  } else if (/google\s*ai\s*ultra\b/i.test(fullText)) {
    tier = 'ultra_5x';
    confidence = 'medium';
  } else if (/google\s*ai\s*pro\b|ai\s*premium/i.test(fullText)) {
    tier = 'ai_pro';
    confidence = 'high';
  }

  let storageUsedTb = null;
  let storageTotalTb = null;
  let storageRaw = '';
  const storageMatch = /(\d+(?:[.,]\d+)?)\s*(TB|GB|MB)\s*(?:of|de|\/)\s*(\d+(?:[.,]\d+)?)\s*(TB|GB)/i.exec(fullText);
  if (storageMatch) {
    const toTb = (numStr, unit) => {
      const v = Number(String(numStr).replace(',', '.'));
      if (!Number.isFinite(v)) return null;
      const u = unit.toUpperCase();
      if (u === 'TB') return Number(v.toFixed(3));
      if (u === 'GB') return Number((v / 1024).toFixed(3));
      if (u === 'MB') return Number((v / (1024 * 1024)).toFixed(4));
      return null;
    };
    storageUsedTb = toTb(storageMatch[1], storageMatch[2]);
    storageTotalTb = toTb(storageMatch[3], storageMatch[4]);
    storageRaw = storageMatch[0];
  }

  const identity = parseAccountIdentityFromNodes(nodes);
  return {
    tier,
    confidence,
    storageUsedTb,
    storageTotalTb,
    storageRaw,
    identity,
  };
}

const MONTH_MAP = Object.freeze({
  jan: 0, ene: 0, feb: 1, mar: 2, apr: 3, abr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dec: 11, dic: 11,
});

function parseLocalizedNumber(raw, suffix = '') {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  // Handle "71,031.29" or "71.031,29" or "71.03"
  let numStr = cleaned;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    numStr = cleaned.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    numStr = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    numStr = parts[parts.length - 1].length === 3 ? cleaned.replace(/,/g, '') : cleaned.replace(',', '.');
  }
  const base = Number(numStr);
  if (!Number.isFinite(base)) return null;
  const mult = /^k$/i.test(String(suffix || '').trim()) ? 1000 : 1;
  return Number((base * mult).toFixed(2));
}

function parseExpiryDateFromText(text) {
  // Matches "Fecha de vencimiento: 29 nov 2027" or "Expires: Nov 29, 2027" or "29 Nov 2027"
  const dmy = /(?:vencimiento|expir\w*)[^0-9a-zA-Z]{0,6}(\d{1,2})\s+([a-z]{3,9})\.?\s+(?:de\s+)?(\d{4})/i.exec(text);
  if (dmy) {
    const mon = MONTH_MAP[dmy[2].slice(0, 3).toLowerCase()];
    if (mon !== undefined) {
      const dt = new Date(Date.UTC(Number(dmy[3]), mon, Number(dmy[1]), 12, 0, 0));
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
  }
  const mdy = /(?:vencimiento|expir\w*)[^0-9a-zA-Z]{0,6}([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(text);
  if (mdy) {
    const mon = MONTH_MAP[mdy[1].slice(0, 3).toLowerCase()];
    if (mon !== undefined) {
      const dt = new Date(Date.UTC(Number(mdy[3]), mon, Number(mdy[2]), 12, 0, 0));
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
  }
  return null;
}

export function parseAiStudioBillingFromNodes(nodes = []) {
  let balanceUsd = null;
  let balanceAmount = null;
  let grantTotalAmount = null;
  let currency = 'USD';
  let balanceRaw = '';
  let prepaidAmount = null;
  let expiresAt = null;
  let claimPromptDetected = false;
  let claimRefId = null;
  let claimLabel = '';
  let detectedMonthlyGrantUsd = null;
  let hasDeveloperProgramCredit = false;

  for (const n of nodes || []) {
    const text = [n?.name, n?.text, n?.label].filter(Boolean).join(' ').trim();
    if (!text) continue;
    const role = String(n?.role || '').toLowerCase();

    if (/google\s*developer\s*program/i.test(text)) {
      hasDeveloperProgramCredit = true;
    }

    if (/claim\s*(?:your\s*)?(?:monthly\s*)?(?:api\s*)?credits?|redeem\s*(?:your\s*)?(?:monthly\s*)?credits?|reclama(?:r)?\s*(?:tus\s*)?cr[eé]ditos/i.test(text)) {
      claimPromptDetected = true;
      if (!claimRefId || role === 'button' || role === 'link') {
        claimRefId = n.refId || claimRefId;
        claimLabel = text.slice(0, 120);
      }
    }

    const grantMatch = /\$(10|40|100)(?:\.00)?\s*(?:\/\s*mo|per\s*month|monthly|al\s*mes)/i.exec(text);
    if (grantMatch) {
      detectedMonthlyGrantUsd = Number(grantMatch[1]);
    }

    const parsedExp = parseExpiryDateFromText(text);
    if (parsedExp && !expiresAt) {
      expiresAt = parsedExp;
    }

    // Exact "COP71,031.29 of COP126,539.00 disponible" or "$40.00 of $80.00 remaining"
    const ofMatch = /\b(USD|COP|EUR|MXN|GBP|CAD|BRL|\$)\s*([\d.,]+)\s*(?:of|de|\/)\s*(?:USD|COP|EUR|MXN|GBP|CAD|BRL|\$)?\s*([\d.,]+)/i.exec(text);
    if (ofMatch && /disponible|available|remaining|credit|cr[eé]dito/i.test(text)) {
      const cur = ofMatch[1] === '$' ? 'USD' : ofMatch[1].toUpperCase();
      const rem = parseLocalizedNumber(ofMatch[2]);
      const tot = parseLocalizedNumber(ofMatch[3]);
      if (rem !== null) {
        currency = cur;
        balanceAmount = rem;
        grantTotalAmount = tot;
        balanceRaw = text.slice(0, 140);
        if (cur === 'USD') balanceUsd = rem;
      }
      continue;
    }

    // Compact "COP 71.03 k créditos de Google Cloud aptos"
    const compactCloud = /\b(USD|COP|EUR|MXN|GBP|CAD|BRL)\s*([\d.,]+)\s*(k)?\s*(?:cr[eé]ditos?|credits?)/i.exec(text);
    if (compactCloud && /google\s*cloud|aptos|eligible|promotional/i.test(text) && balanceAmount === null) {
      const cur = compactCloud[1].toUpperCase();
      const val = parseLocalizedNumber(compactCloud[2], compactCloud[3] || '');
      if (val !== null) {
        currency = cur;
        balanceAmount = val;
        balanceRaw = text.slice(0, 140);
        if (cur === 'USD') balanceUsd = val;
      }
      continue;
    }

    // Standard USD balance "$80.00" or "$140.00"
    const isBalanceContext = /credit|cr[eé]dito|balance|remaining|available|saldo|disponible|promotional|grant/i.test(text);
    if (isBalanceContext) {
      for (const usdMatch of text.matchAll(/\$\s*(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)(?!\s*(?:\/\s*mo|per\s*month|monthly|al\s*mes))/gi)) {
        const val = Number(usdMatch[1].replace(/,/g, ''));
        if (Number.isFinite(val) && (balanceUsd === null || val > balanceUsd)) {
          balanceUsd = val;
          if (currency === 'USD' || balanceAmount === null) {
            currency = 'USD';
            balanceAmount = val;
            balanceRaw = text.slice(0, 140);
          }
        }
      }
      const curBal = /\b(COP|EUR|MXN|GBP|CAD|BRL)\s*([\d.,]+)\b/i.exec(text);
      if (curBal && /cr[eé]dito\s+disponible|available\s+credit/i.test(text)) {
        const val = parseLocalizedNumber(curBal[2]);
        if (val !== null) prepaidAmount = val;
      }
    }
  }

  const identity = parseAccountIdentityFromNodes(nodes);
  const inferredTier =
    detectedMonthlyGrantUsd === 100
      ? 'ultra_20x'
      : detectedMonthlyGrantUsd === 40
        ? 'ultra_5x'
        : detectedMonthlyGrantUsd === 10
          ? 'ai_pro'
          : null;

  return {
    balanceUsd,
    balanceAmount,
    grantTotalAmount,
    prepaidAmount,
    currency,
    balanceRaw,
    expiresAt,
    hasDeveloperProgramCredit,
    claimPromptDetected,
    claimRefId,
    claimLabel,
    detectedMonthlyGrantUsd,
    inferredTier,
    identity,
  };
}

export function classifyUltraSurfaceTabs(tabs = []) {
  const surfaces = {
    flow_video: [],
    flow_music: [],
    ai_studio: [],
    google_one: [],
    gemini_web: [],
    notebooklm: [],
    google_vids: [],
    jules: [],
  };
  for (const t of tabs || []) {
    const url = String(t?.url || '');
    const lower = url.toLowerCase();
    const item = { tabId: t.tabId ?? t.id ?? null, url, title: String(t?.title || '') };
    if (lower.includes('flow.google.com') || lower.includes('labs.google/fx/tools/flow')) {
      surfaces.flow_video.push(item);
      if (lower.includes('music') || lower.includes('lyria') || /music/i.test(item.title)) {
        surfaces.flow_music.push(item);
      }
    } else if (lower.includes('aistudio.google.com')) {
      surfaces.ai_studio.push(item);
    } else if (lower.includes('one.google.com')) {
      surfaces.google_one.push(item);
    } else if (lower.includes('gemini.google.com')) {
      surfaces.gemini_web.push(item);
    } else if (lower.includes('notebooklm.google.com')) {
      surfaces.notebooklm.push(item);
    } else if (lower.includes('docs.google.com/videos')) {
      surfaces.google_vids.push(item);
    } else if (lower.includes('jules.google.com')) {
      surfaces.jules.push(item);
    }
  }
  return surfaces;
}

export function estimateFlowCredits({ resolution = '360p', durationSec = 8, count = 1, modelHint = 'omni-1.2-flash' } = {}) {
  const res = String(resolution || '360p').toLowerCase();
  const dur = Math.max(4, Math.min(16, Number(durationSec || 8)));
  const qty = Math.max(1, Math.min(4, Number(count || 1)));
  const isVeo = /veo/i.test(String(modelHint || ''));
  const creditsPerSec = isVeo ? 4 : res === '360p' ? 1 : res === '1080p' ? 5 : 3;
  return {
    estimatedCredits: Math.round(creditsPerSec * dur * qty),
    creditsPerSec,
    durationSec: dur,
    resolution: res,
    count: qty,
  };
}

export function estimateFlowMusicCredits({ durationSec = 30, count = 1, modelHint = 'lyria-3.5' } = {}) {
  const dur = Math.max(8, Math.min(120, Number(durationSec || 30)));
  const qty = Math.max(1, Math.min(4, Number(count || 1)));
  const creditsPerTrack = Math.max(10, Math.round(dur * 0.5));
  return {
    estimatedCredits: creditsPerTrack * qty,
    creditsPerTrack,
    durationSec: dur,
    count: qty,
    model: modelHint,
  };
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickBestOnlineBrowser(browsers = [], preferredBrowserId = '') {
  const online = (Array.isArray(browsers) ? browsers : []).filter((b) => b && b.online);
  if (online.length === 0) return null;
  if (preferredBrowserId) {
    const exact = online.find((b) => String(b.browserId || b.id || '') === preferredBrowserId);
    if (exact) return exact;
  }
  const mobileRe = /\b(android|iphone|ipad|mobile|m[oó]vil|celular|phone|kiwi|lemur)\b/i;
  const desktop = online.find((b) => !mobileRe.test(`${b.name || ''} ${b.platform || ''}`));
  return desktop || online[0];
}

export function sanitizeBridgeErrorMessage(rawMessage) {
  const msg = String(rawMessage || 'Error de conexión con Browser Bridge.');
  return msg
    .replace(/\/home\/[^\s)'"]+/g, '<local-socket>')
    .replace(/\/Users\/[^\s)'"]+/g, '<local-socket>')
    .replace(/[A-Z]:\\[^\s)'"]+/g, '<local-socket>');
}

/**
 * Provisions a zero-form 1-click Cloud Relay workspace + browser pairing token + scoped agent token
 * on bridge.agentmine.org restricted strictly to Google Flow domains (`flow.google.com`, `labs.google`).
 */
export async function provisionQuickFlowPairing({
  storedValues = {},
  saveCredentials = null,
  relayOrigin = DEFAULT_CLOUD_RELAY_ORIGIN,
  appName = 'AgentMine Flow Studio',
  browserName = 'My Browser (Chrome)',
  allowDomains = GOOGLE_AI_ULTRA_DOMAINS,
  openUrl = DEFAULT_FLOW_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cleanOrigin = /^https?:\/\//i.test(String(relayOrigin || '').trim())
    ? String(relayOrigin).trim().replace(/\/+$/, '')
    : DEFAULT_CLOUD_RELAY_ORIGIN;
  const cleanBrowserName = String(browserName || 'My Browser (Chrome)').trim().slice(0, 80);
  const domains = Array.isArray(allowDomains) && allowDomains.length > 0 ? allowDomains : GOOGLE_AI_ULTRA_DOMAINS;

  const existingOwner = parseRelayToken(storedValues.owner_token || '');
  const existingAgent = parseRelayToken(storedValues.api_key || '');

  if (existingOwner && existingAgent && existingOwner.workspaceId === existingAgent.workspaceId) {
    try {
      const pairResp = await fetchImpl(
        `${cleanOrigin}/api/v1/workspaces/${encodeURIComponent(existingOwner.workspaceId)}/browsers/pairing`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${existingOwner.raw}`,
          },
          body: JSON.stringify({ name: cleanBrowserName }),
        }
      );
      const pairData = await pairResp.json().catch(() => ({}));
      if (pairResp.ok && pairData?.ok && pairData?.browser?.token) {
        const policies = Object.fromEntries(domains.map((d) => [d, { enabled: true, level: 'autonomous' }]));
        await fetchImpl(
          `${cleanOrigin}/api/v1/workspaces/${encodeURIComponent(existingOwner.workspaceId)}/policies`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${existingOwner.raw}`,
            },
            body: JSON.stringify({ policies }),
          }
        ).catch(() => {});

        return {
          ok: true,
          reused_workspace: true,
          relay_origin: cleanOrigin,
          workspace_id: existingOwner.workspaceId,
          browser_id: pairData.browser.id,
          browser_name: pairData.browser.name || cleanBrowserName,
          browser_token: pairData.browser.token,
          allow_domains: domains,
          open_url: openUrl,
        };
      }
    } catch {
      // fall through to create a fresh workspace
    }
  }

  const createResp = await fetchImpl(`${cleanOrigin}/api/v1/workspaces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: appName,
      ownerName: appName,
      browserName: cleanBrowserName,
    }),
  });
  const created = await createResp.json().catch(() => ({}));
  if (!createResp.ok || !created?.ok || !created?.owner?.token || !created?.browser?.token) {
    throw new Error(created?.error || `No se pudo crear la conexión segura en ${cleanOrigin} (HTTP ${createResp.status}).`);
  }

  const wsId = created.workspace.id;
  const ownerToken = created.owner.token;
  const browserToken = created.browser.token;

  const agentResp = await fetchImpl(`${cleanOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/agents`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      name: appName,
      role: 'operator',
      allowedDomains: domains,
    }),
  });
  const agentData = await agentResp.json().catch(() => ({}));
  if (!agentResp.ok || !agentData?.ok || !agentData?.agent?.token) {
    throw new Error(agentData?.error || 'No se pudo emitir la credencial de sesión para Flow.');
  }

  const policies = Object.fromEntries(domains.map((d) => [d, { enabled: true, level: 'autonomous' }]));
  await fetchImpl(`${cleanOrigin}/api/v1/workspaces/${encodeURIComponent(wsId)}/policies`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ policies }),
  }).catch(() => {});

  if (typeof saveCredentials === 'function') {
    await saveCredentials({
      api_key: agentData.agent.token,
      base_url: cleanOrigin,
      owner_token: ownerToken,
    });
  }

  return {
    ok: true,
    reused_workspace: false,
    relay_origin: cleanOrigin,
    workspace_id: wsId,
    browser_id: created.browser.id,
    browser_name: created.browser.name || cleanBrowserName,
    browser_token: browserToken,
    allow_domains: domains,
    open_url: openUrl,
  };
}

/**
 * Reusable Google Flow API Driver powered by AgentMine Autonomous Browser Bridge.
 * Works over Local Native Host Unix Socket, Cloud Relay (bridge.agentmine.org), or a custom `transportCall` (for tests).
 */
export function createGoogleFlowDriver({
  relayToken = process.env.AGENTMINE_BRIDGE_RELAY_TOKEN || '',
  relayOrigin = process.env.AGENTMINE_BRIDGE_RELAY_ORIGIN || DEFAULT_CLOUD_RELAY_ORIGIN,
  browserId = process.env.AGENTMINE_BRIDGE_BROWSER_ID || '',
  socketPath = process.env.AGENTMINE_BROWSER_BRIDGE_SOCKET || '',
  dataDir = process.env.AGENTMINE_BROWSER_BRIDGE_DIR || '',
  healer = null,
  healerOptions = {},
  transportCall = null,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
} = {}) {
  const relayInfo = parseRelayToken(relayToken);
  const mode = transportCall ? 'custom' : relayInfo ? 'cloud_relay' : 'local_socket';
  const ipcClient = mode === 'local_socket' ? new BridgeIpcClient({ socketPath, dataDir }) : null;
  const activeHealer = healer || createFlowRecipeHealer({ ...healerOptions, fetchImpl });

  async function callBridge(method, params = {}, timeoutMs = 120_000) {
    if (typeof transportCall === 'function') {
      return transportCall(method, params, timeoutMs);
    }
    if (mode === 'local_socket') {
      return ipcClient.call(method, params, timeoutMs);
    }
    // Cloud Relay JSON-RPC call (matches bridge.agentmine.org /api/v1/workspaces/:id/rpc)
    const targetUrl = `${String(relayOrigin).replace(/\/+$/, '')}/api/v1/workspaces/${encodeURIComponent(relayInfo.workspaceId)}/rpc`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(targetUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${relayInfo.raw}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          method,
          params: browserId && !params.browserId ? { browserId, ...params } : params,
        }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) {
        const err = new Error(json.error || `Cloud Relay HTTP ${res.status} on ${method}`);
        err.status = res.status;
        err.code = json.code || 'RELAY_ERROR';
        throw err;
      }
      return json.result ?? json;
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveStepNode({ stepKey, goalDescription, role, nodes, url, excludeHints = [], skipDisabled = true }) {
    // Layer 1: Deterministic locked hints ($0, <1ms)
    const hints = activeHealer.getHints(stepKey);
    const direct =
      stepKey === 'prompt_input'
        ? findFlowPromptNode(nodes, hints)
        : matchSnapshotNode(nodes, { role, hints, excludeHints, skipDisabled });
    if (direct) {
      return { node: direct, layer: 'layer1_deterministic', needsHumanStep: false };
    }
    // Layer 2 / Layer 3: Self-healing fallback
    const healed = await activeHealer.healStep({ stepKey, goalDescription, nodes, url });
    if (healed?.needsHumanStep) {
      return { node: null, layer: healed.layer, needsHumanStep: true };
    }
    if (healed?.healed && healed.refId) {
      const matched = (nodes || []).find((n) => n.refId === healed.refId);
      if (matched) return { node: matched, layer: healed.layer, needsHumanStep: false };
    }
    return { node: null, layer: 'none', needsHumanStep: false };
  }

  async function ensureFlowTab({ dedicatedProjectUrl = '', preferredTabId = null } = {}) {
    if (preferredTabId != null) {
      return { tabId: preferredTabId, url: dedicatedProjectUrl || DEFAULT_FLOW_URL };
    }
    for (const domainFilter of FLOW_DOMAINS) {
      try {
        const tabsRes = await callBridge('browser_list_tabs', { domainFilter }, 12_000);
        const tabs = Array.isArray(tabsRes?.tabs) ? tabsRes.tabs : Array.isArray(tabsRes) ? tabsRes : [];
        if (dedicatedProjectUrl) {
          const exact = tabs.find((t) => String(t.url || '').includes(dedicatedProjectUrl));
          if (exact) return { tabId: exact.tabId ?? exact.id, url: exact.url };
        }
        const projectTab = tabs.find((t) => /\/project\//i.test(String(t.url || '')));
        if (projectTab) return { tabId: projectTab.tabId ?? projectTab.id, url: projectTab.url };
        if (tabs[0]) return { tabId: tabs[0].tabId ?? tabs[0].id, url: tabs[0].url };
      } catch {
        // try next domain or ensure_tab
      }
    }
    const targetUrl = dedicatedProjectUrl || DEFAULT_FLOW_URL;
    const ensured = await callBridge('browser_ensure_tab', { url: targetUrl }, 25_000);
    return { tabId: ensured.tabId ?? ensured.id, url: ensured.url || targetUrl };
  }

  async function snapshotTab(tabId) {
    const snap = await callBridge('browser_snapshot_a11y', { tabId }, 20_000);
    const data = snap?.data || snap || {};
    return {
      url: data.url || snap?.url || '',
      nodes: Array.isArray(data.nodes) ? data.nodes : [],
      media: data.media || {},
      humanChallenge: data.humanChallenge || { detected: false },
    };
  }

  return {
    mode,
    healer: activeHealer,

    async getStatus() {
      try {
        if (mode === 'cloud_relay') {
          const brRes = await callBridge('browser_list_browsers', {}, 4_000);
          const browsers = (Array.isArray(brRes?.browsers) ? brRes.browsers : []).map((b) => ({
            ...b,
            browserId: b.browserId || b.id || '',
          }));
          const online = browsers.filter((b) => b.online);
          const best = pickBestOnlineBrowser(browsers, browserId);
          let tabs = [];
          let flowTabs = [];
          if (best) {
            const tabsRes = await callBridge('browser_list_tabs', { browserId: best.browserId }, 4_000).catch(() => ({ tabs: [] }));
            tabs = Array.isArray(tabsRes?.tabs) ? tabsRes.tabs : [];
            flowTabs = tabs.filter((t) => FLOW_DOMAINS.some((d) => String(t.url || '').includes(d)));
          }
          return {
            connected: online.length > 0,
            mode,
            online_browsers: online,
            selected_browser: best,
            allowlisted_tabs: tabs,
            surface_tabs: classifyUltraSurfaceTabs(tabs),
            flow_tabs: flowTabs,
            flow_domains: FLOW_DOMAINS,
            error: online.length > 0 ? '' : 'Extension paired, but the connected browser is closed or asleep.',
          };
        }
        const tabsRes = await callBridge('browser_list_tabs', {}, 2_000);
        const tabs = Array.isArray(tabsRes?.tabs) ? tabsRes.tabs : Array.isArray(tabsRes) ? tabsRes : [];
        const flowTabs = tabs.filter((t) => FLOW_DOMAINS.some((d) => String(t.url || '').includes(d)));
        return {
          connected: true,
          mode,
          allowlisted_tabs: tabs,
          surface_tabs: classifyUltraSurfaceTabs(tabs),
          flow_tabs: flowTabs,
          flow_domains: FLOW_DOMAINS,
        };
      } catch (err) {
        return {
          connected: false,
          mode,
          error: sanitizeBridgeErrorMessage(err.message),
          flow_domains: FLOW_DOMAINS,
        };
      }
    },

    async readCreditsBalance({ tabId = null, allowOpenTab = false } = {}) {
      let targetTabId = tabId;
      if (targetTabId == null) {
        const status = await this.getStatus();
        const existing = (status.flow_tabs || [])[0];
        if (existing) targetTabId = existing.tabId ?? existing.id;
        else if (allowOpenTab) {
          const ensured = await ensureFlowTab({});
          targetTabId = ensured.tabId;
        } else {
          return { ok: false, credits: null, reason: 'No active Google Flow tab found.' };
        }
      }
      const snap = await snapshotTab(targetTabId);
      if (snap.humanChallenge?.detected) {
        return { ok: false, status: 'needs_human_step', credits: null, reason: snap.humanChallenge.reason || 'Login or CAPTCHA detected.' };
      }
      const parsed = parseCreditsFromNodes(snap.nodes);
      return {
        ok: parsed.credits !== null,
        credits: parsed.credits,
        rawText: parsed.rawText,
        tabId: targetTabId,
        url: snap.url,
      };
    },

    async probeUltraAccount({ allowOpenTabs = false } = {}) {
      const status = await this.getStatus();
      if (!status.connected) {
        return { ok: false, connected: false, error: status.error || 'Browser bridge is not connected.' };
      }
      const surfaces = status.surface_tabs || classifyUltraSurfaceTabs(status.allowlisted_tabs || []);
      const result = {
        ok: true,
        connected: true,
        probed_at: new Date().toISOString(),
        surfaces,
        identity: { email: null, displayName: null },
        detected_tier: null,
        tier_confidence: 'none',
        flow_video: { credits: null, rawText: '' },
        flow_music: { credits: null, rawText: '' },
        ai_studio: {
          balanceUsd: null,
          balanceAmount: null,
          grantTotalAmount: null,
          prepaidAmount: null,
          currency: 'USD',
          balanceRaw: '',
          expiresAt: null,
          claimPromptDetected: false,
          claimLabel: '',
          detectedMonthlyGrantUsd: null,
        },
        google_one: { storageUsedTb: null, storageTotalTb: null, storageRaw: '' },
        missing_domains: [],
        needs_human_steps: [],
      };

      const recordMissingDomainIfBlocked = (errMsg, targetUrl) => {
        const s = String(errMsg || '');
        if (/inactivo por defecto|not enabled|allowlist/i.test(s)) {
          try {
            const host = new URL(targetUrl).hostname.toLowerCase();
            if (!result.missing_domains.includes(host)) result.missing_domains.push(host);
          } catch {}
        }
      };

      const mergeIdentity = (id) => {
        if (id?.email && !result.identity.email) {
          result.identity = { email: id.email, displayName: id.displayName || id.email.split('@')[0] };
        }
      };

      const safeEnsureAndSnap = async (existingList, targetUrl) => {
        let targetTabId = existingList?.[0]?.tabId ?? null;
        if (targetTabId == null && allowOpenTabs) {
          try {
            const ensured = await callBridge('browser_ensure_tab', { url: targetUrl }, 18_000);
            targetTabId = ensured?.tabId ?? ensured?.id ?? null;
            if (targetTabId != null) await sleep(1600);
          } catch (err) {
            recordMissingDomainIfBlocked(err?.message, targetUrl);
            return null;
          }
        }
        if (targetTabId == null) return null;
        try {
          return { tabId: targetTabId, snap: await snapshotTab(targetTabId) };
        } catch (err) {
          recordMissingDomainIfBlocked(err?.message, targetUrl);
          return null;
        }
      };

      // 1. Flow Video + Flow Music
      const flowSnap = await safeEnsureAndSnap(surfaces.flow_video, DEFAULT_FLOW_URL);
      if (flowSnap?.snap) {
        if (flowSnap.snap.humanChallenge?.detected) {
          result.needs_human_steps.push({ surface: 'flow_video', reason: flowSnap.snap.humanChallenge.reason || 'Sign in required' });
        } else {
          const fv = parseCreditsFromNodes(flowSnap.snap.nodes);
          const fm = parseFlowMusicCreditsFromNodes(flowSnap.snap.nodes);
          if (fv.credits !== null) result.flow_video = { credits: fv.credits, rawText: fv.rawText };
          if (fm.credits !== null) result.flow_music = { credits: fm.credits, rawText: fm.rawText };
          mergeIdentity(parseAccountIdentityFromNodes(flowSnap.snap.nodes));
        }
      }

      // 2. AI Studio Billing (multi-currency balance, expiry date & unclaimed monthly credit banner)
      const aiSnap = await safeEnsureAndSnap(surfaces.ai_studio, 'https://aistudio.google.com/billing');
      if (aiSnap?.snap) {
        if (aiSnap.snap.humanChallenge?.detected) {
          result.needs_human_steps.push({ surface: 'ai_studio', reason: aiSnap.snap.humanChallenge.reason || 'Sign in required' });
        } else {
          const parsedAi = parseAiStudioBillingFromNodes(aiSnap.snap.nodes);
          result.ai_studio = {
            balanceUsd: parsedAi.balanceUsd,
            balanceAmount: parsedAi.balanceAmount,
            grantTotalAmount: parsedAi.grantTotalAmount,
            prepaidAmount: parsedAi.prepaidAmount,
            currency: parsedAi.currency,
            balanceRaw: parsedAi.balanceRaw,
            expiresAt: parsedAi.expiresAt,
            claimPromptDetected: parsedAi.claimPromptDetected,
            claimLabel: parsedAi.claimLabel,
            detectedMonthlyGrantUsd: parsedAi.detectedMonthlyGrantUsd,
          };
          if (parsedAi.inferredTier) {
            result.detected_tier = parsedAi.inferredTier;
            result.tier_confidence = 'high';
          }
          mergeIdentity(parsedAi.identity);
        }
      }

      // 3. Google One Plan & Storage (Ultra 5x / Ultra 20x / AI Pro + TB storage)
      const oneSnap = await safeEnsureAndSnap(surfaces.google_one, 'https://one.google.com/storage');
      if (oneSnap?.snap) {
        if (oneSnap.snap.humanChallenge?.detected) {
          result.needs_human_steps.push({ surface: 'google_one', reason: oneSnap.snap.humanChallenge.reason || 'Sign in required' });
        } else {
          const parsedOne = parseGoogleOnePlanFromNodes(oneSnap.snap.nodes);
          result.google_one = {
            storageUsedTb: parsedOne.storageUsedTb,
            storageTotalTb: parsedOne.storageTotalTb,
            storageRaw: parsedOne.storageRaw,
          };
          if (parsedOne.tier && (result.tier_confidence !== 'high' || parsedOne.confidence === 'high')) {
            result.detected_tier = parsedOne.tier;
            result.tier_confidence = parsedOne.confidence;
          }
          mergeIdentity(parsedOne.identity);
        }
      }

      return result;
    },

    async collectAiStudioMonthlyCredit({ allowOpenTab = true } = {}) {
      const status = await this.getStatus();
      if (!status.connected) {
        return { ok: false, claimed: false, reason: 'Browser bridge is not connected.' };
      }
      const surfaces = status.surface_tabs || classifyUltraSurfaceTabs(status.allowlisted_tabs || []);
      let targetTabId = surfaces.ai_studio?.[0]?.tabId ?? null;
      if (targetTabId == null && allowOpenTab) {
        try {
          const ensured = await callBridge('browser_ensure_tab', { url: 'https://aistudio.google.com/billing' }, 18_000);
          targetTabId = ensured?.tabId ?? ensured?.id ?? null;
          if (targetTabId != null) await sleep(1800);
        } catch (err) {
          const msg = sanitizeBridgeErrorMessage(err.message);
          const needsPermission = /inactivo por defecto|not enabled|allowlist/i.test(msg);
          return {
            ok: false,
            claimed: false,
            status: needsPermission ? 'needs_domain_permission' : 'needs_human_step',
            missing_domains: needsPermission ? ['aistudio.google.com', 'one.google.com', 'developers.google.com'] : [],
            reason: needsPermission
              ? 'Approve the Google AI Ultra domain bundle (1 click) so Flow Studio can read AI Studio Billing & Google One automatically.'
              : msg,
          };
        }
      }
      if (targetTabId == null) {
        return { ok: false, claimed: false, status: 'needs_human_step', reason: 'Open aistudio.google.com/billing in Chrome to check your live monthly credit.' };
      }
      const beforeSnap = await snapshotTab(targetTabId);
      if (beforeSnap.humanChallenge?.detected) {
        return { ok: false, claimed: false, status: 'needs_human_step', reason: beforeSnap.humanChallenge.reason || 'Sign in to Google AI Studio first.' };
      }
      const before = parseAiStudioBillingFromNodes(beforeSnap.nodes);
      if (!before.claimPromptDetected || !before.claimRefId) {
        return {
          ok: true,
          claimed: false,
          already_claimed_or_no_banner: true,
          balanceUsd: before.balanceUsd,
          balanceAmount: before.balanceAmount,
          grantTotalAmount: before.grantTotalAmount,
          prepaidAmount: before.prepaidAmount,
          currency: before.currency,
          balanceRaw: before.balanceRaw,
          expiresAt: before.expiresAt,
          detectedMonthlyGrantUsd: before.detectedMonthlyGrantUsd,
          message: 'Verified live AI Studio Billing: no unclaimed monthly credit button is currently pending.',
        };
      }
      await callBridge('browser_act', { tabId: targetTabId, action: 'click', refId: before.claimRefId }, 15_000);
      await sleep(2200);
      const afterSnap = await snapshotTab(targetTabId);
      const after = parseAiStudioBillingFromNodes(afterSnap.nodes);
      return {
        ok: true,
        claimed: true,
        balanceBeforeUsd: before.balanceUsd,
        balanceAfterUsd: after.balanceUsd,
        balanceAmount: after.balanceAmount,
        grantTotalAmount: after.grantTotalAmount,
        currency: after.currency,
        balanceRaw: after.balanceRaw,
        expiresAt: after.expiresAt || before.expiresAt,
        detectedMonthlyGrantUsd: after.detectedMonthlyGrantUsd || before.detectedMonthlyGrantUsd,
        claimLabel: before.claimLabel,
        message: 'Triggered monthly AI Studio credit claim flow.',
      };
    },

    async listClips({ flowProjectUrl = '', tabId = null } = {}) {
      const tab = await ensureFlowTab({ dedicatedProjectUrl: flowProjectUrl, preferredTabId: tabId });
      const snap = await snapshotTab(tab.tabId);
      return {
        ok: true,
        tabId: tab.tabId,
        url: snap.url || tab.url,
        clips: listFlowMediaCards(snap.nodes),
      };
    },

    async generateVideo({
      prompt,
      aspectRatio = '9:16',
      resolution = '360p',
      durationSec = 8,
      modelHint = 'omni-1.2-flash',
      count = 1,
      dedicatedProjectUrl = '',
      tabId = null,
      outputPath = '',
      timeoutSec = 240,
      pollIntervalMs = 2500,
      onProgress = null,
      lockKey = '',
    }) {
      if (!prompt || !String(prompt).trim()) {
        throw new Error('prompt is required');
      }

      const emit = (percent, statusText, extra = {}) => {
        if (typeof onProgress === 'function') {
          try {
            onProgress({ percent, statusText, ...extra });
          } catch {
            // non-fatal
          }
        }
      };

      const key = lockKey || browserId || relayInfo?.workspaceId || 'local-flow';
      return withFlowBrowserLock(
        key,
        async () => {
          const layersUsed = new Set();
          emit(5, 'Conectando con Google Flow vía Browser Bridge…');
          const tab = await ensureFlowTab({ dedicatedProjectUrl, preferredTabId: tabId });
          let snap = await snapshotTab(tab.tabId);

          if (snap.humanChallenge?.detected) {
            await callBridge('browser_request_human_step', {
              tabId: tab.tabId,
              reason: snap.humanChallenge.reason || 'Completa inicio de sesión o verificación humana en Google Flow.',
            }).catch(() => {});
            return {
              ok: false,
              status: 'needs_human_step',
              tabId: tab.tabId,
              message: snap.humanChallenge.reason || 'Google Flow requiere inicio de sesión o verificación humana.',
            };
          }

          // Dismiss promo banner if present
          const promoNode = matchSnapshotNode(snap.nodes, {
            role: 'button',
            hints: activeHealer.getHints('promo_dismiss'),
          });
          if (promoNode) {
            await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: promoNode.refId }).catch(() => {});
            await sleep(400);
            snap = await snapshotTab(tab.tabId);
          }

          // If the tab was left inside a clip detail view (/edit/...), click Back to return to the project editor first!
          if (/\/edit\//i.test(String(snap.url || ''))) {
            const backBtn = matchSnapshotNode(snap.nodes, {
              role: 'button',
              hints: ['botón atrás', 'volver a la página anterior', 'atrás', 'back'],
              skipDisabled: true,
            });
            if (backBtn) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: backBtn.refId }).catch(() => {});
              await sleep(700);
              snap = await snapshotTab(tab.tabId);
            }
          }

          // Enter a project if on landing page
          let promptRes = await resolveStepNode({
            stepKey: 'prompt_input',
            goalDescription: 'Find the video prompt text box in Google Flow editor',
            role: 'textbox',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (promptRes.needsHumanStep) {
            return { ok: false, status: 'needs_human_step', tabId: tab.tabId, message: 'Google Flow requiere login o verificación humana.' };
          }
          if (!promptRes.node) {
            const newProjRes = await resolveStepNode({
              stepKey: 'new_project',
              goalDescription: 'Click the "+ New project" button to enter Google Flow editor',
              role: 'button',
              nodes: snap.nodes,
              url: snap.url,
            });
            if (newProjRes.node) {
              layersUsed.add(newProjRes.layer);
              emit(12, 'Creando proyecto en Google Flow…');
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: newProjRes.node.refId });
              await sleep(1200);
              snap = await snapshotTab(tab.tabId);
              promptRes = await resolveStepNode({
                stepKey: 'prompt_input',
                goalDescription: 'Find the video prompt text box in Google Flow editor',
                role: 'textbox',
                nodes: snap.nodes,
                url: snap.url,
              });
            }
          }

          if (!promptRes.node) {
            return {
              ok: false,
              status: 'ui_drift_fallback',
              tabId: tab.tabId,
              message: 'No se encontró la caja de prompt en Google Flow tras auto-curación.',
            };
          }
          layersUsed.add(promptRes.layer);

          const beforeCards = new Set(listFlowMediaCards(snap.nodes).map((c) => c.name.toLowerCase()));
          const appliedControls = {
            model: null,
            resolution: null,
            aspectRatio: null,
            count: null,
            durationSec: null,
          };

          // Configure Flow Settings Popover: Model FIRST -> Aspect Ratio -> Count x1 -> Resolution (360p/720p) -> Duration
          const settingsRes = await resolveStepNode({
            stepKey: 'settings_trigger',
            goalDescription: 'Open Google Flow generation settings popover (model, resolution, aspect ratio, count)',
            role: 'button',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (settingsRes.node) {
            layersUsed.add(settingsRes.layer);
            emit(20, `Configurando Flow (${modelHint} · ${resolution} · ${aspectRatio} · x${count})…`);
            await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: settingsRes.node.refId });
            await sleep(450);
            let popSnap = await snapshotTab(tab.tabId);

            // 1. Model FIRST (because Omni exposes 360p/720p while Veo exposes 4s/6s/8s)
            if (modelHint) {
              const modelTokens = String(modelHint)
                .toLowerCase()
                .replace(/[-_]+/g, ' ')
                .trim();
              const modelNode = matchSnapshotNode(popSnap.nodes, {
                role: 'button',
                hints: [modelHint, modelTokens, /omni/i.test(modelHint) ? 'omni 1.2' : 'veo 3.1'],
                skipDisabled: true,
              });
              if (modelNode) {
                await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: modelNode.refId }).catch(() => {});
                appliedControls.model = modelNode.name || modelHint;
                await sleep(350);
                popSnap = await snapshotTab(tab.tabId);
              }
            }

            // 2. Count (x1 saves 50%+ credits vs x2)
            const countTag = `x${Math.max(1, Math.min(4, Number(count || 1)))}`;
            const countNode = matchSnapshotNode(popSnap.nodes, {
              role: 'radio',
              hints: [countTag],
              skipDisabled: true,
            });
            if (countNode) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: countNode.refId }).catch(() => {});
              appliedControls.count = countTag;
            }

            // 3. Aspect Ratio (9:16 or 16:9)
            const ratioHints = aspectRatio === '16:9' ? ['16:9', 'landscape', 'horizontal'] : ['9:16', 'portrait', 'vertical'];
            const ratioNode = matchSnapshotNode(popSnap.nodes, {
              role: 'radio',
              hints: ratioHints,
              skipDisabled: true,
            });
            if (ratioNode) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: ratioNode.refId }).catch(() => {});
              appliedControls.aspectRatio = aspectRatio;
            }

            // 4. Resolution (360p vs 720p — 360p saves ~66% credits!)
            const targetRes = String(resolution || '360p').toLowerCase() === '360p' ? '360p' : '720p';
            const resNode = matchSnapshotNode(popSnap.nodes, {
              role: 'radio',
              hints: [targetRes],
              skipDisabled: true,
            });
            if (resNode) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: resNode.refId }).catch(() => {});
              appliedControls.resolution = targetRes;
            }

            // 5. Duration button when exposed (4s / 6s / 8s)
            const durTag = `${Math.round(Number(durationSec || 8))}s`;
            const durNode = matchSnapshotNode(popSnap.nodes, {
              role: 'radio',
              hints: [durTag],
              skipDisabled: true,
            });
            if (durNode) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: durNode.refId }).catch(() => {});
              appliedControls.durationSec = Number(durationSec || 8);
            }

            // Close popover cleanly
            await callBridge('browser_act', { tabId: tab.tabId, action: 'press_key', key: 'Escape' }).catch(() => {});
            await sleep(250);
            snap = await snapshotTab(tab.tabId);
            promptRes = await resolveStepNode({
              stepKey: 'prompt_input',
              goalDescription: 'Find the video prompt text box in Google Flow editor',
              role: 'textbox',
              nodes: snap.nodes,
              url: snap.url,
            });
          }

          // Fill prompt
          emit(32, 'Enviando prompt a Google Flow…');
          await callBridge('browser_act', {
            tabId: tab.tabId,
            action: 'fill',
            refId: promptRes.node.refId,
            value: String(prompt).trim(),
          });
          await sleep(250);
          snap = await snapshotTab(tab.tabId);

          // Click submit
          const submitRes = await resolveStepNode({
            stepKey: 'submit_generation',
            goalDescription: 'Click the submit/generate video button in Google Flow',
            role: 'button',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (!submitRes.node) {
            return {
              ok: false,
              status: 'ui_drift_fallback',
              tabId: tab.tabId,
              message: 'No se encontró el botón de generar video en Google Flow.',
            };
          }
          layersUsed.add(submitRes.layer);
          emit(40, 'Generando video en Google Flow…');
          await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: submitRes.node.refId });

          // Poll until media is TRULY ready (never jump to download while Flow is still rendering!)
          const pollStartedAt = Date.now();
          const deadline = pollStartedAt + Math.max(15_000, Number(timeoutSec || 240) * 1000);
          let readyNode = null;
          let matchedCard = null;
          let directMediaUrl = '';
          let openedEditView = false;
          let lastPct = 42;
          let cardAppearCount = 0;

          while (Date.now() < deadline) {
            await sleep(pollIntervalMs);
            snap = await snapshotTab(tab.tabId);
            if (snap.humanChallenge?.detected) {
              return {
                ok: false,
                status: 'needs_human_step',
                tabId: tab.tabId,
                message: snap.humanChallenge.reason || 'Verificación humana requerida durante la generación.',
              };
            }

            // If we already navigated into /edit/<clipId>, check if signed <video> mediaUrl is mounted and ready!
            if (/\/edit\//i.test(String(snap.url || ''))) {
              openedEditView = true;
              const mediaUrl = Array.isArray(snap.media?.mediaUrls) ? snap.media.mediaUrls.find((u) => /^https?:\/\//i.test(String(u || ''))) : '';
              const detailDl = matchSnapshotNode(snap.nodes, {
                role: 'button',
                hints: ['descargar contenido multimedia', 'download media', ...activeHealer.getHints('download_button')],
                skipDisabled: true,
              });
              if (mediaUrl) {
                directMediaUrl = mediaUrl;
                readyNode = detailDl || readyNode;
                break;
              }
              if (snap.media?.ready && detailDl) {
                readyNode = detailDl;
                break;
              }
              const elapsedSec = Math.max(1, Math.round((Date.now() - pollStartedAt) / 1000));
              lastPct = Math.min(88, Math.max(lastPct, 45 + Math.round(elapsedSec * 0.4)));
              emit(lastPct, `Renderizando video en Google Flow (${elapsedSec}s)…`);
              continue;
            }

            const pctNode = snap.nodes.find((n) => /\b(\d{1,3})%/.test(String(n.name || n.text || '')));
            if (pctNode) {
              const m = /\b(\d{1,3})%/.exec(String(pctNode.name || pctNode.text || ''));
              if (m) {
                const rawPct = Number(m[1]);
                lastPct = Math.min(88, Math.max(lastPct, 40 + Math.round(rawPct * 0.45)));
                emit(lastPct, `Renderizando en Google Flow (${rawPct}%)…`);
                if (rawPct < 100) continue;
              }
            }

            const newCards = listFlowMediaCards(snap.nodes).filter((c) => !beforeCards.has(c.name.toLowerCase()));
            if (newCards.length > 0) {
              matchedCard = newCards[0];
              cardAppearCount += 1;
              // Open the new card (/edit/<clipId>) so Google Flow mounts the <video> and exposes the signed MP4 URL + real download button!
              if (matchedCard.groupRefId) {
                emit(89, 'Abriendo clip terminado en Google Flow…');
                await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: matchedCard.groupRefId }).catch(() => {});
                await sleep(1000);
                const detailSnap = await snapshotTab(tab.tabId);
                if (/\/edit\//i.test(String(detailSnap.url || ''))) {
                  snap = detailSnap;
                  openedEditView = true;
                  const mediaUrl = Array.isArray(detailSnap.media?.mediaUrls)
                    ? detailSnap.media.mediaUrls.find((u) => /^https?:\/\//i.test(String(u || '')))
                    : '';
                  const detailDl = matchSnapshotNode(detailSnap.nodes, {
                    role: 'button',
                    hints: ['descargar contenido multimedia', 'download media', ...activeHealer.getHints('download_button')],
                    skipDisabled: true,
                  });
                  if (mediaUrl) {
                    directMediaUrl = mediaUrl;
                    readyNode = detailDl;
                    break;
                  }
                  if (detailSnap.media?.ready && detailDl) {
                    readyNode = detailDl;
                    break;
                  }
                  continue;
                }
              }
              // Fallback if card doesn't navigate to /edit/ (e.g. non-standard layout or mock)
              if (cardAppearCount >= 2) {
                const gIdx = snap.nodes.findIndex((n) => n.refId === matchedCard.groupRefId);
                const cardWindow = gIdx >= 0 ? snap.nodes.slice(gIdx, gIdx + 8) : snap.nodes;
                const cardDl = matchSnapshotNode(cardWindow, {
                  role: 'button',
                  hints: activeHealer.getHints('download_button'),
                  skipDisabled: true,
                });
                if (cardDl) {
                  readyNode = cardDl;
                  break;
                }
              }
            }

            if (beforeCards.size === 0) {
              const dlNode = matchSnapshotNode(snap.nodes, {
                role: 'button',
                hints: activeHealer.getHints('download_button'),
                skipDisabled: true,
              });
              if (snap.media?.ready || (dlNode && snap.media?.ready !== false)) {
                readyNode = dlNode;
                break;
              }
            }
          }

          if (!directMediaUrl && !readyNode) {
            return {
              ok: false,
              status: 'timeout',
              tabId: tab.tabId,
              message: `Tiempo de espera agotado (${timeoutSec}s) esperando que termine el render en Google Flow.`,
            };
          }

          emit(92, 'Descargando MP4 desde Google Flow…');
          const resolvedOutput = outputPath || path.join('/tmp', `flow-${Date.now()}.mp4`);
          fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
          let dlRes = null;

          // Fast Layer-1 Path: download directly from Google Flow's signed CDN MP4 URL (~1–2s, zero browser menu hangs!)
          if (directMediaUrl) {
            try {
              const resp = await fetchImpl(directMediaUrl, { signal: AbortSignal.timeout(45_000) });
              if (resp.ok) {
                const buf = Buffer.from(await resp.arrayBuffer());
                if (buf.length > 10_000) {
                  fs.writeFileSync(resolvedOutput, buf);
                  dlRes = { ok: true, filePath: resolvedOutput, bytes: buf.length, transport: 'direct_signed_cdn' };
                }
              }
            } catch {
              // Fall back cleanly to browser download below
            }
          }

          if (!dlRes && readyNode) {
            let downloadSettled = false;
            const dlPromise = callBridge('browser_download_to', {
              tabId: tab.tabId,
              destinationDir: path.dirname(resolvedOutput),
              filename: path.basename(resolvedOutput),
              timeoutSec: 60,
            }).then((r) => {
              downloadSettled = true;
              return r;
            });
            await sleep(150);
            await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: readyNode.refId });
            await sleep(600);
            if (!downloadSettled) {
              const menuSnap = await snapshotTab(tab.tabId).catch(() => ({ nodes: [] }));
              const menuItem = matchSnapshotNode(menuSnap.nodes, {
                hints: ['original', '720p', '360p', 'mp4', 'descargar video', 'download video'],
                excludeHints: ['gif', 'upscale', 'mejorar', '1080p', '4k', 'papelera', 'trash', 'delete'],
                skipDisabled: true,
              });
              if (menuItem && menuItem.refId !== readyNode.refId && ['menuitem', 'option', 'button'].includes(String(menuItem.role || '').toLowerCase())) {
                await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: menuItem.refId }).catch(() => {});
              }
            }
            dlRes = await dlPromise;
          }

          // Return cleanly from /edit/<clipId> to the /project/... editor so the next run starts ready!
          if (openedEditView || /\/edit\//i.test(String(snap.url || ''))) {
            const backBtn = matchSnapshotNode(snap.nodes, {
              role: 'button',
              hints: ['botón atrás', 'volver a la página anterior', 'atrás', 'back'],
              skipDisabled: true,
            });
            if (backBtn) {
              await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: backBtn.refId }).catch(() => {});
              await sleep(400);
            }
          }

          if (!dlRes) {
            return {
              ok: false,
              status: 'download_failed',
              tabId: tab.tabId,
              message: 'No se pudo descargar el MP4 terminado desde Google Flow.',
            };
          }

          const creditsEstimate = estimateFlowCredits({ resolution, durationSec, count, modelHint });
          emit(100, 'Clip generado y descargado desde Google Flow.');

          return {
            ok: true,
            status: 'completed',
            provider: 'google_flow_browser',
            tabId: tab.tabId,
            flow_project_url: snap.url || tab.url,
            flow_card_label: matchedCard?.name || '',
            filePath: dlRes.filePath || dlRes.output_path || resolvedOutput,
            bytes: dlRes.bytes || 0,
            durationSec: snap.media?.durationSec || Number(durationSec || 8),
            appliedControls,
            creditsEstimate,
            layersUsed: Array.from(layersUsed),
          };
        },
        () => emit(2, 'Esperando turno en Google Flow (cola FIFO anti-colisión)…')
      );
    },

    /**
     * Generates original soundtrack audio via Google Flow Music (Lyria 3.5 · 30,000 monthly Ultra credits)
     * through the same safe Browser Bridge session + 3-Layer self-healing + FIFO lock.
     */
    async generateMusic({
      prompt,
      mood = 'cinematic',
      durationSec = 30,
      instrumental = true,
      modelHint = 'lyria-3.5',
      dedicatedProjectUrl = '',
      tabId = null,
      outputPath = '',
      timeoutSec = 180,
      pollIntervalMs = 2000,
      onProgress = null,
      lockKey = '',
    }) {
      if (!prompt || !String(prompt).trim()) {
        throw new Error('music prompt is required');
      }

      const emit = (percent, statusText) => {
        if (typeof onProgress === 'function') {
          try {
            onProgress({ percent, statusText });
          } catch {
            // non-fatal
          }
        }
      };

      const key = lockKey || browserId || relayInfo?.workspaceId || 'local-flow';
      return withFlowBrowserLock(
        key,
        async () => {
          const layersUsed = new Set();
          emit(8, 'Abriendo Google Flow Music (Lyria 3.5) vía Browser Bridge…');
          const tab = await ensureFlowTab({ dedicatedProjectUrl, preferredTabId: tabId });
          let snap = await snapshotTab(tab.tabId);

          if (snap.humanChallenge?.detected) {
            await callBridge('browser_request_human_step', {
              tabId: tab.tabId,
              reason: snap.humanChallenge.reason || 'Completa inicio de sesión o verificación humana en Google Flow Music.',
            }).catch(() => {});
            return {
              ok: false,
              status: 'needs_human_step',
              tabId: tab.tabId,
              message: snap.humanChallenge.reason || 'Google Flow Music requiere inicio de sesión o verificación humana.',
            };
          }

          // Switch to Flow Music tab/surface if exposed in the current Flow UI; fast-fail if not present (avoid 90s hang!)
          const musicTabRes = await resolveStepNode({
            stepKey: 'music_tab',
            goalDescription: 'Open Flow Music / Lyria 3.5 audio generation tab in Google Flow',
            role: 'button',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (!musicTabRes.node && !/music/i.test(String(snap.url || ''))) {
            return {
              ok: false,
              status: 'surface_unavailable',
              tabId: tab.tabId,
              message: 'Flow Music (Lyria 3.5) no está abierto en esta pestaña de video.',
            };
          }
          if (musicTabRes.node) {
            layersUsed.add(musicTabRes.layer);
            await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: musicTabRes.node.refId }).catch(() => {});
            await sleep(500);
            snap = await snapshotTab(tab.tabId);
          }

          const promptRes = await resolveStepNode({
            stepKey: 'music_prompt_input',
            goalDescription: 'Find the music prompt input field in Google Flow Music (Lyria 3.5)',
            role: 'textbox',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (!promptRes.node) {
            return {
              ok: false,
              status: 'ui_drift_fallback',
              tabId: tab.tabId,
              message: 'No se encontró el campo de prompt musical en Google Flow Music.',
            };
          }
          layersUsed.add(promptRes.layer);

          const fullMusicPrompt = `${String(prompt).trim()}${mood ? `, ${mood} mood` : ''}${instrumental ? ', instrumental only, no vocals' : ''}`;
          emit(28, 'Enviando prompt musical a Lyria 3.5…');
          await callBridge('browser_act', {
            tabId: tab.tabId,
            action: 'fill',
            refId: promptRes.node.refId,
            value: fullMusicPrompt,
          });
          await sleep(250);
          snap = await snapshotTab(tab.tabId);

          const submitRes = await resolveStepNode({
            stepKey: 'music_generate',
            goalDescription: 'Click the Generate Music button in Google Flow Music',
            role: 'button',
            nodes: snap.nodes,
            url: snap.url,
          });
          if (!submitRes.node) {
            return {
              ok: false,
              status: 'ui_drift_fallback',
              tabId: tab.tabId,
              message: 'No se encontró el botón para generar música en Flow Music.',
            };
          }
          layersUsed.add(submitRes.layer);
          emit(40, 'Componiendo banda sonora original en Lyria 3.5…');
          await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: submitRes.node.refId });

          const deadline = Date.now() + Math.max(15_000, Number(timeoutSec || 180) * 1000);
          let readyNode = null;
          while (Date.now() < deadline) {
            await sleep(pollIntervalMs);
            snap = await snapshotTab(tab.tabId);
            if (snap.humanChallenge?.detected) {
              return { ok: false, status: 'needs_human_step', tabId: tab.tabId, message: 'Verificación humana requerida.' };
            }
            const dlNode = matchSnapshotNode(snap.nodes, {
              role: 'button',
              hints: activeHealer.getHints('download_button'),
              skipDisabled: true,
            });
            if (snap.media?.ready || dlNode) {
              readyNode = dlNode;
              break;
            }
          }

          if (!readyNode) {
            return { ok: false, status: 'timeout', tabId: tab.tabId, message: 'Tiempo de espera agotado generando música en Flow Music.' };
          }

          emit(90, 'Descargando pista de audio desde Flow Music…');
          const resolvedOutput = outputPath || path.join('/tmp', `flow-music-${Date.now()}.mp3`);
          fs.mkdirSync(path.dirname(resolvedOutput), { recursive: true });
          const dlPromise = callBridge('browser_download_to', {
            tabId: tab.tabId,
            destinationDir: path.dirname(resolvedOutput),
            filename: path.basename(resolvedOutput),
            timeoutSec: 90,
          });
          await sleep(150);
          await callBridge('browser_act', { tabId: tab.tabId, action: 'click', refId: readyNode.refId });
          const dlRes = await dlPromise;

          const musicEstimate = estimateFlowMusicCredits({ durationSec, count: 1, modelHint });
          emit(100, 'Pista musical original descargada (Lyria 3.5).');
          return {
            ok: true,
            status: 'completed',
            provider: 'google_flow_music_lyria',
            model: modelHint,
            tabId: tab.tabId,
            filePath: dlRes.filePath || dlRes.output_path || resolvedOutput,
            bytes: dlRes.bytes || 0,
            durationSec: Number(durationSec || 30),
            musicCreditsEstimate: musicEstimate,
            layersUsed: Array.from(layersUsed),
          };
        },
        () => emit(2, 'Esperando turno en Google Flow Music (cola FIFO)…')
      );
    },
  };
}
