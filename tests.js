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

// Paste-import: Muse's reply as-is, fenced or inside prose
const replyObj = { discoveries: [{ title: 'ر', idea: 'ف' }], questions: [], hypotheses: [] };
ok(C.parseImportText(JSON.stringify(replyObj)).discoveries.length === 1, 'pasted raw JSON parsed');
ok(C.parseImportText('```json\n' + JSON.stringify(replyObj) + '\n```').discoveries.length === 1,
  'pasted ```json fence parsed');
ok(C.parseImportText('هذا ردي:\n' + JSON.stringify(replyObj) + '\nبالتوفيق').discoveries.length === 1,
  'pasted JSON inside prose parsed');
ok(C.parseImportText('كلام بلا أي رد') === null && C.parseImportText('') === null,
  'pasted non-reply rejected as null, never crashes');

// Experiment follow-up: age, due after a week, extension restarts it
const now = new Date('2026-12-31T10:00:00Z');
const expOld = { id: 'e1', title: 'ت', status: 'running', date: '2026-12-23T10:00:00Z' }; // pre-v4 shape
ok(C.experimentDays(expOld, now) === 8 && C.experimentDue(expOld, now), 'week-old experiment is due');
const expNew = { id: 'e2', title: 'ت', status: 'running', date: '2026-12-30T10:00:00Z' };
ok(C.experimentDays(expNew, now) === 1 && !C.experimentDue(expNew, now), 'fresh experiment not due');
const expExt = Object.assign({}, expOld, { extendedAt: '2026-12-31T09:00:00Z' });
ok(!C.experimentDue(expExt, now), 'extended experiment waits another week');
ok(!C.experimentDue(Object.assign({}, expOld, { status: 'done' }), now), 'done experiment never due');
ok(C.experimentDays({}, now) === 0 && C.experimentDays(null, now) === 0, 'missing dates are safe');

// Discoveries name his actual words (recent, distinct, short quotes)
const s4 = C.emptyState();
function ev4(body, tags, domain) {
  s4.evidence.push({ id: 'ev4-' + s4.evidence.length, type: 'personal', title: 'س',
    body, source: 'user', date: new Date().toISOString(), confidence: 0.95,
    status: 'active', domain: domain || 'goals', tags });
}
ev4('هدف قديم', ['goal'], 'money');
ev4('أريد دخلاً ثانياً من مهارة عندي أصلاً', ['goal'], 'work');
ev4('أريد دخلاً ثانياً من مهارة عندي أصلاً', ['goal'], 'work'); // duplicate body
ev4('أجيد تصوير المنتجات بهاتفي', ['skill', 'resource-unused'], 'work');
ev4('محل قريب يبحث عمن يصوّر منتجاته', ['opportunity'], 'opportunities');
const disc4 = C.generateDiscoveries(s4, QUESTIONS);
const joined4 = disc4.map(d => d.idea).join(' ');
ok(joined4.includes('«أجيد تصوير المنتجات بهاتفي»'), 'discovery quotes his actual skill words');
const unusedDisc = disc4.filter(d => d.kind === 'unused-resource')[0];
ok(unusedDisc && unusedDisc.idea.includes('«أريد دخلاً ثانياً من مهارة عندي أصلاً»')
  && !unusedDisc.idea.includes('«هدف قديم»'),
  'discovery quotes the recent goal, not the oldest template slot');
ok(disc4.every(d => new Set(d.evidence.map(e => e.body)).size === d.evidence.length),
  'discovery evidence has no duplicate bodies');
const s5 = C.emptyState();
s5.evidence.push({ id: 'a', body: 'x'.repeat(200), tags: ['skill'], status: 'active', domain: 'work', title: 't', source: 'user', date: '2026-01-01' });
s5.evidence.push({ id: 'b', body: 'هدف', tags: ['goal'], status: 'active', domain: 'goals', title: 't', source: 'user', date: '2026-01-01' });
const longDisc = C.generateDiscoveries(s5, QUESTIONS)[0];
ok(longDisc && longDisc.idea.includes('…»') && !longDisc.idea.includes('x'.repeat(100)),
  'long answers are quoted short, card stays readable');


