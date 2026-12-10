import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker, { WorkspaceRelayDO } from '../site/src/index.js';
import { authorizePrincipalAction } from '../extension/shared/rbac.js';
import { runBrowserAgentTurn } from '../extension/shared/ai-client.js';

// Lightweight Cloudflare Durable Object SQLite + WebSocket harness for pure Node 24 testing
class FakeWebSocket {
  constructor() {
    this.peer = null;
    this.sent = [];
    this.listeners = new Map();
    this.closed = false;
    this._attachment = null;
  }
  accept() {}
  serializeAttachment(obj) { this._attachment = structuredClone(obj); }
  deserializeAttachment() { return this._attachment; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  send(data) {
    this.sent.push(data);
    if (this.peer && !this.peer.closed) {
      for (const fn of this.peer.listeners.get('message') || []) {
        fn({ data });
      }
    }
  }
  close() {
    this.closed = true;
  }
}

function createFakeDoEnv() {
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
        const isSelect = /^\s*SELECT\b/i.test(sql);
        if (isSelect) {
          const rows = stmt.all(...params);
          return { toArray: () => rows, one: () => rows[0] };
        }
        stmt.run(...params);
        return { toArray: () => [] };
      },
    };
  }

  return {
    WORKSPACE_RELAY: {
      getByName(name) {
        if (!instances.has(name)) {
          const wsList = [];
          const ctx = {
            storage: { sql: createSqlAdapter() },
            acceptWebSocket(ws, tags = []) {
              ws.__tags = tags;
              wsList.push(ws);
            },
            getWebSockets(tag) {
              return wsList.filter((w) => !w.closed && (!tag || (w.__tags || []).includes(tag)));
            },
          };
          const doInstance = new WorkspaceRelayDO(ctx, {});
          instances.set(name, { doInstance, ctx });
        }
        const entry = instances.get(name);
        return {
          fetch: (req) => entry.doInstance.fetch(req),
          _do: entry.doInstance,
        };
      },
    },
    _instances: instances,
  };
}

test('RBAC engine enforces granular capabilities per role and Spanish/X publish gates', () => {
  const analyst = { agentId: 'a1', name: 'X Reader', role: 'analyst' };
  const drafter = { agentId: 'a2', name: 'X Drafter', role: 'drafter' };
  const operator = { agentId: 'a3', name: 'Ops Bot', role: 'operator' };
  const publisher = { agentId: 'a4', name: 'Pub Bot', role: 'publisher' };
  const scoped = { agentId: 'a5', name: 'Only X', role: 'operator', allowedDomains: ['x.com'] };

  // Analyst: read/scroll allowed, fill/click denied
  assert.equal(authorizePrincipalAction({ principal: analyst, method: 'browser_snapshot_a11y', hostname: 'x.com' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: analyst, method: 'browser_act', params: { action: 'scroll' }, hostname: 'x.com' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: analyst, method: 'browser_act', params: { action: 'fill' }, hostname: 'x.com' }).code, 'RBAC_CAPABILITY_DENIED');

  // Drafter: fill allowed, click denied
  assert.equal(authorizePrincipalAction({ principal: drafter, method: 'browser_act', params: { action: 'fill' }, hostname: 'x.com' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: drafter, method: 'browser_act', params: { action: 'click' }, hostname: 'x.com', targetLabel: 'Next' }).code, 'RBAC_CAPABILITY_DENIED');

  // Operator: regular click allowed, but Post / Postear / Responder requires publish role!
  assert.equal(authorizePrincipalAction({ principal: operator, method: 'browser_act', params: { action: 'click' }, hostname: 'x.com', targetLabel: 'Show more' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: operator, method: 'browser_act', params: { action: 'click' }, hostname: 'x.com', targetLabel: 'Postear' }).code, 'RBAC_CAPABILITY_DENIED');
  assert.equal(authorizePrincipalAction({ principal: operator, method: 'browser_act', params: { action: 'click' }, hostname: 'x.com', targetLabel: 'Post' }).code, 'RBAC_CAPABILITY_DENIED');

  // Publisher: allowed to request Postear click, allowed browser_upload_tab_media, still denied secret capture
  assert.equal(authorizePrincipalAction({ principal: publisher, method: 'browser_act', params: { action: 'click' }, hostname: 'x.com', targetLabel: 'Postear' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: publisher, method: 'browser_upload_tab_media', hostname: 'labs.google' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: analyst, method: 'browser_upload_tab_media', hostname: 'labs.google' }).code, 'RBAC_CAPABILITY_DENIED');
  assert.equal(authorizePrincipalAction({ principal: publisher, method: 'browser_capture_secret_to_vault', hostname: 'x.com' }).code, 'RBAC_CAPABILITY_DENIED');

  // Domain-scoped agent
  assert.equal(authorizePrincipalAction({ principal: scoped, method: 'browser_snapshot_a11y', hostname: 'x.com' }).allowed, true);
  assert.equal(authorizePrincipalAction({ principal: scoped, method: 'browser_snapshot_a11y', hostname: 'labs.google' }).code, 'RBAC_DOMAIN_DENIED');
});

