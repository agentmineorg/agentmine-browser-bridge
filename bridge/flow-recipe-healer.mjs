import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_FLOW_HINTS_PATH = path.join(
  process.env.AGENTMINE_BROWSER_BRIDGE_DIR || path.join(os.homedir(), '.config', 'agentmine-browser-bridge'),
  'flow-recipe-hints.json'
);

const GEMINI_DECISIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions';
const GEMINI_DECISIONS_MODEL = 'gemini-decision-1';
const DECISIONS_MIN_CONFIDENCE = 0.72;
const DECISIONS_MIN_SAFETY = 0.7;

export const DEFAULT_FLOW_HINTS = Object.freeze({
  promo_dismiss: ['dismiss banner', 'descartar banner', 'close', 'cerrar', 'dismiss', 'got it', 'entendido', 'skip', '×', '✕'],
  new_project: ['add new project', 'add proyecto nuevo', 'new project', '+ new project', 'proyecto nuevo', 'nuevo proyecto', 'create project', 'crear proyecto', 'start creating'],
  prompt_input: ['what do you want to create?', '¿qué quieres crear?', 'que quieres crear', 'prompt', 'describe', 'what do you want', 'what would you like', 'idea', 'escribe', 'generate', 'video', 'text'],
  settings_trigger: ['settings trigger', 'botón de configuración', 'boton de configuracion', 'video ·', '720p', '360p', '1080p', ' x2', ' x3', ' x4', ' x1', 'omni 1.2', 'omni 1.1', 'veo 3.1'],
  submit_generation: ['start generation', 'iniciar generación', 'generate', 'generar', 'create', 'crear', 'enviar', 'submit', 'send', 'arrow_forward', '→'],
  download_button: ['download', 'descargar'],
  music_tab: ['music', 'música', 'musica', 'flow music', 'lyria', 'audio', 'soundtrack', 'banda sonora'],
  music_prompt_input: ['describe your track', 'describe la música', 'describe your music', 'music prompt', 'song', 'track', 'instrumental', 'what do you want to create?', '¿qué quieres crear?'],
  music_generate: ['generate music', 'generar música', 'create track', 'start generation', 'iniciar generación', 'generate', 'generar', 'create', 'crear'],
});

const UNSAFE_HINT_RE = /\b(delete|remove|eliminar|borrar cuenta|logout|sign out|cerrar sesi[oó]n|pay|pagar|checkout|buy|purchase|subscribe|billing|facturaci[oó]n|pausar|detener)\b/i;
const STEP_FORBIDDEN_HINT_RE = {
  settings_trigger: /\b(seleccionar familia de modelos|select model family|360p|720p|1080p|16:9|9:16|longitud|length|fotogramas|ingredientes|frames|ingredients)\b|^x[1-4]$/i,
};

function readStore(storePath = DEFAULT_FLOW_HINTS_PATH) {
  try {
    if (!fs.existsSync(storePath)) return { version: 1, updated_at: null, steps: {}, heal_history: [] };
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    return {
      version: 1,
      updated_at: parsed.updated_at || null,
      steps: parsed.steps && typeof parsed.steps === 'object' ? parsed.steps : {},
      heal_history: Array.isArray(parsed.heal_history) ? parsed.heal_history : [],
    };
  } catch {
    return { version: 1, updated_at: null, steps: {}, heal_history: [] };
  }
}

