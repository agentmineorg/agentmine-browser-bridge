import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BridgeCoreEngine, checkHardBlock } from '../core/engine.mjs';

function makeSqliteAdapter() {
  const db = new DatabaseSync(':memory:');
  return {
    exec(query, ...params) {
      const trimmed = query.trim();
      if (params.length === 0 && (trimmed.includes(';') && trimmed.split(';').filter((s) => s.trim()).length > 1)) {
        db.exec(query);
        return { toArray: () => [] };
      }
      const stmt = db.prepare(query);
      const isSelect = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(trimmed);
      if (isSelect) {
        const rows = stmt.all(...params);
        return { toArray: () => rows };
      }
      stmt.run(...params);
      return { toArray: () => [] };
    },
  };
}

test('BridgeCoreEngine: downward inheritance, parent isolation & cascading pause', async () => {
  const engine = new BridgeCoreEngine(makeSqliteAdapter());
  engine.ensureRoot({ ownerId: 'usr_owner', ownerName: 'Founder', ownerEmail: 'founder@agentmine.org' });

  const mkt = engine.createFolder({ name: 'Marketing', parentId: 'root', ownerId: 'usr_owner' });
  const clientA = engine.createFolder({ name: 'Client-A', parentId: mkt.id, ownerId: 'usr_owner' });
  assert.equal(clientA.path, '/Marketing/Client-A');

  const bot = await engine.createUser({ kind: 'api_key', name: 'Scheduler-Bot', folderId: clientA.id });
  assert.ok(bot.apiKey.startsWith('amk_'));
  const resolvedBot = await engine.resolveUserByApiKey(bot.apiKey);
  assert.equal(resolvedBot.id, bot.id);

  const browser = await engine.registerBrowser({
    name: 'MiniPC Chrome',
    device: 'MiniPC',
    os: 'Linux',
    browserName: 'Chrome',
    folderId: mkt.id,
  });

  engine.createPermission({
    name: 'Facebook Auto',
    actions: ['read', 'interact'],
    domains: ['facebook.com'],
    mode: 'auto',
    folderId: clientA.id,
  });

  // Child inherits browser from parent (/Marketing) + owner from root (/) + bot & perm from Client-A
  const childAllow = engine.authorizeRpc({
    callerUserId: bot.id,
    folderId: clientA.id,
    browserId: browser.id,
    action: 'click',
    url: 'https://business.facebook.com/latest/composer',
  });
  assert.equal(childAllow.allowed, true);
  assert.equal(childAllow.mode, 'auto');

  // Parent (/Marketing) MUST NOT pull in child's bot or child's permission
  const parentCheck = engine.authorizeRpc({
    callerUserId: bot.id,
    folderId: mkt.id,
    browserId: browser.id,
    action: 'click',
    url: 'https://business.facebook.com',
  });
  assert.equal(parentCheck.allowed, false);
  assert.equal(parentCheck.code, 'USER_NOT_IN_FOLDER');

  // Pausing parent (/Marketing) cascades down to halt Client-A immediately
  engine.updateFolder(mkt.id, { paused: true });
  const pausedCheck = engine.authorizeRpc({
    callerUserId: bot.id,
    folderId: clientA.id,
    browserId: browser.id,
    action: 'click',
    url: 'https://business.facebook.com',
  });
  assert.equal(pausedCheck.allowed, false);
  assert.equal(pausedCheck.code, 'FOLDER_PAUSED');

  // Resuming parent restores access cleanly
  engine.updateFolder(mkt.id, { paused: false });
  const resumedCheck = engine.authorizeRpc({
    callerUserId: bot.id,
    folderId: clientA.id,
    browserId: browser.id,
    action: 'click',
    url: 'https://business.facebook.com',
  });
  assert.equal(resumedCheck.allowed, true);
});

test('BridgeCoreEngine: N:M Direct Links, No Loops, Unlink vs Delete & Hard Blocks', async () => {
  const engine = new BridgeCoreEngine(makeSqliteAdapter());
  engine.ensureRoot({ ownerId: 'usr_owner', ownerName: 'Founder' });

  const fA = engine.createFolder({ name: 'A', parentId: 'root' });
  const fB = engine.createFolder({ name: 'B', parentId: fA.id });
  const fC = engine.createFolder({ name: 'C', parentId: 'root' });

  // No Loops: cannot link ancestor A inside descendant B, nor move A into B
  assert.throws(() => engine.linkItem(fB.id, 'folder', fA.id), /No Loops/);
  assert.throws(() => engine.updateFolder(fA.id, { parentId: fB.id }), /No Loops/);
  assert.throws(() => engine.linkItem(fA.id, 'folder', fA.id), /No Loops/);

  // N:M linking: same browser linked in both A and C
  const brw = await engine.registerBrowser({ name: 'Android Quetta', folderId: fA.id });
  engine.linkItem(fC.id, 'browser', brw.id);
  assert.equal(engine.getBacklinks('browser', brw.id).length, 2);

  // Unlink removes ONLY from fC; canonical browser remains in fA
  engine.unlinkItem(fC.id, 'browser', brw.id);
  assert.equal(engine.getBacklinks('browser', brw.id).length, 1);

  // Permanent hard blocks cannot be overridden even by wildcard auto permission
  engine.createPermission({
    name: 'All Auto',
    actions: ['read', 'interact', 'publish'],
    domains: ['*'],
    mode: 'auto',
    folderId: 'root',
  });
  const stripeCheck = engine.authorizeRpc({
    callerUserId: 'usr_owner',
    folderId: fA.id,
    browserId: brw.id,
    action: 'click',
    url: 'https://checkout.stripe.com/c/pay/123',
  });
  assert.equal(stripeCheck.allowed, false);
  assert.equal(stripeCheck.code, 'HARD_BLOCKED');
  assert.ok(checkHardBlock('chrome://settings'));
});

test('BridgeCoreEngine: Universal SQL + POSIX query, pagination, groupBy & batch ops', async () => {
  const engine = new BridgeCoreEngine(makeSqliteAdapter());
  engine.ensureRoot({ ownerId: 'usr_owner', ownerName: 'Founder' });
  const f1 = engine.createFolder({ name: 'Team', parentId: 'root' });

  const ids = [];
  for (let i = 1; i <= 8; i += 1) {
    const p = engine.createPermission({
      name: `Perm ${i}`,
      actions: ['read'],
      domains: [`site${i}.com`],
      mode: i % 2 === 0 ? 'auto' : 'ask',
      folderId: 'root',
    });
    ids.push(p.id);
  }

  // Bounded 6/pg pagination + groupBy mode
  const page1 = engine.queryEntity('permissions', { limit: 6, offset: 0, groupBy: 'mode' });
  assert.equal(page1.total, 8);
  assert.equal(page1.items.length, 6);
  assert.equal(page1.groups.find((g) => g.key === 'auto').count, 4);
  assert.equal(page1.groups.find((g) => g.key === 'ask').count, 4);

  // Batch copy + move + delete
  const moved = await engine.batchOp('permissions', { op: 'move', ids: ids.slice(0, 2), folderId: 'root', targetFolderId: f1.id });
  assert.equal(moved.count, 2);
  const directInTeam = engine.queryEntity('permissions', { folderId: f1.id, scope: 'direct' });
  assert.equal(directInTeam.total, 2);

  const deleted = await engine.batchOp('permissions', { op: 'delete', ids: ids.slice(0, 2) });
  assert.equal(deleted.count, 2);
  assert.equal(engine.queryEntity('permissions').total, 6);
});
