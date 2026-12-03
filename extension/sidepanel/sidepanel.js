import {
  PROVIDER_PRESETS,
  generatePkcePair,
  runBrowserAgentTurn,
} from '../shared/ai-client.js';

const el = (id) => document.getElementById(id);
const sendBg = (msg) => chrome.runtime.sendMessage(msg);
const EXT_VERSION = chrome.runtime.getManifest?.()?.version || 'dev';
const spVerBadge = el('sp-version-badge');
if (spVerBadge) spVerBadge.textContent = `v${EXT_VERSION}`;

let aiConfig = {
  provider: 'gemini',
  baseUrl: PROVIDER_PRESETS.gemini.baseUrl,
  model: PROVIDER_PRESETS.gemini.defaultModel,
  apiKey: '',
  role: 'analyst',
};

let chatHistory = [];
let busy = false;

function populateProviders() {
  const sel = el('cfg-provider');
  sel.textContent = '';
  for (const preset of Object.values(PROVIDER_PRESETS)) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = preset.label;
    sel.appendChild(opt);
  }
}

function applyPresetFields(providerId, keepExistingKey = true) {
  const preset = PROVIDER_PRESETS[providerId] || PROVIDER_PRESETS.gemini;
  el('cfg-provider').value = preset.id;
  el('cfg-base-url').value = aiConfig.provider === preset.id && aiConfig.baseUrl ? aiConfig.baseUrl : preset.baseUrl;
  el('cfg-model').value = aiConfig.provider === preset.id && aiConfig.model ? aiConfig.model : preset.defaultModel;
  el('cfg-api-key').placeholder = preset.keyPlaceholder;
  if (!keepExistingKey) el('cfg-api-key').value = '';
  el('oauth-openrouter-box').classList.toggle('hidden', preset.id !== 'openrouter');
}

function updateHeaderStatus() {
  const preset = PROVIDER_PRESETS[aiConfig.provider] || PROVIDER_PRESETS.gemini;
  const ready = !preset.requiresKey || Boolean(aiConfig.apiKey);
  el('sp-status-line').textContent = ready
    ? `${preset.id} (${aiConfig.model}) · Rol ${aiConfig.role}`
    : `Sin credencial (${preset.id}) · Configura en 🔑 Credenciales IA`;
  el('sp-role-select').value = aiConfig.role || 'analyst';
}

