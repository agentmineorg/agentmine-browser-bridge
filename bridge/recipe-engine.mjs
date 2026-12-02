import fs from 'node:fs';
import path from 'node:path';
import { isOriginBlocked, RISK_LEVELS } from './policy.mjs';

const SUPPORTED_STEP_ACTIONS = new Set([
  'ensure_tab',
  'snapshot',
  'fill_role',
  'click_role',
  'select_role',
  'wait_for',
  'wait_media_ready',
  'download_media',
  'capture_secret',
  'request_human_step',
  'confirm_step',
  'scroll',
]);

export function validateRecipe(recipe) {
  const errors = [];
  if (!recipe || typeof recipe !== 'object') {
    return { valid: false, errors: ['Recipe must be a JSON object.'] };
  }
  if (!recipe.id || typeof recipe.id !== 'string' || !/^[a-z0-9._-]+$/i.test(recipe.id)) {
    errors.push('Recipe must have a valid string "id" (alphanumeric, dots, dashes, underscores).');
  }
  if (!recipe.origin || typeof recipe.origin !== 'string') {
    errors.push('Recipe must declare a valid "origin" (e.g. "https://labs.google").');
  } else {
    const blocked = isOriginBlocked(recipe.origin);
    if (blocked.blocked) {
      errors.push(`Recipe origin "${recipe.origin}" is blocked: ${blocked.reason}`);
    }
  }
  const validRisks = new Set([RISK_LEVELS.AUTONOMOUS, RISK_LEVELS.CONFIRM]);
  if (!validRisks.has(recipe.risk)) {
    errors.push('Recipe "risk" must be "autonomous" or "confirm" (blocked recipes cannot run).');
  }
  if (!Array.isArray(recipe.inputs)) {
    errors.push('Recipe "inputs" must be an array of input names.');
  }
  if (!Array.isArray(recipe.steps) || recipe.steps.length === 0) {
    errors.push('Recipe "steps" must be a non-empty array.');
  } else {
    recipe.steps.forEach((step, idx) => {
      if (!step || typeof step !== 'object' || !SUPPORTED_STEP_ACTIONS.has(step.action)) {
        errors.push(
          `Step ${idx} has unsupported action "${step?.action}". Allowed: ${[...SUPPORTED_STEP_ACTIONS].join(', ')}`
        );
      }
    });
  }
  if (!Array.isArray(recipe.outputs)) {
    errors.push('Recipe "outputs" must be an array of output names.');
  }
  return { valid: errors.length === 0, errors };
}

export function loadRecipesFromDir(recipesDir) {
  const map = new Map();
  if (!recipesDir || !fs.existsSync(recipesDir)) return map;
  const entries = fs.readdirSync(recipesDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const fullPath = path.join(recipesDir, entry.name);
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const check = validateRecipe(raw);
    if (!check.valid) {
      throw new Error(`Invalid recipe "${entry.name}": ${check.errors.join('; ')}`);
    }
    map.set(raw.id, { ...raw, _filePath: fullPath });
  }
  return map;
}

export function interpolateTemplate(value, vars = {}, optional = false) {
  if (typeof value !== 'string') return value;
  return value.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    if (optional) return '';
    throw new Error(`Missing required recipe input "${key}" for placeholder ${match}.`);
  });
}

/**
 * Find the best matching node from a compact ARIA snapshot by role + nameHint.
 */
export function matchSnapshotNode(nodes = [], { role, nameHint, labelHint } = {}) {
  const wantRole = role ? String(role).toLowerCase() : null;
  const hint = (nameHint || labelHint || '').toLowerCase().trim();

  const candidates = nodes.filter((node) => {
    if (!node || !node.refId) return false;
    if (wantRole) {
      const nodeRole = String(node.role || '').toLowerCase();
      const roleAliases = {
        textbox: ['textbox', 'searchbox', 'textarea', 'input'],
        button: ['button', 'menuitem', 'tab'],
        combobox: ['combobox', 'listbox', 'select'],
      };
      const acceptable = roleAliases[wantRole] || [wantRole];
      if (!acceptable.includes(nodeRole)) return false;
    }
    return true;
  });

  if (candidates.length === 0) return null;
  if (!hint) return candidates[0];

  // Exact match first, then substring match across name/placeholder/ariaLabel/text
  const exact = candidates.find((n) => {
    const fields = [n.name, n.label, n.placeholder, n.text].filter(Boolean).map((s) => String(s).toLowerCase().trim());
    return fields.includes(hint);
  });
  if (exact) return exact;

  const partial = candidates.find((n) => {
    const haystack = [n.name, n.label, n.placeholder, n.text].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(hint);
  });
  return partial || null;
}

