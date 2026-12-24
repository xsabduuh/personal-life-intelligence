/* Logic tests — synthetic data only, never shipped as seed. Run: node tests.js */
'use strict';
const C = require('./core.js');
global.window = undefined;
const QUESTIONS = require('./questions.js');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('✓', name); } else { fail++; console.log('✗', name); } }

// Question bank integrity
ok(QUESTIONS.length >= 60, 'question bank >= 60 (' + QUESTIONS.length + ')');
C.DOMAINS.forEach(d => {
  const n = QUESTIONS.filter(q => q.domains.includes(d)).length;
  ok(n >= 6, 'domain ' + d + ' >= 6 questions (' + n + ')');
});
const ids = new Set(QUESTIONS.map(q => q.id));
ok(ids.size === QUESTIONS.length, 'question ids unique');
ok(QUESTIONS.every(q => q.options.length >= 3 && q.options.every(o => o.label && o.weights)), 'every question has >=3 studied options with weights');
ok(QUESTIONS.every(q => q.options.every(o => (o.follow || []).every(f => ids.has(f)))), 'all follow-up ids exist');

// Empty start: no discoveries invented, first question selected by formula
let s = C.emptyState();
ok(C.generateDiscoveries(s, QUESTIONS).length === 0, 'empty state invents no discoveries');
const sel = C.selectNextQuestion(s, QUESTIONS);
ok(!!sel && sel.scoring.score > 0, 'first question selected: ' + sel.question.id + ' score ' + sel.scoring.score);
ok(sel.question.voi >= 0.9, 'first question is high-VOI');

// Answer -> evidence + graph + values; changed answer preserves history
const q0 = sel.question;
C.applyAnswer(s, q0, q0.options[0], null);
ok(s.evidence.length === 1 && s.evidence[0].source === 'user', 'answer creates user evidence');
C.applyAnswer(s, q0, q0.options[1], null);
ok(s.answers[q0.id].history.length === 1, 'changed answer preserves history');
ok(s.evidence.length === 2, 'both answer versions kept as evidence');

// Skip penalty lowers score
let s2 = C.emptyState(); const before = C.selectNextQuestion(s2, QUESTIONS);
s2.skipped[before.question.id] = new Date().toISOString();
const after = C.rankedQuestions(s2, QUESTIONS, 60).find(r => r.question.id === before.question.id);
ok(after.scoring.score < before.scoring.score, 'skip penalty applied');

// Synthetic rich state -> discoveries with proof stages
let s3 = C.emptyState();
function fakeEv(tags, domain, body) {
  s3.evidence.push({ id: C.uid('ev'), type: 'personal', title: body, body, source: 'user',
    date: new Date().toISOString(), confidence: 0.95, status: 'active', domain, tags });
}
fakeEv(['skill', 'resource-unused'], 'work', 'مهارة قوية غير مستغلة');
fakeEv(['goal'], 'goals', 'هدف مالي واضح');
fakeEv(['goal'], 'learning', 'هدف تعلم لغة');
fakeEv(['constraint', 'problem'], 'time', 'الوقت ضيق');
fakeEv(['constraint'], 'money', 'المال ضيق');
fakeEv(['desire'], 'health', 'أريد صحة أفضل');
fakeEv(['behaviour-gap'], 'health', 'لكن سلوكي عكس ذلك');
fakeEv(['opportunity'], 'opportunities', 'فرصة قريبة');
const discs = C.generateDiscoveries(s3, QUESTIONS);
ok(discs.length >= 4, 'discoveries generated from synthetic data (' + discs.length + ')');
ok(discs.every(d => d.stages && d.stages.evidence && d.ranking.formula && d.experiment), 'every discovery has proof stages + formula + experiment');
ok(discs.every((d, i) => i === 0 || discs[i - 1].ranking.score >= d.ranking.score), 'discoveries ranked by declared formula');
s3.discoveries.dismissed[discs[0].id] = new Date().toISOString();
ok(!C.generateDiscoveries(s3, QUESTIONS).find(d => d.id === discs[0].id), 'dismissed discovery learned and hidden');