test('Multi-Admin Cloud Relay + Remote MCP + Live Policy Sync + Token Revocation E2E', async () => {
  const env = createFakeDoEnv();

  // Stub global WebSocketPair & Response(101) for Node test harness
  const prevWSPair = globalThis.WebSocketPair;
  let lastClientWs = null;
  let lastServerWs = null;
  globalThis.WebSocketPair = class {
    constructor() {
      const client = new FakeWebSocket();
      const server = new FakeWebSocket();
      client.peer = server;
      server.peer = client;
      lastClientWs = client;
      lastServerWs = server;
      return { 0: client, 1: server };
    }
  };

  try {
    // 1. Create workspace on bridge.agentmine.org
    const createRes = await worker.fetch(
      new Request('https://bridge.agentmine.org/api/v1/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'AgentMine HQ', ownerName: 'Founder', browserName: 'Brave Main' }),
      }),
      env
    );
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.ok, true);
    const wsId = created.workspace.id;
    const ownerToken = created.owner.token;
    const browserToken = created.browser.token;
    const analystToken = created.defaultAgent.token;

    // 1b. Overview returns accurate viewerKind & permissions, and rejects extension tokens cleanly
    const ownerOverviewRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/overview`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    assert.equal(ownerOverviewRes.status, 200);
    const ownerOverview = await ownerOverviewRes.json();
    assert.equal(ownerOverview.viewerKind, 'usr');
    assert.equal(ownerOverview.permissions.isAdmin, true);
    assert.equal(ownerOverview.permissions.canPairBrowser, true);

    const analystOverviewRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/overview`, {
        headers: { Authorization: `Bearer ${analystToken}` },
      }),
      env
    );
    assert.equal(analystOverviewRes.status, 200);
    const analystOverview = await analystOverviewRes.json();
    assert.equal(analystOverview.viewerKind, 'agt');
    assert.equal(analystOverview.permissions.isAdmin, false);
    assert.equal(analystOverview.permissions.canPairBrowser, false);

    const extOverviewRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/overview`, {
        headers: { Authorization: `Bearer ${browserToken}` },
      }),
      env
    );
    assert.equal(extOverviewRes.status, 403);

    // 2. Owner adds a Co-Admin and a Viewer (multi-admin / multi-user)
    const addAdminRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'Ops Co-Admin', role: 'admin' }),
      }),
      env
    );
    assert.equal(addAdminRes.status, 201);
    const coAdminToken = (await addAdminRes.json()).member.token;

    const addViewerRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'ReadOnly Guest', role: 'viewer' }),
      }),
      env
    );
    const viewerToken = (await addViewerRes.json()).member.token;

    // Viewer CANNOT create agents
    const deniedAgentRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({ name: 'Sneaky Bot', role: 'admin' }),
      }),
      env
    );
    assert.equal(deniedAgentRes.status, 403);

    // Co-Admin CAN create a domain-scoped drafter agent
    const drafterRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coAdminToken}` },
        body: JSON.stringify({ name: 'X Drafter Bot', role: 'drafter', allowedDomains: ['x.com'] }),
      }),
      env
    );
    assert.equal(drafterRes.status, 201);
    const drafterData = await drafterRes.json();
    assert.equal(drafterData.mcpConfig.url, 'https://bridge.agentmine.org/mcp');

    // 3. Connect simulated Chrome extension WebSocket via DO handler
    const doEntry = env.WORKSPACE_RELAY.getByName(wsId)._do;
    const origResponse = globalThis.Response;
    // Patch Response temporarily for status 101 in Node.js (Undici disallows status 101)
    let capturedWsStatus = null;
    globalThis.Response = class extends origResponse {
      constructor(body, init) {
        if (init?.status === 101) {
          capturedWsStatus = 101;
          super(null, { status: 200 });
          this.webSocket = init.webSocket;
          return;
        }
        super(body, init);
      }
    };
    try {
      await worker.fetch(
        new Request(`https://bridge.agentmine.org/ws/extension?token=${encodeURIComponent(browserToken)}&browserName=Brave`, {
          headers: { Upgrade: 'websocket' },
        }),
        env
      );
    } finally {
      globalThis.Response = origResponse;
    }
    assert.equal(capturedWsStatus, 101);
    assert.ok(lastClientWs && lastServerWs);

    // Wire extension mock responder on client WS
    const receivedByExtension = [];
    lastClientWs.addEventListener('message', ({ data }) => {
      const msg = JSON.parse(data);
      receivedByExtension.push(msg);
      if (msg.type === 'rpc_request') {
        if (msg.method === 'browser_list_tabs') {
          doEntry.webSocketMessage(
            lastServerWs,
            JSON.stringify({
              type: 'rpc_response',
              id: msg.id,
              ok: true,
              result: {
                tabs: [{ tabId: 42, title: 'X Home', url: 'https://x.com/home', policyLevel: 'confirm' }],
              },
            })
          );
        }
      }
    });

    // 4. Co-Admin pushes a workspace policy update -> live broadcast to extension!
    const polRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/policies`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coAdminToken}` },
        body: JSON.stringify({ policies: { 'x.com': { enabled: true, level: 'confirm' } } }),
      }),
      env
    );
    assert.equal(polRes.status, 200);
    assert.ok(receivedByExtension.some((m) => m.type === 'policy_sync' && m.policies['x.com']?.level === 'confirm'));

    // 5. External Agent calls Remote MCP at single URL https://bridge.agentmine.org/mcp
    const mcpInit = await worker.fetch(
      new Request('https://bridge.agentmine.org/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
      }),
      env
    );
    assert.equal(mcpInit.status, 200);
    const initJson = await mcpInit.json();
    assert.equal(initJson.result.serverInfo.name, 'agentmine-browser-bridge-cloud');

    // Analyst calls browser_list_tabs over Remote MCP -> routed to extension WS & returns tab 42
    const mcpTabs = await worker.fetch(
      new Request('https://bridge.agentmine.org/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'browser_list_tabs', arguments: { domainFilter: 'x.com' } },
        }),
      }),
      env
    );
    const tabsJson = await mcpTabs.json();
    assert.equal(tabsJson.result.isError, false);
    assert.equal(tabsJson.result.structuredContent.tabs[0].tabId, 42);

    // Analyst tries to click via Remote MCP -> blocked by Edge RBAC!
    const mcpClickDenied = await worker.fetch(
      new Request('https://bridge.agentmine.org/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'browser_act', arguments: { tabId: 42, action: 'click', refId: 'e1' } },
        }),
      }),
      env
    );
    const deniedJson = await mcpClickDenied.json();
    assert.equal(deniedJson.result.isError, true);
    assert.equal(deniedJson.result.structuredContent.code, 'RBAC_CAPABILITY_DENIED');

    // 6. Revoke drafter token -> immediate 401 on MCP
    const revRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/agents/${drafterData.agent.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${coAdminToken}` },
      }),
      env
    );
    assert.equal(revRes.status, 200);

    const afterRevoke = await worker.fetch(
      new Request('https://bridge.agentmine.org/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${drafterData.agent.token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
      }),
      env
    );
    assert.equal(afterRevoke.status, 401);

    // 6b. Pair a second browser, rename, rotate, revoke, reactivate, and delete permanently
    const pairRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/browsers/pairing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coAdminToken}` },
        body: JSON.stringify({ name: 'Office Chrome' }),
      }),
      env
    );
    assert.equal(pairRes.status, 201);
    const pairedBrowser = (await pairRes.json()).browser;
    assert.ok(pairedBrowser.token.startsWith('abb_ext_'));

    const renameBrowserRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/browsers/${pairedBrowser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coAdminToken}` },
        body: JSON.stringify({ name: 'Studio Brave', rotateToken: true }),
      }),
      env
    );
    assert.equal(renameBrowserRes.status, 200);
    const rotatedBrowser = (await renameBrowserRes.json()).browser;
    assert.equal(rotatedBrowser.name, 'Studio Brave');
    assert.notEqual(rotatedBrowser.token, pairedBrowser.token);

    const revBrowserRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/browsers/${pairedBrowser.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${coAdminToken}` },
      }),
      env
    );
    assert.equal(revBrowserRes.status, 200);

    const delBrowserPermRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/browsers/${pairedBrowser.id}?permanent=1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${coAdminToken}` },
      }),
      env
    );
    assert.equal(delBrowserPermRes.status, 200);

    // 6c. Upgrade existing analyst agent token role to publisher WITHOUT rotating token -> permissions update live!
    const patchAgentRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/agents/${created.defaultAgent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'Upgraded Publisher', role: 'publisher', allowedDomains: ['x.com'] }),
      }),
      env
    );
    assert.equal(patchAgentRes.status, 200);
    const toolsAfterUpgradeRes = await worker.fetch(
      new Request('https://bridge.agentmine.org/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} }),
      }),
      env
    );
    const toolsAfterUpgrade = await toolsAfterUpgradeRes.json();
    assert.ok(toolsAfterUpgrade.result.tools.some((t) => t.name === 'browser_request_human_step'));
    assert.ok(toolsAfterUpgrade.result.tools.some((t) => t.name === 'browser_ensure_tab'));
    assert.ok(toolsAfterUpgrade.result.tools.some((t) => t.name === 'browser_upload_tab_media'));

    // 6d. Delete x.com policy via DELETE /policies/:domain -> broadcasts empty policies live!
    const delPolRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/policies/x.com`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    assert.equal(delPolRes.status, 200);
    const delPolJson = await delPolRes.json();
    assert.equal(delPolJson.policies['x.com'], undefined);
    assert.ok(receivedByExtension.some((m) => m.type === 'policy_sync' && !m.policies['x.com']));

    // 6e. Rename workspace & guard last active owner demotion
    const renameWsRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ name: 'AgentMine HQ v2' }),
      }),
      env
    );
    assert.equal(renameWsRes.status, 200);
    assert.equal((await renameWsRes.json()).workspace.name, 'AgentMine HQ v2');

    const demoteLastOwner = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/members/${created.owner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ role: 'viewer' }),
      }),
      env
    );
    assert.equal(demoteLastOwner.status, 400);

    // 7. Verify Audit Log captured workspace creation, co-admin, policy sync, RPC, RBAC denial, and revocation
    const auditRes = await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsId}/audit`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    const auditData = await auditRes.json();
    assert.ok(auditData.events.some((e) => e.status === 'denied_rbac' && e.method === 'browser_act'));
    assert.ok(auditData.events.some((e) => e.method === 'policies_updated'));
    assert.ok(auditData.events.some((e) => e.method === 'agent_revoked'));
  } finally {
    globalThis.WebSocketPair = prevWSPair;
  }
});

test('Built-in AI Side Panel tool-calling loop executes with principal RBAC identity', async () => {
  let turn = 0;
  const capturedPrincipals = [];

  const mockFetch = async () => {
    turn += 1;
    if (turn === 1) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: '',
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: { name: 'browser_list_tabs', arguments: '{"domainFilter":"x.com"}' },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: 'Tienes 1 pestaña abierta en x.com (tab 7).' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const res = await runBrowserAgentTurn({
    config: { provider: 'openai', apiKey: 'sk-test-fake', model: 'gpt-4.1-mini' },
    history: [],
    userPrompt: '¿Qué pestañas de X tengo abiertas?',
    role: 'analyst',
    fetchImpl: mockFetch,
    executeTool: async (method, params) => {
      capturedPrincipals.push(params._principal);
      return { ok: true, result: { tabs: [{ tabId: 7, url: 'https://x.com/home' }] } };
    },
  });

  assert.match(res.finalText, /tab 7/);
  assert.equal(res.toolLog.length, 1);
  assert.equal(capturedPrincipals[0].agentId, 'builtin-sidepanel-ai');
  assert.equal(capturedPrincipals[0].role, 'analyst');
  assert.equal(capturedPrincipals[0].source, 'sidepanel_ai');
});

test('WorkspaceRelayDO returns US English errors for cross-workspace token mismatch', async () => {
  const env = createFakeDoEnv();

  const resA = await worker.fetch(
    new Request('https://bridge.agentmine.org/api/v1/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Workspace A', ownerName: 'Owner A', browserName: 'Browser A' }),
    }),
    env
  );
  const wsA = await resA.json();
  assert.equal(resA.status, 201);

  const resB = await worker.fetch(
    new Request('https://bridge.agentmine.org/api/v1/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Workspace B', ownerName: 'Owner B', browserName: 'Browser B' }),
    }),
    env
  );
  const wsB = await resB.json();
  assert.equal(resB.status, 201);

  // Calling Workspace B overview with Workspace A's owner token must return 403 in English
  const mismatchRes = await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsB.workspace.id}/overview`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${wsA.owner.token}`,
      },
    }),
    env
  );
  const mismatchBody = await mismatchRes.json();
  assert.equal(mismatchRes.status, 403);
  assert.equal(mismatchBody.code, 'FORBIDDEN');
  assert.match(mismatchBody.error, /does not belong to this workspace/i);
  assert.doesNotMatch(mismatchBody.error, /pertenece/i);

  // Verify SQL pagination + search on /audit
  for (let i = 1; i <= 4; i++) {
    await worker.fetch(
      new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/policies/site${i}.example.com`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wsA.owner.token}` },
        body: JSON.stringify({ enabled: true, level: 'autonomous' }),
      }),
      env
    );
  }
  const auditP1 = await (await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/audit?limit=2&offset=0&search=site`, {
      headers: { Authorization: `Bearer ${wsA.owner.token}` },
    }),
    env
  )).json();
  assert.equal(auditP1.ok, true);
  assert.equal(auditP1.total, 4);
  assert.equal(auditP1.events.length, 2);

  const auditP2 = await (await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/audit?limit=2&offset=2&search=site`, {
      headers: { Authorization: `Bearer ${wsA.owner.token}` },
    }),
    env
  )).json();
  assert.equal(auditP2.total, 4);
  assert.equal(auditP2.events.length, 2);
  assert.notEqual(auditP1.events[0].id, auditP2.events[0].id);

  // Verify SQL date-range filtering (lastMinutes / after / before) on /audit
  const auditLast60 = await (await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/audit?lastMinutes=60&search=site`, {
      headers: { Authorization: `Bearer ${wsA.owner.token}` },
    }),
    env
  )).json();
  assert.equal(auditLast60.total, 4);

  const futureIso = new Date(Date.now() + 86400_000).toISOString();
  const auditFuture = await (await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/audit?after=${encodeURIComponent(futureIso)}`, {
      headers: { Authorization: `Bearer ${wsA.owner.token}` },
    }),
    env
  )).json();
  assert.equal(auditFuture.total, 0);
  assert.equal(auditFuture.events.length, 0);

  const pastIso = new Date(Date.now() - 86400_000).toISOString();
  const auditBeforePast = await (await worker.fetch(
    new Request(`https://bridge.agentmine.org/api/v1/workspaces/${wsA.workspace.id}/audit?before=${encodeURIComponent(pastIso)}`, {
      headers: { Authorization: `Bearer ${wsA.owner.token}` },
    }),
    env
  )).json();
  assert.equal(auditBeforePast.total, 0);
});
