import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ENGINE_LAYERS,
  FOLDER_ROLES,
  NODE_TYPES,
  OVERSIGHT_MODES,
  RULE_ACTIONS,
  VIEW_MODES,
  applyTemplate,
  canFolderMemberPerform,
  createEmptyGraph,
  createFolder,
  createItem,
  createLink,
  createRule,
  formatRuleSentence,
  getBacklinks,
  getTemplatesForDomain,
  isFolderEffectivelyPaused,
  isRuleEffectivelyActive,
  projectView,
  resolveProviderChain,
  resolveRuleSites,
} from '../shared/bridge-graph.mjs';

test('Folder + Link (pass-by-reference) expands sites live and tracks backlinks', () => {
  const g = createEmptyGraph('Personal');
  const social = createFolder(g, { name: 'Social Sites' });
  createItem(g, { folderId: social.id, type: NODE_TYPES.SITE, name: 'business.facebook.com' });
  createItem(g, { folderId: social.id, type: NODE_TYPES.SITE, name: 'studio.youtube.com' });

  const workflow = createFolder(g, { name: 'Weekly Content' });
  createLink(g, { folderId: workflow.id, targetType: 'folder', targetId: social.id });

  const rule = createRule(g, {
    folderId: workflow.id,
    action: RULE_ACTIONS.PUBLISH,
    oversight: OVERSIGHT_MODES.ASK,
    siteRefs: [{ kind: 'folder_link', id: social.id, label: social.name }],
  });

  assert.deepEqual(resolveRuleSites(g, rule).sort(), ['business.facebook.com', 'studio.youtube.com']);

  // Add a 3rd site to Social Sites -> linked rule inherits it immediately (pass-by-reference!)
  createItem(g, { folderId: social.id, type: NODE_TYPES.SITE, name: 'x.com' });
  assert.deepEqual(resolveRuleSites(g, rule).sort(), ['business.facebook.com', 'studio.youtube.com', 'x.com']);

  // Backlinks show both the folder link and the referencing rule
  const bl = getBacklinks(g, social.id);
  assert.equal(bl.folderLinks.length, 1);
  assert.equal(bl.ruleRefs.length, 1);
  assert.equal(bl.totalCount, 2);

  const sentence = formatRuleSentence(g, rule);
  assert.match(sentence.text, /Social Sites \(3 sites\)/);
});

test('DAG cycle guard rejects circular folder links and cross-boundary shared links require approval', () => {
  const g = createEmptyGraph('Personal');
  const a = createFolder(g, { name: 'Folder A' });
  const b = createFolder(g, { name: 'Folder B' });
  createLink(g, { folderId: a.id, targetType: 'folder', targetId: b.id });

  // Self-link rejected
  assert.throws(
    () => createLink(g, { folderId: a.id, targetType: 'folder', targetId: a.id }),
    (err) => err.code === 'GRAPH_CYCLE_DETECTED'
  );
  // B -> A cycle rejected
  assert.throws(
    () => createLink(g, { folderId: b.id, targetType: 'folder', targetId: a.id }),
    (err) => err.code === 'GRAPH_CYCLE_DETECTED'
  );

  // Shared Folder cannot silently link to a private folder without explicit approval
  const shared = createFolder(g, { name: 'Client Bakery', shared: true });
  assert.throws(
    () => createLink(g, { folderId: shared.id, targetType: 'folder', targetId: a.id }),
    (err) => err.code === 'CROSS_BOUNDARY_APPROVAL_REQUIRED'
  );
  // With explicit Owner approval it succeeds
  const approvedLink = createLink(g, {
    folderId: shared.id,
    targetType: 'folder',
    targetId: a.id,
    approvedCrossBoundary: true,
  });
  assert.equal(approvedLink.approvedCrossBoundary, true);
});