function writeStore(store, storePath = DEFAULT_FLOW_HINTS_PATH) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const tmpPath = `${storePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

/**
 * Layer 1 (Deterministic, $0, <1ms):
 * Returns merged hints: learned hints locked from prior self-healing first, then built-in defaults.
 */
export function getFlowStepHints(stepKey, storePath = DEFAULT_FLOW_HINTS_PATH) {
  const store = readStore(storePath);
  const learned = Array.isArray(store.steps?.[stepKey]) ? store.steps[stepKey] : [];
  const defaults = DEFAULT_FLOW_HINTS[stepKey] || [];
  const seen = new Set();
  const merged = [];
  for (const raw of [...learned, ...defaults]) {
    const clean = String(raw || '').trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
  }
  return merged;
}

/**
 * Locks a newly discovered UI label into Layer 1 deterministic storage with causal audit trail.
 */
export function recordLearnedFlowHint(
  stepKey,
  hint,
  {
    reason = '',
    layer = 'layer2_decisions',
    detectedAt = null,
    causalLink = '',
    storePath = DEFAULT_FLOW_HINTS_PATH,
  } = {}
) {
  const clean = String(hint || '').trim().slice(0, 120);
  if (!clean || !DEFAULT_FLOW_HINTS[stepKey]) return false;
  if (UNSAFE_HINT_RE.test(clean)) return false;
  if (STEP_FORBIDDEN_HINT_RE[stepKey]?.test(clean)) return false;

  const store = readStore(storePath);
  const existing = Array.isArray(store.steps[stepKey]) ? store.steps[stepKey] : [];
  store.steps[stepKey] = [clean, ...existing.filter((h) => String(h).toLowerCase() !== clean.toLowerCase())].slice(0, 20);
  const nowIso = new Date().toISOString();
  store.updated_at = nowIso;
  store.heal_history = [
    {
      id: `heal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      detected_at: detectedAt || nowIso,
      resolved_at: nowIso,
      step: stepKey,
      layer,
      learned_hint: clean,
      reason: String(reason || '').slice(0, 180),
      causal_link: String(causalLink || `UI drift on "${stepKey}" -> locked "${clean}" in Layer 1`).slice(0, 220),
    },
    ...(store.heal_history || []),
  ].slice(0, 80);

  writeStore(store, storePath);
  return true;
}

export function getFlowHealerSnapshot(storePath = DEFAULT_FLOW_HINTS_PATH) {
  const store = readStore(storePath);
  return {
    store_path: storePath,
    updated_at: store.updated_at,
    learned_steps: store.steps,
    heal_history: store.heal_history,
    defaults: DEFAULT_FLOW_HINTS,
  };
}

/**
 * Layer 2 (Google Gemini Decisions API — `gemini-decision-1`, ~200ms, 0 output tokens):
 * Closed-set safe classification over compact ARIA nodes so hallucinating a refId is impossible.
 */
