import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';
import { generatePkcePair, runBrowserAgentTurn } from '../shared/ai-client.mjs';

function createTestEnv() {
  const instances = new Map();
  function createSqlAdapter() {
    const db = new DatabaseSync(':memory:');
    return {
      exec(sql, ...params) {
        if (params.length === 0 && sql.trim().includes(';\n')) {
          db.exec(sql);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(sql);
        if (/^\s*SELECT\b/i.test(sql)) {
          const rows = stmt.all(...params);
          return { toArray: () => rows, one: () => rows[0] };
        }
        stmt.run(...params);
        return { toArray: () => [] };
      },
    };
  }
  return {
    BRIDGE_VAULT_SECRET: 'test-vault-secret-32-bytes-minimum',
    WORKSPACE_RELAY: {
      getByName(name) {
        if (!instances.has(name)) {
          const ctx = { storage: { sql: createSqlAdapter() }, getWebSockets: () => [] };
          instances.set(name, new WorkspaceRelayDO(ctx, { BRIDGE_VAULT_SECRET: 'test-vault-secret-32-bytes-minimum' }));
        }
        const inst = instances.get(name);
        return { fetch: (req) => inst.fetch(req) };
      },
    },
  };
}

test('OAuth 2.1 discovery, dynamic registration, PKCE S256 token exchange, and /mcp access', async () => {
  const env = createTestEnv();

  // 1. /mcp without token advertises RFC 9728 resource_metadata
  const unauthMcp = await worker.fetch(new Request('https://bridge.agentmine.org/mcp', { method: 'POST' }), env);
  assert.equal(unauthMcp.status, 401);
  assert.match(unauthMcp.headers.get('WWW-Authenticate') || '', /oauth-protected-resource/);

  // 2. Discovery metadata endpoints
  const prRes = await worker.fetch(new Request('https://bridge.agentmine.org/.well-known/oauth-protected-resource'), env);
  const prJson = await prRes.json();
  assert.equal(prJson.resource, 'https://bridge.agentmine.org/mcp');

  const asRes = await worker.fetch(new Request('https://bridge.agentmine.org/.well-known/oauth-authorization-server'), env);
  const asJson = await asRes.json();
  assert.equal(asJson.token_endpoint, 'https://bridge.agentmine.org/oauth/token');
  assert.deepEqual(asJson.code_challenge_methods_supported, ['S256']);

  // 3. Dynamic Client Registration
  const regRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude Web', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }),
    }),
    env
  );
  assert.equal(regRes.status, 201);
  const reg = await regRes.json();
  assert.ok(reg.client_id.startsWith('abb_cid_'));

  // 4. Create workspace + issue PKCE authorization code
  const wsRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/api/v1/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'OAuth Studio', ownerName: 'Founder' }),
    }),
    env
  );
  const ws = await wsRes.json();
  const { verifier, challenge } = await generatePkcePair();

  const authRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/oauth/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ws.owner.token}` },
      body: JSON.stringify({
        client_id: reg.client_id,
        client_name: 'Claude Web',
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        code_challenge: challenge,
        role: 'operator',
        allowed_domains: 'business.facebook.com',
      }),
    }),
    env
  );
  assert.equal(authRes.status, 200);
  const authJson = await authRes.json();
  assert.ok(authJson.code.startsWith(`abb_code_${ws.workspace.id}_`));

  // 5. Wrong PKCE verifier is rejected (and burns code) -> issue fresh code and succeed
  const badEx = await worker.fetch(
    new Request('https://bridge.agentmine.org/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: authJson.code,
        code_verifier: 'wrong-verifier',
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      }),
    }),
    env
  );
  assert.equal(badEx.status, 400);

  const authRes2 = await worker.fetch(
    new Request('https://bridge.agentmine.org/oauth/authorize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ws.owner.token}` },
      body: JSON.stringify({
        client_id: reg.client_id,
        client_name: 'Claude Web',
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        code_challenge: challenge,
        role: 'operator',
      }),
    }),
    env
  );
  const authJson2 = await authRes2.json();

  const tokRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: authJson2.code,
        code_verifier: verifier,
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      }).toString(),
    }),
    env
  );
  assert.equal(tokRes.status, 200);
  const tok = await tokRes.json();
  assert.ok(tok.access_token.startsWith(`abb_agt_${ws.workspace.id}_`));

  // 6. Use OAuth Bearer token against /mcp tools/list
  const mcpRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok.access_token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    }),
    env
  );
  assert.equal(mcpRes.status, 200);
  const mcpJson = await mcpRes.json();
  assert.ok(Array.isArray(mcpJson.result?.tools) && mcpJson.result.tools.length >= 4);
});