/**
 * Execute a declarative Site Recipe using a provided async bridgeCall(method, params) adapter.
 */
export async function executeRecipe({
  recipe,
  inputs = {},
  tabId = null,
  bridgeCall,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  const check = validateRecipe(recipe);
  if (!check.valid) {
    throw new Error(`Cannot execute invalid recipe: ${check.errors.join('; ')}`);
  }

  const vars = {
    ...(recipe.defaults || {}),
    ...inputs,
  };

  let activeTabId = tabId;
  let lastSnapshot = null;
  const outputs = {};
  const trace = [];

  async function refreshSnapshot() {
    if (!activeTabId) {
      throw new Error('No active tabId resolved yet; ensure_tab step must run first or pass tabId.');
    }
    const snap = await bridgeCall('browser_snapshot_a11y', { tabId: activeTabId });
    lastSnapshot = snap;
    return snap;
  }

  function extractNodes(snap) {
    if (!snap) return [];
    if (Array.isArray(snap.nodes)) return snap.nodes;
    if (snap.data && Array.isArray(snap.data.nodes)) return snap.data.nodes;
    return [];
  }

  function checkHumanChallenge(snap) {
    const payload = snap?.data || snap || {};
    return payload.humanChallenge || null;
  }

  for (let i = 0; i < recipe.steps.length; i++) {
    const step = recipe.steps[i];
    const stepRecord = { index: i, action: step.action, status: 'ok' };

    if (step.whenInput && !vars[step.whenInput]) {
      stepRecord.status = 'skipped';
      stepRecord.reason = `Optional input "${step.whenInput}" not provided.`;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'ensure_tab') {
      const targetUrl = interpolateTemplate(step.url, vars);
      const tabResult = await bridgeCall('browser_ensure_tab', {
        url: targetUrl,
        origin: recipe.origin,
        tabId: activeTabId,
      });
      activeTabId = tabResult.tabId;
      stepRecord.tabId = activeTabId;
      stepRecord.url = tabResult.url || targetUrl;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'snapshot') {
      await refreshSnapshot();
      const challenge = checkHumanChallenge(lastSnapshot);
      if (challenge?.detected) {
        const paused = await bridgeCall('browser_request_human_step', {
          tabId: activeTabId,
          reason: challenge.type || 'human_verification',
          instructions:
            challenge.message ||
            'Human verification (login, 2FA, or CAPTCHA) detected. Complete it in the browser and resume.',
        });
        stepRecord.status = 'paused_for_human';
        stepRecord.humanStep = paused;
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'paused_for_human',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          humanStep: paused,
          trace,
          outputs,
        };
      }
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'confirm_step') {
      const message = interpolateTemplate(step.message || 'Confirm sensitive recipe step', vars, true);
      const confirmRes = await bridgeCall('browser_confirm_action', {
        tabId: activeTabId,
        action: 'recipe_confirm',
        summary: message,
        recipeId: recipe.id,
      });
      if (!confirmRes?.approved) {
        stepRecord.status = 'denied';
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'user_denied',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          message: 'User denied confirmation for recipe step.',
          trace,
          outputs,
        };
      }
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'request_human_step') {
      const reason = interpolateTemplate(step.reason || 'manual_step', vars, true);
      const instructions = interpolateTemplate(step.instructions || 'Complete the step in the browser.', vars, true);
      const humanRes = await bridgeCall('browser_request_human_step', {
        tabId: activeTabId,
        reason,
        instructions,
        timeoutSec: step.timeoutSec || 180,
      });
      stepRecord.humanStep = humanRes;
      if (humanRes?.status !== 'resumed' && humanRes?.status !== 'completed') {
        stepRecord.status = 'paused_for_human';
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'paused_for_human',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          humanStep: humanRes,
          trace,
          outputs,
        };
      }
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'fill_role' || step.action === 'click_role' || step.action === 'select_role') {
      const snap = await refreshSnapshot();
      const challenge = checkHumanChallenge(snap);
      if (challenge?.detected) {
        const paused = await bridgeCall('browser_request_human_step', {
          tabId: activeTabId,
          reason: challenge.type || 'human_verification',
          instructions:
            challenge.message ||
            'Detected login, 2FA, or CAPTCHA gate. Please complete it manually and resume.',
        });
        stepRecord.status = 'paused_for_human';
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'paused_for_human',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          humanStep: paused,
          trace,
          outputs,
        };
      }

      const nodes = extractNodes(snap);
      const nameHint = step.nameHint ? interpolateTemplate(step.nameHint, vars, true) : undefined;
      const matched = matchSnapshotNode(nodes, {
        role: step.role,
        nameHint,
        labelHint: step.labelHint ? interpolateTemplate(step.labelHint, vars, true) : undefined,
      });

      if (!matched) {
        if (step.optional) {
          stepRecord.status = 'skipped';
          stepRecord.reason = `Optional element not found (role=${step.role}, nameHint=${nameHint || ''}).`;
          trace.push(stepRecord);
          continue;
        }
        stepRecord.status = 'ui_drift_fallback';
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'ui_drift_fallback',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          failedStep: step,
          message: `UI element not found for step ${i} (${step.action}: role="${step.role}", nameHint="${nameHint || ''}"). Inspect latestSnapshot, complete via browser_act, and patch the recipe.`,
          latestSnapshot: snap,
          suggestedPatchHint: {
            stepIndex: i,
            availableRoles: [...new Set(nodes.map((n) => n.role))],
            candidateCount: nodes.length,
          },
          trace,
          outputs,
        };
      }

      const actType =
        step.action === 'fill_role'
          ? 'fill'
          : step.action === 'click_role'
            ? 'click'
            : 'select';

      const actValue =
        step.value !== undefined ? interpolateTemplate(step.value, vars, Boolean(step.optional)) : undefined;

      const actRes = await bridgeCall('browser_act', {
        tabId: activeTabId,
        action: actType,
        refId: matched.refId,
        value: actValue,
        requiresConfirm: Boolean(step.requiresConfirm || recipe.risk === RISK_LEVELS.CONFIRM),
      });

      stepRecord.refId = matched.refId;
      stepRecord.result = actRes;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'wait_for') {
      const value = step.text
        ? interpolateTemplate(step.text, vars, true)
        : step.selector
          ? interpolateTemplate(step.selector, vars, true)
          : '';
      const res = await bridgeCall('browser_act', {
        tabId: activeTabId,
        action: 'wait_for',
        value,
        timeoutMs: (step.timeoutSec || 30) * 1000,
      });
      stepRecord.result = res;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'scroll') {
      const res = await bridgeCall('browser_act', {
        tabId: activeTabId,
        action: 'scroll',
        value: step.direction || 'down',
      });
      stepRecord.result = res;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'wait_media_ready') {
      const timeoutSec = Number(step.timeoutSec || 180);
      const pollIntervalMs = Number(step.pollIntervalMs || 1500);
      const readyHint = (step.readyHint || 'download').toLowerCase();
      const deadline = Date.now() + timeoutSec * 1000;
      let mediaReady = false;
      let detectedDurationSec = null;

      while (Date.now() <= deadline) {
        const snap = await refreshSnapshot();
        const challenge = checkHumanChallenge(snap);
        if (challenge?.detected) {
          const paused = await bridgeCall('browser_request_human_step', {
            tabId: activeTabId,
            reason: challenge.type || 'human_verification',
            instructions: challenge.message || 'Verification required while waiting for media.',
          });
          stepRecord.status = 'paused_for_human';
          trace.push(stepRecord);
          return {
            ok: false,
            status: 'paused_for_human',
            recipeId: recipe.id,
            tabId: activeTabId,
            failedStepIndex: i,
            humanStep: paused,
            trace,
            outputs,
          };
        }

        const payload = snap?.data || snap || {};
        const nodes = extractNodes(snap);
        const mediaInfo = payload.media || {};
        const downloadBtn = matchSnapshotNode(nodes, { role: 'button', nameHint: readyHint });
        if (mediaInfo.ready || downloadBtn) {
          mediaReady = true;
          detectedDurationSec = mediaInfo.durationSec ?? vars.durationSec ?? null;
          break;
        }
        if (Date.now() + pollIntervalMs > deadline) break;
        await sleep(pollIntervalMs);
      }

      if (!mediaReady) {
        stepRecord.status = 'timeout';
        trace.push(stepRecord);
        return {
          ok: false,
          status: 'timeout',
          recipeId: recipe.id,
          tabId: activeTabId,
          failedStepIndex: i,
          message: `Timed out after ${timeoutSec}s waiting for media to become ready.`,
          latestSnapshot: lastSnapshot,
          trace,
          outputs,
        };
      }
      if (detectedDurationSec !== null) {
        outputs.durationSec = detectedDurationSec;
      }
      stepRecord.durationSec = detectedDurationSec;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'download_media') {
      const targetRaw = interpolateTemplate(step.to || '{{outputPath}}', vars);
      const isFileTarget = path.extname(targetRaw).length > 0;
      const destinationDir = isFileTarget ? path.dirname(targetRaw) : targetRaw;
      const filename = isFileTarget ? path.basename(targetRaw) : undefined;

      // Optionally trigger download button before intercepting
      if (step.triggerNameHint) {
        const snap = await refreshSnapshot();
        const btn = matchSnapshotNode(extractNodes(snap), {
          role: step.triggerRole || 'button',
          nameHint: interpolateTemplate(step.triggerNameHint, vars, true),
        });
        if (btn) {
          await bridgeCall('browser_act', {
            tabId: activeTabId,
            action: 'click',
            refId: btn.refId,
          });
        }
      }

      const dlRes = await bridgeCall('browser_download_to', {
        tabId: activeTabId,
        destinationDir,
        filename,
        timeoutSec: step.timeoutSec || 120,
      });
      outputs.filePath = dlRes.filePath || dlRes.targetPath || targetRaw;
      if (dlRes.durationSec !== undefined && outputs.durationSec === undefined) {
        outputs.durationSec = dlRes.durationSec;
      }
      stepRecord.filePath = outputs.filePath;
      trace.push(stepRecord);
      continue;
    }

    if (step.action === 'capture_secret') {
      const secretName = interpolateTemplate(step.secretName || '{{secretName}}', vars);
      const description = interpolateTemplate(
        step.description || `Captured by recipe ${recipe.id}`,
        vars,
        true
      );
      let refId = step.refId || undefined;
      if (!refId && step.nameHint) {
        const snap = await refreshSnapshot();
        const node = matchSnapshotNode(extractNodes(snap), {
          role: step.role,
          nameHint: interpolateTemplate(step.nameHint, vars, true),
        });
        if (node) refId = node.refId;
      }

      const capRes = await bridgeCall('browser_capture_secret_to_vault', {
        tabId: activeTabId,
        secretName,
        refId,
        cssSelector: step.cssSelector ? interpolateTemplate(step.cssSelector, vars, true) : undefined,
        description,
      });
      outputs.saved = Boolean(capRes.saved);
      outputs.secretName = capRes.name || secretName;
      outputs.masked = capRes.masked || null;
      stepRecord.secret = { saved: outputs.saved, name: outputs.secretName, masked: outputs.masked };
      trace.push(stepRecord);
      continue;
    }
  }

  if (recipe.provider) {
    outputs.provider = recipe.provider;
  }

  return {
    ok: true,
    status: 'completed',
    recipeId: recipe.id,
    tabId: activeTabId,
    outputs,
    trace,
  };
}