export async function healFlowStepWithDecisionsApi({
  apiKey,
  stepKey,
  goalDescription,
  compactNodes = [],
  url = '',
  fetchImpl = globalThis.fetch,
}) {
  if (!apiKey || !Array.isArray(compactNodes) || compactNodes.length === 0) return null;

  const criteria = {
    none: 'None of the visible ARIA elements clearly matches the requested UI goal.',
  };
  const safeCandidates = [];
  for (const n of compactNodes) {
    if (safeCandidates.length >= 60) break;
    const labelText = [n.name, n.placeholder, n.text].filter(Boolean).join(' / ');
    if (UNSAFE_HINT_RE.test(labelText)) continue;
    criteria[n.refId] = `[${n.role || 'element'}] ${labelText || '(unlabeled)'}`.slice(0, 140);
    safeCandidates.push(n);
  }
  if (safeCandidates.length === 0) return null;

  const contextText = [
    `Web app: Google Flow (${url || 'https://flow.google.com'})`,
    `Recipe step key: ${stepKey}`,
    `Target UI goal: ${goalDescription}`,
    `Visible safe ARIA nodes (${safeCandidates.length}):`,
    JSON.stringify(safeCandidates),
  ].join('\n');

  try {
    const res = await fetchImpl(GEMINI_DECISIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GEMINI_DECISIONS_MODEL,
        input: contextText,
        questions: {
          target_ref: {
            type: 'choice',
            instructions: `Choose the exact refId that satisfies "${goalDescription}". Choose "none" if no element clearly matches or if on an error/login screen.`,
            criteria,
          },
          page_state: {
            type: 'choice',
            instructions: 'Classify the current state of the Google Flow page.',
            criteria: {
              editor_ready: 'Inside a Flow project editor with a prompt box or generation controls.',
              promo_modal: 'A promotional announcement or onboarding modal is blocking the screen.',
              home_landing: 'Flow home/landing page showing "+ New project" or existing project cards.',
              login_or_captcha: 'Google sign-in screen, session expired, or human verification/CAPTCHA.',
              quota_error: 'Error message about credits, quota limit, or rate limiting.',
              generating: 'Video generation is currently running with a progress percentage.',
              unknown: 'Unrecognized or blank/loading screen.',
            },
          },
          is_safe_action: {
            type: 'noul',
            instructions:
              'Is clicking/interacting with target_ref completely safe and non-destructive (NOT deleting data, logging out, paying, or pausing the extension)?',
          },
        },
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const ans = data?.answers || {};
    const choice = String(ans.target_ref?.choice || 'none').trim();
    const confidence = Number(ans.target_ref?.confidence ?? 0);
    const safety = Number(ans.is_safe_action?.noul ?? 0);
    const pageState = String(ans.page_state?.choice || 'unknown');

    if (choice === 'none' || confidence < DECISIONS_MIN_CONFIDENCE || safety < DECISIONS_MIN_SAFETY) {
      return { matched: false, layer: 'layer2_decisions', choice, confidence, safety, pageState };
    }

    const picked = safeCandidates.find((c) => c.refId === choice);
    const learnedHint = String(picked?.name || picked?.placeholder || picked?.text || '').trim();
    return {
      matched: true,
      layer: 'layer2_decisions',
      refId: choice,
      learnedHint,
      confidence,
      safety,
      pageState,
    };
  } catch {
    return null;
  }
}

/**
 * Creates a reusable 3-Layer Flow Recipe Healer instance:
 *  - Layer 1 ($0): deterministic locked hints
 *  - Layer 2 (~200ms, 0 output tokens): Gemini Decisions API closed-set ARIA match
 *  - Layer 3 (rare LLM fallback): caller-supplied diagnoseFn({ stepKey, goalDescription, compactNodes, url })
 * Any Layer 2/3 recovery is immediately locked back into Layer 1 so future runs cost $0.
 */
export function createFlowRecipeHealer({
  storePath = DEFAULT_FLOW_HINTS_PATH,
  geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
  layer3Diagnose = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  return {
    storePath,
    getHints(stepKey) {
      return getFlowStepHints(stepKey, storePath);
    },
    getSnapshot() {
      return getFlowHealerSnapshot(storePath);
    },
    recordHint(stepKey, hint, meta = {}) {
      return recordLearnedFlowHint(stepKey, hint, { ...meta, storePath });
    },
    async healStep({ stepKey, goalDescription, nodes = [], url = '' }) {
      const detectedAt = new Date().toISOString();
      const compactNodes = (nodes || [])
        .filter((n) => n && n.refId && !n.disabled)
        .slice(0, 80)
        .map((n) => ({
          refId: n.refId,
          role: n.role || '',
          name: String(n.name || '').slice(0, 90),
          placeholder: String(n.placeholder || '').slice(0, 60),
        }));

      // Layer 2: Gemini Decisions API
      if (geminiApiKey) {
        const l2 = await healFlowStepWithDecisionsApi({
          apiKey: geminiApiKey,
          stepKey,
          goalDescription,
          compactNodes,
          url,
          fetchImpl,
        });
        if (l2?.pageState === 'login_or_captcha') {
          return { healed: false, needsHumanStep: true, layer: 'layer2_decisions', pageState: l2.pageState };
        }
        if (l2?.matched && l2.refId) {
          if (l2.learnedHint) {
            recordLearnedFlowHint(stepKey, l2.learnedHint, {
              layer: 'layer2_decisions',
              detectedAt,
              reason: `Decisions API matched "${l2.learnedHint}" (conf=${l2.confidence.toFixed(2)}, safe=${l2.safety.toFixed(2)})`,
              causalLink: `Layer 1 miss on ${stepKey} -> Layer 2 Decisions API -> locked "${l2.learnedHint}"`,
              storePath,
            });
          }
          return {
            healed: true,
            layer: 'layer2_decisions',
            refId: l2.refId,
            learnedHint: l2.learnedHint,
            confidence: l2.confidence,
            pageState: l2.pageState,
          };
        }
      }

      // Layer 3: Optional full LLM diagnostic fallback
      if (typeof layer3Diagnose === 'function') {
        const l3 = await layer3Diagnose({ stepKey, goalDescription, compactNodes, url });
        if (l3?.refId && compactNodes.some((n) => n.refId === l3.refId)) {
          const picked = compactNodes.find((n) => n.refId === l3.refId);
          const learnedHint = String(l3.learnedHint || picked?.name || picked?.placeholder || '').trim();
          if (learnedHint && !UNSAFE_HINT_RE.test(learnedHint)) {
            recordLearnedFlowHint(stepKey, learnedHint, {
              layer: 'layer3_llm',
              detectedAt,
              reason: String(l3.reason || 'Layer 3 LLM diagnostic recovery'),
              causalLink: `Layer 1+2 miss on ${stepKey} -> Layer 3 LLM -> locked "${learnedHint}"`,
              storePath,
            });
          }
          return {
            healed: true,
            layer: 'layer3_llm',
            refId: l3.refId,
            learnedHint,
            reason: l3.reason || '',
          };
        }
      }

      return { healed: false, layer: 'none' };
    },
  };
}