// Map layout: grouped by domain, every node placed, inside the box
const mapNodes=[];
['money','work','health','goals'].forEach(d=>{
  mapNodes.push({id:'dom-'+d,label:d,type:'domain',domain:d,weight:3});
  for(let i=0;i<6;i++)mapNodes.push({id:d+'-'+i,label:d+i,type:'knowledge',domain:d,weight:1+i});
});
mapNodes.push({id:'loose',label:'x',type:'knowledge',domain:null,weight:1});
const lay=C.graphLayout(mapNodes,360);
ok(mapNodes.every(n=>lay[n.id]&&lay[n.id].x>=0&&lay[n.id].x<=360&&lay[n.id].y>=0&&lay[n.id].y<=360),
  'graph layout places every node inside the box');
function dist(p,q){return Math.hypot(p.x-q.x,p.y-q.y);}
ok(dist(lay['money-0'],lay['money-5'])<dist(lay['money-0'],lay['health-0']),
  'same-domain nodes cluster closer than other domains');
ok(JSON.stringify(C.graphLayout(mapNodes,360))===JSON.stringify(lay),
  'graph layout is deterministic');
ok(Object.keys(C.graphLayout([],360)).length===0,'empty map layout is empty');

// Deeper «لماذا؟» follow-up from long free words
const sf = C.emptyState();
sf.evidence.push({id:'ev-short',type:'personal',title:'t',body:'قصير',source:'user',
  date:'2026-12-24T00:00:00Z',confidence:0.95,status:'active',domain:'goals',tags:['free-answer']});
sf.evidence.push({id:'ev-long',type:'personal',title:'هدف',source:'user',
  body:'أريد أن أبني مشروعي الخاص لأنني تعبت من العمل عند الناس بلا تقدم',
  date:'2026-12-24T01:00:00Z',confidence:0.95,status:'active',domain:'goals',tags:['free-answer']});
ok(C.pendingFollowup(sf) && C.pendingFollowup(sf).id === 'ev-long',
  'followup picks the long free answer, ignores the short one');
const fuEv = C.answerFollowup(sf, 'ev-long', 'لأن الاستقلال يعني أن وقتي لي');
ok(fuEv && fuEv.tags.indexOf('followup-answer') >= 0 && fuEv.questionId === 'ev-long',
  'followup answer stored as evidence linked to the original');
ok(C.pendingFollowup(sf) === null, 'answered followup is not asked again');
const sf2 = C.emptyState(); delete sf2.followupSkipped; // old state shape
sf2.evidence.push({id:'ev-m',type:'event',title:'حدث',source:'user',
  body:'اليوم حدث شيء مهم في العمل وجعلني أفكر كثيراً في مستقبلي كله',
  date:'2026-12-24T02:00:00Z',confidence:0.95,status:'active',domain:'thinking',tags:['manual']});
ok(C.pendingFollowup(sf2) && C.pendingFollowup(sf2).id === 'ev-m',
  'old state without followupSkipped still works');
C.skipFollowup(sf2, 'ev-m');
ok(C.pendingFollowup(sf2) === null, 'skipped followup stays skipped');
ok(C.answerFollowup(sf2, 'ev-m', '   ') === null, 'empty followup answer rejected');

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
  ok(/^v\d+$/.test(C.APP_VERSION||''),'APP_VERSION present: '+C.APP_VERSION);
  const swSrc=require('fs').readFileSync(__dirname+'/sw.js','utf8');
  ok(swSrc.includes("'pli-"+C.APP_VERSION+"'"),'sw cache matches APP_VERSION');
  const idxSrc=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(idxSrc.includes('id="app-version"'),'version badge in topbar');
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