test('Cloud Relay v3 Graph API: zero-exposure encrypted Folder Keys, inheritance, Templates, and Shared Folder roles', async () => {
  const env = createTestEnv();
  const wsRes = await worker.fetch(
    new Request('https://bridge.agentmine.org/api/v1/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Agency Studio', ownerName: 'Owner' }),
    }),
    env
  );
  const ws = await wsRes.json();
  const wsId = ws.workspace.id;
  const authHeader = { 'Content-Type': 'application/json', Authorization: `Bearer ${ws.owner.token}` };

  // 1. Add Root Provider Key with raw API key -> NEVER returned in plaintext anywhere!
  const rawSecret = 'AIzaSy_SUPER_SECRET_KEY_987654321';
  const keyRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/graph/items`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        folderId: 'fld_root',
        type: 'key',
        name: 'Gemini Decisions Primary',
        apiKey: rawSecret,
        meta: {
          label: 'Gemini Decisions Primary',
          provider: 'gemini_decisions',
          apiUrl: 'https://generativelanguage.googleapis.com/v1beta',
          modelId: 'gemini-decisions-v1',
          layer: 'L2',
        },
      }),
    }),
    env
  );
  assert.equal(keyRes.status, 201);
  const keyText = await keyRes.text();
  assert.equal(keyText.includes(rawSecret), false, 'Raw provider API key must NEVER appear in API responses');
  assert.match(keyText, /AIza••••4321/);

  // 2. Apply Facebook Video Scheduler Template -> creates folder, rule, AND syncs business.facebook.com to policies
  const tplRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/graph/templates/apply`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ templateId: 'facebook-video-scheduler' }),
    }),
    env
  );
  assert.equal(tplRes.status, 201);
  const tplJson = await tplRes.json();
  const fbFolderId = tplJson.applied.folder.id;

  // 3. Facebook folder inherits Root's L2 Gemini Decisions key automatically
  const provRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/graph/resolve-providers?folderId=${encodeURIComponent(fbFolderId)}`, {
      headers: authHeader,
    }),
    env
  );
  const provJson = await provRes.json();
  assert.equal(provJson.resolved.inherited, true);
  assert.equal(provJson.resolved.providers[0].layer, 'L2');
  assert.equal(provJson.resolved.providers[0].modelId, 'gemini-decisions-v1');

  // 4. Share the folder with an Operator teammate
  const shareRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/graph/folders/${encodeURIComponent(fbFolderId)}/members`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ name: 'Alice VA', email: 'alice@studio.co', role: 'operator' }),
    }),
    env
  );
  assert.equal(shareRes.status, 201);
  const shareJson = await shareRes.json();
  assert.equal(shareJson.folder.shared, true);
  assert.equal(shareJson.folder.members[0].role, 'operator');

  // 5. Overview includes v3 graph AND synced business.facebook.com policy (with zero raw secrets)
  const ovRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/overview`, { headers: authHeader }),
    env
  );
  const ovText = await ovRes.text();
  assert.equal(ovText.includes(rawSecret), false);
  const ov = JSON.parse(ovText);
  assert.ok(ov.policies['business.facebook.com']);
  assert.ok(ov.graph.rules.length >= 1);
});

test('Mid-run Engine Hot-Swap (L3 -> L2) and Live Read-Only Clamp in runBrowserAgentTurn', async () => {
  const liveState = { readOnly: false, preferredLayer: 'L3' };
  const callsMade = [];

  const mockFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const model = body.model || (String(url).includes('gemini-decisions') ? 'gemini-decisions-v1' : 'unknown');
    callsMade.push(model);

    if (callsMade.length === 1) {
      // Step 1 (L3): asks to list tabs; after step 1 user hot-swaps to L2 + enables Read-Only clamp!
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: '',
                tool_calls: [{ id: 'tc1', function: { name: 'browser_list_tabs', arguments: '{}' } }],
              },
            },
          ],
        }),
      };
    }
    if (callsMade.length === 2) {
      // Step 2 (hot-swapped to L2!): tries a mutating click -> must be blocked by Read-Only clamp!
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ functionCall: { name: 'browser_act', args: { tabId: 7, action: 'click', refId: 'b1' } } }],
              },
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Stopped writes because Read-Only clamp is active.' }] } }],
      }),
    };
  };

  const providers = [
    {
      id: 'k_l3',
      label: 'OpenAI L3',
      provider: 'openai',
      apiUrl: 'https://api.openai.com/v1',
      modelId: 'gpt-4.1-mini',
      layer: 'L3',
      apiKey: 'sk-test',
    },
    {
      id: 'k_l2',
      label: 'Gemini Decisions L2',
      provider: 'gemini_decisions',
      apiUrl: 'https://generativelanguage.googleapis.com/v1beta',
      modelId: 'gemini-decisions-v1',
      layer: 'L2',
      apiKey: 'AIza-test',
    },
  ];

  const turn = await runBrowserAgentTurn({
    providers,
    getLiveOverrides: () => liveState,
    userPrompt: 'Check Facebook tabs and click Schedule',
    role: 'operator',
    fetchImpl: mockFetch,
    executeTool: async (name) => {
      if (name === 'browser_list_tabs') {
        // User taps "Switch to L2 + Read Only" mid-run!
        liveState.preferredLayer = 'L2';
        liveState.readOnly = true;
        return { ok: true, tabs: [{ tabId: 7, hostname: 'business.facebook.com' }] };
      }
      throw new Error('Mutating tool must never execute while Read-Only clamp is active');
    },
  });

  assert.equal(callsMade[0], 'gpt-4.1-mini', 'Step 1 started on L3');
  assert.equal(callsMade[1], 'gemini-decisions-v1', 'Step 2 hot-swapped immediately to L2 Decisions');
  assert.equal(turn.toolLog[1].result.code, 'READ_ONLY_CLAMP_ACTIVE', 'Mutating click blocked by live Read-Only clamp');
});