function appendChatMessage(kind, text) {
  const log = el('chat-log');
  const div = document.createElement('div');
  div.className = `msg msg-${kind}`;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

async function loadConfig() {
  const res = await sendBg({ type: 'abb_get_ai_config' });
  if (res?.ok && res.config) {
    aiConfig = { ...aiConfig, ...res.config };
  }
  applyPresetFields(aiConfig.provider, true);
  el('cfg-api-key').value = aiConfig.apiKey || '';
  updateHeaderStatus();
}

async function saveConfig() {
  aiConfig = {
    provider: el('cfg-provider').value,
    baseUrl: el('cfg-base-url').value.trim(),
    model: el('cfg-model').value.trim(),
    apiKey: el('cfg-api-key').value.trim(),
    role: el('sp-role-select').value || aiConfig.role || 'analyst',
  };
  await sendBg({ type: 'abb_save_ai_config', config: aiConfig });
  updateHeaderStatus();
  const fb = el('cfg-feedback');
  fb.textContent = '✓ Credenciales guardadas localmente en tu navegador.';
  fb.classList.remove('hidden');
  setTimeout(() => fb.classList.add('hidden'), 2500);
}

async function refreshAudit() {
  const res = await sendBg({ type: 'abb_get_state' });
  const list = el('audit-list');
  list.textContent = '';
  const items = res?.state?.auditLog || [];
  if (items.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Sin eventos registrados todavía.';
    list.appendChild(p);
    return;
  }
  for (const ev of items) {
    const row = document.createElement('div');
    row.className = 'audit-row';

    const top = document.createElement('div');
    top.className = 'top';
    const left = document.createElement('span');
    left.textContent = `${ev.agentName || ev.agentId} (${ev.role}) → ${ev.method}`;
    const right = document.createElement('span');
    right.className = ev.status === 'ok' ? 'status-ok' : 'status-denied';
    right.textContent = ev.status;
    top.append(left, right);

    const detail = document.createElement('div');
    detail.className = 'muted';
    detail.textContent = `${ev.domain || '—'} · ${ev.detail || ''}`;

    row.append(top, detail);
    list.appendChild(row);
  }
}

async function handleSendPrompt(promptText) {
  const text = String(promptText || '').trim();
  if (!text || busy) return;
  busy = true;
  el('chat-send-btn').disabled = true;
  appendChatMessage('user', text);

  try {
    const out = await runBrowserAgentTurn({
      config: aiConfig,
      history: chatHistory,
      userPrompt: text,
      role: el('sp-role-select').value || 'analyst',
      executeTool: async (method, params) => {
        return await sendBg({ type: 'abb_local_rpc', method, params });
      },
      onToolEvent: (evt) => {
        if (evt.phase === 'start') {
          appendChatMessage('tool', `⚙ ${evt.name}(${JSON.stringify(evt.args || {})})`);
        } else if (evt.phase === 'done' && evt.result?.ok === false) {
          appendChatMessage('error', `⛔ ${evt.name}: [${evt.result.code || 'ERROR'}] ${evt.result.error}`);
        }
      },
    });
    chatHistory = out.messages.slice(-16);
    appendChatMessage('assistant', out.finalText);
  } catch (err) {
    appendChatMessage('error', `Error: ${err?.message || String(err)}`);
  } finally {
    busy = false;
    el('chat-send-btn').disabled = false;
    refreshAudit().catch(() => {});
  }
}

// Tab switching
for (const btn of document.querySelectorAll('.sp-tab')) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.tab;
    document.querySelectorAll('.sp-tab').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.sp-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${id}`));
    if (id === 'audit') refreshAudit().catch(() => {});
  });
}

el('cfg-provider').addEventListener('change', (e) => {
  applyPresetFields(e.target.value, true);
});

el('sp-role-select').addEventListener('change', async (e) => {
  aiConfig.role = e.target.value;
  await sendBg({ type: 'abb_save_ai_config', config: aiConfig });
  updateHeaderStatus();
});

el('cfg-save-btn').addEventListener('click', () => {
  saveConfig().catch(() => {});
});

el('cfg-clear-btn').addEventListener('click', async () => {
  el('cfg-api-key').value = '';
  aiConfig.apiKey = '';
  await sendBg({ type: 'abb_save_ai_config', config: aiConfig });
  updateHeaderStatus();
});

// OpenRouter PKCE OAuth 1-click flow
el('openrouter-oauth-btn')?.addEventListener('click', async () => {
  try {
    const { verifier, challenge } = await generatePkcePair();
    const callbackUrl = 'https://bridge.agentmine.org/console?oauth=openrouter';
    await chrome.storage.local.set({ abb_pkce_verifier: verifier });
    const authUrl = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callbackUrl)}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`;
    await chrome.tabs.create({ url: authUrl });
    const fb = el('cfg-feedback');
    fb.textContent = 'Flujo OAuth abierto. Al finalizar, pega el código o la clave obtenida aquí.';
    fb.classList.remove('hidden');
  } catch (err) {
    const fb = el('cfg-feedback');
    fb.textContent = `Error OAuth: ${err.message}`;
    fb.classList.remove('hidden');
  }
});

el('chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = el('chat-input');
  const val = input.value.trim();
  if (!val) return;
  input.value = '';
  handleSendPrompt(val);
});

for (const chip of document.querySelectorAll('.chip')) {
  chip.addEventListener('click', () => {
    handleSendPrompt(chip.dataset.prompt || '');
  });
}

el('audit-refresh-btn').addEventListener('click', () => {
  refreshAudit().catch(() => {});
});

populateProviders();
loadConfig().catch(() => {});
refreshAudit().catch(() => {});