test('Folder-scoped Provider Key inheritance (.env style) + priority failover + preferredKeyId override', () => {
  const g = createEmptyGraph('Personal');
  const rootKey1 = createItem(g, {
    folderId: g.rootFolderId,
    type: NODE_TYPES.KEY,
    name: 'Gemini Decisions',
    sortOrder: 0,
    meta: {
      label: 'Gemini Decisions',
      provider: 'gemini',
      apiUrl: 'https://generativelanguage.googleapis.com/v1beta',
      modelId: 'gemini-decisions-v1',
      layer: ENGINE_LAYERS.L2,
      keyMasked: 'AIza••••1111',
    },
  });
  const rootKey2 = createItem(g, {
    folderId: g.rootFolderId,
    type: NODE_TYPES.KEY,
    name: 'OpenAI Backup',
    sortOrder: 1,
    meta: {
      label: 'OpenAI Backup',
      provider: 'openai',
      apiUrl: 'https://api.openai.com/v1',
      modelId: 'gpt-4.1-mini',
      layer: ENGINE_LAYERS.L3,
      keyMasked: 'sk-p••••2222',
    },
  });

  const childNoKeys = createFolder(g, { name: 'Personal Content', parentId: g.rootFolderId });
  const inherited = resolveProviderChain(g, childNoKeys.id);
  assert.equal(inherited.inherited, true);
  assert.equal(inherited.sourceFolderId, g.rootFolderId);
  assert.deepEqual(
    inherited.providers.map((p) => [p.id, p.priority, p.layer]),
    [
      [rootKey1.id, 1, 'L2'],
      [rootKey2.id, 2, 'L3'],
    ]
  );

  // Client subfolder overrides with its own key
  const clientFolder = createFolder(g, { name: 'Client Bakery', parentId: g.rootFolderId, shared: true });
  const clientKey = createItem(g, {
    folderId: clientFolder.id,
    type: NODE_TYPES.KEY,
    name: 'Client Claude Key',
    sortOrder: 0,
    meta: {
      label: 'Client Claude Key',
      provider: 'anthropic',
      apiUrl: 'https://api.anthropic.com/v1',
      modelId: 'claude-sonnet-4',
      layer: ENGINE_LAYERS.L3,
      keyMasked: 'sk-a••••9999',
    },
  });

  const clientResolved = resolveProviderChain(g, clientFolder.id);
  assert.equal(clientResolved.inherited, false);
  assert.equal(clientResolved.sourceFolderId, clientFolder.id);
  assert.equal(clientResolved.providers.length, 1);
  assert.equal(clientResolved.providers[0].id, clientKey.id);

  // Saving "Use rootKey2 for future runs" promotes rootKey2 to #1 on childNoKeys
  const promoted = resolveProviderChain(g, childNoKeys.id, rootKey2.id);
  assert.equal(promoted.providers[0].id, rootKey2.id);
  assert.equal(promoted.providers[1].id, rootKey1.id);
});

test('Cascading Pause, Smart Views, Templates (pass-by-value), and Shared Folder meta-permissions', () => {
  const g = createEmptyGraph('Personal');
  const recommended = getTemplatesForDomain('https://business.facebook.com/latest/content_calendar');
  assert.equal(recommended[0].id, 'facebook-video-scheduler');
  assert.equal(recommended[0].recommended, true);

  const applied = applyTemplate(g, 'facebook-video-scheduler', { mediaLabel: 'March Videos' });
  assert.equal(applied.folder.name, 'Facebook Scheduling');
  assert.ok(applied.rule);
  assert.equal(applied.rule.scriptId, 'meta-business-suite.schedule-video');
  assert.equal(isRuleEffectivelyActive(g, applied.rule), true);

  // Cascading pause on parent folder pauses child rule
  applied.folder.paused = true;
  assert.equal(isFolderEffectivelyPaused(g, applied.folder.id), true);
  assert.equal(isRuleEffectivelyActive(g, applied.rule), false);
  applied.folder.paused = false;

  // Smart Views project dynamically without manual links
  const bySite = projectView(g, VIEW_MODES.BY_SITE);
  assert.equal(bySite.some((b) => b.id === 'business.facebook.com' && b.rules.length === 1), true);
  const byApp = projectView(g, VIEW_MODES.BY_APP);
  assert.equal(byApp.length, 1);

  // Shared Folder meta-permissions
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.OWNER, 'edit_rules'), true);
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.OPERATOR, 'run_rule'), true);
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.OPERATOR, 'use_inherited_key'), true);
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.OPERATOR, 'edit_rules'), false);
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.OPERATOR, 'read_raw_key'), false);
  assert.equal(canFolderMemberPerform(FOLDER_ROLES.VIEWER, 'run_rule'), false);
});