// Bayesian update
const up = C.bayesianUpdate(0.5, 'success'), down = C.bayesianUpdate(0.5, 'failure');
ok(up.posterior > 0.5 && down.posterior < 0.5, 'bayesian update direction (' + up.posterior + '/' + down.posterior + ')');

// Deep-session export/import validation
const pkg = C.exportPackage(s3, QUESTIONS);
ok(pkg.kind === 'plis-deep-session' && pkg.evidence.length === s3.evidence.length, 'deep-session package exports evidence');
ok(!C.validateImport({ discoveries: [{ title: 'x' }] }).ok, 'invalid import rejected');
ok(!C.validateImport('nope').ok, 'non-object import rejected');
const good = { discoveries: [{ title: 'ربط', idea: 'فكرة', experiment: 'تجربة' }],
  questions: [{ text: 'سؤال؟', domain: 'goals' }], hypotheses: [{ text: 'فرضية', confidence: 0.6 }] };
ok(C.validateImport(good).ok, 'valid import accepted');
const added = C.applyImport(s3, good);
ok(added.discoveries === 1 && s3.imported[0].source === 'imported' && s3.imported[0].status === 'unverified',
  'imported discovery marked imported/unverified, never user fact');
ok(s3.evidence[s3.evidence.length - 1].source === 'imported', 'imported question marked imported');

// Muse's questions reach him, keep their options, and get answered
const withOpts = { discoveries: [], hypotheses: [],
  questions: [{ text: 'سؤال بخيارات؟', domain: 'time', options: ['أ', 'ب'] }] };
const added2 = C.applyImport(s3, withOpts);
const pending = C.pendingImportedQuestions(s3);
ok(added2.questions === 1 && pending.length === 2, 'imported questions pending (' + pending.length + ')');
ok(pending[1].options && pending[1].options.length === 2, 'imported question options preserved');
const ansEv = C.answerImportedQuestion(s3, pending[1].id, 'ب');
ok(ansEv && ansEv.source === 'user' && ansEv.body === 'ب' && ansEv.tags.includes('deep-answer'),
  'answer stored as user evidence for next deep session');
ok(C.pendingImportedQuestions(s3).length === 1, 'answered question leaves the pending list');
ok(C.answerImportedQuestion(s3, 'missing-id', 'x') === null, 'answering unknown question is a no-op');
// Re-importing the same result file duplicates nothing
const evBefore = s3.evidence.length, impBefore = s3.imported.length;
const again = C.applyImport(s3, good);
const again2 = C.applyImport(s3, withOpts);
ok(again.discoveries === 0 && again.questions === 0 && again.duplicates === 2
  && again2.questions === 0 && again2.duplicates === 1
  && s3.evidence.length === evBefore && s3.imported.length === impBefore,
  're-import is deduplicated, nothing doubled');
// Old imports (no options field, pre-v3 shape) stay answerable
const oldQ = C.pendingImportedQuestions(s3)[0];
delete oldQ.options; // exactly the pre-v3 stored shape
ok(!!oldQ && !!C.answerImportedQuestion(s3, oldQ.id, 'جواب حر'), 'pre-v3 imported question answerable with free text');

// Backup round-trip (plain JSON state)
const restored = JSON.parse(JSON.stringify({ kind: 'plis-backup', state: s3 }));
ok(restored.state.evidence.length === s3.evidence.length && restored.state.nodes.length === s3.nodes.length,
  'backup JSON round-trip preserves state');

// Encrypted backup round-trip via WebCrypto (Node >= 19 global crypto)
(async () => {
  const subtle = globalThis.crypto.subtle;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const km = await subtle.importKey('raw', new TextEncoder().encode('test-pass-123'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, km,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(s3)));
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  ok(JSON.parse(new TextDecoder().decode(pt)).evidence.length === s3.evidence.length,
    'AES-GCM encrypted backup round-trip');
  let wrongFailed = false;
  try {
    const km2 = await subtle.importKey('raw', new TextEncoder().encode('wrong-pass'), 'PBKDF2', false, ['deriveKey']);
    const key2 = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, km2,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    await subtle.decrypt({ name: 'AES-GCM', iv }, key2, ct);
  } catch (e) { wrongFailed = true; }
  ok(wrongFailed, 'wrong password fails decryption');
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
