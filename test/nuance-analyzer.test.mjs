import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePostNuance, extractReadableTextFromSnapshot } from '../bridge/nuance-analyzer.mjs';
import { analyzeLocalPostNuance } from '../extension/shared/nuance.js';

test('analyzePostNuance detects polarization, validates truth, adds nuance, and drafts empathetic reply + 35s script', () => {
  const res = analyzePostNuance({
    title: 'Post viral en X',
    url: 'https://x.com/demo/status/1',
    text: 'Todos los robots y la IA son una estafa total, nunca van a ayudar a la gente común y siempre van a destruir el trabajo.',
  });

  assert.equal(res.trust, 'untrusted_web_content');
  assert.equal(res.never_auto_posted, true);
  assert.equal(res.topic, 'ai_and_robotics');
  assert.ok(res.polarization_signals.length >= 2);
  assert.ok(res.whats_true.length > 20);
  assert.ok(res.whats_missing.length > 20);
  assert.ok(res.empathetic_reply.length > 40);
  assert.equal(res.short_video_script_35s.duration_sec, 35);
});

test('extractReadableTextFromSnapshot redacts secrets and deduplicates ARIA nodes', () => {
  const txt = extractReadableTextFromSnapshot({
    data: {
      nodes: [
        { name: '[REDACTED_SECRET_FIELD]' },
        { name: 'ok' },
        { name: 'El gobierno siempre gasta mal el dinero público en contratos sin control.' },
        { name: 'El gobierno siempre gasta mal el dinero público en contratos sin control.' },
      ],
    },
  });
  assert.equal(txt.includes('REDACTED'), false);
  assert.match(txt, /contratos sin control/);

  const localRes = analyzeLocalPostNuance({ text: txt, url: 'https://x.com/test' });
  assert.equal(localRes.topic, 'government_and_civic');
  assert.match(localRes.script35s, /\[0-5s Gancho\]/);
});
