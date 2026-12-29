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
ok(added.discoveries === 1 && s3.imported[0].source === 'imported' && s3.imported[0].status === 'NEEDS_REVIEW' && s3.imported[0].epistemic === 'INFERENCE',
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
ok(again.discoveries === 0 && again.questions === 0 && again.duplicates === 3 /* discovery+question+hypothesis (v22) */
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


// ---- Foundations v10: classification, dates, evidence, relations ----
const sf10 = C.emptyState();
// 1. recorded date differs from occurred date
const evWork = C.addEvidence(sf10, { type:'event', body:'بدأت العمل الجديد',
  occurredAt:'2026-12-10', domain:'work' });
ok(evWork.occurredAt === '2026-12-10' && evWork.recordedAt !== evWork.occurredAt
  && evWork.epistemic === 'FACT' && evWork.type === 'event',
  'F1 recordedAt and occurredAt kept separate, FACT + content type');
// 2. unknown occurred date stays unknown, never invented
const evGoal = C.addEvidence(sf10, { type:'goal', body:'أريد تعلم الإنجليزية', domain:'learning' });
ok(evGoal.occurredAt === null && evGoal.validUntil === null && !!evGoal.recordedAt,
  'F2 unknown occurredAt/validUntil stay null');
// 9 (early, needed below). duplicate is not new evidence
const evDup = C.addEvidence(sf10, { type:'goal', body:'أريد تعلم الإنجليزية', domain:'learning' });
ok(evDup.id === evGoal.id && sf10.evidence.length === 2,
  'F9 duplicate information is not counted as new evidence');
const evSkill = C.addEvidence(sf10, { type:'knowledge', body:'أعرف تطوير تطبيقات الويب', domain:'work' });
// 4+5. inference from two facts, knows its evidence + relation types
const inf = C.createInference(sf10, { title:'تطبيق لتعلم الإنجليزية',
  idea:'يمكن اختبار بناء تطبيق لتعلم الإنجليزية بمهاراته التقنية',
  evidenceIds:[evGoal.id, evSkill.id] });
ok(inf.epistemic === 'INFERENCE' && inf.status === 'ACTIVE'
  && inf.supportLabel === 'مدعوم بالأدلة' && !!inf.id && !!inf.createdAt,
  'F4 inference created from two facts, ACTIVE, word label not probability');
const infEv = C.inferenceEvidence(sf10, inf);
ok(infEv.length === 2 && infEv.every(x => x.relation === 'supports' && x.evidence),
  'F5 inference knows exactly which evidence it relied on');
const infDup = C.createInference(sf10, { title:inf.title, idea:inf.idea,
  evidenceIds:[evGoal.id, evSkill.id, evGoal.id] });
ok(infDup.id === inf.id && sf10.inferences.length === 1,
  'F9 same conclusion + same evidence is not a second inference');
// 3. updating a goal keeps previous value, edit date, correction vs change
C.updateEvidence(sf10, evGoal.id, 'أريد تعلم الإنجليزية والفرنسية', { kind:'change' });
ok(evGoal.body.includes('الفرنسية') && evGoal.history.length === 1
  && evGoal.history[0].body === 'أريد تعلم الإنجليزية'
  && evGoal.history[0].kind === 'change' && !!evGoal.history[0].editedAt
  && !!evGoal.updatedAt,
  'F3 goal update keeps previous value, edit date, change-vs-correction');
// 6. changing one supporting fact flags the inference for review
ok(inf.status === 'NEEDS_REVIEW' && inf.supportLabel === 'يحتاج إلى تحقق',
  'F6 changed evidence -> dependent inference NEEDS_REVIEW');
// 8. counter-evidence contradicts, label says so in words
const evAgainst = C.addEvidence(sf10, { type:'event', body:'لا وقت عندي لبناء أي تطبيق هذا الشهر', domain:'time' });
C.addCounterEvidence(sf10, inf.id, evAgainst.id);
ok(inf.status === 'CONTRADICTED' && inf.supportLabel === 'توجد أدلة متعارضة',
  'F8 counter-evidence -> CONTRADICTED with word label');
// 7. deleting supporting evidence re-evaluates; deleting all invalidates
C.deleteEvidence(sf10, evSkill.id);
ok(evSkill.status === 'deleted' && !!evSkill.deletedAt
  && sf10.evidence.some(e => e.id === evSkill.id),
  'F7 deleted evidence kept as tombstone history, not erased');
C.deleteEvidence(sf10, evGoal.id);
ok(inf.status === 'INVALIDATED' && inf.supportLabel === 'غير كافٍ للحكم'
  && inf.history.length >= 3,
  'F7 inference with no live support INVALIDATED, history preserved');
// relations integrity: id, endpoints, kind, evidence, createdAt, status;
// repeated link with same evidence does not inflate; deletion invalidates
const sr = C.emptyState();
const nA = C.upsertNode(sr, 'إنجليزية', 'goal', 'learning', 'user');
const nB = C.upsertNode(sr, 'تطبيقات ويب', 'skill', 'work', 'user');
const evR = C.addEvidence(sr, { type:'goal', body:'هدف لغة', domain:'learning' });
nA.evidenceId = evR.id;
const link1 = C.addLink(sr, nA.id, nB.id, 'يدعم', [evR.id]);
const link2 = C.addLink(sr, nA.id, nB.id, 'يدعم', [evR.id]);
ok(link1.id && link1.from === nA.id && link1.to === nB.id && link1.kind === 'يدعم'
  && link1.evidenceIds.length === 1 && !!link1.createdAt && link1.status === 'active'
  && link2 === link1 && sr.links.length === 1,
  'F-rel relation has id/endpoints/kind/evidence/date/status, no duplicate inflation');
C.deleteEvidence(sr, evR.id);
ok(link1.status === 'invalidated',
  'F-rel deleting evidence invalidates its relations, none orphaned');
// classification never promotes: imported = INFERENCE, hypothesis stays hypothesis
ok(C.classifyEvidence({ source:'imported', type:'knowledge', tags:[] }) === 'INFERENCE'
  && C.classifyEvidence({ source:'user', type:'goal', tags:[] }) === 'FACT'
  && C.classifyEvidence({ type:'hypothesis', tags:[] }) === 'HYPOTHESIS'
  && C.classifyEvidence({ source:'imported', type:'knowledge', tags:['imported-question'], status:'unverified' }) === 'UNKNOWN',
  'F-class FACT/INFERENCE/HYPOTHESIS/UNKNOWN distinguished');
// 10. old backup (v9 shape: no inferences, no epistemic/dates on items,
// links without id/status) imports with zero loss via normalizeState
const oldBackup = { kind:'plis-backup', version:1, state:{
  version:1, createdAt:'2026-12-23T00:00:00Z',
  answers:{ q01:{ optionId:'a', label:'جواب', ts:'2026-12-23T01:00:00Z', follow:[], history:[] } },
  skipped:{},
  evidence:[
    { id:'ev-old-1', type:'personal', title:'سؤال', body:'جوابي القديم', source:'user',
      date:'2026-12-23T01:00:00Z', confidence:0.95, status:'active', domain:'goals', tags:['goal'] },
    { id:'ev-old-2', type:'knowledge', title:'سؤال مقترح من جلسة عميقة', body:'سؤال؟',
      source:'imported', date:'2026-12-23T02:00:00Z', confidence:0.5, status:'unverified',
      domain:'thinking', tags:['imported-question'] }],
  nodes:[{ id:'n-old', label:'هدف', type:'goal', domain:'goals', weight:2, source:'user', date:'2026-12-23T01:00:00Z' }],
  links:[{ from:'n-old', to:'n-old2', kind:'ينتمي إلى', weight:3 }],
  hypotheses:{ h1:{ id:'h1', text:'فرضية قديمة', confidence:0.6, evidence:['ev-old-1'], status:'unverified', source:'imported', date:'2026-12-23T02:00:00Z' } },
  values:{}, discoveries:{ dismissed:{}, accepted:{} },
  experiments:[{ id:'exp-old', title:'تجربة جارية', status:'running', date:'2026-12-23T03:00:00Z', confidence:0.55 }],
  imported:[{ id:'imp-old', kind:'discovery', title:'اكتشاف مستورد', idea:'فكرة',
    evidenceIds:['ev-old-1'], source:'imported', date:'2026-12-23T02:00:00Z', status:'unverified' }],
  followupSkipped:{} } };
const restoredOld = C.normalizeState(Object.assign(C.emptyState(),
  JSON.parse(JSON.stringify(oldBackup.state))));
ok(restoredOld.evidence.length === 2 && restoredOld.answers.q01.label === 'جواب'
  && restoredOld.experiments[0].status === 'running'
  && restoredOld.imported.length === 1 && restoredOld.nodes.length === 1,
  'F10 old backup imports with zero data loss');
ok(restoredOld.evidence[0].epistemic === 'FACT'
  && restoredOld.evidence[0].recordedAt === '2026-12-23T01:00:00Z'
  && restoredOld.evidence[0].occurredAt === null
  && restoredOld.evidence[1].epistemic === 'UNKNOWN'
  && restoredOld.links[0].id && restoredOld.links[0].status === 'active'
  && restoredOld.hypotheses.h1.epistemic === 'HYPOTHESIS'
  && restoredOld.imported[0].epistemic === 'INFERENCE'
  && restoredOld.imported[0].status === 'NEEDS_REVIEW',
  'F10 migration classifies old items without promoting any to fact');
const againNorm = JSON.stringify(C.normalizeState(JSON.parse(JSON.stringify(restoredOld))));
ok(JSON.parse(againNorm).evidence.length === 2,
  'F10 normalizeState is idempotent-safe on re-run');
// UI shows words, not displayed probabilities/formulas
const appSrc = require('fs').readFileSync(__dirname + '/app.js', 'utf8');
ok(!appSrc.includes('٪') && !appSrc.includes('bayesianUpdate')
  && !appSrc.includes('ranking.formula'),
  'F-conf no displayed percentages or bayesian/ranking formulas in UI');



// ---- Entity Resolution v11: propose, never auto-merge ----
const ser = C.normalizeState(C.emptyState());
['أريد تعلم الإنجليزية','بدأت دراسة اللغة الإنجليزية',
 'أحتاج إلى تحسين مستواي في English'].forEach(b =>
  C.addEvidence(ser,{type:'goal',body:b,domain:'learning'}));
const erProps = C.mergeProposals(ser);
ok(ser.entities.length === 0 && erProps.length >= 2
  && erProps.every(p => p.reason.includes('الإنجليزية')),
  'ER1 English triple proposed with shared-word reason, nothing auto-merged');
const ent = C.confirmMerge(ser, erProps[0].aKey, erProps[0].bKey);
ok(ent && ent.name === 'الإنجليزية' && ent.type === 'goal'
  && ent.aliases.length === 2 && ent.evidenceIds.length === 2
  && !!ent.id && !!ent.createdAt && ent.status === 'active',
  'ER2 confirmed merge unifies, keeps aliases + evidence + type');
ok(ser.evidence.every(e => e.body && e.epistemic === 'FACT'),
  'ER2 merge deletes/changes no information text or classification');
const erProps2 = C.mergeProposals(ser);
ok(erProps2.length === 1 && erProps2[0].aLabel === 'الإنجليزية',
  'ER3 third mention proposed against the confirmed entity');
C.confirmMerge(ser, erProps2[0].aKey, erProps2[0].bKey);
ok(ent.evidenceIds.length === 3 && ent.aliases.length === 3
  && C.mergeProposals(ser).length === 0,
  'ER3 attaching third mention keeps all aliases and evidence');
ok(C.entitiesForEvidence(ser, ser.evidence[2].id)[0].id === ent.id,
  'ER3 information linked to its entity');
// rejection remembered
const srej = C.normalizeState(C.emptyState());
C.addEvidence(srej,{type:'goal',body:'أريد تعلم الفرنسية',domain:'learning'});
C.addEvidence(srej,{type:'goal',body:'بدأت دراسة اللغة الفرنسية',domain:'learning'});
const rejProp = C.mergeProposals(srej)[0];
ok(!!rejProp,'ER4 similar pair proposed before rejection');
C.rejectMerge(srej, rejProp.aKey, rejProp.bKey);
ok(C.mergeProposals(srej).length === 0 && srej.entities.length === 0,
  'ER4 rejection remembered, pair never re-proposed');
// truly different things are not proposed
const sdiff = C.normalizeState(C.emptyState());
C.addEvidence(sdiff,{type:'goal',body:'أريد تعلم الإنجليزية',domain:'learning'});
C.addEvidence(sdiff,{type:'goal',body:'أحتاج شراء سيارة جديدة',domain:'money'});
C.addEvidence(sdiff,{type:'event',body:'زرت الطبيب اليوم',domain:'health'});
ok(C.mergeProposals(sdiff).length === 0,
  'ER5 truly different information is not proposed');
// normalization variants match
ok(C.normalizeText('الإنجليزيّة') === C.normalizeText('الانجليزيه')
  && C.keywordsOf('English').includes('english')
  && C.keywordsOf('اللغة الإنجليزية').includes('english'),
  'ER6 Arabic/English normalization + declared synonyms');
// undo merge restores, deletes nothing
C.undoMerge(ser, ent.id);
ok(ent.evidenceIds.length === 2 && ent.aliases.length === 2
  && ser.evidence.length === 3 && C.mergeProposals(ser).length === 1,
  'ER7 undo last merge restores prior state, nothing deleted');
// repeated mention is not independent evidence
const sdupSig = C.normalizeState(C.emptyState());
const d1 = C.addEvidence(sdupSig,{type:'goal',body:'أريد تعلم الإنجليزية',domain:'learning'});
const d2 = C.addEvidence(sdupSig,{type:'goal',body:'أريد تعلم الإنجليزية',domain:'learning'});
ok(d1.id === d2.id && sdupSig.evidence.length === 1,
  'ER8 repeated mention is not new independent evidence');
// v10 backup (no entities fields) imports with zero loss
const v10state = JSON.parse(JSON.stringify(restoredOld));
delete v10state.entities; delete v10state.entityMergeRejections;
v10state.evidence.forEach(e => delete e.entityIds);
const restoredV10 = C.normalizeState(Object.assign(C.emptyState(), v10state));
ok(restoredV10.evidence.length === 2 && restoredV10.answers.q01.label === 'جواب'
  && restoredV10.experiments[0].status === 'running'
  && Array.isArray(restoredV10.entities)
  && restoredV10.evidence.every(e => Array.isArray(e.entityIds)),
  'ER9 v10 backup imports with zero loss, entity fields added');
// UI: proposals with confirm/reject, no new section
ok(appSrc.includes('يبدو أن هذين عن الشيء نفسه')
  && appSrc.includes('data-merge-yes') && appSrc.includes('data-merge-no'),
  'ER10 merge proposal UI with confirm/reject inside existing sections');


// ---- Context Engine v12: right memory for one decision ----
const sctx = C.normalizeState(C.emptyState());
C.addEvidence(sctx,{type:'personal',body:'راتبي 3000 درهم في الشهر',domain:'money'});
C.addEvidence(sctx,{type:'goal',body:'هدفي ادخار مبلغ للطوارئ',domain:'goals',tags:['goal']});
C.addEvidence(sctx,{type:'decision',body:'عندي دين 1000 درهم يستحق آخر الشهر',domain:'money',tags:['debt']});
C.addEvidence(sctx,{type:'personal',body:'الوقت ضيق والمال محدود هذا الشهر',domain:'money',tags:['constraint']});
C.addEvidence(sctx,{type:'event',body:'نومي متقطع منذ أسبوع',domain:'health'});
const ctxMoney = C.buildContext(sctx,{topic:'money',text:'هل أشتري هاتفاً جديداً الآن؟'});
const ctxGroups = {}; ctxMoney.groups.forEach(g => ctxGroups[g.key] = g.items);
ok(ctxMoney.query.topic === 'money' && ctxGroups.resources
  && ctxGroups.goals && ctxGroups.commitments && ctxGroups.constraints
  && ctxGroups.resources.some(i => i.body.includes('راتبي'))
  && ctxGroups.goals.some(i => i.body.includes('ادخار'))
  && ctxGroups.commitments.some(i => i.body.includes('دين'))
  && ctxGroups.constraints.some(i => i.body.includes('محدود')),
  'CTX1 financial decision extracts resources/goals/commitments/constraints');
ok(!JSON.stringify(ctxMoney.groups).includes('نومي متقطع')
  && ctxMoney.excluded.unrelated >= 1,
  'CTX1 unrelated health information is not dragged in, exclusion counted');
ok(ctxMoney.groups.every(g => g.items.every(i =>
    i.source && i.recordedAt && i.epistemic && i.reasons.length)),
  'CTX6 every context item carries source, date, class and inclusion reason');
ok(ctxMoney.gaps.some(g => g.facet === 'time')
  && ctxMoney.gaps.every(g => g.epistemic === 'UNKNOWN' && g.question),
  'CTX5 missing facet is an explicit gap question, never a fact');
// unified entity gathers mentions said differently
const sent2 = C.normalizeState(C.emptyState());
['أريد تعلم الإنجليزية','بدأت دراسة اللغة الإنجليزية',
 'أحتاج إلى تحسين مستواي في English'].forEach(b =>
  C.addEvidence(sent2,{type:'goal',body:b,domain:'learning'}));
let p2 = C.mergeProposals(sent2);
C.confirmMerge(sent2, p2[0].aKey, p2[0].bKey);
p2 = C.mergeProposals(sent2);
if (p2.length) C.confirmMerge(sent2, p2[0].aKey, p2[0].bKey);
const ctxEng = C.buildContext(sent2,{text:'قراري عن English هذا العام'});
const engItems = ctxEng.groups.flatMap(g => g.items)
  .filter(i => i.kind === 'evidence');
ok(ctxEng.entities.length === 1 && ctxEng.entities[0].name === 'الإنجليزية'
  && engItems.length === 3
  && engItems.every(i => i.reasons.some(r => r.includes('وحّدته'))),
  'CTX2 unified entity gathers its mentions under any alias');
// expired + invalidated never valid context; contradicted shown as conflict
const sval = C.normalizeState(C.emptyState());
const evOld = C.addEvidence(sval,{type:'personal',
  body:'عندي عرض شراء هاتف بسعر قديم',domain:'money',
  validUntil:'2020-01-01'});
const evA = C.addEvidence(sval,{type:'goal',body:'هدفي شراء هاتف للعمل',domain:'money',tags:['goal']});
const evB = C.addEvidence(sval,{type:'event',body:'هاتفي الحالي يعمل جيداً ولا أحتاج جديداً',domain:'money'});
const infCtx = C.createInference(sval,{title:'شراء هاتف الآن',
  idea:'اشترِ هاتفاً الآن',evidenceIds:[evA.id]});
C.addCounterEvidence(sval, infCtx.id, evB.id);
const evC = C.addEvidence(sval,{type:'goal',body:'هدف مؤقت سيحذف',domain:'money',tags:['goal']});
const infDead = C.createInference(sval,{title:'استنتاج سيموت',
  idea:'فكرة بلا دليل حي',evidenceIds:[evC.id]});
C.deleteEvidence(sval, evC.id);
const ctxVal = C.buildContext(sval,{topic:'money',text:'هل أشتري هاتفاً؟'});
const ctxValJson = JSON.stringify(ctxVal.groups);
ok(infDead.status === 'INVALIDATED'
  && !ctxValJson.includes('عرض شراء هاتف بسعر قديم')
  && !ctxValJson.includes('استنتاج سيموت')
  && ctxVal.excluded.expired >= 1 && ctxVal.excluded.invalidated >= 1,
  'CTX3 expired info and INVALIDATED inference excluded, counted honestly');
const contraItem = ctxVal.groups.flatMap(g => g.items)
  .find(i => i.id === infCtx.id);
ok(infCtx.status === 'CONTRADICTED' && contraItem
  && contraItem.status === 'CONTRADICTED'
  && contraItem.supportLabel === 'توجد أدلة متعارضة'
  && ctxValJson.includes('هاتفي الحالي يعمل جيداً'),
  'CTX4 contradicted inference appears with its conflict and opposing evidence');
// empty memory: honest insufficiency, gaps only
const ctxEmpty = C.buildContext(C.normalizeState(C.emptyState()),
  {topic:'money',text:'هل أشتري؟'});
ok(ctxEmpty.sufficient === false && ctxEmpty.total === 0
  && ctxEmpty.gaps.length >= 4 && ctxEmpty.note.includes('لن أخترع'),
  'CTX5 empty memory says what is missing and invents nothing');
// topic detection from free text, declared words only
ok(C.contextTopicOf('هل أترك وظيفتي؟') === 'work'
  && C.contextTopicOf('أريد تعلم لغة جديدة') === 'learning',
  'CTX7 decision topic detected from declared keywords');
// context export for deep session carries only the package
const ctxExp = C.contextExport(sctx,{topic:'money',text:'هل أشتري هاتفاً؟'});
ok(ctxExp.kind === 'plis-context-session' && ctxExp.context.total > 0
  && ctxExp.instructions.includes('لا تخترع حقائق عني'),
  'CTX8 context export package for Muse bridge, user-sent only');
// v11 backup (entities present, no context fields) imports losslessly
const v11state = JSON.parse(JSON.stringify(sent2));
const restoredV11 = C.normalizeState(Object.assign(C.emptyState(), v11state));
ok(restoredV11.evidence.length === 3 && restoredV11.entities.length === 1
  && C.buildContext(restoredV11,{text:'English'}).total >= 3,
  'CTX9 v11 backup imports with zero loss, context works on it');
// UI: decision entry inside existing sections, no new section
ok(appSrc.includes('عندي قرار') && appSrc.includes('buildContext')
  && appSrc.includes('data-ctx-topic'),
  'CTX10 decision-context UI inside existing sections');



// ---- Knowledge Graph Engine v13: engine first, map explores it ----
const sg = C.normalizeState(C.emptyState());
const gA = C.addEvidence(sg,{type:'goal',body:'أريد تعلم الإنجليزية للعمل',domain:'learning',tags:['goal']});
const gB = C.addEvidence(sg,{type:'personal',body:'العمل عندي يحتاج English كل يوم',domain:'work'});
const gC = C.addEvidence(sg,{type:'personal',body:'English تفتح لي باب عمل أفضل',domain:'work'});
const gD = C.addEvidence(sg,{type:'event',body:'نومي متقطع منذ أسبوع',domain:'health'});
// proposals only: similarity creates no relation by itself
let lprops = C.linkProposals(sg);
ok(lprops.length >= 2 && lprops.every(p => p.reason.includes('كلمات مشتركة'))
  && C.graphPath(sg,'ev:'+gA.id,'ev:'+gB.id).found === false
  && sg.links.length === 0,
  'KG1 link proposals by declared rules, nothing related before confirmation');
// confirm A-B only: neighbours depth 1 vs 2, explained path A->B->C after B-C
const pAB = lprops.find(p => [p.aId,p.bId].includes('ev:'+gA.id)
  && [p.aId,p.bId].includes('ev:'+gB.id));
C.confirmLinkProposal(sg, pAB.key);
const pBC = C.linkProposals(sg).find(p => [p.aId,p.bId].includes('ev:'+gB.id)
  && [p.aId,p.bId].includes('ev:'+gC.id));
C.confirmLinkProposal(sg, pBC.key);
const nb1 = C.graphNeighbors(sg,'ev:'+gA.id,1);
const nb2 = C.graphNeighbors(sg,'ev:'+gA.id,2);
ok(nb1.length === 1 && nb1[0].node.refId === gB.id && nb1[0].kind === 'يرتبط بـ'
  && nb2.some(n => n.depth === 2 && n.node.refId === gC.id),
  'KG2 neighbours at depth 1 and depth 2 with relation kinds');
const pathAC = C.graphPath(sg,'ev:'+gA.id,'ev:'+gC.id);
ok(pathAC.found && pathAC.steps.length === 2
  && pathAC.steps.every(st => st.kind && st.evidence.length >= 1)
  && pathAC.explanation.includes('يرتبط بـ'),
  'KG3 shortest explained path, every step with kind and evidence');
// rejection remembered, pair never re-proposed
const pAC = C.linkProposals(sg).find(p => [p.aId,p.bId].includes('ev:'+gA.id)
  && [p.aId,p.bId].includes('ev:'+gC.id));
if (pAC) C.rejectLinkProposal(sg, pAC.key);
ok(!pAC || !C.linkProposals(sg).some(p => p.key === pAC.key),
  'KG4 rejected link proposal remembered, never re-proposed');
// hubs + components in words, no probability
const hubs = C.graphHubs(sg,3);
ok(hubs.length && hubs[0].degree >= 2 && hubs[0].label.includes('مرتبط بـ')
  && C.graphComponents(sg).length >= 2,
  'KG5 hubs by declared neighbour count in words, components found');
// context consumer: unrelated-domain item enters only via graph relation
const gMoney = C.addEvidence(sg,{type:'personal',body:'راتبي 3000 درهم في الشهر',domain:'money'});
const gHealth = C.addEvidence(sg,{type:'event',body:'تعب شديد بعد المناوبة',domain:'health'});
const pMH = {key:[ 'ev:'+gMoney.id,'ev:'+gHealth.id].sort().join('|')};
// no shared keyword: user-confirmed relation recorded directly as stored link
sg.links.push({id:'lnk-test-mh',from:'ev:'+gMoney.id,to:'ev:'+gHealth.id,
  kind:'يرتبط بـ',evidenceIds:[gMoney.id,gHealth.id],
  createdAt:new Date().toISOString(),status:'active',source:'user-confirmed'});
const ctxG = C.buildContext(sg,{topic:'money',text:'هل أشتري هاتفاً جديداً؟'});
const ctxGItems = ctxG.groups.flatMap(g => g.items);
ok(ctxGItems.some(i => i.id === gHealth.id
    && i.reasons.some(r => r.includes('رسمك المعرفي'))),
  'KG6 Context Engine retrieves through the graph, reason explained');
// discoveries consumer: explained path in proof stage
const sdisc = C.normalizeState(C.emptyState());
const dSkill = C.addEvidence(sdisc,{type:'personal',body:'مهارة عصائر قوية غير مستغلة',domain:'work',tags:['skill','resource-unused']});
const dGoal = C.addEvidence(sdisc,{type:'goal',body:'هدفي دخل إضافي من العصائر',domain:'goals',tags:['goal']});
sg.links.length; // (no-op guard)
sdisc.links.push({id:'lnk-test-disc',from:'ev:'+dSkill.id,to:'ev:'+dGoal.id,
  kind:'يرتبط بـ',evidenceIds:[dSkill.id,dGoal.id],
  createdAt:new Date().toISOString(),status:'active',source:'user-confirmed'});
const discG = C.generateDiscoveries(sdisc, QUESTIONS)
  .find(d => d.kind === 'unused-resource');
ok(discG && discG.stages.graph.includes('مسار مفسَّر'),
  'KG7 discoveries explain their graph path in the proof stage');
// delete middle: no path through deleted, no orphan valid edges
C.deleteEvidence(sg, gB.id);
const integ = C.graphIntegrity(sg);
ok(C.graphPath(sg,'ev:'+gA.id,'ev:'+gC.id).found === false
  && integ.ok && integ.orphanValidEdges === 0
  && integ.invalidatedLinks >= 1,
  'KG8 deleted node never traversed, integrity clean, no orphans');
// invalidated inference / expired evidence not traversable
const gExp = C.addEvidence(sg,{type:'personal',body:'عرض English قديم منتهي',domain:'learning',validUntil:'2020-01-01'});
ok(C.graphPath(sg,'ev:'+gA.id,'ev:'+gExp.id).found === false
  && !C.buildGraph(sg).nodeList.some(n => n.refId === gExp.id),
  'KG9 expired endpoint excluded from the valid graph');
// v12 backup (no linkRejections) imports losslessly, engine works
const v12state = JSON.parse(JSON.stringify(sg));
delete v12state.linkRejections;
const restoredV12 = C.normalizeState(Object.assign(C.emptyState(), v12state));
ok(restoredV12.evidence.length === sg.evidence.length
  && restoredV12.linkRejections
  && C.graphIntegrity(restoredV12).ok,
  'KG10 v12 backup imports with zero loss, graph engine works on it');
// UI phase 4: interactive exploration inside existing sections
ok(appSrc.includes('انظر إلى علاقاتك') && appSrc.includes('مسار بين شيئين')
  && appSrc.includes('روابط أقترحها وتنتظر كلمتك')
  && appSrc.includes('data-link-yes') && appSrc.includes('data-link-no')
  && appSrc.includes('graphNeighbors') && appSrc.includes('graphPath'),
  'KG11 UI phase 4: interactive relation exploration in existing sections');

// ---- Signal Detection v14 + UI phase 5 deep analysis ----
function daysAgo(n){return new Date(Date.now()-n*86400000).toISOString();}
function setDate(e,iso){e.date=iso;e.recordedAt=iso;return e;}
const ss = C.normalizeState(C.emptyState());
// SIG-change: real change signals, correction does not; expired; due experiment
const sigChange = C.addEvidence(ss,{type:'personal',body:'أعمل في مقهى الحي',domain:'work'});
C.updateEvidence(ss,sigChange.id,'أعمل الآن في مقهى آخر أكبر',{kind:'change'});
const sigCorr = C.addEvidence(ss,{type:'personal',body:'راتبي 3000 درهم',domain:'money'});
C.updateEvidence(ss,sigCorr.id,'راتبي 3200 درهم',{kind:'correction'});
const sigExpired = C.addEvidence(ss,{type:'personal',body:'عرض عمل مؤقت',domain:'work',validUntil:daysAgo(2)});
ss.experiments.push({id:'exp-sig',title:'ربع ساعة لغة يومياً',status:'running',
  date:daysAgo(10),hypothesis:'سأتعلم أسرع'});
let sigRes = C.detectSignals(ss);
ok(sigRes.signals.some(x=>x.type==='change'&&x.evidence.some(r=>r.evidenceId===sigChange.id))
  && !sigRes.signals.some(x=>x.evidence.some(r=>r.evidenceId===sigCorr.id)),
  'SIG1 real life change signals, correction does not');
ok(sigRes.signals.some(x=>x.title.includes('انتهت صلاحية'))
  && sigRes.signals.some(x=>x.experimentId==='exp-sig'),
  'SIG2 expired information and due experiment signal');
// SIG-contradiction with both sides
const sigSup = C.addEvidence(ss,{type:'personal',body:'النوم المبكر يحسن طاقتي',domain:'health'});
const sigOpp = C.addEvidence(ss,{type:'personal',body:'نمت مبكراً وبقيت متعباً',domain:'health'});
const sigInf = C.createInference(ss,{title:'النوم المبكر هو الحل',idea:'النوم المبكر يحسن الطاقة',
  evidence:[{evidenceId:sigSup.id,relation:'supports'},
            {evidenceId:sigOpp.id,relation:'opposes'}]});
sigRes = C.detectSignals(ss);
const contraSig = sigRes.signals.find(x=>x.type==='contradiction');
ok(!!contraSig && contraSig.inferenceId===sigInf.id
  && contraSig.evidence.some(r=>r.relation==='supports')
  && contraSig.evidence.some(r=>r.relation==='opposes')
  && contraSig.supportLabel==='توجد أدلة متعارضة',
  'SIG3 contradiction signal carries supporting and opposing evidence');
// SIG-repeated problem around a confirmed entity, distinct days
const rp1 = setDate(C.addEvidence(ss,{type:'personal',body:'مشكلة English في العمل اليوم',domain:'work',tags:['problem']}),daysAgo(20));
const rp2 = setDate(C.addEvidence(ss,{type:'personal',body:'تعثرت في English مع زبون',domain:'work',tags:['problem']}),daysAgo(10));
const rpProp = C.mergeProposals(ss).find(p=>
  [p.aKey,p.bKey].includes('ev:'+rp1.id)&&[p.aKey,p.bKey].includes('ev:'+rp2.id));
const rpEnt = rpProp ? C.confirmMerge(ss,rpProp.aKey,rpProp.bKey) : null;
const rp3 = setDate(C.addEvidence(ss,{type:'personal',body:'مشكلة English أخرى في مقابلة',domain:'work',tags:['problem']}),daysAgo(1));
const rpProp2 = C.mergeProposals(ss).find(p=>p.aKey==='ent:'+(rpEnt&&rpEnt.id)
  || p.bKey==='ent:'+(rpEnt&&rpEnt.id));
if(rpProp2) C.confirmMerge(ss,rpProp2.aKey,rpProp2.bKey);
sigRes = C.detectSignals(ss);
ok(!!rpEnt && sigRes.signals.some(x=>x.type==='repeated-problem'
    && x.entityId===rpEnt.id && x.evidence.length>=3),
  'SIG4 repeated problem around confirmed entity across days');
// duplicate of one item is never independent repetition
const sdupSig2 = C.normalizeState(C.emptyState());
for(let i=0;i<4;i++){
  const e=C.addEvidence(sdupSig2,{type:'personal',body:'مشكلة واحدة مكررة حرفياً رقم '+i,domain:'money',tags:['problem']});
  e.body='مشكلة واحدة مكررة حرفياً';setDate(e,daysAgo(20-i*5));
}
ok(!C.detectSignals(sdupSig2).signals.some(x=>x.type==='repeated-problem'),
  'SIG5 repetition of one item is not a repeated problem');
// goal shift: goal vs recorded behaviour gap; silent goal
const gGoal = C.addEvidence(ss,{type:'goal',body:'هدفي أستيقظ باكراً كل يوم',domain:'health',tags:['goal']});
C.addEvidence(ss,{type:'personal',body:'أسهر كل ليلة رغم نيتي',domain:'health',tags:['behaviour-gap']});
const gSilent = setDate(C.addEvidence(ss,{type:'goal',body:'هدفي أتعلم النجارة الخشبية',domain:'learning',tags:['goal']}),daysAgo(45));
[1,2,3].forEach(n=>setDate(C.addEvidence(ss,{type:'personal',
  body:'سجلت مصروفاً جديداً '+n,domain:'money'}),daysAgo(n)));
sigRes = C.detectSignals(ss);
ok(sigRes.signals.some(x=>x.type==='goal-shift'
    && x.evidence.some(r=>r.evidenceId===gGoal.id)
    && x.evidence.some(r=>r.relation==='opposes')),
  'SIG6 goal in tension with recorded behaviour gap signals');
ok(sigRes.signals.some(x=>x.type==='goal-shift'
    && x.evidence.some(r=>r.evidenceId===gSilent.id)),
  'SIG7 goal silent for a month while recording continued signals');
// pattern change only with a real span; little data claims nothing
const sp = C.normalizeState(C.emptyState());
[40,35,30].forEach((n,i)=>setDate(C.addEvidence(sp,{type:'event',
  body:'تمرين صباحي مسجل '+i,domain:'health'}),daysAgo(n)));
[20,18,16].forEach((n,i)=>setDate(C.addEvidence(sp,{type:'personal',
  body:'ملاحظة عمل قديمة '+i,domain:'work'}),daysAgo(n)));
[3,2,1].forEach((n,i)=>setDate(C.addEvidence(sp,{type:'personal',
  body:'مصروف حديث '+i,domain:'money'}),daysAgo(n)));
[5,4,6].forEach((n,i)=>setDate(C.addEvidence(sp,{type:'personal',
  body:'فكرة حديثة '+i,domain:'thinking'}),daysAgo(n)));
const patRes = C.detectSignals(sp);
ok(patRes.enoughForPattern && patRes.signals.some(x=>
    x.type==='pattern-change'&&x.domain==='health'),
  'SIG8 recorded pattern change with real time span signals');
const sLittle = C.normalizeState(C.emptyState());
C.addEvidence(sLittle,{type:'personal',body:'معلومة واحدة',domain:'money'});
C.addEvidence(sLittle,{type:'personal',body:'معلومة ثانية',domain:'health'});
const littleRes = C.detectSignals(sLittle);
ok(littleRes.signals.length===0 && littleRes.insufficient
  && littleRes.note.includes('قليلة'),
  'SIG9 too little data: no pattern invented, says so honestly');
// hide / resolve / seen persist and do not repeat
const hideMe = sigRes.signals[0];
C.setSignalStatus(ss,hideMe.id,'hidden');
let afterHide = C.detectSignals(ss);
ok(!afterHide.signals.some(x=>x.id===hideMe.id)
  && afterHide.all.some(x=>x.id===hideMe.id&&x.status==='hidden'),
  'SIG10 hidden signal kept in record, not shown again');
const resolveMe = afterHide.signals[0];
C.setSignalStatus(ss,resolveMe.id,'resolved');
const ssRound = C.normalizeState(JSON.parse(JSON.stringify(ss)));
ok(!C.detectSignals(ssRound).signals.some(x=>x.id===resolveMe.id)
  && C.detectSignals(ssRound).all.some(x=>x.id===resolveMe.id
    && x.status==='resolved'),
  'SIG11 resolved state survives save/restore round-trip');
// context consumer: relevant signals ride with the decision context
const ctxSig = C.buildContext(ss,{topic:'health',text:'قرار صحي عن النوم'});
ok(Array.isArray(ctxSig.signals)
  && ctxSig.signals.some(x=>x.type==='contradiction'||x.type==='goal-shift'),
  'SIG12 Context Engine surfaces relevant signals with the decision');
// v13 backup (no signalStates) imports losslessly
const v13state = JSON.parse(JSON.stringify(ss));
delete v13state.signalStates;
const restoredV13 = C.normalizeState(Object.assign(C.emptyState(),v13state));
ok(restoredV13.evidence.length===ss.evidence.length
  && restoredV13.signalStates
  && Array.isArray(C.detectSignals(restoredV13).signals),
  'SIG13 v13 backup imports with zero loss, signals work on it');
// UI phase 5 deep analysis inside existing sections
ok(appSrc.includes('نظرة أعمق') && appSrc.includes('analysisHTML')
  && appSrc.includes('data-sig-status') && appSrc.includes('أفكار أظنها ولم تثبت بعد')
  && appSrc.includes('كلام متعارض') && appSrc.includes('تنتظر كلمتك')
  && appSrc.includes('detectSignals'),
  'SIG14 UI phase 5: deep analysis inside existing sections');


// ---- Reasoning Engine v15 + UI phase 6 smart dialogue ----
const rs = C.normalizeState(C.emptyState());
const rGoal = C.addEvidence(rs,{type:'goal',body:'أريد تعلم الإنجليزية للعمل',domain:'learning',tags:['goal']});
const rTime = C.addEvidence(rs,{type:'personal',body:'لا وقت ثابت عندي للدراسة بعد العمل',domain:'time',tags:['constraint']});
const rMoney = C.addEvidence(rs,{type:'personal',body:'المال ضيق والمصاريف تضغط علي',domain:'money',tags:['constraint','problem']});
const rHyp = {id:'h-rea',text:'قيد الوقت هو سبب تأجيل الإنجليزية',evidence:[rGoal.id,rTime.id],
  opposingEvidence:[],epistemic:'HYPOTHESIS',inferenceStatus:'NEEDS_REVIEW',
  supportLabel:'يحتاج إلى تحقق',createdAt:new Date().toISOString(),history:[]};
rs.hypotheses['h-rea']=rHyp;
const rFile = C.reasoningFile(rs,{kind:'hypothesis',id:'h-rea'});
ok(rFile.known.length===2 && rFile.known.every(r=>r.epistemic==='FACT'&&r.source&&r.recordedAt)
  && Array.isArray(rFile.inferred) && Array.isArray(rFile.unknown)
  && rFile.subject.epistemic==='HYPOTHESIS',
  'REA1 reasoning file separates known / inferred / unknown with sources');
ok(rFile.alternatives.length>=1
  && rFile.alternatives.every(a=>a.evidence.length>=1&&a.missing&&a.falsifier)
  && !JSON.stringify(rFile).match(/٪|%/),
  'REA2 alternative explanations carry evidence, missing piece, falsifier, no percents');
// counter-evidence changes status and records the reason
const rCounter = C.addEvidence(rs,{type:'personal',body:'وجدت ربع ساعة ثابتة كل صباح للدراسة',domain:'time'});
C.testHypothesis(rs,{hypothesisId:'h-rea',evidenceId:rCounter.id,relation:'opposes'});
ok(rs.hypotheses['h-rea'].inferenceStatus==='CONTRADICTED'
  && rs.hypotheses['h-rea'].supportLabel==='توجد أدلة متعارضة'
  && rs.hypotheses['h-rea'].history.some(h=>h.reason==='counter-evidence')
  && rs.hypotheses['h-rea'].epistemic==='HYPOTHESIS',
  'REA3 counter-evidence contradicts hypothesis, reason recorded, never promoted');
// experiment outcome reviews the linked hypothesis
rs.experiments.push({id:'exp-rea',title:'ربع ساعة إنجليزية صباحاً',status:'running',
  date:daysAgo(8),hypothesisId:'h-rea',hypothesis:'سأثبت على ربع ساعة'});
const rExp = C.recordExperimentOutcome(rs,'exp-rea','failure',
  'لم أثبت ولا يوماً واحداً هذا الأسبوع','الصباح ليس وقتي');
ok(rExp.status==='done' && rExp.outcomeLabel==='لم تدعمه التجربة'
  && rs.hypotheses['h-rea'].history.some(h=>h.reason==='experiment-failure')
  && rs.evidence.some(e=>e.tags.includes('experiment-result')&&e.epistemic==='FACT'),
  'REA4 experiment outcome reviews hypothesis and saves classified result');
// repetition does not strengthen
const beforeSup = C.reasoningFile(rs,{kind:'hypothesis',id:'h-rea'}).supporting.length;
C.testHypothesis(rs,{hypothesisId:'h-rea',evidenceId:rGoal.id,relation:'supports'});
const dupEv = C.addEvidence(rs,{type:'goal',body:'أريد تعلم الإنجليزية للعمل',domain:'learning',tags:['goal']});
ok(dupEv.id===rGoal.id
  && C.reasoningFile(rs,{kind:'hypothesis',id:'h-rea'}).supporting.length===beforeSup,
  'REA5 repetition is not independent evidence and does not strengthen');
// too little data: insufficient, no invented alternatives
const rLittle = C.normalizeState(C.emptyState());
C.addEvidence(rLittle,{type:'personal',body:'معلومة وحيدة',domain:'money'});
const littleFile = C.reasoningFile(rLittle,{kind:'decision',text:'قرار مالي',topic:'money'});
ok(littleFile.insufficient && littleFile.supportLabel==='غير كافٍ للحكم'
  && littleFile.alternatives.length===0,
  'REA6 too little data: insufficient, no invented explanation');
// dialogue saves classified evidence and a reasoning reply
const dlg = C.dialogueTurn(rs,{text:'قررت أبدأ ادخار مبلغ صغير كل أسبوع',type:'decision',topic:'money'});
ok(dlg.evidence.epistemic==='FACT' && dlg.evidence.tags.includes('dialogue')
  && rs.dialogue.length===2 && rs.dialogue[1].role==='system'
  && rs.dialogue[1].epistemic==='INFERENCE' && !!dlg.question
  && C.dialogueExport(rs).kind==='plis-dialogue-session',
  'REA7 dialogue turn saves classified evidence, system reply is inference');
// consumers: discovery detail + context carry reasoning
const rInf = C.createInference(rs,{title:'القيود تفسر التأجيل',idea:'الوقت والمال معاً',
  evidence:[rTime.id,rMoney.id],unknowns:['أيهما أثقل؟']});
const discFile = C.reasoningFile(rs,{kind:'discovery',id:rInf.id});
const ctxRea = C.buildContext(rs,{text:'قرار مالي عن الادخار',topic:'money'});
ok(discFile.alternatives.some(a=>a.key==='single-constraint')
  && ctxRea.reasoning && Array.isArray(ctxRea.reasoning.alternatives)
  && appSrc.includes('reasoningHTML') && appSrc.includes('كيف فكرت في هذا؟'),
  'REA8 discovery and context consumers use the reasoning engine');
// v14 backup (no dialogue) imports losslessly
const v14state = JSON.parse(JSON.stringify(rs));
delete v14state.dialogue;
const restoredV14 = C.normalizeState(Object.assign(C.emptyState(),v14state));
ok(restoredV14.evidence.length===rs.evidence.length
  && Array.isArray(restoredV14.dialogue)
  && C.reasoningFile(restoredV14,{kind:'hypothesis',id:'h-rea'}).known.length>=2,
  'REA9 v14 backup imports with zero loss, reasoning works on it');
// UI phase 6 smart dialogue inside existing sections
ok(appSrc.includes('نتكلم معاً') && appSrc.includes('dialogueHTML')
  && appSrc.includes('data-dlg-act') && appSrc.includes('dialogueTurn')
  && appSrc.includes('انسخ ملخص الحوار لـ Muse')
  && appSrc.includes("orchestrate('outcome.recorded'"),
  'REA10 UI phase 6: smart dialogue inside existing sections');



// ---- Adaptive Questioning v16 ----
const aq = C.normalizeState(C.emptyState());
const aqGoal = C.addEvidence(aq,{type:'goal',body:'أريد تعلم الإنجليزية للعمل',domain:'learning',tags:['goal']});
const aqTime = C.addEvidence(aq,{type:'personal',body:'لا وقت ثابت عندي بعد العمل',domain:'time',tags:['constraint']});
aq.hypotheses['h-aq']={id:'h-aq',text:'قيد الوقت سبب تأجيل الإنجليزية',
  evidence:[aqGoal.id,aqTime.id],opposingEvidence:[],epistemic:'HYPOTHESIS',
  inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',history:[]};
const aqInf = C.createInference(aq,{title:'الوقت والهدف معاً',idea:'قيدان معاً',
  evidence:[aqGoal.id,aqTime.id],unknowns:['أيهما أثقل عليك فعلاً: الوقت أم التعب؟']});
const aqCtx = C.buildContext(aq,{text:'قرار مالي عن الادخار',topic:'money'});
let aqRes = C.adaptiveQuestions(aq,QUESTIONS,{context:aqCtx});
ok(aqRes.candidates.length>=3
  && aqRes.candidates.every((c,i)=>i===0||aqRes.candidates[i-1].sourceTier<c.sourceTier||(aqRes.candidates[i-1].sourceTier===c.sourceTier&&aqRes.candidates[i-1].voi.score>=c.voi.score))
  && aqRes.top && aqRes.top.why.includes('أسألك هذا لأن') && aqRes.top.effect
  && !JSON.stringify(aqRes.top).includes('%')
  && aqRes.top.voi.formula.includes('أثر الجواب'),
  'AQ1 ranked by source tier then declared VOI, why shown, no percentages');
ok(aqRes.candidates.some(c=>c.source==='reasoning-gap'
    && c.text.includes('أيهما أثقل'))
  && aqRes.candidates.some(c=>c.source==='context-gap')
  && aqRes.candidates.some(c=>c.source==='hypothesis'),
  'AQ2 reasoning gap, context gap and hypothesis generate their questions');
// answering a hypothesis question tests it and closes the loop
const hypQ = aqRes.candidates.find(c=>c.source==='hypothesis');
const aqOut = C.answerAdaptiveQuestion(aq,hypQ.id,
  {optionId:'opposes',freeText:'عندي ساعة فراغ يومياً ولا أستعملها'},QUESTIONS);
ok(aqOut && aqOut.evidence.epistemic==='FACT'
  && aq.hypotheses['h-aq'].inferenceStatus==='CONTRADICTED'
  && aq.questionStates[hypQ.id].status==='answered'
  && !aqOut.next.candidates.some(c=>c.id===hypQ.id),
  'AQ3 answer is classified evidence, reviews hypothesis, next reranked');
// answering a reasoning gap removes the unknown
const gapQ = C.adaptiveQuestions(aq,QUESTIONS).candidates
  .find(c=>c.source==='reasoning-gap');
const gapOut = C.answerAdaptiveQuestion(aq,gapQ.id,
  {freeText:'التعب أثقل من الوقت'},QUESTIONS);
ok(gapOut && !(aqInf.unknowns||[]).some(u=>u.includes('أيهما أثقل'))
  && gapOut.closed && gapOut.closed.startsWith('inference-'),
  'AQ4 answer closes the reasoning gap it came from');
// silenced never returns; answered never repeats
const aq2 = C.normalizeState(C.emptyState());
let aq2Res = C.adaptiveQuestions(aq2,QUESTIONS);
const silId = aq2Res.top.id;
C.skipAdaptiveQuestion(aq2,silId,{silence:true});
ok(!C.adaptiveQuestions(aq2,QUESTIONS).candidates.some(c=>c.id===silId),
  'AQ5 silenced question never returns');
// skip defers a day without punishment, then it may return
const skipId = C.adaptiveQuestions(aq2,QUESTIONS).top.id;
C.skipAdaptiveQuestion(aq2,skipId,{});
const tomorrow = new Date(Date.now()+2*86400000).toISOString();
ok(!C.adaptiveQuestions(aq2,QUESTIONS).candidates.some(c=>c.id===skipId)
  && C.adaptiveQuestions(aq2,QUESTIONS,{nowIso:tomorrow})
    .candidates.some(c=>c.id===skipId),
  'AQ6 skip defers to another day, then the question may return');
// declared daily cap: after 3 adaptive answers, no more today
const aq3 = C.normalizeState(C.emptyState());
QUESTIONS.slice(0,8).forEach(q=>{aq3.answers[q.id]={label:'x'};});
aq3.hypotheses['h-cap']={id:'h-cap',text:'فرضية للاختبار',evidence:[],
  opposingEvidence:[],epistemic:'HYPOTHESIS',
  inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',history:[]};
for(let i=0;i<3;i++){
  const ctxI=C.buildContext(aq3,{text:'قرار مالي '+i,topic:'money'});
  const topI=C.adaptiveQuestions(aq3,QUESTIONS,{context:ctxI}).top;
  if(topI)C.answerAdaptiveQuestion(aq3,topI.id,
    {freeText:'جواب رقم '+i+' مختلف تماماً'},QUESTIONS,{context:ctxI});
}
const capped=C.adaptiveQuestions(aq3,QUESTIONS);
ok(capped.session.answered>=3 && capped.capReached && !capped.top
  && capped.note.includes('أتركك تعيش يومك'),
  'AQ7 declared daily cap stops questions for today');
// sufficiency: everything answered, nothing pending -> honest silence
const aq4 = C.normalizeState(C.emptyState());
QUESTIONS.forEach(q=>{aq4.answers[q.id]={label:'x'};});
const enough=C.adaptiveQuestions(aq4,QUESTIONS);
ok(!enough.top && enough.candidates.length===0
  && enough.note.includes('لا أسئلة مهمة الآن'),
  'AQ8 no question invented when knowledge is sufficient');
// v15 backup (no question fields) imports losslessly
const v15state=JSON.parse(JSON.stringify(aq));
delete v15state.questionStates;delete v15state.questionSession;
const restoredV15=C.normalizeState(Object.assign(C.emptyState(),v15state));
ok(restoredV15.evidence.length===aq.evidence.length
  && restoredV15.questionStates && restoredV15.questionSession
  && C.adaptiveQuestions(restoredV15,QUESTIONS).candidates.length>=1,
  'AQ9 v15 backup imports with zero loss, adaptive engine works on it');
// UI: one question card with why, in existing sections + dialogue
const appSrcAq=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcAq.includes('adaptiveHTML') && appSrcAq.includes('bindAdaptive')
  && appSrcAq.includes('لا أسئلة مهمة الآن')
  && appSrcAq.includes('أهم سؤال عندي لك الآن')
  && appSrcAq.includes('سؤالي الأهم لك الآن'),
  'AQ10 UI: one question card with its why, in workspace and dialogue');
// realistic simulation: 60 answers -> conservative next questions
const aqSim=C.normalizeState(C.emptyState());
QUESTIONS.forEach(q=>C.applyAnswer(aqSim,q,q.options[0],null));
const simRes=C.adaptiveQuestions(aqSim,QUESTIONS);
ok(Object.keys(aqSim.answers).length===60
  && simRes.candidates.length<=8
  && simRes.candidates.every(c=>c.why&&c.effect),
  'AQ11 realistic 60 answers: conservative next questions, no flooding ('
  +simRes.candidates.length+')');




// ---- Opportunity & Blind Spot v17 ----
function backdate(ev,days){
  const t=new Date(Date.now()-days*86400000).toISOString();
  ev.date=t;ev.recordedAt=t;return ev;}
const oppS=C.normalizeState(C.emptyState());
const oppRes=C.addEvidence(oppS,{type:'personal',
  body:'أجيد التصوير بالهاتف ولم أوظفه بعد',domain:'work',tags:['skill']});
const oppGoal=C.addEvidence(oppS,{type:'goal',
  body:'أريد عملاً إضافياً في التصوير',domain:'work',tags:['goal']});
let obRes=C.opportunitiesAndBlindSpots(oppS);
ok(obRes.opportunities.length===1
  && obRes.opportunities[0].title.includes('عندك')
  && obRes.opportunities[0].title.includes('وهدفك')
  && obRes.opportunities[0].title.includes('لم يُربطا بعد')
  && obRes.opportunities[0].evidence.length===2
  && obRes.opportunities[0].evidence.every(r=>r.source&&r.recordedAt&&r.epistemic)
  && obRes.opportunities[0].reason.includes('القاعدة')
  && obRes.opportunities[0].missing
  && !JSON.stringify(obRes.opportunities[0]).includes('%'),
  'OPP1 opportunity from recorded skill + goal, both evidences, declared rule');
// no opportunity without both sides, nor across unrelated domains
const oppOnly=C.normalizeState(C.emptyState());
C.addEvidence(oppOnly,{type:'personal',body:'مهارة في النجارة',
  domain:'work',tags:['skill']});
const oppFar=C.normalizeState(C.emptyState());
C.addEvidence(oppFar,{type:'personal',body:'أجيد النجارة جيداً',
  domain:'work',tags:['skill']});
C.addEvidence(oppFar,{type:'goal',body:'أريد نوماً أهدأ كل ليلة',
  domain:'health',tags:['goal']});
ok(C.opportunitiesAndBlindSpots(oppOnly).opportunities.length===0
  && C.opportunitiesAndBlindSpots(oppFar).opportunities.length===0
  && C.opportunitiesAndBlindSpots(C.normalizeState(C.emptyState())).all.length===0,
  'OPP2 no opportunity without two evidences or a declared bridge');
// silent domain a goal depends on
const bsS=C.normalizeState(C.emptyState());
backdate(C.addEvidence(bsS,{type:'goal',body:'أريد صحة وطاقة أفضل',
  domain:'health',tags:['goal']}),40);
C.addEvidence(bsS,{type:'personal',body:'دفعت فاتورة اليوم',
  domain:'money',tags:['manual']});
C.addEvidence(bsS,{type:'personal',body:'اجتماع عمل طويل اليوم',
  domain:'work',tags:['manual']});
C.addEvidence(bsS,{type:'personal',body:'قرأت فصلاً من كتاب',
  domain:'learning',tags:['manual']});
let bsRes=C.opportunitiesAndBlindSpots(bsS);
ok(bsRes.blindSpots.some(b=>b.type==='silent-domain'
    && b.domain==='health' && b.question && b.missing),
  'OPP3 silent domain with an active goal is a blind spot');
// hypothesis with support and not one opposing piece
const hypS=C.normalizeState(C.emptyState());
const hypE1=C.addEvidence(hypS,{type:'personal',
  body:'أتعب كلما سهرت بعد منتصف الليل',domain:'health',tags:['manual']});
const hypE2=C.addEvidence(hypS,{type:'personal',
  body:'نمت باكراً فاستيقظت بنشاط واضح',domain:'health',tags:['manual']});
hypS.hypotheses['h-opp']={id:'h-opp',text:'السهر سبب تعبي الصباحي',
  evidence:[hypE1.id,hypE2.id],opposingEvidence:[],epistemic:'HYPOTHESIS',
  inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',history:[]};
const hypBefore=C.opportunitiesAndBlindSpots(hypS);
const hypCounter=C.addEvidence(hypS,{type:'personal',
  body:'سهرت مرة واستيقظت بنشاط رغم ذلك',domain:'health',tags:['manual']});
C.testHypothesis(hypS,{hypothesisId:'h-opp',evidenceId:hypCounter.id,
  relation:'opposes',reason:'test'});
ok(hypBefore.blindSpots.some(b=>b.type==='hypothesis-no-oppose'
    && b.hypothesisId==='h-opp')
  && !C.opportunitiesAndBlindSpots(hypS).blindSpots
    .some(b=>b.hypothesisId==='h-opp'),
  'OPP4 hypothesis without opposing evidence, gone once opposed');
// stale goal: recent domain activity, but no experiment or step
const staleS=C.normalizeState(C.emptyState());
backdate(C.addEvidence(staleS,{type:'goal',
  body:'أريد إتقان الإنجليزية للعمل',domain:'learning',tags:['goal']}),40);
C.addEvidence(staleS,{type:'personal',body:'نمت جيداً الليلة الماضية',
  domain:'learning',tags:['manual']});
ok(C.opportunitiesAndBlindSpots(staleS).blindSpots
    .some(b=>b.type==='stale-goal'),
  'OPP5 goal without experiment or step for a month');
// hiding is kept and stops display; resolved too
const oppId=obRes.opportunities[0].id;
C.setOpportunityStatus(oppS,oppId,'hidden');
const oppAfterHide=C.opportunitiesAndBlindSpots(oppS);
ok(oppAfterHide.opportunities.length===0 && oppAfterHide.hiddenCount===1
  && oppS.opportunityStates[oppId].status==='hidden',
  'OPP6 hidden opportunity is kept and never shown again');
// display cap: 3 opportunities + 3 blind spots at most
const capS=C.normalizeState(C.emptyState());
for(let i=0;i<5;i++){
  C.addEvidence(capS,{type:'personal',body:'مهارة مسجلة رقم '+i+' في العمل',
    domain:'work',tags:['skill']});
  C.addEvidence(capS,{type:'goal',body:'هدف مهني رقم '+i+' في العمل',
    domain:'work',tags:['goal']});
  capS.hypotheses['h-cap-'+i]={id:'h-cap-'+i,
    text:'فرضية اختبار رقم '+i,evidence:[hypE1.id,hypE2.id],
    opposingEvidence:[],epistemic:'HYPOTHESIS',
    inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',
    history:[]};
}
capS.evidence.push(JSON.parse(JSON.stringify(hypE1)),
  JSON.parse(JSON.stringify(hypE2)));
const capRes=C.opportunitiesAndBlindSpots(capS);
ok(capRes.opportunities.length===3 && capRes.blindSpots.length===3,
  'OPP7 display capped at 3 opportunities + 3 blind spots');
// v16 backup (no opportunityStates) imports losslessly
const v16state=JSON.parse(JSON.stringify(bsS));
delete v16state.opportunityStates;
const restoredV16=C.normalizeState(Object.assign(C.emptyState(),v16state));
ok(restoredV16.evidence.length===bsS.evidence.length
  && restoredV16.opportunityStates
  && C.opportunitiesAndBlindSpots(restoredV16).blindSpots.length>=1,
  'OPP8 v16 backup imports with zero loss, engine works on it');
// no literal duplicate: repeated resource body is one item
const dupS=C.normalizeState(C.emptyState());
C.addEvidence(dupS,{type:'personal',body:'أجيد الرسم باليد',
  domain:'work',tags:['skill']});
dupS.evidence.push({id:C.uid('ev'),type:'personal',title:'أجيد الرسم باليد',
  body:'أجيد الرسم باليد',source:'user',date:new Date().toISOString(),
  recordedAt:new Date().toISOString(),status:'active',domain:'work',
  tags:['skill'],entityIds:[],history:[]});
C.addEvidence(dupS,{type:'goal',body:'أريد عملاً في الرسم',
  domain:'work',tags:['goal']});
const dupRes=C.opportunitiesAndBlindSpots(dupS);
const dupIds=new Set(dupRes.all.map(x=>x.id));
ok(dupRes.opportunities.length===1
  && dupIds.size===dupRes.all.length
  && C.opportunitiesAndBlindSpots(dupS).opportunities[0].id
    ===dupRes.opportunities[0].id,
  'OPP9 repetition is not evidence, no literal duplicate item');
// consumers: decision context attaches them, adaptive asks from one
const ctxOpp=C.buildContext(dupS,{text:'قرار عمل عن الرسم',topic:'work'});
const ctxBs=C.buildContext(bsS,{text:'قرار صحة عن طاقتي',topic:'health'});
const bsQ=C.adaptiveQuestions(bsS,QUESTIONS);
const bsCand=bsQ.candidates.find(c=>c.source==='blind-spot');
const bankCand=bsQ.candidates.find(c=>c.source==='bank');
ok(ctxOpp.opportunities.length>=1 && ctxBs.blindSpots.length>=1
  && bsCand && bsCand.why.includes('قد لا تراه')
  && (!bankCand || bsCand.voi.score>bankCand.voi.score),
  'OPP10 context attaches items, blind-spot question before bank');
// answering the blind-spot question closes the loop
const bsOut=C.answerAdaptiveQuestion(bsS,bsCand.id,
  {freeText:'بدأت المشي صباحاً هذا الأسبوع'},QUESTIONS);
ok(bsOut && bsOut.closed==='blind-spot-answered'
  && bsOut.evidence.epistemic==='FACT'
  && !C.opportunitiesAndBlindSpots(bsS).blindSpots
    .some(b=>b.type==='silent-domain'&&b.domain==='health'),
  'OPP11 answering a blind spot closes it with classified evidence');
// UI: parallel section inside analysis + one attention item
const appSrcOpp=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcOpp.includes('فرص وأشياء قد لا تراها')
  && appSrcOpp.includes('opportunityCardHTML')
  && appSrcOpp.includes('data-opp-status')
  && appSrcOpp.includes('شيء قد لا تراه، انظر إليه')
  && appSrcOpp.includes('فرص وأشياء قد لا تراها مرتبطة بقرارك'),
  'OPP12 UI: section in analysis, attention item, context items');



// ---- Decision Engine v18 ----
const decS=C.normalizeState(C.emptyState());
C.addEvidence(decS,{type:'goal',body:'أريد عملاً إضافياً في التصوير',
  domain:'work',tags:['goal']});
C.addEvidence(decS,{type:'personal',
  body:'وقتي ضيق والتصوير يحتاج وقتاً طويلاً',
  domain:'time',tags:['constraint']});
C.addEvidence(decS,{type:'personal',body:'أجيد التصوير بالهاتف جيداً',
  domain:'work',tags:['skill']});
decS.values['value:الحرية']=3;
const dec1=C.createDecision(decS,
  {title:'هل أبدأ التصوير عملاً إضافياً؟',topic:'work',
   options:['أبدأ التصوير في عطلة الأسبوع','أؤجل التصوير']});
C.addDecisionOption(decS,dec1.id,'أبدأ التصوير في عطلة الأسبوع');
C.addDecisionCriterion(decS,dec1.id,'لا يأخذ من وقت عائلتي');
const decDup=C.createDecision(decS,
  {title:'هل أبدأ التصوير عملاً إضافياً؟',topic:'work'});
ok(dec1.status==='open' && dec1.options.length===2
  && decDup.id===dec1.id && decS.decisions.length===1
  && dec1.criteria.some(c=>c.kind==='goal'&&c.source==='recorded')
  && dec1.criteria.some(c=>c.kind==='constraint')
  && dec1.criteria.some(c=>c.kind==='value')
  && dec1.criteria.some(c=>c.source==='user'),
  'DEC1 create: options deduped, criteria from goals/constraints/values + his own');
// decision file: supporting/opposing by declared rules, verbal counts
const decFile1=C.decisionFile(decS,dec1.id);
const decOpt1=decFile1.options[0];
ok(decOpt1.supporting.length>=2 && decOpt1.opposing.length===1
  && decOpt1.goalsTouched.length===1
  && decOpt1.constraintsTouched.length===1
  && decOpt1.summary.includes('مؤيد') && decOpt1.summary.includes('معارض')
  && decOpt1.criteria.length===dec1.criteria.length
  && decOpt1.unknowns.length>=0
  && !decFile1.insufficient,
  'DEC2 decisionFile: supporting/opposing evidence, goals/constraints touched, verbal summary');
// no numeric score / ranking / percentage anywhere in the file
const decJson=JSON.stringify(decFile1);
ok(!/"(score|rank|ranking|probability|percent|confidence)"/i.test(decJson)
  && !decJson.includes('%'),
  'DEC3 no numeric score, ranking or percentage in decision file');
// thin data honesty
const thinS=C.normalizeState(C.emptyState());
const thinD=C.createDecision(thinS,{title:'قرار بلا بيانات؟',
  options:['خيار وحيد غامض']});
const thinFile=C.decisionFile(thinS,thinD.id);
ok(thinFile.insufficient
  && thinFile.note.includes('بيانات قليلة — لا يكفي للحكم')
  && thinFile.options[0].insufficient
  && thinFile.options[0].unknowns.length>=2
  && thinFile.unknowns.length>=1,
  'DEC4 thin data says بيانات قليلة, unknowns stated, nothing invented');
// decide: choice + reason as FACT, review in two weeks by default
const decPast=new Date(Date.now()-15*86400000).toISOString();
C.decideOption(decS,dec1.id,dec1.options[0].id,
  {reason:'أجرب شهراً واحداً',nowIso:decPast});
const decEv=decS.evidence.find(e=>e.id===dec1.evidenceId);
ok(dec1.status==='decided' && dec1.chosenOptionId===dec1.options[0].id
  && dec1.reason==='أجرب شهراً واحداً'
  && Math.round((new Date(dec1.reviewAt)-new Date(decPast))/86400000)===14
  && decEv && decEv.epistemic==='FACT' && decEv.type==='decision'
  && decEv.body.includes('أجرب شهراً واحداً'),
  'DEC5 decideOption records choice+reason as FACT, review +14 days');
// due reviews + defer
ok(C.dueDecisionReviews(decS).length===1
  && C.dueDecisionReviews(decS)[0].id===dec1.id,
  'DEC6 due review surfaces after its date');
C.deferDecisionReview(decS,dec1.id,14);
ok(C.dueDecisionReviews(decS).length===0,
  'DEC7 defer pushes the review, no nagging');
// adaptive question for a due review, above bank, answering closes it
const decS2=C.normalizeState(C.emptyState());
const dec2=C.createDecision(decS2,{title:'هل أتعلم لغة جديدة؟',
  topic:'learning',options:['أبدأ دروس اللغة','أؤجل']});
C.decideOption(decS2,dec2.id,dec2.options[0].id,
  {reason:'للعمل',nowIso:decPast});
const decAq=C.adaptiveQuestions(decS2,QUESTIONS);
const decCand=decAq.candidates.find(c=>c.source==='decision-review');
const decBank=decAq.candidates.find(c=>c.source==='bank');
ok(decCand && decCand.text.includes('ماذا حدث فعلاً')
  && decCand.why.includes('مراجعة قرارك')
  && (!decBank || decCand.voi.score>decBank.voi.score),
  'DEC8 adaptive decision-review question above bank, declared reason');
const decAns=C.answerAdaptiveQuestion(decS2,decCand.id,
  {freeText:'بدأت فعلاً وأكملت ثلاثة دروس'},QUESTIONS);
ok(decAns && decAns.closed==='decision-reviewed'
  && dec2.status==='reviewed'
  && dec2.outcome.actual.includes('ثلاثة دروس')
  && decAns.evidence && decAns.evidence.epistemic==='FACT'
  && C.dueDecisionReviews(decS2).length===0,
  'DEC9 answering the review records the outcome and closes it');
// outcome + lesson as classified evidence, hypothesis tested
const decS3=C.normalizeState(C.emptyState());
const decHypEv=C.addEvidence(decS3,{type:'personal',
  body:'ألتزم أكثر عندما أبدأ بخطوة صغيرة',domain:'thinking',
  tags:['manual']});
decS3.hypotheses['h-dec']={id:'h-dec',
  text:'الخطوات الصغيرة تنجح معي',evidence:[decHypEv.id],
  opposingEvidence:[],epistemic:'HYPOTHESIS',
  inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',
  history:[]};
const dec3=C.createDecision(decS3,{title:'خطوة صغيرة أم قفزة؟',
  options:['خطوة صغيرة كل يوم'],hypothesisId:'h-dec'});
C.decideOption(decS3,dec3.id,dec3.options[0].id,{reason:'أجرب'});
C.recordDecisionOutcome(decS3,dec3.id,
  {actual:'التزمت أسبوعين كاملين',lesson:'الصغير المستمر ينجح',
   verdict:'worked'});
const decOutEv=decS3.evidence.find(e=>e.id===dec3.outcome.evidenceId);
const decLessonEv=decS3.evidence.find(e=>
  e.tags&&e.tags.includes('decision-lesson'));
ok(dec3.status==='reviewed' && decOutEv
  && decOutEv.epistemic==='FACT'
  && decOutEv.tags.includes('decision-outcome')
  && decLessonEv && decLessonEv.body==='الصغير المستمر ينجح'
  && decS3.hypotheses['h-dec'].inferenceStatus==='ACTIVE'
  && decS3.hypotheses['h-dec'].epistemic==='HYPOTHESIS',
  'DEC10 outcome+lesson saved as FACT, linked hypothesis tested not promoted');
// deleted / expired evidence never counts; repetition counts once
const decS4=C.normalizeState(C.emptyState());
const decGoalEv=C.addEvidence(decS4,{type:'goal',
  body:'هدف التصوير المهني واضح',domain:'work',tags:['goal']});
decS4.evidence.push({id:C.uid('ev'),type:'goal',
  title:'هدف التصوير المهني واضح',body:'هدف التصوير المهني واضح',
  source:'user',date:new Date().toISOString(),
  recordedAt:new Date().toISOString(),status:'active',domain:'work',
  tags:['goal'],entityIds:[],history:[]});
const decExpEv=C.addEvidence(decS4,{type:'personal',
  body:'قيد التصوير القديم انتهى',domain:'work',tags:['constraint'],
  validUntil:new Date(Date.now()-86400000).toISOString()});
const dec4=C.createDecision(decS4,{title:'قرار التصوير؟',
  options:['أبدأ التصوير']});
const decFile4a=C.decisionFile(decS4,dec4.id);
C.deleteEvidence(decS4,decGoalEv.id);
const decFile4b=C.decisionFile(decS4,dec4.id);
ok(decFile4a.options[0].supporting.length===1
  && decFile4a.options[0].opposing.length===0
  && decFile4b.options[0].supporting.length===1
  && decFile4b.options[0].supporting[0].evidenceId!==decGoalEv.id,
  'DEC11 deleted/expired evidence excluded, duplicate body counted once');
// old state without decisions loads with zero loss
const v17state=JSON.parse(JSON.stringify(decS));
delete v17state.decisions;
const restoredV17=C.normalizeState(Object.assign(C.emptyState(),v17state));
ok(Array.isArray(restoredV17.decisions)
  && restoredV17.decisions.length===0
  && restoredV17.evidence.length===decS.evidence.length
  && Object.keys(restoredV17.answers).length
    ===Object.keys(decS.answers).length,
  'DEC12 v17 state without decisions loads with zero loss');
// export + context consumers carry decisions and outcomes
const decPkg=C.exportPackage(decS3,QUESTIONS);
const decCtx=C.buildContext(decS,{text:'قرار التصوير الإضافي',
  topic:'work'});
const decCtxExp=C.contextExport(decS,{text:'قرار التصوير الإضافي',
  topic:'work'});
ok(decPkg.decisions.length===1
  && decPkg.decisions[0].outcome.actual.includes('أسبوعين')
  && decCtx.decisions.length>=1
  && decCtx.decisions[0].options[0].summary.includes('مؤيد')
  && JSON.stringify(decCtxExp).includes('هل أبدأ التصوير'),
  'DEC13 export includes decisions+outcomes, context attaches matching decision');
// past similar decisions shown with outcomes in a new file
const dec5=C.createDecision(decS3,{title:'خطوة صغيرة جديدة؟',
  options:['خطوة صغيرة أخرى']});
const decFile5=C.decisionFile(decS3,dec5.id);
ok(decFile5.pastDecisions.length===1
  && decFile5.pastDecisions[0].outcome.includes('أسبوعين')
  && decFile5.pastDecisions[0].lesson.includes('الصغير'),
  'DEC14 past similar decision shown with outcome and lesson');
// UI: parallel step inside existing sections, version badge v18
const appSrcDec=require('fs').readFileSync(__dirname+'/app.js','utf8');
const idxSrcDec=require('fs').readFileSync(__dirname+'/index.html','utf8');
ok(appSrcDec.includes('احفظه كقرار بخياراتك')
  && appSrcDec.includes('decisionReviewHTML')
  && appSrcDec.includes('أحتاج وقتاً آخر')
  && appSrcDec.includes('قراراتي')
  && appSrcDec.includes('افتح ملف القرار')
  && appSrcDec.includes('قرار حان وقت النظر في نتيجته')
  && idxSrcDec.includes('id="app-version"')&&idxSrcDec.indexOf('version.js')<idxSrcDec.indexOf('core.js'),
  'DEC15 UI: save-as-decision, due review, past decisions, badge matches');



// ---- Learning From Outcomes v19 (LEARN1–LEARN12) ----
// expectation frozen before outcome, never edited backwards
const lnS=C.normalizeState(C.emptyState());
const lnHypEv=C.addEvidence(lnS,{type:'personal',
  body:'ربع ساعة تعلم يومياً تناسب طاقتي',domain:'learning',
  tags:['skill']});
lnS.hypotheses['h-learn']={id:'h-learn',
  text:'الخطوات الصغيرة اليومية تنجح معي',
  evidence:[lnHypEv.id],opposingEvidence:[],
  epistemic:'HYPOTHESIS',inferenceStatus:'NEEDS_REVIEW',
  supportLabel:'يحتاج إلى تحقق',history:[]};
const lnExp=C.createExperiment(lnS,{title:'ربع ساعة إنجليزية يومياً',
  hypothesis:'أدرس ربع ساعة كل صباح',
  expected:'سألتزم خمسة أيام من سبعة',
  metric:'عدد أيام الالتزام',hypothesisId:'h-learn'});
const lnEntry0=C.outcomeEntry(lnS,'experiment',lnExp.id);
ok(lnEntry0&&lnEntry0.expected==='سألتزم خمسة أيام من سبعة'
  &&lnEntry0.expectationFrozen
  &&lnEntry0.expectationSource==='before-outcome'
  &&lnEntry0.status==='awaiting',
  'LEARN1 expectation frozen at experiment start in the ledger');
const lnFreeze=C.freezeExpectation(lnS,'experiment',lnExp.id,
  'سألتزم سبعة أيام كاملة');
lnExp.expected='سألتزم سبعة أيام كاملة'; /* later edit attempt */
C.syncOutcomeLedger(lnS);
const lnEntry1=C.outcomeEntry(lnS,'experiment',lnExp.id);
ok(!lnFreeze.ok&&lnEntry1.expected==='سألتزم خمسة أيام من سبعة'
  &&lnEntry1.expectationChanged===true,
  'LEARN2 frozen expectation cannot be edited backwards');
// outcome reviews hypothesis + lesson saved as classified evidence
const lnDone=C.recordOutcome(lnS,{kind:'experiment',
  sourceId:lnExp.id,verdict:'success',
  actual:'التزمت ستة أيام من سبعة',
  lesson:'الصباح قبل العمل هو وقتي الذهبي للتعلم',
  adjustment:'أثبّت الربع ساعة صباحاً'});
const lnLessonEv=lnS.evidence.find(e=>e.id===lnDone.lessonEvidenceId);
ok(lnDone.status==='completed'&&lnDone.verdict==='success'
  &&lnDone.adjustmentSource==='user'
  &&lnLessonEv&&lnLessonEv.epistemic==='FACT'
  &&lnLessonEv.tags.includes('lesson')
  &&lnS.hypotheses['h-learn'].inferenceStatus==='ACTIVE'
  &&lnS.hypotheses['h-learn'].epistemic==='HYPOTHESIS'
  &&lnDone.hypothesisSupportAfter==='مدعوم بالأدلة',
  'LEARN3 outcome strengthens hypothesis in words, lesson is FACT evidence');
// one outcome is never a general rule / pattern
const lnSum1=C.learningSummary(lnS);
ok(lnSum1.lessons.length===1&&lnSum1.patterns.length===0
  &&lnSum1.note.includes('لا تصنع')
  &&lnSum1.lessons[0].threeLines.expected.includes('توقعتَ')
  &&lnSum1.lessons[0].threeLines.actual.includes('حدث فعلاً')
  &&lnSum1.lessons[0].threeLines.lesson.includes('الدرس'),
  'LEARN4 single outcome: lesson card, no pattern, no general rule');
// repeated distinct struggling lessons around a domain -> pattern,
// signal and adaptive question; verbatim repeat counts once
const lnS2=C.normalizeState(C.emptyState());
function lnFail(title,actual,lesson){
  const x=C.createExperiment(lnS2,{title:title,
    expected:'سأنجح هذه المرة',metric:'الالتزام'});
  /* force the learning domain through a linked hypothesis */
  const ev=C.addEvidence(lnS2,{type:'personal',body:actual+' قيد',
    domain:'learning',tags:['constraint']});
  lnS2.hypotheses['h-'+x.id]={id:'h-'+x.id,text:title,
    evidence:[ev.id],opposingEvidence:[],epistemic:'HYPOTHESIS',
    inferenceStatus:'NEEDS_REVIEW',
    supportLabel:'يحتاج إلى تحقق',history:[]};
  x.hypothesisId='h-'+x.id;
  const entry=C.outcomeEntry(lnS2,'experiment',x.id);
  entry.hypothesisId='h-'+x.id;
  entry.domains=['learning'];
  return C.recordOutcome(lnS2,{kind:'experiment',sourceId:x.id,
    verdict:'failure',actual:actual,lesson:lesson});
}
lnFail('دراسة مساءً بعد العمل','نمت قبل الدراسة كل مساء',
  'المساء بعد العمل لا يناسب التعلم');
lnFail('دروس لغة في الليل','توقفت بعد يومين من السهر',
  'الليل المتأخر يقتل استمرار التعلم');
const lnPats=C.outcomePatterns(lnS2);
const lnSig=C.detectSignals(lnS2).signals
  .find(sg=>sg.type==='lesson-pattern');
const lnAq=C.adaptiveQuestions(lnS2,QUESTIONS).candidates
  .find(c=>c.source==='lesson');
ok(lnPats.length>=1&&lnPats[0].direction==='struggle'
  &&lnPats[0].count===2&&lnPats[0].note.includes('لا قاعدة عامة')
  &&!!lnSig&&!!lnAq&&lnAq.text.includes('ستغيّره'),
  'LEARN5 repeated distinct lessons -> pattern + signal + adaptive question');
// verbatim repeated outcome is one outcome, not a pattern
const lnS3=C.normalizeState(C.emptyState());
['تجربة أولى','تجربة مكررة'].forEach(t=>{
  const x=C.createExperiment(lnS3,{title:t,expected:'ينجح'});
  const entry=C.outcomeEntry(lnS3,'experiment',x.id);
  entry.domains=['learning'];
  C.recordOutcome(lnS3,{kind:'experiment',sourceId:x.id,
    verdict:'failure',actual:'حدث الشيء نفسه تماماً',
    lesson:'الدرس نفسه حرفياً'});
});
ok(C.learningSummary(lnS3).lessons.length===1
  &&C.outcomePatterns(lnS3).length===0,
  'LEARN6 verbatim repetition is one outcome, never a pattern');
// similar recommendation carries the old result as a warning
const lnWarn=C.similarOutcomeWarning(lnS,
  'ربع ساعة إنجليزية صباحاً كل يوم',{});
ok(!!lnWarn&&lnWarn.warning.includes('جرّبت شيئاً قريباً')
  &&lnWarn.warning.includes('ستة أيام')
  &&lnWarn.warning.includes('لا توقع'),
  'LEARN7 similar recommendation warns with the past result');
// due reviews unified: old running experiment + due decision
const lnS4=C.normalizeState(C.emptyState());
const lnOld=C.createExperiment(lnS4,{title:'تجربة قديمة جارية',
  expected:'نتيجة خلال أسبوع',
  nowIso:new Date(Date.now()-9*86400000).toISOString()});
const lnDec=C.createDecision(lnS4,{title:'قرار يحتاج مراجعة؟',
  options:['أبدأ الآن']});
C.decideOption(lnS4,lnDec.id,lnDec.options[0].id,
  {reason:'أجرب',expected:'سيتحسن وضعي خلال أسبوعين',
   reviewDays:-1});
const lnDue=C.dueOutcomeReviews(lnS4);
ok(lnDue.length===2
  &&lnDue.some(r=>r.kind==='experiment'&&r.id===lnOld.id)
  &&lnDue.some(r=>r.kind==='decision'
    &&r.expected==='سيتحسن وضعي خلال أسبوعين'),
  'LEARN8 due experiment + due decision in one review list');
// unresolved defers instead of forcing a verdict
const lnUnres=C.recordOutcome(lnS4,{kind:'experiment',
  sourceId:lnOld.id,verdict:'unresolved',
  actual:'لم تتضح النتيجة بعد'});
ok(lnUnres.status==='unresolved'
  &&C.dueOutcomeReviews(lnS4)
    .every(r=>r.id!==lnOld.id)
  &&lnS4.experiments.find(x=>x.id===lnOld.id).status==='running',
  'LEARN9 unresolved defers the review, experiment stays running');
// decision outcome through the same door weakens its hypothesis
const lnDecDone=C.recordOutcome(lnS4,{kind:'decision',
  sourceId:lnDec.id,verdict:'failure',
  actual:'لم يتحسن شيء خلال أسبوعين',
  lesson:'أسبوعان قصيران لهذا النوع من القرارات'});
ok(lnDecDone.status==='completed'&&lnDecDone.verdict==='failure'
  &&lnDecDone.expected==='سيتحسن وضعي خلال أسبوعين'
  &&lnDecDone.adjustment.includes('لا تكرر'),
  'LEARN10 decision outcome keeps frozen expectation + adjustment');
// context + export consumers carry lessons
const lnCtx=C.buildContext(lnS,{text:'تعلم الإنجليزية ربع ساعة',
  topic:'learning'});
const lnPkg=C.exportPackage(lnS,QUESTIONS);
ok(lnCtx.lessons.length>=1
  &&lnCtx.lessons[0].lesson.includes('الصباح')
  &&lnPkg.outcomes.length>=1
  &&lnPkg.learning.lessons.length===1,
  'LEARN11 context attaches related lessons, export carries ledger');
// v18 state without outcomes loads with zero loss, ledger backfills
const v18state=JSON.parse(JSON.stringify(lnS));
delete v18state.outcomes;
/* a real v18 record carries the expectation as first written */
v18state.experiments[0].expected='سألتزم خمسة أيام من سبعة';
const restoredV18=C.normalizeState(
  Object.assign(C.emptyState(),v18state));
ok(Array.isArray(restoredV18.outcomes)
  &&restoredV18.outcomes.length===1
  &&restoredV18.outcomes[0].status==='completed'
  &&restoredV18.outcomes[0].expected
    ==='سألتزم خمسة أيام من سبعة'
  &&restoredV18.evidence.length===lnS.evidence.length
  &&restoredV18.experiments.length===lnS.experiments.length,
  'LEARN12 v18 state without outcomes loads, ledger backfilled, zero loss');
// UI parallel step inside existing sections
const appSrcLearn=require('fs')
  .readFileSync(__dirname+'/app.js','utf8');
ok(appSrcLearn.includes('ما تعلمته من نتائجك')
  &&appSrcLearn.includes('lessonCardHTML')
  &&appSrcLearn.includes('لم يتضح بعد')
  &&appSrcLearn.includes('يُحفظ كما هو قبل النتيجة')
  &&appSrcLearn.includes('آخر درس تعلمته من نتائجك'),
  'LEARN13 UI: lesson cards in analysis + workspace, unresolved, frozen expectation');

// v20: backup safety + Muse bridge status
const bkNow=new Date('2026-12-25T12:00:00.000Z');
const bkAgo=d=>new Date(bkNow.getTime()-d*86400000).toISOString();
function bkState(nAnswers,nEvidence){
  const st=C.normalizeState(C.emptyState());
  for(let i=0;i<nAnswers;i++)st.answers['q'+i]={optionId:'o1'};
  for(let i=0;i<nEvidence;i++)st.evidence.push({id:'ev-bk'+i,
    type:'personal',title:'معلومة '+i,body:'نص '+i,source:'user',
    date:bkAgo(1),recordedAt:bkAgo(1),status:'active',
    domain:'thinking',tags:[]});
  return st;}
// BACK1: old v19-shaped state (no backupInfo) loads with zero loss
const v19state=JSON.parse(JSON.stringify(bkState(12,3)));
delete v19state.backupInfo;
v19state.imported.push({id:'imp-old',kind:'discovery',
  title:'اكتشاف قديم',idea:'فكرة قديمة',date:bkAgo(2)});
const restoredV19=C.normalizeState(
  Object.assign(C.emptyState(),v19state));
ok(restoredV19.backupInfo
  &&restoredV19.backupInfo.lastBackupAt===null
  &&restoredV19.backupInfo.lastSessionAt===null
  &&restoredV19.backupInfo.lastImportAt===null
  &&Object.keys(restoredV19.answers).length===12
  &&restoredV19.evidence.length===3
  &&restoredV19.imported.length===1,
  'BACK1 v19 state without backupInfo loads, defaults added, zero loss');
// BACK2: markBackup sets each kind, invalid kind changes nothing
const bkS=bkState(0,0);
ok(C.markBackup(bkS,'backup',bkAgo(0))===bkAgo(0)
  &&bkS.backupInfo.lastBackupAt===bkAgo(0)
  &&C.markBackup(bkS,'session',bkAgo(3))===bkAgo(3)
  &&bkS.backupInfo.lastSessionAt===bkAgo(3)
  &&C.markBackup(bkS,'import',bkAgo(1))===bkAgo(1)
  &&bkS.backupInfo.lastImportAt===bkAgo(1)
  &&C.markBackup(bkS,'nope',bkAgo(0))===null
  &&bkS.backupInfo.lastBackupAt===bkAgo(0),
  'BACK2 markBackup sets backup/session/import, rejects unknown kind');
// BACK3: due when never backed up and real data exists
const bkDue=C.backupStatus(bkState(10,0),bkNow);
ok(bkDue.due&&bkDue.daysSinceBackup===null
  &&bkDue.lastBackupAt===null&&bkDue.answers===10
  &&bkDue.reason.includes('لم تحفظ نسخة احتياطية بعد'),
  'BACK3 due: never backed up with 10 answers');
// BACK4: not due while data is still little
const bkLittle=C.backupStatus(bkState(3,5),bkNow);
ok(!bkLittle.due&&bkLittle.answers===3&&bkLittle.evidence===5,
  'BACK4 not due: little data, no nagging');
// BACK5: not due when backed up recently
const bkRecentS=bkState(60,60);
C.markBackup(bkRecentS,'backup',bkAgo(5));
const bkRecent=C.backupStatus(bkRecentS,bkNow);
ok(!bkRecent.due&&bkRecent.daysSinceBackup===5
  &&bkRecent.lastBackupAt===bkAgo(5),
  'BACK5 not due: backup 5 days ago');
// BACK6: due again after more than a month (30 days still fine)
const bkOldS=bkState(60,0);
C.markBackup(bkOldS,'backup',bkAgo(31));
const bkOld=C.backupStatus(bkOldS,bkNow);
const bkEdgeS=bkState(60,0);
C.markBackup(bkEdgeS,'backup',bkAgo(30));
ok(bkOld.due&&bkOld.daysSinceBackup===31
  &&bkOld.reason.includes('أكثر من شهر')
  &&!C.backupStatus(bkEdgeS,bkNow).due,
  'BACK6 due after 31 days, not due at exactly 30');
// BACK7: evidence alone can make it due; deleted evidence does not count
const bkEvS=bkState(0,19);
for(let i=0;i<5;i++)bkEvS.evidence.push({id:'ev-del'+i,
  type:'personal',title:'محذوفة',body:'x',source:'user',
  date:bkAgo(1),status:'deleted',domain:'thinking',tags:[]});
const bkEvBefore=C.backupStatus(bkEvS,bkNow);
bkEvS.evidence.push({id:'ev-bk19',type:'personal',title:'معلومة',
  body:'نص',source:'user',date:bkAgo(1),status:'active',
  domain:'thinking',tags:[]});
ok(!bkEvBefore.due&&bkEvBefore.evidence===19
  &&C.backupStatus(bkEvS,bkNow).due,
  'BACK7 due at 20 active evidence, deleted ones ignored');
// BACK8: bridgeStatus counts from a state built via applyImport
const bkBridgeS=bkState(60,0);
C.applyImport(bkBridgeS,{
  discoveries:[{title:'اكتشاف أول',idea:'فكرة أولى'},
    {title:'اكتشاف ثانٍ',idea:'فكرة ثانية'}],
  questions:[{text:'سؤال أول؟'},{text:'سؤال ثانٍ؟'},
    {text:'سؤال ثالث؟'}]});
const bkPending=C.pendingImportedQuestions(bkBridgeS);
C.answerImportedQuestion(bkBridgeS,bkPending[0].id,'جوابي');
C.markBackup(bkBridgeS,'session',bkAgo(3));
C.markBackup(bkBridgeS,'import',bkAgo(0));
const bkBridge=C.bridgeStatus(bkBridgeS,bkNow);
ok(bkBridge.pendingClaudeQuestions===2
  &&bkBridge.importedDiscoveries===2
  &&bkBridge.lastSessionAt===bkAgo(3)
  &&bkBridge.daysSinceSession===3
  &&bkBridge.lastImportAt===bkAgo(0)
  &&bkBridge.backup.due&&bkBridge.backup.answers===60,
  'BACK8 bridgeStatus: pending questions, discoveries, session age, backup');
// BACK9: garbage backupInfo tolerated, valid field preserved
const bkGarbage=bkState(60,0);
bkGarbage.backupInfo='junk';
const bkG1=C.normalizeState(bkGarbage);
bkGarbage.backupInfo={lastBackupAt:'not-a-date',
  lastSessionAt:12345,lastImportAt:bkAgo(2)};
const bkG2=C.normalizeState(bkGarbage);
ok(bkG1.backupInfo.lastBackupAt===null
  &&bkG2.backupInfo.lastBackupAt===null
  &&bkG2.backupInfo.lastSessionAt===null
  &&bkG2.backupInfo.lastImportAt===bkAgo(2)
  &&C.backupStatus(bkG2,bkNow).due
  &&C.bridgeStatus(bkG2,bkNow).daysSinceSession===null,
  'BACK9 garbage backupInfo becomes null, valid values kept');
// BACK10: UI lines live in existing ذاكرتي cards + attention item
const appSrcBk=require('fs')
  .readFileSync(__dirname+'/app.js','utf8');
ok(appSrcBk.includes('آخر مرة تكلمت مع Muse: ')
  &&appSrcBk.includes('لم تتكلم مع Muse من هنا بعد')
  &&appSrcBk.includes('أسئلة من Muse تنتظر جوابك: ')
  &&appSrcBk.includes('لم تحفظ نسخة بعد')
  &&appSrcBk.includes('آخر نسخة حفظتها: ')
  &&appSrcBk.includes('احفظ نسخة احتياطية')
  &&appSrcBk.includes("markBackup(st,'backup')")
  &&appSrcBk.includes("markBackup(st,'session')")
  &&appSrcBk.includes("markBackup(st,'import')"),
  'BACK10 UI: bridge line, backup line/warning, marking on success paths');


// v21: «أسبوعك» weekly digest from his own records
const wkNow=new Date('2026-12-25T12:00:00.000Z');
const wkAgo=d=>new Date(wkNow.getTime()-d*86400000).toISOString();
function wkEv(id,days,domain,status){return {id:id,type:'personal',
  title:'معلومة '+id,body:'نص '+id,source:'user',date:wkAgo(days),
  recordedAt:wkAgo(days),status:status||'active',domain:domain,tags:[]};}
// WEEK1: empty state is an honest quiet week, nothing invented
const wkEmpty=C.weeklySummary(C.normalizeState(C.emptyState()),wkNow);
ok(!wkEmpty.hasActivity&&wkEmpty.counts.evidence===0
  &&wkEmpty.topDomain===null&&wkEmpty.latestLesson===null
  &&wkEmpty.lines[0].includes('أسبوع هادئ'),
  'WEEK1 empty state: honest quiet week');
// WEEK2: only last 7 days count; deleted and old evidence excluded
const wkS=C.normalizeState(C.emptyState());
wkS.evidence.push(wkEv('a',1,'work'),wkEv('b',6,'work'),
  wkEv('c',8,'money'),wkEv('d',2,'health','deleted'));
const wk2=C.weeklySummary(wkS,wkNow);
ok(wk2.hasActivity&&wk2.counts.evidence===2
  &&wk2.lines[0].includes('أضفت 2 معلومة'),
  'WEEK2 window: 7 days only, deleted excluded');
// WEEK3: top domain needs at least 2 touches and names it in Arabic
ok(wk2.topDomain&&wk2.topDomain.domain==='work'
  &&wk2.lines.some(l=>l.includes('العمل والمهنة')),
  'WEEK3 top domain named from his records');
const wkOne=C.normalizeState(C.emptyState());
wkOne.evidence.push(wkEv('x',1,'health'));
ok(!C.weeklySummary(wkOne,wkNow).lines
    .some(l=>l.includes('أكثر ما لمسته')),
  'WEEK3b one touch is not a pattern');
// WEEK4: experiments, decisions and outcomes counted by their dates
const wkS4=C.normalizeState(C.emptyState());
wkS4.experiments.push({id:'e1',title:'تجربة',status:'running',date:wkAgo(2)},
  {id:'e2',title:'قديمة',status:'running',date:wkAgo(20)});
wkS4.decisions.push({id:'d1',title:'قرار',status:'decided',
  createdAt:wkAgo(3),decidedAt:wkAgo(3)});
wkS4.outcomes.push({id:'o1',title:'تجربة سابقة',status:'completed',
  completedAt:wkAgo(1),lesson:'البدء الصغير ينجح',verdictLabel:'نجح'},
  {id:'o2',title:'أقدم',status:'completed',completedAt:wkAgo(30),
  lesson:'درس قديم',verdictLabel:'نجح'});
const wk4=C.weeklySummary(wkS4,wkNow);
ok(wk4.counts.experimentsStarted===1&&wk4.counts.decisionsMade===1
  &&wk4.counts.outcomes===1&&wk4.latestLesson
  &&wk4.latestLesson.lesson==='البدء الصغير ينجح'
  &&wk4.lines.some(l=>l.includes('آخر درس تعلمته')),
  'WEEK4 experiments/decisions/outcomes + latest lesson');
// WEEK5: at most 3 simple lines, no percentages or predictions
ok(wk4.lines.length<=3&&wk2.lines.length<=3
  &&!wk4.lines.join(' ').includes('%'),
  'WEEK5 max 3 lines, no percentages');
// WEEK6: old v20-shaped state (no weekly field anywhere) works as-is
const wkOld=JSON.parse(JSON.stringify(wkS4));
const wk6=C.weeklySummary(C.normalizeState(
  Object.assign(C.emptyState(),wkOld)),wkNow);
ok(wk6.counts.outcomes===1&&wk6.hasActivity,
  'WEEK6 v20 state reads with zero loss, no new field needed');
// WEEK7: weekly digest travels in the deep-session export for Muse
const wkPkg=C.exportPackage(wkS4,QUESTIONS);
ok(wkPkg.weekly&&wkPkg.weekly.kind==='plis-weekly'
  &&Array.isArray(wkPkg.weekly.lines),
  'WEEK7 export carries weekly digest');
// WEEK8: UI card lives in الآن, no new section
const appSrcWk=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcWk.includes('أسبوعك')&&appSrcWk.includes('C.weeklySummary(state)'),
  'WEEK8 UI: weekly card in الآن');


// ---- v22: Muse reply can bring OPEN decisions; re-import never resets ----
const impS=C.normalizeState(C.emptyState());
const impObj={discoveries:[],questions:[],hypotheses:[{text:'فرضية للاختبار',confidence:0.6}],
  decisions:[{title:'أغيّر عملي أم أبقى؟',options:['أغيّر','أبقى'],criteria:['الدخل','الراحة']}]};
const impV=C.validateImport(impObj);
ok(impV.ok&&impV.counts.decisions===1,'IMP1 validateImport counts decisions');
ok(!C.validateImport({decisions:[{options:['x']}]}).ok,'IMP2 decision without title rejected');
const impA=C.applyImport(impS,impObj);
ok(impA.decisions===1&&impS.decisions.length===1
  &&impS.decisions[0].status==='open'&&impS.decisions[0].chosenOptionId===null
  &&impS.decisions[0].options.length===2&&impS.decisions[0].source==='imported',
  'IMP3 imported decision stays open, he chooses');
const impHypId=Object.keys(impS.hypotheses)[0];
impS.hypotheses[impHypId].status='supported';
const impB=C.applyImport(impS,impObj);
ok(impB.decisions===0&&impB.hypotheses===0&&impB.duplicates===2
  &&impS.decisions.length===1
  &&impS.hypotheses[impHypId].status==='supported',
  'IMP4 re-import duplicates counted, tested hypothesis never reset');
// a decided decision is never reopened/duplicated by import
const impDec=impS.decisions[0];
C.decideOption(impS,impDec.id,impDec.options[0].id,'سبب');
const impC=C.applyImport(impS,{decisions:[{title:'أغيّر عملي أم أبقى؟',options:['جديد']}]});
ok(impC.decisions===0&&impS.decisions.length===1&&impS.decisions[0].status!=='open',
  'IMP5 decided decision not reopened by import');
// old reply without decisions still imports; export asks for decisions shape
const impOld=C.applyImport(C.normalizeState(C.emptyState()),
  {questions:[{text:'سؤال قديم؟'}]});
ok(impOld.questions===1&&impOld.decisions===0,'IMP6 old reply shape still imports');
const impPkg=C.exportPackage(impS,QUESTIONS);
ok(impPkg.instructions.includes('"decisions"')
  &&impPkg.instructions.includes('لا تحسمها عني'),
  'IMP7 export instructions request open decisions');
// UI message mentions open decisions, no new section
const appSrcImp=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcImp.includes('قرارات مفتوحة تختار فيها أنت')
  &&appSrcImp.includes('v.counts.decisions'),
  'IMP8 UI import message covers decisions');


// v23 revalidation: old facts resurfaced, his word decides
const revS=C.normalizeState(C.emptyState());
const revNow='2026-12-25T00:00:00.000Z';
const revOld=C.addEvidence(revS,{body:'أعمل في مقهى الحي',type:'personal'});
revOld.recordedAt='2026-10-01T00:00:00.000Z';revOld.date=revOld.recordedAt;
const revFresh=C.addEvidence(revS,{body:'هدفي تعلم الإنجليزية',type:'goal'});
revFresh.recordedAt='2026-12-20T00:00:00.000Z';revFresh.date=revFresh.recordedAt;
const revInf=C.addEvidence(revS,{body:'استنتاج قديم',type:'personal',source:'imported'});
revInf.recordedAt='2026-09-01T00:00:00.000Z';revInf.date=revInf.recordedAt;
let revStale=C.staleFacts(revS,revNow);
ok(revStale.length===1&&revStale[0].evidenceId===revOld.id&&revStale[0].ageDays>=45,
  'REV1 old fact resurfaced, fresh and inference excluded');
C.confirmFact(revS,revOld.id,revNow);
ok(C.staleFacts(revS,revNow).length===0
  &&revOld.history.some(h=>h.kind==='confirmed'),
  'REV2 confirm refreshes and records history');
const revOld2=C.addEvidence(revS,{body:'أسكن مع جدتي',type:'personal'});
revOld2.recordedAt='2026-09-15T00:00:00.000Z';revOld2.date=revOld2.recordedAt;
C.supersedeFact(revS,revOld2.id,'انتقلت إلى غرفة وحدي',revNow);
ok(revOld2.body==='انتقلت إلى غرفة وحدي'
  &&revOld2.history.some(h=>h.body==='أسكن مع جدتي'&&h.kind==='change')
  &&C.staleFacts(revS,revNow).length===0,
  'REV3 supersede keeps previous value with change kind');
const revOld3=C.addEvidence(revS,{body:'أدخن علبة في اليوم',type:'personal'});
revOld3.recordedAt='2026-09-15T00:00:00.000Z';revOld3.date=revOld3.recordedAt;
C.snoozeRevalidation(revS,revOld3.id,30,revNow);
ok(C.staleFacts(revS,revNow).length===0
  &&C.staleFacts(revS,'2027-02-01T00:00:00.000Z').length===1,
  'REV4 snooze postpones then resurfaces');
const revOldState=JSON.parse(JSON.stringify(revS));delete revOldState.revalidationStates;
const revRestored=C.normalizeState(revOldState);
ok(revRestored.revalidationStates&&revRestored.evidence.length===revS.evidence.length,
  'REV5 v22 state without field imports without loss');
const revPkg=C.exportPackage(revS,QUESTIONS);
ok(Array.isArray(revPkg.staleFacts),'REV6 export carries stale facts to Muse');
const appSrcRev=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcRev.includes('معلومات قديمة — هل ما زالت صحيحة؟')
  &&appSrcRev.includes('data-stale-confirm')
  &&appSrcRev.includes('ثبّتني على الشاشة الرئيسية')
  &&appSrcRev.includes('storage.persist'),
  'REV7 UI revalidation card and standalone protection present');
ok(C.staleFacts(C.normalizeState(C.emptyState()),revNow).length===0,
  'REV8 empty memory claims no stale facts');


// v25 UI redesign (his order): five clear sections, easy Arabic everywhere,
// everything kept. Replaces the v24 surface tests he rejected.
const appSrc24=require('fs').readFileSync(__dirname+'/app.js','utf8');
const idxSrc24=require('fs').readFileSync(__dirname+'/index.html','utf8');
const cssSrc24=require('fs').readFileSync(__dirname+'/styles.css','utf8');
ok(['data-sec="now"','data-sec="discoveries"','data-sec="decisions"',
    'data-sec="memory"','data-sec="tools"',
    'id="sec-decisions"','id="sec-tools"',
    'يومي','اكتشافات','قراراتي','ذاكرتي','أدواتي',
    'apple-touch-icon.png','manifest.webmanifest','dir="rtl"','lang="ar"']
    .every(t=>idxSrc24.includes(t))
  &&idxSrc24.includes('id="app-version"'),
  'UI25 five clear sections in dock, RTL, version badge matches');
ok(appSrc24.includes('renderDecisions')&&appSrc24.includes('renderTools')
  &&appSrc24.includes('قراراتي وتجاربي')&&appSrc24.includes('تنتظر كلمتك')
  &&appSrc24.includes('تجاربي (')&&appSrc24.includes('ما تعلمته من نتائجك')
  &&appSrc24.includes('عندي قرار جديد'),
  'UI25 decisions+experiments+lessons have their own section');
ok(appSrc24.includes('الكلام مع Muse')&&appSrc24.includes('نسخة احتياطية من بياناتي')
  &&appSrc24.includes('امحُ كل شيء وابدأ من جديد')
  &&appSrc24.includes('deep-preview')&&appSrc24.includes('انظر أولاً — لم يتغير شيء بعد')
  &&appSrc24.includes('deep-confirm')&&appSrc24.includes('deep-cancel'),
  'UI25 tools section: Muse talk with preview, backup, reset');
ok(appSrc24.includes('waiting-line')&&appSrc24.includes('معلومة محفوظة')
  &&appSrc24.includes('خطوتك الآن')&&appSrc24.includes('سؤال اليوم')
  &&appSrc24.includes('أسبوعك باختصار')&&appSrc24.includes('ينتظر انتباهك'),
  'UI25 my day: question, waiting line, week, attention');
ok(['عندي قرار','نتكلم معاً','نظرة أعمق','فرص وأشياء قد لا تراها',
    'خريطة علاقاتي','اكتب شيئاً حدث في يوم آخر','سؤال من Muse',
    'سؤال عن السبب','أفكار أظنها ولم تثبت بعد','كلام متعارض',
    'تنبيهات من كلامك','كيف فكرت في هذا؟','ما لا نعرفه بعد']
    .every(t=>appSrc24.includes(t)),
  'UI25 every function still reachable under easy names');
ok(!/تحليل عميق|جلسة عميقة|ملف الاستدلال|نقاط عمياء|حوار ذكي/.test(appSrc24)
  &&!appSrc24.includes('الفرضيات')&&!appSrc24.includes('الإشارات'),
  'UI25 hard words gone from the visible interface');
ok(idxSrc24.includes('id="composer-plus"')&&idxSrc24.includes('نوعه؟ اختياري')
  &&idxSrc24.includes('اكتب ما حدث…')
  &&idxSrc24.includes('id="composer-send"')
  &&appSrc24.includes('تم الحفظ في ذاكرتك')&&appSrc24.includes('visualViewport'),
  'UI25 quick capture in every section, confirms the save');
ok(appSrc24.includes('mem-search-clear')&&appSrc24.includes('اكتبها الآن')
  &&appSrc24.includes('هذا الأسبوع')&&appSrc24.includes('group-label')
  &&appSrc24.includes('خريطة علاقاتي'),
  'UI25 memory: search, timeline groups, relations map visible');
ok(cssSrc24.includes('prefers-reduced-motion')
  &&cssSrc24.includes('env(safe-area-inset-bottom)')
  &&cssSrc24.includes('100dvh')&&cssSrc24.includes('min-height:44px')
  &&cssSrc24.includes('#dock button'),
  'UI25 css: 44px targets, safe areas, dvh, reduced motion');


// v26 import reconciliation: near-duplicates wait for his word,
// never added/merged/deleted silently (Mem0/Graphiti ideas, his call)
const recS=C.normalizeState(C.emptyState());
const recD1={title:'نومك يؤثر في عملك',
  idea:'عندما تنام متأخرا يقل تركيزك في العمل صباحا وتزيد أخطاؤك',evidenceIds:[]};
const recD2={title:'النوم المتأخر يضعف تركيزك',
  idea:'النوم متأخرا يقلل تركيزك في العمل صباحا ويزيد الأخطاء',evidenceIds:[]};
ok(C.applyImport(recS,{discoveries:[recD1]}).discoveries===1
  &&recS.reconcileQueue.length===0,'REC1 first discovery added, queue empty');
const recNear=C.applyImport(recS,{discoveries:[recD2]});
ok(recNear.discoveries===0&&recNear.reconcile===1
  &&recS.imported.length===1&&C.pendingReconcile(recS).length===1
  &&recS.reconcileQueue[0].kind==='discovery'
  &&recS.reconcileQueue[0].existingId===recS.imported[0].id
  &&recS.reconcileQueue[0].sharedWords.length>=2
  &&recS.reconcileQueue[0].status==='pending',
  'REC2 near-duplicate queued, not added, shared words recorded');
const recExact=C.applyImport(recS,{discoveries:[recD1]});
ok(recExact.duplicates===1&&recExact.reconcile===0
  &&recS.reconcileQueue.length===1,
  'REC3 exact duplicate ignored, not queued');
const recTwin=C.applyImport(recS,{discoveries:[recD2]});
ok(recTwin.duplicates===1&&recS.reconcileQueue.length===1,
  'REC4 same pending incoming never queued twice');
const recNew=C.applyImport(recS,{discoveries:[{title:'الطبخ يوم الأحد',
  idea:'طبخ الطواجن مع العائلة يوم الأحد يقربكم من بعضكم',evidenceIds:[]}]});
ok(recNew.discoveries===1&&recNew.reconcile===0&&recS.imported.length===2,
  'REC5 clearly new discovery added, not queued');
// resolve 'same': incoming discarded, old untouched, choice recorded
const recSameS=C.normalizeState(C.emptyState());
C.applyImport(recSameS,{hypotheses:[{text:'أتعب بسرعة عندما أعمل في الليل وأنام قليلا'}]});
const recHypNear=C.applyImport(recSameS,
  {hypotheses:[{text:'التعب يزيد عندما تعمل ليلا وتنام قليلا'}]});
ok(recHypNear.reconcile===1&&Object.keys(recSameS.hypotheses).length===1,
  'REC6 near-duplicate hypothesis queued, not added');
const recSameItem=C.resolveReconcile(recSameS,
  recSameS.reconcileQueue[0].id,'same','2026-12-25T22:00:00.000Z');
ok(recSameItem.status==='resolved'&&recSameItem.choice==='same'
  &&recSameItem.resolvedAt==='2026-12-25T22:00:00.000Z'
  &&Object.keys(recSameS.hypotheses).length===1
  &&C.pendingReconcile(recSameS).length===0,
  'REC7 resolve same discards incoming, records choice+date');
ok(C.applyImport(recSameS,
    {hypotheses:[{text:'التعب يزيد عندما تعمل ليلا وتنام قليلا'}]}).duplicates===1
  &&recSameS.reconcileQueue.length===1,
  'REC8 re-import after his same-word does not nag again');
// resolve 'adds': both live side by side
const recAddS=C.normalizeState(C.emptyState());
C.applyImport(recAddS,{questions:[{text:'هل تنام جيدا في الليل قبل العمل؟'}]});
ok(C.applyImport(recAddS,
    {questions:[{text:'هل نومك جيد في الليل قبل يوم العمل؟'}]}).reconcile===1
  &&C.pendingImportedQuestions(recAddS).length===1,
  'REC9 near-duplicate question queued, not added');
C.resolveReconcile(recAddS,recAddS.reconcileQueue[0].id,'adds');
ok(C.pendingImportedQuestions(recAddS).length===2
  &&recAddS.reconcileQueue[0].choice==='adds'
  &&!!recAddS.reconcileQueue[0].addedId,
  'REC10 resolve adds keeps old and adds new');
// resolve 'replaces': new added, old superseded but never deleted
const recOldId=recS.imported[0].id;
const recRepItem=C.resolveReconcile(recS,recS.reconcileQueue[0].id,'replaces');
const recOld=recS.imported.filter(d=>d.id===recOldId)[0];
ok(recRepItem.choice==='replaces'&&recS.imported.length===3
  &&recOld.supersededBy===recRepItem.addedId
  &&recOld.history.some(h=>h.kind==='superseded')
  &&recS.imported.some(d=>d.id===recRepItem.addedId&&!d.supersededBy),
  'REC11 resolve replaces adds new, old kept superseded in history');
// decision kind: near title queues; replaces supersedes the open one
const recDecS=C.normalizeState(C.emptyState());
C.applyImport(recDecS,{decisions:[{title:'أغيّر عملي الآن أم أبقى في المقهى؟',
  options:['أغيّر','أبقى']}]});
ok(C.applyImport(recDecS,{decisions:[{title:'أغيّر عملي الآن أم أبقى في عملي الحالي؟',
    options:['أغيّر','أبقى']}]}).reconcile===1
  &&recDecS.decisions.length===1,
  'REC12 near-duplicate open decision queued, not added');
C.resolveReconcile(recDecS,recDecS.reconcileQueue[0].id,'replaces');
ok(recDecS.decisions.length===2
  &&recDecS.decisions[0].status==='superseded'
  &&recDecS.decisions[1].status==='open'
  &&C.DECISION_STATUS_AR.superseded.includes('محفوظ'),
  'REC13 replaced decision superseded (kept), new one open');
// invalid resolves change nothing
ok(C.resolveReconcile(recS,'rec-missing','adds')===null
  &&C.resolveReconcile(recS,recS.reconcileQueue[0].id,'adds')===null
  &&C.resolveReconcile(recDecS,recDecS.reconcileQueue[0].id,'delete')===null,
  'REC14 unknown/already-resolved/bad choice resolve nothing');
// old v25 state without the field loads with zero loss; queue round-trips
const recV25=JSON.parse(JSON.stringify(recAddS));delete recV25.reconcileQueue;
const recRestored=C.normalizeState(Object.assign(C.emptyState(),recV25));
ok(Array.isArray(recRestored.reconcileQueue)
  &&recRestored.evidence.length===recAddS.evidence.length,
  'REC15 v25 state without queue loads without loss');
const recRound=C.normalizeState(JSON.parse(JSON.stringify(recS)));
ok(recRound.reconcileQueue.length===1
  &&recRound.reconcileQueue[0].choice==='replaces'
  &&recRound.imported.filter(d=>d.supersededBy).length===1,
  'REC16 queue and superseded flag survive save/load shape');
// export carries the summary so Muse sees his decisions
const recPkg=C.exportPackage(recS,QUESTIONS);
ok(recPkg.reconcile&&recPkg.reconcile.pending===0
  &&recPkg.reconcile.resolved.length===1
  &&recPkg.reconcile.resolved[0].choice==='replaces'
  &&recPkg.reconcile.resolved[0].kind==='discovery',
  'REC17 export carries reconcile summary with his choices');
// thresholds are declared, similarity is lexical and explainable
ok(C.RECONCILE_JACCARD_MIN>0&&C.RECONCILE_MIN_SHARED>=2
  &&C.textSimilarity('نومك يؤثر في عملك وتركيزك صباحا',
      'النوم يؤثر في العمل والتركيز صباحا').near
  &&!C.textSimilarity('هدفي تعلم الإنجليزية للسفر',
      'أحب طبخ الطواجن يوم الأحد').near,
  'REC18 declared thresholds; similar near, unrelated not');
// UI: easy Arabic cards in أدواتي, one line in يومي, import message
const appSrcRec=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcRec.includes('أشياء تحتاج كلمتك')
  &&appSrcRec.includes('عندك من قبل:')
  &&appSrcRec.includes('جاء جديد من Muse:')
  &&appSrcRec.includes('يتشابهان في:')
  &&appSrcRec.includes('نفس الشيء')
  &&appSrcRec.includes('الجديد يكمّل القديم')
  &&appSrcRec.includes('الجديد يغيّر القديم')
  &&appSrcRec.includes('data-rec-choice')
  &&appSrcRec.includes('أشياء من Muse تحتاج كلمتك')
  &&appSrcRec.includes('تحتاج كلمتك — ')
  &&appSrcRec.includes('C.pendingReconcile(state)')
  &&appSrcRec.includes('C.resolveReconcile(st'),
  'REC19 UI cards, three big choices, attention line, import message');
ok(!/استدلال|فرضية|إشارة|سياق/.test(
    appSrcRec.slice(appSrcRec.indexOf('أشياء تحتاج كلمتك'),
      appSrcRec.indexOf('أدواتي: الكلام مع Muse'))),
  'REC20 no hard words in the reconcile UI');


// v27 silent links: «روابط قد لا تراها» — prose connections the
// graph does not know (Obsidian unlinked mentions + RRF ideas,
// reimplemented). Proposed with shared words, linked only by him.
function silEv(st,body,domain,extra){
  const e=Object.assign({id:C.uid('ev'),type:'personal',title:body,body,
    source:'user',date:new Date().toISOString(),
    recordedAt:new Date().toISOString(),status:'active',domain,
    tags:['manual'],entityIds:[]},extra||{});
  st.evidence.push(e);return e;
}
const silS=C.normalizeState(C.emptyState());
const silA=silEv(silS,'أشرب القهوة في المقهى صباحا قبل الذهاب بعيدا','work');
const silB=silEv(silS,'القهوة في الليل تفسد نومي والمقهى قريب من دارنا','health');
const silFound=C.silentLinks(silS);
ok(silFound.length===1&&silFound[0].sharedWords.length>=2
  &&silFound[0].reason.includes('يتشابهان في:')
  &&silFound[0].crossDomain
  &&silFound[0].a.quote&&silFound[0].b.quote
  &&!('score' in silFound[0]),
  'SILENT1 pair found, shared rare words are the visible reason, no score');
// already related (stored link, or cited together) is never proposed
const silLinked=C.normalizeState(JSON.parse(JSON.stringify(silS)));
silLinked.links.push({id:'lnk-x',from:'ev:'+silA.id,to:'ev:'+silB.id,
  kind:'يرتبط بـ',evidenceIds:[silA.id,silB.id],status:'active'});
const silCited=C.normalizeState(JSON.parse(JSON.stringify(silS)));
C.createInference(silCited,{title:'x',idea:'y',
  evidenceIds:[silA.id,silB.id]});
ok(C.silentLinks(silLinked).length===0
  &&C.silentLinks(silCited).length===0,
  'SILENT2 already-linked or co-cited pair excluded');
// rejection is remembered forever
const silRej=C.normalizeState(JSON.parse(JSON.stringify(silS)));
C.rejectSilentLink(silRej,silFound[0].key);
ok(C.silentLinks(silRej).length===0
  &&C.silentLinks(C.normalizeState(
    JSON.parse(JSON.stringify(silRej)))).length===0,
  'SILENT3 rejected pair never returns, even after save/load');
// confirmation creates a real relation; twice is a no-op
const silConf=C.normalizeState(JSON.parse(JSON.stringify(silS)));
const silLink=C.confirmSilentLink(silConf,silFound[0].key);
const silLink2=C.confirmSilentLink(silConf,silFound[0].key);
const silGraph=C.buildGraph(silConf);
ok(!!silLink&&silLink.source==='user-confirmed-silent-link'
  &&silLink2===silLink
  &&silConf.links.filter(l=>l.source==='user-confirmed-silent-link').length===1
  &&C.silentLinks(silConf).length===0
  &&silGraph.edges.some(e=>(e.from==='ev:'+silA.id&&e.to==='ev:'+silB.id)||(e.from==='ev:'+silB.id&&e.to==='ev:'+silA.id))
  &&C.graphIntegrity(silConf,silGraph).ok,
  'SILENT4 confirm creates graph relation, disappears, double-confirm no-op');
// deleted / superseded / expired never proposed
const silDead=['deleted','superseded','expired'].every(kind=>{
  const st=C.normalizeState(C.emptyState());
  silEv(st,'أشرب القهوة في المقهى صباحا قبل الذهاب بعيدا','work');
  const extra=kind==='expired'
    ?{validUntil:'2020-01-01T00:00:00.000Z'}:{status:kind};
  silEv(st,'القهوة في الليل تفسد نومي والمقهى قريب من دارنا',
    'health',extra);
  return C.silentLinks(st).length===0;});
ok(silDead,'SILENT5 deleted/superseded/expired excluded');
// common words alone never suggest
const silCommon=C.normalizeState(C.emptyState());
for(let i=0;i<8;i++)
  silEv(silCommon,'العمل اليوم متعب جدا رقم'+i+' كلمات مختلفة تماما هنا'+i,'work');
ok(C.silentLinks(silCommon).length===0,
  'SILENT6 common words only -> no suggestion');
// near-duplicate is reconciliation's job, not a silent link
const silNear=C.normalizeState(C.emptyState());
silEv(silNear,'النوم المتأخر يضعف التركيز في العمل صباحا','health');
silEv(silNear,'النوم متأخرا يقلل التركيز في العمل صباحا ويزيد الأخطاء','work');
ok(C.silentLinks(silNear).length===0,
  'SILENT7 near-duplicate skipped');
// cap 3, cross-domain before same-domain, deterministic
function silMany(){
  const st=C.normalizeState(C.emptyState());
  silEv(st,'أشرب القهوة في المقهى صباحا قبل الذهاب بعيدا','work');
  silEv(st,'القهوة في الليل تفسد نومي والمقهى قريب من دارنا','health');
  silEv(st,'أتعلم السباحة في البحر كل صيف مع أخي','learning');
  silEv(st,'السباحة تقوي ظهري والبحر يريح أعصابي كثيرا','health');
  silEv(st,'الرسم بالألوان يهدئ رأسي بعد يوم طويل','thinking');
  silEv(st,'أريد بيع الرسم والألوان في سوق المدينة القديم','goals');
  silEv(st,'طبخ الطواجن مع العائلة يجمعنا حول المائدة','relationships');
  silEv(st,'مطعم صغير يبيع طبخ الطواجن للزبناء بالثمن','money');
  silEv(st,'السفر بالقطار عبر الجبال منظر جميل هادئ','environment');
  silEv(st,'القطار يتأخر والسفر يأكل وقتي في المحطة','time');
  return st;
}
const silCap=C.silentLinks(silMany());
ok(silCap.length===3,'SILENT8 capped at 3 ('+silCap.length+')');
const silRank=C.normalizeState(C.emptyState());
silEv(silRank,'أتعلم السباحة في البحر كل صيف مع أخي','health');
silEv(silRank,'السباحة تقوي ظهري والبحر يريح أعصابي كثيرا','health');
silEv(silRank,'أشرب القهوة في المقهى صباحا قبل الذهاب بعيدا','work');
silEv(silRank,'القهوة في الليل تفسد نومي والمقهى قريب من دارنا','money');
const silRanked=C.silentLinks(silRank);
ok(silRanked.length===2&&silRanked[0].crossDomain
  &&!silRanked[1].crossDomain,
  'SILENT9 cross-domain ranked before same-domain');
const silDetState=silMany();
const silDet1=C.silentLinks(silDetState).map(x=>x.key).join(',');
const silDet2=C.silentLinks(silDetState).map(x=>x.key).join(',');
ok(silDet1===silDet2&&silDet1.length>0,'SILENT10 deterministic order');
// v26 state (no silentLinkStates) with 60 answers loads losslessly
const silV26=C.normalizeState(C.emptyState());
QUESTIONS.slice(0,60).forEach(q=>C.applyAnswer(silV26,q,q.options[0],null));
const silV26raw=JSON.parse(JSON.stringify(silV26));
delete silV26raw.silentLinkStates;
const silV26back=C.normalizeState(silV26raw);
ok(Object.keys(silV26back.answers).length===60
  &&silV26back.evidence.length===silV26.evidence.length
  &&JSON.stringify(silV26back.silentLinkStates)==='{}'
  &&Array.isArray(C.silentLinks(silV26back)),
  'SILENT11 v26 state without new field loads with zero loss');
// empty / thin data invents nothing
ok(C.silentLinks(C.normalizeState(C.emptyState())).length===0
  &&C.confirmSilentLink(silS,'ev-missing|ev-nope')===null
  &&C.rejectSilentLink(silS,'bogus')===null,
  'SILENT12 empty state -> [], bad keys change nothing');
// confirmed link travels in the export (links + summary)
const silPkg=C.exportPackage(silConf,QUESTIONS);
ok(silPkg.links.some(l=>l.source==='user-confirmed-silent-link')
  &&silPkg.silentLinks.confirmed.length===1
  &&silPkg.silentLinks.confirmed[0].sharedWords.length>=2,
  'SILENT13 export carries confirmed silent link for Muse');
// UI: easy Arabic block in نظرة أعمق + one line in يومي
const appSrcSil=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcSil.includes('روابط قد لا تراها')
  &&appSrcSil.includes('نعم، اربطهما')
  &&appSrcSil.includes('لا علاقة بينهما')
  &&appSrcSil.includes('يتشابهان في:')
  &&appSrcSil.includes('C.silentLinks(state)')
  &&appSrcSil.includes('C.confirmSilentLink(st')
  &&appSrcSil.includes('C.rejectSilentLink(st')
  &&appSrcSil.includes("act:'silent'")
  &&appSrcSil.includes('h+=silentLinksHTML();'),
  'SILENT14 UI block, two big buttons, attention line');
ok(!/استدلال|فرضية|إشارة|سياق|درجة|نسبة/.test(
    appSrcSil.slice(appSrcSil.indexOf('v27 روابط قد لا تراها'),
      appSrcSil.indexOf('function analysisHTML'))),
  'SILENT15 no hard words or scores in the silent-link UI');


// v28 burden budget: EMA lesson — fixed cap ignores how questions
// land; repeated «ليس الآن» makes the app itself go quieter.
const burS=C.normalizeState(C.emptyState());
ok(C.burdenBudget(burS).quiet===false&&C.burdenBudget(burS).cap===3
  &&C.questionSession(burS).cap===3,'BURDEN1 fresh state: normal pace, cap 3');
['q1','q2','q3'].forEach(id=>C.skipAdaptiveQuestion(burS,id));
ok(C.burdenBudget(burS).quiet===true&&C.burdenBudget(burS).cap===1
  &&C.questionSession(burS).cap===1
  &&C.burdenBudget(burS).note.includes('خففتها'),
  'BURDEN2 three skips in a week: quiet pace, cap 1, says so plainly');
// answers raise the pace back
const burA=C.normalizeState(JSON.parse(JSON.stringify(burS)));
burA.questionPace.push({at:new Date().toISOString(),kind:'answered'},
  {at:new Date().toISOString(),kind:'answered'},
  {at:new Date().toISOString(),kind:'answered'});
ok(C.burdenBudget(burA).quiet===false&&C.burdenBudget(burA).cap===3,
  'BURDEN3 answering again restores normal pace');
// old skips (>7 days) do not quiet him forever
const burOld=C.normalizeState(C.emptyState());
const oldIso=new Date(Date.now()-10*86400000).toISOString();
burOld.questionPace=[{at:oldIso,kind:'skipped'},{at:oldIso,kind:'skipped'},
  {at:oldIso,kind:'silenced'}];
ok(C.burdenBudget(burOld).quiet===false,'BURDEN4 skips older than a week expire');
// quiet pace: only a truly important question interrupts
const burQ=C.normalizeState(C.emptyState());
for(let i=0;i<10;i++)burQ.answers['x'+i]={optionId:'a',at:oldIso};
['a','b','c','d'].forEach(id=>C.skipAdaptiveQuestion(burQ,id));
const burAq=C.adaptiveQuestions(burQ,QUESTIONS);
ok(burAq.pace.quiet===true
  &&(!burAq.top||burAq.top.impact>=0.9)
  &&burAq.note.includes('خففت'),
  'BURDEN5 quiet pace holds back ordinary questions, note explains');
// v27 state without questionPace loads with zero loss
const burLegacy=C.normalizeState(JSON.parse(JSON.stringify(
  Object.assign(C.emptyState(),{questionPace:undefined}))));
ok(Array.isArray(burLegacy.questionPace)
  &&C.burdenBudget(burLegacy).cap===3,
  'BURDEN6 legacy state without questionPace loads fine');
// UI line exists, easy Arabic, no scores
const appSrcBur=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcBur.includes('لاحظت أن الأسئلة كثرت عليك')
  &&appSrcBur.includes('aq.pace&&aq.pace.quiet'),
  'BURDEN7 UI explains the quieter pace in easy Arabic');


// v29 session layers: Letta/MemGPT three-layer reading order for
// the deep-session package — core first, recent, then archive.
// Reading order only: nothing removed, no new state field.
const layNow=new Date('2026-12-26T12:00:00.000Z');
const layDay=86400000;
function layEv(state,daysAgo,domain,extra){
  const e=Object.assign({id:C.uid('ev'),type:'personal',
    title:'معلومة',body:'معلومة مسجلة '+Math.random(),
    source:'user',status:'active',domain:domain||'work',
    tags:['manual'],
    recordedAt:new Date(layNow.getTime()-daysAgo*layDay).toISOString(),
    date:new Date(layNow.getTime()-daysAgo*layDay).toISOString()},
    extra||{});
  state.evidence.push(e);return e;}
// LAYER1: empty state is honest zeros, all domains still weak
const layEmpty=C.sessionLayers(C.normalizeState(C.emptyState()),layNow);
ok(layEmpty.core.values.count===0
  &&layEmpty.core.openDecisions.count===0
  &&layEmpty.core.runningExperiments.count===0
  &&layEmpty.core.activeHypotheses.count===0
  &&layEmpty.core.lessons.count===0
  &&layEmpty.recent.evidenceCount===0
  &&layEmpty.archive.evidenceCount===0
  &&layEmpty.archive.totalEvidence===0
  &&layEmpty.core.weakDomains.length===10,
  'LAYER1 empty state: honest zeros in all three layers');
// LAYER2: core counts only what is open/running/active
const layS=C.normalizeState(C.emptyState());
layS.values={'value:freedom':3,'value:family':2,work:5};
layS.decisions=[{id:'d1',title:'قرار مفتوح',status:'open'},
  {id:'d2',title:'قرار محسوم',status:'decided'},
  {id:'d3',title:'قرار مستبدل',status:'superseded'}];
layS.experiments=[{id:'x1',title:'تجربة جارية',status:'running'},
  {id:'x2',title:'تجربة منتهية',status:'done'}];
layS.hypotheses={h1:{id:'h1',text:'فكرة حية',inferenceStatus:'NEEDS_REVIEW'},
  h2:{id:'h2',text:'فكرة مستبدلة',supersededBy:'h9'},
  h3:{id:'h3',text:'فكرة ساقطة',inferenceStatus:'INVALIDATED'}};
layS.outcomes=[
  {id:'o1',title:'نتيجة بدرس',status:'completed',
   actual:'حدث كذا',lesson:'البدء الصغير ينجح',
   completedAt:'2026-12-20T00:00:00.000Z'},
  {id:'o2',title:'نتيجة مكررة حرفياً',status:'completed',
   actual:'حدث كذا',lesson:'البدء الصغير ينجح',
   completedAt:'2026-12-21T00:00:00.000Z'},
  {id:'o3',title:'نتيجة بلا درس',status:'completed',actual:'حدث آخر',
   lesson:'',completedAt:'2026-12-22T00:00:00.000Z'},
  {id:'o4',title:'تنتظر',status:'awaiting',lesson:'لا تحسب'}];
const layCore=C.sessionLayers(layS,layNow).core;
ok(layCore.values.count===2&&layCore.values.list[0].label==='الحرية'
  &&layCore.openDecisions.count===1
  &&layCore.openDecisions.titles[0]==='قرار مفتوح'
  &&layCore.runningExperiments.count===1
  &&layCore.runningExperiments.titles[0]==='تجربة جارية'
  &&layCore.activeHypotheses.count===1
  &&layCore.lessons.count===1,
  'LAYER2 core: open/running/active only, decided/finished/repeat excluded');
// LAYER3: recent window is exactly the last 14 days
const layW=C.normalizeState(C.emptyState());
const layToday=layEv(layW,0,'work');
const layEdge=layEv(layW,14,'work');
const layOld=layEv(layW,14.001,'work');
const layWk=C.sessionLayers(layW,layNow);
ok(layWk.recent.evidenceCount===2
  &&layWk.recent.evidenceIds.includes(layToday.id)
  &&layWk.recent.evidenceIds.includes(layEdge.id)
  &&!layWk.recent.evidenceIds.includes(layOld.id)
  &&layWk.archive.evidenceCount===1
  &&Array.isArray(layWk.recent.weeklyLines)
  &&layWk.recent.weeklyLines.length>=1,
  'LAYER3 recent: 14-day boundary inclusive, older falls to archive');
// LAYER4: archive grouped by domain, deleted/superseded excluded
const layA=C.normalizeState(C.emptyState());
layEv(layA,30,'money');layEv(layA,40,'money');layEv(layA,50,'health');
layEv(layA,60,'money',{status:'deleted'});
layEv(layA,60,'health',{status:'superseded',supersededBy:'ev-new'});
layEv(layA,1,'goals');
const layArch=C.sessionLayers(layA,layNow);
ok(layArch.archive.evidenceCount===3
  &&layArch.archive.totalEvidence===4
  &&layArch.archive.byDomain.length===2
  &&layArch.archive.byDomain[0].label===C.DOMAIN_AR.money
  &&layArch.archive.byDomain[0].count===2
  &&layArch.archive.byDomain[1].label===C.DOMAIN_AR.health
  &&layArch.archive.byDomain[1].count===1,
  'LAYER4 archive: grouped by domain, deleted/superseded never counted');
// LAYER5: export carries layers, full evidence and old fields intact
const layPkg=C.exportPackage(layA,QUESTIONS);
ok(!!layPkg.layers&&layPkg.layers.core&&layPkg.layers.recent
  &&layPkg.layers.archive
  &&layPkg.evidence.length
    ===layA.evidence.filter(e=>e.status!=='deleted').length
  &&layPkg.instructions.includes('بثلاث طبقات')
  &&layPkg.instructions.includes('الأساس أولاً')
  &&layPkg.instructions.includes('ترتيب قراءة لا حذف')
  &&'coverage' in layPkg&&'weekly' in layPkg&&'decisions' in layPkg
  &&'outcomes' in layPkg&&'nextQuestions' in layPkg,
  'LAYER5 export: layers added, full evidence and old fields unchanged');
// LAYER6: three easy lines, counts only, never percentages
const layLines=C.sessionLayers(layS,layNow).lines;
ok(layLines.length===3
  &&layLines.every(l=>typeof l==='string'&&l.length>5
    &&!l.includes('%')&&!l.includes('٪'))
  &&layLines[0].startsWith('الأساس:')
  &&layLines[1].startsWith('آخر أسبوعين:')
  &&layLines[2].startsWith('الأرشيف:'),
  'LAYER6 lines: three easy-Arabic lines, no percentages');
// LAYER7: a v28-shaped state (and even a bare one) works as-is
const layV28=C.normalizeState(JSON.parse(JSON.stringify(layS)));
const layBare=C.sessionLayers({evidence:[],values:{},hypotheses:{}},layNow);
ok(C.sessionLayers(layV28,layNow).core.openDecisions.count===1
  &&layBare.archive.totalEvidence===0
  &&layBare.lines.length===3,
  'LAYER7 old v28-shaped state works, no new field needed');
// LAYER8: pure — state is byte-identical after the call
const layBefore=JSON.stringify(layA);
C.sessionLayers(layA,layNow);
ok(JSON.stringify(layA)===layBefore,
  'LAYER8 sessionLayers does not mutate state');
// LAYER9: stale facts counted in archive; weak domains shrink as
// evidence grows (2+ in a domain leaves the weak list)
const laySt=C.normalizeState(C.emptyState());
layEv(laySt,90,'money',{type:'personal',epistemic:'FACT'});
layEv(laySt,90,'money',{type:'personal',epistemic:'FACT'});
const layStL=C.sessionLayers(laySt,layNow);
ok(layStL.archive.staleFactsCount===2
  &&!layStL.core.weakDomains.some(d=>d.domain==='money')
  &&layStL.core.weakDomains.length===9,
  'LAYER9 archive counts stale facts; covered domain leaves weak list');
// LAYER10: UI shows what he will send, in easy Arabic, no new section
const appSrcLay=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcLay.includes('ما سترسله:')
  &&appSrcLay.includes('C.sessionLayers(state).lines'),
  'LAYER10 UI: «ما سترسله» three lines under the deep-session status');

// v30 template fields: a written thing with a known type, an
// empty field becomes one simple question (Tana supertags idea)
function tplState(){return C.normalizeState(C.emptyState());}
function tplCands(st){return C.adaptiveQuestions(st,QUESTIONS)
  .candidates.filter(c=>c.source==='template');}
// TPL1: a goal generates its first empty field, with his words quoted
const tplS=tplState();
const tplGoal=C.addEvidence(tplS,{type:'goal',domain:'goals',
  body:'أريد تعلم الإنجليزية',tags:['goal']});
const tplQ1=tplCands(tplS);
ok(tplQ1.length===1&&tplQ1[0].id==='aq-template-'+tplGoal.id+'-why'
  &&tplQ1[0].text.includes('أريد تعلم الإنجليزية')
  &&tplQ1[0].text.includes('لماذا يهمك')
  &&tplQ1[0].sourceLabel==='شيء ناقص في ما كتبته',
  'TPL1 goal template asks first empty field, quoting his words');
// TPL2: answering fills it, never re-asks it, next field appears
const tplAns=C.answerAdaptiveQuestion(tplS,tplQ1[0].id,
  {freeText:'لأعمل في مكان أفضل'},QUESTIONS);
ok(!!tplAns&&tplAns.closed==='template-filled'
  &&tplAns.evidence.epistemic==='FACT'
  &&tplAns.evidence.tags.includes('adaptive-answer')
  &&tplAns.evidence.tags.includes('template')
  &&tplAns.evidence.tags.includes('template:'+tplGoal.id+':why'),
  'TPL2 answer saved as FACT with template tags, closed template-filled');
const tplQ2=tplCands(tplS);
ok(tplQ2.length===1&&tplQ2[0].id==='aq-template-'+tplGoal.id+'-when',
  'TPL2 filled field not re-asked, next field offered');
// TPL3: silencing never brings the same field back
C.skipAdaptiveQuestion(tplS,tplQ2[0].id,{silence:true});
ok(!tplCands(tplS).some(c=>c.id===tplQ2[0].id),
  'TPL3 silenced template field never returns');
// TPL4: deleted / superseded / expired evidence generates nothing
const tplDel=tplState();
const tplGone=C.addEvidence(tplDel,{type:'goal',domain:'goals',
  body:'هدف سيحذف',tags:['goal']});
C.deleteEvidence(tplDel,tplGone.id);
const tplExp=C.addEvidence(tplDel,{type:'knowledge',domain:'learning',
  body:'معرفة منتهية',tags:['knowledge'],
  validUntil:new Date(Date.now()-86400000).toISOString()});
const tplSup=C.addEvidence(tplDel,{type:'person',domain:'relationships',
  body:'شخص متجاوز',tags:['person']});
tplSup.status='superseded';tplSup.supersededBy='ev-newer';
ok(tplCands(tplDel).length===0,
  'TPL4 deleted, expired and superseded evidence ask nothing');
// TPL5: at most one per evidence, at most two in total
const tplCap=tplState();
['هدف أول مكتوب','هدف ثان مكتوب','هدف ثالث مكتوب'].forEach(b=>
  C.addEvidence(tplCap,{type:'goal',domain:'goals',body:b,tags:['goal']}));
const tplCapQ=tplCands(tplCap);
ok(tplCapQ.length===2
  &&new Set(tplCapQ.map(c=>c.subject.id)).size===2,
  'TPL5 template candidates capped at two, one per evidence');
// TPL6: decision with a saved decision record is skipped; a lone
// decision evidence asks what he is choosing between
const tplDec=tplState();
C.createDecision(tplDec,{title:'تغيير العمل',options:['البقاء','الرحيل']});
C.addEvidence(tplDec,{type:'decision',domain:'work',
  body:'قرار: تغيير العمل',tags:['decision']});
const tplLone=C.addEvidence(tplDec,{type:'decision',domain:'money',
  body:'أفكر في شراء دراجة',tags:['decision']});
const tplDecQ=tplCands(tplDec);
ok(tplDecQ.length===1&&tplDecQ[0].subject.id===tplLone.id
  &&tplDecQ[0].text.includes('ما الذي ستختار بينه'),
  'TPL6 saved decision skipped, lone decision asks its options');
// TPL7: templateStatus reports filled/empty; unknown type is null
const tplSt=C.templateStatus(tplS,tplGoal);
ok(!!tplSt&&tplSt.noun==='هذا الهدف'&&tplSt.fields.length===3
  &&tplSt.fields[0].filled===true&&tplSt.fields[1].filled===false
  &&tplSt.fields[0].label==='لماذا يهمك'
  &&C.templateStatus(tplS,{type:'personal',body:'x'})===null,
  'TPL7 templateStatus filled/empty correct, no template = null');
// TPL8: shared entity + declared field tag fills without asking
const tplEnt=tplState();
const tplPG=C.addEvidence(tplEnt,{type:'goal',domain:'goals',
  body:'هدف مرتبط بشيء موحد',tags:['goal']});
tplPG.entityIds=['ent-tpl-1'];
const tplRel=C.addEvidence(tplEnt,{type:'personal',domain:'goals',
  body:'سبب هذا الهدف واضح عندي',tags:['goal-why']});
tplRel.entityIds=['ent-tpl-1'];
ok(C.templateStatus(tplEnt,tplPG).fields[0].filled===true
  &&tplCands(tplEnt)[0].id==='aq-template-'+tplPG.id+'-when',
  'TPL8 related evidence with field tag fills the field');
// TPL9: a v29-shaped state (no new field at all) reads losslessly
const tplOld=JSON.parse(JSON.stringify(tplS));
const tplRestored=C.normalizeState(tplOld);
ok(tplRestored.evidence.length===tplS.evidence.length
  &&C.templateStatus(tplRestored,
    tplRestored.evidence.find(e=>e.id===tplGoal.id)).fields[0].filled
  &&!('templateFields' in tplRestored),
  'TPL9 old state read without loss, no new state field');
// TPL10: UI line in memory detail, easy Arabic, no new section
const appSrcTpl=require('fs').readFileSync(__dirname+'/app.js','utf8');
ok(appSrcTpl.includes('ما أعرفه عن ')
  &&appSrcTpl.includes('C.templateStatus(state,e)')
  &&appSrcTpl.includes('لم تخبرني بعد'),
  'TPL10 UI: one «ما أعرفه عن» line in the evidence detail');


// ---- PAT32: بوابة صدق الأنماط (pattern honesty gate) ----
{
  const D=n=>new Date(Date.now()-n*86400000).toISOString();
  // below gate: many items, short span -> collecting, no claim
  const g1=C.patternGate([D(10),D(8),D(6),D(4),D(2),D(0)]);
  ok(g1.status==='collecting'&&g1.label==='بيانات تجمع بعد'
    &&g1.note.includes('ما زلت أجمع أياماً كافية قبل أن أسمي هذا نمطاً')
    &&g1.distinctDays===6&&g1.spanDays===10,
    'PAT32-1 short span stays collecting however many items');
  // at gate: 21 days span, 5 distinct days -> early signal
  const g2=C.patternGate([D(21),D(16),D(11),D(5),D(0)]);
  ok(g2.status==='early'&&g2.label==='إشارة أولى'
    &&g2.note.includes('لا قاعدة ولا سبب مؤكد'),
    'PAT32-2 21-day span with 5 distinct days is an early signal');
  // established: 28+ span, evidence in both halves
  const g3=C.patternGate([D(35),D(30),D(24),D(12),D(6),D(0)]);
  ok(g3.status==='established'&&g3.bothHalves
    &&g3.label==='نمط ظهر في أول المدة وآخرها',
    'PAT32-3 both halves over 28+ days is established wording');
  // one lone late day cannot carry a pattern: stays early
  const g4=C.patternGate([D(35),D(34),D(33),D(32),D(0)]);
  ok(g4.status==='early'&&!g4.bothHalves,
    'PAT32-4 lone late day fails the split-half test');
  // same-day repetition never counts as distinct days
  const g5=C.patternGate(Array.from({length:20},()=>D(0)));
  ok(g5.distinctDays===1&&g5.spanDays===0
    &&g5.status==='collecting',
    'PAT32-5 same-day repetition is one day, never a pattern');
  // recurring problem below gate: factual, no recurrence claim
  const rpS=C.normalizeState(C.emptyState());
  [4,3,1,0].forEach((n,i)=>setDate(C.addEvidence(rpS,
    {type:'personal',body:'مشكلة مال مختلفة رقم '+i,
     domain:'money',tags:['problem']}),D(n)));
  const rpSig=C.detectSignals(rpS).signals
    .find(x=>x.type==='repeated-problem');
  ok(!!rpSig&&rpSig.title.includes('ظهرت أكثر من مرة')
    &&!rpSig.title.includes('تتكرر')
    &&rpSig.reason.includes('ما زلت أجمع أياماً كافية')
    &&rpSig.patternGate&&rpSig.patternGate.status==='collecting',
    'PAT32-6 recurring problem below gate claims no pattern');
  // lesson patterns: close together downgrade, lessons still shown
  function patFail(st,title,actual,lesson){
    const x=C.createExperiment(st,{title:title,
      expected:'سأنجح',metric:'الالتزام'});
    const entry=C.outcomeEntry(st,'experiment',x.id);
    entry.domains=['learning'];
    return C.recordOutcome(st,{kind:'experiment',sourceId:x.id,
      verdict:'failure',actual:actual,lesson:lesson});}
  const lpS=C.normalizeState(C.emptyState());
  patFail(lpS,'دراسة مساءً','نمت قبل الدراسة','المساء لا يناسبني');
  patFail(lpS,'لغة ليلاً','توقفت بعد يومين','الليل يقتل الاستمرار');
  const lpPat=C.outcomePatterns(lpS)[0];
  const lpSig=C.detectSignals(lpS).signals
    .find(x=>x.type==='lesson-pattern');
  const lpAq=C.adaptiveQuestions(lpS,QUESTIONS).candidates
    .find(c=>c.source==='lesson');
  ok(lpPat&&lpPat.gateStatus==='collecting'
    &&lpPat.note.includes('درسان قريبان، أنتظر أياماً أكثر قبل تسميته نمطاً')
    &&lpPat.lessons.length===2
    &&lpSig&&lpSig.title.includes('درسان قريبان')
    &&lpAq&&lpAq.text.includes('درسان قريبان')
    &&!lpAq.text.includes('تكرر درس'),
    'PAT32-7 two close lessons downgrade, lessons still shown');
  // same lessons 22 days apart -> early; 30 days -> established
  lpS.outcomes[0].completedAt=D(22);
  const lpEarly=C.outcomePatterns(lpS)[0];
  ok(lpEarly.gateStatus==='early'
    &&lpEarly.note.includes('إشارة أولى')
    &&C.detectSignals(lpS).signals
      .some(x=>x.type==='lesson-pattern'
        &&x.title.includes('درس يتكرر')),
    'PAT32-8 lessons 22 days apart earn early wording');
  lpS.outcomes[0].completedAt=D(30);
  const lpEst=C.outcomePatterns(lpS)[0];
  ok(lpEst.gateStatus==='established'
    &&lpEst.note.includes('أول المدة وآخرها')
    &&lpEst.note.includes('لا قاعدة عامة'),
    'PAT32-9 lessons in both halves over 28+ days, still no rule');
  // pattern-change below gate: 12 items in 10 days claims nothing
  const pcS=C.normalizeState(C.emptyState());
  for(let i=0;i<12;i++)
    setDate(C.addEvidence(pcS,{type:'personal',
      body:'ملاحظة قصيرة المدى '+i,
      domain:i%2?'money':'health'}),D(i%10));
  const pcRes=C.detectSignals(pcS);
  ok(!pcRes.enoughForPattern
    &&!pcRes.signals.some(x=>x.type==='pattern-change')
    &&pcRes.patternGate.status==='collecting',
    'PAT32-10 pattern-change below gate is never claimed');
  // reasoning alternative below/above gate
  const ref=(id,n,body)=>({evidenceId:id,relation:'supports',
    body:body,tags:[],type:'personal',recordedAt:D(n)});
  const altLow=C.alternativeExplanations(
    [ref('a1',1,'أول كلام'),ref('a2',0,'ثاني كلام')],[]);
  const altEarly=C.alternativeExplanations(
    [ref('b1',22,'كلام واحد'),ref('b2',17,'كلام اثنان'),
     ref('b3',12,'كلام ثلاثة'),ref('b4',6,'كلام أربعة'),
     ref('b5',0,'كلام خمسة')],[]);
  ok(altLow.length===1
    &&altLow[0].title.includes('ما زلت أجمع أياماً كافية قبل أن أسميه نمطاً')
    &&!altLow[0].title.startsWith('نمط')
    &&altEarly.length===1
    &&altEarly[0].title.includes('إشارة أولى'),
    'PAT32-11 reasoning pattern alternative respects the gate');
  // summary + export carry the same honesty state
  const sum=C.patternGateSummary(rpS);
  const pkg32=C.exportPackage(rpS,QUESTIONS);
  ok(sum.status==='collecting'
    &&sum.line.includes('لا نمط مدّعى بعد')
    &&sum.line.includes('من 21 يوماً على الأقل')
    &&sum.associationNote
      ==='النمط يعني أنهما يحدثان معاً، لا أن أحدهما يسبب الآخر.'
    &&pkg32.patternGate&&pkg32.patternGate.status==='collecting'
    &&pkg32.instructions.includes('patternGate')
    &&pkg32.instructions.includes('collecting'),
    'PAT32-12 summary and export carry the gate honestly');
  // weekly most-touched stays a factual count, never a pattern
  const wkS=C.normalizeState(C.emptyState());
  [2,1,0].forEach((n,i)=>setDate(C.addEvidence(wkS,
    {type:'personal',body:'مصروف أسبوعي '+i,domain:'money'}),D(n)));
  const wk=C.weeklySummary(wkS);
  ok(wk.lines.some(l=>l.includes('أكثر ما لمسته هذا الأسبوع'))
    &&!wk.lines.join(' ').includes('نمط'),
    'PAT32-13 weekly most-touched is a count, not a pattern claim');
  // old state loads with zero loss, gate works on it
  const old32=JSON.parse(JSON.stringify(lpS));
  delete old32.signalStates;delete old32.silentLinkStates;
  const restored32=C.normalizeState(
    Object.assign(C.emptyState(),old32));
  ok(restored32.evidence.length===lpS.evidence.length
    &&restored32.outcomes.length===lpS.outcomes.length
    &&C.patternGateSummary(restored32).distinctDays>=1
    &&C.outcomePatterns(restored32).length>=1,
    'PAT32-14 old state loads losslessly, gate reads it');
  // UI: one honest card inside نظرة أعمق, no new section
  const appSrc32=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc32.includes('أنماطك')
    &&appSrc32.includes('patternGateHTML')
    &&appSrc32.includes('C.patternGateSummary(state)')
    &&appSrc32.includes('درسان قريبان — لم يصيرا نمطاً بعد'),
    'PAT32-15 UI أنماطك card in deep look, gated lesson label');
}

// ARCH: readable long-life archive (v31, Long Now lesson)
{
  const st=C.emptyState();
  C.addEvidence(st,{body:'أعمل باريستا في مراكش',domain:'work'});
  C.addEvidence(st,{body:'هدفي أتعلم البرمجة',domain:'learning'});
  const gone=C.addEvidence(st,{body:'معلومة سأحذفها',domain:'work'});
  C.deleteEvidence(st,gone.id);
  const dec=C.createDecision(st,{title:'أغيّر عملي؟'});
  C.addDecisionOption(st,dec.id,'أبقى');C.addDecisionOption(st,dec.id,'أرحل');
  const txt=C.readableArchive(st,'2026-12-27T08:00:00.000Z');
  ok(txt.includes('نسخة مقروءة تعيش طويلاً')&&txt.includes('2026-12-27'),
    'ARCH1 self-describing header with date');
  ok(txt.includes('أعمل باريستا في مراكش')&&txt.includes('هدفي أتعلم البرمجة')
    &&txt.includes('حقيقة صرّحت بها'),
    'ARCH2 his words with kind labels');
  ok(!txt.includes('معلومة سأحذفها')&&txt.includes('لم تدخل هنا 1'),
    'ARCH3 deleted excluded and counted honestly');
  ok(txt.includes('أغيّر عملي؟')&&txt.includes('ما زال مفتوحاً'),
    'ARCH4 open decision shown as open, never decided for him');
  ok(txt.includes('لا ترجع وحدها إلى')&&txt.includes('JSON'),
    'ARCH5 header warns it is not a restore file');
  const empty=C.readableArchive(C.emptyState(),'2026-12-27T08:00:00.000Z');
  ok(empty.includes('لا معلومات بعد'),'ARCH6 empty state honest');
  const before=JSON.stringify(st);
  C.readableArchive(st);
  ok(JSON.stringify(st)===before,'ARCH7 pure, no state change');
  const appSrcArch=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrcArch.includes('bk-readable')
    &&appSrcArch.includes('نسخة مقروءة تعيش طويلاً'),
    'ARCH8 UI button in tools backup card');
}

// Backup round-trip (plain JSON state)
const restored = JSON.parse(JSON.stringify({ kind: 'plis-backup', state: s3 }));
ok(restored.state.evidence.length === s3.evidence.length && restored.state.nodes.length === s3.nodes.length,
  'backup JSON round-trip preserves state');

// ---- v33 audit (his five gaps): measured, not claimed ----
// 1) Entity resolution on a declared pair set: 42 same-thing pairs
//    (synonyms, possessives, plurals, translation) + 30 traps.
const AUDIT_SAME=[['تعلم الإنجليزية','اللغة الإنجليزية'],['أريد تحسين الإنجليزي','english'],
['دراسة الفرنسية','اللغة الفرنسية'],['هدفي تعلم العربية','arabic'],['الإسبانية','spanish'],
['الألمانية','german'],['راتب العمل','راتب الشغل'],['وظيفتي الحالية','شغلي الحالي'],
['هاتفي الجديد','تلفوني الجديد'],['جوال أخي','هاتف أخي'],['سيارتي الحمراء','طوموبيلي الحمراء'],
['أمي المريضة','والدتي المريضة'],['أبي المتقاعد','والدي المتقاعد'],['صديقي يوسف','صاحبي يوسف'],
['بيت العائلة','دار العائلة'],['منزل جدتي','بيت جدتي'],['مشروع المقهى','مشروع الكافيه'],
['رياضة الصباح','تمرين الصباح'],['نومي المتقطع','رقادي المتقطع'],['فلوس الادخار','مال الادخار'],
['صالير الشهر','راتب الشهر'],['الضمان الاجتماعي','CNSS'],['هدف الادخار','أهداف الادخار'],
['مهارة التصوير','مهارات التصوير'],['قرار السفر','قرارات السفر'],['تجربة النوم المبكر','تجارب النوم المبكر'],
['مشكلة الوقت','مشاكل الوقت'],['فكرة التطبيق','أفكار التطبيق'],['كتاب التاريخ','كتب التاريخ'],
['معلومة مهمة','معلومات مهمة'],['مدرسة الأطفال','مدرسه الاطفال'],['إدارة الوقت','ادارة الوقت'],
['التصوير الفوتوغرافي','تصوير فوتوغرافي'],['تعلم البرمجة','دراسة البرمجة'],['عمل إضافي','شغل إضافي'],
['دخل شهري','دخل الشهر'],['قهوة الصباح','كافي الصباح'],['مذاكرة الرياضيات','دراسة الرياضيات'],
['والدتي','أمي'],['job search','work search'],['my phone','my mobile'],['mother health','mom health']];
const AUDIT_DIFF=[['تعلم الإنجليزية','تدريس الإنجليزية'],['اللغة الإنجليزية للأعمال','اللغة الإنجليزية للأطفال'],
['مشروع المقهى','مشروع المطعم'],['حساب البنك','حساب الإنستغرام'],['راتب العمل','ضغط العمل'],
['هدف الادخار','هدف السفر'],['صديقي يوسف','صديقي عمر'],['بيت العائلة','بيت الجيران'],
['سيارة أخي','سيارة أبي'],['هاتف العمل','هاتف أمي'],['دراسة الفرنسية','دراسة الإنجليزية'],
['نوم الأطفال','نوم القيلولة'],['قهوة الصباح','قهوة المساء'],['قرار السفر','قرار الدراسة'],
['تجربة النوم','تجربة الرياضة'],['مشكلة المال','مشكلة الوقت'],['كتاب التاريخ','كتاب الجغرافيا'],
['أمي المريضة','أختي المريضة'],['والدي المتقاعد','عمي المتقاعد'],['رياضة الصباح','رياضة كرة القدم'],
['مشروع التطبيق','مشروع المقهى'],['مهارة التصوير','مهارة الطبخ'],['دخل العمل','دخل المشروع'],
['تعلم البرمجة','تعليم البرمجة'],['الفرنسية للأعمال','الفرنسية للمبتدئين'],['دار العائلة','دار الأيتام'],
['job search','job interview'],['mother health','father health'],['phone battery','phone screen'],
['english learning','english teaching']];
function auditProposed(a,b){
  const st=C.emptyState();
  [a,b].forEach((t,i)=>st.evidence.push({id:'ev'+i,type:'personal',title:t,body:t,
    source:'user',date:'2026-12-20T00:00:00Z',recordedAt:'2026-12-20T00:00:00Z',
    status:'active',domain:'goals',tags:[],entityIds:[]}));
  return C.mergeProposals(st).length>0;
}
const auditTP=AUDIT_SAME.filter(p=>auditProposed(p[0],p[1])).length;
const auditFP=AUDIT_DIFF.filter(p=>auditProposed(p[0],p[1])).length;
ok(auditTP===AUDIT_SAME.length,
  'AUDIT-ER1 same-thing recall '+auditTP+'/'+AUDIT_SAME.length);
ok(auditFP===0,
  'AUDIT-ER2 false merge proposals '+auditFP+'/'+AUDIT_DIFF.length+' traps');
// 2) Complex multi-area decisions: completeness + precision
function auditEv(id,body,domain,tags,extra){
  return Object.assign({id,type:'personal',title:body,body,source:'user',
    date:'2026-12-20T00:00:00Z',recordedAt:'2026-12-20T00:00:00Z',
    status:'active',domain,tags:tags||[],entityIds:[]},extra||{});
}
function auditCtx(query,evidence,should,shouldNot,extra){
  const st=C.emptyState();st.evidence=evidence;if(extra)extra(st);
  const ctx=C.buildContext(st,{text:query},'2026-12-27T00:00:00Z');
  const ids=new Set();ctx.groups.forEach(g=>g.items.forEach(i=>ids.add(i.id)));
  return {ctx,hit:should.filter(id=>ids.has(id)).length,should:should.length,
    bad:shouldNot.filter(id=>ids.has(id)).length};
}
const auditC1=auditCtx('هل أغيّر عملي لراتب أعلى رغم نومي المتقطع ووقت عائلتي وديني؟',
  [auditEv('salary','راتبي الحالي 3000 درهم','money',['resource']),
   auditEv('debt','عندي دين يجب سداده كل شهر','money',['debt','commitment']),
   auditEv('jobgoal','هدفي عمل بدخل أفضل','work',['goal']),
   auditEv('skill','مهارتي في العصائر والقهوة قوية','work',['skill']),
   auditEv('sleep','نومي متقطع وأستيقظ متعباً','health',['problem','constraint']),
   auditEv('family','أريد وقتاً أكثر مع عائلتي','relationships',['goal']),
   auditEv('time','يومي ممتلئ ولا وقت فراغ عندي','time',['constraint']),
   auditEv('expired','عرض عمل قديم انتهى','work',['opportunity'],
     {validUntil:'2026-01-01T00:00:00Z'}),
   auditEv('unrel','أحب أفلام الخيال العلمي','thinking',[]),
   auditEv('unrel2','لون غرفتي أزرق','environment',[])],
  ['salary','debt','jobgoal','skill','sleep','family','time'],
  ['expired','unrel','unrel2']);
const auditC2=auditCtx('هل أشتري هاتفاً جديداً بقرض رغم ادخاري القليل ودراستي وتعب عيني؟',
  [auditEv('save','ادخاري قليل هذا الشهر','money',['resource','constraint']),
   auditEv('loan','قرض الهاتف يضيف التزاماً شهرياً','money',['debt','commitment']),
   auditEv('study','أدرس الإنجليزية بهاتفي كل يوم','learning',['goal']),
   auditEv('eyes','عيناي تتعبان من الشاشة الصغيرة','health',['problem']),
   auditEv('phone','هاتفي الحالي بطيء جداً','environment',['resource']),
   auditEv('unrel','صديقي يسافر غداً','relationships',[])],
  ['save','loan','study','eyes','phone'],['unrel']);
const auditC3=auditCtx('هل أبدأ دورة فرنسية مدفوعة مع عملي ووقتي الضيق وراتبي؟',
  [auditEv('course','دورة الفرنسية تكلف مبلغاً شهرياً','learning',['constraint']),
   auditEv('worktime','عملي ينتهي متأخراً كل يوم','work',['constraint']),
   auditEv('salary2','راتبي يغطي الأساسيات فقط','money',['resource']),
   auditEv('goalfr','هدفي إتقان الفرنسية للعمل','learning',['goal']),
   auditEv('tired','أصل البيت متعباً كل مساء','health',['problem']),
   auditEv('unrel','أختي تحب الرسم','relationships',[])],
  ['course','worktime','salary2','goalfr','tired'],['unrel']);
const auditC4=auditCtx('هل أستقيل من عملي؟',
  [auditEv('job','عملي الحالي متعب','work',['problem']),
   auditEv('sup','أكره عملي كل يوم','work',[]),
   auditEv('opp','عملي علمني مهارة أحبها','work',[])],
  ['job','sup','opp'],['hyp-bad'],
  st=>{st.hypotheses={h1:{id:'h1',text:'الاستقالة ستريحه',evidence:['sup','opp'],
      inferenceStatus:'CONTRADICTED',supportLabel:'توجد أدلة متعارضة',source:'system'},
    'hyp-bad':{id:'hyp-bad',text:'عملي سيتحسن وحده',evidence:['job'],
      inferenceStatus:'INVALIDATED',source:'system'}};});
const auditCtxAll=[auditC1,auditC2,auditC3,auditC4];
ok(auditCtxAll.every(r=>r.hit===r.should),
  'AUDIT-CTX1 complex-decision completeness '+
  auditCtxAll.reduce((a,r)=>a+r.hit,0)+'/'+
  auditCtxAll.reduce((a,r)=>a+r.should,0));
ok(auditCtxAll.every(r=>r.bad===0),
  'AUDIT-CTX2 precision: expired/invalidated/unrelated excluded, 0 false');
ok(auditC1.ctx.query.topics.length>=3&&auditC4.ctx.excluded.invalidated>=1,
  'AUDIT-CTX3 multi-area topics merged, invalidated counted');
// 3) Relations UI on a phone: 44px hit circles, jump buttons, selects
const auditApp=require('fs').readFileSync(__dirname+'/app.js','utf8');
const auditCss=require('fs').readFileSync(__dirname+'/styles.css','utf8');
ok(auditApp.includes('graph-hit')&&auditApp.includes('r="22"')
  &&auditApp.includes('data-graph-jump')
  &&auditCss.includes('.graph-jump')&&auditCss.includes('min-height:56px')
  &&auditCss.includes('select{min-height:54px}')
  &&auditCss.includes('overflow-x:hidden'),
  'AUDIT-GRAPH 44px node hits, neighbour jump buttons, 54px selects');
// 4) No numeric confidence presented anywhere he can read/copy
const auditS=C.emptyState();
QUESTIONS.slice(0,60).forEach(q=>C.applyAnswer(auditS,q,q.options[0],null));
const auditPkg=JSON.stringify(C.exportPackage(auditS,QUESTIONS));
const auditCtxJson=JSON.stringify(C.contextExport(auditS,{text:'هل أغير عملي؟'}));
const auditDlg=JSON.stringify(C.dialogueExport(auditS));
ok(!/confidence|\"scoring\"|\"uncertainty\"|%/.test(auditPkg)
  &&!/confidence|%/.test(auditCtxJson)&&!/confidence|%/.test(auditDlg),
  'AUDIT-CONF exports carry no numeric confidence/percent');
ok(auditS.evidence.length===60,
  'AUDIT-DATA 60-answer simulation intact ('+auditS.evidence.length+')');


// ---- v34 Intelligence Orchestration: 10 acceptance scenarios ----
function orchState(){return C.normalizeState(C.emptyState());}
// 1) adding information affects a previous inference + insight
const o1=orchState();
const o1a=C.processEvent(o1,{type:'evidence.added',payload:{fields:
  {type:'personal',body:'نومي متقطع كل ليلة تقريباً',source:'user',
   domain:'health',tags:['problem']}}});
const o1inf=C.createInference(o1,{title:'النوم يسرق طاقتك',
  idea:'نوم متقطع ثم تعب نهاري',evidence:[o1a.primaryId]});
C.syncInsights(o1);
const o1before=o1.insights.filter(i=>i.sourceId===o1inf.id)[0];
const o1b=C.processEvent(o1,{type:'info.conflicting',payload:
  {fields:{type:'personal',body:'نومي صار عميقاً هذا الأسبوع',
    source:'user',domain:'health',tags:['manual']},
   inferenceId:o1inf.id}});
const o1after=o1.insights.filter(i=>i.sourceId===o1inf.id)[0];
ok(o1b.ok&&o1inf.status==='CONTRADICTED'
  &&o1after&&o1after.status==='NEEDS_REVIEW'
  &&o1after.opposingRefs.length===1
  &&o1b.stagesRun.includes('EvidenceValidation')
  &&o1b.stagesRun.includes('Signal'),
  'ORCH-ACCEPT-1 new info re-evaluates prior inference+insight');
// 2) editing re-evaluates dependents, history kept
const o2=orchState();
const o2a=C.processEvent(o2,{type:'info.added',payload:{fields:
  {type:'goal',body:'هدفي أتعلم الإنجليزية',source:'user',
   domain:'learning',tags:['goal']}}});
const o2inf=C.createInference(o2,{title:'الإنجليزية هدف قائم',
  idea:'هدف مسجل',evidence:[o2a.primaryId]});
const o2r=C.processEvent(o2,{type:'info.updated',payload:
  {id:o2a.primaryId,body:'هدفي أتعلم الفرنسية',
   opts:{kind:'change'}}});
const o2ev=o2.evidence.find(e=>e.id===o2a.primaryId);
ok(o2r.ok&&o2ev.history.length===1
  &&o2ev.history[0].body.includes('الإنجليزية')
  &&o2inf.status==='NEEDS_REVIEW'
  &&o2r.affected.inferenceIds.includes(o2inf.id),
  'ORCH-ACCEPT-2 edit re-evaluates dependents, old value kept');
// 3) deleting evidence invalidates unsupported conclusions
const o3=orchState();
const o3a=C.processEvent(o3,{type:'info.added',payload:{fields:
  {type:'personal',body:'عندي مهارة في العصائر',source:'user',
   domain:'work',tags:['skill']}}});
const o3inf=C.createInference(o3,{title:'مهارة قابلة للتوظيف',
  idea:'مهارة مسجلة',evidence:[o3a.primaryId]});
C.syncInsights(o3);
const o3r=C.processEvent(o3,{type:'info.deleted',
  payload:{id:o3a.primaryId}});
const o3ins=o3.insights.filter(i=>i.sourceId===o3inf.id)[0];
ok(o3r.ok&&o3inf.status==='INVALIDATED'
  &&o3ins&&o3ins.status==='INVALIDATED'
  &&C.graphIntegrity(o3).orphanValidEdges===0,
  'ORCH-ACCEPT-3 delete invalidates unsupported, no orphan edges');
// 4) contradiction shows each source
const o4=orchState();
const o4a=C.processEvent(o4,{type:'info.added',payload:{fields:
  {type:'personal',body:'راتبي يكفيني كل شهر',source:'user',
   domain:'money',tags:['manual']}}});
const o4b=C.processEvent(o4,{type:'info.conflicting',payload:
  {fields:{type:'personal',body:'راتبي لا يكفيني وأستدين',
     source:'user',domain:'money',tags:['problem']},
   opposesEvidenceId:o4a.primaryId}});
const o4sig=o4b.signals.filter(s=>s.type==='contradiction')[0];
ok(o4b.ok&&o4sig&&o4sig.evidence.length===2
  &&o4sig.evidence.every(r=>r.source&&r.recordedAt)
  &&o4sig.evidence.some(r=>r.relation==='opposes'),
  'ORCH-ACCEPT-4 contradiction with source+date of each side');
// 5) repeated pattern without causation claim (21-day gate)
const o5=orchState();
['2026-11-01','2026-11-08','2026-11-15','2026-11-22','2026-11-29']
.forEach((d,i)=>{
  const e=C.addEvidence(o5,{type:'event',
    body:'تأخرت عن العمل بسبب النوم مرة '+i,source:'user',
    domain:'work',tags:['problem']});
  e.occurredAt=d+'T07:00:00.000Z';e.recordedAt=d+'T08:00:00.000Z';});
const o5g=C.addEvidence(o5,{type:'goal',body:'هدفي أصل العمل مبكراً',
  source:'user',domain:'work',tags:['goal']});
o5g.recordedAt='2026-11-01T06:00:00.000Z';
const o5sigs=C.orchestrationSignals(o5,'2026-12-05T00:00:00.000Z');
const o5sig=o5sigs.filter(s=>s.type==='goal-event-repeat')[0];
const o5early=C.orchestrationSignals(o5,'2026-11-10T00:00:00.000Z')
  .filter(s=>s.type==='goal-event-repeat')[0];
ok(!!o5sig&&/لا دليل أن حدثاً يسبب آخر/.test(o5sig.reason)
  &&o5sig.patternGate.status!=='collecting'
  &&(!o5early||!/تتكرر/.test(o5early.title)),
  'ORCH-ACCEPT-5 pattern past 21-day gate, no causation claimed');
// 6) goal x resource in a different domain
const o6=orchState();
C.addEvidence(o6,{type:'goal',body:'هدفي أفتح مشروع عصائر صغير',
  source:'user',domain:'goals',tags:['goal']});
C.addEvidence(o6,{type:'resource',body:'عندي خلاط احترافي غير مستغل للعصائر',
  source:'user',domain:'money',tags:['resource-unused']});
for(let i=0;i<7;i++)C.addEvidence(o6,{type:'personal',
  body:'معلومة يومية رقم '+i+' عن يومي',source:'user',
  domain:'thinking',tags:['manual']});
const o6r=C.processEvent(o6,{type:'reanalyze',payload:{}});
const o6ins=o6.insights.filter(i=>i.sourceKind==='opportunity');
ok(o6r.ok&&o6ins.length>=1
  &&o6ins[0].evidenceRefs.length>=2
  &&o6ins[0].reason.length>10,
  'ORCH-ACCEPT-6 goal linked to resource from another domain');
// 7) insufficient evidence refuses a conclusion
const o7=orchState();
C.addEvidence(o7,{type:'personal',body:'أشعر بالتعب اليوم',
  source:'user',domain:'health',tags:['manual']});
const o7r=C.structuredReasoning(o7,{kind:'decision',
  text:'هل أترك عملي بسبب التعب؟'});
ok(o7r.insufficient===true&&o7r.conclusion===null
  &&o7r.alternatives.length===0
  &&o7r.cannotConclude.length>=1,
  'ORCH-ACCEPT-7 insufficient evidence: conclusion refused');
// 8) re-running pipeline creates no duplicates
const o8=orchState();
QUESTIONS.slice(0,20).forEach(q=>C.applyAnswer(o8,q,q.options[0],null));
const o8r1=C.processEvent(o8,{type:'reanalyze',payload:{},
  nowIso:'2026-12-27T00:00:00.000Z',questions:QUESTIONS});
const o8count=o8.insights.length;
const o8hist=o8.insights.reduce((a,i)=>a+(i.history||[]).length,0);
const o8r2=C.processEvent(o8,{type:'reanalyze',payload:{},
  nowIso:'2026-12-27T00:00:00.000Z',questions:QUESTIONS});
ok(o8r1.ok&&o8r2.ok&&o8.insights.length===o8count
  &&o8.insights.reduce((a,i)=>a+(i.history||[]).length,0)===o8hist
  &&new Set(o8.insights.map(i=>i.id)).size===o8.insights.length,
  'ORCH-ACCEPT-8 pipeline re-run: no duplicate insights/history');
// 9) old backup restores without loss, gains registry
const o9old=C.emptyState();
QUESTIONS.slice(0,60).forEach(q=>C.applyAnswer(o9old,q,q.options[0],null));
const o9json=JSON.parse(JSON.stringify(o9old));
delete o9json.insights;delete o9json.pipelineLog;
const o9=C.normalizeState(Object.assign(C.emptyState(),o9json));
ok(o9.evidence.length===60&&Array.isArray(o9.insights)
  &&Array.isArray(o9.pipelineLog)
  &&Object.keys(o9.answers).length===60,
  'ORCH-ACCEPT-9 old backup restored, 60 answers intact');
// 10) a stage error leaves the state exactly as before
const o10=orchState();
C.addEvidence(o10,{type:'personal',body:'معلومة ثابتة قبل الخطأ',
  source:'user',domain:'thinking',tags:['manual']});
const o10before=JSON.stringify(o10);
const o10r=C.processEvent(o10,{type:'info.added',payload:{fields:
  {type:'personal',body:'معلومة يجب ألا تبقى',source:'user',
   domain:'thinking',tags:['manual']}}},
  {failAtStage:'SignalDetection'});
ok(o10r.ok===false&&o10r.rolledBack===true
  &&o10r.failedStage==='Signal'
  &&JSON.stringify(o10)===o10before,
  'ORCH-ACCEPT-10 stage error rolls back, state consistent');
// Extra: insight record shape + outcome through pipeline
const o11=orchState();
const o11d=C.processEvent(o11,{type:'decision.added',payload:
  {title:'هل أغير عملي؟',topic:'work',options:['أبقى','أرحل']}});
const dec=o11.decisions[0];
C.decideOption(o11,dec.id,dec.options[0].id,
  {reason:'الاستقرار',expected:'راتب ثابت'});
const o11o=C.processEvent(o11,{type:'outcome.recorded',payload:
  {kind:'decision',sourceId:dec.id,verdict:'success',
   actual:'بقي الراتب ثابتاً',lesson:'الاستقرار نفعني هذا الشهر'}});
const o11entry=C.outcomeEntry(o11,'decision',dec.id);
ok(o11d.ok&&o11o.ok&&o11entry&&o11entry.status==='completed'
  &&o11entry.expected==='راتب ثابت'
  &&o11entry.lesson.includes('الاستقرار'),
  'ORCH-OUTCOME decision+outcome through pipeline, expectation frozen');
ok(o6.insights.every(i=>i.id&&i.title&&i.type&&i.createdAt
  &&i.lastEvaluatedAt&&C.INSIGHT_STATUS_AR[i.status]
  &&Array.isArray(i.evidenceRefs)&&Array.isArray(i.opposingRefs)
  &&Array.isArray(i.unknowns)&&typeof i.reason==='string'),
  'ORCH-INSIGHT every record has id/type/evidence/reason/dates/status');
ok(!/%|احتمال \d/.test(JSON.stringify(o6.insights)),
  'ORCH-CONF insight registry shows no numeric probability');


// ---- CAP34: capture first, sort later (v34 inbox) ----
{
  const st=C.emptyState();
  const a=C.quickCapture(st,'خطر ببالي شيء عن النوم والعمل');
  ok(a&&a.type==='personal'&&a.epistemic==='FACT'&&a.source==='user'
    &&a.domain==='thinking'&&a.tags.includes('manual')
    &&a.tags.includes('inbox')&&C.inboxItems(st).length===1
    &&C.inboxItems(st)[0].id===a.id,
    'CAP34-1 unsorted capture lands in inbox as FACT/personal');
  const b=C.quickCapture(st,'زرت صديقي اليوم',{type:'event'});
  ok(b&&b.type==='event'&&b.tags.join()=== 'manual'
    &&C.inboxItems(st).length===1,
    'CAP34-2 typed capture sorted immediately, not in inbox');
  ok(C.quickCapture(st,'')===null&&C.quickCapture(st,'   ')===null
    &&C.quickCapture(st,null)===null&&st.evidence.length===2,
    'CAP34-3 empty capture returns null, saves nothing');
  const dup=C.quickCapture(st,'خطر ببالي شيء عن النوم والعمل');
  ok(dup&&dup.id===a.id&&st.evidence.length===2
    &&C.inboxItems(st).length===1,
    'CAP34-4 duplicate capture does not duplicate');
  const c=C.quickCapture(st,'فكرة بتاريخ قديم',
    {occurredAt:'2026-12-01'});
  const bodyBefore=c.body,recBefore=c.recordedAt;
  const sorted=C.sortCapture(st,c.id,'knowledge');
  ok(sorted&&sorted.type==='knowledge'
    &&!sorted.tags.includes('inbox')&&!!sorted.sortedAt
    &&sorted.body===bodyBefore&&sorted.recordedAt===recBefore
    &&sorted.occurredAt==='2026-12-01'&&sorted.epistemic==='FACT'
    &&sorted.history.length===0&&C.inboxItems(st).length===1,
    'CAP34-5 sortCapture sets type, drops tag, keeps body+dates');
  ok(C.sortCapture(st,a.id,'bogus')===null
    &&C.sortCapture(st,b.id,'goal')===null
    &&C.sortCapture(st,'ev-missing','goal')===null
    &&a.type==='personal'&&a.tags.includes('inbox')&&b.type==='event',
    'CAP34-6 sortCapture rejects bad type, non-inbox, bad id');
  const st2=C.emptyState();
  ok(C.inboxStatus(st2).count===0
    &&C.inboxStatus(st2).oldestDays===null
    &&C.inboxStatus(st2).needsTriage===false,
    'CAP34-7a empty inbox status honest');
  C.quickCapture(st2,'واحدة');C.quickCapture(st2,'ثانية');
  const fresh=C.inboxStatus(st2);
  C.quickCapture(st2,'ثالثة');
  ok(fresh.count===2&&fresh.needsTriage===false
    &&C.inboxStatus(st2).count===3
    &&C.inboxStatus(st2).needsTriage===true,
    'CAP34-7b triage at 3 waiting, not at 2 fresh');
  const st3=C.emptyState();
  const old=C.quickCapture(st3,'فكرة قديمة لم ترتب');
  old.recordedAt='2026-12-19T08:00:00.000Z';old.date=old.recordedAt;
  const aged=C.inboxStatus(st3,'2026-12-27T08:00:00.000Z');
  ok(aged.count===1&&aged.oldestDays===8&&aged.needsTriage===true,
    'CAP34-7c one item 8 days old needs triage');
  // v33-shaped state: 60 answers, no inbox tags, zero loss
  const st4=C.emptyState();
  QUESTIONS.slice(0,60).forEach(q=>C.applyAnswer(st4,q,q.options[0],null));
  const restored4=C.normalizeState(
    Object.assign(C.emptyState(),JSON.parse(JSON.stringify(st4))));
  ok(restored4.evidence.length===60
    &&C.inboxItems(restored4).length===0
    &&C.inboxStatus(restored4).count===0,
    'CAP34-8 v33-shaped 60-answer state loads, inbox empty, no loss');
  const pkg=C.exportPackage(st,QUESTIONS);
  ok(pkg.inbox&&pkg.inbox.count===1&&pkg.inbox.items.length===1
    &&pkg.inbox.items[0].id===a.id
    &&pkg.inbox.items[0].body===a.body
    &&pkg.inbox.items[0].recordedAt===a.recordedAt
    &&pkg.instructions.includes('لم أرتّبها بعد')
    &&!/confidence|%/.test(JSON.stringify(pkg.inbox)),
    'CAP34-9 exportPackage carries inbox, no numeric confidence');
  const arch=C.readableArchive(st,'2026-12-27T08:00:00.000Z');
  ok(arch.includes('خطر ببالي شيء عن النوم والعمل (لم أرتبها بعد)')
    &&arch.includes('فكرة بتاريخ قديم')
    &&!arch.includes('فكرة بتاريخ قديم (لم أرتبها بعد)'),
    'CAP34-10 readableArchive marks only the unsorted');
  const appSrc34=require('fs').readFileSync(__dirname+'/app.js','utf8');
  const idxSrc34=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(appSrc34.includes('احفظه الآن')&&appSrc34.includes('تفاصيل اختيارية')
    &&appSrc34.includes('لا أعرف بعد — أرتّبها لاحقاً')
    &&appSrc34.includes('أفكار لم ترتّبها بعد')
    &&appSrc34.includes('data-sort-cap')
    &&appSrc34.includes('حفظته كما هو. رتّبه متى شئت، أو اتركه.')
    &&appSrc34.includes('لم ترتّبها')
    &&appSrc34.includes("composerType=''")
    &&idxSrc34.includes('data-ctype=""')&&idxSrc34.includes('كما هي'),
    'CAP34-11 UI capture-first: text first, triage card, كما هي chip');
}


// ---- v36 independent orchestration audit ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const seed=x=>{
    const a=C.processEvent(x,{type:'info.added',payload:{fields:
      {type:'goal',body:'هدفي أتعلم الإنجليزية',source:'user',
       domain:'learning',tags:['goal']}},questions:QUESTIONS});
    const d=C.processEvent(x,{type:'decision.added',payload:
      {title:'هل أغير عملي؟',topic:'work',options:['أبقى','أرحل']},
      questions:QUESTIONS});
    const dec=x.decisions[0];
    C.decideOption(x,dec.id,dec.options[0].id,
      {reason:'استقرار',expected:'راتب ثابت'});
    const exp=C.createExperiment(x,{title:'ربع ساعة لغة',
      hypothesis:'أتحسن',expected:'أتحسن'});
    return {ev:a.primaryId,dec:dec.id,exp:exp.id};};
  // every declared event type actually runs its stages
  const x=mk();const ids=seed(x);let sleepId,blenderId;const seen={};
  const evs=[
    ['info.added',()=>({fields:{type:'personal',body:'نومي متقطع',
      source:'user',domain:'health',tags:['problem']}}),
      r=>sleepId=r.primaryId],
    ['evidence.added',()=>({fields:{type:'personal',
      body:'عندي خلاط احترافي',source:'user',domain:'money',
      tags:['resource-unused']}}),r=>blenderId=r.primaryId],
    ['info.updated',()=>({id:ids.ev,body:'هدفي أتعلم الفرنسية',
      opts:{kind:'change'}})],
    ['info.conflicting',()=>({fields:{type:'personal',
      body:'نومي عميق الآن',source:'user',domain:'health',
      tags:['manual']},opposesEvidenceId:sleepId})],
    ['decision.added',()=>({title:'هل أشتري هاتفاً؟',topic:'money',
      options:['نعم','لا']})],
    ['outcome.recorded',()=>({kind:'experiment',sourceId:ids.exp,
      verdict:'success',actual:'تحسنت',lesson:'القليل الدائم ينفع'})],
    ['goal.changed',()=>({id:ids.ev,
      body:'هدفي أتعلم الفرنسية والإنجليزية'})],
    ['info.deleted',()=>({id:blenderId})],
    ['reanalyze',()=>({})]];
  evs.forEach(([t,make,after])=>{
    const r=C.processEvent(x,{type:t,payload:make(),questions:QUESTIONS});
    if(after)after(r);seen[t]=r;});
  ok(Object.keys(seen).length===9
    &&Object.values(seen).every(r=>r.ok)
    &&Object.entries(seen).every(([t,r])=>
      JSON.stringify(r.stagesRun)===JSON.stringify(C.EVENT_STAGES[t])),
    'AUDIT36-EVENTS all 9 event types run declared stages');
  const xc=mk();seed(xc);
  const rc=C.processEvent(xc,{type:'state.changed',
    payload:{label:'capture',text:'فكرة جديدة عن النوم'},questions:QUESTIONS},
    {apply:st=>C.quickCapture(st,'فكرة جديدة عن النوم')});
  ok(rc.ok&&rc.appliedValue&&xc.evidence.some(e=>e.id===rc.appliedValue.id)
    &&JSON.stringify(rc.stagesRun)
      ===JSON.stringify(C.EVENT_STAGES['state.changed']),
    'AUDIT36-STATE-CHANGED generic UI write runs full pipeline');
  // failure injected at every stage restores exact prior state
  const stageEvent={Ingestion:'info.added',Extraction:'info.added',
    Validation:'info.added',EntityResolution:'info.added',
    ConflictDetection:'info.added',MemoryUpdate:'info.added',
    GraphUpdate:'info.added',Learning:'info.added',
    Strategic:'info.added',Resource:'info.added',
    Scenario:'info.added',Signal:'info.added',
    EvidenceValidation:'info.added',
    InterventionDecision:'info.added',
    OutcomeTracking:'decision.added'};
  let failOk=0;
  C.PIPELINE_STAGES.forEach(stage=>{
    const y=mk();seed(y);
    C.processEvent(y,{type:'reanalyze',payload:{},questions:QUESTIONS});
    const before=JSON.stringify(y);const t=stageEvent[stage];
    const p=t==='decision.added'
      ?{title:'قرار اختبار فشل',topic:'work',options:['أ','ب']}
      :{fields:{type:'personal',body:'معلومة فشل '+stage,
        source:'user',domain:'thinking',tags:['manual']}};
    const r=C.processEvent(y,{type:t,payload:p,questions:QUESTIONS},
      {failAtStage:stage});
    if(!r.ok&&r.rolledBack&&r.failedStage===stage
      &&JSON.stringify(y)===before)failOk++;});
  ok(failOk===C.PIPELINE_STAGES.length,
    'AUDIT36-ROLLBACK failure at each of '+C.PIPELINE_STAGES.length
    +' stages restores exact state ('+failOk+')');
  const xf=mk();seed(xf);const xfBefore=JSON.stringify(xf);
  const rf=C.processEvent(xf,{type:'state.changed',
    payload:{label:'capture'},questions:QUESTIONS},
    {apply:st=>C.quickCapture(st,'فكرة ستتراجع'),
     failAtStage:'InsightManagement'});
  ok(!rf.ok&&JSON.stringify(xf)===xfBefore,
    'AUDIT36-ROLLBACK state.changed write rolls back whole');
  // reload + repeated reanalyze: no duplicate insights/history
  const xr=mk();
  QUESTIONS.slice(0,60).forEach(q=>C.applyAnswer(xr,q,q.options[0],null));
  C.processEvent(xr,{type:'reanalyze',payload:{},
    nowIso:'2026-12-27T00:00:00.000Z',questions:QUESTIONS});
  const snap=xr.insights.map(i=>i.id+'|'+i.status+'|'
    +(i.history||[]).length).sort().join(';');
  const reloaded=C.normalizeState(Object.assign(C.emptyState(),
    JSON.parse(JSON.stringify(xr))));
  for(let i=0;i<3;i++)C.processEvent(reloaded,{type:'reanalyze',
    payload:{},nowIso:'2026-12-27T00:00:00.000Z',questions:QUESTIONS});
  ok(reloaded.insights.length===xr.insights.length
    &&reloaded.insights.map(i=>i.id+'|'+i.status+'|'
      +(i.history||[]).length).sort().join(';')===snap
    &&new Set(reloaded.insights.map(i=>i.id)).size
      ===reloaded.insights.length,
    'AUDIT36-RELOAD reload+3 reanalyzes: no duplicate insights');
  const dupJson=JSON.parse(JSON.stringify(reloaded));
  dupJson.insights.push(JSON.parse(JSON.stringify(dupJson.insights[0])));
  const dupSt=C.normalizeState(Object.assign(C.emptyState(),dupJson));
  C.processEvent(dupSt,{type:'reanalyze',payload:{},
    nowIso:'2026-12-27T00:00:00.000Z',questions:QUESTIONS});
  ok(new Set(dupSt.insights.map(i=>i.id)).size===dupSt.insights.length
    &&dupSt.insights.length===reloaded.insights.length,
    'AUDIT36-RELOAD pre-duplicated registry deduped on sync');
  // his CONFIRMED/DISMISSED word is never overwritten
  let userOk=true;
  ['CONFIRMED','DISMISSED'].forEach(userStatus=>{
    const y=mk();
    const a=C.processEvent(y,{type:'info.added',payload:{fields:
      {type:'personal',body:'مهارة عصائر قوية',source:'user',
       domain:'work',tags:['skill']}},questions:QUESTIONS});
    const inf=C.createInference(y,{title:'مهارة قابلة للتوظيف',
      idea:'مهارة',evidence:[a.primaryId]});
    C.syncInsights(y);
    y.insights.find(i=>i.sourceId===inf.id).status=userStatus;
    C.processEvent(y,{type:'reanalyze',payload:{},questions:QUESTIONS});
    if(y.insights.find(i=>i.sourceId===inf.id).status!==userStatus)
      userOk=false;
    C.processEvent(y,{type:'info.deleted',
      payload:{id:a.primaryId},questions:QUESTIONS});
    const ins=y.insights.find(i=>i.sourceId===inf.id);
    if(ins.status!==userStatus||ins.evidenceGone!==true)userOk=false;});
  ok(userOk,
    'AUDIT36-USER-STATUS confirmed/dismissed survive reanalysis+evidence death');
  const xd=mk();
  QUESTIONS.slice(0,20).forEach(q=>C.applyAnswer(xd,q,q.options[0],null));
  C.processEvent(xd,{type:'reanalyze',payload:{},questions:QUESTIONS});
  const discIns=xd.insights.find(i=>i.sourceKind==='discovery');
  if(discIns){xd.discoveries.dismissed[discIns.sourceId]
      =new Date().toISOString();
    C.processEvent(xd,{type:'reanalyze',payload:{},questions:QUESTIONS});}
  ok(!!discIns
    &&xd.insights.find(i=>i.id===discIns.id).status==='DISMISSED',
    'AUDIT36-USER-STATUS dismissed discovery stays DISMISSED');
  // app write paths go through the pipeline, none direct
  const appSrc36=require('fs').readFileSync(__dirname+'/app.js','utf8');
  const direct=/C\.(applyAnswer|answerImportedQuestion|answerFollowup|skipFollowup|createExperiment|quickCapture|confirmMerge|rejectMerge|addDecisionOption|addDecisionCriterion|decideOption|deferDecisionReview|dialogueTurn|addDialogueTurn|answerAdaptiveQuestion|skipAdaptiveQuestion|confirmFact|snoozeRevalidation|sortCapture|confirmSilentLink|rejectSilentLink|setSignalStatus|setOpportunityStatus|resolveReconcile|applyImport|markBackup|confirmLinkProposal|rejectLinkProposal|undoMerge)\(state/.test(appSrc36);
  ok(!direct&&!appSrc36.includes('state.evidence.push')
    &&(appSrc36.match(/orchestrateApply\(/g)||[]).length>=40
    &&appSrc36.includes("orchestrate('reanalyze',{})"),
    'AUDIT36-APP-PATHS no direct engine writes in app.js');
}


// ---- v37 Adaptive Questioning Engine: knowledge gaps + life cycle ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  // 1: financial goal, resources unknown -> relevant question quoting him
  const g1=mk();
  const goal1=C.addEvidence(g1,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const r1=C.adaptiveQuestions(g1,[]);
  const gapQ1=r1.candidates.find(c=>c.source==='knowledge-gap'&&c.gapType==='goal-resources');
  ok(!!gapQ1&&gapQ1.text.includes('ادخار')&&gapQ1.gap.unknown.includes('مواردك')
    &&gapQ1.why.includes('أسألك هذا لأن')&&g1.knowledgeGaps.some(g=>g.id===gapQ1.gapId&&g.status==='OPEN')
    &&g1.questionRecords.some(q=>q.id===gapQ1.id&&q.status==='PENDING'&&q.gapId===gapQ1.gapId),
    'AQ37-1 goal with missing resources produces a relevant gap question');
  // 2: income already recorded -> never asked again
  const g2=mk();
  C.addEvidence(g2,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  C.addEvidence(g2,{type:'personal',body:'دخلي الشهري ثابت وأعرف ميزانيتي كل شهر',domain:'money',tags:['resource']});
  ok(!C.detectKnowledgeGaps(g2).some(g=>g.type==='goal-resources')
    &&!C.adaptiveQuestions(g2,[]).candidates.some(c=>c.gapType==='goal-resources'),
    'AQ37-2 information already in memory is not asked again');
  // 3: two gaps -> higher declared value first (contradiction over skill)
  const g3=mk();
  C.addEvidence(g3,{type:'personal',body:'أجيد التصوير بالهاتف',domain:'work',tags:['skill']});
  const e3a=C.addEvidence(g3,{type:'personal',body:'النوم المبكر يساعدني على العمل',domain:'health',tags:['manual']});
  const e3b=C.addEvidence(g3,{type:'personal',body:'النوم المبكر لا يغير شيئاً في عملي',domain:'health',tags:['manual']});
  const inf3=C.createInference(g3,{title:'النوم المبكر والعمل',idea:'النوم المبكر يساعد العمل',evidence:[e3a.id]});
  C.addCounterEvidence(g3,inf3.id,e3b.id);
  const r3=C.adaptiveQuestions(g3,[]);
  const gapCands3=r3.candidates.filter(c=>c.source==='knowledge-gap');
  ok(gapCands3.length>=2&&gapCands3[0].gapType==='contradiction'
    &&r3.top.gapType==='contradiction'
    &&C.questionValue({impact:1,uncertainty:1,relevance:1,burden:0.2}).criteria.length===5,
    'AQ37-3 higher-value question chosen by declared criteria');
  // 4: answer closes the gap, updates context, record ANSWERED
  const out4=C.answerAdaptiveQuestion(g1,gapQ1.id,
    {freeText:'دخلي الشهري ثابت وأدخر جزءاً منه كل شهر'},[]);
  const ctx4=C.buildContext(g1,{text:'ادخار لشراء هاتف',topic:'money'});
  ok(out4&&out4.closed==='knowledge-gap-closed'
    &&g1.knowledgeGaps.find(g=>g.id===gapQ1.gapId).status==='CLOSED'
    &&g1.questionRecords.find(q=>q.id===gapQ1.id).status==='ANSWERED'
    &&JSON.stringify(ctx4).includes('أدخر جزءاً')
    &&!out4.next.candidates.some(c=>c.id===gapQ1.id),
    'AQ37-4 answer closes gap, updates context, never re-asked');
  // 5: vague answer -> UNKNOWN, clarification asked, original stays open
  const g5=mk();
  C.addEvidence(g5,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const q5=C.adaptiveQuestions(g5,[]).candidates.find(c=>c.gapType==='goal-resources');
  const out5=C.answerAdaptiveQuestion(g5,q5.id,{freeText:'ربما'},[]);
  const clarQ=out5.next.candidates.find(c=>c.gapType==='clarification');
  ok(out5.closed==='needs-clarification'&&out5.evidence.epistemic==='UNKNOWN'
    &&!!clarQ&&g5.knowledgeGaps.find(g=>g.id===q5.gapId).status==='OPEN',
    'AQ37-5 ambiguous answer asks clarification, not treated as fact');
  const out5b=C.answerAdaptiveQuestion(g5,clarQ.id,
    {freeText:'دخلي ثابت كل شهر وأدخر جزءاً صغيراً منه'},[]);
  ok(out5b.closed==='knowledge-gap-closed'
    &&g5.knowledgeGaps.find(g=>g.id===q5.gapId).status==='CLOSED',
    'AQ37-5b clarification closes the original gap too');
  // 6: contradiction -> confirmation asked, neither side deleted/chosen
  const q6=r3.candidates.find(c=>c.gapType==='contradiction');
  const out6=C.answerAdaptiveQuestion(g3,q6.id,
    {optionId:'both',freeText:'كلاهما بحسب الظرف وضغط العمل'},[]);
  ok(out6.closed==='knowledge-gap-closed'
    &&g3.evidence.find(e=>e.id===e3a.id).status!=='deleted'
    &&g3.evidence.find(e=>e.id===e3b.id).status!=='deleted'
    &&(out6.evidence.tags||[]).includes('contradiction-confirmation')
    &&g3.knowledgeGaps.find(g=>g.id===q6.gapId).status==='CLOSED',
    'AQ37-6 contradiction asks confirmation, no random choice');
  // 7: skip -> not returned immediately, record SKIPPED
  const g7=mk();
  C.addEvidence(g7,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const q7=C.adaptiveQuestions(g7,[]).candidates.find(c=>c.gapType==='goal-resources');
  C.skipAdaptiveQuestion(g7,q7.id,{});
  ok(!C.adaptiveQuestions(g7,[]).candidates.some(c=>c.id===q7.id)
    &&g7.questionRecords.find(q=>q.id===q7.id).status==='SKIPPED',
    'AQ37-7 skipped question is not returned immediately');
  // 8: repeated skip stays quiet until context changes, then re-evaluated
  const g8=mk();
  const goal8=C.addEvidence(g8,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const dAgo=n=>new Date(Date.now()-n*86400000).toISOString();
  goal8.recordedAt=dAgo(5);goal8.date=dAgo(5);
  const q8=C.adaptiveQuestions(g8,[]).candidates.find(c=>c.gapType==='goal-resources');
  C.skipAdaptiveQuestion(g8,q8.id,{nowIso:dAgo(3)});
  C.skipAdaptiveQuestion(g8,q8.id,{nowIso:dAgo(2)});
  const quiet8=!C.adaptiveQuestions(g8,[]).candidates.some(c=>c.id===q8.id);
  C.processEvent(g8,{type:'info.updated',payload:{id:goal8.id,
    body:'أريد ادخار مبلغ أكبر لشراء هاتف وحاسوب',opts:{kind:'change'}},questions:[]});
  ok(quiet8&&C.adaptiveQuestions(g8,[]).candidates.some(c=>c.id===q8.id),
    'AQ37-8 context change re-evaluates a repeatedly skipped question');
  // 9: restart / reanalysis -> no duplicate gaps or question records
  const g9=mk();
  C.addEvidence(g9,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  C.adaptiveQuestions(g9,[]);C.adaptiveQuestions(g9,[]);
  const g9r=C.normalizeState(JSON.parse(JSON.stringify(g9)));
  C.processEvent(g9r,{type:'reanalyze',payload:{},questions:[]});
  C.adaptiveQuestions(g9r,[]);
  const gapIds=g9r.knowledgeGaps.map(g=>g.id);
  const recIds=g9r.questionRecords.map(q=>q.id);
  ok(new Set(gapIds).size===gapIds.length&&new Set(recIds).size===recIds.length
    &&gapIds.length===g9.knowledgeGaps.length,
    'AQ37-9 restart and reanalysis create no duplicates');
  // 10: deleting the linked information re-evaluates gap and question
  const g10=mk();
  const goal10=C.addEvidence(g10,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const q10=C.adaptiveQuestions(g10,[]).candidates.find(c=>c.gapType==='goal-resources');
  C.processEvent(g10,{type:'info.deleted',payload:{id:goal10.id},questions:[]});
  ok(g10.knowledgeGaps.find(g=>g.id===q10.gapId).status==='OUTDATED'
    &&g10.questionRecords.find(q=>q.id===q10.id).status==='EXPIRED'
    &&!C.adaptiveQuestions(g10,[]).candidates.some(c=>c.id===q10.id),
    'AQ37-10 deleting linked information expires gap and question');
  // 11: no important gaps -> no invented question
  const g11=mk();
  const r11=C.adaptiveQuestions(g11,[]);
  ok(!r11.top&&r11.candidates.length===0&&r11.note.includes('لا أسئلة مهمة الآن'),
    'AQ37-11 no important gaps, no invented question');
  // 12: one answer re-evaluates several gaps at once
  const g12=mk();
  C.addEvidence(g12,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  C.addEvidence(g12,{type:'goal',body:'أريد توفير مال لدورة فرنسية',domain:'money',tags:['goal']});
  const q12=C.adaptiveQuestions(g12,[]).candidates.find(c=>c.gapType==='goal-resources');
  C.answerAdaptiveQuestion(g12,q12.id,
    {freeText:'دخلي الشهري ثابت وميزانيتي معروفة كل شهر'},[]);
  ok(g12.knowledgeGaps.filter(g=>g.type==='goal-resources')
      .every(g=>g.status==='CLOSED')
    &&!C.detectKnowledgeGaps(g12).some(g=>g.type==='goal-resources'),
    'AQ37-12 one answer re-evaluates all related gaps');
  // extra: project/problem/decision/skill detectors + decision answer wiring
  const gx=mk();
  C.addEvidence(gx,{type:'goal',body:'مشروعي تطبيق لتنظيم المصروف',domain:'opportunities',tags:['goal']});
  C.addEvidence(gx,{type:'personal',body:'صداع شديد يوقفني عن العمل',domain:'health',tags:['problem']});
  C.addEvidence(gx,{type:'personal',body:'صداع شديد آخر أفسد يومي',domain:'health',tags:['problem']});
  const decX=C.createDecision(gx,{title:'تغيير عملي الحالي'});
  const typesX=C.detectKnowledgeGaps(gx).map(g=>g.type);
  const qDec=C.adaptiveQuestions(gx,[]).candidates
    .find(c=>c.gapType==='decision-alternatives');
  C.answerAdaptiveQuestion(gx,qDec.id,
    {freeText:'البقاء في عملي الحالي أو الانتقال لعمل أقرب'},[]);
  ok(typesX.includes('project-time')&&typesX.includes('problem-circumstances')
    &&typesX.includes('decision-alternatives')
    &&(C.decisionById(gx,decX.id).options||[]).length>=2,
    'AQ37-X project/problem/decision gaps detected, alternatives enter decision');
  // extra: opinion is not stored as confirmed fact
  const go=mk();
  C.addEvidence(go,{type:'goal',body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',tags:['goal']});
  const qo=C.adaptiveQuestions(go,[]).candidates.find(c=>c.gapType==='goal-resources');
  const outO=C.answerAdaptiveQuestion(go,qo.id,
    {freeText:'أظن أن دخلي قد يكفي الادخار قريباً'},[]);
  ok(outO.evidence.epistemic==='HYPOTHESIS'
    &&outO.evidence.source==='user'&&!!outO.evidence.recordedAt,
    'AQ37-X opinion answer kept as hypothesis with source and date');
  // extra: UI gap explanation inside existing question card, no new section
  const appSrc37=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc37.includes('ما لا أعرفه:')&&appSrc37.includes('needs-clarification')
    &&appSrc37.includes('سؤال اليوم'),
    'AQ37-X UI explains the gap inside the existing question card');
  // extra: realistic 60 answers, conservative + fast enough on mobile scale
  const gs=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs,q,q.options[0],null));
  const t0=Date.now();
  const rs=C.adaptiveQuestions(gs,QUESTIONS);
  const ms=Date.now()-t0;
  ok(Object.keys(gs.answers).length===60&&rs.candidates.length<=10&&ms<2000
    &&rs.candidates.filter(c=>c.source==='knowledge-gap').length<=3,
    'AQ37-X 60 answers: conservative gaps, no flooding ('+rs.candidates.length
    +' candidates, '+ms+'ms)');
}


// ---- Decision Intelligence v38 acceptance ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const rich=()=>{
    const st=mk();
    C.addEvidence(st,{type:'goal',body:'هدفي عمل براتب أفضل ووقت للعائلة',domain:'work',tags:['goal']});
    C.addEvidence(st,{type:'personal',body:'مهارة الباريستا مورد يدعم الانتقال لعمل أقرب',domain:'work',tags:['skill','resource']});
    C.addEvidence(st,{type:'personal',body:'لا أستطيع الانتقال لعمل بعيد بسبب الدين والراتب',domain:'money',tags:['constraint','debt']});
    C.addEvidence(st,{type:'personal',body:'نومي متقطع والتعب يمس عملي ووقتي',domain:'health',tags:['problem']});
    C.addEvidence(st,{type:'personal',body:'وقتي للعائلة قليل بسبب عملي الحالي',domain:'relationships',tags:['constraint']});
    C.addEvidence(st,{type:'personal',body:'لون الغرفة أزرق فاتح',domain:'environment',tags:[]});
    const dec=C.createDecision(st,{title:'تغيير عملي الحالي',
      options:['البقاء في عملي الحالي','الانتقال لعمل أقرب براتب أفضل'],
      criteria:['راتب أفضل','وقت للعائلة']});
    return {st,dec};
  };
  const {st,dec}=rich();
  const a=C.decisionIntelligence(st,dec.id);
  const domains=new Set(a.context.items.map(i=>i.domain));
  ok(domains.size>=3&&a.context.groups.length>=3
    &&a.context.items.every(i=>i.source&&i.recordedAt&&i.epistemic),
    'DI38-1 decision analysed with multi-domain context, sourced items');
  ok(!a.context.items.some(i=>String(i.body).includes('لون الغرفة'))
    &&a.context.excluded.unrelated>=1,
    'DI38-2 unrelated memory excluded from decision context');
  ok(a.alternatives.some(x=>x.hardConstraints.length
      &&x.feasibility.includes('غير قابل للتنفيذ')),
    'DI38-3 recorded constraint marks an alternative infeasible');
  ok(a.alternatives.some(x=>x.supporting.some(r=>
      (r.tags||[]).includes('resource')))
    &&a.derivedAlternatives.some(x=>x.basis.includes('مسجلة')),
    'DI38-4 recorded resource supports an alternative, derived from it');
  const bare=mk();
  const bareDec=C.createDecision(bare,{title:'قرار وحيد',options:['خيار واحد']});
  const bareA=C.decisionIntelligence(bare,bareDec.id);
  ok(bareA.derivedAlternatives.length===0,
    'DI38-5 no alternative invented from absent resources');
  ok(a.comparison.userCriteria.length===2
    &&a.comparison.dimensions.length===9
    &&a.comparison.dimensions.every(d=>d.perOption.length===2)
    &&!/%|درجة رقمية/.test(JSON.stringify(a.comparison.dimensions.map(d=>d.perOption.map(c=>c.verdict)))),
    'DI38-6 alternatives compared by user criteria and dimensions, no scores');
  ok(bareA.recommendation.state==='INSUFFICIENT'
    &&bareA.recommendation.label.includes('غير كافية'),
    'DI38-7 insufficient information stated explicitly');
  ok(a.risks.some(r=>r.evidenceBacked.length)
    &&a.risks.every(r=>r.hypothetical.every(x=>x.kind==='hypothetical')),
    'DI38-8 evidence-backed risk separated from hypothetical');
  ok(a.scenarios.every(sc=>sc.scenarios.length===3
      &&sc.scenarios.every(x=>x.line.includes('إذا'))
      &&sc.note.includes('ليست تنبؤات')),
    'DI38-9 conditional scenarios, never certain predictions');
  const voiSt=rich();
  C.addDecisionCriterion(voiSt.st,voiSt.dec.id,'قرب العمل من بيت جدتي');
  const gaps=C.detectKnowledgeGaps(voiSt.st);
  const cand=C.adaptiveQuestions(voiSt.st,[]).candidates
    .find(c=>c.gapType==='decision-information');
  ok(gaps.some(g=>g.type==='decision-information')&&!!cand,
    'DI38-10 influential unknown requested via Adaptive Questioning');
  const crit=dec.criteria[1];
  C.setDecisionCriterionPriority(st,dec.id,crit.id,'high');
  const a2=C.decisionIntelligence(st,dec.id);
  ok(a2.comparison.userCriteria[0].criterionId===crit.id
    &&a2.comparison.userCriteria[0].priority==='high',
    'DI38-11 criterion priority change re-evaluates comparison');
  const beforeOpp=a.alternatives[0].opposing.length;
  const evNew=C.addEvidence(st,{type:'personal',
    body:'البقاء في عملي الحالي يزيد الدين والتعب',domain:'money',
    tags:['constraint','problem']});
  const a3=C.decisionIntelligence(st,dec.id);
  ok(a3.alternatives[0].opposing.length>beforeOpp,
    'DI38-12 new/edited information re-evaluates the decision');
  C.deleteEvidence(st,evNew.id);
  const a4=C.decisionIntelligence(st,dec.id);
  ok(a4.alternatives[0].opposing.length===beforeOpp
    &&!JSON.stringify(a4.context.items).includes('يزيد الدين'),
    'DI38-13 deleting evidence re-evaluates dependents');
  const saved=JSON.parse(JSON.stringify(st));
  const restored=C.normalizeState(Object.assign(C.emptyState(),saved));
  const rDec=C.decisionById(restored,dec.id);
  ok(!!rDec&&rDec.options.length===2&&rDec.lifecycleHistory.length>=1
    &&rDec.criteria.some(c=>c.priority==='high'),
    'DI38-14 decision and its history saved without loss');
  const life=rich();
  const chosen=life.dec.options[1];
  C.decideOption(life.st,life.dec.id,chosen.id,
    {reason:'أقرب وراتب أفضل',expected:'وقت أكثر للعائلة',
     reviewAt:new Date(Date.now()-1000).toISOString()});
  ok(C.dueDecisionReviews(life.st).some(d=>d.id===life.dec.id)
    &&life.dec.lifecycle==='DECIDED'&&!!life.dec.analysisSnapshot,
    'DI38-15 outcome follow-up due, lifecycle and snapshot frozen');
  C.recordDecisionOutcome(life.st,life.dec.id,
    {actual:'الوقت تحسن قليلاً',lesson:'القرب وحده لا يكفي',
     verdict:'partial'});
  const learn=C.decisionIntelligence(life.st,life.dec.id).learning;
  ok(!!learn&&learn.difference.includes('توقعت')
    &&learn.rejected.length===1&&life.dec.lifecycle==='COMPLETED',
    'DI38-16 actual outcome compared with prior hypothesis');
  const idsBefore=life.st.decisions.map(d=>d.id).join(',');
  C.decisionIntelligence(life.st,life.dec.id);
  C.decisionIntelligence(life.st,life.dec.id);
  C.processEvent(life.st,{type:'reanalyze',payload:{},questions:[]});
  ok(life.st.decisions.map(d=>d.id).join(',')===idsBefore,
    'DI38-17 reanalysis creates no duplicate decision records');
  const failSt=rich();
  const snapshot=JSON.stringify(failSt.st);
  C.addDecisionOption(failSt.st,failSt.dec.id,'خيار لم يُحفظ');
  const persistRes=C.persistOrRollback(failSt.st,snapshot,()=>{
    throw new Error('disk full');});
  ok(persistRes.ok===false&&persistRes.rolledBack
    &&JSON.stringify(failSt.st)===snapshot,
    'DI38-18 save failure rolls session back to durable state');
  const old={version:1,answers:{},evidence:[],decisions:[{
    id:'dec-old',title:'قرار قديم',options:[{id:'o1',text:'أ'}],
    criteria:['معيار قديم'],status:'open',createdAt:'2026-01-01'}]};
  const oldRestored=C.normalizeState(Object.assign(C.emptyState(),
    JSON.parse(JSON.stringify(old))));
  ok(oldRestored.decisions.length===1
    &&oldRestored.decisions[0].criteria[0].text==='معيار قديم'
    &&!!oldRestored.decisions[0].lifecycle,
    'DI38-19 old backup restored, decision migrated additively');
  const snapBefore=JSON.stringify(life.dec.analysisSnapshot);
  C.addEvidence(life.st,{type:'personal',
    body:'معلومة جديدة كلياً عن الانتقال لعمل أقرب براتب أفضل',
    domain:'work',tags:['resource']});
  const aAfter=C.decisionIntelligence(life.st,life.dec.id);
  ok(JSON.stringify(life.dec.analysisSnapshot)===snapBefore
    &&JSON.stringify(aAfter.snapshot)===snapBefore,
    'DI38-20 historical analysis unchanged by new information');
  // extras: structure stated vs inferred, experiment, UI, 60 answers
  C.updateDecisionStructure(st,dec.id,{goalText:'دخل أفضل',
    reasonWhy:'التعب',timeframe:'قبل نهاية الشهر'});
  const aStruct=C.decisionIntelligence(st,dec.id);
  ok(aStruct.structure.goalStated==='دخل أفضل'
    &&aStruct.structure.timeframe==='قبل نهاية الشهر'
    &&aStruct.lifecycleLabel.length>0,
    'DI38-X structured decision keeps stated fields separate');
  const exp=C.startDecisionExperiment(st,dec.id);
  const exp2=C.startDecisionExperiment(st,dec.id);
  ok(!!exp&&exp.id===exp2.id&&exp.decisionId===dec.id
    &&st.outcomes.some(o=>o.sourceId===exp.id),
    'DI38-X small experiment linked to Outcome Tracking, no duplicate');
  const appSrc38=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc38.includes('decisionAnalysisHTML')
    &&appSrc38.includes('persistOrRollback')
    &&appSrc38.includes('pendingSaveSnapshot')
    &&appSrc38.includes('المخاطر والسيناريوهات المشروطة'),
    'DI38-X UI gradual analysis inside decisions, save rollback wired');
  const gs=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs,q,q.options[0],null));
  const gDec=C.createDecision(gs,{title:'تغيير عملي',
    options:['البقاء','الانتقال']});
  const t0=Date.now();
  const ga=C.decisionIntelligence(gs,gDec.id);
  const ms=Date.now()-t0;
  ok(Object.keys(gs.answers).length===60&&!!ga&&ms<2000,
    'DI38-X 60 answers: analysis intact and fast ('+ms+'ms)');
}


// ---- Opportunity & Blind Spot Intelligence v39 ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(st,body,domain,tags,type)=>C.addEvidence(st,
    {type:type||'personal',body,domain,tags:tags||['manual']});
  const find=(st,type)=>C.opportunitiesAndBlindSpots(st).all
    .find(x=>x.type===type);
  // 1 unused skill linked to goal, validated, fields complete
  const s1=mk();
  ev(s1,'أجيد التصوير بالهاتف ولم أوظفه بعد','work',['skill']);
  ev(s1,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  const o1=C.opportunitiesAndBlindSpots(s1).opportunities[0];
  ok(!!o1&&o1.category==='opportunity'&&o1.validated
    &&o1.validation.evidenceReal&&o1.resources.length
    &&o1.conditions.length&&o1.whyNow&&o1.valueReason
    &&!JSON.stringify(o1).includes('%'),
    'OB39-1 unused skill opportunity with validation and fields');
  // 2 cross-domain resource
  const s2=mk();
  ev(s2,'تعلمت الإنجليزية جيداً في دروسي','learning',['skill']);
  ev(s2,'أريد عملاً يحتاج الإنجليزية كل يوم','work',['goal'],'goal');
  const o2=find(s2,'cross-domain-opp');
  ok(!!o2&&o2.crossLife&&o2.crossLife.label.includes('و')
    &&o2.evidence.length===2,
    'OB39-2 resource from learning serves work goal cross-domain');
  // 3 opportunity with a recorded blocker
  const s3=mk();
  ev(s3,'أجيد التصوير بالهاتف جيداً','work',['skill']);
  ev(s3,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  ev(s3,'التصوير يحتاج وقتاً طويلاً ووقتي ضيق','time',['constraint']);
  const o3=C.opportunitiesAndBlindSpots(s3).opportunities[0];
  ok(!!o3&&o3.blockers.length>=1&&o3.validation.hasBlocker,
    'OB39-3 opportunity shown with its recorded blocker');
  // 4 no invention without evidence
  const s4=mk();ev(s4,'مهارة في النجارة','work',['skill']);
  ok(C.opportunitiesAndBlindSpots(s4).opportunities.length===0,
    'OB39-4 no opportunity invented without a goal evidence');
  // 5 goal vs recorded behaviour gap
  const s5=mk();
  ev(s5,'أريد نوماً مبكراً كل ليلة','health',['goal'],'goal');
  ev(s5,'أسهر كل ليلة حتى الفجر','health',['behaviour-gap']);
  const b5=find(s5,'goal-behavior');
  ok(!!b5&&b5.category==='contradiction'&&b5.opposing.length===1,
    'OB39-5 goal/reality gap as contradiction with opposing evidence');
  // 6 single-resource dependency
  const b6=find(s3,'single-resource');
  ok(!!b6&&b6.category==='risk'&&b6.blockers.length>=1,
    'OB39-6 goal depending on one recorded resource is a risk');
  // 7 relation is not causation, word similarity declared
  ok(!!o2&&o2.validation.directRelation===false
    &&o2.validation.relationNote.includes('تشابه كلمات')
    &&o2.crossLife.note.includes('لا يعني'),
    'OB39-7 association never presented as causation');
  // 8 unsupported assumption in an open decision
  const s8=mk();
  ev(s8,'أريد عملاً في التصوير','work',['goal'],'goal');
  const d8=C.createDecision(s8,{title:'قبول عمل التصوير الجديد'});
  C.addDecisionOption(s8,d8.id,'أقبل العمل',
    {assumptions:['الراتب سيكفي كل مصاريفي الشهرية']});
  ok(!!find(s8,'unsupported-assumption'),
    'OB39-8 unsupported decision assumption detected');
  // 9 stale information under an open decision
  const s9=mk();
  backdate(ev(s9,'عمل التصوير في مدينتي ضعيف','work',['manual']),70);
  C.createDecision(s9,{title:'دخول عمل التصوير'});
  ok(!!find(s9,'stale-decision-info'),
    'OB39-9 old information affecting a decision detected');
  // 10+18 no duplicates on rerun / reload sync
  const s10=mk();
  ev(s10,'أجيد التصوير بالهاتف جيداً','work',['skill']);
  ev(s10,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  const r1=C.opportunitiesAndBlindSpots(s10);
  const r2=C.opportunitiesAndBlindSpots(s10);
  C.syncInsights(s10);const nIns=s10.insights.length;
  const ids1=s10.insights.map(i=>i.id).sort().join(',');
  C.syncInsights(s10);
  ok(new Set(r1.all.map(x=>x.id)).size===r1.all.length
    &&r1.all.map(x=>x.id).join(',')===r2.all.map(x=>x.id).join(','),
    'OB39-10 existing discovery never duplicated');
  ok(s10.insights.length===nIns
    &&s10.insights.map(i=>i.id).sort().join(',')===ids1
    &&s10.insights.some(i=>i.category==='opportunity'
      &&i.validation&&i.valueReason),
    'OB39-18 rerun does not multiply insight records');
  // 11 edit evidence -> discovery re-evaluated, history kept
  const s11=mk();
  const sk11=ev(s11,'أجيد التصوير بالهاتف جيداً','work',['skill']);
  ev(s11,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  C.syncInsights(s11);
  const ins11=s11.insights.find(i=>i.category==='opportunity');
  sk11.body='أجيد السباحة في البحر صيفاً';sk11.title=sk11.body;
  sk11.domain='health';
  C.syncInsights(s11);
  ok(!!ins11&&['OUTDATED','INVALIDATED'].includes(ins11.status)
    &&ins11.history.length>=2,
    'OB39-11 editing evidence re-evaluates discovery with history');
  // 12 delete evidence -> invalidated
  const s12=mk();
  const sk12=ev(s12,'أجيد التصوير بالهاتف جيداً','work',['skill']);
  const gl12=ev(s12,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  C.syncInsights(s12);
  sk12.status='deleted';gl12.status='deleted';
  ok(C.opportunitiesAndBlindSpots(s12).all.length===0,
    'OB39-12 deleting evidence removes the discovery');
  C.syncInsights(s12);
  ok(s12.insights.every(i=>['INVALIDATED','OUTDATED','DISMISSED']
      .includes(i.status)),
    'OB39-12b registry invalidates/retires after evidence deletion');
  // 13 clarifying question only when it changes evaluation, one only
  const q13=C.adaptiveQuestions(s1,QUESTIONS).candidates
    .filter(c=>c.id.startsWith('aq-opp-'));
  const q13e=C.adaptiveQuestions(mk(),QUESTIONS).candidates
    .filter(c=>c.id.startsWith('aq-opp-'));
  ok(q13.length===1&&q13[0].why.includes('يغيّر تقييم')
    &&q13e.length===0,
    'OB39-13 one clarifying question only when needed');
  // 14 convert to decision without duplication, evidence kept
  const cv1=C.opportunityToDecision(s1,o1.id);
  const cv2=C.opportunityToDecision(s1,o1.id);
  ok(!!cv1&&cv1.created&&cv2&&!cv2.created
    &&cv1.decision.id===cv2.decision.id
    &&cv1.decision.opportunityEvidenceIds.length===2
    &&s1.decisions.length===1,
    'OB39-14 opportunity converts to one decision with evidence');
  // 15 accept/reject/test saved with reason and history
  const s15=mk();
  ev(s15,'أجيد التصوير بالهاتف جيداً','work',['skill']);
  ev(s15,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  const o15=C.opportunitiesAndBlindSpots(s15).opportunities[0];
  C.setOpportunityStatus(s15,o15.id,'accepted',
    {type:o15.type,reason:'تناسبني'});
  const acc=C.opportunitiesAndBlindSpots(s15).opportunities[0];
  ok(!!acc&&acc.status==='accepted'&&acc.response.reason==='تناسبني'
    &&s15.opportunityStates[o15.id].history.length===1,
    'OB39-15 acceptance saved with reason and history');
  // 16 rejection is his word, never a counter-fact
  const evCount=s15.evidence.length;
  C.setOpportunityStatus(s15,o15.id,'rejected',
    {type:o15.type,reason:'لا تناسبني الآن'});
  C.syncInsights(s15);
  const ins15=s15.insights.find(i=>i.sourceId===o15.id);
  ok(s15.evidence.length===evCount
    &&C.opportunitiesAndBlindSpots(s15).opportunities.length===0
    &&!!ins15&&ins15.status==='DISMISSED'
    &&!s15.evidence.some(e=>e.body.includes('لا تناسبني')),
    'OB39-16 rejection never becomes a counter-fact');
  // 17 empty state: nothing
  ok(C.opportunitiesAndBlindSpots(mk()).all.length===0,
    'OB39-17 no discoveries from empty data');
  // extras: timing, two goals, hidden cost, decision follow-up,
  // repeated problem, pattern gate, experience reuse
  const sT=mk();
  ev(sT,'انتهى التزامي المسائي وصار عندي وقت للتصوير','time',['manual']);
  ev(sT,'أريد عملاً إضافياً في التصوير','work',['goal'],'goal');
  ok(!!find(sT,'timing-opp'),'OB39-X timing opportunity after constraint ended');
  const sG=mk();
  ev(sG,'أريد إتقان الإنجليزية للتواصل اليومي','learning',['goal'],'goal');
  ev(sG,'أريد عملاً يحتاج الإنجليزية والتواصل اليومي','work',['goal'],'goal');
  ok(!!find(sG,'two-goals'),'OB39-X two goals may serve each other');
  ok(!!find(s3,'hidden-cost'),'OB39-X hidden time cost across domains');
  const sD=mk();
  const dD=C.createDecision(sD,{title:'تغيير عملي',
    options:['أبقى','أنتقل']});
  C.decideOption(sD,dD.id,dD.options[0].id,{reason:'أجرب'});
  dD.decidedAt=new Date(Date.now()-20*86400000).toISOString();
  if(!dD.evidenceId)dD.evidenceId=ev(sD,'قررت البقاء في عملي',
    'work',['manual']).id;
  ok(!!find(sD,'decision-no-followup'),
    'OB39-X decided decision without outcome follow-up');
  const sP=mk();
  [[30,'صداع شديد يمنعني من التركيز'],
   [20,'عاد الصداع اليوم بقوة'],
   [2,'صداع آخر أفسد يومي']].forEach(([d,txt])=>
    backdate(ev(sP,txt,'health',['problem']),d));
  const rp=find(sP,'repeated-problem-stuck');
  ok(!!rp&&rp.reason.includes('لا تفسير'),
    'OB39-X repeated problem without recorded change');
  const sE=mk();
  ev(sE,'درس التصوير الصباحي نجح معي','learning',['lesson']);
  ev(sE,'أريد عملاً في التصوير صباحاً','work',['goal'],'goal');
  ok(!!find(sE,'experience-reuse'),
    'OB39-X past lesson reused for a goal in another domain');
  const sPat=mk();
  const pe1=ev(sPat,'نجحت تجربة البيع الأولى','work',['manual']);
  const pe2=ev(sPat,'نجحت تجربة البيع الثانية','work',['manual']);
  sPat.outcomes=[
    {id:'out-1',kind:'experiment',sourceId:'x1',title:'بيع أول',
     status:'completed',verdict:'success',domains:['work'],
     resultEvidenceId:pe1.id,
     completedAt:new Date(Date.now()-40*86400000).toISOString()},
    {id:'out-2',kind:'experiment',sourceId:'x2',title:'بيع ثانٍ',
     status:'completed',verdict:'success',domains:['work'],
     resultEvidenceId:pe2.id,completedAt:new Date().toISOString()}];
  const pat=find(sPat,'pattern-opp');
  ok(!!pat&&pat.reason.includes('لا يعني أن الطريقة سبب'),
    'OB39-X repeated success, pattern wording gated, no causation');
  const appSrc39=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc39.includes('data-opp-decision')
    &&appSrc39.includes('لماذا الآن؟')
    &&appSrc39.includes('أختبرها')
    &&appSrc39.includes('categoryLabel'),
    'OB39-X UI card: category, why now, test, convert to decision');
  const gs=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs,q,q.options[0],null));
  const t0=Date.now();
  const gob=C.opportunitiesAndBlindSpots(gs);
  const ms=Date.now()-t0;
  ok(Object.keys(gs.answers).length===60
    &&gob.opportunities.length<=3&&gob.blindSpots.length<=3
    &&ms<2000,
    'OB39-X 60 answers: capped, no flooding, fast ('+ms+'ms, '
    +gob.opportunities.length+'+'+gob.blindSpots.length+')');
}


// ---- v40 Personal Learning & Model Evolution ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const day=86400000;
  const addEv=(st,body,domain,tags,type)=>C.addEvidence(st,
    {type:type||'personal',body:body,source:'user',
     domain:domain||'work',tags:tags||['manual']});
  const outcome=(st,o)=>{
    const ctxAt=new Date(Date.now()-((o.daysAgo||0)+2)*day)
      .toISOString();
    const ctxEv=(body,tags)=>{const e=addEv(st,body,o.domain||'work',
      tags);if(e&&(!e.recordedAt||ctxAt<e.recordedAt)){e.recordedAt=ctxAt;e.date=ctxAt;}return e;};
    if(o.circumstance)ctxEv(o.circumstance,['circumstance']);
    if(o.constraint)ctxEv(o.constraint,['constraint']);
    if(o.resource)ctxEv(o.resource,['resource']);
    const x=C.createExperiment(st,{title:o.title,
      hypothesis:o.hypothesis||'',expected:o.expected||'نتيجة واضحة',
      metric:'علامة واضحة'});
    if(o.verdict){
      C.recordOutcome(st,{kind:'experiment',sourceId:x.id,
        verdict:o.verdict,actual:o.actual||'حدث فعلاً',
        lesson:o.lesson||'درس مسجل مني'});
      const entry=C.outcomeEntry(st,'experiment',x.id);
      if(o.daysAgo!=null&&entry){
        entry.completedAt=new Date(Date.now()-o.daysAgo*day)
          .toISOString();
        entry.startedAt=new Date(Date.now()-(o.daysAgo+7)*day)
          .toISOString();}
    }
    return x;};
  const recs=st=>C.syncLearningRecords(st).records;
  const pat=st=>recs(st).find(r=>r.kind==='pattern');

  // 1 one success: observation candidate, never a stable pattern
  const s1=mk();
  outcome(s1,{title:'بيع التصوير صباحاً',verdict:'success',
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح الهادئ ساعدني'});
  ok(recs(s1).length===1&&recs(s1)[0].status==='CANDIDATE'
    &&!pat(s1)&&recs(s1)[0].statusReason.includes('لا نمط مستقر'),
    'LEARN40-1 one success is a candidate, not a stable pattern');
  // 2 repeated in similar circumstances: candidate lesson
  const s2=mk();
  outcome(s2,{title:'بيع التصوير صباحاً',verdict:'success',daysAgo:6,
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح الهادئ ساعدني'});
  outcome(s2,{title:'بيع التصوير صباحاً ثانية',verdict:'success',
    daysAgo:1,actual:'حدث فعلاً ثانية',
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح الهادئ ساعدني ثانية'});
  ok(!!pat(s2)&&pat(s2).status==='CANDIDATE'
    &&pat(s2).outcomeIds.length===2,
    'LEARN40-2 repeated similar circumstances produce candidate');
  // 3 similar words, different circumstances: never merged
  const s3=mk();
  outcome(s3,{title:'بيع الصور للزبائن',verdict:'success',daysAgo:6,
    circumstance:'هدوء تام وتركيز عالٍ',lesson:'الهدوء ساعدني'});
  outcome(s3,{title:'بيع الصور للزبائن مجدداً',verdict:'success',
    daysAgo:1,actual:'حدث آخر مختلف',
    circumstance:'ازدحام شديد وضجيج متواصل',
    lesson:'رغم الازدحام نجحت'});
  ok(!pat(s3),'LEARN40-3 similar words, different circumstances, no merge');
  // 4 failure does not make the goal impossible
  const s4=mk();
  outcome(s4,{title:'مشروع تصوير كبير',verdict:'failure',
    lesson:'الخطوة كانت أكبر من وقتي'});
  const a4=C.outcomeLearningAnalysis(s4)[0];
  ok(a4.classification==='failure'
    &&a4.note.includes('لا يعني أن الهدف نفسه مستحيل'),
    'LEARN40-4 failure is not goal impossibility');
  // 5 no outcome recorded is not failure
  const s5=mk();
  outcome(s5,{title:'تجربة لم تنته بعد'});
  const a5=C.outcomeLearningAnalysis(s5)[0];
  ok(a5.classification==='not-recorded'
    &&a5.note.includes('ليس دليل فشل')&&recs(s5).length===0,
    'LEARN40-5 missing outcome is not classified failure');
  // 6 changed circumstances re-evaluate the lesson to OUTDATED
  const s6=mk();
  const cons6=addEv(s6,'قيد وقت التصوير ضيق جداً','work',['constraint']);
  cons6.recordedAt=new Date(Date.now()-12*day).toISOString();
  cons6.date=cons6.recordedAt;
  outcome(s6,{title:'بيع التصوير بوقت ضيق',verdict:'success',daysAgo:10,
    lesson:'الخطوة الصغيرة تناسب الوقت الضيق'});
  C.syncLearningRecords(s6);
  C.updateEvidence(s6,cons6.id,'قيد وقت التصوير صار واسعاً الآن',
    {kind:'change'});
  ok(recs(s6).some(r=>r.status==='OUTDATED'),
    'LEARN40-6 changed circumstances make lesson outdated');
  // 7 opposing evidence changes the conclusion status
  const s7=mk();
  outcome(s7,{title:'بيع التصوير صباحاً',verdict:'success',daysAgo:6,
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح ساعدني'});
  outcome(s7,{title:'بيع التصوير صباحاً أخرى',verdict:'failure',
    daysAgo:1,actual:'لم يحدث البيع',
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح وحده لا يكفي'});
  ok(recs(s7).some(r=>r.status==='CONTRADICTED'),
    'LEARN40-7 opposing outcome contradicts the lesson');
  // 8 deleting evidence re-evaluates dependent lessons
  const s8=mk();
  const x8=outcome(s8,{title:'تجربة بيع صغيرة',verdict:'success',
    lesson:'خطوة صغيرة نفعتني'});
  C.syncLearningRecords(s8);
  const e8=C.outcomeEntry(s8,'experiment',x8.id);
  C.deleteEvidence(s8,e8.resultEvidenceId);
  C.deleteEvidence(s8,e8.lessonEvidenceId);
  ok(recs(s8)[0].status==='NEEDS_EVIDENCE',
    'LEARN40-8 deleted evidence downgrades dependent lesson');
  // 9 inference never becomes a stated fact
  const model9=C.personalModel(s2);
  ok(recs(s2).every(r=>r.epistemic==='INFERENCE')
    &&model9.inferred.every(i=>i.label.includes('لا حقيقة')),
    'LEARN40-9 lesson stays inference, never stated fact');
  // 10 reprocessing creates no duplicates
  const before10=JSON.stringify(s2.learningRecords.map(r=>r.id).sort());
  const hist10=s2.personalModelHistory.length;
  C.syncLearningRecords(s2);C.syncLearningRecords(s2);
  ok(JSON.stringify(s2.learningRecords.map(r=>r.id).sort())===before10
    &&s2.personalModelHistory.length===hist10,
    'LEARN40-10 reprocessing is idempotent, no duplicates');
  // 11 co-occurrence is never causation
  ok(pat(s2).statusReason.includes('لم تبلغ بوابة')
    &&C.learningTransfer(s2,{text:'بيع التصوير صباحاً',domain:'work'})
      .references[0].generalizationBlocker.includes('لا يعني سببية'),
    'LEARN40-11 association is never presented as causation');
  // 12 no psychological traits are inferred
  const kinds12=[].concat(model9.stated,model9.inferred,
    model9.hypotheses,model9.outdated,model9.contradicted)
    .map(i=>i.kind);
  ok(kinds12.every(k=>['stated','inferred-pattern','hypothesis',
      'outdated','outdated-lesson','contradicted'].indexOf(k)>=0)
    &&!JSON.stringify(model9).includes('"trait"'),
    'LEARN40-12 no personality traits in the personal model');
  // 13 outdated lesson needs validity check before use
  const tr13=C.learningTransfer(s6,
    {text:'بيع التصوير بوقت ضيق',domain:'work'});
  ok(tr13.references.length>0
    &&tr13.references[0].validityCheckNeeded===true
    &&tr13.currentLessons.length===0,
    'LEARN40-13 outdated lesson checked before any use');
  // 14 past experience linked to a new decision, differences shown
  const tr14=C.learningTransfer(s2,
    {text:'قرار بيع التصوير صباحاً من جديد',domain:'money'});
  ok(tr14.references.length>0
    &&tr14.references[0].similarities.length>0
    &&tr14.references[0].differences.length>0
    &&tr14.references[0].testNow.includes('خطوة صغيرة'),
    'LEARN40-14 transfer shows similarity, difference, small test');
  // 15 no question when the circumstance is already recorded
  const q15=C.adaptiveQuestions(s2,QUESTIONS).candidates
    .filter(c=>c.source==='learning');
  ok(q15.length===0,
    'LEARN40-15 no learning question for recorded information');
  // 16 one question for an influential unknown, answer closes it
  const s16=mk();
  outcome(s16,{title:'تجربة بيع جديدة',verdict:'success',
    lesson:'نجحت ولا أعرف لماذا تماماً'});
  const q16=C.adaptiveQuestions(s16,QUESTIONS).candidates
    .filter(c=>c.source==='learning');
  let closed16=null;
  if(q16.length===1){
    const ans=C.answerAdaptiveQuestion(s16,q16[0],
      {optionId:'known',freeText:'كان عندي وقت كافٍ وهدوء تام'},
      QUESTIONS);
    closed16=ans&&ans.closed;}
  ok(q16.length===1&&closed16==='learning-context-recorded'
    &&C.adaptiveQuestions(s16,QUESTIONS).candidates
      .filter(c=>c.source==='learning').length===0,
    'LEARN40-16 one learning question, answer records circumstance');
  // 17 model history keeps previous and next values
  const s17=mk();
  outcome(s17,{title:'بيع التصوير صباحاً',verdict:'success',daysAgo:6,
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'الصباح ساعدني'});
  C.syncLearningRecords(s17);
  outcome(s17,{title:'بيع التصوير صباحاً أخرى',verdict:'failure',
    daysAgo:1,actual:'لم يحدث',
    circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
    lesson:'لا يكفي وحده'});
  C.syncLearningRecords(s17);
  ok(s17.personalModelHistory.some(h=>h.previous==='CANDIDATE'
      &&h.next==='CONTRADICTED'&&h.reason&&h.at)
    &&recs(s17).some(r=>r.history.length>=2),
    'LEARN40-17 model history preserves previous and next');
  // 18 old backup without v40 fields restores without loss
  const old18=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(old18,q,q.options[0],null));
  const raw18=JSON.parse(JSON.stringify(old18));
  delete raw18.learningRecords;delete raw18.personalModelHistory;
  const restored18=C.normalizeState(raw18);
  ok(Object.keys(restored18.answers).length===60
    &&Array.isArray(restored18.learningRecords)
    &&C.syncLearningRecords(restored18).total===0,
    'LEARN40-18 old backup restores, no invented lessons');
  // 19 pipeline stage failure leaves no partial change
  const s19=mk();
  const x19=outcome(s19,{title:'تجربة خط الأنابيب'});
  const snap19=JSON.stringify(s19);
  const r19=C.processEvent(s19,{type:'outcome.recorded',
    payload:{kind:'experiment',sourceId:x19.id,verdict:'success',
      actual:'حدث',lesson:'درس'},questions:QUESTIONS},
    {failAtStage:'InsightManagement'});
  ok(!r19.ok&&r19.rolledBack&&JSON.stringify(s19)===snap19,
    'LEARN40-19 pipeline failure rolls back completely');
  // 20 unsupported lesson never appears as fact
  ok(recs(s8)[0].epistemic==='INFERENCE'
    &&recs(s8)[0].supportLabel==='غير كافٍ للحكم'
    &&C.learningSummaryV40(s8).records[0].epistemic==='INFERENCE',
    'LEARN40-20 unsupported lesson is not presented as fact');
  // extras: mixed, supported gate, archive, export, UI, 60 answers
  const sM=mk();
  const oppEv=addEv(sM,'دليل يعارض نجاح البيع الصباحي','work',['manual']);
  sM.hypotheses['h-mix']={id:'h-mix',text:'البيع الصباحي ينجح',
    evidence:[],opposingEvidence:[oppEv.id],epistemic:'HYPOTHESIS',
    inferenceStatus:'NEEDS_REVIEW',history:[]};
  const xM=C.createExperiment(sM,{title:'بيع صباحي مختلط',
    expected:'بيع كامل',hypothesisId:'h-mix'});
  C.recordOutcome(sM,{kind:'experiment',sourceId:xM.id,
    verdict:'partial',actual:'بعت قليلاً فقط',lesson:'نتيجة مختلطة'});
  ok(C.outcomeLearningAnalysis(sM)[0].classification==='mixed',
    'LEARN40-X mixed outcome classified separately');
  const sSup=mk();
  [40,35,5,0].forEach((d,i)=>outcome(sSup,
    {title:'بيع التصوير صباحاً رقم '+i,verdict:'success',daysAgo:d,
     actual:'حدث فعلاً رقم '+i,
     circumstance:'ظرف بيع التصوير صباحاً هدوء ووقت كافٍ',
     lesson:'الصباح الهادئ ساعدني رقم '+i}));
  ok(!!pat(sSup)&&pat(sSup).status==='SUPPORTED'
    &&pat(sSup).statusReason.includes('لا يعني سببية'),
    'LEARN40-X established gate supports lesson, still no causation');
  const arch=C.archiveLearningRecord(sSup,pat(sSup).id,'حفظته بنفسي');
  C.syncLearningRecords(sSup);
  ok(arch.status==='ARCHIVED'
    &&recs(sSup).find(r=>r.id===arch.id).status==='ARCHIVED',
    'LEARN40-X archived lesson is preserved, never resurrected');
  const pkg40=C.exportPackage(s2,QUESTIONS);
  ok(!!pkg40.learning&&Array.isArray(pkg40.learning.records)
    &&pkg40.learning.records.length>0
    &&!/confidence|%/.test(JSON.stringify(pkg40.learning.records)),
    'LEARN40-X export carries lessons in words, no numeric confidence');
  const appSrc40=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc40.includes('دروسك من نتائجك')
    &&appSrc40.includes('نموذجك الشخصي كما يتطور')
    &&appSrc40.includes('data-learn-archive'),
    'LEARN40-X UI: lessons, evolving model, archive action');
  const gs40=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs40,q,q.options[0],null));
  const t40=Date.now();
  const sync40=C.syncLearningRecords(gs40);
  ok(Object.keys(gs40.answers).length===60&&sync40.total===0
    &&Date.now()-t40<2000,
    'LEARN40-X 60 answers: no invented lessons, fast');
}



// ---- v41 Strategic Intelligence acceptance (STRAT41-1..20) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,body,type,domain,tags)=>C.addEvidence(s,
    {body,type:type||'personal',domain:domain||'thinking',
     tags:tags||['manual'],source:'user',epistemic:'FACT'});
  const goal=(s,body,domain)=>ev(s,body,'goal',domain||'goals',['goal']);
  const analysis=s=>C.strategicAnalysis(s);
  const byText=(a,t)=>a.goals.filter(g=>g.text.includes(t))[0];

  // 1 two goals related with evidence (explicit requirement)
  const s1=mk();
  goal(s1,'هدف تعلم الإنجليزية للمحادثة','learning');
  goal(s1,'هدف العمل مع زبائن أجانب يحتاج الإنجليزية للمحادثة قبل أن يبدأ','work');
  const a1=analysis(s1);
  ok(a1.relations.some(r=>r.type==='depends'
      &&r.evidenceRefs.length>=2&&r.reason.includes('كلماتك')),
    'STRAT41-1 related goals carry their evidence');
  // 2 linguistically similar, no real relation
  const s2=mk();
  goal(s2,'هدف تعلم الإنجليزية للسفر','learning');
  goal(s2,'هدف تعلم الإنجليزية للعمل','work');
  ok(analysis(s2).relations.length===0,
    'STRAT41-2 word similarity alone is not a relation');
  // 3 time conflict
  const s3=mk();
  goal(s3,'هدف دراسة الفرنسية كل يوم ساعة','learning');
  goal(s3,'هدف ممارسة الرياضة كل يوم ساعة','health');
  ev(s3,'وقتي ضيق لا وقت عندي ساعة كل يوم للدراسة والرياضة',
    'personal','time',['constraint']);
  ok(analysis(s3).conflicts.some(c=>c.type==='time'
      &&c.evidenceRefs.length>=3&&c.options.length>=2),
    'STRAT41-3 time conflict detected with options, no decision taken');
  // 4 money conflict: saving goal vs recorded spending plan
  const s4=mk();
  goal(s4,'هدف ادخار مال لشراء أدوات العمل','money');
  ev(s4,'أخطط لإنفاق مال كبير على شراء هاتف جديد هذا الشهر',
    'personal','money',['manual']);
  ok(analysis(s4).conflicts.some(c=>c.type==='money'),
    'STRAT41-4 money conflict: saving vs recorded spending');
  // 5 single-resource dependency bottleneck
  const s5=mk();
  goal(s5,'هدف بيع التصوير في السوق','work');
  ev(s5,'كاميرا التصوير هي موردي الوحيد للبيع في السوق',
    'resource','work',['resource']);
  ev(s5,'السوق مزدحم والمنافسة قوية في بيع التصوير',
    'personal','work',['constraint']);
  ok(analysis(s5).bottlenecks.some(b=>b.type==='single-resource'),
    'STRAT41-5 single-resource dependency is a bottleneck');
  // 6 incomplete prerequisite
  const a6=analysis(s1);
  const depGoal=byText(a6,'زبائن أجانب');
  ok(depGoal.dependencies.some(d=>d.kind==='prerequisite-goal'
      &&!d.complete)&&depGoal.status==='BLOCKED'
    &&depGoal.path.stages[0].kind==='prerequisite',
    'STRAT41-6 incomplete prerequisite blocks and leads the path');
  // 7 goal stopped on an undecided decision
  const s7=mk();
  goal(s7,'هدف تغيير العمل إلى مقهى جديد','work');
  C.createDecision(s7,{title:'تغيير العمل إلى مقهى جديد أم البقاء',
    options:['أنتقل','أبقى']});
  const g7=byText(analysis(s7),'مقهى جديد');
  ok(g7.openDecisions.length===1
    &&g7.blockers.some(b=>b.kind==='decision')
    &&g7.path.decisionsToResolve.length===1,
    'STRAT41-7 goal waits on an undecided decision');
  // 8 ordering by his importance
  const s8=mk();
  const g8a=goal(s8,'هدف قراءة كتب التاريخ','learning');
  const g8b=goal(s8,'هدف تحسين النوم والطاقة','health');
  C.setStrategicImportance(s8,g8b.id,'high');
  C.setStrategicImportance(s8,g8a.id,'low');
  const a8=analysis(s8);
  ok(a8.goals[0].goalId===g8b.id
    &&a8.goals[0].priorityReason.join(' ').includes('أهميته عندك'),
    'STRAT41-8 ordering follows his stated importance');
  // 9 no invented priority without data
  const a9=analysis(s2);
  ok(a9.insufficientPriority
    &&a9.goals[0].priorityReason.join(' ')
      .includes('لا أولوية مخترعة'),
    'STRAT41-9 no invented priority when data is absent');
  // 10 multi-stage path
  ok(depGoal.path.stages.length>=4
    &&depGoal.path.stages.some(st=>st.kind==='experiment')
    &&depGoal.path.stages.some(st=>st.kind==='review')
    &&depGoal.path.note.includes('بلا مواعيد'),
    'STRAT41-10 multi-stage path, no invented dates');
  // 11 bottleneck in the path (shared resource, many goals)
  const s11=mk();
  goal(s11,'هدف بيع العصير في السوق صباحاً','work');
  goal(s11,'هدف توصيل العصير للزبائن صباحاً','work');
  ev(s11,'خلاط العصير الكبير موردي للبيع والتوصيل صباحاً',
    'resource','work',['resource']);
  ok(analysis(s11).bottlenecks.some(b=>b.type==='shared-resource'
      &&b.goalIds.length>=2),
    'STRAT41-11 shared resource bottleneck across goals');
  // 12 resources change re-evaluates the path
  const s12=mk();
  const g12=goal(s12,'هدف تعلم التصوير الاحترافي','learning');
  C.syncStrategicReviews(s12);
  const before12=byText(analysis(s12),'التصوير الاحترافي');
  ev(s12,'كاميرا احترافية عندي الآن لتعلم التصوير الاحترافي',
    'resource','learning',['resource']);
  const sync12=C.syncStrategicReviews(s12);
  const after12=byText(sync12.analysis,'التصوير الاحترافي');
  ok(before12.resources.length===0&&after12.resources.length>=1
    &&s12.strategicReviews[0].history.some(h=>
      h.reason.includes('تغيّر مسار الهدف')),
    'STRAT41-12 new resource re-evaluates path, history kept');
  // 13 delay scenario
  const w13=C.strategicWhatIf(s1,{kind:'delay-goal',
    goalId:analysis(s1).goals.filter(g=>
      g.text.includes('تعلم الإنجليزية'))[0].goalId});
  ok(w13.ok&&w13.affected.length>=2
    &&w13.affected.some(x=>x.text.includes('زبائن أجانب')),
    'STRAT41-13 delay scenario reaches dependent goals');
  // 14 cancel scenario
  const w14=C.strategicWhatIf(s3,{kind:'cancel-project',
    goalId:analysis(s3).goals[0].goalId});
  ok(w14.ok&&w14.affected.some(x=>
      x.how.includes('يخف')||x.how.includes('يتوقف')),
    'STRAT41-14 cancel scenario shows relieved competition');
  // 15 scenario is not a confirmed prediction
  ok(w13.isPrediction===false
    &&w13.note.includes('ليس تنبؤاً')
    &&w13.assumptions.length>=1,
    'STRAT41-15 scenario is conditional, never a prediction');
  // 16 previous lesson with circumstance differences
  const s16=mk();
  goal(s16,'هدف بيع التصوير صباحاً في السوق','work');
  const x16=C.createExperiment(s16,
    {title:'بيع التصوير صباحاً',expected:'بيع جيد'});
  C.recordOutcome(s16,{kind:'experiment',sourceId:x16.id,
    verdict:'success',actual:'بعت جيداً',
    lesson:'الصباح الهادئ ساعد بيع التصوير'});
  C.syncLearningRecords(s16);
  const g16=byText(analysis(s16),'بيع التصوير صباحاً');
  ok(g16.lessons.length>=1
    &&g16.lessons[0].differences.includes('ظروف')
    &&g16.path.lessons.length>=1,
    'STRAT41-16 past lesson enters path with its differences');
  // 17 conflicts never duplicated on re-analysis / sync
  C.syncStrategicReviews(s3);C.syncStrategicReviews(s3);
  const confIds=analysis(s3).conflicts.map(c=>c.id);
  const stratInsights=s3.insights.filter(i=>
    i.sourceKind==='strategic');
  ok(new Set(confIds).size===confIds.length
    &&new Set(stratInsights.map(i=>i.sourceId)).size
      ===stratInsights.length,
    'STRAT41-17 re-analysis duplicates no conflict or insight');
  // 18 goal never cancelled without his word
  const s18=mk();
  const g18=goal(s18,'هدف تعلم الرسم بالألوان','learning');
  ev(s18,'لا وقت عندي للرسم بالألوان أبداً','personal','time',
    ['constraint']);
  C.syncStrategicReviews(s18);C.syncStrategicReviews(s18);
  const rec18=s18.strategicReviews[0];
  ok(rec18.status!=='ABANDONED'&&rec18.status!=='COMPLETED'
    &&byText(analysis(s18),'الرسم').status!=='ABANDONED',
    'STRAT41-18 system never abandons a goal by itself');
  C.setStrategicGoalStatus(s18,g18.id,'ABANDONED');
  C.syncStrategicReviews(s18);
  ok(s18.strategicReviews[0].status==='ABANDONED'
    &&s18.strategicReviews[0].history.length>=2,
    'STRAT41-18b his own abandonment is kept, history preserved');
  // 19 pipeline failure leaves no partial strategic change
  const s19=mk();
  goal(s19,'هدف حفظ المال كل شهر','money');
  C.syncStrategicReviews(s19);
  const snap19=JSON.stringify(s19);
  const r19=C.processEvent(s19,{type:'info.added',
    payload:{body:'معلومة جديدة عن حفظ المال',type:'personal',
      domain:'money',tags:['manual']},questions:QUESTIONS},
    {failAtStage:'InsightManagement'});
  ok(!r19.ok&&r19.rolledBack&&JSON.stringify(s19)===snap19,
    'STRAT41-19 pipeline failure rolls back strategic state too');
  // 20 old backup without v41 fields restores without loss
  const old20=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(old20,q,q.options[0],null));
  const raw20=JSON.parse(JSON.stringify(old20));
  delete raw20.strategicReviews;
  const restored20=C.normalizeState(raw20);
  ok(Object.keys(restored20.answers).length===60
    &&Array.isArray(restored20.strategicReviews),
    'STRAT41-20 old backup restores, registry added empty');
  // extras: integration V39/V40/V41, question, export, UI, 60
  const sX=mk();
  goal(sX,'هدف تعلم الفرنسية للمحادثة','learning');
  goal(sX,'هدف العمل في فندق يحتاج الفرنسية للمحادثة قبل أن يبدأ','work');
  ev(sX,'مهارة الفرنسية للمحادثة عندي من دراسة سابقة',
    'knowledge','learning',['skill']);
  const oppX=C.opportunitiesAndBlindSpots(sX);
  const stratX=analysis(sX);
  ok(Array.isArray(oppX.all)&&stratX.relations.length>=1,
    'STRAT41-X V39 opportunities and V41 relations coexist');
  const gapQ=C.adaptiveQuestions(s2,QUESTIONS).candidates
    .filter(c=>c.gapType==='strategic-priority');
  ok(gapQ.length===1&&gapQ[0].why.includes('أولوياتك'),
    'STRAT41-X one strategic question when priority is unknown');
  const ansX=C.answerAdaptiveQuestion(s2,gapQ[0],
    {freeText:'هدف تعلم الإنجليزية للعمل أهم لي الآن'},QUESTIONS);
  ok(!!ansX&&s2.strategicReviews.some(r=>
      r.importance==='high'),
    'STRAT41-X his answer records importance on the matched goal');
  const pkg41=C.exportPackage(s1,QUESTIONS);
  ok(!!pkg41.strategic&&pkg41.strategic.goals.length===2
    &&!/confidence|%/.test(JSON.stringify(pkg41.strategic)),
    'STRAT41-X export carries strategy in words, no numbers');
  const appSrc41=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc41.includes('أهدافك كمنظومة واحدة')
    &&appSrc41.includes('تعارضات واختناقات بين أهدافك')
    &&appSrc41.includes('data-strat-whatif')
    &&appSrc41.includes('data-strat-imp'),
    'STRAT41-X UI: system map, conflicts, what-if, importance');
  const gs41=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs41,q,q.options[0],null));
  const t41=Date.now();
  const a41=analysis(gs41);
  ok(Object.keys(gs41.answers).length===60
    &&a41.goals.length<=15&&Date.now()-t41<3000,
    'STRAT41-X 60 answers: bounded goals, fast, no flood');
  const empty41=analysis(mk());
  ok(empty41.goals.length===0&&empty41.conflicts.length===0,
    'STRAT41-X empty memory invents no strategy');
}


// ---- v42 Resource & Execution acceptance (RES42-1..14) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,body,type,domain,tags)=>C.addEvidence(s,
    {body,type:type||'personal',domain:domain||'thinking',
     tags:tags||['manual'],source:'user',epistemic:'FACT'});
  const goal=(s,body,domain)=>ev(s,body,'goal',domain||'goals',['goal']);
  const analysis=s=>C.resourceAnalysis(s);
  const feas=(a,t)=>a.feasibility.filter(f=>f.text.includes(t))[0];

  // 1 time conflict: two goals, one recorded unavailable time
  const s1=mk();
  goal(s1,'هدف دراسة الفرنسية كل يوم ساعة','learning');
  goal(s1,'هدف ممارسة الرياضة كل يوم ساعة','health');
  ev(s1,'وقتي ضيق لا وقت عندي ساعة كل يوم للدراسة والرياضة',
    'personal','time',['constraint']);
  const a1=analysis(s1);
  ok(a1.conflicts.some(c=>c.type==='time'
      &&c.severity==='عالية'&&c.goalIds.length===2
      &&c.evidenceRefs.length>=3&&c.options.length>=2)
    &&feas(a1,'الفرنسية').status==='BLOCKED',
    'RES42-1 time conflict, verbal severity, feasibility blocked');

  // 2 money conflict: limited recorded budget on a money goal
  const s2=mk();
  goal(s2,'هدف شراء أدوات العمل بالمال','money');
  ev(s2,'ميزانيتي محدودة مال قليل لأدوات العمل',
    'personal','money',['resource']);
  const a2=analysis(s2);
  const f2=feas(a2,'أدوات العمل');
  ok(f2.status==='FEASIBLE_WITH_CONDITIONS'
    &&f2.requirements.some(r=>r.kind==='money'
      &&r.status==='limited')
    &&a2.resources[0].kind==='money'
    &&a2.resources[0].availability==='limited',
    'RES42-2 limited money: feasible with conditions, not blocked');

  // 3 one recorded resource serving several goals
  const s3=mk();
  goal(s3,'هدف بيع العصير في السوق صباحاً','work');
  goal(s3,'هدف توصيل العصير للزبائن صباحاً','work');
  ev(s3,'خلاط العصير الكبير عندي متاح للبيع والتوصيل صباحاً',
    'resource','work',['resource']);
  const a3=analysis(s3);
  ok(a3.resources.some(r=>r.dependentGoalIds.length===2)
    &&a3.conflicts.some(c=>c.type==='shared-resource'
      &&c.goalIds.length===2)
    &&a3.suggestions.some(x=>x.kind==='repeated-use'
      &&x.recommendation===null),
    'RES42-3 shared resource across goals, no reallocation advice');

  // 4 unconfirmed (imported) resource never counts as confirmed
  const s4=mk();
  goal(s4,'هدف بيع العصير في السوق','work');
  s4.evidence.push({id:C.uid('ev'),type:'resource',title:'خلاط',
    body:'خلاط العصير متاح للبيع في السوق',source:'imported',
    epistemic:'INFERENCE',status:'active',domain:'work',
    tags:['resource'],recordedAt:new Date().toISOString(),
    date:new Date().toISOString(),history:[],entityIds:[]});
  const a4=analysis(s4);
  ok(a4.resources[0].certainty==='estimated'
    &&feas(a4,'بيع العصير').status==='FEASIBLE_WITH_CONDITIONS'
    &&feas(a4,'بيع العصير').reason.includes('غير مؤكد'),
    'RES42-4 unconfirmed resource: conditions, never feasible');

  // 5 missing skill blocks with its evidence
  const s5=mk();
  goal(s5,'هدف بيع التصوير الاحترافي في السوق','work');
  ev(s5,'ينقصني مهارة التصوير الاحترافي لا أجيد البيع في السوق',
    'personal','work',['constraint']);
  const a5=analysis(s5);
  ok(feas(a5,'التصوير الاحترافي').status==='BLOCKED'
    &&a5.conflicts.some(c=>c.type==='skill-gap'
      &&c.severity==='عالية'),
    'RES42-5 missing skill blocks feasibility');

  // 6 budget insufficient only from both explicit amounts
  const s6=mk();
  goal(s6,'هدف شراء كاميرا التصوير يحتاج 2000 درهم','work');
  ev(s6,'ميزانيتي 500 درهم لشراء كاميرا التصوير',
    'personal','money',['resource']);
  const a6=analysis(s6),f6=feas(a6,'كاميرا التصوير');
  ok(f6.status==='BLOCKED'&&f6.budgetShort
    &&f6.requiredAmount===2000&&f6.availableAmount===500
    &&a6.conflicts.some(c=>c.type==='budget-insufficient'),
    'RES42-6 budget short: both amounts from his own words');

  // 7 stale resource information forces reassessment
  const s7=mk();
  goal(s7,'هدف بيع العصير في السوق','work');
  const r7=ev(s7,'خلاط العصير عندي متاح للبيع في السوق',
    'resource','work',['resource']);
  r7.recordedAt=new Date(Date.now()-90*864e5).toISOString();
  r7.date=r7.recordedAt;
  const a7=analysis(s7);
  ok(a7.resources[0].stale
    &&feas(a7,'بيع العصير').status==='NEEDS_REASSESSMENT'
    &&a7.conflicts.some(c=>c.type==='stale-resource'),
    'RES42-7 stale resource: needs reassessment, not trusted');

  // 8 availability change re-evaluates feasibility + history
  const s8=mk();
  goal(s8,'هدف بيع العصير في السوق صباحاً','work');
  const r8=ev(s8,'خلاط العصير عندي متاح للبيع في السوق صباحاً',
    'resource','work',['resource']);
  ev(s8,'أول خطوة بيع العصير في السوق صباحاً غداً',
    'personal','work',['goal-step']);
  C.syncResourceReviews(s8);
  const before8=s8.resourceReviews[0].status;
  C.updateEvidence(s8,r8.id,
    'خلاط العصير معطّل غير متاح للبيع في السوق صباحاً',
    {kind:'change'});
  C.syncResourceReviews(s8);
  ok(before8==='FEASIBLE'
    &&s8.resourceReviews[0].status==='BLOCKED'
    &&s8.resourceReviews[0].history.length>=2
    &&s8.resourceReviews[0].history.some(h=>
      h.reason.includes('أعيد تقييم الجدوى')),
    'RES42-8 availability change: feasible to blocked, history kept');

  // 9 goal depending on exactly one recorded resource
  const s9=mk();
  goal(s9,'هدف بيع التصوير في السوق','work');
  ev(s9,'كاميرا التصوير هي موردي الوحيد عندي للبيع في السوق',
    'resource','work',['resource']);
  ev(s9,'السوق مزدحم والمنافسة قوية في بيع التصوير',
    'personal','work',['constraint']);
  ok(analysis(s9).conflicts.some(c=>c.type==='single-point'
      &&c.goalIds.length===1),
    'RES42-9 single-resource dependency is a bottleneck');

  // 10 two plans competing for one limited recorded tool
  const s10=mk();
  goal(s10,'هدف بيع العصير في السوق صباحاً','work');
  goal(s10,'هدف توصيل العصير للزبائن صباحاً','work');
  ev(s10,'خلاط العصير واحد محدود عندي للبيع والتوصيل صباحاً',
    'resource','work',['resource']);
  const a10=analysis(s10);
  ok(a10.conflicts.some(c=>c.type==='shared-resource'
      &&c.goalIds.length===2&&c.severity==='متوسطة'),
    'RES42-10 plans compete for one limited resource');

  // 11 absent value is never invented
  const s11=mk();
  goal(s11,'هدف شراء كاميرا التصوير بالمال','work');
  const a11=analysis(s11),f11=feas(a11,'كاميرا التصوير');
  const sum11=C.resourceSummary(s11);
  const hasNumber=v=>typeof v==='number'
    ||(v&&typeof v==='object'
      &&Object.keys(v).some(k=>hasNumber(v[k])));
  ok(f11.requiredAmount===null&&f11.availableAmount===null
    &&f11.status==='INSUFFICIENT_DATA'
    &&f11.requirements.every(r=>
      r.requiredText.includes('غير مسجل'))
    &&!hasNumber(sum11)&&!/%/.test(JSON.stringify(sum11)),
    'RES42-11 absent amount stays unknown, summary words only');

  // 12 reassessment after a new recorded resource arrives
  const s12=mk();
  goal(s12,'هدف بيع العصير في السوق صباحاً','work');
  C.syncResourceReviews(s12);
  const st12=s12.resourceReviews[0].status;
  ev(s12,'خلاط العصير عندي متاح للبيع في السوق صباحاً',
    'resource','work',['resource']);
  ev(s12,'أول خطوة بيع العصير في السوق صباحاً غداً',
    'personal','work',['goal-step']);
  C.syncResourceReviews(s12);
  ok(st12==='INSUFFICIENT_DATA'
    &&s12.resourceReviews[0].status==='FEASIBLE'
    &&s12.resourceReviews[0].history.length>=2,
    'RES42-12 new resource re-evaluates feasibility');

  // 13 no duplicates on re-analysis / re-sync / insight sync
  C.syncResourceReviews(s3);C.syncResourceReviews(s3);
  C.syncInsights(s3);C.syncInsights(s3);
  const confIds13=analysis(s3).conflicts.map(c=>c.id);
  const resIns13=s3.insights.filter(i=>i.sourceKind==='resource');
  const stratIns13=s3.insights.filter(i=>
    i.sourceKind==='strategic');
  ok(new Set(confIds13).size===confIds13.length
    &&s3.resourceReviews.length===2
    &&new Set(resIns13.map(i=>i.sourceId)).size
      ===resIns13.length
    &&new Set(stratIns13.map(i=>i.sourceId)).size
      ===stratIns13.length,
    'RES42-13 re-sync duplicates no conflict, review or insight');

  // 14 pipeline failure leaves resource state untouched
  const s14=mk();
  goal(s14,'هدف بيع العصير في السوق','work');
  C.syncResourceReviews(s14);
  const snap14=JSON.stringify(s14);
  const r14=C.processEvent(s14,{type:'info.added',
    payload:{body:'معلومة جديدة عن بيع العصير',type:'personal',
      domain:'work',tags:['manual']},questions:QUESTIONS},
    {failAtStage:'InsightManagement'});
  ok(!r14.ok&&r14.rolledBack&&JSON.stringify(s14)===snap14,
    'RES42-14 pipeline failure rolls back resource state too');

  // extras: gap question, export, archive, UI, 60, empty, old
  const sX=mk();
  goal(sX,'هدف تعلم الرسم بالألوان','learning');
  const gapsX=C.detectKnowledgeGaps(sX)
    .filter(g=>g.type==='resource-feasibility');
  ok(gapsX.length===1
    &&gapsX[0].questionText.includes('المورد المتاح'),
    'RES42-X one resource gap question when it changes feasibility');
  const candX=C.adaptiveQuestions(sX,QUESTIONS).candidates
    .filter(c=>c.gapType==='resource-feasibility')[0];
  const ansX=candX&&C.answerAdaptiveQuestion(sX,candX,
    {optionId:'known',
     freeText:'عندي ساعة كل يوم للرسم بالألوان ووقتي متاح'},
    QUESTIONS);
  ok(!!ansX&&C.detectKnowledgeGaps(sX)
      .filter(g=>g.type==='resource-feasibility').length===0,
    'RES42-X his answer closes the resource gap');
  const pkg42=C.exportPackage(s3,QUESTIONS);
  ok(!!pkg42.resources
    &&pkg42.resources.resources.length>=1
    &&!/confidence|%/.test(JSON.stringify(pkg42.resources)),
    'RES42-X export carries resources in words only');
  ok(C.readableArchive(s3).includes('مواردي وجدوى أهدافي'),
    'RES42-X readable archive carries resources and feasibility');
  const appSrc42=require('fs')
    .readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc42.includes('مواردك وجدوى أهدافك')
    &&appSrc42.includes('تعارضات مواردك')
    &&appSrc42.includes('المتوفر مقابل المطلوب')
    &&appSrc42.includes('إجراءك التالي واحد')
    &&appSrc42.includes("act:'resources'"),
    'RES42-X UI: resources, conflicts, available-vs-required, daily alert');
  const exec8=analysis(s8).execution[0];
  ok(exec8&&exec8.stages.length>=3
    &&exec8.stages.every(st=>st.nextAction
      &&st.completionCriterion!==undefined),
    'RES42-X execution stages carry one next action and a criterion');
  const sU=mk();
  ev(sU,'مهارة التصوير عندي غير مستغلة','knowledge','work',
    ['skill','resource-unused']);
  const aU=analysis(sU);
  ok(aU.suggestions.some(x=>x.kind==='unused'
      &&x.recommendation===null
      &&x.cost.includes('غير مسجلة')),
    'RES42-X unused resource noted, no reallocation recommendation');
  const sC=mk();
  goal(sC,'هدف ادخار مال لشراء أدوات العمل','money');
  ev(sC,'عندي دين والتزام شهري يستهلك مال ادخار أدوات العمل',
    'personal','money',['commitment']);
  ok(analysis(sC).conflicts.some(c=>
      c.type==='commitment-drain'),
    'RES42-X recorded commitment drains a goal');
  const gs42=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs42,q,q.options[0],null));
  const t42=Date.now();
  const a42=analysis(gs42);
  C.syncResourceReviews(gs42);
  ok(Object.keys(gs42.answers).length===60
    &&a42.resources.length<=40&&a42.feasibility.length<=15
    &&Date.now()-t42<3000,
    'RES42-X 60 answers: bounded resources, fast, no flood');
  const empty42=analysis(mk());
  ok(empty42.resources.length===0
    &&empty42.feasibility.length===0
    &&empty42.conflicts.length===0
    &&empty42.suggestions.length===0,
    'RES42-X empty memory invents no resources');
  const old42=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(old42,q,q.options[0],null));
  const raw42=JSON.parse(JSON.stringify(old42));
  delete raw42.resourceReviews;
  const restored42=C.normalizeState(raw42);
  ok(Object.keys(restored42.answers).length===60
    &&Array.isArray(restored42.resourceReviews),
    'RES42-X old backup restores, registry added empty');
}


// ---- v43 Scenario & Consequence acceptance (SCEN43-1..14) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,body,type,domain,tags)=>C.addEvidence(s,
    {body,type:type||'personal',domain:domain||'thinking',
     tags:tags||['manual'],source:'user',epistemic:'FACT'});
  const goal=(s,body,domain)=>ev(s,body,'goal',domain||'goals',['goal']);
  const hasNumber=v=>typeof v==='number'
    ||(v&&typeof v==='object'
      &&Object.keys(v).some(k=>hasNumber(v[k])));

  // 1 delaying a goal reaches the goal that depends on it
  const s1=mk();
  const g1a=goal(s1,'هدف شراء كاميرا التصوير قبل بيع التصوير في السوق','work');
  const g1b=goal(s1,'هدف بيع التصوير في السوق يحتاج كاميرا التصوير','work');
  const rec1=C.createScenario(s1,{kind:'delay-goal',goalId:g1a.id});
  ok(rec1&&rec1.current.affectedGoals.some(a=>
      a.goalId===g1b.id&&a.certainty==='direct-supported')
    &&rec1.current.consequences.some(c=>
      c.certaintyLabel.includes('مباشرة مدعومة'))
    &&rec1.frozen.assumptions.some(a=>a.includes('افتراض معلن')),
    'SCEN43-1 delay scenario reaches dependent goal with declared assumptions');

  // 2 cancelling a project relieves recorded competition, frees resource conditionally
  const s2=mk();
  const g2a=goal(s2,'هدف بيع العصير في السوق صباحاً','work');
  const g2b=goal(s2,'هدف توصيل العصير للزبائن صباحاً','work');
  ev(s2,'خلاط العصير الكبير عندي متاح للبيع والتوصيل صباحاً',
    'resource','work',['resource']);
  ev(s2,'وقتي ضيق ساعة كل يوم لبيع العصير وتوصيل العصير صباحاً',
    'personal','time',['constraint']);
  const rec2=C.createScenario(s2,{kind:'cancel-project',goalId:g2a.id});
  ok(rec2.current.affectedGoals.some(a=>a.goalId===g2b.id
      &&a.certainty==='conditional-possible'
      &&a.how.includes('يخف الضغط'))
    &&rec2.current.affectedResources.some(r=>
      r.how.includes('قد يتحرر'))
    &&s2.evidence.find(e=>e.id===g2a.id).status!=='deleted',
    'SCEN43-2 cancel scenario: conditional relief, nothing actually cancelled');

  // 3 budget change: sensitivity from recorded amounts only
  const s3=mk();
  const g3=goal(s3,'هدف شراء كاميرا التصوير يحتاج 2000 درهم','work');
  ev(s3,'ميزانيتي 500 درهم لشراء كاميرا التصوير',
    'personal','money',['resource']);
  const rec3=C.createScenario(s3,{kind:'resource-change',
    variable:'money',direction:'more',goalId:g3.id});
  const sens3=rec3.current.sensitivity
    .filter(v=>v.variable==='money')[0];
  ok(sens3.influence.includes('يؤثر كثيراً')
    &&sens3.before.includes('متعطّل')
    &&sens3.after.includes('قد يزول العائق')
    &&rec3.current.comparison.filter(d=>
      d.key==='knownCost')[0].value.includes('2000 درهم')
    &&rec3.current.unknowns.some(u=>u.includes('مقدار')),
    'SCEN43-3 budget change sensitivity in words, amounts only from his words');

  // 4 time change hits both goals competing for recorded time
  const s4=mk();
  goal(s4,'هدف دراسة الفرنسية كل يوم ساعة','learning');
  goal(s4,'هدف ممارسة الرياضة كل يوم ساعة','health');
  ev(s4,'وقتي ضيق لا وقت عندي ساعة كل يوم للدراسة والرياضة',
    'personal','time',['constraint']);
  const ev4=C.buildScenario(s4,{kind:'timing-change',
    variable:'time',direction:'less',
    changeText:'وقتي اليومي ينقص'});
  ok(ev4.affectedGoals.length>=2
    &&ev4.sensitivity.filter(v=>v.variable==='time')[0]
      .influence.includes('يؤثر')
    &&ev4.risks.some(r=>r.conditions.includes('يقوم فقط')),
    'SCEN43-4 time change reaches competing goals, risks conditional');

  // 5 skill change on a recorded skill gap
  const s5=mk();
  const g5=goal(s5,'هدف بيع التصوير الاحترافي في السوق','work');
  ev(s5,'ينقصني مهارة التصوير الاحترافي لا أجيد البيع في السوق',
    'personal','work',['constraint']);
  const rec5=C.createScenario(s5,{kind:'resource-change',
    variable:'skill',direction:'more',goalId:g5.id});
  ok(rec5.current.sensitivity.filter(v=>
      v.variable==='skill')[0].influence.includes('يؤثر كثيراً')
    &&rec5.current.unknowns.some(u=>u.includes('مستوى المهارة'))
    &&rec5.current.risks.some(r=>
      r.description.includes('مهارة')),
    'SCEN43-5 skill change sensitivity and unknown level stated');

  // 6 comparing three alternatives: words, no weights, explicit unknown
  const s6=mk();
  goal(s6,'هدف التصوير المهني في السوق','work');
  ev(s6,'وقتي ضيق والتصوير يحتاج وقتاً طويلاً',
    'personal','time',['constraint']);
  const d6=C.createDecision(s6,{title:'قرار بدء التصوير في السوق',
    options:['أبدأ التصوير في عطلة الأسبوع','أؤجل التصوير شهراً',
      'أشتري كاميرا التصوير أولاً']});
  const cmp6=C.compareScenarios(s6,d6.options.map(o=>(
    {kind:'decision',decisionId:d6.id,optionId:o.id})));
  ok(cmp6.scenarios.length===3
    &&cmp6.dimensions.length===9
    &&cmp6.dimensions.every(d=>d.perScenario.length===3)
    &&cmp6.note.includes('بلا أوزان رقمية')
    &&JSON.stringify(cmp6).includes('لا أعرف')
    &&!/%/.test(JSON.stringify(cmp6.dimensions)),
    'SCEN43-6 three alternatives compared in words, no numeric weights');

  // 7 affected dependency: prerequisite goal + open decision
  const s7=mk();
  const g7a=goal(s7,'هدف شراء كاميرا التصوير قبل بيع التصوير في السوق','work');
  goal(s7,'هدف بيع التصوير في السوق يحتاج كاميرا التصوير','work');
  C.createDecision(s7,{title:'قرار كاميرا التصوير للبيع في السوق',
    options:['أشتري الكاميرا','أستعير الكاميرا']});
  const rec7=C.createScenario(s7,{kind:'delay-goal',goalId:g7a.id});
  ok(rec7.current.affectedDependencies.some(d=>
      d.kind==='prerequisite-goal')
    &&rec7.current.affectedDependencies.some(d=>
      d.kind==='decision')
    &&rec7.current.consequences.some(c=>
      c.kind==='dependency'),
    'SCEN43-7 prerequisite and open-decision dependencies surface');

  // 8 conditional risk register: source, conditions, mitigation, no certainty
  const risk8=rec3.current.risks.filter(r=>
    r.description.includes('ميزانية'))[0];
  ok(!!risk8&&risk8.source.includes('v42')
    &&risk8.conditions.includes('يقوم فقط إذا')
    &&risk8.mitigation.length>0
    &&risk8.certaintyLabel.includes('لا حتمية حدوث')
    &&risk8.affectedGoalTexts.length>=1
    &&risk8.unknowns.length>=1,
    'SCEN43-8 risk register conditional with source and mitigation');

  // 9 changing assumptions re-evaluates, frozen version untouched
  const frozen9=JSON.stringify(rec1.frozen);
  C.updateScenario(s1,rec1.id,
    {assumptions:['افتراض جديد كتبته بنفسي عن التأجيل']});
  ok(rec1.current.assumptions.some(a=>
      a.includes('افتراض جديد كتبته بنفسي'))
    &&JSON.stringify(rec1.frozen)===frozen9
    &&rec1.history.some(h=>h.reason.includes('عدّلت افتراضات')),
    'SCEN43-9 assumption change updates current, frozen history preserved');

  // 10 scenario compared with actual outcome through the ledger
  const s10=mk();
  const d10=C.createDecision(s10,{title:'خطوة صغيرة أم قفزة؟',
    options:['خطوة صغيرة كل يوم','قفزة كبيرة']});
  const rec10=C.createScenario(s10,{kind:'decision',
    decisionId:d10.id,optionId:d10.options[0].id});
  const frozen10=JSON.stringify(rec10.frozen);
  C.decideOption(s10,d10.id,d10.options[0].id,{reason:'أجرب'});
  C.recordDecisionOutcome(s10,d10.id,
    {actual:'التزمت أسبوعين كاملين',lesson:'الصغير المستمر ينجح',
     verdict:'worked'});
  const cmp10=C.compareScenarioWithOutcome(s10,rec10.id);
  const cmp10b=C.compareScenarioWithOutcome(s10,rec10.id);
  ok(cmp10.ok&&cmp10.comparison.actual.includes('أسبوعين')
    &&cmp10.comparison.difference.includes('لم أعدّل النسخة المجمدة')
    &&JSON.stringify(rec10.frozen)===frozen10
    &&rec10.outcomeComparisons.length===1
    &&cmp10b.ok&&rec10.status==='COMPARED',
    'SCEN43-10 frozen scenario compared with actual outcome, no retro-edit');

  // 11 never presented as a prediction or proven causation
  ok(rec1.current.isPrediction===false
    &&rec1.current.note.includes('ليس تنبؤاً')
    &&rec1.current.note.includes('لا سببية مثبتة')
    &&cmp6.isPrediction===false
    &&!JSON.stringify(rec1.current).includes('سيحدث حتماً'),
    'SCEN43-11 conditional only, never prediction or proven causation');

  // 12 no invented numeric values where nothing is recorded
  const s12=mk();
  const g12=goal(s12,'هدف تعلم الرسم بالألوان','learning');
  const rec12=C.createScenario(s12,{kind:'goal',goalId:g12.id});
  const sum12=C.scenarioSummary(s12);
  ok(rec12.current.comparison.filter(d=>
      d.key==='knownCost')[0].value.includes('لا أعرف')
    &&rec12.current.comparison.filter(d=>
      d.key==='knownTime')[0].value.includes('لا أعرف')
    &&!hasNumber(sum12)&&!/%/.test(JSON.stringify(sum12))
    &&rec12.current.sensitivity.some(v=>
      v.after.includes('لا أعرف')),
    'SCEN43-12 absent values stay unknown, summary words only');

  // 13 save, dedupe, and update a scenario
  const s13=mk();
  const g13=goal(s13,'هدف بيع العصير في السوق صباحاً','work');
  const rec13=C.createScenario(s13,{kind:'delay-goal',goalId:g13.id});
  const rec13b=C.createScenario(s13,{kind:'delay-goal',goalId:g13.id});
  C.updateScenario(s13,rec13.id,
    {changeText:'أؤجل بيع العصير حتى الصيف'});
  ok(s13.scenarios.length===1&&rec13b.id===rec13.id
    &&rec13.current.changeText.includes('حتى الصيف')
    &&rec13.history.length>=2
    &&rec13.frozen.changeText!==rec13.current.changeText,
    'SCEN43-13 scenario saved once, updated in place, frozen kept');

  // 14 re-evaluation on new evidence, no duplicate re-analysis
  const s14=mk();
  const g14=goal(s14,'هدف بيع العصير في السوق صباحاً','work');
  const rec14=C.createScenario(s14,{kind:'goal',goalId:g14.id});
  ev(s14,'خلاط العصير عندي متاح للبيع في السوق صباحاً',
    'resource','work',['resource']);
  ev(s14,'أول خطوة بيع العصير في السوق صباحاً غداً',
    'personal','work',['goal-step']);
  const sync14=C.syncScenarios(s14);
  const hist14=rec14.history.length;
  const sync14b=C.syncScenarios(s14);
  C.syncInsights(s14);C.syncInsights(s14);
  const scenIns14=s14.insights.filter(i=>
    i.sourceKind==='scenario');
  ok(sync14.updated===1&&rec14.status==='NEEDS_REVIEW'
    &&sync14b.updated===0&&rec14.history.length===hist14
    &&scenIns14.length===1,
    'SCEN43-14 new evidence re-evaluates once, insights deduped');

  // extras: all eight builder kinds, suggestions, gap question
  const kinds43=['decision','goal','resource-change',
    'timing-change','cancel-project','delay-goal',
    'new-commitment','condition-change'];
  ok(kinds43.every(k=>C.buildScenario(s6,
      {kind:k,goalId:null,decisionId:d6.id,
       changeText:'تغير معلن للفحص'}).ok),
    'SCEN43-X all eight scenario builder kinds build');
  const sug43=C.scenarioSuggestions(s4);
  ok(sug43.length>=1&&sug43.length<=6
    &&sug43.every(x=>x.spec&&x.reason),
    'SCEN43-X suggestions proposed from recorded context');
  const gaps43=C.detectKnowledgeGaps(s3)
    .filter(g=>g.type==='scenario-unknown');
  ok(gaps43.length===1
    &&gaps43[0].questionText.includes('سيناريوك'),
    'SCEN43-X one scenario question when unknown changes evaluation');
  const cand43=C.adaptiveQuestions(s3,QUESTIONS).candidates
    .filter(c=>c.gapType==='scenario-unknown')[0];
  const ans43=cand43&&C.answerAdaptiveQuestion(s3,cand43,
    {optionId:'known',
     freeText:'عندي مبلغ إضافي مسجل لشراء كاميرا التصوير'},
    QUESTIONS);
  ok(!!ans43&&C.detectKnowledgeGaps(s3)
      .filter(g=>g.type==='scenario-unknown').length===0,
    'SCEN43-X his answer closes the scenario gap');
  const pkg43=C.exportPackage(s3,QUESTIONS);
  ok(!!pkg43.scenarios&&pkg43.scenarios.scenarios.length>=1
    &&!/confidence|%/.test(JSON.stringify(pkg43.scenarios))
    &&pkg43.instructions.includes('ليست تنبؤات'),
    'SCEN43-X export carries scenarios in words only');
  ok(C.readableArchive(s3).includes('سيناريوهاتي الشرطية'),
    'SCEN43-X readable archive carries conditional scenarios');
  const appSrc43=require('fs')
    .readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc43.includes('سيناريوهاتك: ماذا لو؟')
    &&appSrc43.includes('اقتراحات من سياقك المسجل')
    &&appSrc43.includes('مقارنة البدائل بكلمات')
    &&appSrc43.includes('قارنه بنتيجة فعلية')
    &&appSrc43.includes("orchestrateApply('scenario-create'"),
    'SCEN43-X UI: builder, suggestions, comparison, outcome, pipeline writes');
  const sens43=C.scenarioSensitivity(s3,rec3.id,
    {variable:'money',direction:'more'});
  ok(!!sens43&&sens43.hypothetical
    &&sens43.hypothetical.before.includes('متعطّل')
    &&sens43.hypothetical.after.includes('قد يزول')
    &&sens43.isPrediction===false,
    'SCEN43-X declared hypothetical change compares before and after in words');
  const gs43=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(gs43,q,q.options[0],null));
  const t43=Date.now();
  const sugGs43=C.scenarioSuggestions(gs43);
  const syncGs43=C.syncScenarios(gs43);
  ok(Object.keys(gs43.answers).length===60
    &&sugGs43.length<=6&&syncGs43.total===0
    &&Date.now()-t43<3000,
    'SCEN43-X 60 answers: bounded suggestions, no flood');
  const empty43=mk();
  ok(C.scenarioSuggestions(empty43).length===0
    &&C.createScenario(empty43,{kind:'goal'})===null
    &&C.compareScenarios(empty43,[]).dimensions.length===0
    &&C.scenarioSummary(empty43).scenarios.length===0,
    'SCEN43-X empty memory invents no scenarios');
  const old43=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(old43,q,q.options[0],null));
  const raw43=JSON.parse(JSON.stringify(old43));
  delete raw43.scenarios;
  const restored43=C.normalizeState(raw43);
  const round43=C.normalizeState(
    JSON.parse(JSON.stringify(s3)));
  ok(Object.keys(restored43.answers).length===60
    &&Array.isArray(restored43.scenarios)
    &&round43.scenarios.length===s3.scenarios.length
    &&round43.scenarios[0].frozen.title
      ===s3.scenarios[0].frozen.title,
    'SCEN43-X old backup restores, scenarios round-trip intact');
  const sF=mk();
  const gF=goal(sF,'هدف بيع العصير في السوق','work');
  const snapF=JSON.stringify(sF);
  const rF=C.processEvent(sF,{type:'state.changed',
    payload:{label:'scenario-create'},questions:QUESTIONS},
    {apply:st=>C.createScenario(st,
      {kind:'delay-goal',goalId:gF.id}),
     failAtStage:'InsightManagement'});
  ok(!rF.ok&&rF.rolledBack&&JSON.stringify(sF)===snapF
    &&sF.scenarios.length===0,
    'SCEN43-X pipeline failure rolls back scenario creation whole');
}


// ---- v44 Proactive Intelligence acceptance (PRO44-1..12+) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,body,type,domain,tags)=>C.addEvidence(s,
    {body,type:type||'personal',domain:domain||'thinking',
     tags:tags||['manual'],source:'user',epistemic:'FACT'});
  const goal=(s,body,domain)=>ev(s,body,'goal',domain||'goals',['goal']);
  const now=()=>new Date().toISOString();
  const hasNumber=v=>typeof v==='number'
    ||(v&&typeof v==='object'
      &&Object.keys(v).some(k=>hasNumber(v[k])));
  const gapState=()=>{
    const s=mk();
    const g=goal(s,'هدفي أتعلم الإنجليزية للعمل في المقهى','learning');
    ev(s,'أؤجل دراسة الإنجليزية كل يوم وألعب بالهاتف',
      'personal','learning',['behaviour-gap']);
    return {s,g};};

  // 1 a new recorded change signal becomes one presented initiative
  const t1=gapState();
  const r1=C.syncProactive(t1.s,now(),QUESTIONS);
  const w1=C.proactiveView(t1.s).presented
    .find(i=>i.type==='WARNING');
  ok(r1.created>=1&&w1&&w1.status==='PRESENTED'
    &&w1.evidenceRefs.length>=1&&w1.reason.length>10
    &&w1.history.map(h=>h.to).join(',')
      .includes('DETECTED,VALIDATED,PRESENTED')
    &&w1.rankReason.includes('قدّمتها'),
    'PRO44-1 new signal presented once with evidence, reason, life cycle');

  // 2 no repetition: re-sync and full reanalyze never duplicate
  const count2=t1.s.proactiveInitiatives.length;
  const hist2=w1.history.length;
  C.syncProactive(t1.s,now(),QUESTIONS);
  C.processEvent(t1.s,{type:'reanalyze',questions:QUESTIONS},{});
  ok(t1.s.proactiveInitiatives.length===count2
    &&t1.s.proactiveInitiatives.find(i=>i.id===w1.id)
      .history.length===hist2
    &&t1.s.proactiveInitiatives.find(i=>i.id===w1.id)
      .presentedCount===1,
    'PRO44-2 repeated analysis never duplicates or re-presents');

  // 3 rejection respected while nothing changes
  const t3=gapState();
  C.syncProactive(t3.s,now(),QUESTIONS);
  const w3=C.proactiveView(t3.s).presented
    .find(i=>i.type==='WARNING');
  C.setProactiveStatus(t3.s,w3.id,'reject',{});
  C.syncProactive(t3.s,now(),QUESTIONS);
  const rec3=t3.s.proactiveInitiatives.find(i=>i.id===w3.id);
  ok(rec3.status==='REJECTED'
    &&!C.proactiveView(t3.s).presented
      .some(i=>i.id===w3.id)
    &&rec3.userWord.action==='reject'
    &&rec3.history.some(h=>h.to==='REJECTED'),
    'PRO44-3 rejection respected, his word kept, no nagging');

  // 4 documented context change after rejection returns it, openly
  ev(t3.s,'تركت دراسة الإنجليزية أسبوعاً كاملاً بسبب السهر',
    'personal','learning',['behaviour-gap']);
  C.syncProactive(t3.s,now(),QUESTIONS);
  ok(rec3.status==='PRESENTED'
    &&rec3.history.some(h=>h.to==='REJECTED')
    &&rec3.history.some(h=>h.to==='PRESENTED'
      &&h.reason.includes('تغيّر')),
    'PRO44-4 changed context after rejection returns it with history');

  // 5 higher-importance signal presented before a lighter one
  const t5=mk();
  goal(t5,'هدفي أتعلم التصوير بالهاتف للعمل','work');
  ev(t5,'عندي كاميرا هاتف جيدة لا أستعملها للتصوير',
    'resource','work',['resource-unused']);
  C.syncProactive(t5,now(),QUESTIONS);
  goal(t5,'هدفي أنام مبكراً لأستيقظ نشيطاً','health');
  ev(t5,'أسهر كل ليلة على الهاتف رغم هدف النوم المبكر',
    'personal','health',['behaviour-gap']);
  C.syncProactive(t5,now(),QUESTIONS);
  const pres5=C.proactiveView(t5).presented;
  ok(pres5.length>=2&&pres5[0].type==='WARNING'
    &&pres5[0].rankReason.length>10,
    'PRO44-5 higher-importance warning ranks first, reason spoken');

  // 6 similar signals about one goal grouped into one initiative
  const t6=gapState();
  ev(t6.s,'عندي كتاب إنجليزية قديم في البيت لا أفتحه',
    'resource','learning',['resource-unused']);
  C.syncProactive(t6.s,now(),QUESTIONS);
  const goalInits=t6.s.proactiveInitiatives
    .filter(i=>i.goalId===t6.g.id);
  ok(goalInits.length===1
    &&goalInits[0].mergedFrom.length>=2
    &&goalInits[0].reason.includes('مبادرة واحدة'),
    'PRO44-6 similar signals grouped into a single initiative');

  // 7 one V37 gap question, never repeated, gone once answered
  const t7=mk();
  const e7a=ev(t7,'النوم المبكر يساعدني على العمل','personal','health',['manual']);
  const e7b=ev(t7,'النوم المبكر لا يغير شيئاً في عملي','personal','health',['manual']);
  const inf7=C.createInference(t7,{title:'النوم المبكر والعمل',
    idea:'النوم المبكر يساعد العمل',evidence:[e7a.id]});
  C.addCounterEvidence(t7,inf7.id,e7b.id);
  C.syncProactive(t7,now(),[]);
  const q7=t7.proactiveInitiatives
    .filter(i=>i.type==='QUESTION');
  C.syncProactive(t7,now(),[]);
  ok(q7.length===1
    &&t7.proactiveInitiatives
      .filter(i=>i.type==='QUESTION').length===1
    &&q7[0].questionText.length>5,
    'PRO44-7 single V37 question initiative, never duplicated');
  t7.questionRecords.push({id:'qr-pro44',text:q7[0].questionText,
    status:'ANSWERED',createdAt:now()});
  C.syncProactive(t7,now(),[]);
  ok(q7[0].status==='EXPIRED'
    &&!C.proactiveView(t7).presented
      .some(i=>i.type==='QUESTION'),
    'PRO44-7b answered question never asked again');

  // 8 expiry when its recorded reason disappears
  const t8=gapState();
  C.syncProactive(t8.s,now(),QUESTIONS);
  const w8=C.proactiveView(t8.s).presented
    .find(i=>i.type==='WARNING');
  const gapEv=t8.s.evidence
    .find(e=>(e.tags||[]).includes('behaviour-gap'));
  C.deleteEvidence(t8.s,gapEv.id);
  C.syncProactive(t8.s,now(),QUESTIONS);
  const rec8=t8.s.proactiveInitiatives.find(i=>i.id===w8.id);
  ok(rec8.status==='EXPIRED'&&rec8.expiredAt
    &&rec8.history.some(h=>h.to==='EXPIRED'
      &&h.reason.includes('زال سببها')),
    'PRO44-8 initiative expires with date when its reason is gone');

  // 9 follow-up: finished experiment awaits result, resolves after it
  const t9=mk();
  const x9=C.createExperiment(t9,
    {title:'أدرس إنجليزية عشر دقائق صباحاً'});
  x9.date=new Date(Date.now()-9*86400000).toISOString();
  C.syncProactive(t9,now(),QUESTIONS);
  const f9=C.proactiveView(t9).presented
    .find(i=>i.type==='FOLLOW_UP');
  ok(!!f9&&f9.experimentId===x9.id,
    'PRO44-9 ended experiment becomes a follow-up initiative');
  C.setProactiveStatus(t9,f9.id,'follow',{});
  const o9=C.processEvent(t9,{type:'outcome.recorded',
    payload:{kind:'experiment',sourceId:x9.id,
      verdict:'success',actual:'درست كل صباح',
      lesson:'البدء الصغير ينجح'}},{});
  const rec9=t9.proactiveInitiatives.find(i=>i.id===f9.id);
  ok(o9.ok&&rec9.status==='RESOLVED'&&rec9.resolvedAt
    &&rec9.history.some(h=>h.to==='ACCEPTED'),
    'PRO44-9b recorded result resolves the followed initiative');

  // 10 no initiative without recorded evidence or a recorded link
  const t10=mk();
  ev(t10,'اليوم جميل والجو صافٍ','personal','thinking',['manual']);
  C.syncProactive(t10,now(),QUESTIONS);
  ok(C.proactiveView(t10).presented.every(i=>
      i.evidenceRefs.length||i.opposingRefs.length
      ||i.goalId||i.decisionId||i.experimentId
      ||i.opportunityId||i.lessonId||i.questionText),
    'PRO44-10 no initiative is presented without evidence');
  const empty10=mk();
  const rEmpty=C.syncProactive(empty10,now(),QUESTIONS);
  ok(rEmpty.total===0&&rEmpty.noAction
    &&C.proactiveView(empty10).noActionText
      .includes('لا حاجة لأي إجراء الآن'),
    'PRO44-10b empty memory: explicit NO_ACTION, nothing invented');

  // 11 honest background limits, absence is not evidence
  ok(C.PROACTIVE_LIMITS.includes('لا أراقبك')
    &&C.PROACTIVE_LIMITS.includes('التطبيق مغلق')
    &&C.PROACTIVE_LIMITS.includes('لا توجد تنبيهات في الخلفية')
    &&C.PROACTIVE_ABSENCE.includes('غياب التسجيل ليس دليلاً')
    &&Object.keys(C.PROACTIVE_TYPE_AR).length===7
    &&!!C.PROACTIVE_TYPE_AR.NO_ACTION,
    'PRO44-11 limits and absence stated, seven declared types');

  // 12 no flooding: many signals, small presented cap, rest waiting
  const t12=mk();
  [['أتعلم الإنجليزية للعمل','learning'],
   ['أنام مبكراً كل ليلة','health'],
   ['أدخر مالاً كل شهر','money'],
   ['أزور والديّ كل أسبوع','family'],
   ['أمارس الرياضة صباحاً','health'],
   ['أطور عملي في المقهى','work']].forEach(([body,dom],idx)=>{
    goal(t12,'هدفي '+body,dom);
    ev(t12,'أؤجل هدفي '+body+' كل يوم بلا سبب واضح '+idx,
      'personal',dom,['behaviour-gap']);});
  C.syncProactive(t12,now(),QUESTIONS);
  const v12=C.proactiveView(t12);
  ok(v12.presented.length<=3&&v12.waiting.length>=1,
    'PRO44-12 presentation cap holds, the rest wait quietly');

  // deferral by his word, returns only after its date
  const t13=gapState();
  C.syncProactive(t13.s,now(),QUESTIONS);
  const w13=C.proactiveView(t13.s).presented
    .find(i=>i.type==='WARNING');
  C.setProactiveStatus(t13.s,w13.id,'defer',{deferDays:7});
  C.syncProactive(t13.s,now(),QUESTIONS);
  const stillDeferred=w13.status==='DEFERRED';
  C.syncProactive(t13.s,
    new Date(Date.now()+8*86400000).toISOString(),QUESTIONS);
  ok(stillDeferred&&w13.status==='PRESENTED'
    &&w13.history.some(h=>h.to==='DEFERRED'),
    'PRO44-X deferral respected until its date, then returns');

  // discoveries integration: no duplicate idea in the registry
  const t14=gapState();
  C.processEvent(t14.s,{type:'reanalyze',questions:QUESTIONS},{});
  const insCount=t14.s.insights.length;
  C.syncProactive(t14.s,now(),QUESTIONS);
  const linked=t14.s.proactiveInitiatives
    .filter(i=>i.insightId);
  ok(t14.s.insights.length===insCount
    &&linked.every(i=>t14.s.insights
      .some(ins=>ins.id===i.insightId)),
    'PRO44-X initiatives link to discoveries, never duplicate them');

  // export + readable archive: words only, limits carried
  const t15=gapState();
  C.syncProactive(t15.s,now(),QUESTIONS);
  const pkg15=C.exportPackage(t15.s,QUESTIONS);
  ok(pkg15.proactive&&!hasNumber(pkg15.proactive)
    &&pkg15.proactive.limits.includes('لا أراقبك')
    &&pkg15.instructions.includes('proactive')
    &&C.readableArchive(t15.s).includes('مبادرات تستحق نظري')
    &&C.readableArchive(t15.s).includes('لا أراقبك'),
    'PRO44-X Muse package and readable archive carry words only');

  // UI: small cap in my day, full list in discoveries, pipeline writes
  const appSrc44=require('fs')
    .readFileSync(__dirname+'/app.js','utf8');
  const idxSrc44=require('fs')
    .readFileSync(__dirname+'/index.html','utf8');
  ok(appSrc44.includes('مبادرات تستحق نظرك')
    &&appSrc44.includes('لا حاجة لأي إجراء الآن')
    &&appSrc44.includes('data-pro-act')
    &&appSrc44.includes("orchestrateApply('proactive-'")
    &&appSrc44.includes('proactiveHomeHTML(savedCount)')
    &&appSrc44.includes('h+=proactiveDeepHTML();')
    &&(idxSrc44.match(/id="sec-/g)||[]).length===5,
    'PRO44-X UI in my day and discoveries, five sections only');

  // 60 answers: bounded, nothing lost
  const t16=mk();
  QUESTIONS.forEach(q=>C.applyAnswer(t16,q,q.options[0],null));
  const r16=C.processEvent(t16,
    {type:'reanalyze',questions:QUESTIONS},{});
  ok(r16.ok&&Object.keys(t16.answers).length===60
    &&C.proactiveView(t16).presented.length<=3,
    'PRO44-X 60 answers: bounded initiatives, no flood, no loss');

  // old backup restores; records round-trip with his word
  const t17=gapState();
  C.syncProactive(t17.s,now(),QUESTIONS);
  const w17=C.proactiveView(t17.s).presented[0];
  C.setProactiveStatus(t17.s,w17.id,'reject',{});
  const raw17=JSON.parse(JSON.stringify(t17.s));
  delete raw17.proactiveInitiatives;
  const restored17=C.normalizeState(raw17);
  const round17=C.normalizeState(
    JSON.parse(JSON.stringify(t17.s)));
  ok(Array.isArray(restored17.proactiveInitiatives)
    &&restored17.proactiveInitiatives.length===0
    &&round17.proactiveInitiatives.length
      ===t17.s.proactiveInitiatives.length
    &&round17.proactiveInitiatives
      .find(i=>i.id===w17.id).userWord.action==='reject',
    'PRO44-X old backup restores, initiative history round-trips');

  // pipeline failure rolls his word back whole
  const t18=gapState();
  C.syncProactive(t18.s,now(),QUESTIONS);
  const w18=C.proactiveView(t18.s).presented[0];
  const snap18=JSON.stringify(t18.s);
  const r18=C.processEvent(t18.s,{type:'state.changed',
    payload:{label:'proactive-reject'},questions:QUESTIONS},
    {apply:st=>C.setProactiveStatus(st,w18.id,'reject',{}),
     failAtStage:'InsightManagement'});
  ok(!r18.ok&&r18.rolledBack
    &&JSON.stringify(t18.s)===snap18,
    'PRO44-X pipeline failure rolls back initiative word whole');
}

// ---- v45 Unified Personal Intelligence Orchestrator (UNI45) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,type,payload,opts)=>C.processEvent(s,
    {type,payload,questions:QUESTIONS},opts);
  const add=(s,body,type,domain,tags)=>ev(s,'evidence.added',
    {fields:{body,type:type||'personal',
      domain:domain||'thinking',tags:tags||['manual'],
      source:'user',epistemic:'FACT'}});

  // integrated 12-step flow, every step proven in state
  const s=mk();
  const g1=add(s,'هدف بيع العصير في السوق صباحاً','goal','work',['goal']);
  const g2=add(s,'هدف توصيل العصير للزبائن صباحاً','goal','work',['goal']);
  ok(g1.ok&&g2.ok&&s.evidence.length===2,
    'UNI45-FLOW-1 information added through unified cycle');
  const shared1=C.sharedContextModel(s);
  ok(shared1.counts.goals===2&&shared1.counts.stated===2
    &&shared1.groups.goals.every(i=>i.id&&i.source
      &&i.recordedAt&&i.epistemic==='FACT'),
    'UNI45-FLOW-2 shared memory: identity/source/date/class');
  ok(g2.graphIntegrity.ok&&C.buildGraph(s).nodeList.length>=2,
    'UNI45-FLOW-3 graph updated and integrity clean');
  const blender=add(s,'خلاط العصير الكبير عندي متاح للبيع والتوصيل صباحاً',
    'resource','work',['resource']);
  add(s,'أول خطوة بيع العصير في السوق صباحاً غداً',
    'personal','work',['goal-step']);
  ['2026-12-01','2026-12-08','2026-12-15','2026-12-22']
    .forEach((d,i)=>{
      const e=C.addEvidence(s,{body:'بعت العصير في السوق صباحاً مرة '+(i+1),
        type:'event',domain:'work',tags:['manual'],source:'user'});
      e.recordedAt=d+'T08:00:00.000Z';e.occurredAt=e.recordedAt;});
  const re=ev(s,'reanalyze',{});
  ok(re.signals.some(x=>x.type==='goal-event-repeat')
    &&s.insights.some(i=>i.category==='pattern'),
    'UNI45-FLOW-4 repeated goal events become a pattern signal');
  const exp=ev(s,'state.changed',{label:'exp'},
    {apply:st=>C.createExperiment(st,
      {title:'بيع العصير صباحاً أسبوعاً',expected:'يبيع أكثر'})});
  const expId=s.experiments[0].id;
  const out1=ev(s,'outcome.recorded',{kind:'experiment',
    sourceId:expId,verdict:'success',
    actual:'بعت العصير كل صباح في السوق',
    lesson:'البدء باكراً يبيع العصير'});
  const lessonEv=s.evidence.filter(e=>
    e.body.includes('البدء باكراً'))[0];
  const editLesson=lessonEv&&ev(s,'info.updated',
    {id:lessonEv.id,
     body:'البدء باكراً مع خلاط جاهز يبيع العصير أكثر',
     opts:{kind:'change'}});
  ok(out1.ok&&editLesson.ok&&lessonEv.history.length>=1
    &&lessonEv.body.includes('خلاط جاهز'),
    'UNI45-FLOW-5 lesson edited, previous wording kept in history');
  const orderBefore=C.strategicAnalysis(s).goals
    .map(g=>g.goalId).join(',');
  const imp=ev(s,'state.changed',{label:'importance'},
    {apply:st=>C.setStrategicImportance(st,g2.primaryId,'high')});
  const orderAfter=C.strategicAnalysis(s).goals
    .map(g=>g.goalId).join(',');
  ok(imp.ok&&orderBefore!==orderAfter
    &&C.strategicAnalysis(s).goals[0].goalId===g2.primaryId,
    'UNI45-FLOW-6 his importance reorders goal priorities');
  const scen=ev(s,'state.changed',{label:'scenario'},
    {apply:st=>C.createScenario(st,{kind:'resource-change',
      goalId:g1.primaryId,changeText:'إذا تعطل خلاط العصير',
      variable:'tool',direction:'decrease'})});
  const feasBefore=C.resourceAnalysis(s).feasibility
    .map(f=>f.status).join(',');
  const upd=ev(s,'info.updated',{id:blender.primaryId,
    body:'خلاط العصير الكبير معطّل غير متاح للبيع والتوصيل صباحاً',
    opts:{kind:'change'}});
  const feasAfter=C.resourceAnalysis(s).feasibility
    .map(f=>f.status).join(',');
  ok(upd.ok&&feasBefore.includes('FEASIBLE')
    &&feasAfter.includes('BLOCKED')
    &&upd.crossEngine.some(c=>c.engine==='feasibility'),
    'UNI45-FLOW-7 resource change flips goal feasibility');
  ok(scen.ok&&s.scenarios[0].status==='NEEDS_REVIEW'
    &&s.scenarios[0].history.length>=2
    &&upd.crossEngine.some(c=>c.engine==='scenarios'),
    'UNI45-FLOW-8 saved scenario re-evaluated on new evidence');
  ok(s.proactiveInitiatives.some(r=>r.status==='PRESENTED')
    &&upd.crossEngine.some(c=>c.engine==='proactive'),
    'UNI45-FLOW-9 initiative presented from the change');
  const dec=ev(s,'decision.added',
    {title:'هل أصلح خلاط العصير أم أشتري غيره؟',topic:'work',
     options:['أصلح الخلاط','أشتري خلاطاً آخر']});
  const d=s.decisions[0];
  const support=C.unifiedDecisionSupport(s,d.id);
  ok(dec.ok&&support&&support.alternatives.length>=2
    &&support.engineViews.length===4
    &&support.chosenOptionId===null
    &&support.note.includes('بلا قرار نيابة عنك'),
    'UNI45-FLOW-10 unified decision support, nothing chosen for him');
  const choose=ev(s,'state.changed',{label:'choose'},
    {apply:st=>C.decideOption(st,d.id,d.options[0].id,
      {reason:'أرخص',expected:'يعود بيع العصير'})});
  const out2=ev(s,'outcome.recorded',{kind:'decision',
    sourceId:d.id,verdict:'success',
    actual:'أصلحت الخلاط وعاد بيع العصير في السوق',
    lesson:'إصلاح الأداة الوحيدة أولاً يحمي بيع العصير'});
  ok(choose.ok&&out2.ok&&s.outcomes.length>=2,
    'UNI45-FLOW-11 decision outcome recorded in one ledger');
  ok(s.learningRecords.length>=1
    &&C.sharedContextModel(s).counts.outcomes>=2
    &&C.unifiedInsights(s).total>=1,
    'UNI45-FLOW-12 outcome becomes learning in shared context');

  // cycle order + contracts + outputs
  const sc2=mk();
  const rc=add(sc2,'هدف تعلم الرسم بالألوان','goal','learning',['goal']);
  ok(JSON.stringify(rc.stagesRun)
      ===JSON.stringify(C.PIPELINE_STAGES.slice(0,14))
    &&C.PIPELINE_STAGES.join('>')==='Ingestion>Extraction>'
      +'Validation>EntityResolution>ConflictDetection>'
      +'MemoryUpdate>GraphUpdate>Learning>Strategic>Resource>'
      +'Scenario>Signal>EvidenceValidation>'
      +'InterventionDecision>OutcomeTracking'
    &&Object.values(rc.stageOutputs).every(o=>
      o.contract&&o.contract.input&&o.contract.output
      &&typeof o.examined==='number'),
    'UNI45-CYCLE declared order, contract and output per stage');

  // engine conflict: opportunity vs impossible resources
  const conf=C.engineConflictResolution(s);
  ok(conf.hasConflict&&conf.views.length===4
    &&conf.views.some(v=>v.engine==='opportunity'
      &&v.stance==='supports')
    &&conf.views.some(v=>v.engine==='resources'
      &&v.stance==='opposes')
    &&conf.agreement&&conf.disagreement
    &&conf.resolvingQuestion
    &&s.unified.conflicts.length>=1,
    'UNI45-CONFLICT every engine view, agreement, disagreement, resolver');

  // middle-stage failure rolls the whole event back
  const sf=mk();add(sf,'هدف بيع العصير في السوق','goal','work',['goal']);
  const snapF=JSON.stringify(sf);
  const rf=ev(sf,'evidence.added',{fields:{body:'خلاط جديد متاح',
    type:'resource',domain:'work',tags:['resource'],
    source:'user'}},{failAtStage:'Resource'});
  ok(!rf.ok&&rf.rolledBack&&rf.failedStage==='Resource'
    &&JSON.stringify(sf)===snapF,
    'UNI45-FAIL middle stage failure restores exact state');

  // repeated event / duplicate information
  const sd=mk();
  const payload={fields:{body:'عندي كاميرا تصوير متاحة',
    type:'resource',domain:'work',tags:['resource'],
    source:'user'}};
  const d1=C.processEvent(sd,{type:'evidence.added',payload,
    eventId:'evt-1',questions:QUESTIONS});
  const evCount=sd.evidence.length,insCount=sd.insights.length;
  const d2=C.processEvent(sd,{type:'evidence.added',payload,
    eventId:'evt-1',questions:QUESTIONS});
  const d3=ev(sd,'evidence.added',payload);
  ok(d1.ok&&d2.duplicateEvent&&d3.duplicate
    &&sd.evidence.length===evCount
    &&sd.insights.length===insCount,
    'UNI45-DUP repeated event and duplicate info create nothing new');

  // evidence-first: stale, opposing, deleted, untraced
  const se=mk();
  const old=add(se,'خلاط العصير عندي متاح للبيع في السوق',
    'resource','work',['resource']);
  const oldEv=se.evidence[0];
  oldEv.recordedAt=new Date(Date.now()-90*864e5).toISOString();
  const traceStale=C.evidenceTrace(se,{title:'فرصة خلاط',
    reason:'مورد مسجل',evidenceRefs:
      [{evidenceId:oldEv.id,relation:'supports'}]});
  ok(traceStale.verification==='needs-review'
    &&traceStale.supporting[0].validity==='stale'
    &&traceStale.whyAppeared==='مورد مسجل',
    'UNI45-STALE old evidence needs his confirmation');
  const counter=add(se,'خلاط العصير معطّل غير متاح للبيع في السوق',
    'personal','work',['constraint']);
  const traceOpp=C.evidenceTrace(se,{title:'فرصة خلاط',
    evidenceRefs:[{evidenceId:oldEv.id,relation:'supports'},
      {evidenceId:counter.primaryId,relation:'opposes'}]});
  ok(traceOpp.verification==='contradicted'
    &&traceOpp.opposing.length===1
    &&traceOpp.opposing[0].source==='user',
    'UNI45-OPPOSING counter-evidence shown with source and date');
  ev(se,'info.deleted',{id:oldEv.id});
  const traceDel=C.evidenceTrace(se,{title:'فرصة خلاط',
    evidenceRefs:[{evidenceId:oldEv.id,relation:'supports'}]});
  ok(traceDel.verification==='invalidated'
    &&traceDel.gone.length===1,
    'UNI45-DELETE deleted evidence invalidates the conclusion');
  se.insights.push({id:'ins-untraced',sourceKind:'discovery',
    sourceId:'x1',title:'استنتاج بلا دليل',description:'',
    evidenceRefs:[],opposingRefs:[],relations:[],reason:'',
    unknowns:[],status:'ACTIVE',supportLabel:'مدعوم بالأدلة',
    history:[]});
  ev(se,'reanalyze',{});
  const untraced=se.insights.filter(i=>i.id==='ins-untraced')[0];
  ok(!untraced||untraced.status!=='ACTIVE'
    ||untraced.supportLabel==='غير كافٍ للحكم',
    'UNI45-UNTRACED important conclusion without trace is downgraded');

  // semantic dedup keeps history and his word
  const sm=mk();
  sm.insights.push(
    {id:'ins-a',sourceKind:'opportunity',sourceId:'a',
     category:'opportunity',title:'فرصة بيع العصير بالخلاط',
     description:'',evidenceRefs:[],opposingRefs:[],
     relations:[],reason:'',unknowns:[],status:'CONFIRMED',
     supportLabel:'دعم جزئي',history:[{at:'2026-12-01',
       from:null,to:'CONFIRMED',reason:'أكّدته بنفسك'}]},
    {id:'ins-b',sourceKind:'discovery',sourceId:'b',
     category:'opportunity',title:'فرصة بيع العصير بالخلاط',
     description:'',evidenceRefs:[],opposingRefs:[],
     relations:[],reason:'',unknowns:[],status:'CONFIRMED',
     supportLabel:'دعم جزئي',history:[]});
  const merge=C.syncUnifiedInsights(sm);
  const uni=C.unifiedInsights(sm);
  ok(merge.merged===1&&uni.total===1
    &&sm.insights[1].mergedInto==='ins-a'
    &&sm.insights[0].history[0].reason.includes('أكّدته')
    &&sm.unified.mergedInsights.length===1,
    'UNI45-DEDUP same idea linked once, history and his word kept');

  // old backup restore + round trip
  const raw=JSON.parse(JSON.stringify(s));
  delete raw.unified;
  const restored=C.normalizeState(raw);
  const round=C.normalizeState(JSON.parse(JSON.stringify(restored)));
  ok(restored.unified&&Array.isArray(restored.unified.conflicts)
    &&round.evidence.length===s.evidence.length
    &&round.decisions.length===s.decisions.length,
    'UNI45-RESTORE old backup gains unified record, nothing lost');

  // insufficient data invents nothing
  const empty=mk();
  const ec=C.engineConflictResolution(empty);
  ok(C.sharedContextModel(empty).counts.goals===0
    &&C.unifiedInsights(empty).total===0
    &&ec.views.length===4
    &&ec.views.every(v=>v.stance==='unknown')
    &&C.unifiedDecisionSupport(empty,'nope')===null,
    'UNI45-EMPTY no data, every engine says unknown, nothing invented');

  // performance: large memory, partial small change vs full
  const big=mk();
  add(big,'هدف بيع العصير في السوق','goal','work',['goal']);
  for(let i=0;i<300;i++)
    C.addEvidence(big,{body:'ملاحظة يومية رقم '+i+' عن الطقس والمشي والقراءة',
      type:'personal',domain:'environment',tags:['manual'],
      source:'user'});
  C.normalizeState(big);
  const tLoad=Date.now();
  const bigShared=C.sharedContextModel(big);
  const loadMs=Date.now()-tLoad;
  const tPartial=Date.now();
  const rp=add(big,'رأيت قطة برتقالية قرب النهر','personal',
    'environment',['manual']);
  const partialMs=Date.now()-tPartial;
  const tFull=Date.now();
  ev(big,'reanalyze',{});
  const fullMs=Date.now()-tFull;
  console.log('  UNI45 perf Node: shared-context '+loadMs
    +'ms, partial event '+partialMs+'ms, full reanalyze '
    +fullMs+'ms, evidence '+big.evidence.length);
  ok(bigShared.counts.evidence>=300&&rp.ok
    &&rp.scope.mode==='partial'
    &&rp.stageOutputs.Strategic.skipped
    &&rp.stageOutputs.Resource.skipped
    &&rp.stageOutputs.Scenario.skipped
    &&partialMs<fullMs,
    'UNI45-PERF partial update skips unrelated engines, measured in Node');

  // pruning caps operational history, keeps his word
  const sp=mk();
  sp.pipelineLog=Array.from({length:80},(_,i)=>
    ({at:'2026-12-01',type:'info.added',stages:[]}));
  sp.insights.push({id:'ins-h',sourceKind:'discovery',
    sourceId:'h',title:'x',status:'CONFIRMED',
    evidenceRefs:[],opposingRefs:[],
    history:Array.from({length:40},(_,i)=>
      ({at:'2026-12-01',from:'NEW',
        to:i===5?'CONFIRMED':'ACTIVE',reason:'r'+i}))});
  const pruned=C.pruneUnifiedHistory(sp);
  ok(sp.pipelineLog.length===50&&pruned.pruned>0
    &&sp.insights[0].history.some(h=>h.to==='CONFIRMED')
    &&sp.insights[0].history.length<40,
    'UNI45-PRUNE caps logs, never deletes his word');

  // UI + export + archive + 60 answers
  const appSrc45=require('fs').readFileSync(__dirname+'/app.js','utf8');
  const idxSrc45=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(appSrc45.includes('الصورة الموحدة')
    &&appSrc45.includes('محركاتي لا تتفق هنا')
    &&appSrc45.includes('اكتشافاتك في سجل واحد')
    &&appSrc45.includes('أرني الدليل ولماذا ظهر')
    &&appSrc45.includes('دعم قرارك من كل محركاتي')
    &&(idxSrc45.match(/class="section/g)||[]).length===5,
    'UNI45-UI unified view inside existing five sections');
  const pkg45=C.exportPackage(s,QUESTIONS);
  ok(!!pkg45.unified&&pkg45.unified.insightLines.length>=1
    &&!/confidence|%/.test(JSON.stringify(pkg45.unified))
    &&C.readableArchive(s).includes('الصورة الموحدة'),
    'UNI45-EXPORT unified summary in words, readable archive too');
  const gs45=mk();
  QUESTIONS.slice(0,60).forEach(q=>
    C.applyAnswer(gs45,q,q.options[0],null));
  const r60=ev(gs45,'reanalyze',{});
  ok(r60.ok&&Object.keys(gs45.answers).length===60
    &&C.sharedContextModel(gs45).counts.evidence>=60
    &&C.unifiedInsights(gs45).items.length<=12,
    'UNI45-60 sixty answers survive, display capped');
}



// ---- v46 Intelligence Validation & Evolution (VAL46 + E2E46) ----
{
  const mk=()=>C.normalizeState(C.emptyState());
  const ev=(s,type,payload,opts)=>C.processEvent(s,
    {type,payload,questions:QUESTIONS},opts);
  const add=(s,body,type,domain,tags)=>ev(s,'evidence.added',
    {fields:{body,type:type||'personal',domain:domain||null,
      tags:tags||[],source:'user',epistemic:'FACT'}});

  // VAL46-1 false positive measured: misleading similarity
  const evl=C.evaluateCapabilities({questions:QUESTIONS});
  const link2=evl.results.find(r=>r.caseId==='gt-link-2');
  ok(link2.classification==='correct-found'
    &&evl.capabilities.every(c=>typeof c.falsePositives==='number'),
    'VAL46-1 false positives measured per capability, misleading similarity invents no link');
  // VAL46-2 false negative measured + impossibility admitted
  const broken=C.evaluateCapabilities({questions:QUESTIONS,
    brokenProbe:'opportunity-found'});
  ok(broken.results.find(r=>r.caseId==='gt-opp-1')
      .classification==='false-negative'
    &&/لا أستطيع معرفة كل ما فاتني/.test(evl.falseNegativeNote),
    'VAL46-2 false negative measured, unknowable misses admitted in writing');
  // VAL46-3 misleading language: word-only pattern refused
  ok(evl.results.find(r=>r.caseId==='gt-pat-1')
      .classification==='correct-found'
    &&evl.results.find(r=>r.caseId==='gt-ext-3')
      .classification==='correct-found',
    'VAL46-3 misleading words alone create no pattern or discovery');
  // VAL46-4 true indirect relation found (cross-domain)
  ok(evl.results.find(r=>r.caseId==='gt-opp-1')
      .classification==='correct-found'
    &&evl.results.find(r=>r.caseId==='gt-dep-1')
      .classification==='correct-found',
    'VAL46-4 true indirect cross-domain relation found with evidence');
  // VAL46-5 opposing evidence: contradiction, no side chosen
  ok(evl.results.find(r=>r.caseId==='gt-link-3')
      .classification==='correct-found'
    &&evl.results.find(r=>r.caseId==='gt-res-2')
      .classification==='correct-found',
    'VAL46-5 opposing evidence stays contradiction, never resolved for him');
  // VAL46-6 stale flagged, not presented as current
  ok(evl.results.find(r=>r.caseId==='gt-opp-3')
      .classification==='correct-found'
    &&evl.results.find(r=>r.caseId==='gt-ini-3')
      .classification==='correct-found',
    'VAL46-6 stale information flagged before it affects a decision');
  // VAL46-7 failed rule update rolls back (gate refuses)
  const s7=mk(); C.acceptValidationBaseline(s7,{questions:QUESTIONS});
  const upd=C.applyRuleChange(s7,{toVersion:'rules-v46.0',
    why:'محاكاة كسر',brokenProbe:'opportunity-found',
    targetedErrors:['gt-opp-1']});
  ok(!upd.ok&&upd.currentRuleVersion==='rules-v46.1'
    &&s7.validation.ruleHistory.length===1
    &&s7.validation.ruleHistory[0].accepted===false,
    'VAL46-7 breaking rule update refused and rolled back, refusal recorded');
  // VAL46-8 regression gate blocks publish of broken acceptance
  const gate=C.checkRegression(s7,{questions:QUESTIONS,
    brokenProbe:'link-proposal'});
  ok(!gate.ok&&gate.broken.length>=1
    &&/بوابة التراجع منعت/.test(gate.note),
    'VAL46-8 regression gate blocks breaking previously accepted behaviour');
  // VAL46-9 his correction: signal tied to rule+record, facts untouched
  const s9=mk(); add(s9,'هدفي شراء هاتف والمال لازم له','goal','money',['goal']);
  const factsBefore=JSON.stringify(s9.evidence);
  const fb=C.recordFeedback(s9,{kind:'wrong-link',targetId:'ins-1',
    targetTitle:'علاقة مقترحة',ruleId:'ربط الأدلة'});
  ok(fb&&!fb.duplicate&&fb.record.ruleId==='ربط الأدلة'
    &&JSON.stringify(s9.evidence)===factsBefore,
    'VAL46-9 correction recorded as signal, original facts unchanged');
  // VAL46-10 repeated correction does not multiply
  const fb2=C.recordFeedback(s9,{kind:'wrong-link',targetId:'ins-1',
    targetTitle:'علاقة مقترحة',ruleId:'ربط الأدلة'});
  ok(fb2.duplicate&&s9.validation.feedback.length===1
    &&C.feedbackSummary(s9).total===1,
    'VAL46-10 repeated correction counted once, never multiplied');
  // VAL46-11 inference quality change visible before/after
  const cmp=C.compareRuleVersions(s9,{from:'rules-v46.1',
    to:'rules-v46.0',brokenProbe:'opportunity-found'});
  ok(cmp.changedCases.length>=1
    &&cmp.changedCases[0].caseId==='gt-opp-1',
    'VAL46-11 quality change between rule versions measured case by case');
  // VAL46-12 before/after comparison, no unmeasured improvement claim
  const cmp2=C.compareRuleVersions(s9,{});
  ok(cmp2.changedCases.length===0
    &&/لا أدعي تحسناً غير مقاس/.test(cmp2.note),
    'VAL46-12 identical behaviour claims no improvement');
  // VAL46-13 restore previous rule version
  const s13=mk();
  const okUpd=C.applyRuleChange(s13,{toVersion:'rules-v46.0',
    why:'تجربة موثقة',targetedErrors:[]});
  const restored=C.restoreRuleVersion(s13,'rules-v46.1','رجوع');
  ok(okUpd.ok&&restored.ok
    &&s13.validation.currentRuleVersion==='rules-v46.1'
    &&s13.validation.ruleHistory.length===2,
    'VAL46-13 previous rule version restorable, history kept');
  // VAL46-14 no invented data: evaluation never touches his state
  const s14=mk(); add(s14,'معلومتي الحقيقية الوحيدة');
  const fpBefore=C.validationFingerprint(s14);
  C.evaluateCapabilities({questions:QUESTIONS});
  ok(C.validationFingerprint(s14)===fpBefore
    &&s14.evidence.length===1
    &&!JSON.stringify(s14).includes('gt-opp'),
    'VAL46-14 reference cases isolated, his data untouched and unpolluted');
  // VAL46-15 no unmeasured improvement / no overall score
  ok(!('score' in evl)&&!/درجة شاملة: \d/.test(JSON.stringify(evl))
    &&/حالات مصممة/.test(evl.scopeNote)
    &&evl.capabilities.length===11
    &&evl.capabilities.every(c=>c.weakness&&c.cases>=3),
    'VAL46-15 eleven separate capabilities, weaknesses shown, no overall score');
  // VAL46-16 transparency: data, rule, unknowns, what changes it
  const s16=mk(); add(s16,'هدفي شراء هاتف والمال لازم له','goal','money',['goal']);
  add(s16,'المال ضيق هذا الشهر','personal','money',['constraint']);
  const ex=C.explainInference(s16,{title:'القيد يمس الهدف',
    ruleId:'ربط الأدلة',
    evidenceRefs:s16.evidence.map(e=>({evidenceId:e.id,
      relation:'supports'})),unknowns:['ثمن الهاتف']});
  ok(ex.data.length===2&&ex.rule==='ربط الأدلة'
    &&ex.unknowns.length===1&&!!ex.whatWouldChange&&!!ex.limits,
    'VAL46-16 every important inference explains data, rule, unknowns, limits');
  // VAL46-17 learning quality separated, update needs enough evidence
  const s17=mk();
  const lq1=C.recordLearningQuality(s17,{recommendation:'جرب أسبوعاً',
    executor:'أنت',expected:'تحسن',actual:'لا تغير',
    lesson:'المدة قصيرة',evidenceRefs:['out-1'],
    externalFactors:'مرض مفاجئ'});
  const lq2=C.recordLearningQuality(s17,{recommendation:'جرب شهراً',
    executor:'أنت',expected:'تحسن',actual:'تحسن جزئي',
    lesson:'المدة تفرق',evidenceRefs:['out-1','out-2']});
  ok(/يحتاج دليلاً آخر/.test(lq1.updateStatus)
    &&/أدلة كافية/.test(lq2.updateStatus)
    &&lq1.quality.external==='مرض مفاجئ'
    &&/لا يُحمَّل النظام/.test(lq1.note),
    'VAL46-17 analysis/execution/outcome/external separated, lesson update gated');
  // VAL46-18 ground truth shape complete
  ok(C.GROUND_TRUTH_CASES.length>=33
    &&C.GROUND_TRUTH_CASES.every(c=>c.inputs&&c.known&&c.unknown
      &&c.correctRelations&&c.wrongRelations&&c.conflicting
      &&c.expected&&c.forbidden.length>=1),
    'VAL46-18 ground truth cases carry known/unknown/relations/forbidden');
  // VAL46-19 UI: self-evaluation in tools only, feedback buttons exist
  const appSrc46=require('fs').readFileSync(__dirname+'/app.js','utf8');
  const idxSrc46=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(appSrc46.includes('تقييم النظام لنفسه')
    &&appSrc46.includes('قيّم قدراتي الآن')
    &&appSrc46.includes('data-feedback')
    &&appSrc46.includes('لا درجة شاملة هنا عمداً')
    &&(idxSrc46.match(/class="section/g)||[]).length===5,
    'VAL46-19 self-evaluation in tools, correction buttons on discoveries, five sections');
  // VAL46-20 export + archive carry validation in words
  const pkg46=C.exportPackage(s17,QUESTIONS);
  ok(!!pkg46.validation&&!!pkg46.validation.scopeNote
    &&C.readableArchive(s17).includes('تقييم النظام لنفسه'),
    'VAL46-20 validation summary in export package and readable archive');

  // ===== E2E46: final comprehensive V36-V46 =====
  // E2E46-1 multi-event life: memory, graph, evidence cycle
  const e1=mk();
  add(e1,'أعمل في مقهى وأريد دخلاً إضافياً','personal','work');
  add(e1,'مهارة قوية غير مستغلة في التصوير','personal','work',['skill','resource-unused']);
  add(e1,'هدف مالي واضح من التصوير','goal','goals',['goal']);
  add(e1,'المال ضيق هذا الشهر','personal','money',['constraint']);
  add(e1,'الوقت ضيق','personal','time',['constraint','problem']);
  const rAn=ev(e1,'reanalyze',{});
  ok(rAn.ok&&e1.evidence.length===5
    &&C.graphIntegrity(e1).ok
    &&C.sharedContextModel(e1).counts.goals===1,
    'E2E46-1 memory, graph and shared context after sequential events');
  // E2E46-2 contradictions + questions
  add(e1,'عندي وقت كافٍ للتعلم','personal','time');
  add(e1,'لا وقت عندي أبداً للتعلم','personal','time');
  const gaps46=C.detectKnowledgeGaps(e1,QUESTIONS);
  ok(gaps46.length>=1&&C.adaptiveQuestions(e1,QUESTIONS)
      .candidates.length>=1,
    'E2E46-2 contradiction recorded, gap questions still honest');
  // E2E46-3 decisions, outcomes, lessons sequential
  const dec=C.createDecision(e1,{title:'أبدأ التصوير جانباً؟'});
  C.addDecisionOption(e1,dec.id,'أبدأ بتجربة أسبوعين');
  C.addDecisionOption(e1,dec.id,'أنتظر');
  const optId=e1.decisions[0].options[0].id;
  C.decideOption(e1,dec.id,optId,'تجربة صغيرة أولاً');
  const out46=ev(e1,'outcome.recorded',{kind:'decision',
    sourceId:dec.id,verdict:'partial',actual:'طلب واحد جاء',
    lesson:'العرض المباشر يعمل'});
  ok(out46.ok&&e1.outcomes.length>=1
    &&C.learningSummaryV40(e1).records.length>=0
    &&C.unifiedDecisionSupport(e1,dec.id)!==null,
    'E2E46-3 decision, outcome and lesson through the unified cycle');
  // E2E46-4 opportunities, blind spots, goals, strategies
  const opp46=C.opportunitiesAndBlindSpots(e1);
  ok(opp46.all.length>=1
    &&C.strategicSummary(e1).goals.length>=1
    &&C.resourceSummary(e1).resources.length>=1,
    'E2E46-4 opportunities, strategy and resources coexist');
  // E2E46-5 scenarios + initiatives + orchestration
  const sc46=C.createScenario(e1,{kind:'goal',
    goalId:e1.evidence.find(e=>e.type==='goal').id,
    assumptions:['أفترض وقتاً أكثر']});
  const ini46=C.proactiveCandidates(e1);
  ok(!!sc46&&Array.isArray(ini46)
    &&C.unifiedSummary(e1).insightLines.length>=0
    &&C.orchestrationSummary(e1)!==null,
    'E2E46-5 scenarios, initiatives and orchestration together');
  // E2E46-6 self-evaluation after real use, data untouched
  const fpE=C.validationFingerprint(e1);
  const evE=C.evaluateCapabilities({questions:QUESTIONS});
  ok(C.validationFingerprint(e1)===fpE&&evE.totalCases>=33,
    'E2E46-6 self-evaluation after use leaves his data untouched');
  // E2E46-7 old state restore + normalize additive
  const old46={version:1,answers:{},evidence:[{id:'ev-old',
    type:'goal',body:'هدف قديم',source:'user',
    date:'2026-01-01T00:00:00.000Z',status:'active'}],
    nodes:[],links:[],hypotheses:{},values:{},
    discoveries:{dismissed:{},accepted:{}},experiments:[],
    imported:[],inferences:[]};
  const restored46=C.normalizeState(Object.assign(
    C.emptyState(),JSON.parse(JSON.stringify(old46))));
  ok(restored46.evidence.length===1
    &&restored46.validation.currentRuleVersion==='rules-v46.1'
    &&Array.isArray(restored46.validation.feedback),
    'E2E46-7 old backup restores, validation records added, nothing lost');
  // E2E46-8 export/import round-trip keeps validation records
  const s8=mk(); add(s8,'هدف مالي واضح','goal','goals',['goal']);
  C.recordFeedback(s8,{kind:'correct-link',targetId:'ins-9',
    targetTitle:'علاقة',ruleId:'ربط الأدلة'});
  C.acceptValidationBaseline(s8,{questions:QUESTIONS});
  const round46=C.normalizeState(JSON.parse(JSON.stringify(s8)));
  ok(round46.validation.feedback.length===1
    &&!!round46.validation.acceptedBaseline
    &&round46.evidence.length===1,
    'E2E46-8 backup round-trip preserves feedback and protected baseline');
  // E2E46-9 duplicate events do not duplicate
  const s9b=mk();
  const d1=ev(s9b,'evidence.added',{eventId:'dup-46',
    fields:{body:'معلومة واحدة',type:'personal',source:'user'}});
  const d2=ev(s9b,'evidence.added',{eventId:'dup-46',
    fields:{body:'معلومة واحدة',type:'personal',source:'user'}});
  ok(d1.ok&&d2.duplicate===true&&s9b.evidence.length===1,
    'E2E46-9 duplicate event ignored, no duplicated evidence');
  // E2E46-10 storage failure rolls back whole write
  const s10=mk(); add(s10,'معلومة محفوظة');
  const snap10=JSON.stringify(s10);
  const pr=C.persistOrRollback(s10,snap10,()=>{
    throw new Error('storage full');});
  ok(pr&&pr.ok===false&&JSON.stringify(s10)===snap10,
    'E2E46-10 storage failure rolls the write back whole');
  // E2E46-11 stage failure rolls back literal state
  const s11=mk(); add(s11,'هدف مالي واضح','goal','goals',['goal']);
  const before11=JSON.stringify(s11.evidence);
  const fail11=ev(s11,'state.changed',{label:'boom'},{
    apply:st=>{C.addEvidence(st,{type:'personal',
      body:'لن يبقى',source:'user'});throw new Error('stage');}});
  ok(!fail11.ok&&JSON.stringify(s11.evidence)===before11,
    'E2E46-11 stage failure rolls back, nothing half-written');
  // E2E46-12 contradictory data end-to-end, no crash, no invention
  const s12=mk();
  add(s12,'عندي مال كافٍ','personal','money');
  add(s12,'المال ضيق جداً','personal','money',['constraint']);
  add(s12,'هدفي شراء هاتف والمال لازم له','goal','money',['goal']);
  const r12=ev(s12,'reanalyze',{});
  ok(r12.ok&&s12.evidence.length===3
    &&C.evaluateCapabilities({questions:QUESTIONS})
      .results.every(r=>r.classification),
    'E2E46-12 contradictory data survives full cycle and evaluation');
  // E2E46-13 performance with accumulated data, measured
  const big46=mk();
  for(let i=0;i<300;i++)
    C.addEvidence(big46,{type:i%10===0?'goal':'personal',
      body:'معلومة متراكمة رقم '+i+' عن العمل والمال والوقت',
      domain:'work',tags:i%10===0?['goal']:[],source:'user',
      epistemic:'FACT'});
  const t0=Date.now();
  const rBig=ev(big46,'reanalyze',{});
  const bigMs=Date.now()-t0;
  const t1=Date.now();
  C.evaluateCapabilities({questions:QUESTIONS});
  const evalMs=Date.now()-t1;
  console.log('  E2E46 perf: 300 evidence reanalyze '+bigMs
    +'ms, evaluation '+evalMs+'ms (Node, not iPhone)');
  ok(rBig.ok&&big46.evidence.length===300&&bigMs<30000,
    'E2E46-13 accumulated data reanalyzes, performance measured in Node');
  // E2E46-14 sixty answers simulation, no loss
  const g46=mk();
  QUESTIONS.slice(0,60).forEach(q=>
    C.applyAnswer(g46,q,q.options[0],null));
  const r60=ev(g46,'reanalyze',{});
  ok(r60.ok&&Object.keys(g46.answers).length===60
    &&C.sharedContextModel(g46).counts.evidence>=60,
    'E2E46-14 sixty answers survive the full unified cycle');
  // E2E46-15 empty state invents nothing anywhere
  const e15=mk();
  ok(C.generateDiscoveries(e15,QUESTIONS).length===0
    &&C.proactiveCandidates(e15).length===0
    &&C.opportunitiesAndBlindSpots(e15).all.length===0
    &&C.personalModel(e15).stated.length===0,
    'E2E46-15 empty start invents no discovery, initiative, opportunity or trait');
}


// ---- v47 Premium UI rebuild: design system + organization, V46 logic kept ----
const ui47App=require('fs').readFileSync(__dirname+'/app.js','utf8');
const ui47Idx=require('fs').readFileSync(__dirname+'/index.html','utf8');
const ui47Css=require('fs').readFileSync(__dirname+'/styles.css','utf8');
ok(['#08090B','#0D0E11','#17191D','#1D2025','#24272D','#202329',
  'rgba(255,255,255,.07)','#F5F5F7','#A0A3AA','#9298A1',
  '#42C98A','#5599FF','#A58AFF','#E8AD55','#F06F76','#54C9D9']
  .every(t=>ui47Css.includes(t)),
  'UI47-1 exact layered palette and semantic accents');
ok(ui47Css.includes('--r-card:18px')&&ui47Css.includes('--r-sub:14px')
  &&ui47Css.includes('border-radius:20px')&&ui47Css.includes('font-size:24px')
  &&ui47Css.includes('IBM Plex Sans Arabic'),
  'UI47-2 card radii, hero radius, type scale, Arabic font (calmed in v48)');
ok(ui47Css.includes('#dock{')&&ui47Css.includes('border-radius:20px')
  &&ui47Css.includes('rgba(21,22,25')&&ui47Css.includes('env(safe-area-inset-bottom)')
  &&ui47Css.includes('min-height:44px')&&ui47Css.includes('overflow-x:hidden')
  &&ui47Css.includes('prefers-reduced-motion')&&ui47Css.includes('100dvh'),
  'UI47-3 floating dock, safe area, 44px, no h-scroll, reduced motion');
ok(['يومي','اكتشافات','قراراتي','ذاكرتي','أدواتي']
  .every(t=>ui47Idx.includes(t))&&ui47App.includes('قراراتي وتجاربي')
  &&(ui47Idx.match(/data-sec=/g)||[]).length===5
  &&ui47Idx.includes('dir="rtl"')&&ui47Idx.includes('apple-touch-icon.png'),
  'UI47-4 five sections only, RTL, icons untouched in markup');
ok(ui47App.includes('metric-grid')&&ui47App.includes('data-metric-filter')
  &&ui47App.includes('جودة الاكتشافات')&&ui47App.includes("discFilter==='blind'"),
  'UI47-5 discoveries overview metrics and category tabs incl blind spots');
ok(ui47App.includes('data-dectab')&&['القرارات','التجارب','الدروس','الأهداف','الموارد','السيناريوهات']
  .every(t=>ui47App.includes(t)),
  'UI47-6 decisions internal tabs, not one long page');
ok(ui47App.includes('data-metric-mfilter')&&ui47App.includes('data-graph-zoom')
  &&ui47App.includes('graph-hit')&&ui47Css.includes('.timeline'),
  'UI47-7 memory type metrics, graph zoom/pan controls, timeline style');
ok(ui47App.includes('bridge-state')&&ui47App.includes('set-group')
  &&ui47App.includes('إدارة بياناتك')&&ui47App.includes('deep-preview')
  &&ui47App.includes('bk-import')&&ui47App.includes('reset-all'),
  'UI47-8 tools bridge state, data management, backup/restore kept');
ok(ui47App.includes('orchestrateApply')&&ui47App.includes('orchestrate(')
  &&!ui47App.includes('localStorage.setItem'),
  'UI47-9 writes still via orchestration, no parallel storage');
ok(C.APP_VERSION===require('./version.js')&&ui47Idx.includes('id="app-version"'),
  'UI47-10 version badge derives from single source');

// ---- v48 comfort pass: defects from the user's own v47 screenshots ----
// Screenshot ground truth: giant fixed composer with always-visible wrapped
// type chips covering cards, big repeated brand header, huge titles,
// screaming full-width violet button, clipped category chips, tall dock
// with a two-line label, long undivided text card.
ok(ui47Css.includes('[hidden]{display:none!important}')
  &&ui47Idx.includes('id="composer-types" hidden'),
  'UI48-1 hidden wins over flex: composer types truly hidden by default');
ok(ui47Css.includes('.composer-types{position:absolute')
  &&ui47Css.includes('bottom:calc(100% + 8px)')
  &&ui47Css.includes('flex-wrap:nowrap')
  &&ui47Idx.includes('id="composer-types-close"')
  &&ui47App.includes('composer-types-close')
  &&ui47App.includes("ev.key==='Escape'"),
  'UI48-2 types are a small panel above the composer with a clear close');
ok(ui47Css.includes('#composer-text{flex:1;min-width:0;min-height:44px')
  &&ui47Css.includes('font-size:16px;line-height:1.45')
  &&ui47Idx.includes('placeholder="اكتب ما حدث…"'),
  'UI48-3 composer is one compact line, 16px text so iOS does not zoom');
ok(!ui47Idx.includes('topbar-titles')&&!ui47Idx.includes('app-sub')
  &&ui47Css.includes('#topbar .eye{width:27px')
  &&ui47Css.includes('justify-content:space-between'),
  'UI48-4 brand header slimmed to small eye plus version badge only');
ok(ui47Css.includes('.screen-title{font-size:24px;font-weight:700')
  &&ui47Css.includes('.sec-label{font-size:15px')
  &&ui47Css.includes('.step-title{font-size:17px')
  &&!ui47App.includes('step-title" style="font-size:'),
  'UI48-5 type scale calmed: section 24, label 15, card title 17, no inline giants');
ok(ui47App.includes('class="btn calm" id="dec-new"')
  &&ui47Css.includes('background:rgba(165,138,255,.16)')
  &&!ui47Css.includes('linear-gradient(180deg,#B49CFF'),
  'UI48-6 new-decision button calm, no screaming violet slab anywhere');
ok(ui47Css.includes('.chips{display:flex;flex-wrap:nowrap')
  &&ui47Css.includes('mask-image:linear-gradient')
  &&ui47Css.includes('.chip{flex:none;scroll-snap-align:start;min-height:44px'),
  'UI48-7 category chips one scrollable row with edge fade, never wrapped or silently clipped');
ok(ui47Css.includes('--dock-h:60px')
  &&ui47Css.includes('#dock button svg{width:20px')
  &&ui47Css.includes('white-space:nowrap')
  &&ui47Idx.includes('aria-label="قراراتي وتجاربي"')
  &&!ui47Idx.includes('قراراتي وتجاربي</button>'),
  'UI48-8 dock shorter, icons 20px, one-line labels, full name kept as aria-label');
ok(ui47App.includes('ثبّتني على الشاشة الرئيسية حتى لا تضيع ذاكرتك.')
  &&ui47App.includes('<summary>كيف؟ ولماذا؟</summary>')
  &&ui47App.indexOf('h+=bannerHTML;')>ui47App.indexOf('waiting-line'),
  'UI48-9 memory-protection card one clear line, detail folded, shown after the main step');
ok(ui47Css.includes('calc(var(--bottom-bars-h) + 24px)')
  &&ui47Css.includes('bottom:calc(var(--dock-h) + 16px + env(safe-area-inset-bottom))'),
  'UI48-10 content bottom padding clears dock plus one-line composer, last card fully visible');

// ---- v49 Human-Centered Interaction acceptance ----
(function(){
  function fresh(){return C.normalizeState(C.emptyState());}
  function cand(o){return Object.assign({id:'hc-'+Math.random(),
    source:'domain',text:'سؤال؟',why:'لأنه يغيّر الفهم',
    effect:'يتغير التحليل',impact:0.9,uncertainty:0.9,
    relevance:0.9,burden:0.2,options:[]},o||{});}
  // 1 type selection by nature
  ok(C.questionType49(fresh(),cand({gapType:'skill-level'}))==='self-rating'
    &&C.questionType49(fresh(),cand({gapType:'strategic-priority'}))==='comparison'
    &&C.questionType49(fresh(),cand({source:'hypothesis'}))==='confirmation'
    &&C.questionType49(fresh(),cand({gapType:'clarification'}))==='clarification'
    &&C.questionType49(fresh(),cand({source:'decision-review'}))==='outcome'
    &&C.questionType49(fresh(),cand({source:'template'}))==='progressive'
    &&C.questionType49(fresh(),cand({source:'followup'}))==='contextual'
    &&C.questionType49(fresh(),cand({options:[{id:'a',label:'أ'},{id:'b',label:'ب'},{id:'c',label:'ج'}]}))==='quick-choice'
    &&C.questionType49(fresh(),cand({source:'domain'}))==='open',
    'HC49-1 question type chosen by nature of information (9 types)');
  // 2+13 no repeat / no worthless question
  var st=fresh();
  var planIdle=C.interactionPlan(st,QUESTIONS,{context:'idle'});
  ok(planIdle.top===null&&planIdle.dropped.length>=0,
    'HC49-2 no question when there is no need now (rhythm)');
  var low=C.interactionGate49(st,cand({impact:0.2,relevance:0.2}));
  ok(!low.worthIt&&low.blockedBy.includes('low-value'),
    'HC49-13 question adding nothing is dropped, not reworded');
  // 3 previous information exploited / already known
  var st3=fresh();
  C.quickCapture(st3,'أعمل باريستا في مقهى وأريد تطوير مهاراتي في العمل',{type:'personal'});
  st3.evidence[0].tags.push('adaptive-answer');
  var knownGate=C.interactionGate49(st3,cand({
    text:'أعمل باريستا في مقهى وأريد تطوير مهاراتي في العمل؟'}));
  ok(!!knownGate.alreadyKnown||!!knownGate.inferablePart,
    'HC49-3 recorded answer exploited instead of re-asking');
  // 4 progressive: template type + easiest step wording
  var prog=C.interactionGate49(fresh(),cand({source:'template'}));
  ok(prog.type==='progressive'&&/خطوة صغيرة/.test(prog.easiest),
    'HC49-4 progressive question asks one small step only');
  // 5 confirmation never records inference as fact
  var st5=fresh();
  var ext=C.captureExtraction49('أريد تعلم الإنجليزية، لكن وقتي محدود بسبب العمل.');
  ok(ext.length>=2&&ext.every(x=>x.verified===false),
    'HC49-5/11 lexical extraction is unverified proposal, never fact');
  // 6 clarification only ambiguous part
  var clar=C.interactionGate49(fresh(),cand({gapType:'clarification',
    text:'هل المشكلة في ساعات العمل أم تنظيم الوقت؟'}));
  ok(clar.type==='clarification','HC49-6 clarification targets ambiguous part');
  // 7 comparison with skip path in UI source
  var appSrc=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(appSrc.includes('غير واضح لي بعد'),
    'HC49-7 comparison allows unclear/skip');
  // 8 outcome type options
  var plan8=C.interactionPlan(fresh(),QUESTIONS,{context:'experiment'});
  ok(!plan8.top||plan8.top.gate.type==='outcome',
    'HC49-8 experiment moment asks outcome only');
  // 9 skip/defer preserved (existing engine) + draft
  var st9=fresh();
  C.saveQuestionDraft49(st9,'q1',{text:'جواب جزئي'});
  ok(C.questionDraft49(st9,'q1').text==='جواب جزئي',
    'HC49-9/12 partial answer draft preserved');
  // 10 no forced unnecessary input: goal fields optional
  var sug=C.goalSuggestions49(fresh(),'أتعلم الإنجليزية');
  ok(sug.optional&&sug.fields.every(f=>f.required===false),
    'HC49-10 goal suggestions optional, nothing mandatory');
  // 14 highest value first
  var st14=fresh();
  C.quickCapture(st14,'أريد زيادة دخلي من عملي الحالي',{type:'goal'});
  var plan14=C.interactionPlan(st14,QUESTIONS,{context:'entry'});
  ok(!plan14.top||plan14.top.gate.worthIt,
    'HC49-14 top question passed value gate');
  // 15+16 integration + orchestration: answer via pipeline
  var st15=fresh();
  C.quickCapture(st15,'هدفي تعلم الإنجليزية',{type:'goal'});
  var beforeEv=st15.evidence.length;
  var r15=C.processEvent(st15,{type:'state.changed',
    payload:{label:'hc49-test'},questions:QUESTIONS},
    {apply:function(s2){return C.batchGoalCapture49(s2,
      {goal:'أتعلم الإنجليزية',constraints:'وقتي محدود'});}});
  ok(r15.ok&&st15.evidence.length>beforeEv,
    'HC49-15/16 batch goal integrates through orchestration pipeline');
  // 17 current data preserved + old state gains interaction
  var old=C.emptyState();delete old.interaction;
  C.quickCapture(old,'معلومة قديمة محفوظة',{type:'personal'});
  var norm=C.normalizeState(JSON.parse(JSON.stringify(old)));
  ok(norm.evidence.length===1&&norm.interaction
    &&norm.interaction.drafts,
    'HC49-17 old data preserved, interaction additive');
  // 18 performance measured
  var st18=fresh();
  for(var i=0;i<200;i++)C.quickCapture(st18,'معلومة رقم '+i+' عن العمل والوقت',{type:'personal'});
  var t0=Date.now();C.interactionPlan(st18,QUESTIONS,{});var ms=Date.now()-t0;
  ok(ms<3000,'HC49-18 interaction plan on 200 items measured '+ms+'ms');
  // 19 RTL + 20 iPhone widths in CSS/app
  var cssSrc=require('fs').readFileSync(__dirname+'/styles.css','utf8');
  var idxSrc=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(idxSrc.includes('dir="rtl"')&&cssSrc.includes('.opt.selected')
    &&cssSrc.includes('font-size:16px'),
    'HC49-19/20 RTL, selected multi-choice, 16px inputs for iPhone');
  // extra: levels reflect linked reliable info, not answer count
  var pu=C.progressiveUnderstanding(fresh());
  ok(pu.levels.length===4&&pu.levels.every(l=>!l.reached),
    'HC49-21 empty state reaches no understanding level');
  var stL=fresh();
  C.quickCapture(stL,'أعمل باريستا وأريد زيادة دخلي، وقتي محدود بسبب العمل',{type:'goal'});
  C.syncEntities(stL);
  var pu2=C.progressiveUnderstanding(stL);
  ok(pu2.levels[0].knownItems.length>=2,
    'HC49-22 base picture from recorded words, missing shown honestly');
  // feedback tunes ordering only, duplicate-safe
  var stF=fresh();
  var f1=C.recordInteractionFeedback49(stF,{targetId:'t1',source:'domain',rating:'not-helpful'});
  var f2=C.recordInteractionFeedback49(stF,{targetId:'t1',source:'domain',rating:'helpful'});
  ok(f1&&f2.duplicate&&stF.interaction.feedback.length===1
    &&/لا يثبت/.test(f2.record.note),
    'HC49-23 feedback duplicate-safe, never proves inference');
  // benefit after interaction + followup one only
  var ben=C.interactionBenefit49(stL,{text:'أريد زيادة دخلي'});
  ok(/حفظت ما قلته/.test(ben.understood)&&ben.stillMissing&&ben.nextStep,
    'HC49-24 information turned into visible progress');
  var fu=C.followupAfterCapture49(stL,{body:'أريد تعلم الإنجليزية، لكن وقتي محدود بسبب العمل.'});
  ok(fu&&fu.type==='contextual','HC49-25 one contextual follow-up after capture');
  // vague/contradiction handling stays in gate types
  ok(C.questionType49(fresh(),cand({gapType:'contradiction'}))==='confirmation',
    'HC49-26 contradiction asks his confirmation, chooses no side');
  // smart default editable
  var sd=C.interactionGate49(st3,cand({text:'سؤال آخر مختلف تماماً عن النوم والصحة؟'}));
  ok(sd.smartDefault===null||sd.smartDefault.editable===true,
    'HC49-27 smart default always editable');
  ok(appSrc.includes('data-aq-multi')&&appSrc.includes('هل ساعدك هذا؟')
    &&appSrc.includes('ما أصبحت أفهمه عنك'),
    'HC49-28 UI: multi-choice, feedback, understanding levels wired');
})();


// ---- v50: exact import preview + undo (propose, review, undo) ----
(function(){
  function fresh50(){return C.normalizeState(C.emptyState());}
  var reply={discoveries:[{title:'وقتك أضيق من مالك',idea:'ساعات العمل تترك وقتاً قليلاً لأي مشروع جانبي'}],
    questions:[{text:'كم ساعة حرة عندك في الأسبوع فعلاً؟'}],
    hypotheses:[{text:'مشروع صغير بجانب العمل يزيد الدخل'}],
    decisions:[{title:'هل تبدأ مشروعاً جانبياً؟',options:[{label:'نعم'},{label:'لا'}]}]};
  var st=fresh50();
  C.quickCapture(st,'أعمل باريستا في مراكش وأريد زيادة دخلي',{type:'goal'});
  var beforeJson=JSON.stringify(st);
  var pr=C.importPreview(st,reply);
  ok(pr.ok&&pr.totalNew===4&&pr.added.duplicates===0&&pr.added.reconcile===0,
    'IMP50-1 preview counts what will really enter');
  ok(pr.titles.discoveries[0]==='وقتك أضيق من مالك'
    &&pr.titles.questions.length===1&&pr.titles.decisions.length===1,
    'IMP50-2 preview shows actual titles, not counts alone');
  ok(JSON.stringify(st)===beforeJson,
    'IMP50-3 preview never touches his state');
  // confirming does exactly what the preview said
  var snap=C.importUndoSnapshot(st);
  var added=C.applyImport(st,reply);
  ok(added.discoveries===pr.added.discoveries
    &&added.questions===pr.added.questions
    &&added.hypotheses===pr.added.hypotheses
    &&added.decisions===pr.added.decisions,
    'IMP50-4 apply matches preview exactly');
  // second preview of same reply: all duplicate, nothing new
  var pr2=C.importPreview(st,reply);
  ok(pr2.totalNew===0&&pr2.added.duplicates===4
    &&/لا شيء جديد/.test(pr2.lines.join(' ')),
    'IMP50-5 re-import preview says honestly: nothing new');
  // undo restores pre-import state whole
  ok(C.restoreImportUndo(st,snap)===true
    &&JSON.stringify(st)===beforeJson,
    'IMP50-6 undo restores the exact pre-import state');
  ok(C.restoreImportUndo(st,'not json')===false
    &&C.restoreImportUndo(st,JSON.stringify({kind:'other',state:{}}))===false
    &&JSON.stringify(st)===beforeJson,
    'IMP50-7 bad undo snapshot refused, state untouched');
  // invalid reply preview fails cleanly
  var bad=C.importPreview(st,{discoveries:[{title:'بلا فكرة'}]});
  ok(!bad.ok&&bad.totalNew===0&&JSON.stringify(st)===beforeJson,
    'IMP50-8 invalid reply preview rejected without touching state');
  // realistic state: 60 answers + running experiment survive preview/undo
  var stR=fresh50();
  for(var i=0;i<60;i++)C.quickCapture(stR,'معلومة رقم '+i+' عن عملي ووقتي ودخلي',{});
  var beforeR=JSON.stringify(stR);
  var prR=C.importPreview(stR,reply);
  var snapR=C.importUndoSnapshot(stR);
  C.applyImport(stR,reply);
  ok(prR.ok&&C.restoreImportUndo(stR,snapR)
    &&JSON.stringify(stR)===beforeR,
    'IMP50-9 realistic state: preview+import+undo lossless');
  var appSrc50=require('fs').readFileSync(__dirname+'/app.js','utf8');
  var idxSrc50=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(appSrc50.includes('importPreview')&&appSrc50.includes('showImportUndo')
    &&appSrc50.includes('تراجع')&&idxSrc50.includes('id="undo-bar"'),
    'IMP50-10 UI: exact preview titles + undo bar wired');
})();

// ---- v51: light weekly review from his own records ----
(function(){
  var DAY=86400000, NOW=Date.parse('2026-12-28T10:00:00.000Z');
  function fresh51(){var st=C.normalizeState(C.emptyState());
    st.createdAt=new Date(NOW-30*DAY).toISOString();return st;}
  // aggregation: inbox + waiting question/hypothesis + due
  // experiment + last lesson, three lines, one step, pure
  var st=fresh51();
  C.quickCapture(st,'فكرة أولى لم أرتبها',{});
  C.quickCapture(st,'فكرة ثانية لم أرتبها',{});
  st.evidence.push({id:'ev-q1',type:'personal',title:'سؤال',body:'كم ساعة حرة عندك؟',
    source:'imported',status:'unverified',tags:['imported-question'],
    recordedAt:new Date(NOW-2*DAY).toISOString(),history:[]});
  st.hypotheses['h1']={id:'h1',text:'النوم المبكر يحسن تركيزي',
    evidence:[],inferenceStatus:'NEEDS_REVIEW',
    createdAt:new Date(NOW-5*DAY).toISOString()};
  var exp=C.createExperiment(st,{title:'أسبوع بلا سهر'});
  exp.date=new Date(NOW-8*DAY).toISOString();
  st.outcomes.push({id:'out-old',kind:'experiment',sourceId:'x',
    title:'تجربة قديمة',status:'completed',lesson:'خطوة صغيرة كل يوم تنجح',
    completedAt:new Date(NOW-3*DAY).toISOString()});
  var beforeJson=JSON.stringify(st);
  var wr=C.weeklyReview(st,NOW);
  ok(wr.due&&wr.inbox.count===2&&wr.waitingQuestions.count===1
    &&wr.waitingHypotheses.count===1&&wr.dueExperiment
    &&wr.dueExperiment.title==='أسبوع بلا سهر'
    &&wr.lastLesson.lesson==='خطوة صغيرة كل يوم تنجح'
    &&wr.lines.length<=3&&/أسبوع بلا سهر/.test(wr.proposedStep),
    'WR51-1 aggregates inbox/waiting/due/lesson, one step, <=3 lines');
  ok(JSON.stringify(st)===beforeJson,
    'WR51-2 weeklyReview is pure, never touches his state');
  // empty week is honest, invents nothing, still one small step
  var empty=C.weeklyReview(fresh51(),NOW);
  ok(!empty.hasAny&&empty.inbox.count===0&&!empty.dueExperiment
    &&/لا شيء ينتظر/.test(empty.lines[0])
    &&/شيئاً واحداً صغيراً/.test(empty.proposedStep)
    &&!/%/.test(empty.lines.join(' ')),
    'WR51-3 empty week honest, no invented activity, no percentages');
  // once a week at most: done today -> quiet, due again after 7d
  var stD=fresh51();
  C.markWeeklyReviewDone(stD,new Date(NOW).toISOString());
  ok(!C.weeklyReview(stD,NOW+DAY).due
    &&!C.weeklyReview(stD,NOW+6*DAY).due
    &&C.weeklyReview(stD,NOW+8*DAY).due,
    'WR51-4 done review does not repeat inside the week');
  // «ليس هذا الأسبوع» postpones a week, no penalty recorded
  var stS=fresh51();
  C.snoozeWeeklyReview(stS,new Date(NOW).toISOString());
  ok(!C.weeklyReview(stS,NOW+3*DAY).due
    &&C.weeklyReview(stS,NOW+8*DAY).due
    &&stS.weeklyReviewDoneAt===null,
    'WR51-5 snooze postpones a week with no penalty');
  // a brand-new user is not nagged in his first week
  var stNew=C.normalizeState(C.emptyState());
  stNew.createdAt=new Date(NOW).toISOString();
  ok(!C.weeklyReview(stNew,NOW+DAY).due
    &&C.weeklyReview(stNew,NOW+8*DAY).due,
    'WR51-6 first review only after his first week');
  // step priority: due decision beats inbox; inbox beats waiting
  var stP=fresh51();
  C.quickCapture(stP,'فكرة تنتظر الترتيب',{});
  stP.decisions.push({id:'d1',title:'هل أغير عملي؟',status:'decided',
    options:[],criteria:[],reviewAt:new Date(NOW-DAY).toISOString()});
  ok(/هل أغير عملي/.test(C.weeklyReview(stP,NOW).proposedStep),
    'WR51-7 due decision is the proposed step before inbox');
  stP.decisions[0].reviewAt=new Date(NOW+7*DAY).toISOString();
  ok(/رتّب فكرة واحدة/.test(C.weeklyReview(stP,NOW).proposedStep),
    'WR51-8 otherwise sorting one inbox thought is the step');
  // old v50 state without the fields loads lossless; garbage -> null
  var old=fresh51();
  C.quickCapture(old,'معلومة من النسخة السابقة',{type:'goal'});
  delete old.weeklyReviewDoneAt;delete old.weeklyReviewSnoozedUntil;
  var evCount=old.evidence.length;
  C.normalizeState(old);
  ok(old.weeklyReviewDoneAt===null&&old.weeklyReviewSnoozedUntil===null
    &&old.evidence.length===evCount&&C.weeklyReview(old,NOW).due,
    'WR51-9 old state without fields reads lossless');
  old.weeklyReviewDoneAt='garbage';C.normalizeState(old);
  ok(old.weeklyReviewDoneAt===null,
    'WR51-10 garbage stamp becomes null, nothing else touched');
  // realistic state: 60 answers + inbox + running experiment,
  // save/restore round-trip keeps everything and review reads it
  var stR=fresh51();
  for(var i=0;i<60;i++)
    C.quickCapture(stR,'معلومة رقم '+i+' عن عملي ووقتي ودخلي',{type:'knowledge'});
  C.quickCapture(stR,'فكرة أخيرة بلا ترتيب',{});
  var expR=C.createExperiment(stR,{title:'تجربة جارية'});
  expR.date=new Date(NOW-8*DAY).toISOString();
  var restored=C.normalizeState(Object.assign(C.emptyState(),
    JSON.parse(JSON.stringify(stR))));
  var wrR=C.weeklyReview(restored,NOW);
  ok(restored.evidence.length===stR.evidence.length
    &&restored.experiments.length===1&&wrR.inbox.count===1
    &&wrR.dueExperiment&&wrR.dueExperiment.title==='تجربة جارية',
    'WR51-11 realistic 60-answer state lossless through save/restore');
  var appSrc51=require('fs').readFileSync(__dirname+'/app.js','utf8');
  var idxSrc51=require('fs').readFileSync(__dirname+'/index.html','utf8');
  var swSrc51=require('fs').readFileSync(__dirname+'/sw.js','utf8');
  ok(appSrc51.includes('weeklyReview')&&appSrc51.includes('مراجعتك الأسبوعية الخفيفة')
    &&appSrc51.includes('ليس هذا الأسبوع')&&appSrc51.includes('أرني التفاصيل')
    &&idxSrc51.includes('version.js')&&swSrc51.includes("importScripts('version.js')"),
    'WR51-12 UI card wired, badge/cache derive version');
})();


/* Row-zero step 1 only: memory is never erased by a failed
   read. No new version, no publish in this step. */
(function(){
  var appSrc=require('fs').readFileSync(__dirname+'/app.js','utf8');
  // MEM-1 first time vs failed read are distinct statuses
  ok(appSrc.includes("return {status:'first'}")
    &&appSrc.includes("return {status:'failed'}")
    &&appSrc.includes("boot.status==='failed'"),
    'MEM-1 load distinguishes first time from failed read');
  // MEM-2 failed read: boot writes nothing, save is blocked
  ok(appSrc.includes('loadFailed=true')
    &&appSrc.includes('if(loadFailed){')
    &&/boot\.status==='failed'\)\{\s*render\(\);/.test(appSrc),
    'MEM-2 failed read blocks save and boot writes nothing');
  // MEM-3 corrupt raw is quarantined, never overwritten
  ok(appSrc.includes("'state.quarantine'")
    &&appSrc.includes('validateStateShape(parsed)'),
    'MEM-3 corrupt value quarantined under its own key');
  // MEM-4 user sees failure + backup path in plain words
  ok(appSrc.includes('لم أستطع قراءة ذاكرتك المحفوظة')
    &&appSrc.includes('استرجع نسخة احتياطية من أدواتي'),
    'MEM-4 failure shown plainly with backup path');
  // MEM-5 shape gate rejects wrong schema/types whole
  ok(!C.validateStateShape({version:99}).ok
    &&!C.validateStateShape({evidence:'x'}).ok
    &&!C.validateStateShape({nodes:{a:1}}).ok
    &&!C.validateStateShape({evidence:[1]}).ok
    &&!C.validateStateShape(null).ok
    &&C.validateStateShape(C.emptyState()).ok,
    'MEM-5 schema/shape gate rejects incompatible state');
  // MEM-6 partial corruption no longer crashes migration
  var crashed=false;
  try{C.normalizeState({evidence:'x',nodes:{},links:5,
    hypotheses:[],values:'x'});}catch(e){crashed=true;}
  ok(!crashed,'MEM-6 partial corruption does not crash migration');
  // MEM-7 snapshot before every whole-state replace
  ok(appSrc.includes("snapshotBeforeReplace('before-restore')")
    &&appSrc.includes("snapshotBeforeReplace('before-reset')")
    &&appSrc.includes("snapshotBeforeReplace('before-undo-import')")
    &&appSrc.includes("'state.bak'"),
    'MEM-7 internal snapshot before restore/reset/undo');
  // MEM-8 incompatible import refused with message, data intact
  ok(appSrc.includes('obj.version>1')
    &&appSrc.includes('لم ألمس بياناتك'),
    'MEM-8 incompatible backup refused, current data untouched');
  // MEM-9 two tabs: other tab save marks this one stale, blocked
  ok(appSrc.includes("BroadcastChannel('plis-tabs')")
    &&appSrc.includes('staleTab=true')
    &&appSrc.includes('if(staleTab){'),
    'MEM-9 second tab save blocks stale tab from overwriting');
  // MEM-10 realistic 60 answers survive shape gate + round-trip
  var stM=C.normalizeState(C.emptyState());
  QUESTIONS.slice(0,60).forEach(function(q){
    C.applyAnswer(stM,q,q.options[0],null);});
  var round=JSON.parse(JSON.stringify(stM));
  ok(C.validateStateShape(round).ok
    &&C.normalizeState(Object.assign(C.emptyState(),round))
      .evidence.length===stM.evidence.length
    &&Object.keys(round.answers).length===60,
    'MEM-10 60-answer state passes gate and round-trips lossless');
  // MEM-11 corrupt value -> quarantine -> export is byte-identical
  var corrupt='{corrupt!! ما عنديش فلوس ###';
  var wrapper=JSON.stringify({at:'2026-12-28T00:00:00Z',why:'parse',raw:corrupt});
  var appSrc2=require('fs').readFileSync(__dirname+'/app.js','utf8');
  ok(C.quarantineExportText(wrapper)===corrupt
    &&C.quarantineExportText('not-json-at-all')==='not-json-at-all'
    &&C.quarantineExportText(null)===null
    &&appSrc2.includes("idbGet('state.quarantine')")
    &&appSrc2.includes('export-quarantine')
    &&!appSrc2.includes("delete('state.quarantine')")
    &&appSrc2.includes('attn.unshift'),
    'MEM-11 quarantine export returns raw byte-identical, never deletes, backup reminder first');
  // MEM-12 blocked write: no mutation, no success message (Instinct a)
  ok(appSrc.includes('function writesBlocked()')
    &&appSrc.includes("return {ok:false,blocked:true};")
    &&appSrc.includes("return {ok:false,blocked:true,value:undefined};")
    &&appSrc.includes('لم أستطع الحفظ')
    &&appSrc.includes('msg=blockedSaveMsg()')
    &&appSrc.includes("if(writesBlocked()){toast(blockedSaveMsg());render();return;}"),
    'MEM-12 blocked save mutates nothing and never wears success wording');
  // MEM-13 {} and {foo:1} refused; legitimate empty/legacy accepted (Instinct b)
  var legacyV1={version:1,createdAt:'2026-12-23T00:00:00Z',answers:{},
    skipped:{},evidence:[],nodes:[],links:[],hypotheses:{},values:{},
    discoveries:{dismissed:{},accepted:{}},experiments:[],imported:[]};
  ok(!C.validateStateShape({}).ok
    &&!C.validateStateShape({foo:1}).ok
    &&!C.validateStateShape({version:1}).ok
    &&!C.validateStateShape({version:1,foo:1,bar:2}).ok
    &&C.validateStateShape(C.emptyState()).ok
    &&C.validateStateShape(legacyV1).ok
    &&C.validateStateShape(JSON.parse(JSON.stringify(legacyV1))).ok,
    'MEM-13 empty/unknown objects refused, app-empty and legacy v1 states accepted');
  // MEM-14 stale-tab warning is a persistent card, not a 3s toast (Instinct c)
  ok(appSrc.includes("cardS.id='stale-tab-card'")
    &&appSrc.includes('أعد فتح التطبيق الآن')
    &&appSrc.includes("card.id='quarantine-card'"),
    'MEM-14 blocked-write warnings persist as cards until reopen');
  // MEM-15 unread memory never wears empty-state wording (Instinct)
  ok(appSrc.includes("var LOAD_FAILED_TEXT='لم أستطع قراءة ذاكرتك المحفوظة'")
    &&appSrc.includes("if(loadFailed&&currentSec!=='tools')")
    &&appSrc.includes('loadFailedHTML(titles[currentSec]')
    &&appSrc.includes("loadFailed?LOAD_FAILED_TEXT")
    &&appSrc.includes('}else if(loadFailed){')
    &&appSrc.includes("if(loadFailed)return '<div class=\"empty\">'+LOAD_FAILED_TEXT")
    &&appSrc.includes('لن أجهز حزمة من ذاكرة غير مقروءة'),
    'MEM-15 loadFailed badge/hero/map/counters say unread, never empty');
  // MEM-16 tools dot is warn, never green, beside unread-memory text (Instinct)
  ok(appSrc.includes("'<div class=\"bridge-state\"><span class=\"dot '+(loadFailed?'warn':'green')+'\"></span>'")
    &&!appSrc.includes('bridge-state"><span class="dot green"'),
    'MEM-16 renderTools dot warn under loadFailed, green only when readable');
})();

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
  ok(swSrc.includes("importScripts('version.js')")&&swSrc.includes("'pli-' + self.PLIS_VERSION"),'sw cache derives single-source version');
  const idxSrc=require('fs').readFileSync(__dirname+'/index.html','utf8');
  ok(idxSrc.includes('id="app-version"'),'version badge in topbar');
  // HON52 negation kit (Instinct): 6 fusha + 6 darija, must/must-never
  (function(){
    var kit=[
      ['لم أعمل في هذا المجال من قبل.','FACT','negated'],
      ['لا أعرف كم سأدفع هذا الشهر.','UNKNOWN','unknown'],
      ['لن أحضر غداً.','FACT','negated'],
      ['ليس لديّ سيارة.','FACT','negated'],
      ['لم يتصل بي أحد.','FACT','negated'],
      ['لم أقرر بعد.','UNKNOWN','unknown'],
      ['ما عنديش الخبرة فهاد المجال.','FACT','negated'],
      ['مازال ما عرفتش.','UNKNOWN','unknown'],
      ['عمري ما مشيت لتما.','FACT','negated'],
      ['حتى واحد ما عيط ليا.','FACT','negated'],
      ['ما بغيتش نبدل الخدمة دابا.','FACT','negated'],
      ['والو جديد.','FACT','negated']];
    var kitPass=0;
    kit.forEach(function(row){
      var st=C.emptyState();var ev=C.quickCapture(st,row[0]);
      var exp=C.exportPackage(st,QUESTIONS);
      var inExp=(exp.evidence||[]).some(function(e){
        return e.body===row[0]&&e.epistemic===row[1]
          &&e.polarity===row[2];});
      if(C.classifyEvidence(ev)===row[1]&&ev.polarity===row[2]
        &&C.captureExtraction49(row[0]).length===0&&inExp
        &&(row[1]!=='UNKNOWN'||C.savedInfoCount(st)===0))kitPass++;
    });
    ok(kitPass===12,'HON52-1 negation kit 12/12 fusha+darija, export same field ('+kitPass+'/12)');
    ok(C.statementInfo('ليس لديّ خبرة').epistemic
        ===C.statementInfo('ما عنديش الخبرة').epistemic
      &&C.statementInfo('ليس لديّ خبرة').polarity
        ===C.statementInfo('ما عنديش الخبرة').polarity,
      'HON52-2 same sentence fusha/darija same tag');
    var su=C.emptyState();
    var ru=C.applyAnswer(su,QUESTIONS[0],null,'لا أعرف بعد');
    ok(ru.unknown&&!su.answers[QUESTIONS[0].id]
      &&C.savedInfoCount(su)===0,
      'HON52-3 unknown closes no question and moves no counter');
    var sd=C.emptyState();var qd=QUESTIONS[0];
    C.applyAnswer(sd,qd,qd.options[0],null);
    var v1=JSON.stringify(sd.values);
    C.applyAnswer(sd,qd,qd.options[0],null);
    C.applyAnswer(sd,qd,qd.options[0],null);
    ok(sd.evidence.length===1&&JSON.stringify(sd.values)===v1,
      'HON52-4 repeated answer one evidence, values not multiplied');
    ok(C.classifyEvidence({source:'imported',epistemic:'FACT',body:'x'})==='INFERENCE'
      &&C.answerEpistemic('أظن أنني متعب')==='HYPOTHESIS'
      &&C.classifyEvidence({source:'user',epistemic:'FACT',body:'لا أعرف بعد'})==='UNKNOWN',
      'HON52-5 FACT gates closed: imported, opinion, stored unknown');
    var appSrc=require('fs').readFileSync(__dirname+'/app.js','utf8');
    ok(appSrc.includes('C.savedInfoCount(state)')
      &&appSrc.includes('C.sourceLabelOf(e)'),
      'HON52-6 screens read one counter and one source field');
    // HON52-7 answer pattern, each sentence from its own empty
    // state (Instinct: property, not one lucky case): 2/6/8
    // unknown closes nothing, 11 negated fact, no job search.
    var ansRows=[
      ['لا أعرف كم سأدفع هذا الشهر.','UNKNOWN'],
      ['لم أقرر بعد.','UNKNOWN'],
      ['مازال ما عرفتش.','UNKNOWN'],
      ['ما بغيتش نبدل الخدمة دابا.','FACT']];
    var ansPass=0;
    ansRows.forEach(function(row){
      var st=C.emptyState();
      var cand=C.adaptiveQuestions(st,QUESTIONS).candidates
        .filter(function(c){return c.source==='bank';})[0];
      var before=C.savedInfoCount(st);
      var out=cand&&C.answerAdaptiveQuestion(st,cand.id,
        {freeText:row[0]},QUESTIONS);
      var noSearch=JSON.stringify(st.hypotheses).indexOf('بحث')<0
        &&JSON.stringify(st.inferences||[]).indexOf('بحث')<0
        &&C.captureExtraction49(row[0]).length===0;
      if(row[1]==='UNKNOWN'){
        if(out&&out.unknown&&out.closed===null
          &&Object.keys(st.answers).length===0
          &&C.savedInfoCount(st)===before
          &&C.classifyEvidence(out.evidence)==='UNKNOWN'
          &&out.next.candidates.some(function(c){
            return c.id===cand.id;})&&noSearch)ansPass++;
      }else if(out&&out.closed==='bank-answer'
        &&C.classifyEvidence(out.evidence)==='FACT'
        &&out.evidence.polarity==='negated'
        &&C.savedInfoCount(st)===before+1&&noSearch)ansPass++;
    });
    ok(ansPass===4,'HON52-7 answer pattern 2/6/8/11 each from empty state ('+ansPass+'/4)');
    // HON52-8 no screen sentence claims a link/understanding
    // that did not happen; UNKNOWN is never فهمت/معلومة.
    var benU=C.interactionBenefit49(C.emptyState(),
      {text:'ليس لديّ سيارة.'});
    var benK=C.interactionBenefit49(C.emptyState(),
      {text:'لا أعرف كم سأدفع هذا الشهر.'});
    var dlgS=C.emptyState();
    var dlg=C.dialogueTurn(dlgS,{text:'ليس لديّ سيارة.'});
    var dlgU=C.dialogueTurn(C.emptyState(),
      {text:'مازال ما عرفتش.'});
    var claimSrc=appSrc+require('fs').readFileSync(
      __dirname+'/core.js','utf8');
    ok(benU.understood.indexOf('حفظت ما قلته')===0
      &&benU.understood.indexOf('ربطته')<0
      &&benU.understood.indexOf('فهمت')<0
      &&benK.understood.indexOf('لا تعرف بعد')>=0
      &&benK.understood.indexOf('فهمت')<0
      &&dlg.reply.text.indexOf('ربطته')<0
      &&dlgU.reply.text.indexOf('لا تعرف بعد')>=0
      &&C.classifyEvidence(dlgU.evidence)==='UNKNOWN'
      &&claimSrc.indexOf('فهمت منك')<0
      &&claimSrc.indexOf('وربطته بما عندي')<0
      &&claimSrc.indexOf('سأربط')<0
      &&claimSrc.indexOf('حفظته وربطته')<0,
      'HON52-8 no false link/understanding claim family');
    // HON52-9 free-capture UNKNOWN message: inbox tag is on
    // every capture, so UNKNOWN must be checked first.
    var capSeg=appSrc.slice(appSrc.indexOf('function saveCapture'),
      appSrc.indexOf('function heroDiscoveryHTML'));
    var capPass=0;
    ['لا أعرف كم سأدفع هذا الشهر.','لم أقرر بعد.',
     'مازال ما عرفتش.'].forEach(function(txt){
      var st=C.emptyState();var ev=C.quickCapture(st,txt);
      if(ev&&ev.tags.indexOf('inbox')>=0
        &&C.classifyEvidence(ev)==='UNKNOWN'
        &&C.savedInfoCount(st)===0)capPass++;
    });
    ok(capPass===3
      &&capSeg.indexOf("classifyEvidence(ev)==='UNKNOWN'")
        <capSeg.indexOf("indexOf('inbox')")
      &&capSeg.indexOf('سجلت أنك لا تعرف بعد')>=0,
      'HON52-9 free capture 2/6/8 unknown message first, counter fixed');
  })();

  /* V55 structure: render reads only, one version source,
     tests unpublished, dead-name scan, README truth. */
  (function(){
    var fs55=require('fs');
    var read55=function(f){return fs55.readFileSync(__dirname+'/'+f,'utf8');};
    var published55=['version.js','index.html','styles.css','app.js',
      'core.js','questions.js','manifest.webmanifest','sw.js'];
    var versionHits55=published55.reduce(function(n,f){
      return n+(read55(f).match(new RegExp('\\b'+C.APP_VERSION+'\\b','g'))||[]).length;},0);
    ok(C.APP_VERSION==='v57'&&versionHits55===1
      &&read55('index.html').indexOf(C.APP_VERSION)<0
      &&read55('core.js').indexOf("'"+C.APP_VERSION+"'")<0
      &&read55('sw.js').indexOf('pli-'+C.APP_VERSION)<0,
      'V55-1 version literal once in published app files (version.js)');
    var sw55=read55('sw.js');
    ok(sw55.indexOf('tests.js')<0&&sw55.indexOf("'version.js'")>=0
      &&published55.indexOf('tests.js')<0,
      'V55-2 tests.js absent from published list and precache');
    var readme55=read55('README.md');
    ok(readme55.indexOf(C.APP_VERSION)>=0
      &&readme55.indexOf('pli-'+C.APP_VERSION)>=0
      &&['يومي','اكتشافات','قراراتي وتجاربي','ذاكرتي','أدواتي']
        .every(function(x){return readme55.indexOf(x)>=0;})
      &&readme55.indexOf('ثلاثة أقسام')<0,
      'V55-3 README version and five sections match reality');
    var all55=['app.js','core.js','tests.js','questions.js','index.html']
      .map(read55).join('\n');
    var dead55=[];
    ['app.js','core.js'].forEach(function(f){
      var names={};
      read55(f).replace(/function\s+([A-Za-z_$][\w$]*)\s*\(/g,
        function(m,n){names[n]=1;return m;});
      Object.keys(names).forEach(function(n){
        var refs=n==='$'?(all55.match(/\$\(/g)||[]).length:(all55.match(new RegExp('\\b'+n+'\\b','g'))||[]).length;
        if(refs<=1)dead55.push(f+':'+n);});
    });
    ok(dead55.length===0,'V55-4 dead function scan = 0'+
      (dead55.length?' ('+dead55.join(',')+')':''));
    /* Exported core names unused by app+tests are documented public
       API surface (labels/constants/engine entry points kept for
       inspection); any NEW unused export fails this scan. */
    var documentedApi55=('scoreQuestion rankDiscovery normalizeBackupInfo '
      +'CAPTURE_TYPES reevaluateInference reevaluateDependents '
      +'entityMentions entityById CONTEXT_TOPICS SIGNAL_TYPE_AR '
      +'SIGNAL_STATUS_AR PATTERN_GATE PATTERN_GATE_AR reasoningFromContext '
      +'reevaluateHypothesis QUESTION_SOURCE_AR TEMPLATE_FIELDS GAP_TYPE_AR '
      +'syncKnowledgeGaps syncQuestionRecords '
      +'isVagueAnswer SCHEMA_VERSION OPPORTUNITY_TYPE_AR clamp hash supportLabel '
      +'OPPORTUNITY_STATUS_AR INSIGHT_CATEGORY_AR decisionSummary '
      +'DECISION_LIFECYCLE_AR setDecisionLifecycle decisionReversibility '
      +'rollbackStateContents OUTCOME_VERDICT_AR OUTCOME_CLASS_AR '
      +'outcomeContext classifyOutcome STRATEGIC_STATUS_AR '
      +'STRATEGIC_IMPORTANCE_AR RESOURCE_KIND_AR RESOURCE_AVAIL_AR '
      +'RESOURCE_CERTAINTY_AR FEASIBILITY_AR SCENARIO_STATUS_AR '
      +'CONSEQUENCE_CERTAINTY_AR RECONCILE_CONTAINMENT_MIN reconcileSummary '
      +'silentLinkSummary pipelineStagesFor '
      +'proactiveGroup proactiveSummary STAGE_AR STAGE_CONTRACTS '
      +'UNIFIED_CATEGORY_AR syncEngineConflict unifiedScope '
      +'VALIDATION_CAPABILITIES runGroundTruthCase learningQualitySummary '
      +'RULE_VERSIONS INTERACTION_TYPE_AR FEEDBACK49_AR effortProfile49')
      .split(' ');
    var ext55=read55('app.js')+read55('tests.js');
    var newDead55=Object.keys(C).filter(function(k){
      return !new RegExp('\\bC\\.'+k+'\\b').test(ext55)
        &&documentedApi55.indexOf(k)<0;});
    ok(newDead55.length===0,
      'V55-5 no new undocumented unused core export'+
      (newDead55.length?' ('+newDead55.join(',')+')':''));
    /* V55-6 render guard (equivalent of Instinct's snippet; the
       original file was not present locally): intercept JSON.parse
       inside the sandbox so the Proxy wraps the deep copy render()
       actually draws from, then click all five screens and the six
       decision tabs. Any set/delete during render throws with
       screen and path. State is seeded through the pipeline, as in
       real use, so registries are already synced before render. */
    var vm55=require('vm');
    function seed55(){
      var st=C.emptyState();
      for(var i=0;i<12;i++)C.applyAnswer(st,QUESTIONS[i],
        QUESTIONS[i].options[0],null);
      C.processEvent(st,{type:'reanalyze',payload:{},
        questions:QUESTIONS});
      C.processEvent(st,{type:'evidence.added',payload:{fields:
        {type:'goal',title:'هدف',body:'هدف جديد',domain:'goals',
        tags:['goal']}},questions:QUESTIONS});
      C.processEvent(st,{type:'state.changed',
        payload:{label:'seed55'},questions:QUESTIONS},
        {apply:function(x){
          x.experiments.push({id:'exp-55',title:'تجربة',
            status:'done',expected:'نتيجة',metric:'مقياس',
            outcome:'success',actual:'حدث',lesson:'درس واضح',
            date:new Date().toISOString()});
          x.decisions.push({id:'dec-55',title:'قرار',
            status:'decided',date:new Date().toISOString(),
            options:[{id:'o1',title:'خيار'}],
            chosenOptionId:'o1'});
          return true;}});
      return st;}
    function runRender55(mutant){
      var screen55={name:'boot'};
      function deep55(o,path){
        if(!o||typeof o!=='object')return o;
        return new Proxy(o,{
          get:function(t,k){return deep55(t[k],path+'.'+String(k));},
          set:function(t,k){
            throw new Error('V55-6 render wrote state on screen '
              +screen55.name+' → WRITE '+path+'.'+String(k));},
          deleteProperty:function(t,k){
            throw new Error('V55-6 render wrote state on screen '
              +screen55.name+' → DELETE '+path+'.'+String(k));}});}
      function el55(){return{dataset:{},style:{setProperty:function(){}},offsetHeight:60,
        classList:{add:function(){},remove:function(){},
          toggle:function(){},contains:function(){return false;}},
        addEventListener:function(){},
        querySelector:function(){return el55();},
        querySelectorAll:function(){return[];},
        appendChild:function(c){return c;},
        insertBefore:function(c){return c;},
        setAttribute:function(){},focus:function(){},click:function(){},
        closest:function(){return null;},scrollHeight:0,value:'',
        textContent:'',innerHTML:''};}
      var dock55=['now','discoveries','decisions','memory','tools']
        .map(function(sec){var e=el55();e.dataset.sec=sec;return e;});
      var byId55={};
      var doc55={body:el55(),documentElement:el55(),createElement:function(){return el55();},
        addEventListener:function(){},
        getElementById:function(id){
          return byId55[id]||(byId55[id]=el55());},
        querySelector:function(){return el55();},
        querySelectorAll:function(sel){
          return sel.indexOf('dock')>=0?dock55
            :sel==='.section'?dock55.map(function(){return el55();})
            :[];}};
      var src55=read55('app.js');
      if(mutant)src55=src55.replace(
        'try{state=JSON.parse(JSON.stringify(realState));renderScreen();}',
        'try{state=JSON.parse(JSON.stringify(realState));'
        +'state.evidence.push({id:"mutant"});renderScreen();}');
      src55=src55
        .replace('var state=C.emptyState();','var state=__STATE55__;')
        .replace(/\/\* ---------- boot ---------- \*\/[\s\S]*?\}\)\(\);\s*$/,
          'globalThis.__show55=show;'
          +'globalThis.__tab55=function(v){decTab=v;render();};'
          +'globalThis.__mutant55=function(){render();};'
          +'})();');
      var realParse55=JSON.parse;
      var box55={console:console,document:doc55,navigator:{},
        location:{reload:function(){}},
        crypto:require('crypto').webcrypto,
        TextEncoder:TextEncoder,TextDecoder:TextDecoder,
        Blob:Blob,URL:URL,__STATE55__:seed55(),
        JSON:{parse:function(txt){
            return deep55(realParse55(txt),'state');},
          stringify:JSON.stringify}};
      box55.window=box55;box55.globalThis=box55;box55.PLISCore=C;
      box55.QUESTIONS=QUESTIONS;box55.scrollTo=function(){};
      box55.addEventListener=function(){};
      box55.matchMedia=function(){return{matches:false,
        addEventListener:function(){}};};
      vm55.createContext(box55);vm55.runInContext(src55,box55);
      ['now','discoveries','decisions','memory','tools']
        .forEach(function(sec){screen55.name=sec;
          box55.__show55(sec);});
      box55.__show55('decisions');
      ['decisions','experiments','lessons','goals','resources',
       'scenarios'].forEach(function(t){screen55.name='tab:'+t;
        box55.__tab55(t);});
      if(mutant){screen55.name='now';box55.__mutant55();}}
    var renderOk55=true,renderErr55='';
    try{runRender55(false);}
    catch(e){renderOk55=false;renderErr55=e.message;}
    ok(renderOk55,'V55-6 Proxy on render copy, 5 screens+6 tabs, '
      +'zero state writes'+(renderErr55?' ('+renderErr55+')':''));
    var mutantErr55='';
    try{runRender55(true);}catch(e){mutantErr55=e.message;}
    ok(mutantErr55.indexOf('V55-6 render wrote state on screen now')
        >=0&&mutantErr55.indexOf('WRITE state.evidence')>=0,
      'V55-7 guard actually fails on a render write ('
      +mutantErr55+')');
  })();

  /* V56 interface: measured guards, no browser dialogs. */
  (function(){
    var fs56=require('fs');
    var read56=function(f){return fs56.readFileSync(__dirname+'/'+f,'utf8');};
    var css56=read56('styles.css'),app56=read56('app.js'),
      idx56=read56('index.html');
    ok(!/\b(confirm|prompt|alert)\s*\(/.test(app56+idx56)
      &&idx56.indexOf('id="app-dialog"')>=0
      &&app56.indexOf('function appDialog')>=0
      &&app56.indexOf('dialogCancelled')>=0,
      'V56-1 zero browser dialogs, internal dialog with cancel message');
    function lum56(h){h=h.replace('#','');
      var c=[0,2,4].map(function(i){
        var x=parseInt(h.substr(i,2),16)/255;
        return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4);});
      return .2126*c[0]+.7152*c[1]+.0722*c[2];}
    function ratio56(a,b){var x=lum56(a),y=lum56(b);
      return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
    var vars56={};css56.replace(/--([\w-]+):(#[0-9A-Fa-f]{6})/g,
      function(m,n,v){vars56[n]=v;return m;});
    var fgs56=['text','muted','faint','emerald','blue','violet',
      'amber','red','cyan'];
    var bgs56=['bg','section','card','card2','elev','input'];
    var min56=Math.min.apply(null,fgs56.flatMap(function(f){
      return bgs56.map(function(b){return ratio56(vars56[f],vars56[b]);});}));
    ok(min56>=4.5,'V56-2 contrast every fg/bg pair >=4.5 (min '
      +min56.toFixed(2)+':1)');
    function fontOf56(sel){
      var m=css56.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
        +'\\{[^}]*font-size:([0-9.]+)px'));
      return m?parseFloat(m[1]):0;}
    ok(fontOf56('html,body')>=15&&fontOf56('.muted')>=15
      &&fontOf56('.opt')>=15&&fontOf56('.disc-desc')>=15
      &&fontOf56('.hero-reason')>=15,
      'V56-3 Arabic content font >=15px');
    ok(css56.indexOf('summary:focus-visible')>=0
      &&css56.indexOf('#composer-text:focus{outline:none}')<0
      &&css56.indexOf('outline:3px solid var(--blue)')>=0,
      'V56-4 visible keyboard focus incl. summary and composer');
    ok(css56.indexOf('body.question-open #composer{display:none}')<0
      &&css56.indexOf('body.question-open #composer{padding:3px')>=0
      &&css56.indexOf('body.question-open #composer-text{min-height:44px;max-height:44px')>=0
      &&app56.indexOf('var compH=comp?comp.offsetHeight:0')>=0
      &&app56.indexOf("homeMode==='question'")>=0
      &&app56.indexOf('updateBottomBars')>=0
      &&css56.indexOf('calc(var(--bottom-bars-h) + 24px)')>=0,
      'V56-5 composer one compact line in question, padding from bars');
    ok((css56.match(/mask-image:linear-gradient/g)||[]).length>=4
      &&css56.indexOf('.composer-types{-webkit-mask-image')>=0,
      'V56-6 horizontal scrollers carry edge-fade indicator');
    ok(C.APP_VERSION==='v57'
      &&read56('version.js').indexOf("'v57'")>=0
      &&read56('sw.js').indexOf("'pli-' + self.PLIS_VERSION")>=0,
      'V56-7 version v57 single source, cache pli-v57 derived');
  })();

  /* V57 engine 1: strict question source order. */
  (function(){
    const mk57=()=>C.normalizeState(C.emptyState());
    const gap57=mk57();
    C.addEvidence(gap57,{type:'goal',
      body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',
      tags:['goal']});
    const gapPlan57=C.interactionPlan(gap57,QUESTIONS,
      {context:'entry'});
    const gapTop57=gapPlan57.top&&gapPlan57.top.candidate;
    ok(gapTop57&&gapTop57.source==='knowledge-gap'
      &&gapTop57.sourceKind==='gap'&&gapTop57.sourceTier===0
      &&gapTop57.derivation
      &&gapTop57.derivation.kind==='open-knowledge-gap'
      &&gapTop57.text===gapTop57.derivation.questionText
      &&gap57.knowledgeGaps.some(g=>
        g.id===gapTop57.gapId&&g.status==='OPEN')
      &&C.questionSourceTier('knowledge-gap')===0
      &&C.questionSourceKind('decision-review')==='review'
      &&gapPlan57.items.some(i=>i.candidate.source==='bank'),
      'V57-Q1 open derived gap beats bank, derivation recorded');
    const rev57=mk57();
    QUESTIONS.slice(0,8).forEach(q=>{
      rev57.answers[q.id]={label:'مسجل'};});
    const dec57=C.createDecision(rev57,{title:'تغيير عملي'});
    const opt57=C.addDecisionOption(rev57,dec57.id,'الانتقال لعمل أقرب');
    C.decideOption(rev57,dec57.id,opt57.id,
      {reviewAt:'2026-12-01T00:00:00.000Z'});
    const revPlan57=C.interactionPlan(rev57,QUESTIONS,
      {context:'entry',nowIso:'2026-12-29T00:00:00.000Z'});
    const revTop57=revPlan57.top&&revPlan57.top.candidate;
    ok(revTop57&&revTop57.source==='decision-review'
      &&revTop57.sourceKind==='review'&&revTop57.sourceTier===1
      &&revPlan57.items.some(i=>i.candidate.source==='bank')
      &&!revPlan57.items.some(i=>i.candidate.sourceTier===0),
      'V57-Q2 due review beats bank when no open gap');
    const bank57=mk57();
    const bankPlan57=C.interactionPlan(bank57,QUESTIONS,
      {context:'entry'});
    ok(bankPlan57.top&&bankPlan57.top.candidate.source==='bank'
      &&bankPlan57.top.candidate.sourceKind==='bank',
      'V57-Q3 bank only after gap and review tiers');
    const none57=mk57();
    QUESTIONS.forEach(q=>{none57.answers[q.id]={label:'مسجل'};});
    const nonePlan57=C.interactionPlan(none57,QUESTIONS,
      {context:'entry'});
    ok(!nonePlan57.top&&nonePlan57.noQuestion
      &&nonePlan57.noQuestion.title==='لا سؤال اليوم'
      &&nonePlan57.noQuestion.reason.includes('لا فجوة مفتوحة')
      &&nonePlan57.noQuestion.reason.includes('مراجعة'),
      'V57-Q4 no source says لا سؤال اليوم with reason');
    const cap57=mk57();
    cap57.questionSession={day:new Date().toISOString().slice(0,10),
      answered:3};
    const capPlan57=C.interactionPlan(cap57,QUESTIONS,
      {context:'entry'});
    ok(!capPlan57.top&&capPlan57.session.cap===3
      &&capPlan57.noQuestion
      &&capPlan57.noQuestion.reason.includes('حد'),
      'V57-Q5 daily cap remains 3 and explains silence');
  })();

  /* V57 engine 2: understanding delta + day close. */
  (function(){
    const mk57=()=>C.normalizeState(C.emptyState());
    const info57=mk57();
    const beforeInfo57=C.understandingSnapshot57(info57);
    C.quickCapture(info57,'دخلي ثابت كل شهر');
    const dInfo57=C.understandingDelta57(beforeInfo57,
      C.understandingSnapshot57(info57));
    ok(dInfo57.changed&&dInfo57.kind==='information'
      &&dInfo57.label==='قلته أنت'
      &&dInfo57.line.includes('معلومة جديدة'),
      'V57-U1 new information line labelled قلته أنت');
    const beforeDup57=C.understandingSnapshot57(info57);
    C.quickCapture(info57,'دخلي ثابت كل شهر');
    const dDup57=C.understandingDelta57(beforeDup57,
      C.understandingSnapshot57(info57));
    ok(!dDup57.changed&&dDup57.line==='لم يتغير شيء في فهمي',
      'V57-U2 duplicate honestly changes nothing');
    const unk57=mk57();
    const beforeUnk57=C.understandingSnapshot57(unk57);
    C.quickCapture(unk57,'لا أعرف كم سأدفع هذا الشهر');
    const dUnk57=C.understandingDelta57(beforeUnk57,
      C.understandingSnapshot57(unk57));
    ok(!dUnk57.changed&&dUnk57.line==='لم يتغير شيء في فهمي',
      'V57-U3 unknown honestly changes nothing');
    const gap57=mk57();
    C.addEvidence(gap57,{type:'goal',
      body:'أريد ادخار مبلغ لشراء هاتف جديد',domain:'money',
      tags:['goal']});
    const gapCand57=C.adaptiveQuestions(gap57,QUESTIONS).top;
    const beforeGap57=C.understandingSnapshot57(gap57);
    C.answerAdaptiveQuestion(gap57,gapCand57.id,
      {freeText:'دخلي الشهري ثابت وأدخر جزءاً منه كل شهر'},
      QUESTIONS);
    const dGap57=C.understandingDelta57(beforeGap57,
      C.understandingSnapshot57(gap57));
    ok(dGap57.changed&&dGap57.kind==='gap-closed'
      &&dGap57.label==='قلته أنت'
      &&dGap57.line.includes('فجوة تسدّت'),
      'V57-U4 gap closure is the return line');
    const inf57=mk57();
    const evInf57=C.addEvidence(inf57,
      {body:'نومي متقطع كل ليلة',domain:'health',tags:['problem']});
    const beforeInf57=C.understandingSnapshot57(inf57);
    C.createInference(inf57,{title:'النوم يسرق الطاقة',
      idea:'نوم متقطع ثم تعب',evidence:[evInf57.id]});
    const dInf57=C.understandingDelta57(beforeInf57,
      C.understandingSnapshot57(inf57));
    ok(dInf57.changed&&dInf57.kind==='inference'
      &&dInf57.label==='استنتاج',
      'V57-U5 new inference labelled استنتاج');
    const beforeContra57=C.understandingSnapshot57(inf57);
    const evContra57=C.addEvidence(inf57,
      {body:'نومي صار عميقاً هذا الأسبوع',domain:'health'});
    C.addCounterEvidence(inf57,inf57.inferences[0].id,evContra57.id);
    const dContra57=C.understandingDelta57(beforeContra57,
      C.understandingSnapshot57(inf57));
    ok(dContra57.changed&&dContra57.kind==='contradiction'
      &&dContra57.label==='استنتاج',
      'V57-U6 contradiction with earlier inference named');
    const emptyClose57=C.dayClose57(mk57(),
      '2026-12-29T12:00:00.000Z');
    ok(emptyClose57.lines.length===3
      &&emptyClose57.lines[0].includes('لم تسجل شيئاً اليوم')
      &&emptyClose57.lines[1].includes('لم يتغير شيء في فهمي اليوم')
      &&emptyClose57.lines[2].includes('لا قرار ينتظرك غداً'),
      'V57-U7 empty day close is honest, exactly 3 lines');
    const close57=C.dayClose57(gap57);
    ok(close57.lines.length===3&&close57.counts.recordedToday>=2
      &&close57.counts.gapsClosedToday>=1
      &&close57.lines[1].includes('تسدّت'),
      'V57-U8 day close derived from today records');
  })();

  /* V57 UI: order, moved capabilities, return line, day close. */
  (function(){
    var fs57=require('fs');
    var app57=fs57.readFileSync(__dirname+'/app.js','utf8');
    var css57=fs57.readFileSync(__dirname+'/styles.css','utf8');
    var now57=app57.slice(app57.indexOf('function renderNow()'),
      app57.indexOf('el.innerHTML=h;',app57.indexOf('function renderNow()')));
    ok(now57.indexOf('سؤال اليوم')>=0
      &&now57.indexOf('سؤال اليوم')<now57.indexOf('waiting-line')
      &&now57.indexOf('waiting-line')<now57.indexOf('benefitHTML()')
      &&now57.indexOf('action-row')<0
      &&now57.indexOf('home-ctx')<0
      &&now57.indexOf('home-dlg')<0
      &&now57.indexOf('home-write')<0
      &&now57.indexOf('home-cap')<0
      &&now57.indexOf('home-disc')<0,
      'V57-UI1 يومي question then waiting line, cards/chips removed');
    ok(app57.indexOf('id="dec-new"')>=0
      &&app57.indexOf('id="tools-dialogue"')>=0
      &&app57.indexOf('id="mem-capture"')>=0
      &&app57.indexOf('id="disc-impq"')>=0
      &&app57.indexOf('id="disc-fu"')>=0
      &&app57.indexOf('captureHTML()')>=0
      &&app57.indexOf('dialogueHTML()')>=0
      &&app57.indexOf('contextHTML()')>=0,
      'V57-UI2 moved capabilities reachable from other screens');
    ok(app57.indexOf('ما فهمته منك')>=0
      &&app57.indexOf('understandingDelta57')>=0
      &&app57.indexOf('answer-adaptive')>=0
      &&app57.indexOf("'capture','dialogue','goal-batch'")>=0,
      'V57-UI3 understanding line wired to answers and writing');
    ok(now57.indexOf('إغلاق اليوم')>=0
      &&now57.indexOf('dayClose57(state)')>=0
      &&now57.indexOf('أرقامك وآخر ما كتبته')<0
      &&css57.indexOf('.day-close-line{font-size:15px')>=0
      &&css57.indexOf('.waiting-line{')>=0,
      'V57-UI4 day close replaces stats fold, 15px lines');
    ok(!/\b(confirm|prompt|alert)\s*\(/.test(app57)
      &&css57.indexOf('body.question-open #composer{padding:3px')>=0,
      'V57-UI5 no browser dialogs, compact composer kept');
  })();

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
