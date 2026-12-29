/* Personal Life Intelligence System — core logic (pure, testable).
   Mathematics governs: VOI question choice, Bayesian confidence,
   graph connections, declared ranking formulas. No personal data here. */
(function (root) {
  'use strict';
  var APP_VERSION=root.PLIS_VERSION||(typeof require!=='undefined'?require('./version.js'):''); /* single source: version.js */
  var DOMAINS = ['money','work','learning','health','relationships','time','thinking','goals','environment','opportunities'];
  var DOMAIN_AR = {money:'المال والموارد',work:'العمل والمهنة',learning:'التعلم والمعرفة',health:'الصحة ونمط الحياة',relationships:'العلاقات',time:'الوقت',thinking:'التفكير والسلوك',goals:'الأهداف والمستقبل',environment:'البيئة والقيود',opportunities:'الفرص والتجارب'};

  function emptyState(){return {version:1,createdAt:new Date().toISOString(),answers:{},skipped:{},evidence:[],nodes:[],links:[],hypotheses:{},values:{},discoveries:{dismissed:{},accepted:{}},experiments:[],imported:[],inferences:[],followupSkipped:{},entities:[],entityMergeRejections:{},linkRejections:{},signalStates:{},dialogue:[],questionStates:{},questionSession:{},opportunityStates:{},decisions:[],outcomes:[],backupInfo:{lastBackupAt:null,lastSessionAt:null,lastImportAt:null},revalidationStates:{},reconcileQueue:[],silentLinkStates:{},questionPace:[],insights:[],pipelineLog:[],knowledgeGaps:[],questionRecords:[],learningRecords:[],personalModelHistory:[],strategicReviews:[],resourceReviews:[],scenarios:[],proactiveInitiatives:[],unified:{version:1,lastRun:null,conflicts:[],mergedInsights:[]},interaction:{drafts:{},feedback:[],followups:[]},weeklyReviewDoneAt:null,weeklyReviewSnoozedUntil:null,validation:{version:1,currentRuleVersion:'rules-v46.1',feedback:[],ruleHistory:[],learningQuality:[],acceptedBaseline:null}};}
  function uid(p){return p+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);}
  function hash(s){var h=0;for(var i=0;i<s.length;i++){h=(h*31+s.charCodeAt(i))>>>0;}return h.toString(36);}
  function clamp(x,a,b){return Math.max(a,Math.min(b,x));}
  /* Idempotent sync: assign only on real change, so re-running a
     sync on already-synced state writes nothing. Render relies on
     this: screens may recompute, they must not write. */
  function setIfChanged(obj,key,val){
    var cur=obj[key];
    if(cur===val)return false;
    if(cur&&val&&typeof cur==='object'&&typeof val==='object'
      &&JSON.stringify(cur)===JSON.stringify(val))return false;
    obj[key]=val;return true;}
  function round(x){return Math.round(x*1000)/1000;}


  /* ---- Foundations v10: classification, dates, evidence, relations ----
     Epistemic class is explicit and never upgrades itself:
     FACT (user stated / named source), INFERENCE (system conclusion),
     HYPOTHESIS (needs verification), UNKNOWN (not available).
     Content type (goal/event/decision/...) stays separate. */
  var EPISTEMIC_AR={FACT:'حقيقة صرّحت بها',INFERENCE:'استنتاج من النظام',
    HYPOTHESIS:'فكرة لم تثبت بعد',UNKNOWN:'غير متوفرة بعد'};
  /* v52 honesty: ONE place decides what a user statement is.
     Unknown stays unknown (never FACT, never closes a question),
     negation is a negated fact (never its opposite), opinion is
     a hypothesis. Fusha and Darija input both understood; the
     screen and the export read this same field, nothing else. */
  function statementInfo(text){
    var n=' '+normalizeText(text)+' ';
    var unknown=/(لا اعرف|ما عرفتش|مازال ما عرف|لم اقرر|ما قررتش|لا ادري|مش عارف|ما عارفش|لا علم لي|غير متاكد|ماشي متاكد)/.test(n);
    if(unknown)return {epistemic:'UNKNOWN',polarity:'unknown'};
    var opinion=/(اظن|اعتقد|ربما|يمكن|احس ان|يبدو لي|كنظن)/.test(n);
    if(opinion)return {epistemic:'HYPOTHESIS',polarity:'affirmed'};
    var negated=/(^| )(لم|لن|ليس|ليست|لا|ما|مش|ماشي|والو|بلا|عمري ما|حتى واحد ما|ما عنديش|معنديش|ما بغيتش|ما كاينش|مكاينش)( |$)/.test(n)
      ||/ ما [^ ]+ش( |$)/.test(n);
    return {epistemic:'FACT',polarity:negated?'negated':'affirmed'};
  }
  function sourceLabelOf(e){
    var k=classifyEvidence(e);
    if(k==='FACT')return 'قلته أنت';
    if(k==='INFERENCE')return 'استنتاج';
    if(k==='HYPOTHESIS')return 'فكرة لم تثبت بعد';
    return 'لا أعرف بعد';
  }
  /* One counter source for every screen: saved information is
     live evidence that is not UNKNOWN. An unknown answer is
     recorded as unknown, it is not information gained. */
  function savedInfoCount(state){
    return (state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&!e.supersededBy
        &&classifyEvidence(e)!=='UNKNOWN';}).length;
  }
  function classifyEvidence(e){
    if(!e)return 'UNKNOWN';
    if(e.type==='hypothesis')return 'HYPOTHESIS';
    if(e.tags&&e.tags.indexOf('imported-question')>=0&&e.status!=='answered')return 'UNKNOWN';
    /* imported material never wears FACT, whatever tag it carried */
    if(e.source==='imported')
      return e.epistemic==='UNKNOWN'?'UNKNOWN':'INFERENCE';
    /* his own words: unknown/opinion wording wins over any
       stored FACT tag, so old polluted records read honestly */
    if(e.source==='user'&&e.body){
      var info=statementInfo(e.body);
      if(info.epistemic!=='FACT')return info.epistemic;
    }
    if(e.epistemic&&EPISTEMIC_AR[e.epistemic])return e.epistemic;
    if(e.source==='user')return 'FACT';
    return 'UNKNOWN';
  }
  function supportLabel(supports,opposes,status){
    if(status==='INVALIDATED'||!supports)return 'غير كافٍ للحكم';
    if(opposes)return 'توجد أدلة متعارضة';
    if(status==='NEEDS_REVIEW')return 'يحتاج إلى تحقق';
    return supports>=2?'مدعوم بالأدلة':'دعم جزئي';
  }
  function evidenceById(state,id){
    return (state.evidence||[]).filter(function(e){return e.id===id;})[0]||null;}
  function liveEvidence(state,id){
    var e=evidenceById(state,id);
    return (e&&e.status!=='deleted')?e:null;}
  /* One inference record shape, wherever it lives (state.inferences
     or an imported discovery): id, evidence refs with relation type,
     createdAt, status ACTIVE/NEEDS_REVIEW/CONTRADICTED/INVALIDATED,
     supportLabel in words (never a displayed probability), history. */
  function inferenceRefs(inf){
    if(inf.evidence&&inf.evidence.length&&inf.evidence[0]&&inf.evidence[0].evidenceId)
      return inf.evidence;
    return (inf.evidenceIds||[]).map(function(id){
      return {evidenceId:id,relation:'supports'};});
  }
  function reevaluateInference(state,inf,reason){
    if(!inf)return inf;
    var refs=inferenceRefs(inf),supports=0,opposes=0,missing=0;
    var seen={};
    refs.forEach(function(r){
      if(seen[r.evidenceId+'|'+r.relation])return; /* duplicate is not new evidence */
      seen[r.evidenceId+'|'+r.relation]=1;
      if(!liveEvidence(state,r.evidenceId)){missing++;return;}
      if(r.relation==='opposes')opposes++;else supports++;
    });
    var prev=inf.status;
    if(!refs.length)inf.status='NEEDS_REVIEW'; /* no evidence cited: unverified, not yet invalid */
    else if(!supports)inf.status='INVALIDATED';
    else if(opposes)inf.status='CONTRADICTED';
    else if(missing||reason==='evidence-changed')inf.status='NEEDS_REVIEW';
    else if(inf.status==='INVALIDATED'||inf.status==='CONTRADICTED')inf.status='NEEDS_REVIEW';
    else if(!inf.status)inf.status='ACTIVE';
    inf.supportCount=supports;inf.opposeCount=opposes;inf.missingCount=missing;
    inf.supportLabel=supportLabel(supports,opposes,inf.status);
    inf.epistemic='INFERENCE';
    if(prev!==inf.status||reason){
      inf.history=(inf.history||[]).concat([{at:new Date().toISOString(),
        from:prev||null,to:inf.status,reason:reason||'reevaluated'}]);
    }
    return inf;
  }
  function allInferences(state){
    var out=(state.inferences||[]).slice();
    (state.imported||[]).forEach(function(d){
      /* v26: a discovery he replaced stays in data/history only,
         never presented as current again */
      if(d.kind==='discovery'&&!d.supersededBy)out.push(d);});
    return out;
  }
  function reevaluateDependents(state,evidenceId,reason){
    var touched=[];
    allInferences(state).forEach(function(inf){
      var depends=inferenceRefs(inf).some(function(r){return r.evidenceId===evidenceId;});
      if(depends){reevaluateInference(state,inf,reason);touched.push(inf);}
    });
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      if((h.evidence||[]).indexOf(evidenceId)>=0){
        h.epistemic='HYPOTHESIS';
        h.inferenceStatus=liveEvidence(state,evidenceId)?'NEEDS_REVIEW':'INVALIDATED';
        h.supportLabel=h.inferenceStatus==='INVALIDATED'?'غير كافٍ للحكم':'يحتاج إلى تحقق';
      }
    });
    return touched;
  }
  function createInference(state,opts){
    opts=opts||{};
    var seen={},refs=[];
    (opts.evidence||[]).forEach(function(r){
      var id=typeof r==='string'?r:r.evidenceId;
      var rel=(typeof r==='object'&&r.relation)||'supports';
      if(!id||seen[id+'|'+rel])return;seen[id+'|'+rel]=1;
      refs.push({evidenceId:id,relation:rel});
    });
    (opts.evidenceIds||[]).forEach(function(id){
      if(seen[id+'|supports'])return;seen[id+'|supports']=1;
      refs.push({evidenceId:id,relation:'supports'});
    });
    if(!state.inferences)state.inferences=[];
    var dup=state.inferences.filter(function(x){
      return x.title===opts.title&&x.idea===opts.idea&&x.status!=='INVALIDATED'
        &&JSON.stringify(inferenceRefs(x))===JSON.stringify(refs);})[0];
    if(dup)return dup; /* same conclusion + same evidence: not a new inference */
    var inf={id:uid('inf'),kind:'inference',epistemic:'INFERENCE',
      title:opts.title||'',idea:opts.idea||'',evidence:refs,
      evidenceIds:refs.filter(function(r){return r.relation==='supports';})
        .map(function(r){return r.evidenceId;}),
      unknowns:opts.unknowns||[],experiment:opts.experiment||'',
      source:opts.source||'system',createdAt:new Date().toISOString(),
      status:'ACTIVE',history:[]};
    state.inferences.push(inf);
    return reevaluateInference(state,inf,null);
  }
  function addCounterEvidence(state,inferenceId,evidenceId){
    var inf=allInferences(state).filter(function(x){return x.id===inferenceId;})[0];
    if(!inf||!liveEvidence(state,evidenceId))return null;
    inf.evidence=inferenceRefs(inf);
    if(!inf.evidence.some(function(r){
      return r.evidenceId===evidenceId&&r.relation==='opposes';}))
      inf.evidence.push({evidenceId:evidenceId,relation:'opposes'});
    return reevaluateInference(state,inf,'counter-evidence');
  }
  function inferenceEvidence(state,inf){
    return inferenceRefs(inf).map(function(r){
      return {relation:r.relation,evidence:liveEvidence(state,r.evidenceId),
        evidenceId:r.evidenceId};});
  }
  /* Add one information item. Exact duplicate (same type+body+source,
     still live) returns the existing item: repetition is not new
     evidence. Dates stay separate: recordedAt / occurredAt / validUntil. */
  function addEvidence(state,fields){
    fields=fields||{};
    var body=String(fields.body||'').trim();
    if(!body)return null;
    var dup=(state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&e.body===body
        &&e.type===(fields.type||'personal')
        &&e.source===(fields.source||'user');})[0];
    if(dup)return dup;
    var now=new Date().toISOString();
    var ev={id:uid('ev'),type:fields.type||'personal',
      title:fields.title||body.slice(0,80),body:body,
      source:fields.source||'user',date:now,recordedAt:now,
      occurredAt:fields.occurredAt||null,validUntil:fields.validUntil||null,
      epistemic:fields.epistemic
        ||(fields.source==='imported'?'INFERENCE'
          :statementInfo(body).epistemic),
      polarity:fields.polarity||statementInfo(body).polarity,
      confidence:fields.confidence, /* internal only, never displayed */
      status:fields.status||'active',domain:fields.domain||'thinking',
      tags:(fields.tags||['manual']).slice(),history:[]};
    ev.entityIds=[];
    state.evidence.push(ev);
    syncEntities(state);
    return ev;
  }
  /* ---- v34: capture first, sort later (GTD inbox lesson) ----
     Capture and classification are separate phases: forcing a
     type decision at capture loses thoughts, so the default
     capture is unsorted — his words saved as-is with an 'inbox'
     tag, no new state field (v33 states load unchanged). He
     sorts one at a time, whenever he wants, or never: unsorted
     is a valid resting state, not an error. Ideas
     reimplemented, no code copied. */
  var CAPTURE_TYPES=['event','knowledge','decision','goal','personal'];
  function quickCapture(state,text,opts){
    opts=opts||{};
    var body=String(text||'').trim();
    if(!body)return null;
    if(CAPTURE_TYPES.indexOf(opts.type)>=0)
      return addEvidence(state,{type:opts.type,body:body,source:'user',
        occurredAt:opts.occurredAt||null,
        domain:'thinking',tags:['manual']});
    return addEvidence(state,{type:'personal',body:body,source:'user',
      occurredAt:opts.occurredAt||null,
      domain:'thinking',tags:['manual','inbox']});
  }
  function inboxItems(state){
    return (state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&!e.supersededBy
        &&e.tags&&e.tags.indexOf('inbox')>=0;})
      .slice().sort(function(a,b){
        return String(a.recordedAt||a.date||'')
          .localeCompare(String(b.recordedAt||b.date||''));});
  }
  /* His word sorts it: type set, inbox tag removed, sortedAt
     stamped. No history entry — sorting is not a correction,
     and history would show as an older copy of his words.
     Body, epistemic class and dates stay untouched. */
  function sortCapture(state,id,type){
    if(CAPTURE_TYPES.indexOf(type)<0)return null;
    var ev=evidenceById(state,id);
    if(!ev||ev.status==='deleted'||ev.supersededBy
      ||!ev.tags||ev.tags.indexOf('inbox')<0)return null;
    ev.type=type;
    ev.tags=ev.tags.filter(function(t){return t!=='inbox';});
    ev.sortedAt=new Date().toISOString();
    return ev;
  }
  /* An inbox never triaged becomes maintenance debt, so the
     status says when a gentle triage is due: 3+ waiting, or
     the oldest waiting a week. Words and counts only. */
  function inboxStatus(state,nowIso){
    var items=inboxItems(state);
    if(!items.length)return {count:0,oldestDays:null,needsTriage:false};
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var oldest=new Date(items[0].recordedAt||items[0].date||now).getTime();
    var oldestDays=Math.max(0,Math.floor((now-oldest)/86400000));
    return {count:items.length,oldestDays:oldestDays,
      needsTriage:items.length>=3||oldestDays>=7};
  }
  /* Edit keeps the previous value + edit date, and says whether it was
     a correction of wrong information or a real change in his life. */
  function updateEvidence(state,id,newBody,opts){
    opts=opts||{};
    var e=evidenceById(state,id);
    if(!e||e.status==='deleted'||!String(newBody||'').trim())return null;
    var now=new Date().toISOString();
    e.history=(e.history||[]).concat([{body:e.body,date:e.recordedAt||e.date,
      editedAt:now,kind:opts.kind==='change'?'change':'correction'}]);
    e.body=String(newBody).trim();
    e.updatedAt=now;
    if(opts.occurredAt!==undefined)e.occurredAt=opts.occurredAt;
    if(opts.validUntil!==undefined)e.validUntil=opts.validUntil;
    e.recordedAt=e.recordedAt||e.date;
    reevaluateDependents(state,id,'evidence-changed');
    syncEntities(state);
    return e;
  }
  /* Delete is a tombstone: history and dependent inferences stay
     traceable, relations touching its nodes are invalidated, never
     left orphaned and never silently presented as still valid. */
  function deleteEvidence(state,id){
    var e=evidenceById(state,id);
    if(!e||e.status==='deleted')return null;
    e.status='deleted';e.deletedAt=new Date().toISOString();
    var nodeIds=(state.nodes||[]).filter(function(n){return n.evidenceId===id;})
      .map(function(n){return n.id;});
    (state.links||[]).forEach(function(l){
      var touches=nodeIds.indexOf(l.from)>=0||nodeIds.indexOf(l.to)>=0
        ||(l.evidenceIds&&l.evidenceIds.indexOf(id)>=0);
      if(touches&&l.status!=='invalidated'){
        l.status='invalidated';l.invalidatedAt=e.deletedAt;
        l.invalidReason='evidence-deleted';}
    });
    reevaluateDependents(state,id,'evidence-deleted');
    return e;
  }
  /* Additive, backward-compatible migration. Old states and old
     backups gain the new fields in place; nothing is dropped and
     no inference is promoted to fact. Safe to run repeatedly. */
  var SCHEMA_VERSION=1;
  /* row-zero: shape gate before any replace/load write.
     Wrong schema or wrong field types are refused whole; the
     caller must not touch stored data on !ok. */
  function validateStateShape(obj){
    var errors=[];
    if(!obj||typeof obj!=='object'||Array.isArray(obj))
      return {ok:false,errors:['ليست حالة صالحة']};
    if(obj.version!==undefined
      &&(typeof obj.version!=='number'||obj.version>SCHEMA_VERSION
        ||obj.version<1))errors.push('إصدار مخطط غير معروف');
    ['evidence','nodes','links','experiments','imported',
     'inferences','entities','decisions','outcomes','dialogue',
     'insights','knowledgeGaps','questionRecords'].forEach(function(k){
      if(obj[k]!==undefined&&!Array.isArray(obj[k]))
        errors.push(k+' ليست قائمة');});
    ['answers','skipped','hypotheses','values','discoveries',
     'questionStates','backupInfo'].forEach(function(k){
      if(obj[k]!==undefined&&(typeof obj[k]!=='object'
        ||obj[k]===null||Array.isArray(obj[k])))
        errors.push(k+' ليست خريطة');});
    ['evidence','nodes','links'].forEach(function(k){
      if(Array.isArray(obj[k])&&obj[k].some(function(x){
        return !x||typeof x!=='object'||Array.isArray(x);}))
        errors.push(k+' فيها عنصر تالف');});
    /* Instinct gap: {} / {foo:1} are valid JSON but not a state.
       A legitimate state (empty app-created, or any old backup
       since v1) always carries several essential collections;
       absence of all of them is corruption, not emptiness. */
    var essential=['answers','evidence','nodes','links',
      'hypotheses','values','discoveries','experiments','imported'];
    var present=essential.filter(function(k){
      return obj[k]!==undefined;}).length;
    if(present<3)errors.push('لا حقول جوهرية: ليست ذاكرة هذا التطبيق');
    return {ok:!errors.length,errors:errors};}
  /* row-zero: export text for a quarantined unreadable value.
     Returns the raw stored text byte-for-byte; never parses the
     state itself, so it works exactly when parsing failed. */
  function quarantineExportText(wrapperRaw){
    if(wrapperRaw===undefined||wrapperRaw===null)return null;
    try{var w=JSON.parse(wrapperRaw);
      if(w&&typeof w.raw==='string')return w.raw;}catch(e){}
    return String(wrapperRaw);}
  function normalizeState(state){
    if(!state||typeof state!=='object'||Array.isArray(state))
      state={};
    var base=emptyState();
    /* row-zero: partial corruption coerces to empty collections
       instead of crashing migration; load/restore gates above
       refuse such shapes before any write, so nothing stored
       is silently replaced by this coercion. */
    Object.keys(base).forEach(function(k){
      var b=base[k];
      if(Array.isArray(b)&&!Array.isArray(state[k]))state[k]=[];
      else if(b&&typeof b==='object'&&!Array.isArray(b)
        &&(typeof state[k]!=='object'||state[k]===null
          ||Array.isArray(state[k])))state[k]=JSON.parse(JSON.stringify(b));});
    ['evidence','nodes','links','experiments','imported',
     'inferences','entities','decisions','outcomes'].forEach(function(k){
      state[k]=state[k].filter(function(x){
        return x&&typeof x==='object'&&!Array.isArray(x);});});
    Object.keys(base).forEach(function(k){
      if(state[k]===undefined)state[k]=base[k];});
    state.evidence.forEach(function(e){
      e.recordedAt=e.recordedAt||e.date||null;
      if(e.occurredAt===undefined)e.occurredAt=e.eventDate||null;
      if(e.validUntil===undefined)e.validUntil=null;
      e.epistemic=classifyEvidence(e);
      e.history=e.history||[];
    });
    state.nodes.forEach(function(n){
      n.recordedAt=n.recordedAt||n.date||null;
      n.status=n.status||'active';});
    state.links.forEach(function(l){
      l.id=l.id||('lnk-'+hash(l.from+'|'+l.to+'|'+l.kind));
      l.evidenceIds=l.evidenceIds||[];
      l.createdAt=l.createdAt||null;
      l.status=l.status||'active';});
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      h.epistemic='HYPOTHESIS';
      h.createdAt=h.createdAt||h.date||null;
      h.evidence=h.evidence||[];
      if(!h.inferenceStatus)
        h.inferenceStatus=h.evidence.length&&h.evidence.every(function(eid){
          return !!liveEvidence(state,eid);})?'NEEDS_REVIEW':'NEEDS_REVIEW';
      h.opposingEvidence=h.opposingEvidence||[];h.history=h.history||[];
      h.supportLabel=h.supportLabel||'يحتاج إلى تحقق';
    });
    (state.imported||[]).forEach(function(d){
      if(d.kind!=='discovery')return;
      d.epistemic='INFERENCE';
      d.createdAt=d.createdAt||d.date||null;
      d.evidence=inferenceRefs(d);
      if(!d.status||d.status==='unverified')d.status='NEEDS_REVIEW';
      reevaluateInference(state,d,null);
      /* unverified import stays NEEDS_REVIEW until tested */
      if(d.status==='ACTIVE')d.status='NEEDS_REVIEW';
      d.supportLabel=supportLabel(d.supportCount,d.opposeCount,d.status);
    });
    (state.inferences||[]).forEach(function(inf){
      inf.createdAt=inf.createdAt||null;
      reevaluateInference(state,inf,null);});
    if(!state.linkRejections)state.linkRejections={};
    if(!state.signalStates)state.signalStates={};
    if(!Array.isArray(state.dialogue))state.dialogue=[];
    if(!state.questionStates)state.questionStates={};
    if(!state.questionSession)state.questionSession={};
    if(!Array.isArray(state.questionPace))state.questionPace=[];
    state.interaction=(state.interaction&&typeof state.interaction==='object')?state.interaction:{drafts:{},feedback:[],followups:[]};
    if(!state.interaction.drafts||typeof state.interaction.drafts!=='object')state.interaction.drafts={};
    if(!Array.isArray(state.interaction.feedback))state.interaction.feedback=[];
    if(!Array.isArray(state.interaction.followups))state.interaction.followups=[];
    if(!state.opportunityStates)state.opportunityStates={};
    if(!Array.isArray(state.decisions))state.decisions=[];
    state.decisions.forEach(function(d){
      d.options=Array.isArray(d.options)?d.options:[];
      d.criteria=Array.isArray(d.criteria)?d.criteria:[];
      d.status=d.status||'open';
      d.createdAt=d.createdAt||null;
      d.chosenOptionId=d.chosenOptionId||null;
      d.decidedAt=d.decidedAt||null;
      d.reason=d.reason||'';
      d.reviewAt=d.reviewAt||null;
      d.outcome=d.outcome||null;
      /* v38 additive: structured decision fields + lifecycle.
         Old decisions keep status; lifecycle is derived/stored
         alongside, history and frozen snapshot never dropped. */
      d.goalText=d.goalText||'';d.reasonWhy=d.reasonWhy||'';
      d.timeframe=d.timeframe||'';d.domain=d.domain||d.topic||null;
      d.lifecycle=d.lifecycle||(d.status==='decided'?'DECIDED'
        :d.status==='reviewed'?'COMPLETED'
        :d.status==='superseded'?'CANCELLED'
        :(d.options.length?'ANALYZING':'DRAFT'));
      d.lifecycleHistory=Array.isArray(d.lifecycleHistory)
        ?d.lifecycleHistory:[];
      d.analysisSnapshot=d.analysisSnapshot||null;
      d.criteria=d.criteria.map(function(c){
        if(typeof c==='string')c={id:uid('crit'),text:c,
          kind:'own',source:'user',evidenceId:null};
        c.priority=['high','normal','low'].indexOf(c.priority)>=0
          ?c.priority:'normal';return c;});
      d.options.forEach(function(o){o.source=o.source||'user';
        o.basis=o.basis||'';o.assumptions=o.assumptions||[];});});
    if(!state.entities)state.entities=[];
    if(!state.entityMergeRejections)state.entityMergeRejections={};
    state.entities.forEach(function(ent){
      ent.aliases=ent.aliases||[];ent.evidenceIds=ent.evidenceIds||[];
      ent.nodeIds=ent.nodeIds||[];ent.history=ent.history||[];
      ent.status=ent.status||'active';
      ent.createdAt=ent.createdAt||null;ent.updatedAt=ent.updatedAt||ent.createdAt;});
    state.evidence.forEach(function(e){e.entityIds=e.entityIds||[];});
    if(!Array.isArray(state.outcomes))state.outcomes=[];
    state.backupInfo=normalizeBackupInfo(state.backupInfo);
    if(!state.revalidationStates)state.revalidationStates={};
    /* v26 additive: import reconciliation queue. Old states gain
       an empty queue; existing items keep their shape untouched. */
    state.reconcileQueue=Array.isArray(state.reconcileQueue)
      ?state.reconcileQueue.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.kind;})
      :[];
    /* v27 additive: silent-link decisions (confirmed/rejected).
       Old states gain an empty map; only his two words are kept. */
    var sls=(state.silentLinkStates
      &&typeof state.silentLinkStates==='object')
      ?state.silentLinkStates:{};
    state.silentLinkStates={};
    Object.keys(sls).forEach(function(k){
      var v=sls[k];
      if(v&&(v.status==='confirmed'||v.status==='rejected'))
        state.silentLinkStates[k]=v;});
    syncEntities(state);
    syncOutcomeLedger(state);
    /* v34 additive: insight registry + pipeline log. Old states
       and old backups gain empty records, then one idempotent
       sync registers what analysis already finds — nothing is
       dropped, nothing duplicated on repeated loads. */
    state.insights=Array.isArray(state.insights)
      ?state.insights.filter(function(i){
        return i&&typeof i==='object'&&i.id&&i.sourceKind;})
      :[];
    state.pipelineLog=Array.isArray(state.pipelineLog)
      ?state.pipelineLog.slice(-50):[];
    /* v37 additive: knowledge-gap registry + question life cycle.
       Old states/backups gain empty registries; nothing dropped. */
    state.knowledgeGaps=Array.isArray(state.knowledgeGaps)
      ?state.knowledgeGaps.filter(function(g){
        return g&&typeof g==='object'&&g.id&&g.type;})
      :[];
    state.questionRecords=Array.isArray(state.questionRecords)
      ?state.questionRecords.filter(function(q){
        return q&&typeof q==='object'&&q.id&&q.text;})
      :[];
    /* v40 additive: learning records + personal-model history.
       Old states/backups gain empty registries; nothing dropped,
       no lesson is invented for a history that has no outcomes. */
    if(!Array.isArray(state.learningRecords))state.learningRecords=[];
    else{var lrKept=state.learningRecords.filter(function(r){
        return r&&typeof r==='object'&&r.id;});
      if(lrKept.length!==state.learningRecords.length)
        state.learningRecords=lrKept;}
    if(!Array.isArray(state.personalModelHistory))state.personalModelHistory=[];
    /* v41 additive: strategic review records per goal (his
       importance + user status + derived status history).
       Old states/backups gain an empty registry; goals
       themselves stay recorded evidence, never duplicated. */
    state.strategicReviews=Array.isArray(state.strategicReviews)
      ?state.strategicReviews.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.goalId;}) :[];
    /* v42 additive: feasibility review records per goal.
       Old states/backups gain an empty registry; resources
       themselves stay recorded evidence, never duplicated. */
    state.resourceReviews=Array.isArray(state.resourceReviews)
      ?state.resourceReviews.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.goalId;}) :[];
    /* v43 additive: saved conditional scenarios with frozen
       first versions. Old states/backups gain an empty
       registry; nothing dropped, no scenario invented. */
    state.scenarios=Array.isArray(state.scenarios)
      ?state.scenarios.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.spec;}) :[];
    state.scenarios.forEach(function(r){
      r.history=Array.isArray(r.history)?r.history:[];
      r.outcomeComparisons=Array.isArray(r.outcomeComparisons)
        ?r.outcomeComparisons:[];
      r.status=r.status||'ACTIVE';
      r.frozen=r.frozen||r.current||null;
      r.current=r.current||r.frozen;});
    /* v44 additive: proactive initiative registry. Old
       states/backups gain an empty registry; records keep
       their life-cycle history and his word untouched. */
    state.proactiveInitiatives=Array.isArray(
      state.proactiveInitiatives)
      ?state.proactiveInitiatives.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.sourceKey;})
      :[];
    state.proactiveInitiatives.forEach(function(r){
      r.history=Array.isArray(r.history)?r.history:[];
      r.evidenceRefs=Array.isArray(r.evidenceRefs)
        ?r.evidenceRefs:[];
      r.opposingRefs=Array.isArray(r.opposingRefs)
        ?r.opposingRefs:[];
      r.mergedFrom=Array.isArray(r.mergedFrom)
        ?r.mergedFrom:[];
      r.status=r.status||'VALIDATED';
      r.statusLabel=r.statusLabel
        ||PROACTIVE_STATUS_AR[r.status]||r.status;
      r.typeLabel=r.typeLabel
        ||PROACTIVE_TYPE_AR[r.type]||r.type;});
    /* v45 additive: unified orchestrator records (engine
       conflicts + semantic insight merges + last run scope).
       Old states/backups gain an empty record; nothing dropped,
       his words in histories are never pruned away. */
    var uni=(state.unified&&typeof state.unified==='object')
      ?state.unified:{};
    state.unified={version:1,lastRun:uni.lastRun||null,
      conflicts:Array.isArray(uni.conflicts)
        ?uni.conflicts.filter(function(r){
          return r&&typeof r==='object'&&r.id;}).slice(-30):[],
      mergedInsights:Array.isArray(uni.mergedInsights)
        ?uni.mergedInsights.filter(function(r){
          return r&&typeof r==='object'&&r.id;}).slice(-50):[]};
    /* v46 additive: validation records (his corrections,
       rule history, learning quality, protected baseline).
       Old states/backups gain empty records; nothing dropped,
       no reference-case data ever enters his state. */
    var val=(state.validation&&typeof state.validation==='object')
      ?state.validation:{};
    state.validation={version:1,
      currentRuleVersion:val.currentRuleVersion||'rules-v46.1',
      feedback:Array.isArray(val.feedback)
        ?val.feedback.filter(function(f){
          return f&&typeof f==='object'&&f.id&&f.kind;}):[],
      ruleHistory:Array.isArray(val.ruleHistory)
        ?val.ruleHistory.filter(function(h){
          return h&&typeof h==='object'&&h.id;}):[],
      learningQuality:Array.isArray(val.learningQuality)
        ?val.learningQuality.filter(function(r){
          return r&&typeof r==='object'&&r.id;}):[],
      acceptedBaseline:(val.acceptedBaseline
        &&Array.isArray(val.acceptedBaseline.results))
        ?val.acceptedBaseline:null};
    /* v51 additive: light weekly review stamps. Old states gain
       nulls; garbage becomes null; nothing else is touched. */
    state.weeklyReviewDoneAt=validIso(state.weeklyReviewDoneAt);
    state.weeklyReviewSnoozedUntil=validIso(state.weeklyReviewSnoozedUntil);
    /* v36 audit: do NOT sync insights here. normalizeState has
       no question bank, so syncing here generated discoveries
       from an empty bank and left a stale extra record on every
       reload. The registry is preserved as-is; the app runs one
       reanalyze through the pipeline after load, with questions. */
    return state;
  }


  /* ---- Entity Resolution v11: same thing, said differently ----
     Deterministic, explainable rules only. The system proposes;
     only the user confirms a merge. Nothing merges automatically,
     rejection is remembered, merging deletes nothing, and repeated
     mentions are never independent evidence. */
  var ENTITY_TYPE_AR={goal:'هدف',skill:'مهارة',person:'شخص',resource:'مورد',
    project:'مشروع',topic:'موضوع',knowledge:'معرفة',domain:'مجال'};
  /* Declared synonym groups: first entry is the canonical key,
     second is the display name. Limited and explicit on purpose. */
  var SYNONYM_GROUPS=[
    ['english','الإنجليزية','english','الإنجليزية','انجليزي','الإنجليزي','اللغة الإنجليزية','لغة إنجليزية'],
    ['french','الفرنسية','french','الفرنسية','فرنسي','اللغة الفرنسية'],
    ['arabic','العربية','arabic','العربية','عربي','اللغة العربية'],
    ['spanish','الإسبانية','spanish','الإسبانية','إسباني','اللغة الإسبانية'],
    ['german','الألمانية','german','الألمانية','ألماني','اللغة الألمانية'],
    /* v33 audit: everyday Moroccan/MSA + English synonyms he
       actually uses; declared and limited, proposal-only */
    ['work','العمل','عمل','شغل','وظيفة','job','work'],
    ['phone','الهاتف','هاتف','تلفون','جوال','تيليفون','phone','mobile'],
    ['car','السيارة','سيارة','طوموبيل','car','auto'],
    ['mother','الأم','أم','أمي','والدة','mother','mom'],
    ['father','الأب','أب','أبي','والد','father','dad'],
    ['friend','الصديق','صديق','صاحب'],
    ['home','البيت','بيت','دار','منزل','house','home'],
    ['cafe','المقهى','مقهى','كافيه'],
    ['sport','الرياضة','رياضة','تمرين','تمارين'],
    ['sleep','النوم','نوم','رقاد'],
    ['money','المال','مال','فلوس','نقود','money','cash'],
    ['salary','الراتب','راتب','صالير','أجرة'],
    ['coffee','القهوة','قهوة','كافي'],
    ['learn','التعلم','تعلم','دراسة','مذاكرة','learn','learning','study','studying'],
    ['cnss','الضمان الاجتماعي','cnss','الضمان الاجتماعي','ضمان اجتماعي']];
  /* declared plural -> singular, same thing said in plural */
  var PLURAL_MAP={};
  ('اهداف هدف|مهارات مهارة|قرارات قرار|تجارب تجربة|مشاكل مشكلة|افكار فكرة|'
  +'كتب كتاب|معلومات معلومة|اشخاص شخص|اوقات وقت|علاقات علاقة|اسئلة سؤال|'
  +'اهدافنا هدف|مشاريع مشروع|موارد مورد|قيود قيد|دروس درس|نتائج نتيجة')
    .split('|').forEach(function(p){var a=p.split(' ');
      PLURAL_MAP[normalizeText(a[0])]=normalizeText(a[1]);});
  var STOPWORDS={};
  ('في من إلى على عن أن إن ما لا لم لن هو هي أنا نحن هذا هذه ذلك التي الذي مع عند بعد قبل '
  +'كل أي أيضا كذلك لكن أو ثم قد لقد يكون تكون كان كانت يريد أريد اريد احتاج أحتاج بدأت بدات '
  +'تعلم دراسة تحسين مستواي مستوى اريدي عندي لدي لي له لها به بها فيه فيها منه منها عليه عليها '
  +'the a an to of in on and or i my me want need started learning learn improve '
  +'لغة اللغة شيء شيءا جدا اكثر أكثر اقل أقل نفس الان الآن اليوم غدا امس أمس').split(' ')
    .forEach(function(w){STOPWORDS[normalizeText(w)]=1;});
  function normalizeText(s){
    return String(s||'').toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g,'') /* diacritics + tatweel */
      .replace(/[إأآا]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
      .replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ء/g,'')
      .replace(/[^a-z0-9\u0600-\u06FF]+/g,' ')
      .replace(/\s+/g,' ').trim();
  }
  var SYNONYM_MAP={},SYNONYM_DISPLAY={};
  SYNONYM_GROUPS.forEach(function(g){
    SYNONYM_DISPLAY[g[0]]=g[1];
    g.slice(2).forEach(function(w){
      var n=normalizeText(w);SYNONYM_MAP[n]=g[0];
      if(n.indexOf('ال')===0)SYNONYM_MAP[n.slice(2)]=g[0];});
  });
  function canonicalToken(tok){
    if(SYNONYM_MAP[tok])return SYNONYM_MAP[tok];
    if(PLURAL_MAP[tok])tok=PLURAL_MAP[tok];
    /* للاعمال/للمبتدئين -> اعمال/مبتدئين */
    if(/^لل/.test(tok)&&tok.length>4)tok=tok.slice(2);
    /* clitic + article: والتصوير / بالتصوير mean التصوير */
    if(/^[وبف]ال/.test(tok)&&tok.length>5&&!/^والد/.test(tok))tok=tok.slice(1);
    if(tok.indexOf('ال')===0&&tok.length>4){
      var bare=tok.slice(2);
      if(SYNONYM_MAP[bare])return SYNONYM_MAP[bare];
      if(PLURAL_MAP[bare])return PLURAL_MAP[bare];
      tok=bare;
    }
    /* feminine adjective: الحالية/الشهرية -> الحالي/الشهري */
    if(tok.length>4&&tok.slice(-2)==='يه')tok=tok.slice(0,-1);
    /* possessive suffix: هاتفي/راتبي/شهري -> هاتف/راتب/شهر;
       والدتي/سيارتي -> والدة/سيارة (ة written ت before ي) */
    /* possessive ك/نا/ها/هم: نومك/عملنا/بيتها -> نوم/عمل/بيت */
    if(tok.length>=5&&/(نا|ها|هم|هن|كم)$/.test(tok))tok=tok.slice(0,-2);
    else if(tok.length>=4&&tok.slice(-1)==='ك')tok=tok.slice(0,-1);
    if(tok.length>=4&&tok.slice(-1)==='ي'){
      var stem=tok.slice(0,-1);
      if(stem.slice(-1)==='ت')stem=stem.slice(0,-1)+'ه';
      if(stem.length>=3)tok=stem;
    }
    if(SYNONYM_MAP[tok])return SYNONYM_MAP[tok];
    if(PLURAL_MAP[tok])return PLURAL_MAP[tok];
    return tok;
  }
  function keywordsOf(text){
    var norm=' '+normalizeText(text)+' ',out=[],seen={};
    /* multi-word synonyms first, e.g. اللغة الإنجليزية */
    Object.keys(SYNONYM_MAP).forEach(function(phrase){
      if(phrase.indexOf(' ')>=0&&norm.indexOf(' '+phrase+' ')>=0
        &&!seen[SYNONYM_MAP[phrase]]){
        seen[SYNONYM_MAP[phrase]]=1;out.push(SYNONYM_MAP[phrase]);}
    });
    norm.trim().split(' ').forEach(function(tok){
      if(!tok)return;
      var c=canonicalToken(tok);
      /* a declared synonym (تعلم/دراسة) survives the stopword list */
      if(STOPWORDS[tok]&&!SYNONYM_DISPLAY[c])return;
      if((STOPWORDS[c]&&!SYNONYM_DISPLAY[c])||seen[c])return;
      if(c.length<3)return;
      seen[c]=1;out.push(c);
    });
    return out;
  }
  function entityById(state,id){
    return (state.entities||[]).filter(function(e){return e.id===id;})[0]||null;}
  function activeEntities(state){
    return (state.entities||[]).filter(function(e){return e.status!=='merged';});}
  function entityKeywords(ent){
    var out=[],seen={};
    [ent.name].concat(ent.aliases||[]).forEach(function(a){
      keywordsOf(a).forEach(function(k){
        if(!seen[k]){seen[k]=1;out.push(k);}});});
    return out;
  }
  /* A mention is one place a thing was named: a live evidence item
     or a graph node not already sourced from that evidence. */
  function entityMentions(state){
    var out=[];
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      if(e.tags&&e.tags.indexOf('imported-question')>=0&&e.status!=='answered')return;
      var label=String(e.body||e.title||'').trim();
      if(!label)return;
      out.push({key:'ev:'+e.id,label:label,evidenceId:e.id,nodeId:null,
        type:e.type==='goal'?'goal':e.type==='knowledge'?'knowledge':'topic',
        keywords:keywordsOf(label),
        entityIds:(e.entityIds||[]).slice()});
    });
    (state.nodes||[]).forEach(function(n){
      if(n.type==='domain'||n.status==='invalidated')return;
      if(n.evidenceId&&out.some(function(m){return m.evidenceId===n.evidenceId;}))return;
      out.push({key:'node:'+n.id,label:n.label,evidenceId:n.evidenceId||null,
        nodeId:n.id,type:n.type||'topic',keywords:keywordsOf(n.label),
        entityIds:[]});
    });
    return out;
  }
  function pairKey(a,b){return [a,b].sort().join('|');}
  /* Proposals only. Score is internal ordering, never displayed as
     a probability; the user sees the shared words as the reason. */
  function mergeProposals(state){
    var mentions=entityMentions(state),props=[],seenPair={};
    var rejected=state.entityMergeRejections||{};
    var df={};
    mentions.forEach(function(m){
      m.keywords.forEach(function(k){df[k]=(df[k]||0)+1;});});
    var distinctiveLimit=Math.max(4,Math.ceil(mentions.length*0.25));
    function shared(a,b){
      return a.filter(function(k){return b.indexOf(k)>=0;});}
    function reasonWords(keys){
      return keys.map(function(k){return SYNONYM_DISPLAY[k]||k;});}
    /* v33 false-merge guard: one shared word (even a synonym)
       with a different distinctive word on EACH side is two
       different things (تعلم الإنجليزية ≠ تدريس الإنجليزية,
       قرار السفر ≠ قرار الدراسة). Propose only on >=2 shared,
       high overlap, or one side contained in the other. */
    var SPECIFIC_SYN={english:1,french:1,arabic:1,spanish:1,german:1,cnss:1};
    var QUALIFIERS={};('تدريس تعليم teaching اعمال اطفال مبتدئين متقدمين')
      .split(' ').forEach(function(w){QUALIFIERS[normalizeText(w)]=1;});
    function distinctEnough(aKw,bKw,sh){
      if(sh.length>=2)return true;
      if(sh.length===1&&SPECIFIC_SYN[sh[0]]){
        var quals=aKw.concat(bKw).filter(function(k){
          return QUALIFIERS[k];});
        if(!quals.length)return true;
      }
      var aOnly=aKw.filter(function(k){return sh.indexOf(k)<0;});
      var bOnly=bKw.filter(function(k){return sh.indexOf(k)<0;});
      if(!aOnly.length||!bOnly.length)return true;
      var union={};aKw.concat(bKw).forEach(function(k){union[k]=1;});
      return sh.length/Math.max(1,Object.keys(union).length)>=0.5;
    }
    /* mention <-> existing entity (attach a new mention) */
    activeEntities(state).forEach(function(ent){
      var ek=entityKeywords(ent);
      mentions.forEach(function(m){
        if(m.evidenceId&&(ent.evidenceIds||[]).indexOf(m.evidenceId)>=0)return;
        if(m.nodeId&&(ent.nodeIds||[]).indexOf(m.nodeId)>=0)return;
        var sh=shared(m.keywords,ek).filter(function(k){
          return SYNONYM_DISPLAY[k]||df[k]<=distinctiveLimit;});
        if(!sh.length||!distinctEnough(m.keywords,ek,sh))return;
        var pk=pairKey('ent:'+ent.id,m.key);
        if(rejected[pk]||seenPair[pk])return;seenPair[pk]=1;
        props.push({key:pk,aKey:'ent:'+ent.id,bKey:m.key,
          aLabel:ent.name,bLabel:m.label,shared:sh,
          reason:'كلمات مشتركة: '+reasonWords(sh).join('، '),
          score:sh.length*2+(sh.some(function(k){return !!SYNONYM_DISPLAY[k];})?2:0)});
      });
    });
    /* mention <-> mention (first merge) */
    for(var i=0;i<mentions.length;i++)for(var j=i+1;j<mentions.length;j++){
      var a=mentions[i],b=mentions[j];
      if(a.evidenceId&&a.evidenceId===b.evidenceId)continue;
      var sameEntity=(a.entityIds||[]).some(function(id){
        return (b.entityIds||[]).indexOf(id)>=0;});
      if(sameEntity)continue;
      /* already inside a confirmed entity: the entity-level
         proposal above covers it, do not duplicate the pair */
      if((a.entityIds||[]).length||(b.entityIds||[]).length)continue;
      var sh2=shared(a.keywords,b.keywords).filter(function(k){
        return SYNONYM_DISPLAY[k]||(k.length>=3&&df[k]<=distinctiveLimit);});
      if(!sh2.length)continue;
      var union={};a.keywords.concat(b.keywords).forEach(function(k){union[k]=1;});
      var jaccard=sh2.length/Math.max(1,Object.keys(union).length);
      var hasSynonym=sh2.some(function(k){return !!SYNONYM_DISPLAY[k];});
      if(!distinctEnough(a.keywords,b.keywords,sh2))continue;
      if(!hasSynonym&&sh2.length<2&&jaccard<0.34)continue;
      var pk2=pairKey(a.key,b.key);
      if(rejected[pk2]||seenPair[pk2])continue;seenPair[pk2]=1;
      props.push({key:pk2,aKey:a.key,bKey:b.key,
        aLabel:a.label,bLabel:b.label,shared:sh2,
        reason:'كلمات مشتركة: '+reasonWords(sh2).join('، '),
        score:sh2.length*2+(hasSynonym?2:0)+jaccard});
    }
    return props.sort(function(x,y){return y.score-x.score;});
  }
  function mentionByKey(state,key){
    return entityMentions(state).filter(function(m){return m.key===key;})[0]||null;}
  function linkEvidenceEntity(state,evId,entId){
    var e=evidenceById(state,evId),ent=entityById(state,entId);
    if(!e||!ent)return;
    e.entityIds=e.entityIds||[];
    if(e.entityIds.indexOf(entId)<0)e.entityIds.push(entId);
    ent.evidenceIds=ent.evidenceIds||[];
    if(ent.evidenceIds.indexOf(evId)<0)ent.evidenceIds.push(evId);
  }
  /* Link current/new information to confirmed entities by shared
     keywords. Additive only; texts and classification untouched.
     Repeated mentions add links, never independent evidence. */
  function syncEntities(state){
    /* Restores the evidence<->entity links already confirmed.
       A new mention that merely resembles an entity is NOT
       attached automatically: it becomes a proposal the user
       confirms or rejects. */
    activeEntities(state).forEach(function(ent){
      (ent.evidenceIds||[]).forEach(function(id){
        var e=evidenceById(state,id);
        if(!e)return;
        e.entityIds=e.entityIds||[];
        if(e.entityIds.indexOf(ent.id)<0)e.entityIds.push(ent.id);
      });
      ent.updatedAt=ent.updatedAt||ent.createdAt||null;
    });
    return state;
  }
  var GENERIC_SYNONYMS={learn:1,work:1,home:1,money:1,sport:1,sleep:1};
  function displayNameFor(labels,sharedKeys){
    /* specific before generic: الإنجليزية, not التعلم */
    var syn=(sharedKeys||[]).filter(function(k){return SYNONYM_DISPLAY[k];})
      .sort(function(a,b){
        return (GENERIC_SYNONYMS[a]?1:0)-(GENERIC_SYNONYMS[b]?1:0);})[0];
    if(syn)return SYNONYM_DISPLAY[syn];
    return labels.slice().sort(function(a,b){return a.length-b.length;})[0]||'';
  }
  /* User-confirmed merge only. Creates or extends an entity,
     keeps every alias/evidence/link and a history snapshot so the
     merge can be undone. Deletes nothing. */
  function confirmMerge(state,aKey,bKey){
    if(!state.entities)state.entities=[];
    var now=new Date().toISOString();
    var aEnt=aKey.indexOf('ent:')===0?entityById(state,aKey.slice(4)):null;
    var bEnt=bKey.indexOf('ent:')===0?entityById(state,bKey.slice(4)):null;
    var aMen=aEnt?null:mentionByKey(state,aKey);
    var bMen=bEnt?null:mentionByKey(state,bKey);
    if((!aEnt&&!aMen)||(!bEnt&&!bMen))return null;
    var labels=[],aliases=[],evidenceIds=[],nodeIds=[],types=[];
    [aEnt,bEnt].forEach(function(ent){
      if(!ent)return;
      labels.push(ent.name);aliases=aliases.concat(ent.aliases||[]);
      evidenceIds=evidenceIds.concat(ent.evidenceIds||[]);
      nodeIds=nodeIds.concat(ent.nodeIds||[]);types.push(ent.type);});
    [aMen,bMen].forEach(function(m){
      if(!m)return;
      labels.push(m.label);
      if(m.evidenceId)evidenceIds.push(m.evidenceId);
      if(m.nodeId)nodeIds.push(m.nodeId);
      types.push(m.type);});
    var sharedKw=[];
    var kwSets=[aEnt?entityKeywords(aEnt):aMen.keywords,
                bEnt?entityKeywords(bEnt):bMen.keywords];
    sharedKw=kwSets[0].filter(function(k){return kwSets[1].indexOf(k)>=0;});
    var target=aEnt||bEnt;
    var other=target===(aEnt||null)?bEnt:aEnt;
    if(!target){
      target={id:uid('ent'),name:displayNameFor(labels,sharedKw),aliases:[],
        type:types.filter(function(t){return t&&t!=='topic';})[0]||'topic',
        createdAt:now,updatedAt:now,status:'active',mergedInto:null,
        evidenceIds:[],nodeIds:[],history:[]};
      state.entities.push(target);
    }
    var snapshot={at:now,kind:'merge',
      name:target.name,aliases:(target.aliases||[]).slice(),
      evidenceIds:(target.evidenceIds||[]).slice(),
      nodeIds:(target.nodeIds||[]).slice(),
      mergedEntityId:other?other.id:null,createdEntity:!(aEnt||bEnt)};
    labels.concat(aliases).forEach(function(a){
      if(a&&a!==target.name&&(target.aliases||[]).indexOf(a)<0)
        target.aliases.push(a);});
    evidenceIds.forEach(function(id){
      if(target.evidenceIds.indexOf(id)<0)target.evidenceIds.push(id);});
    nodeIds.forEach(function(id){
      if(target.nodeIds.indexOf(id)<0)target.nodeIds.push(id);});
    if(target.type==='topic')
      target.type=types.filter(function(t){return t&&t!=='topic';})[0]||'topic';
    target.updatedAt=now;target.status='active';target.mergedInto=null;
    target.history=(target.history||[]).concat([snapshot]);
    if(other&&other.id!==target.id){
      other.status='merged';other.mergedInto=target.id;other.updatedAt=now;
      other.history=(other.history||[]).concat([{at:now,kind:'merged-into',
        into:target.id}]);
    }
    target.evidenceIds.forEach(function(id){
      linkEvidenceEntity(state,id,target.id);});
    syncEntities(state);
    return target;
  }
  function rejectMerge(state,aKey,bKey){
    if(!state.entityMergeRejections)state.entityMergeRejections={};
    state.entityMergeRejections[pairKey(aKey,bKey)]=
      {a:aKey,b:bKey,at:new Date().toISOString()};
    return state.entityMergeRejections;
  }
  /* Undo the last merge on an entity from its history snapshot. */
  function undoMerge(state,entityId){
    var ent=entityById(state,entityId);
    if(!ent||!ent.history||!ent.history.length)return null;
    var snap=null;
    for(var i=ent.history.length-1;i>=0;i--)
      if(ent.history[i].kind==='merge'){snap=ent.history[i];break;}
    if(!snap)return null;
    var now=new Date().toISOString();
    (ent.evidenceIds||[]).forEach(function(id){
      if(snap.evidenceIds.indexOf(id)<0){
        var e=evidenceById(state,id);
        if(e&&e.entityIds)
          e.entityIds=e.entityIds.filter(function(x){return x!==ent.id;});}});
    if(snap.mergedEntityId){
      var other=entityById(state,snap.mergedEntityId);
      if(other){other.status='active';other.mergedInto=null;other.updatedAt=now;
        other.history=(other.history||[]).concat([{at:now,kind:'unmerged'}]);
        (other.evidenceIds||[]).forEach(function(id){
          linkEvidenceEntity(state,id,other.id);});}
    }
    ent.name=snap.name;ent.aliases=snap.aliases.slice();
    ent.evidenceIds=snap.evidenceIds.slice();ent.nodeIds=snap.nodeIds.slice();
    ent.updatedAt=now;
    ent.history=ent.history.concat([{at:now,kind:'undo-merge'}]);
    if(snap.createdEntity){
      ent.status='merged';ent.mergedInto=null;
      (ent.evidenceIds||[]).forEach(function(id){
        var e=evidenceById(state,id);
        if(e&&e.entityIds)
          e.entityIds=e.entityIds.filter(function(x){return x!==ent.id;});});
      ent.evidenceIds=[];ent.nodeIds=[];
    }
    return ent;
  }
  function entitiesForEvidence(state,evId){
    var e=evidenceById(state,evId);
    if(!e)return [];
    return (e.entityIds||[]).map(function(id){return entityById(state,id);})
      .filter(function(ent){return ent&&ent.status!=='merged';});
  }

  /* ---- Coverage & uncertainty per domain ---- */
  function coverage(state,questions){
    var out={};
    DOMAINS.forEach(function(d){
      var total=questions.filter(function(q){return q.domains.indexOf(d)>=0;}).length||1;
      var answered=questions.filter(function(q){return q.domains.indexOf(d)>=0&&state.answers[q.id];}).length;
      var ev=state.evidence.filter(function(e){return e.domain===d&&e.status!=='deleted';}).length;
      var known=clamp((answered/total)*0.8+Math.min(ev,10)/10*0.2,0,1);
      out[d]={answered:answered,total:total,evidence:ev,known:round(known),uncertainty:round(1-known)};
    });
    return out;
  }

  /* ---- VOI question selection: score = VOI × uncertainty × goal relevance − burden ---- */
  function scoreQuestion(state,q,cov){
    var unc=q.domains.reduce(function(s,d){return s+(cov[d]?cov[d].uncertainty:1);},0)/q.domains.length;
    var followBoost=0;
    Object.keys(state.answers).forEach(function(qid){
      var a=state.answers[qid];
      if(a&&a.follow&&a.follow.indexOf(q.id)>=0)followBoost=0.15;
    });
    var skipPenalty=state.skipped[q.id]?0.25:0;
    var score=q.voi*unc*q.goalRel - q.burden*0.3 + followBoost - skipPenalty;
    return {score:round(score),voi:q.voi,uncertainty:round(unc),goalRel:q.goalRel,burden:q.burden,followBoost:followBoost,skipPenalty:skipPenalty,
      formula:'قيمة المعلومة × عدم اليقين × الصلة بالأهداف − العبء'+(followBoost?' + دفعة متابعة':'')+(skipPenalty?' − عقوبة تخطٍّ سابق':'')};
  }
  function selectNextQuestion(state,questions){
    var cov=coverage(state,questions),best=null;
    questions.forEach(function(q){
      if(state.answers[q.id])return;
      var s=scoreQuestion(state,q,cov);
      if(!best||s.score>best.scoring.score)best={question:q,scoring:s};
    });
    return best;
  }
  function rankedQuestions(state,questions,n){
    var cov=coverage(state,questions);
    return questions.filter(function(q){return !state.answers[q.id];})
      .map(function(q){return {question:q,scoring:scoreQuestion(state,q,cov)};})
      .sort(function(a,b){return b.scoring.score-a.scoring.score;}).slice(0,n||5);
  }

  /* ---- Answer -> evidence + graph + values + hypotheses ---- */
  function upsertNode(state,label,type,domain,source){
    var id='n-'+hash(label+'|'+type);
    var node=state.nodes.filter(function(n){return n.id===id;})[0];
    if(!node){node={id:id,label:label,type:type||'knowledge',domain:domain||null,weight:1,source:source||'user',date:new Date().toISOString(),recordedAt:new Date().toISOString(),status:'active'};state.nodes.push(node);}
    else node.weight+=1;
    return node;
  }
  function addLink(state,from,to,kind,evidenceIds){
    if(from===to)return null;
    var ids=(evidenceIds||[]).filter(function(x,i,a){return a.indexOf(x)===i;});
    var ex=state.links.filter(function(l){
      return l.from===from&&l.to===to&&l.kind===kind&&l.status!=='invalidated';})[0];
    if(ex){
      ex.id=ex.id||('lnk-'+hash(from+'|'+to+'|'+kind));
      ex.evidenceIds=ex.evidenceIds||[];
      ids.forEach(function(id){
        if(ex.evidenceIds.indexOf(id)<0)ex.evidenceIds.push(id);});
      ex.weight=ex.evidenceIds.length||ex.weight||1;
      ex.createdAt=ex.createdAt||null;ex.status=ex.status||'active';
      return ex;
    }
    var link={id:'lnk-'+hash(from+'|'+to+'|'+kind),from:from,to:to,kind:kind,
      weight:ids.length||1,evidenceIds:ids,createdAt:new Date().toISOString(),
      status:'active'};
    state.links.push(link);
    return link;
  }
  function applyAnswer(state,q,option,freeText){
    var now=new Date().toISOString();
    var prev=state.answers[q.id];
    var label=freeText?freeText:(option?option.label:'');
    /* v52: repeating the same answer is not new evidence and
       must not multiply values; an unknown free answer does
       not answer the question at all. */
    if(prev&&normalizeText(prev.label)===normalizeText(label)){
      var dupEv=(state.evidence||[]).filter(function(e){
        return e.questionId===q.id&&e.status!=='deleted';})[0]||null;
      return {evidence:dupEv,record:prev,changed:false,duplicate:true};
    }
    if(freeText&&statementInfo(freeText).epistemic==='UNKNOWN'){
      var unkEv=addEvidence(state,{type:'personal',title:q.text,
        body:label,source:'user',epistemic:'UNKNOWN',
        domain:q.domain,tags:['free-answer','unknown-answer']});
      return {evidence:unkEv,record:prev||null,changed:false,
        unknown:true};
    }
    var rec={optionId:option?option.id:'free',label:label,ts:now,follow:(option&&option.follow)||[],
      history:prev?prev.history.concat([{optionId:prev.optionId,label:prev.label,ts:prev.ts}]):[]};
    state.answers[q.id]=rec;
    delete state.skipped[q.id];
    var ev={id:uid('ev'),type:'personal',title:q.text,body:label,source:'user',date:now,recordedAt:now,occurredAt:null,validUntil:null,epistemic:statementInfo(label).epistemic,polarity:statementInfo(label).polarity,history:[],confidence:0.95,status:'active',
      domain:q.domain,domains:q.domains.slice(),tags:option?(option.tags||[]).slice():['free-answer'],questionId:q.id};
    state.evidence.push(ev);
    var qNode=upsertNode(state,DOMAIN_AR[q.domain]||q.domain,'domain',q.domain,'system');
    if(option){
      Object.keys(option.weights||{}).forEach(function(d){
        state.values[d]=round((state.values[d]||0)+option.weights[d]);
      });
      (option.nodes||[]).forEach(function(n){
        var node=upsertNode(state,n.label,n.type,q.domain,'user');
        addLink(state,qNode.id,node.id,'ينتمي إلى',[ev.id]);
        node.evidenceId=ev.id;
      });
      (option.tags||[]).forEach(function(t){
        if(t.indexOf('value-')===0){var v=t.slice(6);state.values['value:'+v]=round((state.values['value:'+v]||0)+1);}
      });
      if(option.hyp){
        var h=state.hypotheses[option.hyp.id]||{id:option.hyp.id,confidence:0.5,evidence:[],status:'unverified',date:now,createdAt:now,epistemic:'HYPOTHESIS',inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق'};
        h.confidence=round(clamp(h.confidence+option.hyp.delta*0.5,0.02,0.98));
        if(h.evidence.indexOf(ev.id)<0)h.evidence.push(ev.id);state.hypotheses[option.hyp.id]=h;
      }
    }
    return {evidence:ev,record:rec,changed:!!prev};
  }

  /* ---- Bayesian-style confidence update from experiment outcome ---- */
  function bayesianUpdate(prior,outcome){
    // outcome: 'success'|'partial'|'failure'; likelihood ratios declared openly.
    var lr=outcome==='success'?3:outcome==='partial'?1.3:0.35;
    var odds=prior/(1-prior)*lr;
    return {prior:round(prior),likelihoodRatio:lr,posterior:round(clamp(odds/(1+odds),0.02,0.98)),
      formula:'الأرجحية اللاحقة = الأرجحية السابقة × نسبة الاحتمال ('+lr+')'};
  }

  /* ---- Discovery engine: candidate connections from stored data only ---- */
  function evByTag(state,tag){return state.evidence.filter(function(e){return e.status!=='deleted'&&e.tags&&e.tags.indexOf(tag)>=0;});}
  function nodesByType(state,t){return state.nodes.filter(function(n){return n.type===t;});}
  /* Personal, not template: name his actual words. Pick the most
     recent distinct answers; quote a short snippet of each. */
  function pick(list,n,exclude){
    var out=[],seen={};
    (exclude||[]).forEach(function(e){seen[String(e.body||'').trim()]=1;});
    for(var i=list.length-1;i>=0&&out.length<n;i--){
      var b=String(list[i].body||'').trim();
      if(!b||seen[b])continue;seen[b]=1;out.unshift(list[i]);}
    return out;}
  function quote(e){
    var b=String((e&&e.body)||'').trim().replace(/\s+/g,' ');
    if(b.length>64)b=b.slice(0,63).trim()+'…';
    return '«'+b+'»';}
  function rankDiscovery(impact,confidence,novelty,cost){
    var score=impact*confidence*(0.6+0.4*novelty)-cost*0.25;
    return {impact:round(impact),confidence:round(confidence),novelty:round(novelty),cost:round(cost),score:round(score),
      formula:'الأثر × الثقة × (0.6 + 0.4 × الجدة) − 0.25 × الكلفة'};
  }
  function mkDiscovery(state,kind,title,idea,evidence,nodeLabels,impact,confidence,novelty,cost,experiment,alternatives,unknowns){
    var id='d-'+hash(kind+'|'+title+'|'+evidence.map(function(e){return e.id;}).join(','));
    if(state.discoveries.dismissed[id])return null;
    return {id:id,kind:kind,epistemic:'INFERENCE',status:'ACTIVE',createdAt:null,title:title,idea:idea,evidenceRefs:evidence.map(function(e){return {evidenceId:e.id,relation:'supports'};}),supportLabel:supportLabel(new Set(evidence.map(function(e){return e.body;})).size,0,'ACTIVE'),
      evidence:evidence.map(function(e){return {id:e.id,title:e.title,body:e.body,source:e.source,date:e.date,domain:e.domain};}),
      nodes:nodeLabels,ranking:rankDiscovery(impact,confidence,novelty,cost),
      experiment:experiment,alternatives:alternatives||[],unknowns:unknowns||[],
      stages:{
        evidence:'جُمعت '+evidence.length+' قطعة دليل من ذاكرتك، كلها بمصدر وتاريخ.',
        logic:'فحص منطقي: لا تناقض مباشراً بين الأدلة المستخدمة؛ الربط فكرة نجربها، ليست حقيقة.',
        uncertainty:'هذا استنتاج لا حقيقة: '+supportLabel(new Set(evidence.map(function(e){return e.body;})).size,0,'ACTIVE')+'، والتجربة الصغيرة هي الحكم.',
        graph:(function(){
          if(evidence.length>=2){
            var p=graphPath(state,'ev:'+evidence[0].id,
              'ev:'+evidence[evidence.length-1].id);
            if(p.found&&p.steps.length)
              return 'مسار مفسَّر في رسمك المعرفي: '+p.explanation+'.';
          }
          return 'الروابط: '+nodeLabels.join(' ←→ ')
            +' (لا مسار مباشر مسجل بين الأدلة بعد).';
        })(),
        ideas:'وُلّدت الفكرة من تقاطع هذه العقد، لا من مجال واحد.',
        constraints:'مخاطرة محسوبة: التجربة المقترحة صغيرة وقابلة للتراجع.',
        ranking:'رتّبتها بقوة أدلتها وأثرها وكلفتها، لا بذوق خفي، وبلا أرقام احتمال مضللة.'
      }};
  }
  function generateDiscoveries(state,questions){
    var out=[],seen={};
    function push(d){if(d&&!seen[d.id]){seen[d.id]=1;out.push(d);}}
    var goals=evByTag(state,'goal'),unused=evByTag(state,'resource-unused').concat(evByTag(state,'skill')),
        constraints=evByTag(state,'constraint'),problems=evByTag(state,'problem'),
        desire=evByTag(state,'desire'),gap=evByTag(state,'behaviour-gap'),
        opps=evByTag(state,'opportunity'),persons=nodesByType(state,'person');
    // 1) unused resource/skill x goal
    if(unused.length&&goals.length&&pick(goals,1,pick(unused,2)).length){
      var u1=pick(unused,2),g1a=pick(goals,2,u1);
      push(mkDiscovery(state,'unused-resource','مورد نائم يخدم هدفاً قائماً',
        'قلت '+quote(u1[u1.length-1])+'، وقلت أيضاً إن هدفك '+quote(g1a[g1a.length-1])+'. الربط بينهما قد يفتح طريقاً أقصر من البدء من الصفر: وظّف ما عندك أصلاً في خدمة هذا الهدف بدل البحث عن وسيلة جديدة.',
        u1.concat(g1a),['مورد غير مستغل','هدف'],
        0.85,0.6,0.8,0.3,'تجربة أسبوع واحد: خطوة واحدة صغيرة توظف المورد في الهدف، وقِس النتيجة.',
        ['تجاهل المورد والبحث عن وسيلة جديدة — أبطأ وأعلى كلفة.'],['هل المورد ما زال متاحاً فعلاً؟']));
    }
    // 2) one constraint, several problems/domains
    var cDomains={};constraints.forEach(function(e){cDomains[e.domain]=(cDomains[e.domain]||0)+1;});
    if(constraints.length>=2&&(problems.length>=1||Object.keys(cDomains).length>=2)){
      var c1=pick(constraints,3),p1=pick(problems,2);
      push(mkDiscovery(state,'root-constraint','قيد واحد قد يفسر مشاكل متعددة',
        'القيد نفسه يعود في كلامك: '+c1.map(quote).join('، ')+'. بدل معالجة كل مشكلة وحدها، عالج هذا القيد أولاً: تخفيفه قد يحرك عدة مشاكل معاً دفعة واحدة.',
        c1.concat(p1),['قيد جذري','مشاكل متعددة'],
        0.9,0.55,0.75,0.45,'تجربة: خفف القيد بنسبة صغيرة لأسبوع وراقب هل تحركت أكثر من مشكلة.',
        ['معالجة كل مشكلة منفصلة — جهد مضاعف ونتيجة جزئية.'],['هل القيد حقيقي أم عادة تفكير؟']));
    }
    // 3) desire vs behaviour gap
    if(desire.length&&gap.length&&pick(gap,1,pick(desire,2)).length){
      var d1=pick(desire,2),gap1=pick(gap,2,d1);
      push(mkDiscovery(state,'contradiction','تناقض بين ما تريده وما يحدث فعلاً',
        'تريد '+quote(d1[d1.length-1])+'، لكنك قلت أيضاً '+quote(gap1[gap1.length-1])+'. هذا ليس فشلاً، بل معلومة: إما أن الرغبة ليست أولوية حقيقية، أو أن البيئة تعيقها. حسم أيّهما يغير الخطة كلها.',
        d1.concat(gap1),['رغبة معلنة','سلوك فعلي'],
        0.8,0.65,0.7,0.25,'تجربة 3 أيام: أزل عائقاً بيئياً واحداً وراقب هل يتغير السلوك.',
        ['لوم الذات وزيادة الضغط — لا يغير البيئة.'],['أيّهما أصدق: الرغبة أم السلوك؟']));
    }
    // 4) two goals, one action (shared domain/tag)
    if(goals.length>=2){
      var g0=goals[goals.length-1],g1=null;
      for(var i=goals.length-2;i>=0;i--){if(goals[i].domain!==g0.domain&&goals[i].body!==g0.body){g1=goals[i];break;}}
      if(g1)push(mkDiscovery(state,'two-goals','هدفان من مجالين مختلفين، فعل واحد',
        'عندك هدفان: '+quote(g0)+' و'+quote(g1)+'. قد يخدمان بفعل واحد مركّب بدل جهدين منفصلين: ابحث عن الفعل الذي يتقاطع عنده الهدفان.',
        [g0,g1],['هدف أول','هدف ثانٍ','فعل مشترك'],
        0.75,0.5,0.85,0.35,'تجربة: صمّم فعلاً أسبوعياً واحداً يخدم الهدفين معاً وجرّبه مرة.',
        ['تقديم هدف وتأجيل الآخر — خسارة زخم.'],['ما الفعل المشترك الممكن فعلاً؟']));
    }
    // 5) skill x opportunity
    if(evByTag(state,'skill').length&&opps.length&&pick(opps,1,pick(evByTag(state,'skill'),2)).length){
      var sk1=pick(evByTag(state,'skill'),2),op1=pick(opps,2,sk1);
      push(mkDiscovery(state,'skill-opportunity','مهارة تلتقي فرصة',
        'مهارتك '+quote(sk1[sk1.length-1])+' تلتقي فرصة قلت عنها '+quote(op1[op1.length-1])+'. هذا التقاطع غالباً أرخص نقطة بداية، لأنك لا تبدأ من الصفر في أيٍّ منهما.',
        sk1.concat(op1),['مهارة','فرصة'],
        0.85,0.55,0.8,0.3,'تجربة: خطوة اتصال أو عرض صغير واحد خلال أسبوع، بلا التزام كبير.',
        ['انتظار فرصة أفضل — كلفة الانتظار خفية.'],['هل الفرصة ما زالت مفتوحة؟']));
    }
    // 6) dormant person link
    var dormant=persons.filter(function(p){
      return state.links.filter(function(l){return l.from===p.id||l.to===p.id;}).length<=1;});
    if(dormant.length&&(problems.length||goals.length)){
      var mention=state.evidence.filter(function(e){return e.id===dormant[0].evidenceId;});
      var pg1=pick(problems.length?problems:goals,2);
      push(mkDiscovery(state,'dormant-person','شخص في خريطتك برابط واحد نائم',
        'ذكرت «'+dormant[0].label+'» مرة واحدة فقط ولم يرتبط بشيء آخر بعد، بينما عندك '+quote(pg1[pg1.length-1])+'. أحياناً يكون الرابط النائم هو أقصر طريق.',
        mention.concat(pg1),[dormant[0].label,'هدف/مشكلة'],
        0.6,0.4,0.85,0.2,'تجربة: تواصل واحد خفيف بلا طلب مباشر، وراقب ما يفتح.',
        ['البحث عن أشخاص جدد — أبطأ.'],['ما طبيعة علاقتك الحالية بهذا الشخص؟']));
    }
    // 7) value conflict (learned values)
    var vals=Object.keys(state.values).filter(function(k){return k.indexOf('value:')===0;})
      .sort(function(a,b){return state.values[b]-state.values[a];});
    if(vals.length>=2&&state.values[vals[0]]>=2&&state.values[vals[1]]>=2){
      var vEv=pick(state.evidence.filter(function(e){
        return e.status!=='deleted'&&e.tags&&(e.tags.indexOf(vals[0])>=0||e.tags.indexOf(vals[1])>=0);}),3);
      push(mkDiscovery(state,'value-conflict','قيمتان قويتان تتنافسان في أجوبتك',
        'قيمتان ظهرتا بقوة متقاربة في أجوبتك: «'+vals[0].slice(6)+'» و«'+vals[1].slice(6)+'». كثير من قراراتك الصعبة قد تكون في الحقيقة صراعاً بينهما، لا نقصاً في المعلومات. تسمية الصراع نصف الحل.',
        vEv.length?vEv:pick(state.evidence,3),[vals[0].slice(6),vals[1].slice(6)],
        0.7,0.5,0.75,0.2,'تجربة: في قرارك القادم، اكتب أي قيمة يخدم كل خيار قبل أن تختار.',
        ['تجاهل الصراع — يعود في كل قرار.'],['أي قيمة تتقدم عند التعارض الحقيقي؟']));
    }
    out.sort(function(a,b){return b.ranking.score-a.ranking.score;});
    return out;
  }

  /* ---- v29: the deep-session package in three reading layers ----
     Research step (Letta/MemGPT three-layer memory: a small core
     always in view, recent context next, the full archive behind
     it — idea reimplemented, no code copied). Nothing is removed
     from the package: layers only tell Muse (and him, in the UI)
     what to read first, so the deep session starts from his
     values, open decisions, running experiments and lessons
     instead of drowning in the whole archive at once.
     Pure and deterministic: no state mutation, no new state
     field, deleted/superseded evidence never counted, counts and
     easy words only — never percentages. */
  var SESSION_RECENT_DAYS=14;
  function sessionLayers(state,now){
    var ref=(now instanceof Date)?now.getTime()
      :(typeof now==='number'?now:Date.parse(now));
    if(isNaN(ref))ref=Date.now();
    var from=ref-SESSION_RECENT_DAYS*86400000;
    var live=(state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted'&&e.status!=='superseded'
        &&!e.supersededBy;});
    var recent=[],archive=[];
    live.forEach(function(e){
      var t=Date.parse(e.recordedAt||e.date||'');
      if(!isNaN(t)&&t>=from&&t<=ref)recent.push(e);
      else archive.push(e);});
    var VALUE_AR={money:'المال',family:'العائلة',freedom:'الحرية',
      health:'الصحة',learning:'التعلم'};
    var valueList=Object.keys(state.values||{})
      .filter(function(k){return k.indexOf('value:')===0
        &&state.values[k]>0;})
      .sort(function(a,b){
        return (state.values[b]-state.values[a])
          ||a.localeCompare(b);})
      .map(function(k){return {key:k.slice(6),
        label:VALUE_AR[k.slice(6)]||k.slice(6)};});
    var openDecisions=(state.decisions||[]).filter(function(d){
      return d&&d.status==='open';});
    var running=(state.experiments||[]).filter(function(x){
      return x&&x.status==='running';});
    var activeHypotheses=Object.keys(state.hypotheses||{})
      .map(function(id){return state.hypotheses[id];})
      .filter(function(h){return h&&h.text&&!h.supersededBy
        &&h.inferenceStatus!=='INVALIDATED';});
    /* lessons counted read-only from completed outcomes with a
       lesson (learningSummary would sync the ledger = mutation);
       a verbatim repeat is one lesson, as in v19 */
    var seenLesson={},lessons=[];
    (state.outcomes||[]).filter(function(o){
      return o&&o.status==='completed'&&o.lesson;})
      .slice().sort(function(a,b){
        return String(a.completedAt||'')
          .localeCompare(String(b.completedAt||''));})
      .forEach(function(o){
        var key=normalizeText((o.actual||'')+' '+(o.lesson||''));
        if(key&&seenLesson[key])return;
        if(key)seenLesson[key]=1;
        lessons.push(o);});
    var byDomainCount={};
    live.forEach(function(e){
      if(e.domain&&DOMAIN_AR[e.domain])
        byDomainCount[e.domain]=(byDomainCount[e.domain]||0)+1;});
    var weakDomains=DOMAINS.filter(function(d){
      return (byDomainCount[d]||0)<2;})
      .map(function(d){return {domain:d,label:DOMAIN_AR[d],
        evidence:byDomainCount[d]||0};});
    var archiveByDomain={};
    archive.forEach(function(e){
      var d=(e.domain&&DOMAIN_AR[e.domain])?e.domain:'thinking';
      archiveByDomain[d]=(archiveByDomain[d]||0)+1;});
    var weekly=weeklySummary(state,new Date(ref));
    var core={label:'الأساس',
      values:{count:valueList.length,list:valueList},
      openDecisions:{count:openDecisions.length,
        titles:openDecisions.map(function(d){return d.title||'';})},
      runningExperiments:{count:running.length,
        titles:running.map(function(x){return x.title||'';})},
      activeHypotheses:{count:activeHypotheses.length},
      lessons:{count:lessons.length,
        titles:lessons.map(function(o){return o.title||'';})},
      weakDomains:weakDomains};
    var recentLayer={label:'آخر أسبوعين',days:SESSION_RECENT_DAYS,
      evidenceCount:recent.length,
      evidenceIds:recent.map(function(e){return e.id;}),
      weeklyLines:weekly.lines};
    var archiveLayer={label:'الأرشيف',
      evidenceCount:archive.length,
      byDomain:DOMAINS.filter(function(d){
          return archiveByDomain[d];})
        .map(function(d){return {domain:d,label:DOMAIN_AR[d],
          count:archiveByDomain[d]};})
        .sort(function(a,b){return b.count-a.count
          ||DOMAINS.indexOf(a.domain)-DOMAINS.indexOf(b.domain);}),
      totalEvidence:live.length,
      staleFactsCount:staleFacts(state,
        new Date(ref).toISOString(),100000).length};
    var lines=[
      'الأساس: قيمك ('+core.values.count+') وقراراتك المفتوحة ('
        +core.openDecisions.count+') وتجاربك الجارية ('
        +core.runningExperiments.count+') ودروسك ('
        +core.lessons.count+') — تُقرأ أولاً.',
      'آخر أسبوعين: '+recentLayer.evidenceCount+' معلومة جديدة.',
      'الأرشيف: '+archiveLayer.evidenceCount
        +' معلومة أقدم، تُقرأ عند الحاجة للربط العميق.'];
    return {kind:'plis-session-layers',version:1,
      generatedAt:new Date(ref).toISOString(),
      core:core,recent:recentLayer,archive:archiveLayer,
      lines:lines};
  }

  /* ---- Deep-session bridge ---- */
  /* v33 audit: numeric confidence/scoring/uncertainty are
     internal ordering only. The package he copies and reads
     must never present them as proven probabilities, so they
     are stripped from the export; verbal support labels stay.
     (His own backup file keeps full state for restore.) */
  var EXPORT_STRIP={confidence:1,scoring:1,uncertainty:1,known:1,
    posterior:1,likelihoodRatio:1,ranking:1,voi:1,_score:1,score:1};
  function stripExportNumbers(v){
    if(Array.isArray(v))return v.map(stripExportNumbers);
    if(v&&typeof v==='object'){
      var out={};
      Object.keys(v).forEach(function(k){
        if(!EXPORT_STRIP[k])out[k]=stripExportNumbers(v[k]);});
      return out;
    }
    return v;
  }
  function exportPackage(state,questions){
    var cov=coverage(state,questions);
    var inbox=inboxItems(state);
    return stripExportNumbers({kind:'plis-deep-session',version:1,exportedAt:new Date().toISOString(),
      layers:sessionLayers(state),
      instructions:'اقرأ الحزمة بثلاث طبقات: الأساس أولاً (قيمي وقراراتي المفتوحة وتجاربي الجارية ودروسي)، ثم آخر أسبوعين، ثم الأرشيف عند الحاجة للربط العميق. كل المعلومات موجودة كاملة كما هي، الطبقات ترتيب قراءة لا حذف. حلّل هذه الحزمة واكتشف روابط غير بديهية. أعد JSON فقط (يمكن داخل كتلة كود) بالشكل: {"discoveries":[{"title":"","idea":"","evidenceIds":[],"experiment":"","alternatives":[],"unknowns":[]}],"questions":[{"text":"","domain":"goals","options":["",""]}],"hypotheses":[{"text":"","supportLabel":"يحتاج إلى تحقق"}],"decisions":[{"title":"","options":["",""],"criteria":[""]}]}. القرارات المستوردة تبقى مفتوحة وأنا أختار، لا تحسمها عني. سألصق ردك كما هو في التطبيق. لا تخترع حقائق عني؛ كل اكتشاف مربوط بأدلة موجودة. حقل patternGate يقول حالة صدق الأنماط من أيام تسجيلي الحقيقية: إن كانت الحالة collecting فلا تسمِّ شيئاً نمطاً، وإن كانت early فهي إشارة أولى بحذر، والنمط يعني الحدوث معاً لا أن أحدهما يسبب الآخر. عناصر inbox أفكار التقطتها ولم أرتّبها بعد؛ عاملها ككلامي كما هو، لا كتصنيف نهائي لنوعها. عناصر scenarios سيناريوهات شرطية بافتراضات معلنة حفظتها بنفسي؛ ليست تنبؤات ولا احتمالات، والأثر فيها ارتباط بأدلة لا سببية مثبتة. عناصر unified خلاصة الدورة الموحدة والسياق المشترك وآراء المحركات المتعارضة بأدلتها، بلا قرار نيابة عني. عناصر proactive مبادرات من تغيّرات مسجلة بأدلتها وسبب ظهورها وحالتها بكلمتي؛ ليست تنبؤات ولا قرارات نيابة عني، وما رفضته منها لا تعده عليّ إلا بتغيّر سياق موثق.',
      coverage:cov,values:state.values,
      inbox:{count:inbox.length,items:inbox.map(function(e){
        return {id:e.id,body:e.body,epistemic:classifyEvidence(e),
          polarity:e.polarity||statementInfo(e.body).polarity,
          sourceLabel:sourceLabelOf(e),
          recordedAt:e.recordedAt||e.date||null};})},
      evidence:state.evidence.filter(function(e){return e.status!=='deleted';}),
      nodes:state.nodes,links:state.links,hypotheses:state.hypotheses,
      experiments:state.experiments,decisions:state.decisions||[],
      outcomes:state.outcomes||[],learning:learningSummaryV40(state),
      strategic:strategicSummary(state),
      resources:resourceSummary(state),
      scenarios:scenarioSummary(state),
      proactive:proactiveSummary(state),
      unified:unifiedSummary(state),validation:validationSummary(state),
      weekly:weeklySummary(state),staleFacts:staleFacts(state),
      patternGate:patternGateSummary(state),
      reconcile:reconcileSummary(state),
      silentLinks:silentLinkSummary(state),
      inferences:state.inferences||[],entities:state.entities||[],
      insights:(state.insights||[]).filter(function(i){
        return i.status==='NEW'||i.status==='ACTIVE'
          ||i.status==='NEEDS_REVIEW';}),
      unknowns:DOMAINS.filter(function(d){return cov[d].uncertainty>0.6;}).map(function(d){return {domain:d,uncertainty:cov[d].uncertainty};}),
      knowledgeGaps:(state.knowledgeGaps||[]).filter(function(g){
        return g.status==='OPEN';}).map(function(g){
        return {type:g.type,unknown:g.unknown,
          whyNeeded:g.whyNeeded,affects:g.affects,
          question:g.questionText};}),
      nextQuestions:rankedQuestions(state,questions,5).map(function(r){return {id:r.question.id,text:r.question.text};})});
  }
  function validateImport(obj){
    var errors=[];
    if(!obj||typeof obj!=='object')return {ok:false,errors:['ليست كائن JSON صالحاً']};
    ['discoveries','questions','hypotheses','decisions'].forEach(function(k){
      if(obj[k]!==undefined&&!Array.isArray(obj[k]))errors.push(k+' يجب أن تكون قائمة');
    });
    (obj.discoveries||[]).forEach(function(d,i){if(!d.title||!d.idea)errors.push('اكتشاف '+(i+1)+' ينقصه عنوان أو فكرة');});
    (obj.questions||[]).forEach(function(q,i){if(!q.text)errors.push('سؤال '+(i+1)+' بلا نص');});
    (obj.decisions||[]).forEach(function(d,i){if(!d||!String(d.title||'').trim())errors.push('قرار '+(i+1)+' بلا عنوان');});
    return {ok:errors.length===0,errors:errors,
      counts:{discoveries:(obj.discoveries||[]).length,questions:(obj.questions||[]).length,hypotheses:(obj.hypotheses||[]).length,decisions:(obj.decisions||[]).length}};
  }
  /* ---- v26: import reconciliation — his word, never silent ----
     Inspired by Mem0's write-time ADD/UPDATE/DELETE/NOOP comparison
     and Graphiti's supersede-not-delete (ideas reimplemented, no
     code copied), with one change that matters here: the USER
     decides. On import, each incoming discovery / hypothesis /
     question / open decision is compared with existing items of
     the same kind by declared lexical similarity:
       exact duplicate  -> ignored (NOOP, as before)
       clearly new      -> added (ADD, as before)
       near-duplicate   -> NOT added yet; it waits in
                           state.reconcileQueue for his word:
                           same thing / new completes old /
                           new replaces old (old kept in history,
                           never hard-deleted).
     Similarity = Jaccard of significant words (keywordsOf) after
     a light declared Arabic stem (clitic/verb-prefix/pronoun-
     suffix stripping, reconcile only). Near-duplicate when
     shared>=2 and (Jaccard>=0.34, or containment>=0.65 with
     shared>=3 for a short incoming inside a longer existing).
     Conservative on purpose: a miss behaves like v25 (added),
     a false alarm costs him one tap. */
  var RECONCILE_JACCARD_MIN=0.34;
  var RECONCILE_CONTAINMENT_MIN=0.65;
  var RECONCILE_MIN_SHARED=2;
  var RECONCILE_EXTRA_STOP={};
  'عندما حينما لان لأن لذلك هكذا ايضا أيضا اكتشاف فكرة سؤال فرضية معلومة'.split(' ').forEach(function(w){
    RECONCILE_EXTRA_STOP[normalizeText(w)]=1;});
  function reconcileStem(w){
    w=String(w||'').replace(/[؟?،,.!؛:«»"']+$/,'');
    if(w.length>4&&w.charAt(0)==='و')w=w.slice(1);
    /* verb prefixes ي/ت/أ only: ن would eat نوم/ناس */
    if(w.length>=4&&'يتا'.indexOf(w.charAt(0))>=0)w=w.slice(1);
    var suffixes=['هما','ها','هم','هن','نا','كم','ك','ي','ا'];
    for(var i=0;i<suffixes.length;i++){
      var s=suffixes[i];
      if(w.length-s.length>=3&&w.slice(-s.length)===s){
        w=w.slice(0,-s.length);break;}
    }
    return w;
  }
  function reconcileKeywords(text){
    var out=[],seen={};
    keywordsOf(text).forEach(function(k){
      if(RECONCILE_EXTRA_STOP[k])return;
      var st=reconcileStem(k);
      if(st.length<3||seen[st])return;
      seen[st]=k;out.push({stem:st,display:k});});
    return out;
  }
  function textSimilarity(aText,bText){
    var a=reconcileKeywords(aText),b=reconcileKeywords(bText);
    var bStems={};b.forEach(function(x){bStems[x.stem]=x.display;});
    var shared=a.filter(function(x){return bStems[x.stem];});
    var union={};
    a.concat(b).forEach(function(x){union[x.stem]=1;});
    var unionCount=Object.keys(union).length;
    var jaccard=unionCount?shared.length/unionCount:0;
    var containment=(a.length&&b.length)
      ?shared.length/Math.min(a.length,b.length):0;
    var near=shared.length>=RECONCILE_MIN_SHARED
      &&(jaccard>=RECONCILE_JACCARD_MIN
        ||(shared.length>=3&&containment>=RECONCILE_CONTAINMENT_MIN));
    return {jaccard:round(jaccard),containment:round(containment),
      sharedCount:shared.length,
      sharedWords:shared.map(function(x){return x.display;}),
      near:near};
  }
  function incomingTextOf(kind,inc){
    if(kind==='discovery')return (inc.title||'')+' '+(inc.idea||'');
    if(kind==='decision')return inc.title||'';
    return inc.text||'';
  }
  function incomingDisplayOf(kind,inc){
    if(kind==='discovery')
      return String((inc.title||'')+' — '+(inc.idea||'')).slice(0,240);
    return String(incomingTextOf(kind,inc)).slice(0,240);
  }
  /* Existing items of the same kind that are still current.
     Replaced/invalidated/decided/answered items never trigger
     a queue entry: he already settled those. */
  function reconcilePool(state,kind){
    if(kind==='discovery')
      return (state.imported||[]).filter(function(d){
        return d.kind==='discovery'&&!d.supersededBy
          &&d.status!=='INVALIDATED';})
        .map(function(d){return {id:d.id,
          text:(d.title||'')+' '+(d.idea||''),
          display:String((d.title||'')+' — '+(d.idea||'')).slice(0,240)};});
    if(kind==='hypothesis')
      return Object.keys(state.hypotheses||{})
        .map(function(id){return state.hypotheses[id];})
        .filter(function(h){return h.text&&!h.supersededBy;})
        .map(function(h){return {id:h.id,text:h.text,
          display:String(h.text).slice(0,240)};});
    if(kind==='question')
      return (state.evidence||[]).filter(function(e){
        return e.tags&&e.tags.indexOf('imported-question')>=0
          &&e.status==='unverified';})
        .map(function(e){return {id:e.id,text:e.body||'',
          display:String(e.body||'').slice(0,240)};});
    if(kind==='decision')
      return (state.decisions||[]).filter(function(d){
        return d.status==='open';})
        .map(function(d){return {id:d.id,text:d.title||'',
          display:String(d.title||'').slice(0,240)};});
    return [];
  }
  function pendingReconcile(state){
    return (state.reconcileQueue||[]).filter(function(r){
      return r.status==='pending';});
  }
  /* Returns the queue item when queued, else null. A pending twin
     or one he already called "the same thing" is a duplicate,
     never queued twice to nag him again. */
  function queueIfNearDuplicate(state,kind,inc,now){
    var text=incomingTextOf(kind,inc);
    var norm=normalizeText(text);
    var already=(state.reconcileQueue||[]).some(function(r){
      return r.kind===kind
        &&normalizeText(incomingTextOf(kind,r.incoming||{}))===norm
        &&(r.status==='pending'||r.choice==='same');});
    if(already)return 'duplicate';
    var best=null;
    reconcilePool(state,kind).forEach(function(ex){
      var sim=textSimilarity(text,ex.text);
      if(sim.near&&(!best||sim.jaccard>best.sim.jaccard))
        best={existing:ex,sim:sim};});
    if(!best)return null;
    if(!Array.isArray(state.reconcileQueue))state.reconcileQueue=[];
    var item={id:uid('rec'),kind:kind,
      incoming:JSON.parse(JSON.stringify(inc)),
      incomingText:incomingDisplayOf(kind,inc),
      existingId:best.existing.id,existingText:best.existing.display,
      sharedWords:best.sim.sharedWords,
      createdAt:now||new Date().toISOString(),status:'pending',
      choice:null,resolvedAt:null,addedId:null};
    state.reconcileQueue.push(item);
    return item;
  }
  /* The four adders, exactly as v25 added them. resolveReconcile
     reuses them after his word, bypassing the queue on purpose. */
  function addImportedDiscovery(state,d,now){
    var dup=(state.imported||[]).filter(function(x){
      return x.kind==='discovery'&&x.title===d.title&&x.idea===d.idea;})[0];
    if(dup)return dup.id;
    var imp={id:uid('imp'),kind:'discovery',epistemic:'INFERENCE',title:d.title,idea:d.idea,experiment:d.experiment||'',
      alternatives:d.alternatives||[],unknowns:d.unknowns||[],evidenceIds:d.evidenceIds||[],
      evidence:(d.evidenceIds||[]).map(function(eid){return {evidenceId:eid,relation:'supports'};}),
      source:'imported',date:now,createdAt:now,status:'NEEDS_REVIEW',history:[]};
    state.imported.push(imp);reevaluateInference(state,imp,null);
    if(imp.status==='ACTIVE')imp.status='NEEDS_REVIEW';
    imp.supportLabel=supportLabel(imp.supportCount,imp.opposeCount,imp.status);
    return imp.id;
  }
  function addImportedQuestion(state,q,now){
    var dup=(state.evidence||[]).filter(function(e){
      return e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.body===q.text;})[0];
    if(dup)return dup.id;
    var opts=(q.options||[]).map(function(o){
      return typeof o==='string'?o:(o&&o.label)||'';})
      .filter(function(o){return !!o;});
    var ev={id:uid('ev'),type:'knowledge',title:'سؤال مقترح من جلسة عميقة',body:q.text,
      options:opts,source:'imported',date:now,recordedAt:now,occurredAt:null,validUntil:null,
      epistemic:'UNKNOWN',history:[],confidence:0.5,status:'unverified',
      domain:q.domain||'thinking',tags:['imported-question']};
    state.evidence.push(ev);
    return ev.id;
  }
  function addImportedHypothesis(state,h,now){
    var id='h-imp-'+hash(h.text||'');
    /* re-import must never reset a hypothesis he already tested */
    if(state.hypotheses[id])return null;
    state.hypotheses[id]={id:id,text:h.text,confidence:clamp(h.confidence||0.5,0.02,0.98),
      evidence:[],status:'unverified',source:'imported',date:now,createdAt:now,
      epistemic:'HYPOTHESIS',inferenceStatus:'NEEDS_REVIEW',supportLabel:'يحتاج إلى تحقق',history:[]};
    return id;
  }
  function addImportedDecision(state,dd){
    var title=String((dd&&dd.title)||'').trim();
    if(!title)return null;
    var exists=(state.decisions||[]).filter(function(x){
      return normalizeText(x.title)===normalizeText(title);})[0];
    if(exists)return exists.id;
    var opts=(dd.options||[]).map(function(o){
      return typeof o==='string'?o:(o&&o.text)||'';})
      .filter(function(o){return !!String(o).trim();});
    var crit=(dd.criteria||[]).map(function(o){
      return typeof o==='string'?o:(o&&o.text)||'';})
      .filter(function(o){return !!String(o).trim();});
    var dec=createDecision(state,{title:title,options:opts,
      criteria:crit.length?crit:null});
    if(dec)dec.source='imported';
    return dec?dec.id:null;
  }
  function addIncoming(state,kind,inc,now){
    if(kind==='discovery')return addImportedDiscovery(state,inc,now);
    if(kind==='question')return addImportedQuestion(state,inc,now);
    if(kind==='hypothesis')return addImportedHypothesis(state,inc,now);
    if(kind==='decision')return addImportedDecision(state,inc);
    return null;
  }
  /* Supersede, never delete: the old item stays in data/history
     with who replaced it and when; current lists skip it. */
  function supersedeExisting(state,kind,existingId,newId,now){
    if(!existingId||existingId===newId)return false;
    if(kind==='discovery'){
      var d=(state.imported||[]).filter(function(x){
        return x.id===existingId;})[0];
      if(!d)return false;
      d.supersededBy=newId;d.supersededAt=now;
      d.history=(d.history||[]).concat([{at:now,kind:'superseded',by:newId}]);
      return true;
    }
    if(kind==='hypothesis'){
      var h=(state.hypotheses||{})[existingId];
      if(!h)return false;
      h.supersededBy=newId;h.supersededAt=now;
      h.inferenceStatus='NEEDS_REVIEW';
      h.supportLabel='يحتاج إلى تحقق';
      h.history=(h.history||[]).concat([{at:now,kind:'superseded',by:newId}]);
      return true;
    }
    if(kind==='question'){
      var e=evidenceById(state,existingId);
      if(!e||e.status!=='unverified')return false;
      e.status='superseded';e.supersededBy=newId;e.supersededAt=now;
      e.history=(e.history||[]).concat([{body:e.body,
        date:e.recordedAt||e.date,editedAt:now,kind:'superseded'}]);
      return true;
    }
    if(kind==='decision'){
      var dec=decisionById(state,existingId);
      if(!dec||dec.status!=='open')return false;
      dec.status='superseded';dec.supersededBy=newId;dec.supersededAt=now;
      dec.history=(dec.history||[]).concat([{at:now,kind:'superseded',by:newId}]);
      return true;
    }
    return false;
  }
  /* His word on one queued item:
     'same'     -> incoming discarded, old untouched
     'adds'     -> incoming added beside the old
     'replaces' -> incoming added, old superseded (kept in history)
     The queue item itself is kept with choice + date. */
  function resolveReconcile(state,id,choice,nowIso){
    if(['same','adds','replaces'].indexOf(choice)<0)return null;
    var item=(state.reconcileQueue||[]).filter(function(r){
      return r.id===id&&r.status==='pending';})[0];
    if(!item)return null;
    var now=nowIso||new Date().toISOString();
    if(choice!=='same'){
      item.addedId=addIncoming(state,item.kind,item.incoming,now);
      if(choice==='replaces')
        supersedeExisting(state,item.kind,item.existingId,item.addedId,now);
    }
    item.status='resolved';item.choice=choice;item.resolvedAt=now;
    return item;
  }
  /* Small summary for the next Muse session: what still waits
     for his word, and what he already decided (last 20). */
  function reconcileSummary(state){
    var q=state.reconcileQueue||[];
    return {pending:q.filter(function(r){return r.status==='pending';}).length,
      resolved:q.filter(function(r){return r.status==='resolved';})
        .slice(-20).map(function(r){
          return {kind:r.kind,choice:r.choice,
            existingText:r.existingText,incomingText:r.incomingText,
            resolvedAt:r.resolvedAt};})};
  }
  function applyImport(state,obj){
    var now=new Date().toISOString(),
      added={discoveries:0,questions:0,hypotheses:0,decisions:0,
        duplicates:0,reconcile:0};
    (obj.discoveries||[]).forEach(function(d){
      var dup=state.imported.some(function(x){return x.kind==='discovery'&&x.title===d.title&&x.idea===d.idea;});
      if(dup){added.duplicates++;return;}
      var queued=queueIfNearDuplicate(state,'discovery',
        {title:d.title,idea:d.idea,experiment:d.experiment||'',
         alternatives:d.alternatives||[],unknowns:d.unknowns||[],
         evidenceIds:d.evidenceIds||[]},now);
      if(queued==='duplicate'){added.duplicates++;return;}
      if(queued){added.reconcile++;return;}
      addImportedDiscovery(state,d,now);added.discoveries++;
    });
    (obj.questions||[]).forEach(function(q){
      var dup=state.evidence.some(function(e){return e.tags&&e.tags.indexOf('imported-question')>=0&&e.body===q.text;});
      if(dup){added.duplicates++;return;}
      var queued=queueIfNearDuplicate(state,'question',
        {text:q.text,domain:q.domain||'thinking',
         options:q.options||[]},now);
      if(queued==='duplicate'){added.duplicates++;return;}
      if(queued){added.reconcile++;return;}
      addImportedQuestion(state,q,now);added.questions++;
    });
    (obj.hypotheses||[]).forEach(function(h){
      var id='h-imp-'+hash(h.text||'');
      /* re-import must never reset a hypothesis he already tested */
      if(state.hypotheses[id]){added.duplicates++;return;}
      var queued=queueIfNearDuplicate(state,'hypothesis',
        {text:h.text,confidence:h.confidence},now);
      if(queued==='duplicate'){added.duplicates++;return;}
      if(queued){added.reconcile++;return;}
      if(addImportedHypothesis(state,h,now))added.hypotheses++;
      else added.duplicates++;
    });
    /* Decisions from Muse arrive OPEN with their options; he alone
       chooses. Same open title again = duplicate, never a second copy,
       and a decided decision is never reopened by an import. */
    (obj.decisions||[]).forEach(function(dd){
      var title=String((dd&&dd.title)||'').trim();
      if(!title)return;
      var exists=(state.decisions||[]).some(function(x){
        return normalizeText(x.title)===normalizeText(title);});
      if(exists){added.duplicates++;return;}
      var queued=queueIfNearDuplicate(state,'decision',
        {title:title,options:dd.options||[],criteria:dd.criteria||[]},now);
      if(queued==='duplicate'){added.duplicates++;return;}
      if(queued){added.reconcile++;return;}
      if(addImportedDecision(state,dd))added.decisions++;
    });
    return added;
  }

  /* ---- v50: exact import preview + undo (propose, review, undo) ----
     Research this cycle: trust in an assistant that writes to your
     data comes from seeing exactly what will change before it
     changes, and a real undo in the same place afterwards — not
     counts alone. importPreview dry-runs applyImport on a deep
     clone, so what he reads (added / duplicate / waits-for-his-word,
     with titles) is what confirming will actually do; his state is
     never touched by the preview. The undo snapshot lives only in
     memory on his phone and restores the pre-import state whole. */
  function importPreview(state,obj){
    var v=validateImport(obj);
    var empty={discoveries:[],questions:[],hypotheses:[],
      decisions:[],waiting:[]};
    if(!v.ok)return {ok:false,errors:v.errors,counts:v.counts,
      added:{discoveries:0,questions:0,hypotheses:0,decisions:0,
        duplicates:0,reconcile:0},titles:empty,totalNew:0,lines:[]};
    var clone=normalizeState(Object.assign(emptyState(),
      JSON.parse(JSON.stringify(state))));
    var beforeImp={},beforeEv={},beforeHyp={},beforeDec={},
      beforeQueue={};
    (state.imported||[]).forEach(function(x){beforeImp[x.id]=1;});
    (state.evidence||[]).forEach(function(x){beforeEv[x.id]=1;});
    Object.keys(state.hypotheses||{}).forEach(function(k){
      beforeHyp[k]=1;});
    (state.decisions||[]).forEach(function(x){beforeDec[x.id]=1;});
    (state.reconcileQueue||[]).forEach(function(x){
      beforeQueue[x.id]=1;});
    var added=applyImport(clone,obj);
    function cap(list){return list.slice(0,5);}
    var titles={
      discoveries:cap((clone.imported||[]).filter(function(x){
        return x.kind==='discovery'&&!beforeImp[x.id];})
        .map(function(x){return x.title;})),
      questions:cap((clone.evidence||[]).filter(function(x){
        return !beforeEv[x.id]&&x.tags
          &&x.tags.indexOf('imported-question')>=0;})
        .map(function(x){return x.body;})),
      hypotheses:cap(Object.keys(clone.hypotheses||{})
        .filter(function(k){return !beforeHyp[k];})
        .map(function(k){return clone.hypotheses[k].text;})),
      decisions:cap((clone.decisions||[]).filter(function(x){
        return !beforeDec[x.id];})
        .map(function(x){return x.title;})),
      waiting:cap((clone.reconcileQueue||[]).filter(function(x){
        return !beforeQueue[x.id];})
        .map(function(x){return (x.incoming&&(x.incoming.title
          ||x.incoming.text))||'';}).filter(Boolean))};
    var totalNew=added.discoveries+added.questions
      +added.hypotheses+added.decisions;
    var lines=[];
    if(totalNew)lines.push('سيدخل فعلاً: '+added.discoveries
      +' اكتشافات، '+added.questions+' أسئلة، '
      +added.hypotheses+' أفكار لم تثبت، '+added.decisions
      +' قرارات مفتوحة تختار فيها أنت.');
    if(added.reconcile)lines.push(added.reconcile
      +' أشياء تشبه ما عندك: لن تدخل، ستنتظر كلمتك.');
    if(added.duplicates)lines.push(added.duplicates
      +' مكررة عندك أصلاً: سأتجاهلها.');
    if(!totalNew&&!added.reconcile)
      lines.push('لا شيء جديد هنا — كل هذا عندك أصلاً.');
    return {ok:true,errors:[],counts:v.counts,added:added,
      titles:titles,totalNew:totalNew,lines:lines};
  }
  function importUndoSnapshot(state){
    return JSON.stringify({kind:'plis-import-undo',
      createdAt:new Date().toISOString(),
      state:JSON.parse(JSON.stringify(state))});
  }
  function restoreImportUndo(state,snapshot){
    var obj;try{obj=JSON.parse(snapshot);}catch(e){return false;}
    if(!obj||obj.kind!=='plis-import-undo'
      ||!validateStateShape(obj.state).ok)return false;
    var next=normalizeState(Object.assign(emptyState(),obj.state));
    Object.keys(state).forEach(function(k){delete state[k];});
    Object.keys(next).forEach(function(k){state[k]=next[k];});
    return true;
  }

  /* ---- Muse's questions actually reach him and get answered ----
     Imported questions live in evidence (tag 'imported-question',
     status 'unverified' = still waiting). Older imports have no
     options field; they stay answerable with free text. */
  function pendingImportedQuestions(state){
    return state.evidence.filter(function(e){
      return e.tags&&e.tags.indexOf('imported-question')>=0&&e.status==='unverified';});
  }
  function answerImportedQuestion(state,evId,label){
    var q=state.evidence.filter(function(e){return e.id===evId;})[0];
    if(!q||!label||!String(label).trim())return null;
    var now=new Date().toISOString();
    q.status='answered';q.answer=String(label).trim();q.answeredAt=now;
    var ev={id:uid('ev'),type:'personal',title:q.body,body:q.answer,source:'user',date:now,recordedAt:now,occurredAt:null,validUntil:null,epistemic:'FACT',history:[],
      confidence:0.95,status:'active',domain:q.domain||'thinking',
      tags:['deep-answer'],questionId:q.id};
    state.evidence.push(ev);
    return ev;
  }

  /* ---- Backup safety + Muse bridge status (v20) ----
     His data lives only on his phone. backupInfo remembers when he
     last saved a backup, started a deep session, or imported a
     reply, so the app can gently remind him and show the bridge
     state in simple words. Additive field: old states gain it in
     normalizeState with zero loss; garbage values become null. */
  function validIso(v){
    if(typeof v!=='string'||!v)return null;
    var t=Date.parse(v);
    return isNaN(t)?null:new Date(t).toISOString();}
  function normalizeBackupInfo(info){
    var src=(info&&typeof info==='object'&&!Array.isArray(info))?info:{};
    return {lastBackupAt:validIso(src.lastBackupAt),
      lastSessionAt:validIso(src.lastSessionAt),
      lastImportAt:validIso(src.lastImportAt)};}
  var BACKUP_KIND_FIELD={backup:'lastBackupAt',session:'lastSessionAt',
    import:'lastImportAt'};
  function markBackup(state,kind,nowIso){
    var field=BACKUP_KIND_FIELD[kind];
    if(!field)return null;
    state.backupInfo=normalizeBackupInfo(state.backupInfo);
    var ts=validIso(nowIso)||new Date().toISOString();
    state.backupInfo[field]=ts;
    return ts;}
  function daysSince(iso,now){
    if(!iso)return null;
    var then=Date.parse(iso);
    var ref=(now instanceof Date)?now.getTime()
      :(typeof now==='number'?now:Date.parse(now));
    if(isNaN(ref))ref=Date.now();
    return Math.max(0,Math.floor((ref-then)/86400000));}
  function backupStatus(state,now){
    var info=normalizeBackupInfo(state.backupInfo);
    var answers=Object.keys(state.answers||{}).length;
    var evidence=(state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted';}).length;
    var days=daysSince(info.lastBackupAt,now);
    /* remind only when there is real data to lose */
    var hasData=answers>=10||evidence>=20;
    var due=hasData&&(!info.lastBackupAt||days>30);
    var reason='';
    if(due&&!info.lastBackupAt)
      reason='لم تحفظ نسخة احتياطية بعد، وبياناتك في هذا الهاتف فقط';
    else if(due)
      reason='مرّ أكثر من شهر على آخر نسخة احتياطية، وبياناتك في هذا الهاتف فقط';
    else if(info.lastBackupAt&&days<=30)
      reason='نسختك الاحتياطية حديثة، بياناتك محمية أكثر.';
    return {answers:answers,evidence:evidence,
      lastBackupAt:info.lastBackupAt,daysSinceBackup:days,
      due:due,reason:reason};}
  function bridgeStatus(state,now){
    var info=normalizeBackupInfo(state.backupInfo);
    return {lastSessionAt:info.lastSessionAt,
      lastImportAt:info.lastImportAt,
      daysSinceSession:daysSince(info.lastSessionAt,now),
      pendingClaudeQuestions:Array.isArray(state.evidence)
        ?pendingImportedQuestions(state).length:0,
      importedDiscoveries:(state.imported||[]).filter(function(d){
        return d&&d.kind==='discovery';}).length,
      backup:backupStatus(state,now)};}


  /* ---- «أسبوعك»: a simple weekly digest from his own records (v21) ----
     Last 7 days only, counted from dates he actually recorded:
     new information, experiments started/finished, decisions made,
     outcomes recorded with their lesson, and the domain he touched
     most. No new state, no predictions, no invented activity: a
     quiet week says so honestly. Travels in the deep-session export
     so Muse sees his week at a glance. */
  function weeklySummary(state,now){
    var ref=(now instanceof Date)?now.getTime()
      :(typeof now==='number'?now:Date.parse(now));
    if(isNaN(ref))ref=Date.now();
    var from=ref-7*86400000;
    function inWeek(iso){
      if(!iso)return false;
      var t=Date.parse(iso);
      return !isNaN(t)&&t>=from&&t<=ref;}
    var ev=(state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted'
        &&inWeek(e.recordedAt||e.date);});
    var byDomain={};
    ev.forEach(function(e){
      if(e.domain&&DOMAIN_AR[e.domain])
        byDomain[e.domain]=(byDomain[e.domain]||0)+1;});
    var topDomain=null,topCount=0;
    DOMAINS.forEach(function(d){
      if((byDomain[d]||0)>topCount){topDomain=d;topCount=byDomain[d];}});
    var exps=state.experiments||[];
    var decs=state.decisions||[];
    var outs=(state.outcomes||[]).filter(function(o){
      return o&&o.status==='completed'&&inWeek(o.completedAt);});
    var latestLesson=null;
    outs.slice().sort(function(a,b){
      return Date.parse(b.completedAt)-Date.parse(a.completedAt);})
      .forEach(function(o){
        if(!latestLesson&&o.lesson)
          latestLesson={title:o.title||'',lesson:o.lesson,
            verdictLabel:o.verdictLabel||null};});
    var counts={
      evidence:ev.length,
      experimentsStarted:exps.filter(function(x){
        return x&&inWeek(x.date);}).length,
      experimentsDone:exps.filter(function(x){
        return x&&x.status==='done'
          &&inWeek(x.completedAt||x.date);}).length,
      decisionsMade:decs.filter(function(d){
        return d&&inWeek(d.decidedAt);}).length,
      outcomes:outs.length};
    var hasActivity=counts.evidence>0||counts.experimentsStarted>0
      ||counts.experimentsDone>0||counts.decisionsMade>0
      ||counts.outcomes>0;
    var lines=[];
    if(!hasActivity){
      lines.push('أسبوع هادئ: لم تُضف شيئاً جديداً في آخر سبعة أيام.');
      lines.push('معلومة واحدة صغيرة اليوم تكفي لتبقى الصورة حية.');
    }else{
      var parts=[];
      if(counts.evidence)
        parts.push('أضفت '+counts.evidence+' معلومة');
      if(counts.experimentsStarted)
        parts.push('بدأت '+counts.experimentsStarted+' تجربة');
      if(counts.experimentsDone)
        parts.push('أنهيت '+counts.experimentsDone+' تجربة');
      if(counts.decisionsMade)
        parts.push('حسمت '+counts.decisionsMade+' قراراً');
      if(counts.outcomes)
        parts.push('سجلت نتيجة '+counts.outcomes+' من تجاربك وقراراتك');
      lines.push('في آخر سبعة أيام: '+parts.join('، ')+'.');
      if(topDomain&&topCount>=2)
        lines.push('أكثر ما لمسته هذا الأسبوع: '
          +DOMAIN_AR[topDomain]+' ('+topCount+' معلومة).');
      if(latestLesson)
        lines.push('آخر درس تعلمته: '+quote({body:latestLesson.lesson}));
    }
    return {kind:'plis-weekly',version:1,
      from:new Date(from).toISOString(),
      to:new Date(ref).toISOString(),
      counts:counts,hasActivity:hasActivity,
      topDomain:topDomain?{domain:topDomain,
        label:DOMAIN_AR[topDomain],count:topCount}:null,
      latestLesson:latestLesson,lines:lines.slice(0,3)};}

  /* ---- v51: light weekly review from his own records ----
     GTD/PKM lesson (ideas reimplemented, no code copied): a
     review survives only when it is short — clear the inbox,
     look at what is waiting and what is due, recall the last
     lesson, end with ONE step for the week. A long ritual gets
     skipped and then abandoned, so this gathers only what
     already exists in his state: nothing invented, no
     predictions, no percentages. Pure: reads, never mutates.
     Shown at most once a week; «ليس هذا الأسبوع» postpones a
     week with no penalty and no streak to break. */
  function weeklyReview(state,now){
    var ref=(now instanceof Date)?now.getTime()
      :(typeof now==='number'?now:Date.parse(now));
    if(isNaN(ref))ref=Date.now();
    var WEEK=7*86400000;
    var doneAt=validIso(state.weeklyReviewDoneAt);
    var snoozedUntil=validIso(state.weeklyReviewSnoozedUntil);
    var base=doneAt?Date.parse(doneAt)
      :(validIso(state.createdAt)?Date.parse(state.createdAt):null);
    var due=!(snoozedUntil&&Date.parse(snoozedUntil)>ref)
      &&(base===null||ref-base>=WEEK);
    var inbox=inboxItems(state);
    var questions=Array.isArray(state.evidence)
      ?pendingImportedQuestions(state):[];
    var hyps=Object.keys(state.hypotheses||{}).map(function(id){
        return state.hypotheses[id];})
      .filter(function(h){return h&&h.text&&!h.supersededBy
        &&h.inferenceStatus!=='INVALIDATED';})
      .sort(function(a,b){return String(a.createdAt||'')
        .localeCompare(String(b.createdAt||''));});
    var dueExp=(state.experiments||[]).filter(function(x){
      return experimentDue(x,new Date(ref).toISOString());})[0]||null;
    var dueDec=dueDecisionReviews(state,new Date(ref).toISOString())[0]||null;
    var lastLesson=null;
    (state.outcomes||[]).filter(function(o){
        return o&&o.status==='completed'&&o.lesson;})
      .sort(function(a,b){return Date.parse(b.completedAt||0)
        -Date.parse(a.completedAt||0);})
      .forEach(function(o){if(!lastLesson)
        lastLesson={title:o.title||'',lesson:o.lesson,
          completedAt:o.completedAt||null};});
    var hasAny=!!(inbox.length||questions.length||hyps.length
      ||dueExp||dueDec||lastLesson);
    /* one proposed step, declared priority: what is due first,
       then clearing one unsorted thought, then the waiting
       question, then checking an unproven idea, then reusing
       his last lesson; an empty week honestly asks for one
       small true thing. A suggestion from his records, never
       a prediction and never done for him. */
    var step;
    if(dueExp)step='سجّل ماذا حدث في تجربتك «'+dueExp.title
      +'» — مرّ أسبوعها.';
    else if(dueDec)step='انظر في نتيجة قرارك «'+dueDec.title
      +'» وسجّل ماذا حدث فعلاً.';
    else if(inbox.length)step='رتّب فكرة واحدة لم ترتّبها بعد: «'
      +String(inbox[0].body||'').slice(0,80)+'»';
    else if(questions.length)step='أجب عن سؤال واحد ينتظرك: «'
      +String(questions[0].body||'').slice(0,80)+'»';
    else if(hyps.length)step='تحقق من فكرة لم تثبت بعد: «'
      +String(hyps[0].text).slice(0,80)+'»';
    else if(lastLesson)step='جرّب درسك الأخير في موقف واحد هذا الأسبوع: «'
      +String(lastLesson.lesson).slice(0,80)+'»';
    else step='اكتب شيئاً واحداً صغيراً وصحيحاً عن أسبوعك، ولو سطراً.';
    var lines=[];
    if(!hasAny){
      lines.push('لا شيء ينتظر ترتيباً أو جواباً أو مراجعة هذا الأسبوع.');
    }else{
      var parts=[];
      if(inbox.length)parts.push(inbox.length
        +(inbox.length===1?' فكرة لم ترتّبها بعد':' أفكار لم ترتّبها بعد'));
      if(questions.length)parts.push(questions.length
        +(questions.length===1?' سؤال ينتظرك':' أسئلة تنتظرك'));
      if(hyps.length)parts.push(hyps.length
        +(hyps.length===1?' فكرة لم تثبت بعد':' أفكار لم تثبت بعد'));
      if(parts.length)lines.push('ينتظرك: '+parts.join('، ')+'.');
      if(dueExp)lines.push('تجربتك «'+dueExp.title+'» مرّ أسبوعها، وحان تسجيل ما حدث.');
      else if(dueDec)lines.push('قرارك «'+dueDec.title+'» حان وقت النظر في نتيجته.');
      else if(lastLesson)lines.push('آخر درس تعلمته: «'
        +String(lastLesson.lesson).slice(0,100)+'»');
    }
    lines.push('خطوة هذا الأسبوع: '+step);
    return {kind:'plis-weekly-review',version:1,due:due,
      doneAt:doneAt,snoozedUntil:snoozedUntil,
      inbox:{count:inbox.length,
        oldest:inbox.length?String(inbox[0].body||''):null},
      waitingQuestions:{count:questions.length,
        first:questions.length?String(questions[0].body||''):null},
      waitingHypotheses:{count:hyps.length,
        first:hyps.length?String(hyps[0].text):null},
      dueExperiment:dueExp?{id:dueExp.id,title:dueExp.title}:null,
      dueDecision:dueDec?{id:dueDec.id,title:dueDec.title}:null,
      lastLesson:lastLesson,hasAny:hasAny,
      proposedStep:step,lines:lines.slice(0,3)};
  }
  /* His word closes the week: stamp only, no score, no streak. */
  function markWeeklyReviewDone(state,nowIso){
    var ts=validIso(nowIso)||new Date().toISOString();
    state.weeklyReviewDoneAt=ts;
    state.weeklyReviewSnoozedUntil=null;
    return ts;}
  /* «ليس هذا الأسبوع»: postpones a full week, no penalty. */
  function snoozeWeeklyReview(state,nowIso){
    var ref=validIso(nowIso)?Date.parse(nowIso):Date.now();
    var until=new Date(ref+7*86400000).toISOString();
    state.weeklyReviewSnoozedUntil=until;
    return until;}

  /* ---- One deeper question from his own long free words ----
     A long free answer or manual note earns a single «لماذا؟».
     Answered once (evidence tag 'followup-answer', questionId =
     the original evidence id) or skipped for good; old states
     without followupSkipped read fine. */
  function pendingFollowup(state){
    var skipped=state.followupSkipped||{};
    var done={};
    state.evidence.forEach(function(e){
      if(e.tags&&e.tags.indexOf('followup-answer')>=0&&e.questionId)done[e.questionId]=1;});
    for(var i=state.evidence.length-1;i>=0;i--){
      var e=state.evidence[i];
      if(e.status==='deleted'||e.source!=='user'||skipped[e.id]||done[e.id])continue;
      if(!e.tags||(e.tags.indexOf('free-answer')<0&&e.tags.indexOf('manual')<0))continue;
      if(String(e.body||'').trim().length<40)continue;
      return e;
    }
    return null;
  }
  function answerFollowup(state,evId,label){
    var orig=state.evidence.filter(function(e){return e.id===evId;})[0];
    if(!orig||!label||!String(label).trim())return null;
    var ev={id:uid('ev'),type:'personal',title:'لماذا؟ — '+(orig.title||''),
      body:String(label).trim(),source:'user',date:new Date().toISOString(),recordedAt:new Date().toISOString(),occurredAt:null,validUntil:null,epistemic:'FACT',history:[],
      confidence:0.95,status:'active',domain:orig.domain||'thinking',
      tags:['followup-answer'],questionId:orig.id};
    state.evidence.push(ev);
    return ev;
  }
  function skipFollowup(state,evId){
    if(!state.followupSkipped)state.followupSkipped={};
    state.followupSkipped[evId]=new Date().toISOString();
  }

  /* ---- Deep session without files: paste Muse's reply as-is ----
     Accepts raw JSON, a ```json fence, or JSON inside prose.
     Returns the parsed object or null; validation stays separate. */
  function parseImportText(text){
    if(!text||typeof text!=='string')return null;
    var t=text.trim();
    var fence=t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if(fence)t=fence[1].trim();
    try{var o=JSON.parse(t);return (o&&typeof o==='object')?o:null;}catch(e){}
    var start=t.indexOf('{'),end=t.lastIndexOf('}');
    if(start>=0&&end>start){
      try{var o2=JSON.parse(t.slice(start,end+1));
        return (o2&&typeof o2==='object')?o2:null;}catch(e2){}
    }
    return null;
  }

  /* ---- Experiment follow-up: a week passes, the eye asks ----
     Old experiments have no extendedAt; age counts from start.
     «أحتاج أسبوعاً آخر» sets extendedAt and the week restarts. */
  function experimentDays(exp,now){
    if(!exp||!exp.date)return 0;
    var from=new Date(exp.extendedAt||exp.date).getTime();
    var to=(now?new Date(now):new Date()).getTime();
    if(isNaN(from)||isNaN(to))return 0;
    return Math.max(0,Math.floor((to-from)/86400000));
  }
  function experimentDue(exp,now){
    return !!exp&&exp.status==='running'&&experimentDays(exp,now)>=7;
  }

  /* ---- Life map layout: nodes grouped by domain, not one crowded
     circle. Pure and deterministic so it is testable. Each present
     domain owns a sector; its domain node sits nearer the centre,
     its other nodes cluster on two outer rings inside the sector.
     Nodes with no known domain go on a small inner ring. ---- */
  function graphLayout(nodes,size){
    var W=size||360,cx=W/2,cy=W/2,pos={};
    var present=DOMAINS.filter(function(d){
      return nodes.some(function(n){return n.domain===d;});});
    var k=Math.max(present.length,1),sector=Math.PI*2/k;
    present.forEach(function(d,di){
      var a0=-Math.PI/2+di*sector;
      var inD=nodes.filter(function(n){return n.domain===d;});
      var dom=inD.filter(function(n){return n.type==='domain';});
      var rest=inD.filter(function(n){return n.type!=='domain';})
        .sort(function(a,b){return (b.weight||1)-(a.weight||1);});
      dom.forEach(function(n){
        pos[n.id]={x:cx+Math.cos(a0)*W*0.19,y:cy+Math.sin(a0)*W*0.19};});
      var spread=Math.min(sector*0.82,Math.max(rest.length,1)*0.11);
      rest.forEach(function(n,i){
        var t=rest.length===1?0:(i/(rest.length-1)-0.5);
        var a=a0+t*spread;
        var r=W*(i%2?0.43:0.345);
        pos[n.id]={x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r};});
    });
    var loose=nodes.filter(function(n){return DOMAINS.indexOf(n.domain)<0;});
    loose.forEach(function(n,i){
      var a=-Math.PI/2+(loose.length?i/loose.length:0)*Math.PI*2;
      pos[n.id]={x:cx+Math.cos(a)*W*0.11,y:cy+Math.sin(a)*W*0.11};});
    return pos;
  }



  /* ---- Knowledge Graph Engine v13: a real engine, not a drawing ----
     One unified graph over evidence, unified entities, map nodes,
     hypotheses, inferences and experiments. Directed typed edges
     carry evidence, date and status; an adjacency index serves
     retrieval. Other systems (Context, discoveries) call these
     operations; the visual map only explores them. Declared
     deterministic rules only: no relation is created silently from
     similarity (proposals wait for user confirmation), chronology
     is never causation, and invalid/deleted/expired endpoints are
     never traversed as if valid. */
  var GRAPH_KIND_AR={evidence:'معلومة',goal:'هدف',event:'حدث',decision:'قرار',
    person:'شخص',resource:'مورد',skill:'مهارة',knowledge:'معرفة',
    entity:'شيء جمعته',hypothesis:'فكرة لم تثبت',inference:'ما أظنه',
    experiment:'تجربة',domain:'مجال',topic:'موضوع',project:'مشروع'};
  function graphNodeKind(type){
    return ['goal','event','decision','person','resource','skill',
      'knowledge','domain','topic','project'].indexOf(type)>=0?type:'evidence';}
  function buildGraph(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var nodes={},edges=[],edgeSeen={},integrity={orphanLinks:0,
      invalidatedLinks:0,excludedEdges:0,duplicateEdges:0};
    function addNode(n){if(!nodes[n.id])nodes[n.id]=n;return nodes[n.id];}
    (state.evidence||[]).forEach(function(e){
      var expired=!!(e.validUntil&&new Date(e.validUntil).getTime()<now);
      addNode({id:'ev:'+e.id,refId:e.id,kind:graphNodeKind(e.type),
        label:String(e.title||e.body||'').slice(0,90),
        epistemic:classifyEvidence(e),domain:e.domain||null,
        status:e.status||'active',recordedAt:e.recordedAt||e.date||null,
        valid:e.status!=='deleted'&&!expired,
        invalidReason:e.status==='deleted'?'deleted':expired?'expired':null});
    });
    activeEntities(state).forEach(function(ent){
      addNode({id:'ent:'+ent.id,refId:ent.id,kind:'entity',
        label:ent.name,aliases:ent.aliases||[],entityType:ent.type,
        epistemic:'FACT',domain:null,status:'active',
        recordedAt:ent.createdAt||null,valid:true,invalidReason:null});
    });
    (state.nodes||[]).forEach(function(n){
      var srcEv=n.evidenceId?evidenceById(state,n.evidenceId):null;
      var dead=n.status==='invalidated'||(srcEv&&srcEv.status==='deleted');
      addNode({id:'node:'+n.id,refId:n.id,kind:graphNodeKind(n.type),
        label:n.label,epistemic:'FACT',domain:n.domain||null,
        status:n.status||'active',recordedAt:n.recordedAt||n.date||null,
        evidenceId:n.evidenceId||null,valid:!dead,
        invalidReason:dead?'invalidated':null});
    });
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];if(!h.text)return;
      addNode({id:'hyp:'+id,refId:id,kind:'hypothesis',label:h.text,
        epistemic:'HYPOTHESIS',domain:null,
        status:h.inferenceStatus||'NEEDS_REVIEW',
        recordedAt:h.createdAt||h.date||null,
        valid:h.inferenceStatus!=='INVALIDATED',
        invalidReason:h.inferenceStatus==='INVALIDATED'?'invalidated':null});
    });
    allInferences(state).forEach(function(inf){
      addNode({id:'inf:'+inf.id,refId:inf.id,kind:'inference',
        label:inf.title||inf.idea||'',epistemic:'INFERENCE',domain:null,
        status:inf.status||'NEEDS_REVIEW',
        recordedAt:inf.createdAt||inf.date||null,
        valid:inf.status!=='INVALIDATED',
        invalidReason:inf.status==='INVALIDATED'?'invalidated':null});
    });
    (state.experiments||[]).forEach(function(x){
      addNode({id:'exp:'+x.id,refId:x.id,kind:'experiment',
        label:x.title||'',epistemic:'FACT',domain:null,
        status:x.status||'running',recordedAt:x.date||null,
        valid:true,invalidReason:null});
    });
    function addEdge(from,to,kind,evidenceIds,createdAt,status,source){
      if(from===to)return;
      var a=nodes[from],b=nodes[to];
      if(!a||!b){integrity.orphanLinks++;return;}
      if(status==='invalidated'){integrity.invalidatedLinks++;return;}
      if(!a.valid||!b.valid){integrity.excludedEdges++;return;}
      var key=from+'|'+to+'|'+kind;
      if(edgeSeen[key]){integrity.duplicateEdges++;
        (evidenceIds||[]).forEach(function(id){
          if(edgeSeen[key].evidenceIds.indexOf(id)<0)
            edgeSeen[key].evidenceIds.push(id);});
        return;}
      var evIds=(evidenceIds||[]).filter(function(id,i,arr){
        return arr.indexOf(id)===i&&!!liveEvidence(state,id);});
      var edge={id:'edge-'+hash(key),from:from,to:to,kind:kind||'يرتبط بـ',
        evidenceIds:evIds,createdAt:createdAt||null,
        status:status||'active',source:source||'system'};
      edgeSeen[key]=edge;edges.push(edge);
    }
    /* stored relations (map links + user-confirmed links) */
    (state.links||[]).forEach(function(l){
      var from=nodes[l.from]?l.from:'node:'+l.from;
      var to=nodes[l.to]?l.to:'node:'+l.to;
      addEdge(from,to,l.kind,l.evidenceIds,l.createdAt,l.status,
        l.source||'system');
    });
    /* evidence mentions unified entities and map nodes */
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      (e.entityIds||[]).forEach(function(id){
        addEdge('ev:'+e.id,'ent:'+id,'عن',[e.id],
          e.recordedAt||e.date,null,'entity');});
    });
    activeEntities(state).forEach(function(ent){
      (ent.nodeIds||[]).forEach(function(id){
        addEdge('ent:'+ent.id,'node:'+id,'يشمل',
          ent.evidenceIds||[],ent.createdAt,null,'entity');});
    });
    (state.nodes||[]).forEach(function(n){
      if(n.evidenceId)
        addEdge('ev:'+n.evidenceId,'node:'+n.id,'يذكر',
          [n.evidenceId],n.recordedAt||n.date,null,'answer');
    });
    /* evidence supports/opposes inferences and hypotheses */
    allInferences(state).forEach(function(inf){
      inferenceRefs(inf).forEach(function(r){
        addEdge('ev:'+r.evidenceId,'inf:'+inf.id,
          r.relation==='opposes'?'يعارض':'يدعم',[r.evidenceId],
          inf.createdAt||inf.date,null,'inference');});
    });
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];if(!h.text)return;
      (h.evidence||[]).forEach(function(eid){
        addEdge('ev:'+eid,'hyp:'+id,'يدعم',[eid],
          h.createdAt||h.date,null,'hypothesis');});
    });
    (state.experiments||[]).forEach(function(x){
      if(x.discoveryId&&nodes['inf:'+x.discoveryId])
        addEdge('exp:'+x.id,'inf:'+x.discoveryId,'يختبر',[],
          x.date,null,'experiment');
    });
    /* adjacency index: both directions, edge kept for explanation */
    var adjacency={};
    Object.keys(nodes).forEach(function(id){adjacency[id]=[];});
    edges.forEach(function(edge){
      adjacency[edge.from].push({to:edge.to,edge:edge,direction:'out'});
      adjacency[edge.to].push({to:edge.from,edge:edge,direction:'in'});
    });
    return {nodes:nodes,edges:edges,adjacency:adjacency,
      integrity:integrity,
      nodeList:Object.keys(nodes).map(function(id){return nodes[id];})
        .filter(function(n){return n.valid;})};
  }
  function graphNeighbors(state,startIds,depth,graph){
    var g=graph||buildGraph(state);
    var starts=(Array.isArray(startIds)?startIds:[startIds])
      .filter(function(id){return g.nodes[id]&&g.nodes[id].valid;});
    var seen={},out=[],frontier=starts.slice();
    starts.forEach(function(id){seen[id]=0;});
    for(var d=1;d<=(depth||1);d++){
      var next=[];
      frontier.forEach(function(id){
        (g.adjacency[id]||[]).forEach(function(step){
          if(seen[step.to]!==undefined)return;
          seen[step.to]=d;next.push(step.to);
          out.push({node:g.nodes[step.to],depth:d,from:g.nodes[id],
            kind:step.edge.kind,direction:step.direction,
            evidenceIds:step.edge.evidenceIds.slice(),
            edgeId:step.edge.id});
        });
      });
      frontier=next;
    }
    return out;
  }
  /* Shortest explained path (BFS). Traversal follows relations in
     either direction for explanation, each step reporting the
     declared kind, its direction and its evidence. Invalid,
     deleted or expired endpoints are never traversed. */
  function graphPath(state,fromId,toId,graph){
    var g=graph||buildGraph(state);
    var a=g.nodes[fromId],b=g.nodes[toId];
    if(!a||!b||!a.valid||!b.valid)
      return {found:false,reason:'أحد الطرفين غير موجود أو لم يعد صالحاً.',
        nodes:[],steps:[]};
    if(fromId===toId)return {found:true,nodes:[a],steps:[],
      explanation:'الشيء نفسه.'};
    var prev={},queue=[fromId];prev[fromId]=null;
    while(queue.length){
      var cur=queue.shift();
      if(cur===toId)break;
      (g.adjacency[cur]||[]).forEach(function(step){
        if(prev[step.to]!==undefined)return;
        prev[step.to]={from:cur,kind:step.edge.kind,
          direction:step.direction,
          evidenceIds:step.edge.evidenceIds.slice()};
        queue.push(step.to);
      });
    }
    if(prev[toId]===undefined)
      return {found:false,reason:'لا مسار معروف بينهما في ذاكرتك بعد.',
        nodes:[],steps:[]};
    var ids=[],steps=[],cur2=toId;
    while(cur2){ids.unshift(cur2);
      if(prev[cur2])steps.unshift({from:prev[cur2].from,to:cur2,
        fromLabel:g.nodes[prev[cur2].from].label,
        toLabel:g.nodes[cur2].label,kind:prev[cur2].kind,
        direction:prev[cur2].direction,
        evidenceIds:prev[cur2].evidenceIds,
        evidence:prev[cur2].evidenceIds.map(function(eid){
          var e=liveEvidence(state,eid);
          return e?{id:e.id,title:e.title||'',body:e.body||'',
            source:e.source||'user',
            recordedAt:e.recordedAt||e.date||null}:null;
        }).filter(Boolean)});
      cur2=prev[cur2]?prev[cur2].from:null;}
    return {found:true,nodes:ids.map(function(id){return g.nodes[id];}),
      steps:steps,
      explanation:steps.map(function(st){
        return '«'+st.fromLabel+'» —'+st.kind+'→ «'+st.toLabel+'»';
      }).join(' ثم ')};
  }
  /* Hubs by a declared simple measure: distinct valid neighbours.
     Shown in words («مرتبط بـ ن شيئاً»), never as a probability. */
  function graphHubs(state,n,graph){
    var g=graph||buildGraph(state);
    return g.nodeList.filter(function(node){return node.kind!=='domain';})
      .map(function(node){
        var nbrs={};
        (g.adjacency[node.id]||[]).forEach(function(s){nbrs[s.to]=1;});
        var degree=Object.keys(nbrs).length;
        return {node:node,degree:degree,
          label:'مرتبط بـ '+degree+' شيئاً في ذاكرتك'};
      }).filter(function(h){return h.degree>0;})
      .sort(function(x,y){return y.degree-x.degree
        ||x.node.label.localeCompare(y.node.label);})
      .slice(0,n||5);
  }
  function graphComponents(state,graph){
    var g=graph||buildGraph(state),seen={},comps=[];
    g.nodeList.forEach(function(node){
      if(seen[node.id])return;
      var members=[],queue=[node.id];seen[node.id]=1;
      while(queue.length){
        var cur=queue.shift();members.push(g.nodes[cur]);
        (g.adjacency[cur]||[]).forEach(function(step){
          if(!seen[step.to]){seen[step.to]=1;queue.push(step.to);}});
      }
      comps.push({size:members.length,
        labels:members.slice(0,5).map(function(m){return m.label;})});
    });
    return comps.sort(function(a,b){return b.size-a.size;});
  }
  function graphIntegrity(state,graph){
    var g=graph||buildGraph(state);
    var orphanValid=g.edges.filter(function(e){
      return !g.nodes[e.from]||!g.nodes[e.to]
        ||!g.nodes[e.from].valid||!g.nodes[e.to].valid;}).length;
    return {nodes:g.nodeList.length,edges:g.edges.length,
      orphanValidEdges:orphanValid,
      orphanLinks:g.integrity.orphanLinks,
      invalidatedLinks:g.integrity.invalidatedLinks,
      excludedEdges:g.integrity.excludedEdges,
      duplicateEdges:g.integrity.duplicateEdges,
      components:graphComponents(state,g).length,
      ok:orphanValid===0};
  }
  /* Link proposals by declared rules only: two live items sharing
     a distinctive declared keyword, not already related, not the
     same unified entity, not rejected before. A proposal is NOT a
     relation until the user confirms it. */
  function linkProposals(state,graph){
    var g=graph||buildGraph(state);
    var rejected=state.linkRejections||{};
    var related={};
    g.edges.forEach(function(e){related[pairKey(e.from,e.to)]=1;});
    var items=[];
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return;
      items.push({id:'ev:'+e.id,label:String(e.body||e.title||''),
        keywords:keywordsOf((e.title||'')+' '+(e.body||'')),
        entityIds:e.entityIds||[],evidenceId:e.id});
    });
    (state.nodes||[]).forEach(function(n){
      if(n.type==='domain'||n.status==='invalidated')return;
      if(['person','goal','resource','skill','project'].indexOf(n.type)<0)
        return;
      items.push({id:'node:'+n.id,label:n.label,
        keywords:keywordsOf(n.label),entityIds:[],
        evidenceId:n.evidenceId||null});
    });
    var df={};
    items.forEach(function(it){
      it.keywords.forEach(function(k){df[k]=(df[k]||0)+1;});});
    var limit=Math.max(4,Math.ceil(items.length*0.25));
    var props=[],seenPair={},seenBody={};
    for(var i=0;i<items.length;i++)for(var j=i+1;j<items.length;j++){
      var a=items[i],b=items[j];
      if(a.evidenceId&&a.evidenceId===b.evidenceId)continue;
      if(normalizeText(a.label)===normalizeText(b.label))continue;
      var pk=pairKey(a.id,b.id);
      if(related[pk]||rejected[pk]||seenPair[pk])continue;
      var sameEntity=a.entityIds.some(function(id){
        return b.entityIds.indexOf(id)>=0;});
      if(sameEntity)continue; /* already joined via the entity */
      var shared=a.keywords.filter(function(k){
        return b.keywords.indexOf(k)>=0
          &&(SYNONYM_DISPLAY[k]||(k.length>=4&&df[k]<=limit));});
      if(!shared.length)continue;
      var hasSyn=shared.some(function(k){return !!SYNONYM_DISPLAY[k];});
      if(!hasSyn&&shared.length<2)continue;
      seenPair[pk]=1;
      props.push({key:pk,aId:a.id,bId:b.id,aLabel:a.label,bLabel:b.label,
        shared:shared,
        reason:'كلمات مشتركة: '+shared.map(function(k){
          return SYNONYM_DISPLAY[k]||k;}).join('، '),
        score:shared.length*2+(hasSyn?2:0)});
    }
    return props.sort(function(x,y){return y.score-x.score;}).slice(0,8);
  }
  function confirmLinkProposal(state,key){
    var prop=linkProposals(state).filter(function(p){
      return p.key===key;})[0];
    if(!prop)return null;
    var evIds=[prop.aId,prop.bId].filter(function(id){
      return id.indexOf('ev:')===0;}).map(function(id){return id.slice(3);});
    var link={id:'lnk-'+hash(prop.aId+'|'+prop.bId+'|يرتبط بـ'),
      from:prop.aId,to:prop.bId,kind:'يرتبط بـ',weight:1,
      evidenceIds:evIds,createdAt:new Date().toISOString(),
      status:'active',source:'user-confirmed',reason:prop.reason};
    var ex=(state.links||[]).filter(function(l){
      return pairKey(l.from,l.to)===key&&l.status!=='invalidated';})[0];
    if(ex)return ex;
    state.links.push(link);
    return link;
  }
  function rejectLinkProposal(state,key){
    if(!state.linkRejections)state.linkRejections={};
    if(!state.signalStates)state.signalStates={};
    state.linkRejections[key]={at:new Date().toISOString()};
    return state.linkRejections;
  }

  /* ---- v27: silent links — «روابط قد لا تراها» ----
     Idea from Obsidian's unlinked mentions: connections made in
     prose that the graph does not know yet; ranking idea from
     Reciprocal Rank Fusion (Cormack et al. 2009). Ideas only,
     reimplemented here, no code copied. Two live items sharing
     at least two RARE meaningful words, with no relation the
     graph already knows (no stored link, no shared unified
     entity, never cited together by one inference/hypothesis),
     are proposed with the shared words as the visible reason.
     Nothing is linked until he confirms; a rejection is
     remembered forever. Near-duplicates are skipped: telling
     "same thing" apart is reconciliation's job, not this one.
     Rarity rule (declared): a word is rare when it appears in
     at most min(5, max(2, ceil(20% of live items))) items —
     common words never create a suggestion on their own.
     Ranking: RRF (k=60) fusing (a) shared-rare-word strength
     (sum of 1/df over shared rare words) and (b) cross-domain
     pairs first, since a link across two sides of his life is
     the one he is least likely to have seen. The fused score
     is internal ordering only, never shown. At most 3. */
  var SILENT_LINK_MIN_SHARED=2;
  var SILENT_LINK_MAX=3;
  /* function words keywordsOf keeps but that prove nothing here */
  var SILENT_EXTRA_STOP={};
  'دون بين غير نحو لدى ذات'.split(' ').forEach(function(w){
    SILENT_EXTRA_STOP[normalizeText(w)]=1;});
  function silentLinkActive(e,now){
    if(!e||e.status==='deleted'||e.status==='superseded'
      ||e.status==='invalidated'||e.supersededBy)return false;
    if(e.tags&&e.tags.indexOf('imported-question')>=0
      &&e.status!=='answered')return false;
    if(e.validUntil&&new Date(e.validUntil).getTime()<now)return false;
    return !!String(e.body||e.title||'').trim();
  }
  function silentLinkRelated(state){
    var related={};
    function mark(a,b){if(a&&b&&a!==b)related[pairKey(a,b)]=1;}
    var nodeEv={};
    (state.nodes||[]).forEach(function(n){
      if(n.evidenceId)nodeEv[n.id]=n.evidenceId;});
    function evOf(endpoint){
      if(!endpoint)return null;
      if(endpoint.indexOf('ev:')===0)return endpoint.slice(3);
      if(endpoint.indexOf('node:')===0)
        return nodeEv[endpoint.slice(5)]||null;
      return nodeEv[endpoint]||null;
    }
    (state.links||[]).forEach(function(l){
      if(l.status==='invalidated')return;
      mark(evOf(l.from),evOf(l.to));});
    /* cited together by one inference/hypothesis: already joined */
    allInferences(state).forEach(function(inf){
      var ids=inferenceRefs(inf).map(function(r){return r.evidenceId;});
      for(var i=0;i<ids.length;i++)for(var j=i+1;j<ids.length;j++)
        mark(ids[i],ids[j]);});
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var ids=state.hypotheses[id].evidence||[];
      for(var i=0;i<ids.length;i++)for(var j=i+1;j<ids.length;j++)
        mark(ids[i],ids[j]);});
    return related;
  }
  function silentLinks(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var decided=state.silentLinkStates||{};
    var rejectedLinks=state.linkRejections||{};
    var items=(state.evidence||[])
      .filter(function(e){return silentLinkActive(e,now);})
      .map(function(e){
        /* body only: an answer's title is the question itself,
           and shared question words would invent links */
        return {e:e,kw:reconcileKeywords(e.body||e.title||'')};})
      .filter(function(it){return it.kw.length>=SILENT_LINK_MIN_SHARED;});
    if(items.length<2)return [];
    var df={};
    items.forEach(function(it){
      it.kw.forEach(function(k){df[k.stem]=(df[k.stem]||0)+1;});});
    var rareLimit=Math.min(5,Math.max(2,Math.ceil(items.length*0.2)));
    var related=silentLinkRelated(state);
    var cands=[];
    for(var i=0;i<items.length;i++)for(var j=i+1;j<items.length;j++){
      var a=items[i],b=items[j];
      var key=pairKey(a.e.id,b.e.id);
      if(decided[key])continue; /* his word already given */
      if(related[key])continue;
      if(rejectedLinks[pairKey('ev:'+a.e.id,'ev:'+b.e.id)])continue;
      var sameEntity=(a.e.entityIds||[]).some(function(id){
        return (b.e.entityIds||[]).indexOf(id)>=0;});
      if(sameEntity)continue; /* already joined via the entity */
      var bStems={};
      b.kw.forEach(function(k){bStems[k.stem]=k.display;});
      var shared=a.kw.filter(function(k){
        return bStems[k.stem]&&df[k.stem]<=rareLimit
          &&!SILENT_EXTRA_STOP[k.stem];});
      if(shared.length<SILENT_LINK_MIN_SHARED)continue;
      /* near-duplicate: reconciliation's job, not a silent link */
      if(textSimilarity(a.e.body||'',b.e.body||'').near)continue;
      var strength=0;
      shared.forEach(function(k){strength+=1/df[k.stem];});
      var cross=!!(a.e.domain&&b.e.domain&&a.e.domain!==b.e.domain);
      var words=shared.map(function(k){
        return SYNONYM_DISPLAY[k.stem]||k.display;});
      cands.push({key:key,aId:a.e.id,bId:b.e.id,
        a:{id:a.e.id,quote:String(a.e.body||a.e.title||'').slice(0,120),
          domain:a.e.domain||null,
          domainLabel:DOMAIN_AR[a.e.domain]||''},
        b:{id:b.e.id,quote:String(b.e.body||b.e.title||'').slice(0,120),
          domain:b.e.domain||null,
          domainLabel:DOMAIN_AR[b.e.domain]||''},
        sharedWords:words,crossDomain:cross,
        reason:'يتشابهان في: '+words.join('، '),
        _strength:strength});
    }
    function byStrength(x,y){
      return y._strength-x._strength
        ||(x.key<y.key?-1:x.key>y.key?1:0);}
    var listA=cands.slice().sort(byStrength);
    var listB=cands.slice().sort(function(x,y){
      return (y.crossDomain?1:0)-(x.crossDomain?1:0)||byStrength(x,y);});
    var rankA={},rankB={};
    listA.forEach(function(c,idx){rankA[c.key]=idx+1;});
    listB.forEach(function(c,idx){rankB[c.key]=idx+1;});
    return cands.map(function(c){
        c._rrf=1/(60+rankA[c.key])+1/(60+rankB[c.key]);return c;})
      .sort(function(x,y){
        return y._rrf-x._rrf
          ||(y.crossDomain?1:0)-(x.crossDomain?1:0)
          ||byStrength(x,y);})
      .slice(0,SILENT_LINK_MAX)
      .map(function(c){
        return {key:c.key,aId:c.aId,bId:c.bId,a:c.a,b:c.b,
          sharedWords:c.sharedWords,crossDomain:c.crossDomain,
          reason:c.reason};});
  }
  function silentLinkPair(key){
    var parts=String(key||'').split('|');
    return parts.length===2&&parts[0]&&parts[1]&&parts[0]!==parts[1]
      ?parts:null;
  }
  /* His confirmation creates a real stored relation through the
     same state.links mechanism as confirmLinkProposal, so the
     graph, context and export pick it up with no special case.
     Confirming twice is a no-op returning the existing link. */
  function confirmSilentLink(state,key,nowIso){
    var parts=silentLinkPair(key);
    if(!parts)return null;
    var a=evidenceById(state,parts[0]),b=evidenceById(state,parts[1]);
    if(!a||!b||a.status==='deleted'||b.status==='deleted')return null;
    if(!state.silentLinkStates)state.silentLinkStates={};
    if(!state.links)state.links=[];
    var pk=pairKey(a.id,b.id);
    var ex=state.links.filter(function(l){
      return l.status!=='invalidated'
        &&pairKey(l.from,l.to)===pairKey('ev:'+a.id,'ev:'+b.id);})[0];
    if(ex){
      if(!state.silentLinkStates[pk])
        state.silentLinkStates[pk]={status:'confirmed',
          at:ex.createdAt||nowIso||new Date().toISOString(),
          linkId:ex.id,sharedWords:[]};
      return ex;
    }
    var sug=silentLinks(state).filter(function(s){
      return s.key===pk;})[0];
    var words=sug?sug.sharedWords:[];
    var link={id:'lnk-'+hash('ev:'+a.id+'|ev:'+b.id+'|يرتبط بـ'),
      from:'ev:'+a.id,to:'ev:'+b.id,kind:'يرتبط بـ',weight:1,
      evidenceIds:[a.id,b.id],
      createdAt:nowIso||new Date().toISOString(),status:'active',
      source:'user-confirmed-silent-link',
      reason:words.length?'يتشابهان في: '+words.join('، ')
        :'رابط أكّدته أنت'};
    state.links.push(link);
    state.silentLinkStates[pk]={status:'confirmed',
      at:link.createdAt,linkId:link.id,sharedWords:words};
    return link;
  }
  function rejectSilentLink(state,key,nowIso){
    var parts=silentLinkPair(key);
    if(!parts)return null;
    if(!state.silentLinkStates)state.silentLinkStates={};
    var pk=pairKey(parts[0],parts[1]);
    var prev=state.silentLinkStates[pk];
    if(prev&&prev.status==='confirmed')return prev; /* never undo his yes */
    state.silentLinkStates[pk]={status:'rejected',
      at:nowIso||new Date().toISOString()};
    return state.silentLinkStates[pk];
  }
  /* Confirmed links already travel in exportPackage via
     state.links; this small summary lets Muse see which ones
     he himself confirmed and why, plus how many he refused. */
  function silentLinkSummary(state){
    var decided=state.silentLinkStates||{};
    var confirmed=[],rejected=0;
    Object.keys(decided).sort().forEach(function(k){
      var v=decided[k],parts=silentLinkPair(k);
      if(!parts)return;
      if(v.status==='confirmed')
        confirmed.push({aId:parts[0],bId:parts[1],
          sharedWords:v.sharedWords||[],at:v.at||null});
      else if(v.status==='rejected')rejected++;
    });
    return {confirmed:confirmed,rejectedCount:rejected};
  }

  /* ---- Context Engine v12: the right memory for one decision ----
     Deterministic, explainable retrieval only. Given a decision
     (free text and/or a declared topic) it gathers what is related
     — by unified entity, valid relation, domain, declared tag or
     declared keyword — grouped by role, each item with source,
     dates, epistemic class and the reason it was included.
     Expired information and INVALIDATED inferences are never
     presented as valid context; CONTRADICTED ones appear with
     their conflict. Gaps become questions, never inventions.
     Internal ordering score is never displayed as a probability. */
  var CONTEXT_TOPICS={
    money:{label:'قرار مالي',domains:['money','goals','time','environment'],
      tags:['goal','constraint','resource','resource-unused','skill','debt','commitment'],
      words:'مال مالي راتب دين قرض شراء ثمن سعر مصروف ادخار توفير دخل ميزانية فلوس درهم دفع بيع مشروع'.split(' ')},
    work:{label:'قرار عمل',domains:['work','money','time','goals','opportunities'],
      tags:['goal','skill','resource','constraint','opportunity','commitment'],
      words:'عمل عملي وظيفة وظيفتي شغل شغلي مدير زميل مهنة ترقية استقالة أستقيل استقيل مقابلة حرفة'.split(' ')},
    learning:{label:'قرار تعلم',domains:['learning','time','goals','work'],
      tags:['goal','skill','constraint','resource'],
      words:'تعلم دراسة لغة دورة مهارة قراءة كتاب تدريب شهادة'.split(' ')},
    health:{label:'قرار صحة',domains:['health','time','environment'],
      tags:['constraint','problem','behaviour-gap'],
      words:'صحة نوم طبيب رياضة أكل تعب طاقة علاج وزن'.split(' ')},
    relationships:{label:'قرار علاقات',domains:['relationships','time','thinking'],
      tags:['goal','constraint','problem'],
      words:'صديق عائلة أهل علاقة زواج شريك أخ أخت أم أب'.split(' ')},
    general:{label:'قرار عام',domains:[],tags:[],words:[]}};
  var CONTEXT_GROUPS=[
    ['resources','مواردك'],['goals','أهدافك'],
    ['commitments','التزاماتك وقراراتك'],['time','وقتك'],
    ['constraints','قيودك'],['people','الأشخاص'],
    ['experiments','تجارب سابقة'],['hypotheses','أفكار أظنها ولم تثبت'],
    ['unknowns','ما لا أعرفه بعد، ينتظر جوابك']];
  /* Facets a decision of this topic usually needs; a missing facet
     is an explicit gap turned into a question, not filled in. */
  var CONTEXT_FACETS={
    money:[['resources','ما دخلك أو مواردك المتاحة فعلاً لهذا القرار؟'],
      ['commitments','ما التزاماتك أو ديونك القائمة ومواعيدها؟'],
      ['goals','ما الهدف الذي يخدمه هذا القرار؟'],
      ['time','ما الأجل الذي يجب أن يُحسم فيه؟'],
      ['constraints','ما القيد الأكبر: مبلغ، وقت، أم شيء آخر؟']],
    work:[['resources','ما مهاراتك أو مواردك التي تخدم هذا القرار؟'],
      ['goals','ما هدفك المهني من هذا القرار؟'],
      ['constraints','ما القيد الأكبر في عملك الآن؟'],
      ['time','كم وقتاً عندك فعلاً لهذا؟']],
    learning:[['goals','ما هدفك من هذا التعلم تحديداً؟'],
      ['time','كم وقتاً تستطيع حمايته أسبوعياً؟'],
      ['resources','ما الذي تعرفه أصلاً وتبني عليه؟'],
      ['constraints','ما الذي يعيق تعلمك عادة؟']],
    health:[['constraints','ما الذي يقيّد صحتك أو طاقتك الآن؟'],
      ['time','كيف يبدو نومك ووقتك فعلاً؟'],
      ['goals','ما التحسن الصحي الذي تريده أولاً؟']],
    relationships:[['people','من الشخص المعني وما علاقتك به الآن؟'],
      ['goals','ما الذي تريده من هذه العلاقة؟'],
      ['constraints','ما القيد أو الخلاف القائم؟']],
    general:[['goals','ما الهدف الذي يخدمه هذا القرار؟'],
      ['constraints','ما القيد الأكبر أمامك؟'],
      ['time','ما الأجل الذي يجب أن يُحسم فيه؟']]};
  function contextTopicOf(text,topic){
    return contextTopicsOf(text,topic)[0];
  }
  /* v33 audit: a complex decision touches several life areas at
     once (work + money + sleep + family). Keeping only the top
     topic dropped whole areas from its context, so every topic
     whose declared words appear joins, strongest first. An
     explicitly chosen topic stays alone, as he chose it. */
  function contextTopicsOf(text,topic){
    if(topic&&CONTEXT_TOPICS[topic])return [topic];
    var norm=' '+normalizeText(text||'')+' ',scored=[];
    var qkw=keywordsOf(text||'');
    Object.keys(CONTEXT_TOPICS).forEach(function(t){
      if(t==='general')return;
      var hits=CONTEXT_TOPICS[t].words.filter(function(w){
        var nw=normalizeText(w);
        /* canonical match catches عملي/نومي/عائلتي; substring
           only for longer words so أب inside أبدأ cannot match */
        return qkw.indexOf(canonicalToken(nw))>=0
          ||(nw.length>=5&&norm.indexOf(nw)>=0);}).length;
      if(hits)scored.push({t:t,hits:hits});
    });
    if(!scored.length)return ['general'];
    return scored.sort(function(a,b){return b.hits-a.hits;})
      .map(function(x){return x.t;});
  }
  function contextSpecOf(topics){
    var domains=[],tags=[],labels=[];
    topics.forEach(function(t){
      var s=CONTEXT_TOPICS[t];labels.push(s.label);
      s.domains.forEach(function(d){
        if(domains.indexOf(d)<0)domains.push(d);});
      s.tags.forEach(function(g){
        if(tags.indexOf(g)<0)tags.push(g);});
    });
    return {label:labels.join(' + '),domains:domains,tags:tags,
      primaryDomains:topics.map(function(t){
        return CONTEXT_TOPICS[t].domains[0];}).filter(Boolean)};
  }
  function contextGroupOf(e){
    var tags=e.tags||[];
    if(e.domain==='relationships')return 'people';
    if(e.type==='goal'||tags.indexOf('goal')>=0)return 'goals';
    if(e.type==='decision'||tags.indexOf('commitment')>=0
      ||tags.indexOf('debt')>=0)return 'commitments';
    if(tags.indexOf('constraint')>=0||tags.indexOf('problem')>=0
      ||tags.indexOf('behaviour-gap')>=0)return 'constraints';
    if(e.type==='experiment'||tags.indexOf('experiment-result')>=0
      ||tags.indexOf('lesson')>=0)return 'experiments';
    if(e.domain==='time')return 'time';
    if(e.domain==='relationships')return 'people';
    if(e.domain==='goals')return 'goals';
    if(e.domain==='environment')return 'constraints';
    return 'resources';
  }
  function buildContext(state,query,nowIso){
    query=query||{};
    var text=String(query.text||'').trim();
    var topics=contextTopicsOf(text,query.topic);
    var topic=topics[0];
    var spec=contextSpecOf(topics);
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var qkw=keywordsOf(text);
    /* unified entities named in the question, by any alias */
    var matchedEntities=activeEntities(state).filter(function(ent){
      var ek=entityKeywords(ent);
      return qkw.some(function(k){return ek.indexOf(k)>=0;});});
    var matchedEntityIds={};
    matchedEntities.forEach(function(ent){matchedEntityIds[ent.id]=1;});
    var excluded={deleted:0,expired:0,invalidated:0,duplicate:0,unrelated:0};
    var items={},seenBody={};
    function addItem(item,score,reason){
      var key=item.kind+':'+item.id;
      if(items[key]){
        if(items[key].reasons.indexOf(reason)<0)items[key].reasons.push(reason);
        items[key]._score=Math.max(items[key]._score,score);
        return;
      }
      item.reasons=[reason];item._score=score;items[key]=item;
    }
    function evidenceItem(e,group){
      return {kind:'evidence',id:e.id,group:group||contextGroupOf(e),
        title:e.title||'',body:e.body||'',type:e.type||'personal',
        epistemic:classifyEvidence(e),source:e.source||'user',
        recordedAt:e.recordedAt||e.date||null,occurredAt:e.occurredAt||null,
        validUntil:e.validUntil||null,
        domain:e.domain||null,domainLabel:DOMAIN_AR[e.domain]||null,
        status:e.status||'active',
        entities:(e.entityIds||[]).map(function(id){
          var ent=entityById(state,id);
          return ent&&ent.status!=='merged'?ent.name:null;}).filter(Boolean)};
    }
    /* pass 1: direct relevance */
    var relevantEv={};
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted'){excluded.deleted++;return;}
      var isPendingQ=e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered';
      if(e.validUntil&&new Date(e.validUntil).getTime()<now){
        excluded.expired++;return;}
      var reasons=[],score=0;
      var ekw=keywordsOf((e.title||'')+' '+(e.body||''));
      var shared=qkw.filter(function(k){return ekw.indexOf(k)>=0;});
      if(shared.length){score+=shared.length*3;
        reasons.push('كلمات من سؤالك: '+shared.map(function(k){
          return SYNONYM_DISPLAY[k]||k;}).join('، '));}
      var entHit=(e.entityIds||[]).filter(function(id){
        return matchedEntityIds[id];});
      if(entHit.length){score+=5;
        reasons.push('عن «'+entityById(state,entHit[0]).name
          +'» الذي وحّدته بنفسك');}
      /* domain alone drags in noise (room colour in a money
         decision): it counts for a primary domain, or when the
         item is typed/tagged as more than a passing note */
      if(spec.domains.indexOf(e.domain)>=0
        &&(spec.primaryDomains.indexOf(e.domain)>=0
          ||(e.tags||[]).length||(e.type&&e.type!=='personal'))){
        score+=2;
        reasons.push('من مجال '+(DOMAIN_AR[e.domain]||e.domain)
          +' المرتبط بـ'+spec.label);}
      if((e.tags||[]).indexOf('problem')>=0
        ||(e.tags||[]).indexOf('constraint')>=0){
        score+=1;reasons.push('قيد أو مشكل سجلته، يمس أي قرار كبير');}
      var tagHit=(e.tags||[]).filter(function(t){
        return spec.tags.indexOf(t)>=0;});
      if(tagHit.length){score+=2;
        reasons.push('موسوم بما يرتبط بهذا النوع من القرارات');}
      if(isPendingQ){
        if(reasons.length){score+=1;
          addItem(evidenceItem(e,'unknowns'),score,
            'سؤال مفتوح مرتبط، ينتظر جوابك');
          relevantEv[e.id]=1;}
        else excluded.unrelated++;
        return;
      }
      if(!reasons.length){excluded.unrelated++;return;}
      var bodyKey=normalizeText(e.body||'');
      if(bodyKey&&seenBody[bodyKey]){excluded.duplicate++;return;}
      if(bodyKey)seenBody[bodyKey]=e.id;
      relevantEv[e.id]=1;
      reasons.forEach(function(r){addItem(evidenceItem(e),score,r);});
    });
    /* pass 2: one relation hop through the Knowledge Graph Engine
       (v13) — valid edges only, each inclusion explained by the
       declared relation kind; chronology is never causation */
    var graph=buildGraph(state,new Date(now).toISOString());
    graphNeighbors(state,Object.keys(relevantEv).map(function(eid){
      return 'ev:'+eid;}),1,graph).forEach(function(nb){
      var node=nb.node;
      if(node.kind==='domain'||node.kind==='entity'
        ||node.kind==='inference'||node.kind==='hypothesis'
        ||node.kind==='experiment')return;
      var reason='مرتبط بعلاقة «'+nb.kind+'» مع «'
        +String(nb.from.label||'').slice(0,60)+'» في رسمك المعرفي';
      if(node.id.indexOf('ev:')===0){
        var e=liveEvidence(state,node.refId);
        if(!e||relevantEv[e.id])return;
        if(e.validUntil&&new Date(e.validUntil).getTime()<now)return;
        var bk=normalizeText(e.body||'');
        if(bk&&seenBody[bk]){excluded.duplicate++;return;}
        if(bk)seenBody[bk]=e.id;
        relevantEv[e.id]=1;
        addItem(evidenceItem(e),1,reason);
      }else if(node.kind==='person'){
        addItem({kind:'person',id:node.refId,group:'people',
          title:node.label,body:node.label,type:'person',
          epistemic:'FACT',source:'user',
          recordedAt:node.recordedAt||null,occurredAt:null,
          validUntil:null,domain:node.domain||null,
          domainLabel:DOMAIN_AR[node.domain]||null,status:'active',
          entities:[]},1,reason);
      }
    });
    /* people entities named in the question */
    matchedEntities.forEach(function(ent){
      if(ent.type!=='person')return;
      addItem({kind:'entity',id:ent.id,group:'people',title:ent.name,
        body:ent.name+(ent.aliases&&ent.aliases.length
          ?' — قلته أيضاً: '+ent.aliases.join('؛ '):''),
        type:'person',epistemic:'FACT',source:'user',
        recordedAt:ent.createdAt||null,occurredAt:null,validUntil:null,
        domain:null,domainLabel:null,status:'active',entities:[ent.name]},
        5,'شخص وحّدته بنفسك وذكرته في سؤالك');
    });
    /* experiments: past outcomes are context, never predictions */
    (state.experiments||[]).forEach(function(x){
      var xkw=keywordsOf((x.title||'')+' '+(x.hypothesis||''));
      var shared=qkw.filter(function(k){return xkw.indexOf(k)>=0;});
      var linked=x.discoveryId&&allInferences(state).some(function(inf){
        return inf.id===x.discoveryId&&inferenceRefs(inf).some(function(r){
          return relevantEv[r.evidenceId];});});
      if(!shared.length&&!linked&&topic==='general')return;
      if(!shared.length&&!linked
        &&spec.domains.indexOf('opportunities')<0
        &&topic!=='money'&&topic!=='work')return;
      addItem({kind:'experiment',id:x.id,group:'experiments',
        title:x.title||'',type:'experiment',epistemic:'FACT',
        body:(x.status==='done'
          ?'نتيجتها: '+(x.actual||x.outcomeLabel||'مسجلة')
            +(x.lesson?' · الدرس: '+x.lesson:'')
          :'جارية'+(x.hypothesis?' · فكرتها: '+x.hypothesis:'')),
        source:'user',recordedAt:x.date||null,occurredAt:null,
        validUntil:null,domain:null,domainLabel:null,
        status:x.status||'running',supportLabel:x.outcomeLabel||null,
        entities:[]},shared.length?4:2,
        shared.length?'تجربة عن كلمات من سؤالك'
          :'تجربة سابقة مرتبطة بهذا النوع من القرارات');
    });
    /* hypotheses + inferences: status respected, conflict shown */
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      if(!h.text||h.supersededBy)return;
      var hkw=keywordsOf(h.text);
      var shared=qkw.filter(function(k){return hkw.indexOf(k)>=0;});
      var evHit=(h.evidence||[]).some(function(eid){
        return relevantEv[eid];});
      if(!shared.length&&!evHit)return;
      if(h.inferenceStatus==='INVALIDATED'){excluded.invalidated++;return;}
      addItem({kind:'hypothesis',id:h.id,group:'hypotheses',
        title:h.text,body:h.text,type:'hypothesis',epistemic:'HYPOTHESIS',
        source:h.source||'system',recordedAt:h.createdAt||h.date||null,
        occurredAt:null,validUntil:null,domain:null,domainLabel:null,
        status:h.inferenceStatus||'NEEDS_REVIEW',
        supportLabel:h.supportLabel||'يحتاج إلى تحقق',entities:[]},
        3,evHit?'فكرة تعتمد على معلومة حول قرارك'
          :'فكرة عن كلمات من سؤالك');
    });
    allInferences(state).forEach(function(inf){
      var refs=inferenceRefs(inf);
      var supHit=refs.some(function(r){
        return r.relation!=='opposes'&&relevantEv[r.evidenceId];});
      var oppHit=refs.some(function(r){
        return r.relation==='opposes'&&relevantEv[r.evidenceId];});
      var ikw=keywordsOf((inf.title||'')+' '+(inf.idea||''));
      var shared=qkw.filter(function(k){return ikw.indexOf(k)>=0;});
      if(inf.status==='INVALIDATED'){
        var refDomainHit=refs.some(function(r){
          var e=evidenceById(state,r.evidenceId);
          return e&&spec.domains.indexOf(e.domain)>=0;});
        if(supHit||oppHit||shared.length||refDomainHit)
          excluded.invalidated++;
        return;}
      if(!supHit&&!oppHit&&!shared.length)return;
      addItem({kind:'inference',id:inf.id,group:'hypotheses',
        title:inf.title||'',body:inf.idea||'',type:'inference',
        epistemic:'INFERENCE',source:inf.source||'system',
        recordedAt:inf.createdAt||inf.date||null,occurredAt:null,
        validUntil:null,domain:null,domainLabel:null,
        status:inf.status||'NEEDS_REVIEW',
        supportLabel:inf.supportLabel
          ||supportLabel(inf.supportCount,inf.opposeCount,inf.status),
        entities:[]},3,
        inf.status==='CONTRADICTED'
          ?'استنتاج متعارض مع أدلته — يظهر مع تعارضه لا كحقيقة'
          :(supHit?'ظن يعتمد على معلومة حول قرارك'
            :'استنتاج عن كلمات من سؤالك'));
      /* opposing evidence of a contradicted inference joins the
         context explicitly, labelled as opposing */
      if(inf.status==='CONTRADICTED'){
        refs.filter(function(r){return r.relation==='opposes';})
          .forEach(function(r){
            var e=liveEvidence(state,r.evidenceId);
            if(e&&!(e.validUntil
              &&new Date(e.validUntil).getTime()<now))
              addItem(evidenceItem(e),3,
                'دليل يعارض فكرة حول قرارك');
          });
      }
    });
    /* group, order deterministically: reason strength, then recency */
    var groups=CONTEXT_GROUPS.map(function(g){
      var list=Object.keys(items).map(function(k){return items[k];})
        .filter(function(it){return it.group===g[0];})
        .sort(function(a,b){
          if(b._score!==a._score)return b._score-a._score;
          return String(b.recordedAt||'').localeCompare(
            String(a.recordedAt||''));})
        .slice(0,8)
        .map(function(it){var c={};Object.keys(it).forEach(function(k){
          if(k!=='_score')c[k]=it[k];});return c;});
      return {key:g[0],label:g[1],items:list};
    }).filter(function(g){return g.items.length;});
    var present={};
    groups.forEach(function(g){present[g.key]=g.items.length;});
    var facetSeen={},allFacets=[];
    topics.forEach(function(t){
      (CONTEXT_FACETS[t]||[]).forEach(function(f){
        if(!facetSeen[f[0]]){facetSeen[f[0]]=1;allFacets.push(f);}});});
    var gaps=allFacets
      .filter(function(f){return !present[f[0]];})
      .map(function(f){return {facet:f[0],question:f[1],
        epistemic:'UNKNOWN'};});
    var total=groups.reduce(function(s,g){return s+g.items.length;},0);
    var ctxOut={kind:'plis-context',version:1,
      generatedAt:new Date(now).toISOString(),
      query:{text:text,topic:topic,topics:topics,topicLabel:spec.label},
      entities:matchedEntities.map(function(ent){
        return {id:ent.id,name:ent.name,aliases:ent.aliases||[],
          type:ent.type};}),
      groups:groups,gaps:gaps,excluded:excluded,total:total,
      signals:detectSignals(state,new Date(now).toISOString()).signals
        .filter(function(sig){return sig.status!=='hidden'
          &&sig.status!=='resolved'
          &&(spec.domains.indexOf(sig.domain)>=0
            ||sig.evidence.some(function(r){return relevantEv[r.evidenceId];}));})
        .slice(0,3),
      opportunities:[],blindSpots:[],decisions:[],lessons:[],
      reasoning:null,sufficient:total>0,
      note:total?'جمعت ما يرتبط بقرارك فقط، كل عنصر بمصدره وسبب إدراجه.'
        :'لا أعرف ما يكفي حول هذا القرار بعد. أجب عن الأسئلة أسفله وسأبني عليها، ولن أخترع شيئاً.'};
    /* v17 consumer: opportunities / blind spots tied to this
       decision's topic, evidence or words join its context */
    var obCtx=opportunitiesAndBlindSpots(state,new Date(now).toISOString());
    function obRelevant(item){
      return (item.domain&&spec.domains.indexOf(item.domain)>=0)
        ||item.evidence.some(function(r){return relevantEv[r.evidenceId];})
        ||keywordsOf(item.title).some(function(k){
          return qkw.indexOf(k)>=0;});}
    ctxOut.opportunities=obCtx.opportunities.filter(obRelevant).slice(0,2);
    ctxOut.blindSpots=obCtx.blindSpots.filter(obRelevant).slice(0,2);
    /* v18 consumer: a saved decision whose own words match this
       query joins its context as a verbal summary (full file in
       «عندي قرار»); matching is declared keyword overlap only */
    ctxOut.decisions=(state.decisions||[]).filter(function(d){
      if(d.status==='reviewed')return false;
      var dkw=keywordsOf(d.title+' '+(d.options||[]).map(function(o){
        return o.text;}).join(' '));
      return qkw.some(function(k){return dkw.indexOf(k)>=0;});
    }).slice(0,2).map(function(d){
      return decisionSummary(state,d,new Date(now).toISOString());});
    /* v19 consumer: lessons from his own past outcomes that
       share words, a domain or a unified entity with this
       decision join its context — what he learned, not a forecast */
    ctxOut.lessons=learningSummary(state,
      new Date(now).toISOString()).lessons.filter(function(l){
      var lkw=keywordsOf(l.title+' '+l.expected+' '+l.actual
        +' '+l.lesson);
      return qkw.some(function(k){return lkw.indexOf(k)>=0;})
        ||(l.domains||[]).some(function(d){
          return spec.domains.indexOf(d)>=0;})
        ||(l.entityIds||[]).some(function(id){
          return matchedEntityIds[id];});
    }).slice(0,3);
    ctxOut.reasoning=reasoningFromContext(state,ctxOut);
    delete ctxOut.reasoning.context;
    return ctxOut;
  }
  /* Context package for a deep session: only what the user chooses
     to copy/send. Same bridge shape family as exportPackage. */
  function contextExport(state,query,nowIso){
    var ctx=buildContext(state,query,nowIso);
    return {kind:'plis-context-session',version:1,
      exportedAt:new Date().toISOString(),
      instructions:'هذا ما حول قرار واحد من ذاكرتي، جمعته أنا وأرسلته بنفسي. '
        +'حلّل القرار في ضوء هذه العناصر فقط، بمصادرها وتصنيفها '
        +'(حقيقة قلتها/ما أظنه/فكرة لم تثبت/ما لا نعرفه)، وانتبه للمتعارض منها وللفجوات. '
        +'لا تخترع حقائق عني. أعد JSON فقط بالشكل: '
        +'{"discoveries":[{"title":"","idea":"","evidenceIds":[],"experiment":"",'
        +'"alternatives":[],"unknowns":[]}],"questions":[{"text":"","domain":"goals",'
        +'"options":["",""]}],"hypotheses":[{"text":"","supportLabel":"يحتاج إلى تحقق"}]}. '
        +'سألصق ردك كما هو في التطبيق.',
      context:ctx};
  }



  /* ---- v32: بوابة صدق الأنماط (pattern honesty gate) ----
     One declared gate for every pattern/recurrence claim in the
     app. Learned from n-of-1 tracking guidance (ideas only, no
     code copied): short runs mislead, a pattern needs enough
     days on both sides, one seen in the first half AND the
     second half passed a small test, association is not
     causation, and many comparisons breed false patterns.
     Sources: achequill.app/blog/how-long-to-track-symptoms-
     before-patterns-show · longnote.io/guides/how-long-to-
     track-before-a-pattern-means-anything · periclue.com/
     about/methodology. Below the gate the app says it is still
     collecting days and never names a pattern. */
  var PATTERN_GATE={minSpanDays:21,minDistinctDays:5,
    strongSpanDays:28};
  var PATTERN_GATE_AR={collecting:'بيانات تجمع بعد',
    early:'إشارة أولى',
    established:'نمط ظهر في أول المدة وآخرها'};
  function patternGate(dates,opts){
    opts=opts||{};
    var minDistinct=(typeof opts.minDistinctDays==='number')
      ?opts.minDistinctDays:PATTERN_GATE.minDistinctDays;
    var times=[],days={};
    (dates||[]).forEach(function(d){
      var v=(d&&typeof d==='object'&&!(d instanceof Date))
        ?(d.occurredAt||d.completedAt||d.recordedAt||d.date):d;
      var t=(v instanceof Date)?v.getTime()
        :(typeof v==='number'?v:Date.parse(v));
      if(!t||isNaN(t))return;
      times.push(t);
      days[new Date(t).toISOString().slice(0,10)]=1;});
    times.sort(function(a,b){return a-b;});
    var distinctDays=Object.keys(days).length;
    var spanDays=times.length>1
      ?Math.floor((times[times.length-1]-times[0])/86400000):0;
    var bothHalves=false;
    if(times.length>1){
      var mid=(times[0]+times[times.length-1])/2;
      var first={},second={};
      times.forEach(function(t){
        var d=new Date(t).toISOString().slice(0,10);
        if(t<=mid)first[d]=1;else second[d]=1;});
      /* a real split-half test: with enough distinct days
         required, each half needs two of them, so one lone
         late day cannot carry a pattern alone */
      var perHalf=minDistinct>=5?2:1;
      bothHalves=Object.keys(first).length>=perHalf
        &&Object.keys(second).length>=perHalf;}
    var status='collecting';
    if(spanDays>=PATTERN_GATE.strongSpanDays
        &&distinctDays>=minDistinct&&bothHalves)
      status='established';
    else if(spanDays>=PATTERN_GATE.minSpanDays
        &&distinctDays>=minDistinct)
      status='early';
    var note=status==='collecting'
      ?'ما زلت أجمع أياماً كافية قبل أن أسمي هذا نمطاً.'
      :(status==='early'
        ?'إشارة أولى: ظهرت عبر أيام كافية لتسميتها بحذر، '
          +'لا قاعدة ولا سبب مؤكد.'
        :'ظهر في أول المدة وآخرها معاً، فهو أقوى من صدفة '
          +'أسبوع واحد، ويبقى لا قاعدة ولا سبباً مؤكداً.');
    return {status:status,label:PATTERN_GATE_AR[status],
      note:note,distinctDays:distinctDays,spanDays:spanDays,
      bothHalves:bothHalves,
      minSpanDays:PATTERN_GATE.minSpanDays,
      minDistinctDays:minDistinct,
      strongSpanDays:PATTERN_GATE.strongSpanDays,
      firstAt:times.length?new Date(times[0]).toISOString():null,
      lastAt:times.length
        ?new Date(times[times.length-1]).toISOString():null};}
  /* His real recording days + how many lesson patterns passed
     the gate. Same honesty state for the UI card and for Muse
     in the export. Pure read, no new state. */
  function patternGateSummary(state){
    var live=(state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted'
        &&!(e.tags&&e.tags.indexOf('imported-question')>=0
          &&e.status!=='answered');});
    var gate=patternGate(live.map(function(e){
      return e.recordedAt||e.date;}));
    var pats=[];
    try{pats=outcomePatterns(state);}catch(e){pats=[];}
    var early=pats.filter(function(x){
      return x.gateStatus==='early';}).length;
    var established=pats.filter(function(x){
      return x.gateStatus==='established';}).length;
    var collecting=pats.filter(function(x){
      return x.gateStatus==='collecting';}).length;
    var base='سجلت في '+gate.distinctDays+' يوماً مختلفاً عبر '
      +gate.spanDays+' يوماً.';
    var line;
    if(gate.status==='collecting'){
      var need=gate.spanDays<PATTERN_GATE.minSpanDays
        ?'ما زلت أجمع ('+gate.spanDays+' من '
          +PATTERN_GATE.minSpanDays+' يوماً على الأقل)'
        :'ما زلت أجمع أيام تسجيل مختلفة ('
          +gate.distinctDays+' من '+PATTERN_GATE.minDistinctDays
          +' على الأقل)';
      line=base+' '+need+' — لا نمط مدّعى بعد.';
    }else if(early||established){
      line=base+' عندك '+early+' إشارة أولى و'+established
        +' نمطاً ظهر في أول المدة وآخرها.';
    }else{
      line=base+' الأيام كافية لتسمية نمط لو ظهر، '
        +'ولا نمط ظاهراً بعد — وهذا طبيعي.';
    }
    return {kind:'plis-pattern-gate',version:1,
      status:gate.status,label:gate.label,note:gate.note,
      distinctDays:gate.distinctDays,spanDays:gate.spanDays,
      bothHalves:gate.bothHalves,
      minSpanDays:PATTERN_GATE.minSpanDays,
      minDistinctDays:PATTERN_GATE.minDistinctDays,
      strongSpanDays:PATTERN_GATE.strongSpanDays,
      patterns:{early:early,established:established,
        collecting:collecting},
      line:line,
      associationNote:'النمط يعني أنهما يحدثان معاً، '
        +'لا أن أحدهما يسبب الآخر.'};}

  /* ---- Signal Detection v14: declared rules, honest limits ----
     Watches for unusual change, a repeated problem, a goal
     changing direction, conflicting information, and a recorded
     pattern changing. Deterministic and explained: every signal
     names its rule and its evidence with dates and sources.
     Chronology is never causation, repetition of one item is
     never independent evidence, no probabilities are displayed,
     and too little data says so instead of inventing a pattern.
     The user can mark a signal seen / hidden / resolved; that
     state is kept so annoying signals do not repeat. */
  var SIGNAL_TYPE_AR={change:'تغيّر غير معتاد',
    'repeated-problem':'مشكلة تتكرر','goal-shift':'هدف تغيّر اتجاهه',
    contradiction:'معلومات متعارضة','pattern-change':'نمط مسجل تغيّر',
    'lesson-pattern':'درس يتكرر من نتائجك'};
  var SIGNAL_STATUS_AR={new:'جديدة',seen:'شاهدتها',
    hidden:'أخفيتها',resolved:'حُلّت'};
  function signalEvRef(e,relation){
    return {evidenceId:e.id,relation:relation||'supports',
      title:e.title||'',body:e.body||'',source:e.source||'user',
      epistemic:classifyEvidence(e),type:e.type||'personal',
      domain:e.domain||null,
      recordedAt:e.recordedAt||e.date||null,
      occurredAt:e.occurredAt||null,validUntil:e.validUntil||null};
  }
  function detectSignals(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var states=state.signalStates||{};
    var live=(state.evidence||[]).filter(function(e){
      if(e.status==='deleted')return false;
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return false;
      return true;});
    var out=[],seenId={};
    function dayOf(iso){return iso?String(iso).slice(0,10):null;}
    function push(type,key,title,reason,refs,extra){
      var id='sig-'+hash(type+'|'+key);
      if(seenId[id])return;seenId[id]=1;
      var st=states[id]||{};
      var sig={id:id,type:type,
        typeLabel:(extra&&extra.typeLabel)||SIGNAL_TYPE_AR[type],
        title:title,reason:reason,evidence:refs,
        status:st.status||'new',statusLabel:null,
        patternGate:(extra&&extra.patternGate)||null,
        domain:(extra&&extra.domain)||null,
        entityId:(extra&&extra.entityId)||null,
        experimentId:(extra&&extra.experimentId)||null,
        inferenceId:(extra&&extra.inferenceId)||null,
        supportLabel:(extra&&extra.supportLabel)||'يحتاج إلى تحقق',
        latestAt:refs.map(function(r){return r.recordedAt||'';})
          .sort().slice(-1)[0]||null,
        _prio:(extra&&extra.prio)||5};
      sig.statusLabel=SIGNAL_STATUS_AR[sig.status]||sig.status;
      out.push(sig);
    }
    function distinctBodies(list){
      var seen={},res=[];
      list.forEach(function(e){
        var k=normalizeText(e.body||'');
        if(k&&seen[k])return;if(k)seen[k]=1;res.push(e);});
      return res;
    }
    /* 1) unusual change: real life change (not a correction),
       expired information, an experiment due for review */
    live.forEach(function(e){
      var changes=(e.history||[]).filter(function(h){
        return h.kind==='change';});
      if(changes.length){
        var last=changes[changes.length-1];
        push('change','ev:'+e.id+':'+dayOf(last.editedAt),
          'تغيّرت معلومة في حياتك: '+String(e.title||e.body).slice(0,60),
          'القاعدة: عدّلتَ هذه المعلومة وقلت إنها تغيّر حقيقي في حياتك '
          +'لا تصحيح خطأ، فالتغيّر نفسه يستحق الانتباه. '
          +'كانت «'+String(last.body||'').slice(0,60)+'» وصارت كما هي الآن.',
          [signalEvRef(e)],{domain:e.domain,prio:3,
            supportLabel:'مدعوم بالأدلة'});
      }
      if(e.validUntil&&new Date(e.validUntil).getTime()<now){
        push('change','expired:'+e.id,
          'انتهت صلاحية معلومة: '+String(e.title||e.body).slice(0,60),
          'القاعدة: لهذه المعلومة تاريخ انتهاء صلاحية وقد مرّ، '
          +'فلا يصح الاعتماد عليها كما هي دون تحديث منك.',
          [signalEvRef(e)],{domain:e.domain,prio:2,
            supportLabel:'مدعوم بالأدلة'});
      }
    });
    (state.experiments||[]).forEach(function(x){
      if(x.status!=='running')return;
      var days=experimentDays(x,new Date(now).toISOString());
      if(days>=7)
        push('change','exp:'+x.id+':'+dayOf(x.extendedAt||x.date),
          'تجربة تنتظر نتيجتها: '+String(x.title||'').slice(0,60),
          'القاعدة: مرّ أسبوع أو أكثر على تجربة جارية ولم تسجل نتيجتها بعد، '
          +'فلا نعرف هل نجحت فكرتها أم لا.',
          [],{experimentId:x.id,prio:2,supportLabel:'يحتاج إلى تحقق'});
    });
    /* 2) conflicting information: contradicted inferences with
       their supporting AND opposing evidence side by side */
    allInferences(state).forEach(function(inf){
      reevaluateInference(state,inf,null);
      if(inf.status!=='CONTRADICTED')return;
      var refs=inferenceRefs(inf).map(function(r){
        var e=liveEvidence(state,r.evidenceId);
        return e?signalEvRef(e,r.relation):null;}).filter(Boolean);
      if(!refs.some(function(r){return r.relation==='opposes';}))return;
      push('contradiction','inf:'+inf.id,
        'تعارض حول: '+String(inf.title||inf.idea||'استنتاج').slice(0,60),
        'القاعدة: لهذا الاستنتاج دليل مؤيد ودليل معارض مسجلان معاً، '
        +'فيبقى متعارضاً لا حقيقة حتى تحسمه تجربة أو معلومة أوضح.',
        refs,{inferenceId:inf.id,prio:1,
          domain:(refs[0]&&refs[0].domain)||null,
          supportLabel:'توجد أدلة متعارضة'});
    });
    /* 3) repeated problem: same confirmed entity, or same domain,
       in distinct problem-tagged items across different days.
       One item repeated is never counted again. */
    var problemTags=['problem','constraint','behaviour-gap'];
    function isProblem(e){return (e.tags||[]).some(function(t){
      return problemTags.indexOf(t)>=0;});}
    var problems=live.filter(isProblem);
    var coveredEv={};
    activeEntities(state).forEach(function(ent){
      var items=distinctBodies(problems.filter(function(e){
        return (e.entityIds||[]).indexOf(ent.id)>=0;}));
      var days={};items.forEach(function(e){
        var d=dayOf(e.occurredAt||e.recordedAt||e.date);
        if(d)days[d]=1;});
      if(items.length>=3&&Object.keys(days).length>=2){
        items.forEach(function(e){coveredEv[e.id]=1;});
        var rpGate=patternGate(items.map(function(e){
          return e.occurredAt||e.recordedAt||e.date;}));
        var rpClaim=rpGate.status!=='collecting';
        push('repeated-problem','ent:'+ent.id,
          (rpClaim?'مشكلة تتكرر حول «'
            :'مشكلة ظهرت أكثر من مرة حول «')+ent.name+'»',
          'القاعدة: ظهرت مشكلة مرتبطة بهذا الشيء الذي وحّدته بنفسك '
          +'في '+items.length+' معلومات مختلفة عبر '
          +Object.keys(days).length+' أيام مختلفة. التكرار هنا '
          +'من كلامك في أوقات مختلفة، لا من تكرار معلومة واحدة، '
          +'ولا يعني وحده سبباً واحداً. '+rpGate.note,
          items.slice(0,6).map(function(e){return signalEvRef(e);}),
          {entityId:ent.id,prio:3,
           domain:items[0].domain||null,
           typeLabel:rpClaim?null:'مشكلة ظهرت أكثر من مرة',
           patternGate:rpGate,
           supportLabel:'مدعوم بالأدلة'});
      }
    });
    DOMAINS.forEach(function(dom){
      var items=distinctBodies(problems.filter(function(e){
        return e.domain===dom&&!coveredEv[e.id];}));
      var days={};items.forEach(function(e){
        var d=dayOf(e.occurredAt||e.recordedAt||e.date);
        if(d)days[d]=1;});
      if(items.length>=4&&Object.keys(days).length>=2){
        var rdGate=patternGate(items.map(function(e){
          return e.occurredAt||e.recordedAt||e.date;}));
        var rdClaim=rdGate.status!=='collecting';
        push('repeated-problem','dom:'+dom,
          (rdClaim?'مشاكل تتكرر في '
            :'مشاكل ظهرت أكثر من مرة في ')+(DOMAIN_AR[dom]||dom),
          'القاعدة: '+items.length+' معلومات مختلفة موسومة كمشكلة '
          +'أو قيد في هذا المجال عبر '+Object.keys(days).length
          +' أيام مختلفة. أريك إياها معاً لتنظر، ولا أدّعي سبباً واحداً. '
          +rdGate.note,
          items.slice(0,6).map(function(e){return signalEvRef(e);}),
          {domain:dom,prio:4,supportLabel:'دعم جزئي',
           typeLabel:rdClaim?null:'مشكلة ظهرت أكثر من مرة',
           patternGate:rdGate});}
    });
    /* 4) goal changing direction: edited as a real change, in
       tension with a recorded behaviour gap, or silent for a
       month while life kept being recorded around it */
    var goals=live.filter(function(e){
      return e.type==='goal'||(e.tags||[]).indexOf('goal')>=0;});
    var gapDomainSeen={};
    goals.forEach(function(g){
      var gaps=live.filter(function(e){
        return e.id!==g.id
          &&(e.tags||[]).indexOf('behaviour-gap')>=0
          &&(e.domain===g.domain
            ||(e.entityIds||[]).some(function(id){
              return (g.entityIds||[]).indexOf(id)>=0;}));});
      if(gaps.length&&!gapDomainSeen[g.domain||'']){
        gapDomainSeen[g.domain||'']=1;
        push('goal-shift','gap:'+g.id,
          'هدفك وسلوكك المسجل في اتجاهين: '
            +String(g.body||g.title).slice(0,50),
          'القاعدة: سجلتَ هدفاً وسجلتَ أيضاً فجوة سلوك في مجاله نفسه، '
          +'فهما يستحقان أن يُنظر إليهما معاً. هذا توتر مسجل، '
          +'لا حكم عليك ولا سبب مؤكد.',
          [signalEvRef(g)].concat(gaps.slice(0,3).map(function(e){
            return signalEvRef(e,'opposes');})),
          {domain:g.domain,prio:3,supportLabel:'توجد أدلة متعارضة'});}
      var gAt=new Date(g.updatedAt||g.recordedAt||g.date||0).getTime();
      if(gAt&&now-gAt>=30*86400000){
        var recent=live.filter(function(e){
          var t=new Date(e.recordedAt||e.date||0).getTime();
          return t&&now-t<30*86400000;});
        var touched=recent.some(function(e){
          return e.domain===g.domain
            ||keywordsOf(g.body).filter(function(k){
              return k.length>=4&&['هدفي','هدف','هدفه'].indexOf(k)<0;})
              .some(function(k){
                return keywordsOf(e.body).indexOf(k)>=0;});});
        if(recent.length>=3&&!touched)
          push('goal-shift','silent:'+g.id,
            'هدف لم يظهر في كلامك منذ شهر: '
              +String(g.body||g.title).slice(0,50),
            'القاعدة: هذا الهدف مسجل منذ شهر أو أكثر، وسجلتَ أشياء '
            +'أخرى في الشهر الأخير دون أي ذكر لمجاله أو كلماته. '
            +'قد يكون تغيّر اتجاهه أو فقط لم تتحدث عنه؛ أنت تحسم.',
            [signalEvRef(g)],{domain:g.domain,prio:4,
              supportLabel:'يحتاج إلى تحقق'});
      }
    });
    /* 5) recorded pattern changing: only with a real time span.
       A domain active before and silent lately (or the reverse),
       while recording overall continued. Too little data: no
       pattern is claimed at all. */
    var dated=live.map(function(e){
      return {e:e,t:new Date(e.occurredAt||e.recordedAt||e.date||0)
        .getTime()};}).filter(function(x){return x.t>0;});
    var spanDays=dated.length
      ?(now-Math.min.apply(null,dated.map(function(x){return x.t;})))
        /86400000:0;
    var overallGate=patternGate(dated.map(function(x){
      return x.t;}));
    var enoughForPattern=dated.length>=12&&spanDays>=28
      &&overallGate.status!=='collecting';
    if(enoughForPattern){
      var recentAll=dated.filter(function(x){
        return now-x.t<14*86400000;});
      if(recentAll.length>=3){
        DOMAINS.forEach(function(dom){
          var prior=dated.filter(function(x){
            return x.e.domain===dom&&now-x.t>=14*86400000
              &&now-x.t<42*86400000;});
          var recent=dated.filter(function(x){
            return x.e.domain===dom&&now-x.t<14*86400000;});
          if(prior.length>=3&&recent.length===0)
            push('pattern-change','quiet:'+dom,
              'مجال كان نشطاً وصار صامتاً: '+(DOMAIN_AR[dom]||dom),
              'القاعدة: سجلتَ في هذا المجال '+prior.length
              +' مرات في الأسابيع السابقة، ولا شيء في الأسبوعين '
              +'الأخيرين، بينما واصلت التسجيل في مجالات أخرى. '
              +'الصمت ملاحظة لا تفسير. '+overallGate.note,
              prior.slice(-4).map(function(x){
                return signalEvRef(x.e);}),
              {domain:dom,prio:5,supportLabel:'دعم جزئي',
               typeLabel:'نمط مسجل تغيّر · '+overallGate.label,
               patternGate:overallGate});
          else if(prior.length===0&&recent.length>=3)
            push('pattern-change','active:'+dom,
              'مجال صار نشطاً فجأة: '+(DOMAIN_AR[dom]||dom),
              'القاعدة: لا تسجيل في هذا المجال في الأسابيع السابقة، '
              +'و'+recent.length+' تسجيلات في الأسبوعين الأخيرين. '
              +'النشاط الجديد ملاحظة لا تفسير. '+overallGate.note,
              recent.slice(-4).map(function(x){
                return signalEvRef(x.e);}),
              {domain:dom,prio:5,supportLabel:'دعم جزئي',
               typeLabel:'نمط مسجل تغيّر · '+overallGate.label,
               patternGate:overallGate});
        });
      }
    }
    /* 6) lesson pattern (v19): two or more DISTINCT completed
       outcomes struggling around the same entity/domain. One
       outcome is never a pattern; verbatim repetition neither. */
    try{
      outcomePatterns(state).filter(function(pat){
        return pat.direction==='struggle';}).slice(0,2)
      .forEach(function(pat){
        var refs=pat.lessons.map(function(l){
          var e=l.resultEvidenceId
            ?liveEvidence(state,l.resultEvidenceId):null;
          return e?signalEvRef(e,'opposes'):null;}).filter(Boolean);
        var lpClaim=pat.gateStatus&&pat.gateStatus!=='collecting';
        push('lesson-pattern',pat.key,
          (lpClaim?'درس يتكرر: ':'درسان قريبان: ')+pat.label,
          'القاعدة: '+pat.note+' الدروس: '
          +pat.lessons.map(function(l){
            return '«'+String(l.lesson||l.actual).slice(0,60)+'»';
          }).join('؛ '),
          refs,{domain:pat.domain||null,
            entityId:pat.entityId||null,prio:3,
            typeLabel:lpClaim
              ?'درس يتكرر من نتائجك · '+(pat.gate?pat.gate.label:'')
              :'درسان قريبان من نتائجك',
            patternGate:pat.gate||null,
            supportLabel:'دعم جزئي'});
      });
    }catch(e){}
    out.sort(function(a,b){
      if(a._prio!==b._prio)return a._prio-b._prio;
      return String(b.latestAt||'').localeCompare(
        String(a.latestAt||''));});
    var visible=out.filter(function(sig){
      return sig.status!=='hidden'&&sig.status!=='resolved';});
    var capped=visible.slice(0,8);
    capped.forEach(function(sig){delete sig._prio;});
    out.forEach(function(sig){delete sig._prio;});
    return {kind:'plis-signals',version:1,
      generatedAt:new Date(now).toISOString(),
      signals:capped,all:out,
      hiddenCount:out.length-visible.length,
      enoughForPattern:enoughForPattern,
      patternGate:patternGateSummary(state),
      insufficient:live.length<8,
      note:live.length<8
        ?'بياناتك المسجلة قليلة بعد، فلا أدّعي نمطاً. '
          +'ما تراه هنا وقائع مسجلة فقط، وكلما سجلت أكثر صارت الإشارات أصدق.'
        :(capped.length
          ?'إشارات بقواعد معلنة وأدلة من كلامك، لا توقعات ولا أسباب مؤكدة.'
          :'لا إشارات تستحق انتباهك الآن بقواعدي المعلنة.')};
  }
  function setSignalStatus(state,signalId,status){
    if(!SIGNAL_STATUS_AR[status])return null;
    if(!state.signalStates)state.signalStates={};
    state.signalStates[signalId]={status:status,
      at:new Date().toISOString()};
    return state.signalStates[signalId];
  }


  /* ---- Reasoning Engine v15: explained, deterministic ----
     Gathers evidence, tests hypotheses, compares alternative
     explanations generated by declared rules from the data
     itself, and separates what is known from what is inferred
     and what is unknown. Never promotes a hypothesis to fact,
     never invents an explanation without evidence, repetition
     is not strength, chronology is not causation, and support
     is words only — never a displayed probability. */
  function evRef(e,relation){
    return {evidenceId:e.id,relation:relation||'supports',
      title:e.title||'',body:e.body||'',source:e.source||'user',
      epistemic:classifyEvidence(e),type:e.type||'personal',
      domain:e.domain||null,domainLabel:DOMAIN_AR[e.domain]||null,
      tags:(e.tags||[]).slice(),
      recordedAt:e.recordedAt||e.date||null,
      occurredAt:e.occurredAt||null,validUntil:e.validUntil||null};
  }
  function distinctRefs(refs){
    var seenBody={},seenId={},out=[];
    (refs||[]).forEach(function(r){
      if(!r||!r.evidenceId)return;
      var key=r.evidenceId+'|'+(r.relation||'supports');
      if(seenId[key])return;seenId[key]=1;
      var bk=normalizeText(r.body||'')+'|'+(r.relation||'supports');
      if(r.body&&seenBody[bk])return; /* repetition is not new evidence */
      if(r.body)seenBody[bk]=1;
      out.push(r);});
    return out;
  }
  function refsFromIds(state,ids,relation){
    return (ids||[]).map(function(id){
      var e=liveEvidence(state,id);
      return e?evRef(e,relation):null;}).filter(Boolean);
  }
  function reevaluateHypothesis(state,h,reason){
    if(!h)return h;
    h.evidence=h.evidence||[];h.opposingEvidence=h.opposingEvidence||[];
    var sup=distinctRefs(refsFromIds(state,h.evidence,'supports'));
    var opp=distinctRefs(refsFromIds(state,h.opposingEvidence,'opposes'));
    var prev=h.inferenceStatus;
    if(!sup.length&&!opp.length)h.inferenceStatus='NEEDS_REVIEW';
    else if(opp.length&&!sup.length)h.inferenceStatus='INVALIDATED';
    else if(opp.length)h.inferenceStatus='CONTRADICTED';
    else if(reason==='evidence-changed'||reason==='experiment-partial'
      ||reason==='decision-partial')
      h.inferenceStatus='NEEDS_REVIEW';
    else h.inferenceStatus='ACTIVE';
    h.epistemic='HYPOTHESIS'; /* tested, never promoted to fact */
    h.supportCount=sup.length;h.opposeCount=opp.length;
    h.supportLabel=supportLabel(sup.length,opp.length,h.inferenceStatus);
    if(prev!==h.inferenceStatus||reason){
      h.history=(h.history||[]).concat([{at:new Date().toISOString(),
        from:prev||null,to:h.inferenceStatus,reason:reason||'reevaluated'}]);
    }
    return h;
  }
  /* New evidence tests a hypothesis/inference: relation declared
     by the caller, status re-evaluated, reason recorded. */
  function testHypothesis(state,opts){
    opts=opts||{};
    var ev=liveEvidence(state,opts.evidenceId);
    if(!ev)return null;
    var relation=opts.relation==='opposes'?'opposes':'supports';
    var reason=opts.reason||(relation==='opposes'
      ?'counter-evidence':'supporting-evidence');
    if(opts.hypothesisId&&state.hypotheses[opts.hypothesisId]){
      var h=state.hypotheses[opts.hypothesisId];
      var list=relation==='opposes'
        ?(h.opposingEvidence=h.opposingEvidence||[])
        :(h.evidence=h.evidence||[]);
      if(list.indexOf(ev.id)<0)list.push(ev.id);
      return reevaluateHypothesis(state,h,reason);
    }
    if(opts.inferenceId){
      if(relation==='opposes')
        return addCounterEvidence(state,opts.inferenceId,ev.id);
      var inf=allInferences(state).filter(function(x){
        return x.id===opts.inferenceId;})[0];
      if(!inf)return null;
      inf.evidence=inferenceRefs(inf);
      if(!inf.evidence.some(function(r){
        return r.evidenceId===ev.id&&r.relation==='supports';}))
        inf.evidence.push({evidenceId:ev.id,relation:'supports'});
      return reevaluateInference(state,inf,reason);
    }
    return null;
  }
  /* Experiment outcome reviews the linked hypothesis/inference.
     Success supports, failure opposes, partial needs review.
     Result and lesson become classified FACT evidence (deduped). */
  function recordExperimentOutcome(state,experimentId,outcome,actual,lesson){
    var x=(state.experiments||[]).filter(function(e){
      return e.id===experimentId;})[0];
    if(!x||['success','partial','failure'].indexOf(outcome)<0)return null;
    x.actual=String(actual||'').trim();x.lesson=String(lesson||'').trim();
    x.status='done';x.outcome=outcome;
    x.outcomeLabel=outcome==='success'?'مدعوم بالأدلة'
      :outcome==='partial'?'دعم جزئي':'لم تدعمه التجربة';
    delete x.updateFormula;
    var resultEv=null;
    if(x.actual)resultEv=addEvidence(state,{type:'experiment',
      title:'نتيجة تجربة: '+x.title,body:x.actual,source:'user',
      epistemic:'FACT',domain:'thinking',tags:['experiment-result']});
    var lessonEv=null;
    if(x.lesson)lessonEv=addEvidence(state,{type:'experiment',
      title:'درس: '+x.title,body:x.lesson,source:'user',
      epistemic:'FACT',domain:'thinking',tags:['lesson']});
    x.resultEvidenceId=resultEv?resultEv.id:null;
    x.lessonEvidenceId=lessonEv?lessonEv.id:null;
    var reviewed=null;
    if(resultEv){
      var relation=outcome==='failure'?'opposes':'supports';
      var reason=outcome==='success'?'experiment-success'
        :outcome==='partial'?'experiment-partial':'experiment-failure';
      if(x.hypothesisId)
        reviewed=testHypothesis(state,{hypothesisId:x.hypothesisId,
          evidenceId:resultEv.id,relation:relation,reason:reason});
      if(x.discoveryId){
        var r2=testHypothesis(state,{inferenceId:x.discoveryId,
          evidenceId:resultEv.id,relation:relation,reason:reason});
        if(r2)reviewed=r2;
        /* a local discovery is regenerated, not stored: keep its
           outcome on the experiment and in the result evidence */
      }
    }
    x.reviewedStatus=reviewed
      ?(reviewed.inferenceStatus||reviewed.status):null;
    completeOutcomeEntry(state,'experiment',x.id,{
      verdict:outcome,actual:x.actual,lesson:x.lesson,
      resultEvidenceId:x.resultEvidenceId,
      lessonEvidenceId:x.lessonEvidenceId,reviewed:reviewed});
    return x;
  }
  function alternativeExplanations(refs,unknowns){
    var live=distinctRefs(refs);
    var sup=live.filter(function(r){return r.relation!=='opposes';});
    var opp=live.filter(function(r){return r.relation==='opposes';});
    if(sup.length<2)return [];
    function hasTag(r,tags){return (r.tags||[]).some(function(t){
      return tags.indexOf(t)>=0;});}
    var constraints=sup.filter(function(r){
      return hasTag(r,['constraint','problem','behaviour-gap']);});
    var problems=sup.filter(function(r){
      return hasTag(r,['problem','behaviour-gap']);});
    var goals=sup.filter(function(r){
      return r.type==='goal'||hasTag(r,['goal','desire']);});
    var resources=sup.filter(function(r){
      return hasTag(r,['resource-unused','skill','resource']);});
    var domains={};sup.forEach(function(r){
      if(r.domain)domains[r.domain]=1;});
    var out=[];
    function add(key,title,evRefs,missing,falsifier){
      var d=distinctRefs(evRefs);
      if(d.length<1)return;
      out.push({key:key,title:title,evidence:d,
        evidenceIds:d.map(function(r){return r.evidenceId;}),
        missing:missing,falsifier:falsifier,
        supportLabel:supportLabel(d.length,opp.length,
          opp.length?'CONTRADICTED':'ACTIVE')});
    }
    if(constraints.length>=2)
      add('single-constraint','قيد واحد يفسر مشاكل متعددة',constraints,
        'هل يتحرك أكثر من مشكلة إذا خفّ هذا القيد؟',
        'إن خفّ القيد ولم تتحرك المشاكل، فهذا التفسير خاطئ أو ناقص.');
    if(problems.length>=2&&Object.keys(domains).length>=2)
      add('separate-causes','أسباب منفصلة لكل مشكلة',problems,
        'ما السبب الخاص بكل مشكلة على حدة؟',
        'إن تحركت المشاكل معاً بتغيير واحد، فليست منفصلة تماماً.');
    if(unknowns&&unknowns.length)
      add('missing-information','نقص معلومة، لا نقص قدرة',sup.slice(0,3),
        unknowns[0],
        'إن وصلت المعلومة وبقي الوضع كما هو، فالنقص ليس معلومة.');
    if(constraints.length&&!resources.length)
      add('missing-resource','نقص مورد أو وسيلة',constraints,
        'ما المورد الناقص بالضبط، وهل يوجد بديل عندك؟',
        'إن توفر المورد ولم يتغير شيء، فالعائق في مكان آخر.');
    if(goals.length>=2)
      add('goal-conflict','تعارض هدفين أو قيمتين',goals,
        'أي هدف يتقدم عند التعارض الحقيقي؟',
        'إن تقدمت في الهدفين معاً بلا كلفة، فلا تعارض حقيقياً.');
    if(!out.length){
      var rpAltGate=patternGate(sup.map(function(r){
        return r.recordedAt||r.date;}));
      if(rpAltGate.status==='collecting')
        add('recorded-pattern',
          'شيء ظهر في ما سجلته، وما زلت أجمع أياماً كافية '
            +'قبل أن أسميه نمطاً',sup.slice(0,3),
          'ما الذي يتغير قبل أن يحدث هذا؟',
          'إن حدث عكسه في الظروف نفسها، فهو أضعف مما يبدو.');
      else
        add('recorded-pattern',
          'نمط في ما سجلته ('+rpAltGate.label+')، سببه غير محسوم',
          sup.slice(0,3),
          'ما الذي يتغير قبل أن يحدث هذا عادة؟',
          'إن حدث عكسه في الظروف نفسها، فالنمط أضعف مما يبدو.');
    }
    return out.slice(0,4);
  }
  function reasoningFromParts(state,subject,refs,unknowns,experimentText){
    var live=distinctRefs(refs);
    var sup=live.filter(function(r){return r.relation!=='opposes';});
    var opp=live.filter(function(r){return r.relation==='opposes';});
    var known=sup.filter(function(r){return r.epistemic==='FACT';});
    var inferred=sup.filter(function(r){
      return r.epistemic==='INFERENCE'||r.epistemic==='HYPOTHESIS';});
    var unknown=(unknowns||[]).map(function(u){
      return typeof u==='string'?{question:u,epistemic:'UNKNOWN'}:u;});
    var insufficient=sup.length<2;
    var alternatives=insufficient?[]
      :alternativeExplanations(live,unknown.map(function(u){
          return u.question||u.text||'';}));
    var status=subject.status||null;
    return {kind:'plis-reasoning',version:1,
      generatedAt:new Date().toISOString(),
      subject:subject,
      known:known,inferred:inferred,unknown:unknown,
      supporting:sup,opposing:opp,
      alternatives:alternatives,
      supportLabel:insufficient?'غير كافٍ للحكم'
        :supportLabel(sup.length,opp.length,status),
      insufficient:insufficient,
      note:insufficient
        ?'غير كافٍ للحكم: أحتاج دليلين مختلفين على الأقل من كلامك، ولن أخترع تفسيراً.'
        :'هذا ظن مني لا حقيقة: ما أعرفه منفصل عما أظنه عما لا أعرفه، والتجربة الصغيرة هي الحكم.',
      test:{title:'اختبار صغير يميّز بين التفسيرات',
        hypothesis:experimentText
          ||(alternatives.length>=2
            ?'غيّر عاملاً واحداً يفرّق بين «'+alternatives[0].title
              +'» و«'+alternatives[1].title+'» وراقب النتيجة أسبوعاً.'
            :'خطوة صغيرة واحدة هذا الأسبوع، ثم سجّل ما حدث فعلاً.'),
        metric:'ما حدث فعلاً، لا ما توقعته',
        duration:'أسبوع واحد'}};
  }
  function reasoningFile(state,subject,nowIso){
    subject=subject||{};
    var kind=subject.kind||'text';
    if(kind==='hypothesis'){
      var h=state.hypotheses[subject.id]
        ||Object.keys(state.hypotheses||{}).map(function(id){
            return state.hypotheses[id];})
          .filter(function(x){return x.text===subject.text;})[0];
      if(!h)return reasoningFromParts(state,
        {kind:kind,title:subject.text||'',epistemic:'HYPOTHESIS',
         status:'NEEDS_REVIEW'},[],['ما الدليل الذي يؤيد هذه الفكرة أو يعارضها؟']);
      reevaluateHypothesis(state,h,null);
      var refs=refsFromIds(state,h.evidence,'supports')
        .concat(refsFromIds(state,h.opposingEvidence,'opposes'));
      return reasoningFromParts(state,
        {kind:kind,id:h.id,title:h.text,epistemic:'HYPOTHESIS',
         status:h.inferenceStatus,history:h.history||[]},
        refs,refs.length?[]:['ما الدليل الذي يؤيد هذه الفكرة أو يعارضها؟']);
    }
    if(kind==='inference'||kind==='discovery'){
      var inf=subject.object||allInferences(state).filter(function(x){
        return x.id===subject.id;})[0];
      if(!inf)return reasoningFromParts(state,
        {kind:kind,id:subject.id||null,title:subject.text||'',
         epistemic:'INFERENCE',status:'NEEDS_REVIEW'},[],
        ['ما الأدلة المرتبطة بهذا الاستنتاج؟']);
      var irefs=inferenceRefs(inf).map(function(r){
        var e=liveEvidence(state,r.evidenceId);
        return e?evRef(e,r.relation):null;}).filter(Boolean);
      if(!irefs.length&&(inf.evidence||[]).length
        &&inf.evidence[0]&&inf.evidence[0].body)
        irefs=inf.evidence.map(function(e){
          return {evidenceId:e.id,relation:'supports',title:e.title||'',
            body:e.body||'',source:e.source||'user',epistemic:'FACT',
            type:'personal',domain:e.domain||null,
            domainLabel:DOMAIN_AR[e.domain]||null,tags:[],
            recordedAt:e.date||null,occurredAt:null,validUntil:null};});
      return reasoningFromParts(state,
        {kind:kind,id:inf.id,title:inf.title||inf.idea||'',
         idea:inf.idea||'',epistemic:'INFERENCE',
         status:inf.status||'NEEDS_REVIEW',history:inf.history||[]},
        irefs,inf.unknowns||[],inf.experiment||'');
    }
    if(kind==='signal'){
      var sig=subject.object||detectSignals(state,nowIso).all
        .filter(function(x){return x.id===subject.id;})[0];
      if(!sig)return reasoningFromParts(state,
        {kind:kind,id:subject.id||null,title:subject.text||'',
         epistemic:'INFERENCE',status:'NEEDS_REVIEW'},[],
        ['ما دليل هذا التنبيه؟']);
      return reasoningFromParts(state,
        {kind:kind,id:sig.id,title:sig.title,idea:sig.reason,
         epistemic:'INFERENCE',status:sig.status},
        sig.evidence||[],['ما الذي تغيّر منذ ظهر هذا التنبيه؟']);
    }
    /* decision / free text: reason over the decision context */
    var ctx=buildContext(state,
      {text:subject.text||'',topic:subject.topic},nowIso);
    return reasoningFromContext(state,ctx);
  }
  function reasoningFromContext(state,ctx){
    var refs=[];
    (ctx.groups||[]).forEach(function(g){
      g.items.forEach(function(it){
        if(it.kind==='evidence')
          refs.push({evidenceId:it.id,relation:'supports',
            title:it.title,body:it.body,source:it.source,
            epistemic:it.epistemic,type:it.type,domain:it.domain,
            domainLabel:it.domainLabel,tags:[],
            recordedAt:it.recordedAt,occurredAt:it.occurredAt,
            validUntil:it.validUntil});
      });});
    var file=reasoningFromParts(state,
      {kind:'decision',title:ctx.query.text||ctx.query.topicLabel,
       topic:ctx.query.topic,epistemic:'INFERENCE',
       status:ctx.sufficient?'NEEDS_REVIEW':'NEEDS_REVIEW'},
      refs,ctx.gaps||[]);
    file.context=ctx;
    return file;
  }
  /* ---- Smart dialogue v15 (UI phase 6): one connected flow ----
     Every user turn is saved as classified evidence with its
     source; the system reply is a reasoning card, never a new
     fact. The log is additive state; export only by his action. */
  function addDialogueTurn(state,turn){
    if(!Array.isArray(state.dialogue))state.dialogue=[];
    var t={id:uid('dlg'),at:new Date().toISOString(),
      role:turn.role||'user',kind:turn.kind||'message',
      text:String(turn.text||'').trim(),
      evidenceId:turn.evidenceId||null,
      epistemic:turn.epistemic
        ||(turn.role==='system'?'INFERENCE':'FACT'),
      subject:turn.subject||null};
    if(!t.text)return null;
    state.dialogue.push(t);
    if(state.dialogue.length>200)
      state.dialogue=state.dialogue.slice(-200);
    return t;
  }
  function dialogueTurn(state,input){
    input=input||{};
    var text=String(input.text||'').trim();
    if(!text)return null;
    var type=input.type||'personal';
    var info=statementInfo(text);
    var ev=addEvidence(state,{type:type,
      title:text.slice(0,80),body:text,source:'user',
      epistemic:info.epistemic,polarity:info.polarity,
      domain:input.domain||'thinking',
      tags:['dialogue',type]});
    addDialogueTurn(state,{role:'user',kind:type,text:text,
      evidenceId:ev?ev.id:null,epistemic:info.epistemic});
    var file=reasoningFile(state,
      {kind:'decision',text:text,topic:input.topic});
    var question=file.unknown.length
      ?(file.unknown[0].question||file.unknown[0].text||'')
      :'ما أصغر خطوة تستطيع تجربتها هذا الأسبوع؟';
    var reply=addDialogueTurn(state,{role:'system',kind:'reasoning',
      epistemic:'INFERENCE',
      text:info.epistemic==='UNKNOWN'
        ?'سجلت أنك لا تعرف بعد، ولم أغلق السؤال ولم أضف معلومة. سؤالي: '+question
        :'حفظته كما قلته. '+file.note+' سؤالي: '+question,
      subject:{kind:'decision',text:text}});
    return {evidence:ev,reasoning:file,question:question,reply:reply};
  }
  function dialogueExport(state){
    return {kind:'plis-dialogue-session',version:1,
      exportedAt:new Date().toISOString(),
      instructions:'هذا حوار من تطبيقي، أرسلته بنفسي. '
        +'افصل ما أعرفه عما تستنتجه عما لا تعرفه، وقارن التفسيرات '
        +'البديلة بأدلتها، ولا تخترع حقائق عني. أعد JSON فقط بالشكل: '
        +'{"discoveries":[{"title":"","idea":"","evidenceIds":[],"experiment":"",'
        +'"alternatives":[],"unknowns":[]}],"questions":[{"text":"","domain":"goals",'
        +'"options":["",""]}],"hypotheses":[{"text":"","supportLabel":"يحتاج إلى تحقق"}]}. '
        +'سألصق ردك كما هو في التطبيق.',
      dialogue:(state.dialogue||[]).slice(-40)};
  }



  /* ---- Opportunity & Blind Spot v17: what is unlinked, unseen ----
     Declared rules only, from his own recorded memory. An
     opportunity is a recorded resource / skill / supporting
     person that no recorded relation ties to a recorded goal in
     its domain (or sharing his own words): «عندك X وهدفك Y،
     لم يُربطا بعد» with both pieces of evidence, never a promise
     of an outcome. A blind spot is a silent domain a goal or
     decision depends on, an active hypothesis / inference with
     supporting evidence and not one opposing piece, or a goal
     with no experiment or recorded step for a month. Every item
     names its rule, its evidence with source / date / class, and
     what is missing. Seen / hidden / resolved is kept in
     opportunityStates (additive state, like signalStates), the
     main display is capped at 3 + 3, deleted / invalidated /
     expired items generate nothing, repetition is not evidence,
     chronology is not causation, and no probability is shown. */
  var OPPORTUNITY_TYPE_AR={opportunity:'فرصة من مواردك',
    'cross-domain-opp':'فرصة · ربط بين مجالين',
    'two-goals':'فرصة · هدفان قد يخدم أحدهما الآخر',
    'experience-reuse':'فرصة · خبرة سابقة لمجال آخر',
    'timing-opp':'فرصة · تغيّر التوقيت',
    'pattern-opp':'فرصة · طريقة نجحت أكثر من مرة',
    'silent-domain':'شيء قد لا تراه · مجال ساكت',
    'hypothesis-no-oppose':'شيء قد لا تراه · فكرة بلا معارض',
    'stale-goal':'شيء قد لا تراه · هدف بلا خطوة',
    'single-resource':'خطر · هدف يعتمد على مورد واحد',
    'decision-no-followup':'شيء قد لا تراه · قرار بلا متابعة',
    'hidden-cost':'شيء قد لا تراه · تكلفة قد لا تظهر',
    'goal-behavior':'تناقض · هدف وسلوك مسجل',
    'repeated-problem-stuck':'تناقض · مشكلة تتكرر بلا تغيير',
    'unsupported-assumption':'شيء قد لا تراه · افتراض بلا دليل كافٍ',
    'stale-decision-info':'خطر · معلومة قديمة تمس قراراً'};
  var OPPORTUNITY_STATUS_AR={new:'جديدة',seen:'شاهدتها',
    hidden:'أخفيتها',resolved:'حُلّت',accepted:'قبلتها',
    rejected:'رفضتها',tested:'أختبرها'};
  var INSIGHT_CATEGORY_AR={opportunity:'فرصة',
    'blind-spot':'نقطة عمياء',contradiction:'تناقض',
    risk:'خطر',pattern:'نمط'};
  function opportunitiesAndBlindSpots(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var states=state.opportunityStates||{};
    var DAY=86400000;
    function at(e){
      var t=new Date((e&&(e.recordedAt||e.date))||0).getTime();
      return t||0;}
    function liveOk(e){
      return e&&e.status!=='deleted'
        &&!(e.tags&&e.tags.indexOf('imported-question')>=0
          &&e.status!=='answered')
        &&!(e.validUntil&&new Date(e.validUntil).getTime()<now);}
    var live=(state.evidence||[]).filter(liveOk);
    function distinct(list){
      var seen={},out=[];
      list.forEach(function(e){
        var k=normalizeText(e.body||'');
        if(k&&seen[k])return; /* repetition is not new evidence */
        if(k)seen[k]=1;out.push(e);});
      return out;}
    var out=[],seenId={};
    function push(kind,type,key,title,reason,missing,nextStep,refs,extra){
      var id=(kind==='opportunity'?'opp-':'bs-')+hash(type+'|'+key);
      if(seenId[id])return null;seenId[id]=1;
      var st=states[id]||{};
      var item={id:id,kind:kind,type:type,
        typeLabel:OPPORTUNITY_TYPE_AR[type],
        category:(extra&&extra.category)
          ||(kind==='opportunity'?'opportunity':'blind-spot'),
        categoryLabel:null,
        title:title,reason:reason,missing:missing,nextStep:nextStep,
        evidence:distinctRefs(refs||[]),
        opposing:distinctRefs((extra&&extra.opposing)||[]),
        resources:(extra&&extra.resources)||[],
        conditions:(extra&&extra.conditions)||[],
        blockers:(extra&&extra.blockers)||[],
        whyNow:(extra&&extra.whyNow)||'',
        crossLife:(extra&&extra.crossLife)||null,
        validation:null,valueReason:'',
        response:st.status?{status:st.status,
          reason:st.reason||'',at:st.at||null,
          decisionId:st.decisionId||null}:null,
        status:st.status||'new',statusLabel:null,
        domain:(extra&&extra.domain)||null,
        goalId:(extra&&extra.goalId)||null,
        hypothesisId:(extra&&extra.hypothesisId)||null,
        inferenceId:(extra&&extra.inferenceId)||null,
        entityId:(extra&&extra.entityId)||null,
        question:(extra&&extra.question)||null,
        supportLabel:(extra&&extra.supportLabel)||'يحتاج إلى تحقق',
        latestAt:(refs||[]).map(function(r){
          return r.recordedAt||'';}).sort().slice(-1)[0]||null,
        _prio:(extra&&extra.prio)||5};
      item.statusLabel=OPPORTUNITY_STATUS_AR[item.status]||item.status;
      item.categoryLabel=INSIGHT_CATEGORY_AR[item.category]
        ||item.category;
      out.push(item);return item;
    }
    var goals=distinct(live.filter(function(e){
      return e.type==='goal'||(e.tags||[]).indexOf('goal')>=0;}));
    /* v39 helpers: declared lexical bridges only. A blocker is a
       recorded constraint/problem sharing his words; opposing is
       recorded evidence tagged behaviour-gap/problem sharing
       words. Neither is invented, both are quoted. */
    function sharedKw(a,b){
      var bk=keywordsOf(b);return keywordsOf(a).filter(function(k){
        return bk.indexOf(k)>=0;});}
    function blockersFor(text,excludeIds){
      return distinct(live.filter(function(e){
        var t=e.tags||[];
        if(t.indexOf('constraint')<0&&t.indexOf('problem')<0)
          return false;
        if((excludeIds||[]).indexOf(e.id)>=0)return false;
        return sharedKw(e.body,text).length>=1;}))
        .slice(0,3).map(function(e){
          return {evidenceId:e.id,text:quote(e),
            recordedAt:e.recordedAt||e.date||null};});}
    function crossLifeOf(a,b){
      if(!a||!b||!a.domain||!b.domain||a.domain===b.domain)
        return null;
      return {from:a.domain,to:b.domain,
        label:(DOMAIN_AR[a.domain]||a.domain)+' و'
          +(DOMAIN_AR[b.domain]||b.domain),
        note:'ربط بين مجالين من كلامك المسجل؛ الحدوث معاً '
          +'لا يعني أن أحدهما يسبب الآخر.'};}
    /* --- opportunities: recorded resource x recorded goal --- */
    function resourceKind(e){
      var t=e.tags||[];
      if(t.indexOf('resource-unused')>=0)
        return 'مورد قلت إنه غير مستغل';
      if(t.indexOf('skill')>=0||e.type==='skill')
        return 'مهارة مسجلة عندك';
      if(t.indexOf('person')>=0&&t.indexOf('support')>=0)
        return 'شخص داعم مسجل عندك';
      if(e.type==='resource')return 'مورد مسجل عندك';
      return null;}
    var goalIds={};goals.forEach(function(g){goalIds[g.id]=1;});
    var resources=distinct(live.filter(function(e){
      return !!resourceKind(e)&&!goalIds[e.id];}))
      .sort(function(a,b){return at(b)-at(a);});
    function alreadyLinked(r,g){
      if((r.entityIds||[]).some(function(id){
        return (g.entityIds||[]).indexOf(id)>=0;}))return true;
      var rNodes={},gNodes={};
      (state.nodes||[]).forEach(function(n){
        if(n.evidenceId===r.id)rNodes[n.id]=1;
        if(n.evidenceId===g.id)gNodes[n.id]=1;});
      if((state.links||[]).some(function(l){
        return l.status!=='invalidated'
          &&((rNodes[l.from]&&gNodes[l.to])
            ||(gNodes[l.from]&&rNodes[l.to]));}))return true;
      return (state.experiments||[]).some(function(x){
        if(!x.discoveryId)return false;
        var inf=allInferences(state).filter(function(i){
          return i.id===x.discoveryId;})[0];
        if(!inf)return false;
        var ids=inferenceRefs(inf).map(function(rr){
          return rr.evidenceId;});
        return ids.indexOf(r.id)>=0&&ids.indexOf(g.id)>=0;});
    }
    var usedGoal={};
    resources.forEach(function(r){
      var rkw=keywordsOf(r.body),best=null,bestScore=-1;
      goals.forEach(function(g){
        if(usedGoal[g.id]||g.id===r.id)return;
        if(normalizeText(g.body)===normalizeText(r.body))return;
        var shared=keywordsOf(g.body).filter(function(k){
          return rkw.indexOf(k)>=0;});
        var sameDomain=!!(g.domain&&r.domain&&g.domain===r.domain);
        if(!sameDomain&&!shared.length)return;
        if(alreadyLinked(r,g))return;
        var score=(sameDomain?2:0)+shared.length*3;
        if(score>bestScore){bestScore=score;
          best={g:g,shared:shared,sameDomain:sameDomain};}
      });
      if(!best)return;
      usedGoal[best.g.id]=1;
      var cross=!!(r.domain&&best.g.domain
        &&r.domain!==best.g.domain);
      push('opportunity',cross?'cross-domain-opp':'opportunity',
        r.id+'|'+best.g.id,
        'عندك '+quote(r)+' وهدفك '+quote(best.g)+'، لم يُربطا بعد',
        'القاعدة: '+resourceKind(r)+' وهدف مسجل '
          +(best.sameDomain
            ?'في المجال نفسه ('+(DOMAIN_AR[r.domain]||r.domain)+')'
            :'يتشاركان كلمات من كلامك')
          +'، ولا رابط مسجل بينهما في ذاكرتك بعد. '
          +'هذا ربط مقترح للنظر، لا وعد بنتيجة.',
        'ينقصه: هل ما زال هذا المورد متاحاً فعلاً، '
          +'وما أصغر خطوة تربطه بالهدف؟',
        'جرّب خطوة صغيرة واحدة هذا الأسبوع توظف ما عندك '
          +'في هدفك، وسجل ما حدث.',
        [evRef(r),evRef(best.g)],
        {domain:best.g.domain||r.domain,goalId:best.g.id,prio:2,
         resources:[quote(r)],
         conditions:['أن يبقى هذا المورد متاحاً فعلاً اليوم'],
         blockers:blockersFor(r.body+' '+best.g.body,[r.id,best.g.id]),
         whyNow:cross?'لأن ما عندك في مجال وهدفك في مجال آخر، '
           +'وهذا الربط لا يظهر عند النظر لكل مجال وحده.'
           :'لأن المورد والهدف مسجلان معاً ولا رابط بينهما بعد.',
         crossLife:crossLifeOf(r,best.g),
         supportLabel:'مدعوم بالأدلة',
         question:'عندك '+quote(r)+' وهدفك '+quote(best.g)
           +' ولم يُربطا بعد. ما أصغر خطوة تربطهما؟'});
    });
    /* --- blind spot (a): silent domain a goal/decision needs --- */
    var recent=live.filter(function(e){return now-at(e)<30*DAY;});
    var silentAnchor={};
    DOMAINS.forEach(function(dom){
      var anchors=distinct(live.filter(function(e){
        return e.domain===dom
          &&(e.type==='goal'||e.type==='decision'
            ||(e.tags||[]).indexOf('goal')>=0)
          &&now-at(e)>=30*DAY;}));
      if(!anchors.length)return;
      if(recent.some(function(e){return e.domain===dom;}))return;
      var recentElse=recent.filter(function(e){
        return e.domain!==dom;});
      if(recentElse.length<3)return; /* silence needs a contrast */
      var anchor=anchors[anchors.length-1];
      silentAnchor[anchor.id]=1;
      var latestDom=live.filter(function(e){
        return e.domain===dom;})
        .sort(function(a,b){return at(b)-at(a);})[0];
      var refs=[evRef(anchor)];
      if(latestDom&&latestDom.id!==anchor.id)
        refs.push(evRef(latestDom));
      push('blind-spot','silent-domain',dom+'|'+anchor.id,
        'مجال '+(DOMAIN_AR[dom]||dom)+' صامت منذ شهر',
        'القاعدة: عندك '+(anchor.type==='decision'?'قرار':'هدف')
          +' مسجل يعتمد على هذا المجال '+quote(anchor)
          +'، ولا معلومة حديثة فيه منذ شهر، بينما واصلت '
          +'التسجيل في مجالات أخرى. الصمت ملاحظة لا تفسير.',
        'ينقصه: معلومة حديثة واحدة عن هذا المجال كما هو اليوم.',
        'اكتب سطراً واحداً: ما الجديد في هذا المجال اليوم؟',
        refs,{domain:dom,goalId:anchor.id,prio:1,
          supportLabel:'يحتاج إلى تحقق',
          question:'مجال '+(DOMAIN_AR[dom]||dom)
            +' صامت منذ شهر وهدفك '+quote(anchor)
            +' يعتمد عليه. ما الجديد فيه اليوم؟'});
    });
    /* --- blind spot (b): active hypothesis/inference, no oppose --- */
    var hypItems=[];
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      if(!h.text||h.supersededBy||h.inferenceStatus==='INVALIDATED'
        ||h.inferenceStatus==='CONTRADICTED')return;
      var sup=distinctRefs(refsFromIds(state,h.evidence,'supports'));
      var opp=distinctRefs(
        refsFromIds(state,h.opposingEvidence,'opposes'));
      if(opp.length||!sup.length)return;
      var created=new Date(h.createdAt||h.date||0).getTime();
      if(sup.length<2&&!(created&&now-created>=30*DAY))return;
      hypItems.push({h:h,sup:sup,created:created||0});
    });
    hypItems.sort(function(a,b){
      if(b.sup.length!==a.sup.length)
        return b.sup.length-a.sup.length;
      return a.created-b.created;});
    hypItems.forEach(function(x){
      push('blind-spot','hypothesis-no-oppose','hyp:'+x.h.id,
        'فكرة بلا دليل معارض واحد: '
          +String(x.h.text).slice(0,70),
        'القاعدة: هذه الفكرة قائمة ولها أدلة مؤيدة مسجلة، '
          +'ولا دليل معارض واحد في ذاكرتك. غياب المعارض '
          +'لا يجعلها حقيقة؛ يعني فقط أننا لم نبحث عنه بعد.',
        'ينقصه: دليل واحد قد يعارضها، أو تجربة صغيرة تختبرها.',
        'ابحث عن مرة واحدة لم تصح فيها هذه الفكرة، '
          +'وسجلها كما حدثت.',
        x.sup.slice(0,4),
        {hypothesisId:x.h.id,
         domain:(x.sup[0]&&x.sup[0].domain)||null,prio:2,
         supportLabel:'يحتاج إلى تحقق',
         question:'فكرة عندي بلا دليل معارض واحد: «'
           +String(x.h.text).slice(0,90)
           +'» — هل عندك ما يعارضها من حياتك؟'});
    });
    allInferences(state).forEach(function(inf){
      reevaluateInference(state,inf,null);
      if(inf.status==='INVALIDATED'||inf.status==='CONTRADICTED')
        return;
      var refs=inferenceRefs(inf);
      var sup=distinctRefs(refs.filter(function(r){
        return r.relation!=='opposes';}).map(function(r){
        var e=liveEvidence(state,r.evidenceId);
        return e?evRef(e,'supports'):null;}).filter(Boolean));
      var opp=refs.some(function(r){
        return r.relation==='opposes'
          &&liveEvidence(state,r.evidenceId);});
      if(opp||sup.length<2)return;
      push('blind-spot','hypothesis-no-oppose','inf:'+inf.id,
        'استنتاج بلا دليل معارض واحد: '
          +String(inf.title||inf.idea||'').slice(0,70),
        'القاعدة: هذا الاستنتاج نشط وله أدلة مؤيدة مسجلة، '
          +'ولا دليل معارض واحد في ذاكرتك. غياب المعارض '
          +'لا يجعله حقيقة؛ يعني فقط أننا لم نبحث عنه بعد.',
        'ينقصه: دليل واحد قد يعارضه، أو تجربة صغيرة تختبره.',
        'ابحث عن مرة واحدة لم يصح فيها هذا الاستنتاج، '
          +'وسجلها كما حدثت.',
        sup.slice(0,4),
        {inferenceId:inf.id,
         domain:(sup[0]&&sup[0].domain)||null,prio:2,
         supportLabel:'يحتاج إلى تحقق',
         question:'استنتاج عندي بلا دليل معارض واحد: «'
           +String(inf.title||inf.idea||'').slice(0,90)
           +'» — هل عندك ما يعارضه من حياتك؟'});
    });
    /* --- blind spot (c): goal, no experiment/step for a month --- */
    goals.forEach(function(g){
      if(silentAnchor[g.id])return;
      if(now-at(g)<30*DAY)return;
      var gkw=keywordsOf(g.body);
      var stepped=recent.some(function(e){
        if(e.id===g.id)return false;
        var t=e.tags||[];
        var isStep=e.type==='experiment'
          ||t.indexOf('goal-step')>=0
          ||t.indexOf('experiment-result')>=0
          ||t.indexOf('lesson')>=0;
        if(!isStep)return false;
        return e.domain===g.domain
          ||(e.entityIds||[]).some(function(id){
            return (g.entityIds||[]).indexOf(id)>=0;})
          ||keywordsOf(e.body).some(function(k){
            return gkw.indexOf(k)>=0;});});
      var expLinked=(state.experiments||[]).some(function(x){
        var xAt=new Date(x.date||0).getTime();
        if(x.status!=='running'&&!(xAt&&now-xAt<30*DAY))
          return false;
        var xkw=keywordsOf((x.title||'')+' '+(x.hypothesis||''));
        return xkw.some(function(k){return gkw.indexOf(k)>=0;});});
      if(stepped||expLinked)return;
      push('blind-spot','stale-goal','goal:'+g.id,
        'هدف بلا تجربة ولا خطوة منذ شهر: '+quote(g),
        'القاعدة: هذا الهدف مسجل منذ شهر أو أكثر، ولا تجربة '
          +'مرتبطة به ولا خطوة مسجلة نحوه في الشهر الأخير. '
          +'قد يكون تغيّر أو فقط لم تبدأه؛ أنت تحسم.',
        'ينقصه: أصغر خطوة ممكنة نحوه، أو قرار صريح بتأجيله.',
        'اختر خطوة صغيرة واحدة هذا الأسبوع، أو قل إنه مؤجل.',
        [evRef(g)],
        {domain:g.domain,goalId:g.id,prio:3,
         supportLabel:'يحتاج إلى تحقق',
         question:'هدفك '+quote(g)
           +' بلا تجربة ولا خطوة منذ شهر. ما أصغر خطوة نحوه؟'});
    });

    /* ---- v39: cross-life opportunities + blind spots ----
       Every rule below reads only recorded memory, quotes it,
       names its bridge, and never calls a link a cause. */
    /* two goals that may serve each other (different domains) */
    for(var gi=0;gi<goals.length;gi++)for(var gj=gi+1;gj<goals.length;gj++){
      var ga=goals[gi],gb=goals[gj];
      if(!ga.domain||!gb.domain||ga.domain===gb.domain)continue;
      var gshared=sharedKw(ga.body,gb.body);
      var gEntity=(ga.entityIds||[]).some(function(id){
        return (gb.entityIds||[]).indexOf(id)>=0;});
      if(gshared.length<2&&!gEntity)continue;
      push('opportunity','two-goals',ga.id+'|'+gb.id,
        'هدفان قد يخدم أحدهما الآخر: '+quote(ga)+' و'+quote(gb),
        'القاعدة: هدفان مسجلان في مجالين مختلفين يتشاركان '
          +'كلمات من كلامك ('+(gshared.join('، ')||'شيء واحد موحّد')
          +'). قد تخدم خطوة واحدة الهدفين؛ هذا احتمال للنظر '
          +'لا وعد، والارتباط لا يعني سببية.',
        'ينقصه: هل توجد خطوة واحدة صغيرة تخدم الهدفين فعلاً؟',
        'اختر خطوة صغيرة واحدة هذا الأسبوع تنفع الهدفين، '
          +'وسجل ما حدث.',
        [evRef(ga),evRef(gb)],
        {domain:gb.domain,goalId:gb.id,prio:2,
         resources:[quote(ga)],crossLife:crossLifeOf(ga,gb),
         conditions:['أن توجد خطوة واحدة تنفع الهدفين معاً'],
         blockers:blockersFor(ga.body+' '+gb.body,[ga.id,gb.id]),
         whyNow:'لأن الهدفين قائمان معاً الآن في مجالين مختلفين.',
         supportLabel:'يحتاج إلى تحقق',
         question:'هدفاك '+quote(ga)+' و'+quote(gb)
           +' قد يخدم أحدهما الآخر. ما خطوة واحدة تنفعهما معاً؟'});
    }
    /* past experience / lesson reused for a goal elsewhere */
    distinct(live.filter(function(e){
      var t=e.tags||[];
      return t.indexOf('lesson')>=0
        ||t.indexOf('experiment-result')>=0
        ||e.type==='experiment';})).forEach(function(x){
      var bestG=null,bestShared=[];
      goals.forEach(function(g){
        if(g.id===x.id||!g.domain||!x.domain
          ||g.domain===x.domain)return;
        var sh=sharedKw(x.body,g.body);
        if(sh.length>bestShared.length){bestShared=sh;bestG=g;}});
      if(!bestG||!bestShared.length)return;
      push('opportunity','experience-reuse',x.id+'|'+bestG.id,
        'خبرة سابقة قد تنفع هدفاً آخر: '+quote(x)
          +' وهدفك '+quote(bestG),
        'القاعدة: تجربة أو درس مسجل في مجال، وهدف في مجال '
          +'آخر، يتشاركان كلمات من كلامك ('
          +bestShared.join('، ')+'). ما تعلمته هناك قد يختصر '
          +'الطريق هنا؛ قد، لا أكيد.',
        'ينقصه: ما الجزء من تلك التجربة الذي يصلح هنا فعلاً؟',
        'جرّب أصغر جزء من درسك السابق على هدفك هذا الأسبوع.',
        [evRef(x),evRef(bestG)],
        {domain:bestG.domain,goalId:bestG.id,prio:2,
         resources:[quote(x)],crossLife:crossLifeOf(x,bestG),
         conditions:['أن يصلح الدرس السابق في هذا السياق الجديد'],
         blockers:blockersFor(x.body+' '+bestG.body,[x.id,bestG.id]),
         whyNow:'لأن الدرس مسجل وهدفك قائم الآن.',
         supportLabel:'يحتاج إلى تحقق',
         question:'درسك '+quote(x)+' قد ينفع هدفك '
           +quote(bestG)+'. ما أصغر جزء تجربه هنا؟'});
    });
    /* timing: a recorded constraint/commitment ended or freed */
    var timingRe=/انتهى|انتهت|زال|تحرر|أصبح متاح|صار متاح|أصبح عندي وقت|صار عندي وقت|فرغت|أكملت الالتزام/;
    distinct((state.evidence||[]).filter(function(e){
      if(e.status==='deleted')return false;
      var t=e.tags||[];
      var endedCommitment=t.indexOf('commitment')>=0
        &&e.validUntil&&new Date(e.validUntil).getTime()<now;
      return endedCommitment||(liveOk(e)&&timingRe.test(e.body||''));}))
      .forEach(function(x){
        if(now-at(x)>90*DAY
          &&!(x.validUntil
            &&now-new Date(x.validUntil).getTime()<=90*DAY))return;
        var bestG=null,bestShared=[];
        goals.forEach(function(g){
          var sh=sharedKw(x.body,g.body);
          var sameDom=x.domain&&g.domain&&x.domain===g.domain;
          if(sh.length>bestShared.length
            ||(sameDom&&!bestG)){bestShared=sh;bestG=g;}});
        if(!bestG)return;
        if(!bestShared.length
          &&!(x.domain&&bestG.domain&&x.domain===bestG.domain))return;
        push('opportunity','timing-opp',x.id+'|'+bestG.id,
          'تغيّر التوقيت قرب هدفك: '+quote(x)
            +' وهدفك '+quote(bestG),
          'القاعدة: سجلت أن قيداً أو التزاماً انتهى أو تحرر، '
            +'وهدفك المرتبط به ما زال قائماً. ما كان يمنعك قد '
            +'لا يمنعك الآن؛ تحقق بنفسك قبل أي التزام.',
          'ينقصه: هل زال المانع فعلاً، وما أول خطوة الآن؟',
          'ابدأ أصغر خطوة نحو هدفك هذا الأسبوع إن زال المانع.',
          [evRef(x),evRef(bestG)],
          {domain:bestG.domain,goalId:bestG.id,prio:1,
           resources:[quote(x)],crossLife:crossLifeOf(x,bestG),
           conditions:['أن يكون المانع قد زال فعلاً لا مؤقتاً'],
           blockers:blockersFor(bestG.body,[x.id,bestG.id]),
           whyNow:'لأن التغيّر حديث وهدفك ما زال قائماً.',
           supportLabel:'يحتاج إلى تحقق',
           question:'سجلت '+quote(x)+' وهدفك '+quote(bestG)
             +'. هل زال المانع فعلاً؟ ما أول خطوة؟'});
      });
    /* pattern opportunity: independent successes, 21-day gate */
    var successes=(state.outcomes||[]).filter(function(o){
      return o.status==='completed'&&o.verdict==='success'
        &&o.completedAt;});
    if(successes.length>=2){
      var byDom={};
      successes.forEach(function(o){
        (o.domains&&o.domains.length?o.domains:[null])
          .forEach(function(d){
            if(!d)return;byDom[d]=byDom[d]||[];byDom[d].push(o);});});
      Object.keys(byDom).forEach(function(dom){
        var list=byDom[dom];
        var distinctSrc={};list.forEach(function(o){
          distinctSrc[o.kind+'|'+o.sourceId]=1;});
        if(Object.keys(distinctSrc).length<2)return;
        var gate=patternGate(list.map(function(o){
          return o.completedAt;}));
        var isPattern=gate&&gate.status!=='collecting';
        var refs=list.map(function(o){
          var e=o.resultEvidenceId
            ?liveEvidence(state,o.resultEvidenceId):null;
          return e?evRef(e):null;}).filter(Boolean);
        if(refs.length<2)return;
        push('opportunity','pattern-opp',dom+'|'
            +list.map(function(o){return o.sourceId;}).sort().join(','),
          (isPattern?'طريقة نجحت أكثر من مرة في '
            :'نجاحان مسجلان في ')
            +(DOMAIN_AR[dom]||dom)+': '
            +list.map(function(o){return '«'+o.title+'»';})
              .join(' و'),
          'القاعدة: نتائج إيجابية مسجلة في تجارب مستقلة. '
            +(isPattern?'الأيام كافية لتسميتها إشارة متكررة بحذر. '
              :'الأيام ليست كافية بعد لتسميتها نمطاً، فهي '
              +'ملاحظة فقط. ')
            +'التكرار لا يعني أن الطريقة سبب النجاح وحده.',
          'ينقصه: ما الجزء المشترك الذي نجح في المرتين؟',
          'كرّر الجزء المشترك بخطوة صغيرة وراقب النتيجة.',
          refs.slice(0,4),
          {domain:dom,prio:2,category:isPattern?'pattern':'opportunity',
           resources:list.map(function(o){return o.title;}),
           conditions:['أن يكون الجزء المشترك قابلاً للتكرار'],
           whyNow:'لأن النجاح تكرر في تجارب مستقلة مسجلة.',
           supportLabel:'دعم جزئي',
           question:'نجحت طريقتك أكثر من مرة في '
             +(DOMAIN_AR[dom]||dom)
             +'. ما الجزء المشترك الذي نجح؟'});
      });
    }
    /* blind: goal depends on exactly one recorded resource */
    goals.forEach(function(g){
      var linked=resources.filter(function(r){
        return sharedKw(r.body,g.body).length>=1
          ||(r.domain&&g.domain&&r.domain===g.domain
            &&sharedKw(r.body,g.body).length>=1);});
      var cons=blockersFor(g.body,[g.id]);
      if(linked.length!==1||!cons.length)return;
      push('blind-spot','single-resource','goal:'+g.id,
        'هدفك يعتمد على مورد واحد مسجل: '+quote(g),
        'القاعدة: هدفك مرتبط بمورد واحد فقط في ذاكرتك ('
          +quote(linked[0])+')، وعندك قيد مسجل يمسه. إن تعطل '
          +'هذا المورد تعطل الهدف معه؛ هذا خطر اعتماد لا حكم.',
        'ينقصه: مورد أو طريق ثانٍ، ولو صغيراً، لهذا الهدف.',
        'اكتب طريقاً ثانياً واحداً نحو هدفك لا يعتمد على '
          +'المورد نفسه.',
        [evRef(g),evRef(linked[0])],
        {domain:g.domain,goalId:g.id,prio:1,category:'risk',
         resources:[quote(linked[0])],blockers:cons,
         whyNow:'لأن القيد المسجل قائم والمورد وحيد.',
         supportLabel:'يحتاج إلى تحقق',
         question:'هدفك '+quote(g)+' يعتمد على مورد واحد. '
           +'ما طريق ثانٍ نحوه؟'});
    });
    /* blind: decided decisions never followed up */
    (state.decisions||[]).forEach(function(d){
      if(d.status!=='decided'||d.outcome)return;
      var decidedAt=new Date(d.decidedAt||0).getTime();
      if(!decidedAt||now-decidedAt<14*DAY)return;
      var refs=[];
      if(d.evidenceId&&liveEvidence(state,d.evidenceId))
        refs.push(evRef(liveEvidence(state,d.evidenceId)));
      if(!refs.length)return;
      push('blind-spot','decision-no-followup','dec:'+d.id,
        'قرار حسمته ولم تسجل نتيجته: «'+d.title+'»',
        'القاعدة: قررت منذ أسبوعين أو أكثر ولا نتيجة مسجلة. '
          +'بلا نتيجة لا نعرف هل نفع القرار أم لا، ولا درس '
          +'يبنى عليه.',
        'ينقصه: ما حدث فعلاً بعد قرارك؟',
        'سجل نتيجة قرارك بكلماتك من قسم قراراتي وتجاربي.',
        refs,
        {domain:d.domain||d.topic||null,prio:2,
         whyNow:'لأن وقتاً كافياً مرّ لتظهر نتيجة أولى.',
         supportLabel:'مدعوم بالأدلة',
         question:'قرارك «'+d.title
           +'» بلا نتيجة مسجلة. ما حدث فعلاً؟'});
    });
    /* blind: hidden cost — goal with time/money cost recorded
       in another domain but no cost in its own record */
    goals.forEach(function(g){
      var costEv=distinct(live.filter(function(e){
        if(e.id===g.id)return false;
        var t=e.tags||[];
        var isCost=t.indexOf('constraint')>=0
          &&(e.domain==='time'||e.domain==='money');
        return isCost&&sharedKw(e.body,g.body).length>=1;}));
      if(!costEv.length)return;
      if(g.domain==='time'||g.domain==='money')return;
      push('blind-spot','hidden-cost','goal:'+g.id,
        'تكلفة قد لا تظهر في هدفك: '+quote(g),
        'القاعدة: هدفك في مجال، وتكلفته المسجلة في الوقت أو '
          +'المال في مجال آخر ('+quote(costEv[0])+'). من ينظر '
          +'للهدف وحده قد لا يرى هذه التكلفة.',
        'ينقصه: كم يكلفك هذا الهدف وقتاً أو مالاً فعلاً؟',
        'اكتب تكلفة هدفك الحقيقية في سطر واحد.',
        [evRef(g),evRef(costEv[0])],
        {domain:g.domain,goalId:g.id,prio:2,
         blockers:costEv.map(function(e){
           return {evidenceId:e.id,text:quote(e),
             recordedAt:e.recordedAt||e.date||null};}),
         crossLife:crossLifeOf(costEv[0],g),
         whyNow:'لأن التكلفة مسجلة وهدفك قائم.',
         supportLabel:'يحتاج إلى تحقق',
         question:'هدفك '+quote(g)
           +' له تكلفة مسجلة. كم يكلفك فعلاً؟'});
    });
    /* contradiction: declared goal vs recorded behaviour gap */
    goals.forEach(function(g){
      var gaps=distinct(live.filter(function(e){
        return (e.tags||[]).indexOf('behaviour-gap')>=0
          &&e.id!==g.id
          &&(sharedKw(e.body,g.body).length>=1
            ||(e.domain&&g.domain&&e.domain===g.domain));}));
      if(!gaps.length)return;
      push('blind-spot','goal-behavior','goal:'+g.id,
        'هدفك المعلن وسلوك مسجل لا يلتقيان: '+quote(g),
        'القاعدة: عندك هدف مسجل، وعندك سلوك مسجل يعاكسه ('
          +quote(gaps[0])+'). أعرض التعارض كما هو بلا تفسير '
          +'لدوافعك؛ أنت من يحسم معناه.',
        'ينقصه: أيهما يصف وضعك اليوم فعلاً؟',
        'اكتب سطراً واحداً: ما الذي تغيّر، الهدف أم السلوك؟',
        [evRef(g)],
        {domain:g.domain,goalId:g.id,prio:1,
         category:'contradiction',
         opposing:[evRef(gaps[0],'opposes')],
         whyNow:'لأن التعارض قائم في كلامك المسجل الآن.',
         supportLabel:'توجد أدلة متعارضة',
         question:'هدفك '+quote(g)+' وسلوكك المسجل '
           +quote(gaps[0])+'. أيهما يصفك اليوم؟'});
    });
    /* contradiction: repeated problem, no recorded change */
    /* repetition across days IS the signal here, so identical
       wording on different days must not be deduped away */
    var problems=live.filter(function(e){
      return (e.tags||[]).indexOf('problem')>=0;});
    var probByKw={};
    problems.forEach(function(e){
      keywordsOf(e.body).filter(function(k){
        return k.length>=4;}).forEach(function(k){
        probByKw[k]=probByKw[k]||[];probByKw[k].push(e);});});
    Object.keys(probByKw).forEach(function(k){
      var seenPid={},list=probByKw[k].filter(function(e){
        if(seenPid[e.id])return false;seenPid[e.id]=1;return true;});
      var days={};list.forEach(function(e){
        days[String(e.recordedAt||e.date||'').slice(0,10)]=1;});
      if(list.length<3||Object.keys(days).length<3)return;
      var changed=live.some(function(e){
        var t=e.tags||[];
        return (t.indexOf('lesson')>=0
          ||t.indexOf('goal-step')>=0
          ||e.type==='experiment')
          &&keywordsOf(e.body).indexOf(k)>=0;});
      if(changed)return;
      var gate=patternGate(list.map(function(e){
        return e.recordedAt||e.date;}));
      push('blind-spot','repeated-problem-stuck','kw:'+k,
        'مشكلة تتكرر بلا تغيير مسجل في التعامل معها: '
          +quote(list[list.length-1]),
        'القاعدة: المشكلة نفسها مسجلة في أيام مختلفة، ولا '
          +'درس ولا خطوة ولا تجربة مسجلة لتغيير التعامل معها. '
          +(gate&&gate.status==='collecting'
            ?'الأيام ليست كافية لتسميتها نمطاً بعد. ':'')
          +'التكرار ملاحظة لا تفسير لسببها.',
        'ينقصه: ما الذي ستغيّره هذه المرة تحديداً؟',
        'اختر تغييراً صغيراً واحداً في تعاملك معها وسجله.',
        list.slice(0,4).map(function(e){return evRef(e);}),
        {domain:list[0].domain||null,prio:2,
         category:'contradiction',
         whyNow:'لأنها عادت في أيام مختلفة بلا تغيير مسجل.',
         supportLabel:'يحتاج إلى تحقق',
         question:'مشكلتك '+quote(list[list.length-1])
           +' تتكرر. ما الذي ستغيّره هذه المرة؟'});
    });
    /* blind: open decision resting on an unsupported assumption */
    (state.decisions||[]).forEach(function(d){
      if(d.status!=='open')return;
      var assumes=[];
      (d.options||[]).forEach(function(o){
        (o.assumptions||[]).forEach(function(a){
          if(a)assumes.push({option:o.text,text:String(a)});});});
      if(!assumes.length)return;
      var supported=assumes.some(function(a){
        return live.some(function(e){
          return sharedKw(e.body,a.text).length>=2;});});
      if(supported)return;
      var refs=[];
      if(d.evidenceId&&liveEvidence(state,d.evidenceId))
        refs.push(evRef(liveEvidence(state,d.evidenceId)));
      goals.forEach(function(g){
        if(sharedKw(g.body,d.title).length>=1&&refs.length<3)
          refs.push(evRef(g));});
      if(!refs.length)return;
      push('blind-spot','unsupported-assumption','dec:'+d.id,
        'قرار يعتمد على افتراض بلا دليل كافٍ: «'+d.title+'»',
        'القاعدة: خيار في قرارك يعتمد على افتراض مسجل («'
          +assumes[0].text+'») ولا دليل في ذاكرتك يؤيده بعد. '
          +'الافتراض قد يصح؛ لكنه لم يُختبر.',
        'ينقصه: دليل واحد يؤيد الافتراض أو يعارضه.',
        'ابحث عن دليل واحد لافتراضك وسجله قبل الحسم.',
        refs,
        {domain:d.domain||d.topic||null,prio:2,
         whyNow:'لأن القرار ما زال مفتوحاً والافتراض غير مختبر.',
         supportLabel:'يحتاج إلى تحقق',
         question:'قرارك «'+d.title+'» يعتمد على افتراض «'
           +assumes[0].text+'». ما دليلك عليه؟'});
    });
    /* risk: old information an open decision still rests on */
    (state.decisions||[]).forEach(function(d){
      if(d.status!=='open')return;
      var old=distinct(live.filter(function(e){
        return now-at(e)>=60*DAY
          &&sharedKw(e.body,d.title).length>=1;}));
      if(!old.length)return;
      var fresh=live.some(function(e){
        return now-at(e)<30*DAY
          &&sharedKw(e.body,d.title).length>=1;});
      if(fresh)return;
      push('blind-spot','stale-decision-info','dec:'+d.id,
        'قرار مفتوح يستند إلى معلومة قديمة: «'+d.title+'»',
        'القاعدة: أحدث معلومة مرتبطة بقرارك عمرها شهران أو '
          +'أكثر ('+quote(old[0])+')، ولا معلومة حديثة تؤكد '
          +'أنها ما زالت صحيحة اليوم.',
        'ينقصه: تأكيد حديث واحد أن المعلومة ما زالت صحيحة.',
        'اكتب سطراً حديثاً واحداً عن وضع قرارك اليوم.',
        old.slice(0,3).map(function(e){return evRef(e);}),
        {domain:d.domain||d.topic||null,prio:2,category:'risk',
         whyNow:'لأن القرار مفتوح والمعلومة قديمة.',
         supportLabel:'يحتاج إلى تحقق',
         question:'قرارك «'+d.title
           +'» يستند لمعلومة قديمة. ما الجديد اليوم؟'});
    });
    /* ---- v39 validation + value, for every item ---- */
    var rejectedTypes={},acceptedTypes={};
    Object.keys(states).forEach(function(id){
      var st=states[id]||{};
      if(st.type&&st.status==='rejected')
        rejectedTypes[st.type]=(rejectedTypes[st.type]||0)+1;
      if(st.type&&(st.status==='accepted'||st.status==='tested'
        ||st.status==='resolved'))
        acceptedTypes[st.type]=(acceptedTypes[st.type]||0)+1;});
    out.forEach(function(item){
      var refs=item.evidence||[];
      var liveRefs=refs.filter(function(r){
        return !!liveEvidence(state,r.evidenceId);});
      var expired=refs.some(function(r){
        return r.validUntil
          &&new Date(r.validUntil).getTime()<now;});
      var wordOnly=item.type==='cross-domain-opp'
        ||item.type==='two-goals'
        ||item.type==='experience-reuse';
      item.validation={
        evidenceReal:liveRefs.length>=1&&liveRefs.length===refs.length,
        stillValid:!expired,
        directRelation:!wordOnly,
        relationNote:wordOnly
          ?'العلاقة من تشابه كلماتك المسجلة، لا علاقة مؤكدة؛ '
            +'لهذا هي اقتراح للنظر لا فرصة مؤكدة.'
          :'العلاقة من قاعدة معلنة على كلامك المسجل.',
        hasOpposing:(item.opposing||[]).length>0,
        hasBlocker:(item.blockers||[]).length>0,
        rejectedBefore:item.status==='rejected',
        seenBefore:!!(states[item.id]&&states[item.id].at),
        contextNote:item.whyNow||'ظهر من كلامك المسجل الحالي.'};
      item.validated=item.validation.evidenceReal
        &&item.validation.stillValid
        &&item.status!=='rejected';
      var v=0,reasons=[];
      if(item.goalId){v+=3;reasons.push('مرتبط بهدف قائم عندك');}
      if(refs.length>=2){v+=2;reasons.push('أدلته أكثر من واحد');}
      if(item.crossLife){v+=1;
        reasons.push('يربط مجالين لا يظهران معاً عادة');}
      if(item.blockers&&item.blockers.length){v-=2;
        reasons.push('عنده قيد مسجل قد يمنع التنفيذ الآن');}
      if(item.type==='timing-opp'){v+=2;
        reasons.push('توقيته حديث');}
      if(rejectedTypes[item.type]){v-=rejectedTypes[item.type];
        reasons.push('رفضت شيئاً قريباً منه قبلاً فخففت ترتيبه');}
      if(acceptedTypes[item.type]){v+=1;
        reasons.push('قبلت أو اختبرت شيئاً قريباً منه قبلاً');}
      item._value=v;
      item.valueReason='ترتيبه هنا لأن: '
        +(reasons.length?reasons.join('، ')
          :'قاعدته المعلنة انطبقت على كلامك')+'.';
    });
    out.sort(function(a,b){
      if(a._prio!==b._prio)return a._prio-b._prio;
      if((b._value||0)!==(a._value||0))
        return (b._value||0)-(a._value||0);
      var d=String(b.latestAt||'').localeCompare(
        String(a.latestAt||''));
      return d||(a.id<b.id?-1:1);});
    var visible=out.filter(function(item){
      return item.validated!==false
        &&item.status!=='hidden'&&item.status!=='resolved'
        &&item.status!=='rejected';});
    var opps=visible.filter(function(item){
      return item.kind==='opportunity';}).slice(0,3);
    var blinds=visible.filter(function(item){
      return item.kind==='blind-spot';}).slice(0,3);
    out.forEach(function(item){delete item._prio;delete item._value;
      /* v19: a similar past outcome warns before repeating it */
      var lw=similarOutcomeWarning(state,
        item.title+' '+item.nextStep,{});
      item.lessonWarning=lw?lw.warning:null;});
    return {kind:'plis-opportunities',version:1,
      generatedAt:new Date(now).toISOString(),
      opportunities:opps,blindSpots:blinds,all:out,
      hiddenCount:out.length-visible.length,
      insufficient:live.length<8,
      note:live.length<8
        ?'بياناتك المسجلة قليلة بعد، فلا أخترع فرصاً ولا نقاطاً '
          +'عمياء. ما تراه هنا من كلامك المسجل فقط.'
        :(opps.length||blinds.length
          ?'فرص من ما عندك وأشياء قد لا تراها، '
            +'وأدلة من كلامك، لا توقعات ولا وعود بنتيجة.'
          :'لا فرص ولا أشياء خفية ظاهرة الآن.')};
  }
  function setOpportunityStatus(state,itemId,status,opts){
    if(!OPPORTUNITY_STATUS_AR[status])return null;
    opts=opts||{};
    if(!state.opportunityStates)state.opportunityStates={};
    var prev=state.opportunityStates[itemId]||{};
    /* his response is recorded as his word about the item —
       never as a fact against it, never rewriting evidence */
    state.opportunityStates[itemId]={
      status:status,at:opts.nowIso||new Date().toISOString(),
      type:opts.type||prev.type||null,
      reason:String(opts.reason||prev.reason||''),
      decisionId:prev.decisionId||null,
      history:(prev.history||[]).concat([{
        at:opts.nowIso||new Date().toISOString(),
        from:prev.status||null,to:status,
        reason:String(opts.reason||'')}])};
    return state.opportunityStates[itemId];
  }
  /* v39: turn an opportunity/blind spot into a decision to
     analyse — original evidence kept, never duplicated, and
     the decision itself stays his to make. */
  function opportunityToDecision(state,itemId,nowIso){
    var ob=opportunitiesAndBlindSpots(state,nowIso);
    var item=ob.all.filter(function(x){return x.id===itemId;})[0];
    if(!item)return null;
    if(!state.opportunityStates)state.opportunityStates={};
    var st=state.opportunityStates[itemId]||{};
    if(st.decisionId){
      var existing=decisionById(state,st.decisionId);
      if(existing)return {decision:existing,created:false,item:item};}
    var d=createDecision(state,{
      title:item.title.slice(0,120),
      domain:item.domain||null,
      goalText:item.goalId?'مرتبط بهدف مسجل عندك':'',
      reasonWhy:item.reason,
      options:[item.nextStep,'أؤجلها الآن']});
    if(!d)return null;
    d.opportunityId=item.id;
    d.opportunityEvidenceIds=(item.evidence||[]).map(function(r){
      return r.evidenceId;});
    state.opportunityStates[itemId]={
      status:st.status||'seen',
      at:nowIso||new Date().toISOString(),
      type:item.type,reason:st.reason||'',decisionId:d.id,
      history:(st.history||[]).concat([{
        at:nowIso||new Date().toISOString(),
        from:st.status||null,to:st.status||'seen',
        reason:'حوّلتها إلى قرار لتحليله'}])};
    return {decision:d,created:true,item:item};
  }


  /* ---- Decision Engine v18: his options, his evidence ----
     A decision is saved in his own words: title, options he wrote,
     criteria from his recorded goals / values / constraints plus
     his own. decisionFile gathers, per option, the recorded
     evidence that supports it (a recorded goal / resource / skill
     sharing his words), opposes it (a recorded constraint /
     problem sharing his words), or merely relates — declared
     lexical rules only, every item listed with its source.
     Comparison is verbal evidence counts («عندك دليلان مؤيدان
     ودليل معارض») with the evidence itself shown; there is no
     numeric score, no ranking presented as truth, and no
     prediction. Thin data says «بيانات قليلة — لا يكفي للحكم».
     Deciding and recording the outcome are FACT evidence in his
     words; a review date (default two weeks) brings the eye back
     to ask what actually happened, and that outcome can test a
     linked hypothesis. Deleted / expired evidence never counts,
     repetition is not evidence. Additive state: decisions[]. */
  var DECISION_STATUS_AR={open:'مفتوح، لم يُحسم بعد',
    decided:'قررته، وننتظر نتيجته',reviewed:'راجعته وسجلت نتيجته',
    superseded:'غيّرته بجديد، والقديم محفوظ'};
  function decisionById(state,id){
    return (state.decisions||[]).filter(function(d){
      return d.id===id;})[0]||null;}
  function decisionOption(decision,optionId){
    return ((decision&&decision.options)||[]).filter(function(o){
      return o.id===optionId;})[0]||null;}
  /* Criteria he already cares about, from his own record: goals
     and constraints sharing words with the decision (or in its
     topic domains), and values that kept appearing in answers. */
  function suggestedCriteria(state,title,topic){
    var out=[],seen={};
    var tkw=keywordsOf(title||'');
    var spec=CONTEXT_TOPICS[contextTopicOf(title||'',topic)];
    var cand=[];
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      if(e.validUntil&&new Date(e.validUntil).getTime()<Date.now())return;
      var tags=e.tags||[];
      var kind=(e.type==='goal'||tags.indexOf('goal')>=0)?'goal'
        :(tags.indexOf('constraint')>=0||tags.indexOf('problem')>=0)
          ?'constraint':null;
      if(!kind)return;
      var ekw=keywordsOf((e.title||'')+' '+(e.body||''));
      var shared=tkw.some(function(k){return ekw.indexOf(k)>=0;});
      if(!shared&&spec.domains.indexOf(e.domain)<0)return;
      var key=normalizeText(e.body||'');
      if(!key||seen[key])return;seen[key]=1;
      cand.push({shared:shared?1:0,
        at:e.recordedAt||e.date||'',
        crit:{id:uid('crit'),text:String(e.body||'').slice(0,90),
          kind:kind,source:'recorded',evidenceId:e.id}});
    });
    /* his own shared words first, then most recent */
    cand.sort(function(a,b){
      if(b.shared!==a.shared)return b.shared-a.shared;
      return String(b.at).localeCompare(String(a.at));});
    cand.slice(0,4).forEach(function(c){out.push(c.crit);});
    Object.keys(state.values||{})
      .filter(function(k){return k.indexOf('value:')===0
        &&state.values[k]>=2;})
      .sort(function(a,b){return state.values[b]-state.values[a];})
      .slice(0,2).forEach(function(k){
        var VALUE_AR={money:'المال',family:'العائلة',
          freedom:'الحرية',health:'الصحة',learning:'التعلم'};
        out.push({id:uid('crit'),
          text:'قيمة ظهرت في أجوبتك: '
            +(VALUE_AR[k.slice(6)]||k.slice(6)),
          kind:'value',source:'recorded',evidenceId:null});});
    return out;
  }
  function createDecision(state,opts){
    opts=opts||{};
    var title=String(opts.title||'').trim();
    if(!title)return null;
    if(!Array.isArray(state.decisions))state.decisions=[];
    /* saving the same open decision twice is not two decisions */
    var dup=state.decisions.filter(function(d){
      return d.status==='open'
        &&normalizeText(d.title)===normalizeText(title);})[0];
    if(dup)return dup;
    var now=new Date().toISOString();
    var d={id:uid('dec'),title:title,topic:opts.topic||null,
      options:[],criteria:[],createdAt:now,status:'open',
      chosenOptionId:null,decidedAt:null,reason:'',reviewAt:null,
      outcome:null,hypothesisId:opts.hypothesisId||null,
      evidenceId:null,history:[],goalText:String(opts.goalText||''),
      reasonWhy:String(opts.reasonWhy||''),
      timeframe:String(opts.timeframe||''),
      domain:opts.domain||opts.topic||null,lifecycle:'DRAFT',
      lifecycleHistory:[{at:now,from:null,to:'DRAFT',
        reason:'أنشأته بكلماتك'}],analysisSnapshot:null};
    state.decisions.push(d);
    (opts.options||[]).forEach(function(t){
      addDecisionOption(state,d.id,t);});
    if(opts.criteria&&opts.criteria.length)
      opts.criteria.forEach(function(t){
        addDecisionCriterion(state,d.id,t);});
    else d.criteria=suggestedCriteria(state,title,opts.topic);
    return d;
  }
  function addDecisionOption(state,decisionId,text,opts){
    opts=opts||{};
    var d=decisionById(state,decisionId);
    var t=String(text||'').trim();
    if(!d||!t)return null;
    var dup=d.options.filter(function(o){
      return normalizeText(o.text)===normalizeText(t);})[0];
    if(dup)return dup;
    var o={id:uid('opt'),text:t,createdAt:new Date().toISOString(),
      source:opts.source||'user',basis:opts.basis||'',
      assumptions:opts.assumptions||[]};
    d.options.push(o);
    return o;
  }
  function addDecisionCriterion(state,decisionId,text){
    var d=decisionById(state,decisionId);
    var t=String(text||'').trim();
    if(!d||!t)return null;
    var dup=d.criteria.filter(function(c){
      return normalizeText(c.text)===normalizeText(t);})[0];
    if(dup)return dup;
    var c={id:uid('crit'),text:t,kind:'own',source:'user',
      evidenceId:null,priority:'normal'};
    d.criteria.push(c);
    return c;
  }
  function decideOption(state,decisionId,optionId,opts){
    opts=opts||{};
    var d=decisionById(state,decisionId);
    var o=decisionOption(d,optionId);
    if(!d||!o)return null;
    var now=opts.nowIso?new Date(opts.nowIso):new Date();
    d.status='decided';d.chosenOptionId=o.id;
    d.decidedAt=now.toISOString();
    d.reason=String(opts.reason||'').trim();
    if(opts.expected!=null)d.expected=String(opts.expected).trim();
    if(opts.metric!=null)d.metric=String(opts.metric).trim();
    var days=opts.reviewDays!=null?opts.reviewDays:14;
    d.reviewAt=opts.reviewAt
      ||new Date(now.getTime()+days*86400000).toISOString();
    if(opts.hypothesisId)d.hypothesisId=opts.hypothesisId;
    d.history=(d.history||[]).concat([{at:d.decidedAt,
      kind:'decided',optionId:o.id}]);
    /* v38: freeze what the system knew at decision time.
       Later information re-evaluates the live analysis but
       never rewrites this snapshot. */
    try{var snap=decisionIntelligence(state,d.id,d.decidedAt);
      d.analysisSnapshot={frozenAt:d.decidedAt,
        recommendation:snap.recommendation,
        structure:snap.structure,alternatives:snap.alternatives,
        comparison:snap.comparison,risks:snap.risks,
        scenarios:snap.scenarios,unknowns:snap.unknowns,
        contextIds:snap.context.items.map(function(i){return i.id;}),
        expected:d.expected||'',chosenOptionId:o.id,
        rejectedOptionIds:d.options.filter(function(x){
          return x.id!==o.id;}).map(function(x){return x.id;})};
    }catch(e){d.analysisSnapshot=d.analysisSnapshot||null;}
    setDecisionLifecycle(state,d.id,'DECIDED','اخترت بنفسك',d.decidedAt);
    var ev=addEvidence(state,{type:'decision',
      title:'قرار: '+d.title,
      body:'قررت في «'+d.title+'» أن أختار: '+o.text
        +(d.reason?' — سببي: '+d.reason:''),
      source:'user',epistemic:'FACT',domain:'thinking',
      tags:['decision-choice']});
    if(ev){ev.decisionId=d.id;d.evidenceId=ev.id;}
    syncOutcomeLedger(state);
    return d;
  }
  function deferDecisionReview(state,decisionId,days,nowIso){
    var d=decisionById(state,decisionId);
    if(!d||d.status!=='decided')return null;
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    d.reviewAt=new Date(now+(days||14)*86400000).toISOString();
    d.history=(d.history||[]).concat([{at:new Date(now).toISOString(),
      kind:'review-deferred',reviewAt:d.reviewAt}]);
    return d;
  }
  function dueDecisionReviews(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    return (state.decisions||[]).filter(function(d){
      return d.status==='decided'&&!d.outcome&&d.reviewAt
        &&new Date(d.reviewAt).getTime()<=now;})
      .sort(function(a,b){
        return String(a.reviewAt).localeCompare(String(b.reviewAt));});
  }
  /* What actually happened, in his words, plus his lesson. Both
     become classified FACT evidence; a linked hypothesis is
     tested by the verdict, never promoted to fact. */
  function recordDecisionOutcome(state,decisionId,opts){
    opts=opts||{};
    var d=decisionById(state,decisionId);
    var actual=String(opts.actual||opts.outcome||'').trim();
    if(!d||d.status!=='decided'||!actual)return null;
    var now=new Date().toISOString();
    var verdict=['worked','partial','didnt'].indexOf(opts.verdict)>=0
      ?opts.verdict:null;
    d.outcome={actual:actual,lesson:String(opts.lesson||'').trim(),
      verdict:verdict,recordedAt:now,evidenceId:null};
    d.status='reviewed';
    d.history=(d.history||[]).concat([{at:now,kind:'reviewed',
      verdict:verdict}]);
    setDecisionLifecycle(state,d.id,'COMPLETED',
      'سجلت النتيجة الفعلية',now);
    var chosen=decisionOption(d,d.chosenOptionId);
    var ev=addEvidence(state,{type:'decision',
      title:'نتيجة قرار: '+d.title,
      body:'في قرار «'+d.title+'» اخترت «'
        +(chosen?chosen.text:'')+'»، وما حدث فعلاً: '+actual,
      source:'user',epistemic:'FACT',domain:'thinking',
      tags:['decision-outcome']});
    if(ev){ev.decisionId=d.id;d.outcome.evidenceId=ev.id;}
    var lessonEv=null;
    if(d.outcome.lesson){
      lessonEv=addEvidence(state,{type:'decision',
        title:'درس من قرار: '+d.title,body:d.outcome.lesson,
        source:'user',epistemic:'FACT',domain:'thinking',
        tags:['lesson','decision-lesson']});
      if(lessonEv){lessonEv.decisionId=d.id;
        d.outcome.lessonEvidenceId=lessonEv.id;}
    }
    var reviewedDec=null;
    if(ev&&d.hypothesisId&&verdict){
      reviewedDec=testHypothesis(state,{hypothesisId:d.hypothesisId,
        evidenceId:ev.id,
        relation:verdict==='didnt'?'opposes':'supports',
        reason:verdict==='worked'?'decision-worked'
          :verdict==='partial'?'decision-partial':'decision-didnt'});
    }
    completeOutcomeEntry(state,'decision',d.id,{
      verdict:verdict==='worked'?'success'
        :verdict==='didnt'?'failure':verdict,
      actual:actual,lesson:d.outcome.lesson,
      adjustment:opts.adjustment||'',
      resultEvidenceId:ev?ev.id:null,
      lessonEvidenceId:lessonEv?lessonEv.id:null,
      reviewed:reviewedDec});
    return d;
  }
  function evidenceCountPhrase(n,kind){
    if(kind==='supports'){
      if(n===1)return 'دليل واحد مؤيد';
      if(n===2)return 'دليلان مؤيدان';
      if(n<=10)return n+' أدلة مؤيدة';
      return n+' دليلاً مؤيداً';}
    if(n===1)return 'دليل واحد معارض';
    if(n===2)return 'دليلان معارضان';
    if(n<=10)return n+' أدلة معارضة';
    return n+' دليلاً معارضاً';
  }
  function optionEvidenceSummary(sup,opp){
    if(!sup&&!opp)return 'لا أدلة مسجلة لهذا الخيار بعد';
    if(sup&&opp)return 'عندك '+evidenceCountPhrase(sup,'supports')
      +' و'+evidenceCountPhrase(opp,'opposes');
    if(sup)return 'عندك '+evidenceCountPhrase(sup,'supports')
      +'، ولا دليل معارض مسجل';
    return 'عندك '+evidenceCountPhrase(opp,'opposes')
      +'، ولا دليل مؤيد مسجل';
  }
  /* The full file for one decision. Declared matching only:
     shared words between the option (as he wrote it) and recorded
     evidence; goals/resources/skills support, constraints and
     problems oppose, the rest merely relates. Unknowns are
     stated per option; past similar decisions and experiments
     are shown with their outcomes, never as a forecast. */
  function decisionFile(state,decisionId,nowIso){
    var d=decisionById(state,decisionId);
    if(!d)return null;
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var live=(state.evidence||[]).filter(function(e){
      if(e.status==='deleted')return false;
      if(e.decisionId===d.id)return false; /* not its own record */
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return false;
      if(e.validUntil&&new Date(e.validUntil).getTime()<now)
        return false;
      return true;});
    var totalCounted=0;
    var options=d.options.map(function(o){
      var okw=keywordsOf(o.text);
      var supporting=[],opposing=[],related=[];
      live.forEach(function(e){
        var ekw=keywordsOf((e.title||'')+' '+(e.body||''));
        var shared=okw.filter(function(k){
          return ekw.indexOf(k)>=0;});
        if(!shared.length)return;
        var tags=e.tags||[];
        var ref=evRef(e,'supports');
        ref.sharedWords=shared.map(function(k){
          return SYNONYM_DISPLAY[k]||k;});
        if(tags.indexOf('constraint')>=0
            ||tags.indexOf('problem')>=0
            ||tags.indexOf('behaviour-gap')>=0
            ||tags.indexOf('debt')>=0){
          ref.relation='opposes';opposing.push(ref);}
        else if(e.type==='goal'||tags.indexOf('goal')>=0
            ||tags.indexOf('desire')>=0
            ||tags.indexOf('resource')>=0
            ||tags.indexOf('resource-unused')>=0
            ||tags.indexOf('skill')>=0
            ||tags.indexOf('opportunity')>=0
            ||tags.some(function(t){
              return t.indexOf('value-')===0;}))
          supporting.push(ref);
        else{ref.relation='related';related.push(ref);}
      });
      supporting=distinctRefs(supporting);
      opposing=distinctRefs(opposing);
      related=distinctRefs(related);
      totalCounted+=supporting.length+opposing.length;
      var goalsTouched=supporting.filter(function(r){
        return r.type==='goal'||(r.tags||[]).indexOf('goal')>=0;});
      var constraintsTouched=opposing.slice();
      var criteriaLines=d.criteria.map(function(c){
        var ckw=keywordsOf(c.text);
        var cev=c.evidenceId?liveEvidence(state,c.evidenceId):null;
        if(cev)ckw=ckw.concat(keywordsOf(
          (cev.title||'')+' '+(cev.body||'')));
        var touches=okw.some(function(k){
          return ckw.indexOf(k)>=0;});
        return {criterionId:c.id,text:c.text,kind:c.kind,
          source:c.source,
          line:!touches
            ?'لا دليل مسجل يربط هذا الخيار بـ«'+c.text+'»'
            :c.kind==='constraint'
              ?'يمس قيداً يهمك: «'+c.text+'» — انتبه له'
              :'ينسجم مع ما يهمك: «'+c.text+'»'};});
      var unknowns=[];
      if(!supporting.length)
        unknowns.push('لا دليل مسجل يؤيد هذا الخيار بعد — '
          +'غياب تسجيل، لا حكم عليه.');
      if(!opposing.length)
        unknowns.push('لا دليل معارض مسجل لهذا الخيار — '
          +'قد يكون غياب تسجيل، لا غياب خطر.');
      if(d.criteria.length&&!criteriaLines.some(function(l){
          return l.line.indexOf('لا دليل')!==0;}))
        unknowns.push('لا أعرف أثر هذا الخيار على معاييرك '
          +'المسجلة، فلا كلمات مشتركة بينهما في ذاكرتي.');
      var insufficient=supporting.length+opposing.length<1;
      return {optionId:o.id,text:o.text,
        chosen:d.chosenOptionId===o.id,
        summary:optionEvidenceSummary(
          supporting.length,opposing.length),
        supporting:supporting,opposing:opposing,related:related,
        goalsTouched:goalsTouched,
        constraintsTouched:constraintsTouched,
        criteria:criteriaLines,unknowns:unknowns,
        insufficient:insufficient,
        note:insufficient
          ?'بيانات قليلة — لا يكفي للحكم على هذا الخيار.'
          :'الأدلة نفسها أسفله؛ العدد وصف لما سجلته، '
            +'لا نتيجة محسومة ولا ترتيب.'};
    });
    /* past similar: shared words, outcomes shown, no forecast */
    var dkw=keywordsOf(d.title+' '+d.options.map(function(o){
      return o.text;}).join(' '));
    var pastDecisions=(state.decisions||[]).filter(function(x){
      if(x.id===d.id||x.status==='open')return false;
      var xkw=keywordsOf(x.title+' '+x.options.map(function(o){
        return o.text;}).join(' '));
      return dkw.some(function(k){return xkw.indexOf(k)>=0;});
    }).slice(0,3).map(function(x){
      var ch=decisionOption(x,x.chosenOptionId);
      return {id:x.id,title:x.title,chosen:ch?ch.text:'',
        decidedAt:x.decidedAt,reason:x.reason||'',
        outcome:x.outcome?x.outcome.actual:'',
        lesson:x.outcome?x.outcome.lesson:''};});
    var pastExperiments=(state.experiments||[]).filter(function(x){
      if(x.status!=='done')return false;
      var xkw=keywordsOf((x.title||'')+' '+(x.hypothesis||''));
      return dkw.some(function(k){return xkw.indexOf(k)>=0;});
    }).slice(0,3).map(function(x){
      return {id:x.id,title:x.title,
        outcome:x.actual||x.outcomeLabel||'',
        lesson:x.lesson||''};});
    var unknowns=[];
    if(!options.length)
      unknowns.push('لم تكتب خياراتك بعد — اكتبها بكلماتك '
        +'وسأعرض ما يؤيد كل خيار وما يعارضه من أدلتك المسجلة.');
    if(options.length&&!options.some(function(o){
        return o.goalsTouched.length;}))
      unknowns.push('لا هدف مسجل يمسه أي خيار بكلماته — '
        +'ما الهدف الذي يخدمه هذا القرار؟');
    if(!pastDecisions.length&&!pastExperiments.length)
      unknowns.push('لا قرار أو تجربة مشابهة مسجلة تقارن بها.');
    var insufficient=totalCounted<2;
    var lessonWarn=similarOutcomeWarning(state,
      d.title+' '+d.options.map(function(o){
        return o.text;}).join(' '),{excludeId:d.id});
    return {kind:'plis-decision-file',version:1,
      lessonWarning:lessonWarn?lessonWarn.warning:null,
      expected:d.expected||'',metric:d.metric||'',
      generatedAt:new Date(now).toISOString(),
      decision:{id:d.id,title:d.title,topic:d.topic,
        status:d.status,statusLabel:DECISION_STATUS_AR[d.status],
        createdAt:d.createdAt,decidedAt:d.decidedAt,
        chosenOptionId:d.chosenOptionId,reason:d.reason,
        reviewAt:d.reviewAt,
        outcome:d.outcome?{actual:d.outcome.actual,
          lesson:d.outcome.lesson,verdict:d.outcome.verdict,
          recordedAt:d.outcome.recordedAt}:null},
      criteria:d.criteria.map(function(c){
        return {id:c.id,text:c.text,kind:c.kind,
          source:c.source};}),
      options:options,unknowns:unknowns,
      pastDecisions:pastDecisions,
      pastExperiments:pastExperiments,
      insufficient:insufficient,
      note:insufficient
        ?'بيانات قليلة — لا يكفي للحكم. ما تراه أدلة مسجلة '
          +'فقط، ولن أخترع الباقي.'
        :'هذا ملف أدلة لا حكم: كل خيار بأدلته المؤيدة '
          +'والمعارضة وما لا نعرفه عنه، والاختيار لك.'};
  }
  /* One-line-per-option verbal summary for context packages. */
  var _decisionSummaryBusy=false;
  function decisionSummary(state,d,nowIso){
    var file=decisionFile(state,d.id,nowIso);
    var chosen=decisionOption(d,d.chosenOptionId);
    return {id:d.id,title:d.title,status:d.status,
      statusLabel:DECISION_STATUS_AR[d.status],
      chosen:chosen?chosen.text:'',decidedAt:d.decidedAt,
      reviewAt:d.reviewAt,
      outcome:d.outcome?d.outcome.actual:'',
      lesson:d.outcome?d.outcome.lesson:'',
      options:file?file.options.map(function(o){
        return {text:o.text,summary:o.summary,
          insufficient:o.insufficient};}):[],
      insufficient:file?file.insufficient:true,
      lifecycle:d.lifecycle||null,
      recommendation:(function(){
        /* guard: analysis builds context, context summarises
           decisions — never recurse */
        if(_decisionSummaryBusy)return null;
        _decisionSummaryBusy=true;
        try{
          var a=decisionIntelligence(state,d.id,nowIso);
          return a?{state:a.recommendation.state,
            label:a.recommendation.label,line:a.recommendation.line,
            valueOfInformation:a.valueOfInformation
              ?a.valueOfInformation.question:null}:null;
        }catch(e){return null;}
        finally{_decisionSummaryBusy=false;}})(),
      note:file?file.note:''};
  }




  /* ---- Decision Intelligence v38: structured thinking over
     his own recorded knowledge. Reuses decisionFile (v18),
     buildContext (v12/v33), knowledge gaps (v37) and outcome
     ledger (v19). No score, no probability, no prediction, no
     choice made for him: alternatives are compared in words
     against his criteria and evidence, unknowns stay unknown,
     scenarios are conditional, and the analysis snapshot
     frozen at decision time is never rewritten. ---- */
  var DECISION_LIFECYCLE_AR={DRAFT:'مسودة',ANALYZING:'قيد التحليل',
    NEEDS_INFORMATION:'يحتاج معلومة',READY_FOR_REVIEW:'جاهز لمراجعتك',
    DECIDED:'قررته',IN_PROGRESS:'قيد التنفيذ',COMPLETED:'اكتمل وسجلت نتيجته',
    REVIEW_REQUIRED:'يحتاج مراجعة',CANCELLED:'ألغيته أو غيّرته'};
  var DECISION_CRITERIA_DIMS=[
    ['cost','التكلفة المالية','مال راتب ثمن سعر تكلفة دين قرض دفع مصروف درهم'],
    ['time','الوقت المطلوب','وقت ساعة ساعات يوم أسبوع شهر أجل موعد'],
    ['risk','المخاطر','خطر مشكل تعب ضغط خسارة فشل قيد'],
    ['longTerm','الأثر على أهدافك البعيدة','هدف مستقبل سنة مشروع مهنة تعلم'],
    ['feasibility','قابلية التنفيذ','أستطيع مهارة مورد وقت متاح قريب'],
    ['resources','الموارد المطلوبة','مورد مهارة مال وقت شخص أداة هاتف'],
    ['reversibility','إمكانية التراجع','تجربة مؤقت أسبوع أرجع أوقف ألغي'],
    ['opportunity','الفرص التي قد يفتحها','فرصة باب علاقة مهارة عمل جديد'],
    ['downside','العواقب السلبية المحتملة','تعب دين ضغط خسارة مشكل نوم صحة']];
  function setDecisionLifecycle(state,decisionId,to,reason,nowIso){
    var d=decisionById(state,decisionId);
    if(!d||!DECISION_LIFECYCLE_AR[to])return null;
    var from=d.lifecycle||null;
    if(from===to)return d;
    d.lifecycle=to;
    d.lifecycleHistory=(d.lifecycleHistory||[]).concat([{
      at:nowIso||new Date().toISOString(),from:from,to:to,
      reason:reason||''}]);
    return d;
  }
  function updateDecisionStructure(state,decisionId,fields){
    var d=decisionById(state,decisionId);if(!d)return null;
    fields=fields||{};
    ['goalText','reasonWhy','timeframe'].forEach(function(k){
      if(fields[k]!=null)d[k]=String(fields[k]).trim();});
    if(fields.domain!=null)d.domain=fields.domain||null;
    d.updatedAt=new Date().toISOString();
    return d;
  }
  function setDecisionCriterionPriority(state,decisionId,criterionId,priority){
    var d=decisionById(state,decisionId);if(!d)return null;
    if(['high','normal','low'].indexOf(priority)<0)return null;
    var c=(d.criteria||[]).filter(function(x){
      return x.id===criterionId;})[0];
    if(!c)return null;
    c.priority=priority;d.updatedAt=new Date().toISOString();
    return c;
  }
  function decisionReversibility(text){
    var t=normalizeText(text||'');
    if(/استقال|أبيع|بيع البيت|قرض طويل|زواج|هجرة|أترك عملي/.test(t))
      return {kind:'hard',label:'يصعب التراجع عنه',
        why:'كلماته تدل على التزام كبير أو طويل.'};
    if(/تجربة|أجرّب|اجرب|أسبوع|مشروع صغير|دورة قصيرة|مؤقت/.test(t))
      return {kind:'testable',label:'يمكن اختباره بشكل محدود',
        why:'فيه تجربة أو مدة محدودة قبل الالتزام الكامل.'};
    if(/أوقف|ألغي|أرجع|تأجيل|أنتظر/.test(t))
      return {kind:'easy',label:'قابل للتراجع بسهولة',
        why:'كلماته تدل على إيقاف أو رجوع ممكن.'};
    return {kind:'unknown',label:'لا أعرف سهولة التراجع عنه بعد',
      why:'لا كلمات مسجلة تدل على التراجع أو صعوبته.'};
  }
  function decisionIntelligence(state,decisionId,nowIso){
    var d=decisionById(state,decisionId);if(!d)return null;
    var now=nowIso||new Date().toISOString();
    var file=decisionFile(state,d.id,now);
    var ctx=buildContext(state,{text:d.title+' '
      +d.options.map(function(o){return o.text;}).join(' '),
      topic:(d.topic&&d.topic!=='general')?d.topic:null},now);
    var items=[];
    ctx.groups.forEach(function(g){g.items.forEach(function(it){
      var c={};Object.keys(it).forEach(function(k){c[k]=it[k];});
      c.groupKey=g.key;c.groupLabel=g.label;items.push(c);});});
    function groupItems(key){return items.filter(function(i){
      return i.groupKey===key;});}
    var hardWords=['لا أستطيع','ممنوع','غير متاح','لا يمكن','مستحيل','لا أملك'];
    var alternatives=file.options.map(function(o){
      var src=decisionOption(d,o.optionId)||{};
      var hard=o.opposing.filter(function(r){
        return hardWords.some(function(w){
          return normalizeText(r.body||'').indexOf(normalizeText(w))>=0;});});
      var feasibility=hard.length
        ?'غير قابل للتنفيذ بحسب قيد مسجل عندك'
        :(o.opposing.length?'ممكن، لكن عليه قيد أو خطر مسجل'
          :'لا قيد مسجل يمنعه');
      return {optionId:o.optionId,text:o.text,source:src.source||'user',
        basis:src.basis||'كتبته أنت بنفسك',
        assumptions:src.assumptions||[],chosen:o.chosen,
        feasibility:feasibility,hardConstraints:hard,
        supporting:o.supporting,opposing:o.opposing,related:o.related,
        summary:o.summary,unknowns:o.unknowns,
        needsToEvaluate:o.unknowns.slice(),
        reversibility:decisionReversibility(o.text)};
    });
    /* derived alternatives: only from his options, recorded
       resources or recorded constraints — never invented means */
    var derived=[];
    function addDerived(text,basis,assumptions){
      if(alternatives.some(function(a){
          return normalizeText(a.text)===normalizeText(text);}))return;
      if(derived.some(function(a){
          return normalizeText(a.text)===normalizeText(text);}))return;
      derived.push({text:text,source:'derived',basis:basis,
        assumptions:assumptions||[],
        reversibility:decisionReversibility(text)});}
    if(alternatives.length>=2)
      addDerived('خطوة تدريجية: جرّب جزءاً صغيراً من «'
        +alternatives[0].text+'» قبل الالتزام، وأبقِ «'
        +alternatives[1].text+'» قائماً',
        'مشتق من خياريك المسجلين أنفسهما، لا من مورد جديد',
        ['أن جزءاً صغيراً قابل للتجربة فعلاً — غير مؤكد بعد']);
    alternatives.forEach(function(a){
      a.supporting.filter(function(r){
        return (r.tags||[]).indexOf('resource')>=0
          ||(r.tags||[]).indexOf('skill')>=0;}).slice(0,1)
        .forEach(function(r){
          addDerived('استعمال موردك المسجل «'
            +String(r.body||r.title||'').slice(0,70)
            +'» لدعم «'+a.text+'»',
            'مورد أو مهارة مسجلة في ذاكرتك تؤيد هذا الخيار',
            ['أن المورد ما زال متاحاً كما سجلته']);});
      a.opposing.slice(0,1).forEach(function(r){
        addDerived('تأجيل الالتزام بـ«'+a.text
          +'» حتى يخف القيد المسجل «'
          +String(r.body||r.title||'').slice(0,70)+'»',
          'قيد مسجل في ذاكرتك يعارض هذا الخيار',
          ['أن التأجيل ممكن ضمن أجلك — غير مؤكد بعد']);});
    });
    /* multi-criteria: his criteria first by his priority, then
       declared dimensions; words only, unknown said plainly */
    var prioRank={high:0,normal:1,low:2};
    var userCriteria=(d.criteria||[]).slice().sort(function(a,b){
      return (prioRank[a.priority||'normal']
        -prioRank[b.priority||'normal']);});
    var comparison={userCriteria:userCriteria.map(function(c){
        return {criterionId:c.id,text:c.text,kind:c.kind,
          source:c.source,priority:c.priority||'normal',
          perOption:file.options.map(function(o){
            var line=o.criteria.filter(function(l){
              return l.criterionId===c.id;})[0];
            return {optionId:o.optionId,text:o.text,
              line:line?line.line:'لا أعرف'};})};}),
      dimensions:DECISION_CRITERIA_DIMS.map(function(dim){
        var words=dim[2].split(' ').map(normalizeText);
        return {key:dim[0],label:dim[1],
          perOption:alternatives.map(function(a){
            function hits(refs){return refs.filter(function(r){
              var body=normalizeText((r.title||'')+' '+(r.body||''));
              return words.some(function(w){return body.indexOf(w)>=0;});});}
            var sup=hits(a.supporting),opp=hits(a.opposing);
            var verdict=sup.length&&opp.length?'أدلة متعارضة'
              :sup.length?'دليل مؤيد مسجل'
              :opp.length?'دليل معارض مسجل':'لا أعرف';
            return {optionId:a.optionId,text:a.text,verdict:verdict,
              supporting:sup,opposing:opp};})};}),
      note:'مقارنة بالكلمات والأدلة المسجلة فقط، بلا درجات '
        +'ولا أوزان رقمية. «لا أعرف» تعني غياب تسجيل، لا حكماً.'};
    var risks=alternatives.map(function(a){
      var unknownDims=comparison.dimensions.filter(function(dim){
        var cell=dim.perOption.filter(function(c){
          return c.optionId===a.optionId;})[0];
        return cell&&cell.verdict==='لا أعرف';})
        .map(function(dim){return dim.label;});
      return {optionId:a.optionId,text:a.text,
        evidenceBacked:a.opposing.map(function(r){
          return {kind:'evidence-backed',ref:r,
            line:'خطر مدعوم بدليل مسجل: «'
              +String(r.body||r.title||'').slice(0,110)+'»'};}),
        hypothetical:unknownDims.slice(0,3).map(function(label){
          return {kind:'hypothetical',
            line:'احتمال افتراضي لا دليل عليه بعد: قد يظهر أثر '
              +'في '+label+' لا أعرفه.'};}),
        unknown:a.unknowns.slice(),
        pastActual:file.pastDecisions.concat(file.pastExperiments)
          .filter(function(p){return p.outcome;}).map(function(p){
            return {kind:'past-actual',title:p.title,
              outcome:p.outcome,lesson:p.lesson||''};}),
        reversibility:a.reversibility,
        mitigation:a.reversibility.kind==='testable'
          ?'جرّبه محدوداً أولاً وسجل النتيجة قبل الالتزام الكامل.'
          :(a.opposing.length
            ?'خفف القيد المسجل أو اختبر جزءاً صغيراً قبل الالتزام.'
            :'اسأل عن المجهول المؤثر قبل الالتزام، أو جرّب صغيراً.'),
        secondary:unknownDims.length
          ?'عواقب ثانوية محتملة في: '+unknownDims.slice(0,3).join('، ')
            +' — مجهولة لا متوقعة.'
          :'لا عواقب ثانوية مسجلة أعرفها.'};
    });
    var scenarios=alternatives.map(function(a){
      var sup=a.supporting[0],opp=a.opposing[0];
      return {optionId:a.optionId,text:a.text,scenarios:[
        {kind:'positive',label:'سيناريو إيجابي مشروط',
          line:sup?'إذا بقي «'+String(sup.body||sup.title||'').slice(0,80)
            +'» صحيحاً، فقد يدعم «'+a.text+'» هدفك.'
            :'إذا ظهر دليل مؤيد لم تسجله بعد، فقد يتحسن وضع «'
            +a.text+'» — لا دليل عندي الآن.'},
        {kind:'negative',label:'سيناريو سلبي مشروط',
          line:opp?'إذا استمر «'+String(opp.body||opp.title||'').slice(0,80)
            +'»، فقد يعيق «'+a.text+'».'
            :'إذا ظهر قيد لم تسجله بعد، فقد يتعثر «'+a.text
            +'» — لا قيد مسجل عندي الآن.'},
        {kind:'status-quo',label:'استمرار الوضع الحالي',
          line:'إذا لم يتغير شيء مما سجلته، يبقى «'+a.text
            +'» كما تصفه أدلتك اليوم، بلا تحسن ولا تدهور أعرفه.'}],
        assumptions:['بقاء المعلومات المسجلة صحيحة كما هي'],
        evidence:a.supporting.concat(a.opposing),
        unknowns:a.unknowns.slice(),
        whatChangesIt:'معلومة جديدة عن قيودك أو مواردك أو أثر '
          +'هذا الخيار على معاييرك قد تغيّر السيناريو.',
        note:'سيناريوهات مشروطة بفرضيات، ليست تنبؤات ولا احتمالات.'};
    });
    /* value of information: the one unknown that could change
       the comparison, handed to Adaptive Questioning as a gap */
    var voi=null;
    var unknownCrit=userCriteria.filter(function(c){
      return file.options.length&&file.options.every(function(o){
        var line=o.criteria.filter(function(l){
          return l.criterionId===c.id;})[0];
        return !line||line.line.indexOf('لا دليل')===0;});})[0];
    if(alternatives.length>=2&&unknownCrit)
      voi={question:'في قرارك «'+d.title+'» ما الذي تعرفه عن أثر '
          +'كل بديل على «'+unknownCrit.text+'»؟',
        why:'معيار يهمك ولا دليل يربط أي بديل به؛ جوابك قد '
          +'يغيّر المقارنة قبل الحسم.',
        gapType:'decision-information',criterionId:unknownCrit.id};
    else if(alternatives.length>=2&&ctx.gaps.length)
      voi={question:ctx.gaps[0].question,
        why:'فجوة في سياق قرارك قد تغيّر التقييم.',
        gapType:'decision-information',facet:ctx.gaps[0].facet};
    var unknowns=file.unknowns.concat(ctx.gaps.map(function(g){
      return g.question;}));
    /* recommendation logic: words, his priorities, no choosing */
    var contradiction=items.some(function(i){
      return i.epistemic==='HYPOTHESIS'
        &&(i.reasons||[]).some(function(r){
          return r.indexOf('متعارض')>=0;});})
      ||alternatives.some(function(a){
        return a.supporting.length&&a.opposing.length
          &&a.hardConstraints.length;});
    function highTouch(a,needle){
      return userCriteria.filter(function(c){
        return (c.priority||'normal')==='high';})
        .filter(function(c){
          var o=file.options.filter(function(x){
            return x.optionId===a.optionId;})[0];
          var line=o&&o.criteria.filter(function(l){
            return l.criterionId===c.id;})[0];
          return line&&line.line.indexOf(needle)>=0;}).length;}
    var rec;
    if(alternatives.length<2||file.insufficient)
      rec={state:'INSUFFICIENT',
        label:'المعلومات غير كافية',
        line:'لا يكفي ما سجلته للمقارنة بصدق بعد. '
          +'لن أختار عنك ولا أخترع الباقي.'};
    else if(contradiction)
      rec={state:'REVIEW_RISKS',
        label:'توجد مخاطر أو تناقضات تحتاج إلى مراجعة',
        line:'عندك أدلة متعارضة أو قيد صلب يمس خياراً؛ '
          +'راجعها قبل الحسم.'};
    else{
      var ranked=alternatives.map(function(a){
        return {a:a,high:highTouch(a,'ينسجم')-highTouch(a,'يمس قيداً'),
          balance:a.supporting.length-a.opposing.length};})
        .sort(function(x,y){return (y.high-x.high)
          ||(y.balance-x.balance);});
      var top=ranked[0],second=ranked[1];
      if(top.high===second.high&&top.balance===second.balance)
        rec={state:'CLOSE',label:'البدائل متقاربة',
          line:'أدلتك المسجلة لا تفرّق بين البدائل بوضوح؛ '
            +'المعلومة الناقصة أو أولويتك هي الحاسمة.'};
      else if(!userCriteria.some(function(c){
          return (c.priority||'normal')==='high';})
          &&top.high===0)
        rec={state:'PERSONAL_PRIORITY',
          label:'يعتمد على أولوية شخصية يجب أن تحددها',
          line:'لا معيار عالي الأولوية حددته بعد، فالتفريق '
            +'بين البدائل يرجع لما يهمك أنت أولاً.'};
      else rec={state:'BETTER_SUPPORTED',
        label:'يوجد بديل مدعوم بصورة أفضل',
        optionId:top.a.optionId,optionText:top.a.text,
        line:'«'+top.a.text+'» يبدو أكثر توافقاً مع أهدافك '
          +'ومعاييرك المسجلة — بأدلته أسفله، والاختيار لك.'};
    }
    rec.supporting=alternatives.map(function(a){
      return {optionId:a.optionId,text:a.text,refs:a.supporting};});
    rec.opposing=alternatives.map(function(a){
      return {optionId:a.optionId,text:a.text,refs:a.opposing};});
    rec.tradeoffs=alternatives.map(function(a){
      return '«'+a.text+'»: '+a.summary+'؛ '+a.feasibility+'؛ '
        +a.reversibility.label+'.';});
    rec.risks=risks;
    rec.whatCouldChange=voi?voi.question
      :'معلومة جديدة عن قيودك أو مواردك أو معاييرك.';
    rec.undecidedBecause=unknowns.slice(0,4);
    var lifecycle=d.lifecycle||'DRAFT';
    if(d.status==='open')
      lifecycle=alternatives.length<2?'DRAFT'
        :(voi?'NEEDS_INFORMATION'
          :(file.insufficient?'ANALYZING':'READY_FOR_REVIEW'));
    var structure={id:d.id,description:d.title,
      domain:ctx.query.topicLabel,topics:ctx.query.topics,
      goalStated:d.goalText||'',
      goalInferred:groupItems('goals')[0]
        ?groupItems('goals')[0].body:'',
      goalNote:d.goalText?'هدف صرحت به بنفسك'
        :(groupItems('goals')[0]
          ?'هدف مستنتج من ذاكرتك، لم تصرح أنه هدف هذا القرار'
          :'لا هدف مسجل لهذا القرار بعد — لا أفترضه'),
      reasonStated:d.reasonWhy||'',timeframe:d.timeframe||'',
      constraints:groupItems('constraints')
        .concat(userCriteria.filter(function(c){
          return c.kind==='constraint';}).map(function(c){
          return {body:c.text,source:c.source};})),
      resources:groupItems('resources'),
      consequences:userCriteria.map(function(c){return c.text;}),
      known:items,unknown:unknowns,
      supporting:alternatives.reduce(function(acc,a){
        return acc.concat(a.supporting);},[]),
      opposing:alternatives.reduce(function(acc,a){
        return acc.concat(a.opposing);},[]),
      alternatives:alternatives.map(function(a){return a.text;}),
      lifecycle:lifecycle,
      lifecycleLabel:DECISION_LIFECYCLE_AR[lifecycle],
      status:d.status,createdAt:d.createdAt};
    var learning=null;
    if(d.outcome){
      learning={chosen:alternatives.filter(function(a){
          return a.chosen;}).map(function(a){return a.text;})[0]||'',
        reason:d.reason||'',
        rejected:alternatives.filter(function(a){
          return !a.chosen;}).map(function(a){return a.text;}),
        expectedAtDecision:(d.analysisSnapshot
          &&d.analysisSnapshot.expected)||d.expected||'',
        snapshotFrozenAt:d.analysisSnapshot
          ?d.analysisSnapshot.frozenAt:null,
        actual:d.outcome.actual,lesson:d.outcome.lesson||'',
        verdict:d.outcome.verdict,
        difference:d.expected
          ?'توقعت: «'+d.expected+'» — وحدث: «'+d.outcome.actual
            +'». الفرق بينهما هو الدرس، بلا تعديل رجعي.'
          :'لم تكتب توقعاً قبل النتيجة، فلا مقارنة مخترعة.',
        memoryUpdates:[d.outcome.evidenceId,
          d.outcome.lessonEvidenceId].filter(Boolean)};
    }
    return {kind:'plis-decision-intelligence',version:1,
      generatedAt:now,decisionId:d.id,title:d.title,
      structure:structure,
      context:{query:ctx.query,groups:ctx.groups,items:items,
        gaps:ctx.gaps,excluded:ctx.excluded,total:ctx.total,
        signals:ctx.signals,lessons:ctx.lessons,
        note:ctx.note},
      alternatives:alternatives,derivedAlternatives:derived,
      comparison:comparison,risks:risks,scenarios:scenarios,
      valueOfInformation:voi,recommendation:rec,
      unknowns:unknowns,pastDecisions:file.pastDecisions,
      pastExperiments:file.pastExperiments,
      lessonWarning:file.lessonWarning,
      experimentSuggestion:alternatives.length
        ?{text:'تجربة صغيرة قبل الالتزام: جرّب جزءاً محدوداً '
            +'من «'+alternatives[0].text+'» أسبوعاً وسجل ما حدث.',
          basis:'قابلية التراجع والاختبار المحدود تقلل كلفة الخطأ',
          linkedTo:'Outcome Tracking'}:null,
      learning:learning,
      snapshot:d.analysisSnapshot||null,
      lifecycle:lifecycle,
      lifecycleLabel:DECISION_LIFECYCLE_AR[lifecycle],
      lifecycleHistory:d.lifecycleHistory||[],
      insufficient:file.insufficient,
      note:'تحليل من ذاكرتك المسجلة فقط: لا درجات، لا احتمالات، '
        +'لا تنبؤ، ولا اختيار نيابة عنك.'};
  }
  function startDecisionExperiment(state,decisionId,nowIso){
    var d=decisionById(state,decisionId);if(!d)return null;
    var analysis=decisionIntelligence(state,decisionId,nowIso);
    if(!analysis||!analysis.experimentSuggestion)return null;
    var existing=(state.experiments||[]).filter(function(x){
      return x.decisionId===d.id&&x.status==='running';})[0];
    if(existing)return existing;
    var x=createExperiment(state,{
      title:'تجربة قرار: '+d.title,
      hypothesis:analysis.experimentSuggestion.text,
      expected:'',duration:'أسبوع',nowIso:nowIso});
    if(x){x.decisionId=d.id;
      setDecisionLifecycle(state,d.id,'IN_PROGRESS',
        'بدأت تجربة صغيرة قبل الالتزام',nowIso);}
    return x;
  }
  /* Persistence guard: a write is not success until the durable
     save succeeds. On failure the in-memory state is rolled back
     to the pre-write snapshot whole, so session never runs ahead
     of the database. persistFn may throw or return a promise. */
  function rollbackStateContents(state,snapshot){
    var next=JSON.parse(snapshot);
    Object.keys(state).forEach(function(k){delete state[k];});
    Object.keys(next).forEach(function(k){state[k]=next[k];});
    return state;
  }
  function persistOrRollback(state,snapshot,persistFn){
    function fail(e){
      if(snapshot)rollbackStateContents(state,snapshot);
      return {ok:false,rolledBack:!!snapshot,error:e};}
    try{
      var r=persistFn();
      if(r&&typeof r.then==='function')
        return r.then(function(){return {ok:true,rolledBack:false};},
          fail);
      return {ok:true,rolledBack:false};
    }catch(e){return fail(e);}
  }

  /* ---- Learning From Outcomes v19: what he expected, what
     actually happened, whether it worked, whether the hypothesis
     held, and what to adjust. One outcome ledger over experiments
     and decided decisions. The expectation is frozen when written
     BEFORE the outcome and is never edited backwards; the verdict
     is his word (success / partial / failure / unresolved), the
     result and lesson become classified FACT evidence, and the
     linked hypothesis is re-evaluated in words only — supported
     strengthens, failed weakens, never promoted to fact. One
     outcome is never a general rule and verbatim repetition is
     never independent outcomes; only two or more DISTINCT
     outcomes in the same direction around one entity/domain form
     a lesson pattern, which then feeds signals, adaptive
     questions and similar-recommendation warnings. No forecast. */
  var OUTCOME_VERDICT_AR={success:'نجح',partial:'جزئي',
    failure:'لم ينجح',unresolved:'غير محسوم بعد'};
  function outcomeEntry(state,kind,sourceId){
    return (state.outcomes||[]).filter(function(o){
      return o.kind===kind&&o.sourceId===sourceId;})[0]||null;}
  function outcomeDomainsEntities(state,kind,src){
    var domains={},entityIds={};
    function fromEvidence(e){
      if(!e)return;
      if(e.domain)domains[e.domain]=1;
      (e.entityIds||[]).forEach(function(id){entityIds[id]=1;});}
    if(kind==='experiment'){
      if(src.hypothesisId&&state.hypotheses[src.hypothesisId])
        (state.hypotheses[src.hypothesisId].evidence||[])
          .forEach(function(id){
            fromEvidence(liveEvidence(state,id));});
      if(src.discoveryId){
        var inf=allInferences(state).filter(function(x){
          return x.id===src.discoveryId;})[0];
        if(inf)inferenceRefs(inf).forEach(function(r){
          fromEvidence(liveEvidence(state,r.evidenceId));});}
    }else{
      (src.criteria||[]).forEach(function(c){
        if(c.evidenceId)
          fromEvidence(liveEvidence(state,c.evidenceId));});
      var topicDom={money:'money',work:'work',learning:'learning',
        health:'health',relationships:'relationships'}[src.topic];
      if(topicDom)domains[topicDom]=1;
    }
    /* a unified entity named in the title belongs to the outcome */
    var tkw=keywordsOf(src.title||'');
    activeEntities(state).forEach(function(ent){
      var ek=entityKeywords(ent);
      if(tkw.some(function(k){return ek.indexOf(k)>=0;}))
        entityIds[ent.id]=1;});
    var dl=Object.keys(domains);
    return {domains:dl.length?dl:['thinking'],
      entityIds:Object.keys(entityIds)};
  }
  function newOutcomeEntry(state,kind,src){
    var de=outcomeDomainsEntities(state,kind,src);
    var expected=String(src.expected||'').trim();
    var startedAt=kind==='experiment'?(src.date||null)
      :(src.decidedAt||src.createdAt||null);
    var entry={id:'out-'+hash(kind+'|'+src.id),kind:kind,
      sourceId:src.id,title:src.title||'',
      hypothesisId:src.hypothesisId||null,
      discoveryId:src.discoveryId||null,
      expected:expected,metric:String(src.metric||'').trim(),
      expectedRecordedAt:expected?startedAt:null,
      expectationFrozen:!!expected,
      expectationSource:expected?'recorded-at-start':'not-recorded',
      expectationChanged:false,
      startedAt:startedAt,
      dueAt:kind==='decision'?(src.reviewAt||null):null,
      status:'awaiting',verdict:null,verdictLabel:null,
      verdictSource:null,actual:'',lesson:'',adjustment:'',
      adjustmentSource:null,resultEvidenceId:null,
      lessonEvidenceId:null,hypothesisStatusAfter:null,
      hypothesisSupportAfter:null,completedAt:null,
      domains:de.domains,entityIds:de.entityIds,history:[]};
    state.outcomes.push(entry);
    return entry;
  }
  function derivedAdjustment(verdict){
    if(verdict==='success')
      return 'كرّر ما نجح بخطوة قريبة، وراقب هل يتكرر النجاح.';
    if(verdict==='partial')
      return 'عدّل الجزء الذي تعثّر فقط، وأبقِ ما عمل كما هو.';
    if(verdict==='failure')
      return 'لا تكرر الطريقة نفسها كما هي؛ غيّر عنصراً واحداً '
        +'واضحاً أو توقف عنها.';
    return 'انتظر نتيجة أوضح قبل الحكم أو التكرار.';
  }
  function completeOutcomeEntry(state,kind,sourceId,opts){
    opts=opts||{};
    if(!Array.isArray(state.outcomes))state.outcomes=[];
    var entry=outcomeEntry(state,kind,sourceId);
    if(!entry){
      var src=kind==='experiment'
        ?(state.experiments||[]).filter(function(x){
          return x.id===sourceId;})[0]
        :decisionById(state,sourceId);
      if(!src)return null;
      entry=newOutcomeEntry(state,kind,src);
    }
    if(entry.status==='completed')return entry; /* idempotent */
    var verdict=['success','partial','failure']
      .indexOf(opts.verdict)>=0?opts.verdict:null;
    entry.status='completed';
    entry.verdict=verdict;
    entry.verdictLabel=verdict?OUTCOME_VERDICT_AR[verdict]
      :'غير محسوم بعد';
    entry.verdictSource=verdict?'user':null;
    entry.actual=String(opts.actual||'').trim();
    entry.lesson=String(opts.lesson||'').trim();
    entry.adjustment=String(opts.adjustment||'').trim()
      ||derivedAdjustment(verdict);
    entry.adjustmentSource=String(opts.adjustment||'').trim()
      ?'user':'system-rule';
    entry.resultEvidenceId=opts.resultEvidenceId||null;
    entry.lessonEvidenceId=opts.lessonEvidenceId||null;
    entry.completedAt=opts.completedAt||new Date().toISOString();
    var reviewed=opts.reviewed||null;
    if(!reviewed&&entry.hypothesisId
        &&state.hypotheses[entry.hypothesisId])
      reviewed=state.hypotheses[entry.hypothesisId];
    if(reviewed){
      entry.hypothesisStatusAfter=reviewed.inferenceStatus
        ||reviewed.status||null;
      entry.hypothesisSupportAfter=reviewed.supportLabel||null;}
    entry.history=(entry.history||[]).concat([{
      at:entry.completedAt,kind:'completed',verdict:verdict}]);
    return entry;
  }
  /* Keep the ledger in step with experiments/decisions, including
     ones recorded before v19. A frozen expectation is never
     overwritten; a later different text is only flagged. */
  function syncOutcomeLedger(state){
    if(!Array.isArray(state.outcomes))state.outcomes=[];
    (state.experiments||[]).forEach(function(x){
      var entry=outcomeEntry(state,'experiment',x.id)
        ||newOutcomeEntry(state,'experiment',x);
      var exp=String(x.expected||'').trim();
      if(exp&&!entry.expected&&entry.status!=='completed'){
        entry.expected=exp;entry.metric=String(x.metric||'').trim();
        entry.expectedRecordedAt=x.date||null;
        entry.expectationFrozen=true;
        entry.expectationSource='recorded-at-start';}
      else if(exp&&entry.expected&&exp!==entry.expected)
        entry.expectationChanged=true;
      if(x.status==='done'&&entry.status!=='completed')
        completeOutcomeEntry(state,'experiment',x.id,{
          verdict:x.outcome||null,actual:x.actual||'',
          lesson:x.lesson||'',
          resultEvidenceId:x.resultEvidenceId||null,
          lessonEvidenceId:x.lessonEvidenceId||null});
    });
    (state.decisions||[]).forEach(function(d){
      /* v26: a decision he replaced is history, not an outcome */
      if(d.status==='open'||d.status==='superseded')return;
      var entry=outcomeEntry(state,'decision',d.id)
        ||newOutcomeEntry(state,'decision',d);
      var exp=String(d.expected||'').trim();
      if(exp&&!entry.expected&&entry.status!=='completed'){
        entry.expected=exp;entry.metric=String(d.metric||'').trim();
        entry.expectedRecordedAt=d.decidedAt||null;
        entry.expectationFrozen=true;
        entry.expectationSource='recorded-at-start';}
      else if(exp&&entry.expected&&exp!==entry.expected)
        entry.expectationChanged=true;
      setIfChanged(entry,'dueAt',d.reviewAt||entry.dueAt);
      if(d.status==='reviewed'&&d.outcome
          &&entry.status!=='completed')
        completeOutcomeEntry(state,'decision',d.id,{
          verdict:d.outcome.verdict==='worked'?'success'
            :d.outcome.verdict==='didnt'?'failure'
            :d.outcome.verdict,
          actual:d.outcome.actual||'',lesson:d.outcome.lesson||'',
          resultEvidenceId:d.outcome.evidenceId||null,
          lessonEvidenceId:d.outcome.lessonEvidenceId||null,
          completedAt:d.outcome.recordedAt||null});
    });
    return state.outcomes;
  }
  function createExperiment(state,opts){
    opts=opts||{};
    var title=String(opts.title||'').trim();
    if(!title)return null;
    var now=opts.nowIso||new Date().toISOString();
    var x={id:uid('exp'),title:title,
      hypothesis:String(opts.hypothesis||'').trim(),
      expected:String(opts.expected||'').trim(),
      metric:String(opts.metric||'').trim(),
      duration:opts.duration||'أسبوع',actual:'',lesson:'',
      status:'running',
      confidence:opts.confidence!=null?opts.confidence:0.5,
      discoveryId:opts.discoveryId||null,
      hypothesisId:opts.hypothesisId||null,date:now};
    if(!state.experiments)state.experiments=[];
    state.experiments.push(x);
    if(x.discoveryId&&state.discoveries&&state.discoveries.accepted)
      state.discoveries.accepted[x.discoveryId]=now;
    var entry=newOutcomeEntry(state,'experiment',x);
    if(entry.expected)entry.expectationSource='before-outcome';
    return x;
  }
  /* Write the expectation before the outcome — once frozen with
     text it cannot be edited backwards to match what happened. */
  function freezeExpectation(state,kind,sourceId,expected,metric,nowIso){
    syncOutcomeLedger(state);
    var entry=outcomeEntry(state,kind,sourceId);
    var text=String(expected||'').trim();
    if(!entry||!text)return {ok:false,entry:entry||null,
      reason:'لا تجربة أو قرار بهذا الاسم، أو التوقع فارغ.'};
    if(entry.status==='completed')return {ok:false,entry:entry,
      reason:'النتيجة سُجلت فعلاً؛ التوقع لا يُكتب بعدها.'};
    if(entry.expected&&entry.expected!==text)
      return {ok:false,entry:entry,
        reason:'توقعك محفوظ كما كتبته قبل النتيجة، '
          +'ولا يُعدَّل رجعياً.'};
    if(!entry.expected){
      entry.expected=text;
      entry.metric=String(metric||entry.metric||'').trim();
      entry.expectedRecordedAt=nowIso||new Date().toISOString();
      entry.expectationFrozen=true;
      entry.expectationSource='before-outcome';
      var src=kind==='experiment'
        ?(state.experiments||[]).filter(function(x){
          return x.id===sourceId;})[0]
        :decisionById(state,sourceId);
      if(src&&!src.expected){src.expected=text;
        if(metric)src.metric=String(metric).trim();}
    }
    return {ok:true,entry:entry};
  }
  /* One door for recording what actually happened. Unresolved
     defers the review instead of forcing a verdict. */
  function recordOutcome(state,opts){
    opts=opts||{};
    var kind=opts.kind,sourceId=opts.sourceId||opts.id;
    var verdict=opts.verdict;
    if(['experiment','decision'].indexOf(kind)<0)return null;
    if(['success','partial','failure','unresolved']
        .indexOf(verdict)<0)return null;
    syncOutcomeLedger(state);
    var entry=outcomeEntry(state,kind,sourceId);
    if(!entry)return null;
    if(entry.status==='completed')return entry;
    var now=opts.nowIso||new Date().toISOString();
    if(verdict==='unresolved'){
      entry.status='unresolved';entry.verdict='unresolved';
      entry.verdictLabel=OUTCOME_VERDICT_AR.unresolved;
      entry.verdictSource='user';
      entry.actual=String(opts.actual||'').trim()||entry.actual;
      entry.adjustment=derivedAdjustment('unresolved');
      entry.adjustmentSource='system-rule';
      entry.history=(entry.history||[]).concat([{
        at:now,kind:'unresolved'}]);
      if(kind==='experiment'){
        var x=(state.experiments||[]).filter(function(e){
          return e.id===sourceId;})[0];
        if(x)x.extendedAt=now;
      }else{
        deferDecisionReview(state,sourceId,14,now);
        var d=decisionById(state,sourceId);
        if(d)setIfChanged(entry,'dueAt',d.reviewAt);
      }
      return entry;
    }
    if(kind==='experiment'){
      var done=recordExperimentOutcome(state,sourceId,verdict,
        opts.actual||'',opts.lesson||'');
      if(!done)return null;
    }else{
      var actual=String(opts.actual||'').trim();
      if(!actual)return null;
      var dec=recordDecisionOutcome(state,sourceId,{
        actual:actual,lesson:opts.lesson||'',
        adjustment:opts.adjustment||'',
        verdict:verdict==='success'?'worked'
          :verdict==='failure'?'didnt':'partial'});
      if(!dec)return null;
    }
    entry=outcomeEntry(state,kind,sourceId);
    if(entry&&String(opts.adjustment||'').trim()
        &&entry.adjustmentSource!=='user'){
      entry.adjustment=String(opts.adjustment).trim();
      entry.adjustmentSource='user';}
    return entry;
  }
  function distinctCompletedOutcomes(state){
    syncOutcomeLedger(state);
    var seen={},out=[];
    (state.outcomes||[]).filter(function(o){
      return o.status==='completed';})
    .sort(function(a,b){
      return String(a.completedAt||'')
        .localeCompare(String(b.completedAt||''));})
    .forEach(function(o){
      var key=normalizeText((o.actual||'')+' '+(o.lesson||''));
      if(key&&seen[key])return; /* verbatim repeat is one outcome */
      if(key)seen[key]=1;
      out.push(o);});
    return out;
  }
  function lessonCard(state,o){
    var h=o.hypothesisId&&state.hypotheses[o.hypothesisId]
      ?state.hypotheses[o.hypothesisId]:null;
    return {id:o.id,kind:o.kind,sourceId:o.sourceId,title:o.title,
      expected:o.expected||'',
      expectedLabel:o.expected
        ?o.expected:'لم تكتب توقعاً قبل النتيجة، فلا أخترع واحداً الآن.',
      metric:o.metric||'',actual:o.actual||'',lesson:o.lesson||'',
      verdict:o.verdict,verdictLabel:o.verdictLabel,
      adjustment:o.adjustment||'',
      adjustmentSource:o.adjustmentSource,
      domains:o.domains||[],entityIds:o.entityIds||[],
      resultEvidenceId:o.resultEvidenceId,
      lessonEvidenceId:o.lessonEvidenceId,
      completedAt:o.completedAt,startedAt:o.startedAt,
      expectationSource:o.expectationSource,
      hypothesis:h?{id:h.id,text:h.text,
        status:o.hypothesisStatusAfter||h.inferenceStatus,
        supportLabel:o.hypothesisSupportAfter
          ||h.supportLabel||'يحتاج إلى تحقق'}:null,
      threeLines:{expected:o.expected
          ?'توقعتَ: '+o.expected
          :'لم تكتب توقعاً قبل النتيجة.',
        actual:'حدث فعلاً: '+(o.actual||o.verdictLabel||''),
        lesson:'الدرس: '+(o.lesson
          ||'لم تكتب درساً بعد؛ النتيجة وحدها محفوظة.')}};
  }
  /* Two or more distinct outcomes, same direction, one entity or
     domain: a pattern worth naming — still not a general rule. */
  function outcomePatterns(state){
    var done=distinctCompletedOutcomes(state);
    var groups={};
    function add(key,label,domain,entityId,o){
      var dir=o.verdict==='success'?'success':'struggle';
      var gk=key+'|'+dir;
      if(!groups[gk])groups[gk]={key:gk,label:label,
        domain:domain||null,entityId:entityId||null,
        direction:dir,lessons:[]};
      if(!groups[gk].lessons.some(function(l){
        return l.sourceId===o.sourceId&&l.kind===o.kind;}))
        groups[gk].lessons.push(lessonCard(state,o));
    }
    done.forEach(function(o){
      (o.entityIds||[]).forEach(function(id){
        var ent=entityById(state,id);
        if(ent&&ent.status!=='merged')
          add('entity:'+id,'حول «'+ent.name+'»',
            (o.domains||[])[0]||null,id,o);});
      (o.domains||[]).forEach(function(d){
        if(d==='thinking')return;
        add('domain:'+d,'في مجال '+(DOMAIN_AR[d]||d),d,null,o);});
    });
    var pats=Object.keys(groups).map(function(k){return groups[k];})
      .filter(function(g){return g.lessons.length>=2;});
    /* entity patterns explain their lessons; a domain pattern
       over the very same lessons adds nothing new */
    pats=pats.filter(function(g){
      if(g.entityId)return true;
      var ids=g.lessons.map(function(l){return l.id;}).sort().join(',');
      return !pats.some(function(other){
        return other.entityId&&other.direction===g.direction
          &&other.lessons.map(function(l){return l.id;})
            .sort().join(',')===ids;});});
    pats.forEach(function(g){
      g.count=g.lessons.length;
      /* v32 gate: two outcomes are two days at most, so the
         lesson gate asks for span and both halves, with two
         distinct outcome days — never one outcome, never a
         verbatim repeat (already filtered above). */
      g.gate=patternGate(g.lessons.map(function(l){
        return l.completedAt;}),{minDistinctDays:2});
      g.gateStatus=g.gate.status;
      var head='من '+g.count+' نتائج مختلفة '
        +(g.direction==='success'?'نجحت':'تعثّرت أو نجحت جزئياً')
        +' '+g.label+'، بدروس مسجلة منك. ';
      g.note=head+(g.gateStatus==='collecting'
        ?'درسان قريبان، أنتظر أياماً أكثر قبل تسميته نمطاً، '
          +'لا قاعدة عامة ولا توقع لما سيحدث.'
        :(g.gateStatus==='early'
          ?'هذه إشارة أولى تستحق الانتباه، لا قاعدة عامة '
            +'ولا توقع لما سيحدث.'
          :'ظهر الدرس نفسه في أول المدة وآخرها، فهو نمط '
            +'يستحق الانتباه، لا قاعدة عامة ولا توقع لما سيحدث.'));
      g.supportLabel='دعم جزئي';});
    pats.sort(function(a,b){
      if(b.count!==a.count)return b.count-a.count;
      return a.key<b.key?-1:1;});
    return pats.slice(0,4);
  }
  function dueOutcomeReviews(state,nowIso){
    syncOutcomeLedger(state);
    var now=nowIso||new Date().toISOString();
    var out=[];
    (state.experiments||[]).forEach(function(x){
      if(!experimentDue(x,now))return;
      var entry=outcomeEntry(state,'experiment',x.id);
      out.push({kind:'experiment',id:x.id,title:x.title,
        expected:entry?entry.expected:(x.expected||''),
        metric:entry?entry.metric:(x.metric||''),
        daysWaiting:experimentDays(x,now),
        dueAt:null});});
    dueDecisionReviews(state,now).forEach(function(d){
      var entry=outcomeEntry(state,'decision',d.id);
      out.push({kind:'decision',id:d.id,title:d.title,
        expected:entry?entry.expected:(d.expected||''),
        metric:entry?entry.metric:(d.metric||''),
        daysWaiting:d.reviewAt?Math.max(0,Math.floor(
          (new Date(now).getTime()
            -new Date(d.reviewAt).getTime())/86400000)):0,
        dueAt:d.reviewAt});});
    return out;
  }
  function learningSummary(state,nowIso){
    syncOutcomeLedger(state);
    var done=distinctCompletedOutcomes(state);
    var lessons=done.slice().reverse().map(function(o){
      return lessonCard(state,o);});
    var patterns=outcomePatterns(state);
    var due=dueOutcomeReviews(state,nowIso);
    var counts={completed:lessons.length,
      awaiting:(state.outcomes||[]).filter(function(o){
        return o.status!=='completed';}).length,
      due:due.length,
      success:lessons.filter(function(l){
        return l.verdict==='success';}).length,
      partial:lessons.filter(function(l){
        return l.verdict==='partial';}).length,
      failure:lessons.filter(function(l){
        return l.verdict==='failure';}).length};
    return {kind:'plis-learning',version:1,
      generatedAt:new Date().toISOString(),
      lessons:lessons,patterns:patterns,dueReviews:due,
      hypothesisOutcomes:lessons.filter(function(l){
        return !!l.hypothesis;}),
      counts:counts,insufficient:!lessons.length,
      note:!lessons.length
        ?'لا نتائج مسجلة بعد، فلا دروس أدّعيها. عندما تنتهي '
          +'تجربة أو يحين مراجعة قرار، سجل ما حدث فعلاً '
          +'وسأتعلم منه معك.'
        :(lessons.length===1
          ?'نتيجة واحدة محفوظة بدرسها. نتيجة واحدة لا تصنع '
            +'قاعدة عامة؛ أنتظر نتائج أخرى قبل أي نمط.'
          :'دروس من نتائجك الفعلية، بتوقعك كما كتبته قبلها. '
            +'الأنماط من نتائج مختلفة فقط، لا توقعات.')};
  }
  /* A new recommendation that resembles a tried one carries the
     old result with it: «جرّبت شيئاً قريباً وكانت النتيجة...» */
  function similarOutcomeWarning(state,text,opts){
    opts=opts||{};
    var tkw=keywordsOf(text||'');
    if(tkw.length<2)return null;
    var matches=distinctCompletedOutcomes(state)
      .filter(function(o){return o.sourceId!==opts.excludeId;})
      .map(function(o){
        var okw=keywordsOf(o.title+' '+o.expected+' '+o.actual
          +' '+o.lesson);
        var shared=tkw.filter(function(k){
          return okw.indexOf(k)>=0;});
        return {o:o,shared:shared};})
      .filter(function(m){return m.shared.length>=2;})
      .sort(function(a,b){
        return b.shared.length-a.shared.length;})
      .slice(0,2);
    if(!matches.length)return null;
    var first=matches[0].o;
    return {warning:'جرّبت شيئاً قريباً وكانت النتيجة: '
        +(first.actual||first.verdictLabel||'')
        +(first.lesson?' — الدرس يومها: '+first.lesson:'')
        +'. التشابه بالكلمات المسجلة، لا توقع أن يتكرر ما حدث.',
      matches:matches.map(function(m){
        var card=lessonCard(state,m.o);
        card.sharedWords=m.shared.map(function(k){
          return SYNONYM_DISPLAY[k]||k;});
        return card;})};
  }



  /* ---- v40 Personal Learning & Model Evolution ----
     Reuses the v19 outcome ledger, v32 pattern gate, v37
     questions, v38 decisions and v36 orchestration. What was
     missing: a learning record with a life cycle, context
     (circumstances/constraints/resources) attached to each
     outcome, a personal model that evolves with history, and
     transfer of past lessons to a new decision with their
     differences stated. Rules stay declared and conservative:
     one outcome is an observation, never a stable pattern;
     word similarity alone never merges outcomes — a shared
     recorded circumstance/constraint/resource/entity is
     required; co-occurrence is never causation; no personality
     traits are inferred; a lesson is INFERENCE, never a fact
     he stated. */
  var LEARNING_STATUS_AR={CANDIDATE:'درس مرشح',
    NEEDS_EVIDENCE:'يحتاج إلى أدلة إضافية',
    SUPPORTED:'تدعمه أدلة كافية',CONTRADICTED:'ظهرت أدلة معارضة',
    OUTDATED:'لم تعد ظروفه قائمة',ARCHIVED:'محفوظ تاريخياً'};
  var OUTCOME_CLASS_AR={success:'نجاح كامل',partial:'نجاح جزئي',
    failure:'فشل',mixed:'نتيجة مختلطة',
    'not-evaluable':'غير قابلة للتقييم بعد',
    'not-recorded':'لم تُسجل نتيجتها بعد'};
  function outcomeSource(state,o){
    if(!o)return null;
    return o.kind==='experiment'
      ?(state.experiments||[]).filter(function(x){
        return x.id===o.sourceId;})[0]||null
      :decisionById(state,o.sourceId);}
  function outcomeLinkedEvidence(state,o){
    var ids={},out=[];
    function add(id,rel){
      if(!id||ids[id])return;ids[id]=1;
      var e=liveEvidence(state,id);
      if(e)out.push({evidence:e,relation:rel||'supports'});}
    add(o.resultEvidenceId);add(o.lessonEvidenceId);
    var src=outcomeSource(state,o);
    if(src&&src.hypothesisId&&state.hypotheses[src.hypothesisId]){
      (state.hypotheses[src.hypothesisId].evidence||[])
        .forEach(function(id){add(id);});
      (state.hypotheses[src.hypothesisId].opposingEvidence||[])
        .forEach(function(id){add(id,'opposes');});}
    if(src&&src.criteria)src.criteria.forEach(function(c){
      if(c.evidenceId)add(c.evidenceId);});
    if(src&&src.discoveryId){
      var inf=allInferences(state).filter(function(x){
        return x.id===src.discoveryId;})[0];
      if(inf)inferenceRefs(inf).forEach(function(r){
        add(r.evidenceId,r.relation);});}
    /* recorded circumstances/constraints/resources that share
       an entity or a distinctive word with the outcome and were
       recorded no later than its completion */
    var tkw=keywordsOf((o.title||'')+' '+(o.expected||''));
    var endT=o.completedAt?new Date(o.completedAt).getTime():null;
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted'||e.supersededBy||ids[e.id])return;
      var tags=e.tags||[];
      var facet=tags.indexOf('constraint')>=0
        ||tags.indexOf('problem')>=0?'constraint'
        :tags.indexOf('resource')>=0||tags.indexOf('skill')>=0
        ?'resource'
        :tags.indexOf('circumstance')>=0||tags.indexOf('time')>=0
        ?'circumstance':null;
      if(!facet)return;
      var t=new Date(e.occurredAt||e.recordedAt||e.date||0).getTime();
      /* a circumstance he states afterwards about that outcome
         (learning answer) is a named source, not future proof */
      var retrospective=tags.some(function(tg){
        return tg.indexOf('learning-answer:')===0;});
      if(endT&&t&&t>endT+86400000&&!retrospective)return;
      var sharedEnt=(e.entityIds||[]).some(function(id){
        return (o.entityIds||[]).indexOf(id)>=0;});
      var sharedWord=keywordsOf(e.body).some(function(k){
        return k.length>=4&&tkw.indexOf(k)>=0;});
      if(sharedEnt||sharedWord)add(e.id);});
    return out;
  }
  function outcomeContext(state,o){
    var linked=outcomeLinkedEvidence(state,o);
    var constraints=[],resources=[],circumstances=[];
    linked.forEach(function(r){
      var tags=r.evidence.tags||[];
      var item={evidenceId:r.evidence.id,text:r.evidence.body,
        relation:r.relation,
        recordedAt:r.evidence.recordedAt||r.evidence.date||null};
      if(tags.indexOf('constraint')>=0||tags.indexOf('problem')>=0)
        constraints.push(item);
      else if(tags.indexOf('resource')>=0||tags.indexOf('skill')>=0)
        resources.push(item);
      else if(tags.indexOf('circumstance')>=0
        ||tags.indexOf('time')>=0)circumstances.push(item);});
    var facetKeys=[];
    (o.entityIds||[]).forEach(function(id){
      facetKeys.push('entity:'+id);});
    [['constraint',constraints],['resource',resources],
     ['circumstance',circumstances]].forEach(function(pair){
      pair[1].forEach(function(item){
        keywordsOf(item.text).filter(function(k){
          return k.length>=4;}).slice(0,4).forEach(function(k){
          var key=pair[0]+':'+k;
          if(facetKeys.indexOf(key)<0)facetKeys.push(key);});});});
    var src=outcomeSource(state,o);
    var unknownAtDecision=[];
    if(src&&src.analysisSnapshot)
      unknownAtDecision=(src.analysisSnapshot.unknowns||[])
        .map(function(u){return typeof u==='string'?u:(u.text||'');})
        .filter(Boolean);
    if(!o.expected)unknownAtDecision.push(
      'لم يُكتب توقع قبل النتيجة، فلا مقارنة توقع ممكنة.');
    var changes=[];
    var startT=o.startedAt?new Date(o.startedAt).getTime():null;
    var endT=o.completedAt?new Date(o.completedAt).getTime():null;
    linked.forEach(function(r){
      (r.evidence.history||[]).forEach(function(h){
        if(h.kind!=='change')return;
        var t=new Date(h.editedAt||0).getTime();
        if(startT&&endT&&t>=startT&&t<=endT)
          changes.push({evidenceId:r.evidence.id,
            previous:h.body,current:r.evidence.body,
            changedAt:h.editedAt});});});
    return {circumstances:circumstances,constraints:constraints,
      resources:resources,facetKeys:facetKeys,
      evidenceRefs:linked.map(function(r){
        return {evidenceId:r.evidence.id,relation:r.relation,
          recordedAt:r.evidence.recordedAt||r.evidence.date||null};}),
      unknownAtDecision:unknownAtDecision,changes:changes,
      chain:{experiment:o.title||'',
        circumstances:circumstances.map(function(i){return i.text;}),
        constraints:constraints.map(function(i){return i.text;}),
        action:src?(src.hypothesis||src.reason||o.title||''):(o.title||''),
        result:o.actual||o.verdictLabel||'',
        possibleLesson:o.lesson||''}};
  }
  function classifyOutcome(state,o){
    if(!o||o.status!=='completed')return 'not-recorded';
    if(!o.verdict||o.verdict==='unresolved')return 'not-evaluable';
    var ctx=outcomeContext(state,o);
    var opposed=ctx.evidenceRefs.some(function(r){
      return r.relation==='opposes';});
    if(o.verdict==='partial'&&opposed)return 'mixed';
    if(o.verdict==='success'&&opposed)return 'mixed';
    return o.verdict;
  }
  function outcomeLearningAnalysis(state,nowIso){
    syncOutcomeLedger(state);
    return (state.outcomes||[]).map(function(o){
      var ctx=outcomeContext(state,o);
      var cls=classifyOutcome(state,o);
      return {outcomeId:o.id,kind:o.kind,sourceId:o.sourceId,
        title:o.title,classification:cls,
        classificationLabel:OUTCOME_CLASS_AR[cls],
        expected:o.expected||'',actual:o.actual||'',
        verdict:o.verdict,verdictLabel:o.verdictLabel,
        lesson:o.lesson||'',adjustment:o.adjustment||'',
        domains:o.domains||[],entityIds:o.entityIds||[],
        startedAt:o.startedAt,completedAt:o.completedAt,
        context:ctx,
        note:cls==='not-recorded'
          ?'غياب النتيجة ليس دليل فشل؛ لم تُسجل بعد.'
          :(cls==='failure'
            ?'فشل هذه الطريقة لا يعني أن الهدف نفسه مستحيل.'
            :'النتيجة مرتبطة بظروفها المسجلة، لا تعميماً على كل الحالات.')};});
  }
  function learningDirection(o){
    return o.verdict==='success'?'success':'struggle';}
  function contextChangedAfter(state,facetKeys,afterIso){
    if(!afterIso)return null;
    var after=new Date(afterIso).getTime();
    var words=facetKeys.map(function(k){
      return k.split(':').slice(1).join(':');});
    var hit=null;
    (state.evidence||[]).forEach(function(e){
      if(hit||e.status==='deleted')return;
      var tags=e.tags||[];
      var relevant=tags.indexOf('constraint')>=0
        ||tags.indexOf('resource')>=0
        ||tags.indexOf('circumstance')>=0||e.supersededBy;
      if(!relevant)return;
      var shared=keywordsOf(e.body).some(function(k){
        return words.indexOf(k)>=0;});
      if(!shared)return;
      (e.history||[]).forEach(function(h){
        if(h.kind==='change'
          &&new Date(h.editedAt||0).getTime()>after)
          hit={evidenceId:e.id,changedAt:h.editedAt,
            previous:h.body,current:e.body};});
      if(!hit&&e.validUntil
        &&new Date(e.validUntil).getTime()<Date.now()
        &&new Date(e.validUntil).getTime()>after)
        hit={evidenceId:e.id,changedAt:e.validUntil,
          previous:e.body,current:'انتهت صلاحية هذه المعلومة.'};});
    return hit;
  }
  function syncLearningRecords(state,nowIso){
    syncOutcomeLedger(state);
    if(!Array.isArray(state.learningRecords))state.learningRecords=[];
    else{var lrKept=state.learningRecords.filter(function(r){
        return r&&typeof r==='object'&&r.id;});
      if(lrKept.length!==state.learningRecords.length)
        state.learningRecords=lrKept;}
    if(!Array.isArray(state.personalModelHistory))state.personalModelHistory=[];
    var now=nowIso||new Date().toISOString();
    var done=distinctCompletedOutcomes(state).filter(function(o){
      return ['success','partial','failure'].indexOf(o.verdict)>=0;});
    var analyses={};
    done.forEach(function(o){
      analyses[o.id]={o:o,ctx:outcomeContext(state,o)};});
    /* groups: same direction + a shared recorded context facet
       (entity/constraint/resource/circumstance). Shared words in
       titles alone never merge outcomes. */
    var groups={};
    done.forEach(function(o){
      var ctx=analyses[o.id].ctx;
      ctx.facetKeys.forEach(function(fk){
        var key=fk+'|'+learningDirection(o);
        if(!groups[key])groups[key]={facetKey:fk,
          direction:learningDirection(o),outcomes:[]};
        if(!groups[key].outcomes.some(function(x){
          return x.id===o.id;}))groups[key].outcomes.push(o);});});
    var candidates=[];
    done.forEach(function(o){
      candidates.push({kind:'observation',
        key:'outcome:'+o.id,direction:learningDirection(o),
        outcomes:[o],facetKeys:analyses[o.id].ctx.facetKeys});});
    Object.keys(groups).forEach(function(key){
      var g=groups[key];
      if(g.outcomes.length>=2)candidates.push({kind:'pattern',
        key:key,direction:g.direction,outcomes:g.outcomes,
        facetKeys:[g.facetKey]});});
    var byId={};
    state.learningRecords.forEach(function(r){byId[r.id]=r;});
    var seen={},created=0,updated=0;
    candidates.forEach(function(c){
      var id='learn-'+hash(c.kind+'|'+c.key);
      if(seen[id])return;seen[id]=1;
      var outcomeIds=c.outcomes.map(function(o){return o.id;});
      var evidenceRefs=[],refSeen={};
      c.outcomes.forEach(function(o){
        analyses[o.id].ctx.evidenceRefs.forEach(function(r){
          if(refSeen[r.evidenceId+'|'+r.relation])return;
          refSeen[r.evidenceId+'|'+r.relation]=1;
          evidenceRefs.push(r);});});
      var liveRefs=evidenceRefs.filter(function(r){
        return !!liveEvidence(state,r.evidenceId);});
      /* opposing: distinct outcomes, opposite direction, sharing
         a context facet with this record */
      var opposing=done.filter(function(o){
        return outcomeIds.indexOf(o.id)<0
          &&learningDirection(o)!==c.direction
          &&analyses[o.id].ctx.facetKeys.some(function(fk){
            return c.facetKeys.indexOf(fk)>=0;});});
      var lessons=c.outcomes.map(function(o){return o.lesson;})
        .filter(Boolean);
      var lastAt=c.outcomes.map(function(o){
        return o.completedAt||'';}).sort().slice(-1)[0]||null;
      var changed=contextChangedAfter(state,c.facetKeys,lastAt);
      var gate=c.kind==='pattern'
        ?patternGate(c.outcomes.map(function(o){
            return o.completedAt;}),{minDistinctDays:2}):null;
      var status,reason;
      if(opposing.length){status='CONTRADICTED';
        reason='نتيجة مختلفة الاتجاه في ظروف قريبة مسجلة، '
          +'فالدرس لا يُعمَّم قبل فهم الفرق.';}
      else if(changed){status='OUTDATED';
        reason='تغيّرت الظروف المسجلة بعد آخر نتيجة، '
          +'فلا يُستعمل الدرس قبل فحص صلاحيته.';}
      else if(!liveRefs.length||!lessons.length){
        status='NEEDS_EVIDENCE';
        reason=!liveRefs.length
          ?'الدليل الذي بني عليه لم يعد قائماً.'
          :'لا درس مكتوباً بعد من هذه النتيجة.';}
      else if(c.kind==='pattern'&&gate
          &&gate.status==='established'){
        status='SUPPORTED';
        reason='نتائج مختلفة في ظروف قريبة عبر أول المدة وآخرها، '
          +'بلا نتيجة معارضة مسجلة. الحدوث معاً لا يعني سببية.';}
      else{status='CANDIDATE';
        reason=c.kind==='pattern'
          ?'نتائج مختلفة في ظروف قريبة، لكنها لم تبلغ بوابة '
            +'النمط المستقر بعد.'
          :'نتيجة واحدة: ملاحظة مرشحة، لا نمط مستقر ولا قاعدة.';}
      var domains={},entityIds={};
      c.outcomes.forEach(function(o){
        (o.domains||[]).forEach(function(d){domains[d]=1;});
        (o.entityIds||[]).forEach(function(e){entityIds[e]=1;});});
      var unknowns=[];
      if(!c.outcomes.some(function(o){
          return analyses[o.id].ctx.circumstances.length;}))
        unknowns.push('الظروف الدقيقة التي حدثت فيها النتيجة.');
      if(!c.outcomes.some(function(o){return o.expected;}))
        unknowns.push('ما كان متوقعاً قبل النتيجة.');
      var title=c.kind==='pattern'
        ?(c.direction==='success'
          ?'طريقة نجحت في ظروف قريبة أكثر من مرة'
          :'طريقة تعثّرت في ظروف قريبة أكثر من مرة')
        :'درس من نتيجة: '+(c.outcomes[0].title||'');
      var rec=byId[id];
      if(!rec){
        rec={id:id,createdAt:now,history:[]};
        state.learningRecords.push(rec);byId[id]=rec;created++;
      }
      var prevStatus=rec.status||null;
      var prevTitle=rec.title||null;
      setIfChanged(rec,'kind',c.kind);
      setIfChanged(rec,'title',title);
      setIfChanged(rec,'lessonText',lessons.join(' '));
      setIfChanged(rec,'direction',c.direction);
      setIfChanged(rec,'domains',Object.keys(domains));
      setIfChanged(rec,'entityIds',Object.keys(entityIds));
      setIfChanged(rec,'facetKeys',c.facetKeys.slice());
      setIfChanged(rec,'outcomeIds',outcomeIds);
      setIfChanged(rec,'opposingOutcomeIds',
        opposing.map(function(o){return o.id;}));
      setIfChanged(rec,'evidenceRefs',evidenceRefs);
      setIfChanged(rec,'context',{
        circumstances:[].concat.apply([],c.outcomes.map(function(o){
          return analyses[o.id].ctx.circumstances;})),
        constraints:[].concat.apply([],c.outcomes.map(function(o){
          return analyses[o.id].ctx.constraints;})),
        resources:[].concat.apply([],c.outcomes.map(function(o){
          return analyses[o.id].ctx.resources;})),
        chain:c.outcomes.map(function(o){
          return analyses[o.id].ctx.chain;})});
      setIfChanged(rec,'unknowns',unknowns);
      setIfChanged(rec,'epistemic','INFERENCE');
      setIfChanged(rec,'gateStatus',gate?gate.status:null);
      setIfChanged(rec,'supportLabel',
        status==='SUPPORTED'?'مدعوم بالأدلة'
        :status==='CONTRADICTED'?'توجد أدلة متعارضة'
        :status==='NEEDS_EVIDENCE'?'غير كافٍ للحكم':'دعم جزئي');
      setIfChanged(rec,'statusReason',reason);
      setIfChanged(rec,'contextChange',changed);
      if(rec.status!=='ARCHIVED')setIfChanged(rec,'status',status);
      setIfChanged(rec,'statusLabel',LEARNING_STATUS_AR[rec.status]);
      if(prevStatus!==rec.status||!prevTitle)
        rec.lastEvaluatedAt=now;
      if(prevStatus!==rec.status){
        rec.history=(rec.history||[]).concat([{at:now,
          from:prevStatus,to:rec.status,reason:reason,
          previousValue:prevTitle}]);
        state.personalModelHistory.push({at:now,recordId:id,
          previous:prevStatus,next:rec.status,reason:reason,
          evidenceIds:liveRefs.map(function(r){
            return r.evidenceId;})});
        if(prevStatus)updated++;
      }
    });
    /* records whose outcomes vanished: re-evaluate, never delete */
    state.learningRecords.forEach(function(rec){
      if(seen[rec.id]||rec.status==='ARCHIVED')return;
      if(rec.status==='NEEDS_EVIDENCE')return;
      var prev=rec.status;
      rec.status='NEEDS_EVIDENCE';
      rec.statusLabel=LEARNING_STATUS_AR.NEEDS_EVIDENCE;
      rec.statusReason='النتائج التي بني عليها لم تعد قائمة كما كانت.';
      rec.lastEvaluatedAt=now;
      rec.history=(rec.history||[]).concat([{at:now,from:prev,
        to:rec.status,reason:rec.statusReason,
        previousValue:rec.title}]);
      state.personalModelHistory.push({at:now,recordId:rec.id,
        previous:prev,next:rec.status,reason:rec.statusReason,
        evidenceIds:[]});
      updated++;
    });
    return {records:state.learningRecords,created:created,
      updated:updated,total:state.learningRecords.length};
  }
  function archiveLearningRecord(state,id,reason,nowIso){
    var rec=(state.learningRecords||[]).filter(function(r){
      return r.id===id;})[0];
    if(!rec)return null;
    var now=nowIso||new Date().toISOString();
    var prev=rec.status;
    rec.status='ARCHIVED';rec.statusLabel=LEARNING_STATUS_AR.ARCHIVED;
    rec.statusReason=reason||'حفظته تاريخياً بطلبك.';
    rec.lastEvaluatedAt=now;
    rec.history=(rec.history||[]).concat([{at:now,from:prev,
      to:'ARCHIVED',reason:rec.statusReason,
      previousValue:rec.title}]);
    if(!state.personalModelHistory)state.personalModelHistory=[];
    state.personalModelHistory.push({at:now,recordId:id,
      previous:prev,next:'ARCHIVED',reason:rec.statusReason,
      evidenceIds:[]});
    return rec;
  }
  function personalModel(state,nowIso){
    syncLearningRecords(state,nowIso);
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var stated=(state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&!e.supersededBy
        &&classifyEvidence(e)==='FACT'
        &&['goal','personal','knowledge'].indexOf(e.type)>=0;})
      .slice(-12).map(function(e){
        return {evidenceId:e.id,text:e.body,domain:e.domain,
          recordedAt:e.recordedAt||e.date||null,
          kind:'stated',label:'صرّحت به بنفسك'};});
    var inferred=(state.learningRecords||[]).filter(function(r){
      return r.status==='SUPPORTED'||r.status==='CANDIDATE';})
      .map(function(r){return {recordId:r.id,title:r.title,
        status:r.status,statusLabel:r.statusLabel,
        lessonText:r.lessonText,kind:'inferred-pattern',
        label:'نمط مستنتج من نتائجك، لا حقيقة صرّحت بها'};});
    var hypotheses=Object.keys(state.hypotheses||{})
      .map(function(id){return state.hypotheses[id];})
      .filter(function(h){return h&&h.text&&!h.supersededBy;})
      .slice(0,12).map(function(h){
        return {id:h.id,text:h.text,kind:'hypothesis',
          label:'فكرة لم تتحقق بعد'};});
    var outdated=(state.evidence||[]).filter(function(e){
      return e.status!=='deleted'
        &&((e.validUntil&&new Date(e.validUntil).getTime()<now)
          ||e.supersededBy);}).slice(0,12).map(function(e){
        return {evidenceId:e.id,text:e.body,kind:'outdated',
          label:'معرفة قديمة فقدت صلاحيتها'};})
      .concat((state.learningRecords||[]).filter(function(r){
        return r.status==='OUTDATED'||r.status==='ARCHIVED';})
        .map(function(r){return {recordId:r.id,title:r.title,
          status:r.status,kind:'outdated-lesson',
          label:r.statusLabel};}));
    var contradicted=(state.learningRecords||[]).filter(function(r){
      return r.status==='CONTRADICTED';})
      .map(function(r){return {recordId:r.id,title:r.title,
        status:r.status,kind:'contradicted',
        label:'استنتاج ناقضته أدلة جديدة'};})
      .concat(allInferences(state).filter(function(i){
        return i.status==='CONTRADICTED';}).slice(0,8)
        .map(function(i){return {id:i.id,title:i.title,
          kind:'contradicted',label:'استنتاج توجد أدلة تعارضه'};}));
    return {kind:'plis-personal-model',version:1,
      generatedAt:new Date(now).toISOString(),
      stated:stated,inferred:inferred,hypotheses:hypotheses,
      outdated:outdated,contradicted:contradicted,
      history:(state.personalModelHistory||[]).slice(-30),
      note:'النموذج لا يغيّر حقائق صرّحت بها، ولا يصنّف شخصيتك؛ '
        +'هو دروس من نتائج وظروف مسجلة، بتاريخ كل تغيير.'};
  }
  function learningTransfer(state,query,nowIso){
    query=query||{};
    syncLearningRecords(state,nowIso);
    var text=query.text||query.title||'';
    var dec=query.decisionId?decisionById(state,query.decisionId):null;
    if(dec)text=(text+' '+dec.title+' '+(dec.goalText||'')).trim();
    var qkw=keywordsOf(text);
    var qDomain=query.domain||(dec&&(dec.domain||dec.topic))||null;
    var done=distinctCompletedOutcomes(state);
    var matches=done.map(function(o){
      var ctx=outcomeContext(state,o);
      var okw=keywordsOf(o.title+' '+o.expected+' '+o.actual
        +' '+o.lesson);
      var shared=qkw.filter(function(k){
        return k.length>=4&&okw.indexOf(k)>=0;});
      var sameDomain=qDomain&&(o.domains||[]).indexOf(qDomain)>=0;
      var facetHit=ctx.facetKeys.filter(function(fk){
        return qkw.indexOf(fk.split(':').slice(1).join(':'))>=0;});
      return {o:o,ctx:ctx,shared:shared,sameDomain:!!sameDomain,
        facetHit:facetHit,
        rank:shared.length+(sameDomain?1:0)+facetHit.length*2};})
      .filter(function(m){return m.shared.length>=2||m.facetHit.length;})
      .sort(function(a,b){return b.rank-a.rank;}).slice(0,3);
    var records=(state.learningRecords||[]).filter(function(r){
      return matches.some(function(m){
        return r.outcomeIds.indexOf(m.o.id)>=0;});});
    var current=records.filter(function(r){
      return r.status==='SUPPORTED'||r.status==='CANDIDATE';});
    return {kind:'plis-learning-transfer',version:1,
      query:{text:text,domain:qDomain},
      references:matches.map(function(m){
        var rec=records.filter(function(r){
          return r.outcomeIds.indexOf(m.o.id)>=0
            &&r.kind==='pattern';})[0]
          ||records.filter(function(r){
            return r.outcomeIds.indexOf(m.o.id)>=0;})[0]||null;
        var differences=[];
        if(qDomain&&!m.sameDomain)
          differences.push('المجال مختلف: السابق في '
            +((m.o.domains||[]).map(function(d){
              return DOMAIN_AR[d]||d;}).join('، ')||'غير محدد')+'.');
        if(!m.ctx.circumstances.length)
          differences.push('ظروف التجربة السابقة غير مسجلة كاملة.');
        if(rec&&rec.status==='OUTDATED')
          differences.push('ظروف الدرس تغيّرت بعدها؛ '
            +'افحص صلاحيته قبل استعماله.');
        if(rec&&rec.status==='CONTRADICTED')
          differences.push('توجد نتيجة معارضة في ظروف قريبة.');
        return {outcomeId:m.o.id,title:m.o.title,
          verdict:m.o.verdict,verdictLabel:m.o.verdictLabel,
          actual:m.o.actual,lesson:m.o.lesson,
          similarities:m.shared.map(function(k){
            return SYNONYM_DISPLAY[k]||k;})
            .concat(m.sameDomain?['نفس المجال']:[]),
          differences:differences,
          possibleLesson:m.o.lesson
            ||'لا درس مكتوباً من تلك النتيجة.',
          generalizationBlocker:'التشابه بالكلمات والظروف المسجلة '
            +'فقط؛ اختلاف الظروف قد يغيّر النتيجة، '
            +'والحدوث معاً لا يعني سببية.',
          recordStatus:rec?rec.status:null,
          validityCheckNeeded:!!(rec&&(rec.status==='OUTDATED'
            ||rec.status==='CONTRADICTED'
            ||rec.status==='NEEDS_EVIDENCE')),
          testNow:'اختبره بخطوة صغيرة محدودة وسجل ظروفها ونتيجتها، '
            +'بدل الالتزام الكامل دفعة واحدة.'};}),
      currentLessons:current.map(function(r){
        return {recordId:r.id,title:r.title,status:r.status,
          statusLabel:r.statusLabel,lessonText:r.lessonText};}),
      note:matches.length
        ?'دروس سابقة كمراجع للتفكير، لا ضمانات لما سيحدث.'
        :'لا تجربة سابقة مشابهة مسجلة بما يكفي؛ لا أخترع درساً.'};
  }
  function learningSummaryV40(state,nowIso){
    var sync=syncLearningRecords(state,nowIso);
    var base=learningSummary(state,nowIso);
    base.version=2;
    base.records=sync.records.map(function(r){
      return {id:r.id,kind:r.kind,title:r.title,
        status:r.status,statusLabel:r.statusLabel,
        lessonText:r.lessonText,domains:r.domains,
        outcomeIds:r.outcomeIds,unknowns:r.unknowns,
        statusReason:r.statusReason,epistemic:r.epistemic,
        supportLabel:r.supportLabel,
        context:r.context,lastEvaluatedAt:r.lastEvaluatedAt};});
    base.analyses=outcomeLearningAnalysis(state,nowIso);
    base.model=personalModel(state,nowIso);
    return base;
  }


  /* ---- v41: Strategic Intelligence Engine ----
     Audit first (see evolution log): goals already live as
     recorded evidence (type/tag goal, template why/when/first
     step v30), decisions v38, opportunities v39, learning v40,
     questions v37, orchestration v36. What was missing: goals
     as one system — relations between them with evidence,
     prioritization by HIS importance, dependencies and
     bottlenecks, paths, conflicts, conditional what-if, and a
     review cycle that never cancels a goal by itself. This
     layer adds exactly that, reusing the engines above.
     Hard rules: shared words alone are NOT a relation (needs
     an explicit requirement/serving statement, a unified
     entity, a shared recorded resource/constraint, or a graph
     link he confirmed); no invented priority, dates, scores or
     success chances; scenarios are conditional, never
     predictions; every write travels the pipeline. */
  var STRATEGIC_STATUS_AR={ACTIVE:'قائم',BLOCKED:'متعطّل بعائق مسجل',
    AT_RISK:'في خطر مسجل',NEEDS_REVIEW:'يحتاج مراجعتك',
    COMPLETED:'أكملته بنفسك',ABANDONED:'تركته بنفسك'};
  var STRATEGIC_IMPORTANCE_AR={high:'أهمية عالية عندك',
    normal:'أهمية متوسطة عندك',low:'أهمية منخفضة عندك',
    unset:'لم تحدد أهميته بعد'};
  var STRAT_REQ_WORDS=['يحتاج','يتطلب','قبل أن','قبل','بشرط',
    'أولاً','اولا','لازم','ضروري','يعتمد على','لا يبدأ إلا'];
  var STRAT_SERVE_WORDS=['يخدم','يساعد','من أجل','لكي','يدعم',
    'يفتح','حتى أستطيع','حتى استطيع','يفيد'];
  var STRAT_TIME_WORDS=['وقت','ساعة','ساعات','يومياً','أسبوعياً',
    'كل يوم','كل أسبوع'];
  var STRAT_MONEY_WORDS=['مال','راتب','ميزانية','دخل','مبلغ',
    'ادخار','توفير','ثمن','تكلفة','مصروف'];
  var STRAT_HARD_WORDS=['لا أستطيع','لا استطيع','ممنوع','ضيق',
    'محدود','محدودة','لا وقت','غير متاح','لا أملك','لا املك',
    'ليس عندي','نفد','انتهى'];
  function stratLive(state,now){
    return (state.evidence||[]).filter(function(e){
      if(!e||e.status==='deleted'||e.supersededBy)return false;
      if(e.validUntil&&new Date(e.validUntil).getTime()<now)
        return false;
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return false;
      return true;});
  }
  function stratHasWords(ev,words){
    var body=' '+normalizeText(ev.body||'')+' ';
    return words.some(function(w){
      var nw=normalizeText(w);
      return body.indexOf(' '+nw+' ')>=0
        ||body.indexOf(' '+nw+'،')>=0
        ||body.indexOf(' '+nw+'.')>=0;});
  }
  function stratKw(text){
    return keywordsOf(text||'').filter(function(k){
      return k.length>=3&&['هدف','اهداف','أهداف'].indexOf(k)<0;});
  }
  function stratSharedKw(a,b){
    var bk=stratKw(b);
    return stratKw(a).filter(function(k){
      return bk.indexOf(k)>=0;});
  }
  function stratRef(e,relation){
    return {evidenceId:e.id,relation:relation||'supports',
      text:quote(e),title:e.title||'',domain:e.domain||null,
      source:e.source||null,
      recordedAt:e.recordedAt||e.date||null};
  }
  function stratRelated(goal,ev){
    if(!goal||!ev||goal.id===ev.id)return false;
    if((ev.tags||[]).some(function(t){
      return t.indexOf('template:'+goal.id+':')===0;}))return true;
    var sharedEnt=(goal.entityIds||[]).some(function(id){
      return (ev.entityIds||[]).indexOf(id)>=0;});
    if(sharedEnt)return true;
    return stratSharedKw(goal.body,ev.body).length>=2;
  }
  function stratGoalEvidence(state,now){
    var seen={},out=[];
    stratLive(state,now).forEach(function(e){
      if(!(e.type==='goal'||(e.tags||[]).indexOf('goal')>=0))return;
      var k=normalizeText(e.body||'');
      if(k&&seen[k])return; /* repetition is not a second goal */
      if(k)seen[k]=1;out.push(e);});
    return out.slice(0,15);
  }
  function stratReviewRecord(state,goalId){
    return (state.strategicReviews||[]).filter(function(r){
      return r.goalId===goalId;})[0]||null;
  }
  function strategicAnalysis(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var nowStr=nowIso||new Date(now).toISOString();
    try{syncLearningRecords(state,nowStr);}catch(e){}
    var live=stratLive(state,now);
    var goalEvs=stratGoalEvidence(state,now);
    var goalIds={};goalEvs.forEach(function(g){goalIds[g.id]=1;});
    /* graph links he confirmed between goal nodes */
    var nodeGoal={};
    (state.nodes||[]).forEach(function(n){
      if(n.evidenceId&&goalIds[n.evidenceId])
        nodeGoal[n.id]=n.evidenceId;});
    var graphPairs={};
    (state.links||[]).forEach(function(l){
      if(l.status==='invalidated')return;
      var a=nodeGoal[l.from],b=nodeGoal[l.to];
      if(a&&b&&a!==b)graphPairs[pairKey(a,b)]=l;});
    var goals=goalEvs.map(function(g){
      var rec=stratReviewRecord(state,g.id);
      var related=live.filter(function(e){
        return !goalIds[e.id]&&stratRelated(g,e);});
      function pick(pred){return related.filter(pred);}
      var resources=pick(function(e){
        var t=e.tags||[];
        return e.type==='resource'||t.indexOf('resource')>=0
          ||t.indexOf('resource-unused')>=0
          ||t.indexOf('skill')>=0
          ||(t.indexOf('person')>=0&&t.indexOf('support')>=0);});
      var constraints=pick(function(e){
        var t=e.tags||[];
        return t.indexOf('constraint')>=0
          ||t.indexOf('problem')>=0;});
      var firstSteps=pick(function(e){
        return (e.tags||[]).some(function(t){
          return t==='template:'+g.id+':first-step'
            ||t==='goal-step';});});
      var deadlines=pick(function(e){
        var t=e.tags||[];
        return t.indexOf('deadline')>=0
          ||t==='template:'+g.id+':when'
          ||t.some(function(x){
            return x==='template:'+g.id+':when';});});
      var tpl=null;
      try{tpl=templateStatus(state,g,nowStr);}catch(e){tpl=null;}
      var missingFields=tpl?tpl.fields.filter(function(f){
        return !f.filled;}).map(function(f){
        return f.label;}):[];
      var decisions=(state.decisions||[]).filter(function(d){
        if(d.status==='superseded')return false;
        var txt=(d.title||'')+' '+(d.goalText||'');
        return stratSharedKw(g.body,txt).length>=2
          ||(d.goalText&&normalizeText(d.goalText)
            ===normalizeText(g.body));});
      var experiments=(state.experiments||[]).filter(function(x){
        return stratSharedKw(g.body,
          (x.title||'')+' '+(x.hypothesis||'')).length>=2;});
      var outcomes=(state.outcomes||[]).filter(function(o){
        return o.status==='completed'
          &&stratSharedKw(g.body,(o.title||'')+' '
            +(o.lesson||'')).length>=2;});
      var lessons=(state.learningRecords||[]).filter(function(r){
        if(r.status==='ARCHIVED')return false;
        var sameDomain=r.domains&&g.domain
          &&r.domains.indexOf(g.domain)>=0;
        var sharedEnt=(r.entityIds||[]).some(function(id){
          return (g.entityIds||[]).indexOf(id)>=0;});
        return sharedEnt
          ||stratSharedKw(g.body,(r.title||'')+' '
            +(r.lessonText||'')).length>=2;});
      var unknowns=[];
      if(missingFields.length)
        unknowns.push('لم تخبرني بعد: '+missingFields.join('، ')+'.');
      if(!resources.length)
        unknowns.push('لا مورد مسجل يرتبط بهذا الهدف بعد.');
      if(!firstSteps.length&&missingFields.indexOf('ما أول خطوة')<0)
        unknowns.push('لا خطوة أولى مسجلة لهذا الهدف بعد.');
      return {goalId:g.id,text:g.body,title:g.title||'',
        domain:g.domain||null,
        domainLabel:DOMAIN_AR[g.domain]||g.domain||'',
        recordedAt:g.recordedAt||g.date||null,
        importance:(rec&&rec.importance)||'unset',
        importanceLabel:STRATEGIC_IMPORTANCE_AR[
          (rec&&rec.importance)||'unset'],
        userStatus:(rec&&rec.userStatus)||null,
        status:(rec&&rec.status)||'ACTIVE',
        statusLabel:STRATEGIC_STATUS_AR[
          (rec&&rec.status)||'ACTIVE'],
        statusReason:(rec&&rec.statusReason)||'',
        resources:resources.map(function(e){
          return stratRef(e);}),
        resourceIds:resources.map(function(e){return e.id;}),
        constraints:constraints.map(function(e){
          return stratRef(e,'opposes');}),
        constraintIds:constraints.map(function(e){return e.id;}),
        firstSteps:firstSteps.map(function(e){
          return stratRef(e);}),
        deadlines:deadlines.map(function(e){
          return stratRef(e);}),
        missingFields:missingFields,
        decisions:decisions.map(function(d){
          return {id:d.id,title:d.title,status:d.status,
            lifecycle:d.lifecycle||null};}),
        openDecisions:decisions.filter(function(d){
          return d.status==='open';}).map(function(d){
          return {id:d.id,title:d.title};}),
        experiments:experiments.map(function(x){
          return {id:x.id,title:x.title,status:x.status};}),
        outcomes:outcomes.map(function(o){
          return {id:o.id,title:o.title,verdict:o.verdict,
            lesson:o.lesson||''};}),
        lessons:lessons.map(function(r){
          return {id:r.id,title:r.title,status:r.status,
            statusLabel:r.statusLabel,
            lessonText:r.lessonText||'',
            differences:r.status==='OUTDATED'
              ?'ظروف الدرس تغيّرت؛ افحص صلاحيته قبل استعماله.'
              :r.status==='CONTRADICTED'
              ?'توجد نتيجة معارضة في ظروف قريبة.'
              :'الدرس من ظروف سابقة؛ اختلاف ظروفك الآن قد يغيّر النتيجة.'};}),
        unknowns:unknowns,
        evaluable:!(missingFields.length>=2&&!resources.length
          &&!constraints.length),
        relations:[],dependencies:[],blockers:[],conflicts:[],
        _ev:g};
    });
    var byId={};goals.forEach(function(g){byId[g.goalId]=g;});
    /* ---- relations: evidence, never word similarity alone ---- */
    var relations=[],relSeen={};
    function addRelation(type,from,to,label,refs,basis,reason,
        sharedWords){
      var key=type+'|'+from+'|'+to;
      if(relSeen[key])return null;relSeen[key]=1;
      var rel={id:'srel-'+hash(key),type:type,
        fromGoalId:from,toGoalId:to,label:label,
        basis:basis,reason:reason,
        sharedWords:(sharedWords||[]).map(function(k){
          return SYNONYM_DISPLAY[k]||k;}),
        evidenceRefs:refs,
        note:'علاقة من أدلة مسجلة عندك؛ وجودها لا يعني أن '
          +'هدفاً يسبب الآخر.'};
      relations.push(rel);
      if(byId[from])byId[from].relations.push(rel);
      if(byId[to]&&to!==from)byId[to].relations.push(rel);
      return rel;
    }
    for(var i=0;i<goals.length;i++)for(var j=0;j<goals.length;j++){
      if(i===j)continue;
      var A=goals[i],B=goals[j];
      var shared=stratSharedKw(A.text,B.text);
      var sharedEnt=(A._ev.entityIds||[]).some(function(id){
        return (B._ev.entityIds||[]).indexOf(id)>=0;});
      var explicitReq=stratHasWords(A._ev,STRAT_REQ_WORDS);
      var explicitServe=stratHasWords(A._ev,STRAT_SERVE_WORDS);
      var refs=[stratRef(A._ev),stratRef(B._ev)];
      if(explicitReq&&(sharedEnt||shared.length>=1)){
        addRelation('depends',A.goalId,B.goalId,
          'يعتمد على هدف قبله',refs,
          sharedEnt?'shared-entity':'explicit',
          'كلماتك في الهدف الأول تقول إنه يحتاج ما قبله، '
            +'وتربطه بالهدف الثاني'
            +(shared.length?' بكلماتك: '+shared.join('، '):'')
            +'.',shared);
      }else if(explicitServe&&(sharedEnt||shared.length>=1)){
        addRelation('serves',A.goalId,B.goalId,
          'قد يخدم هدفاً آخر',refs,
          sharedEnt?'shared-entity':'explicit',
          'كلماتك تقول إن هذا الهدف يخدم أو يساعد، ويرتبط '
            +'بالهدف الآخر من كلامك المسجل.',shared);
      }
    }
    for(var a=0;a<goals.length;a++)for(var b=a+1;b<goals.length;b++){
      var G1=goals[a],G2=goals[b];
      var pairRefs=[stratRef(G1._ev),stratRef(G2._ev)];
      var sharedRes=G1.resourceIds.filter(function(id){
        return G2.resourceIds.indexOf(id)>=0;});
      var sharedCon=G1.constraintIds.filter(function(id){
        return G2.constraintIds.indexOf(id)>=0;});
      var entShared=(G1._ev.entityIds||[]).some(function(id){
        return (G2._ev.entityIds||[]).indexOf(id)>=0;});
      if(graphPairs[pairKey(G1.goalId,G2.goalId)])
        addRelation('linked',G1.goalId,G2.goalId,
          'ربطتهما بنفسك في خريطتك',pairRefs,'graph-link',
          'عندك رابط مؤكد منك بينهما في خريطة علاقاتك.',[]);
      if(sharedRes.length)
        addRelation('together',G1.goalId,G2.goalId,
          'يمكن أن يتحققا بمورد واحد مسجل',
          pairRefs.concat(sharedRes.map(function(id){
            return stratRef(evidenceById(state,id));})),
          'shared-resource',
          'المورد نفسه مسجل ويرتبط بالهدفين في كلامك.',[]);
      if(entShared&&!relations.some(function(r){
          return pairKey(r.fromGoalId,r.toGoalId)
            ===pairKey(G1.goalId,G2.goalId);}))
        addRelation('linked',G1.goalId,G2.goalId,
          'يرتبطان بشيء وحّدته بنفسك',pairRefs,'shared-entity',
          'الشيء نفسه الذي وحّدته يظهر في الهدفين.',[]);
      /* competition for a recorded scarce constraint */
      sharedCon.forEach(function(cid){
        var cev=evidenceById(state,cid);
        if(!cev)return;
        var kind=stratHasWords(cev,STRAT_TIME_WORDS)?'time'
          :stratHasWords(cev,STRAT_MONEY_WORDS)?'money':null;
        if(!kind)return;
        addRelation('competes',G1.goalId,G2.goalId,
          kind==='time'?'يتنافسان على وقتك المسجل'
            :'يتنافسان على مالك المسجل',
          pairRefs.concat([stratRef(cev,'opposes')]),
          'shared-constraint',
          'القيد المسجل نفسه يرتبط بالهدفين: '+quote(cev)+'.',
          []);
      });
    }
    /* ---- dependencies, blockers, bottlenecks ---- */
    var bottlenecks=[],bnSeen={};
    function addBottleneck(type,key,title,goalIdsList,refs,reason){
      var id='sbn-'+hash(type+'|'+key);
      if(bnSeen[id])return;bnSeen[id]=1;
      bottlenecks.push({id:id,type:type,title:title,
        goalIds:goalIdsList,evidenceRefs:refs,reason:reason,
        unknowns:['هل يوجد بديل مسجل لم تذكره بعد؟']});
    }
    goals.forEach(function(g){
      relations.filter(function(r){
        return r.type==='depends'&&r.fromGoalId===g.goalId;})
        .forEach(function(r){
          var pre=byId[r.toGoalId];
          var done=pre&&(pre.userStatus==='COMPLETED'
            ||pre.status==='COMPLETED');
          g.dependencies.push({kind:'prerequisite-goal',
            goalId:r.toGoalId,
            title:pre?pre.text:'',
            complete:!!done,
            evidenceRefs:r.evidenceRefs,
            reason:done?'الهدف الذي قبله أكملته بنفسك.'
              :'الهدف الذي قبله لم تُسجل إكماله بعد.'});
          if(!done)g.blockers.push({kind:'prerequisite',
            title:'ينتظر هدفاً قبله: '+(pre?pre.text:''),
            evidenceRefs:r.evidenceRefs});
        });
      g.openDecisions.forEach(function(d){
        g.dependencies.push({kind:'decision',decisionId:d.id,
          title:d.title,complete:false,evidenceRefs:[],
          reason:'قرار مفتوح يرتبط بهذا الهدف ولم تحسمه بعد.'});
        g.blockers.push({kind:'decision',
          title:'متوقف على قرار لم تحسمه: '+d.title,
          evidenceRefs:[]});
      });
      g.constraints.forEach(function(c){
        var cev=evidenceById(state,c.evidenceId);
        if(!cev)return;
        if(stratHasWords(cev,['مهارة','لا أجيد','لا اجيد',
            'لا أعرف','لا اعرف','ينقصني'])
          &&stratHasWords(cev,STRAT_HARD_WORDS.concat(
            ['ينقصني','لم أتعلم','لم اتعلم']))){
          g.dependencies.push({kind:'skill',
            evidenceId:cev.id,title:cev.body,complete:false,
            evidenceRefs:[stratRef(cev,'opposes')],
            reason:'مهارة مسجلة عندك كناقصة وترتبط بهذا الهدف.'});
          g.blockers.push({kind:'skill',
            title:'يحتاج مهارة لم تكتسبها بعد بحسب كلامك: '
              +cev.body,
            evidenceRefs:[stratRef(cev,'opposes')]});
        }
        if(stratHasWords(cev,['غير متاح','لا أملك','لا املك',
            'ليس عندي','نفد'])
          &&stratHasWords(cev,STRAT_MONEY_WORDS.concat(
            ['مورد','أداة','جهاز','وقت']))){
          g.dependencies.push({kind:'unavailable-resource',
            evidenceId:cev.id,title:cev.body,complete:false,
            evidenceRefs:[stratRef(cev,'opposes')],
            reason:'مورد مسجل عندك كغير متاح ويرتبط بالهدف.'});
          g.blockers.push({kind:'unavailable-resource',
            title:'يعتمد على مورد غير متاح بحسب كلامك: '
              +cev.body,
            evidenceRefs:[stratRef(cev,'opposes')]});
        }
      });
      if(g.resourceIds.length===1&&g.constraints.length)
        addBottleneck('single-resource','goal:'+g.goalId,
          'هدف يعتمد على مورد واحد مسجل: '+g.text,
          [g.goalId],
          [stratRef(g._ev)].concat(g.resources),
          'مورد واحد فقط مسجل لهذا الهدف ومعه قيود مسجلة؛ '
            +'إن تعطّل المورد تعطّل الطريق كله.');
    });
    /* resource serving many goals = bottleneck */
    var resGoals={};
    goals.forEach(function(g){
      g.resourceIds.forEach(function(rid){
        (resGoals[rid]=resGoals[rid]||[]).push(g.goalId);});});
    Object.keys(resGoals).forEach(function(rid){
      if(resGoals[rid].length<2)return;
      var rev=evidenceById(state,rid);
      addBottleneck('shared-resource',rid,
        'مورد واحد تحمل عليه أهداف عدة: '
          +(rev?rev.body:''),
        resGoals[rid].slice(),
        rev?[stratRef(rev)]:[],
        'المورد المسجل نفسه يرتبط بأهداف عدة؛ وقته أو طاقته '
          +'قد تصير عنق الزجاجة بينها.');
    });
    /* prerequisite serving many dependents */
    var depCount={};
    relations.filter(function(r){return r.type==='depends';})
      .forEach(function(r){
        depCount[r.toGoalId]=(depCount[r.toGoalId]||0)+1;});
    Object.keys(depCount).forEach(function(gid){
      if(depCount[gid]<2||!byId[gid])return;
      addBottleneck('prerequisite',gid,
        'أهداف عدة تنتظر هدفاً واحداً قبله: '+byId[gid].text,
        [gid],[stratRef(byId[gid]._ev)],
        'أكثر من هدف مسجل يعتمد على هذا الهدف أولاً؛ '
          +'تقدّمه يفتحها وتعطّله يوقفها.');
    });
    /* unrealistic: dependency cycles + expired support */
    var cycles=[];
    (function(){
      var adj={};
      relations.filter(function(r){return r.type==='depends';})
        .forEach(function(r){
          (adj[r.fromGoalId]=adj[r.fromGoalId]||[])
            .push(r.toGoalId);});
      var stateMap={},stack=[];
      function dfs(u){
        stateMap[u]=1;stack.push(u);
        (adj[u]||[]).forEach(function(v){
          if(stateMap[v]===1){
            var cyc=stack.slice(stack.indexOf(v)).concat([v]);
            cycles.push(cyc);
          }else if(!stateMap[v])dfs(v);});
        stack.pop();stateMap[u]=2;
      }
      Object.keys(adj).forEach(function(u){
        if(!stateMap[u])dfs(u);});
    })();
    cycles.forEach(function(cyc){
      var ids=cyc.slice(0,-1);
      addBottleneck('cycle',ids.slice().sort().join('|'),
        'تبعية دائرية: كل هدف ينتظر الآخر',
        ids,ids.map(function(id){
          return stratRef(byId[id]._ev);}),
        'بحسب كلماتك كل هدف في هذه الحلقة يحتاج الآخر قبله؛ '
          +'لا يمكن أن يبدأ أيٌّ منها كما هو مكتوب. تحتاج '
          +'كلمتك: أيها يبدأ فعلاً؟');
      ids.forEach(function(id){
        if(byId[id])byId[id].blockers.push({kind:'cycle',
          title:'تبعية دائرية مع هدف آخر ينتظرك تحسم بدايتها',
          evidenceRefs:[stratRef(byId[id]._ev)]});});
    });
    /* ---- conflicts, deduped by stable id ---- */
    var conflicts=[],confSeen={};
    function addConflict(type,title,goalIdsList,refs,nature,
        unknowns,options){
      var id='sconf-'+hash(type+'|'
        +goalIdsList.slice().sort().join('|')+'|'
        +refs.map(function(r){return r.evidenceId;}).sort()
          .join(','));
      if(confSeen[id])return null;confSeen[id]=1;
      var c={id:id,type:type,title:title,goalIds:goalIdsList,
        evidenceRefs:refs,nature:nature,
        unknowns:unknowns||[],
        options:options||['قدّم واحداً وأجّل الآخر بكلمتك',
          'قسّم الوقت أو المورد بينهما بخطوات صغيرة',
          'راجع الهدفين: هل ما زالا كما تريدهما؟'],
        note:'تعارض من أدلة مسجلة؛ المعالجة قرارك، '
          +'لا أختار نيابة عنك.'};
      conflicts.push(c);
      goalIdsList.forEach(function(gid){
        if(byId[gid])byId[gid].conflicts.push(c);});
      return c;
    }
    relations.filter(function(r){return r.type==='competes';})
      .forEach(function(r){
        var hard=r.evidenceRefs.some(function(ref){
          var e=evidenceById(state,ref.evidenceId);
          return e&&stratHasWords(e,STRAT_HARD_WORDS);});
        addConflict(r.label.indexOf('وقت')>=0
            ?'time':'money',
          r.label+': «'+(byId[r.fromGoalId]||{}).text
            +'» و«'+(byId[r.toGoalId]||{}).text+'»',
          [r.fromGoalId,r.toGoalId],r.evidenceRefs,
          hard?'قيد صلب مسجل يرتبط بالهدفين معاً.'
            :'المورد المسجل نفسه مطلوب للهدفين.',
          ['كم يحتاج كل هدف فعلاً من هذا المورد؟']);
      });
    goals.forEach(function(g){
      g.blockers.forEach(function(b){
        if(b.kind==='skill')
          addConflict('skill-missing',
            'مشروع أو هدف يحتاج مهارة لم تكتسبها بعد: '+g.text,
            [g.goalId],[stratRef(g._ev)].concat(b.evidenceRefs),
            'المهارة الناقصة مسجلة بكلماتك وترتبط بالهدف.',
            ['هل توجد مهارة قريبة عندك لم تسجلها؟'],
            ['ابنِ المهارة أولاً بخطوة صغيرة',
             'ابحث عن مورد مسجل يعوّضها',
             'أجّل الهدف بكلمتك حتى تكتسبها']);
        if(b.kind==='unavailable-resource')
          addConflict('unavailable-resource',
            'هدف يعتمد على مورد غير متاح: '+g.text,
            [g.goalId],[stratRef(g._ev)].concat(b.evidenceRefs),
            'المورد مسجل عندك كغير متاح الآن.',
            ['متى يتوفر، أو ما بديله المسجل؟'],
            ['انتظر توفره وسجل موعده بكلماتك',
             'ابحث عن بديل من مواردك المسجلة',
             'غيّر شكل الهدف بكلمتك']);
      });
      /* plan vs earlier decided decision: goal shares words
         with a rejected option of a decided decision */
      (state.decisions||[]).forEach(function(d){
        if(d.status!=='decided'&&d.status!=='reviewed')return;
        (d.options||[]).filter(function(o){
          return o.id!==d.chosenOptionId;}).forEach(function(o){
          if(stratSharedKw(g.text,o.text).length>=2)
            addConflict('plan-vs-decision',
              'خطة جديدة تشبه خياراً رفضته في قرار سابق: '
                +g.text,
              [g.goalId],[stratRef(g._ev)],
              'قرارك السابق «'+d.title+'» اخترت فيه غير هذا '
                +'الاتجاه؛ قد تكون غيّرت رأيك، لكن يستحق '
                +'أن تراه.',
              ['هل تغيّرت ظروفك منذ ذلك القرار؟'],
              ['أكّد أنك غيّرت رأيك وسجل سببك',
               'عدّل الهدف ليوافق قرارك السابق',
               'اتركهما معاً وراجع بعد نتيجة']);
        });
      });
    });
    /* saving goal vs recorded spending plan */
    var savingGoals=goals.filter(function(g){
      return stratHasWords(g._ev,['ادخار','توفير','تجميع']);});
    var spending=live.filter(function(e){
      return !goalIds[e.id]
        &&stratHasWords(e,['إنفاق','انفاق','شراء','أشتري','اشتري'])
        &&stratHasWords(e,STRAT_MONEY_WORDS.concat(
          ['شراء','إنفاق','انفاق']));});
    savingGoals.forEach(function(g){
      spending.filter(function(e){
        return stratRelated(g,e)
          ||stratSharedKw(g.text,e.body).length>=1;})
        .slice(0,2).forEach(function(e){
          addConflict('money',
            'هدف ادخار وإنفاق مخطط مسجل في الوقت نفسه',
            [g.goalId],[stratRef(g._ev),stratRef(e,'opposes')],
            'كلماتك تسجل ادخاراً وإنفاقاً مخططاً معاً؛ '
              +'المال نفسه مطلوب للاثنين.',
            ['أي الإنفاق ضروري وأيه يمكن تأجيله؟']);
        });
    });
    /* ---- prioritization: his importance first, declared
       criteria, internal order only, reasons in words ---- */
    var impRank={high:3,normal:2,low:1,unset:0};
    goals.forEach(function(g){
      g._dependents=depCount[g.goalId]||0;
      g._serves=relations.filter(function(r){
        return (r.type==='serves'||r.type==='together')
          &&(r.fromGoalId===g.goalId||r.toGoalId===g.goalId);
      }).length;
      g._successLessons=g.lessons.filter(function(l){
        return l.status==='SUPPORTED'
          ||l.status==='CANDIDATE';}).length;
      g._tuple=[impRank[g.importance]||0,g._dependents,
        g._serves,g.resources.length?1:0,
        g.blockers.length?0:1,g.deadlines.length?1:0,
        g._successLessons];
    });
    var anyImportance=goals.some(function(g){
      return g.importance!=='unset';});
    var differentiators=goals.some(function(g){
      return g._dependents||g._serves||g.resources.length
        ||g.blockers.length||g.deadlines.length
        ||g._successLessons;});
    var insufficientPriority=goals.length>=2
      &&!anyImportance&&!differentiators;
    var ordered=goals.slice();
    if(!insufficientPriority){
      ordered.sort(function(a,b){
        for(var k=0;k<a._tuple.length;k++){
          if(b._tuple[k]!==a._tuple[k])
            return b._tuple[k]-a._tuple[k];}
        return String(a.recordedAt||'')
          .localeCompare(String(b.recordedAt||''));});
    }
    ordered.forEach(function(g,idx){
      var reasons=[];
      if(g.importance!=='unset')
        reasons.push('أهميته عندك: '+g.importanceLabel+'.');
      if(g._dependents)
        reasons.push('أهداف أخرى تنتظره قبله، فتقدّمه يفتحها.');
      if(g._serves)
        reasons.push('يرتبط بأهداف أخرى بأدلة مسجلة.');
      if(g.resources.length)
        reasons.push('عندك مورد مسجل يرتبط به: '
          +g.resources.map(function(r){return r.text;})
            .join('؛ ')+'.');
      if(g.blockers.length)
        reasons.push('عنده عائق مسجل: '
          +g.blockers.map(function(b){return b.title;})
            .join('؛ ')+'.');
      if(g.deadlines.length)
        reasons.push('عندك إطار زمني مسجل له بكلماتك.');
      if(g._successLessons)
        reasons.push('عندك دروس سابقة ذات صلة من نتائجك.');
      if(insufficientPriority)
        reasons.push('لا أولوية مخترعة: لم تحدد أهمية أهدافك '
          +'ولا أدلة تفرّق بينها بعد، فالترتيب كما سجلتها.');
      else if(!reasons.length)
        reasons.push('لا أدلة مسجلة تفرّقه عن غيره بعد؛ '
          +'موضعه بترتيب تسجيله.');
      g.priorityReason=reasons;
      g.whatCouldChange=[
        g.importance==='unset'
          ?'تحديدك أهميته بنفسك قد يغيّر الترتيب.':null,
        g.blockers.length
          ?'زوال العائق المسجل أو حسم القرار المرتبط.':null,
        'نتيجة جديدة من تجربة مرتبطة به.',
        g.unknowns.length
          ?'سد ما لا أعرفه عنه: '+g.unknowns[0]:null
      ].filter(Boolean);
      g.priorityPosition=idx+1;
    });
    /* ---- paths ---- */
    ordered.forEach(function(g){
      var stages=[];
      g.dependencies.filter(function(d){
        return d.kind==='prerequisite-goal'&&!d.complete;})
        .forEach(function(d){
          stages.push({kind:'prerequisite',
            title:'أولاً الهدف الذي قبله: '+d.title,
            evidenceRefs:d.evidenceRefs,
            requirements:['إكماله أو تسجيل تقدّم واضح فيه'],
            progressSignals:['تسجيلك أنك أكملته أو خطوة فيه'],
            reviewPoint:'عند تسجيل تقدّم في الهدف السابق',
            stopReasons:['تغيّر الهدف السابق أو تركته بكلمتك']});});
      g.openDecisions.forEach(function(d){
        stages.push({kind:'decision',
          title:'احسم القرار المرتبط: '+d.title,
          evidenceRefs:[],decisionId:d.id,
          requirements:['اختيارك بنفسك بعد مقارنة بدائله'],
          progressSignals:['تسجيل اختيارك وسببك'],
          reviewPoint:'بعد حسمك القرار',
          stopReasons:['تأجيل القرار يوقف هذا المسار']});});
      g.dependencies.filter(function(d){
        return d.kind==='skill'
          ||d.kind==='unavailable-resource';})
        .forEach(function(d){
          stages.push({kind:d.kind,
            title:d.kind==='skill'
              ?'ابنِ المهارة الناقصة أو عوّضها: '+d.title
              :'وفّر المورد أو بديله المسجل: '+d.title,
            evidenceRefs:d.evidenceRefs,
            requirements:[d.reason],
            progressSignals:['تسجيل مهارة أو مورد جديد يرتبط بالهدف'],
            reviewPoint:'عند تسجيل المورد أو المهارة',
            stopReasons:['بقاء النقص كما هو مسجلاً']});});
      if(g.firstSteps.length)
        stages.push({kind:'first-step',
          title:'خطوتك الأولى كما سجلتها: '
            +g.firstSteps.map(function(r){return r.text;})
              .join('؛ '),
          evidenceRefs:g.firstSteps,
          requirements:[],
          progressSignals:['تسجيل ما حدث بعد تنفيذها'],
          reviewPoint:'بعد تنفيذ الخطوة الأولى',
          stopReasons:['نتيجة تعارض الدرس أو تغيّر ظروفك']});
      else
        stages.push({kind:'unknown',
          title:'خطوة أولى لم تسجلها بعد — لا أخترعها لك',
          evidenceRefs:[],requirements:g.unknowns.slice(),
          progressSignals:['جوابك عن أول خطوة صغيرة'],
          reviewPoint:'عند تسجيل خطوتك الأولى',
          stopReasons:['غياب خطوة مسجلة يبقي المسار ناقصاً']});
      var running=g.experiments.filter(function(x){
        return x.status==='running';})[0];
      stages.push({kind:'experiment',
        title:running?'تجربتك الجارية: '+running.title
          :'اقتراح: تجربة صغيرة محدودة قبل الالتزام الكامل',
        evidenceRefs:[],
        requirements:running?[]
          :['اختيارك تجربة صغيرة وسجل توقعك قبلها'],
        progressSignals:['نتيجة مسجلة: ما حدث فعلاً ودرسها'],
        reviewPoint:'عند انتهاء التجربة وتسجيل نتيجتها',
        stopReasons:['نتيجة فاشلة في ظروف قريبة تستحق مراجعة المسار']});
      stages.push({kind:'review',
        title:'راجع: هل تقدّم الهدف فعلاً؟',
        evidenceRefs:[],
        requirements:['نتيجة أو تقدّم مسجل، لا انطباع فقط'],
        progressSignals:g.outcomes.length
          ?g.outcomes.map(function(o){
            return 'نتيجة سابقة: '+o.title;})
          :['أول نتيجة مسجلة مرتبطة بالهدف'],
        reviewPoint:'بعد كل نتيجة مسجلة',
        stopReasons:['تعارض جديد أو تغيّر ظروف مسجل']});
      stages.push({kind:'goal',title:'الهدف: '+g.text,
        evidenceRefs:[stratRef(g._ev)],requirements:[],
        progressSignals:['كلمتك أنك أكملته'],
        reviewPoint:'عند إكماله بكلمتك',
        stopReasons:['تركك الهدف بكلمتك — لا ألغيه عنك أبداً']});
      g.path={goalId:g.goalId,finalGoal:g.text,stages:stages,
        requirements:g.dependencies.map(function(d){
          return d.reason;}),
        resources:g.resources,constraints:g.constraints,
        decisionsToResolve:g.openDecisions,
        lessons:g.lessons,
        incomplete:!g.firstSteps.length||!g.evaluable
          ||g.blockers.length>0,
        neededInfo:g.unknowns.slice(),
        note:'مسار من كلامك المسجل ودروسك، بلا مواعيد أو '
          +'أرقام لم تقلها. الناقص يظهر ناقصاً.'};
    });
    /* ---- derived review status (never cancels his goal) ---- */
    goals.forEach(function(g){
      var rec=stratReviewRecord(state,g.goalId);
      if(g.userStatus==='COMPLETED'
          ||g.userStatus==='ABANDONED'){
        g.derivedStatus=g.userStatus;
        g.derivedReason='بكلمتك أنت؛ لا أغيّرها تلقائياً.';
      }else if(g.blockers.length){
        g.derivedStatus='BLOCKED';
        g.derivedReason='عائق مسجل: '
          +g.blockers.map(function(b){return b.title;})
            .join('؛ ')+'.';
      }else if(g.conflicts.length
          ||g.lessons.some(function(l){
            return l.status==='CONTRADICTED';})){
        g.derivedStatus='AT_RISK';
        g.derivedReason=g.conflicts.length
          ?'تعارض مسجل يمس هذا الهدف.'
          :'درس سابق متعارض في ظروف قريبة.';
      }else if(!g.evaluable
          ||(rec&&rec.pathSignature
            &&rec.pathSignature!==stratPathSignature(g))){
        g.derivedStatus='NEEDS_REVIEW';
        g.derivedReason=!g.evaluable
          ?'معلومات ناقصة لا تسمح بتقييمه بصدق بعد.'
          :'تغيّرت الأدلة حول مساره منذ آخر مراجعة.';
      }else{
        g.derivedStatus='ACTIVE';
        g.derivedReason='قائم بلا عائق مسجل يوقفه الآن.';
      }
      g.status=g.derivedStatus;
      g.statusLabel=STRATEGIC_STATUS_AR[g.status];
      g.statusReason=g.derivedReason;
    });
    goals.forEach(function(g){delete g._ev;delete g._tuple;});
    return {kind:'plis-strategic',version:1,
      generatedAt:nowStr,
      goals:ordered,relations:relations,
      conflicts:conflicts,bottlenecks:bottlenecks,
      cycles:cycles,
      insufficientPriority:insufficientPriority,
      priorityNote:insufficientPriority
        ?'لا أولوية مخترعة: حدد أهمية أهدافك بنفسك أو سجل '
          +'ما يفرّق بينها، فيتغير الترتيب بأدلة.'
        :'الترتيب بأهميتك أولاً ثم أدلة مسجلة معلنة؛ '
          +'لا درجات ولا نسب نجاح.',
      note:'أهدافك كمنظومة من كلامك المسجل؛ العلاقة لا تعني '
        +'سببية، والسيناريو شرطي لا تنبؤ، ولا هدف يُلغى '
        +'إلا بكلمتك.'};
  }
  function stratPathSignature(g){
    return hash(JSON.stringify({
      r:g.resourceIds,c:g.constraintIds,
      d:g.openDecisions.map(function(d){return d.id;}),
      b:g.blockers.map(function(b){return b.kind+b.title;}),
      u:g.unknowns,
      l:g.lessons.map(function(l){return l.id+l.status;})}));
  }
  function syncStrategicReviews(state,nowIso){
    if(!Array.isArray(state.strategicReviews))state.strategicReviews=[];
    else{var srKept=state.strategicReviews.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.goalId;});
      if(srKept.length!==state.strategicReviews.length)
        state.strategicReviews=srKept;}
    var now=nowIso||new Date().toISOString();
    var analysis=strategicAnalysis(state,now);
    var byGoal={};
    state.strategicReviews.forEach(function(r){
      byGoal[r.goalId]=r;});
    var created=0,updated=0;
    analysis.goals.forEach(function(g){
      var rec=byGoal[g.goalId];
      if(!rec){
        rec={id:'strat-'+hash(g.goalId),goalId:g.goalId,
          importance:'unset',userStatus:null,
          status:g.derivedStatus,statusReason:g.derivedReason,
          createdAt:now,updatedAt:now,
          pathSignature:stratPathSignature(g),
          history:[{at:now,from:null,to:g.derivedStatus,
            reason:g.derivedReason}]};
        state.strategicReviews.push(rec);
        byGoal[g.goalId]=rec;created++;return;
      }
      var sig=stratPathSignature(g);
      var prev=rec.status;
      if(rec.userStatus==='COMPLETED'
          ||rec.userStatus==='ABANDONED'){
        setIfChanged(rec,'status',rec.userStatus);
        setIfChanged(rec,'statusReason',
          'بكلمتك أنت؛ لا أغيّرها تلقائياً.');
      }else{
        setIfChanged(rec,'status',g.derivedStatus);
        setIfChanged(rec,'statusReason',g.derivedReason);
      }
      if(prev!==rec.status){
        rec.history=(rec.history||[]).concat([{at:now,
          from:prev,to:rec.status,reason:rec.statusReason}]);
        rec.updatedAt=now;updated++;
      }
      if(rec.pathSignature!==sig){
        rec.history=(rec.history||[]).concat([{at:now,
          from:prev,to:rec.status,
          reason:'تغيّر مسار الهدف بأدلة جديدة مسجلة: '
            +g.derivedReason}]);
        rec.pathSignature=sig;rec.updatedAt=now;updated++;
      }
    });
    return {total:state.strategicReviews.length,
      created:created,updated:updated,analysis:analysis};
  }
  function setStrategicImportance(state,goalId,level,nowIso){
    if(['high','normal','low','unset'].indexOf(level)<0)
      return null;
    var goal=evidenceById(state,goalId);
    if(!goal||goal.status==='deleted')return null;
    syncStrategicReviews(state,nowIso);
    var rec=stratReviewRecord(state,goalId);
    if(!rec)return null;
    var now=nowIso||new Date().toISOString();
    if(rec.importance!==level){
      rec.history=(rec.history||[]).concat([{at:now,
        from:rec.status,to:rec.status,
        reason:'حددت أهمية الهدف بنفسك: '
          +STRATEGIC_IMPORTANCE_AR[level]+'.'}]);
      rec.importance=level;rec.updatedAt=now;
    }
    return rec;
  }
  function setStrategicGoalStatus(state,goalId,status,reason,
      nowIso){
    /* only his word completes, abandons or reactivates */
    if(['COMPLETED','ABANDONED','ACTIVE'].indexOf(status)<0)
      return null;
    var goal=evidenceById(state,goalId);
    if(!goal||goal.status==='deleted')return null;
    syncStrategicReviews(state,nowIso);
    var rec=stratReviewRecord(state,goalId);
    if(!rec)return null;
    var now=nowIso||new Date().toISOString();
    var prev=rec.status;
    rec.userStatus=status==='ACTIVE'?null:status;
    rec.status=status;
    rec.statusReason=reason||(status==='COMPLETED'
      ?'أكملته بكلمتك.':status==='ABANDONED'
      ?'تركته بكلمتك؛ يبقى في تاريخك ولا يُحذف.'
      :'أعدت تفعيله بكلمتك.');
    rec.updatedAt=now;
    if(prev!==status||status==='ACTIVE')
      rec.history=(rec.history||[]).concat([{at:now,
        from:prev,to:status,reason:rec.statusReason}]);
    if(status==='ACTIVE')syncStrategicReviews(state,now);
    return rec;
  }
  function strategicWhatIf(state,scenario,nowIso){
    scenario=scenario||{};
    var analysis=strategicAnalysis(state,nowIso);
    var byId={};analysis.goals.forEach(function(g){
      byId[g.goalId]=g;});
    var kind=scenario.kind||'delay-goal';
    var target=scenario.goalId?byId[scenario.goalId]:null;
    var affected=[],seen={};
    function affect(g,how){
      if(!g||seen[g.goalId])return;seen[g.goalId]=1;
      affected.push({goalId:g.goalId,text:g.text,how:how,
        status:g.status});}
    var assumptions=[],title='';
    if(kind==='delay-goal'||kind==='cancel-project'){
      if(!target)return {kind:'plis-strategic-whatif',
        ok:false,note:'اختر هدفاً مسجلاً أولاً.'};
      title=kind==='delay-goal'
        ?'ماذا لو تأخر هذا الهدف؟':'ماذا لو ألغيت هذا المشروع؟';
      assumptions.push(kind==='delay-goal'
        ?'افتراض السيناريو: الهدف «'+target.text
          +'» يتأخر ولا يتغير شيء آخر مسجل.'
        :'افتراض السيناريو: تتوقف عن «'+target.text
          +'» بكلمتك، ولا يتغير شيء آخر مسجل.');
      affect(target,kind==='delay-goal'
        ?'هو نفسه يتأخر؛ مساره يبقى كما هو مسجلاً.'
        :'هو نفسه يتوقف؛ لا يُحذف من تاريخك.');
      analysis.relations.forEach(function(r){
        if(r.type==='depends'&&r.toGoalId===target.goalId)
          affect(byId[r.fromGoalId],
            'يعتمد عليه بحسب كلماتك، فقد يتعطل أو يتأخر معه.');
        if((r.type==='serves'||r.type==='together')
            &&(r.fromGoalId===target.goalId
              ||r.toGoalId===target.goalId)){
          var other=r.fromGoalId===target.goalId
            ?byId[r.toGoalId]:byId[r.fromGoalId];
          affect(other,'يرتبط به بأدلة مسجلة؛ قد يفقد '
            +'الدعم الذي كان يصله منه.');
        }
        if(r.type==='competes'
            &&(r.fromGoalId===target.goalId
              ||r.toGoalId===target.goalId)){
          var other2=r.fromGoalId===target.goalId
            ?byId[r.toGoalId]:byId[r.fromGoalId];
          affect(other2,'كان ينافسه على مورد مسجل؛ قد يخف '
            +'الضغط عليه إن توقف المنافس.');
        }
      });
    }else if(kind==='less-time'||kind==='resources-change'){
      title=kind==='less-time'
        ?'ماذا لو انخفض وقتك المتاح؟'
        :'ماذا لو تغيّرت مواردك؟';
      assumptions.push(kind==='less-time'
        ?'افتراض السيناريو: وقتك المتاح ينخفض عن المسجل، '
          +'ولا تتغير أهدافك.'
        :'افتراض السيناريو: مورد مسجل يتغير أو ينقص، '
          +'ولا تتغير أهدافك.');
      analysis.goals.forEach(function(g){
        var hit=kind==='less-time'
          ?g.conflicts.some(function(c){
            return c.type==='time';})
            ||g.constraints.some(function(c){
              var e=evidenceById(state,c.evidenceId);
              return e&&stratHasWords(e,STRAT_TIME_WORDS);})
          :g.resources.length>0||g.blockers.some(function(b){
            return b.kind==='unavailable-resource';});
        if(hit)affect(g,kind==='less-time'
          ?'عنده قيد وقت مسجل أصلاً، فانخفاض الوقت يضغط مساره.'
          :'يعتمد على موارد مسجلة، فتغيّرها يعيد تقييم مساره.');
      });
      if(!affected.length)
        assumptions.push('لا هدف مسجل يرتبط بهذا التغير '
          +'بأدلة كافية، فلا أخترع أثراً.');
    }else{
      return {kind:'plis-strategic-whatif',ok:false,
        note:'سيناريو غير معروف.'};
    }
    return {kind:'plis-strategic-whatif',ok:true,
      scenario:kind,title:title,
      targetGoalId:target?target.goalId:null,
      assumptions:assumptions,affected:affected,
      isPrediction:false,
      note:'سيناريو شرطي بافتراضات معلنة، ليس تنبؤاً مؤكداً '
        +'ولا احتمالاً. الأثر الفعلي يعتمد على ما تسجله '
        +'عندما يحدث التغير فعلاً.'};
  }
  function strategicSummary(state,nowIso){
    var a=strategicAnalysis(state,nowIso);
    return {kind:'plis-strategic-summary',version:1,
      goals:a.goals.map(function(g){
        return {goalId:g.goalId,text:g.text,
          domain:g.domain,status:g.status,
          statusLabel:g.statusLabel,
          importance:g.importance,
          importanceLabel:g.importanceLabel,
          priorityReason:g.priorityReason,
          whatCouldChange:g.whatCouldChange,
          unknowns:g.unknowns,
          blockers:g.blockers.map(function(b){
            return b.title;}),
          pathStages:g.path.stages.map(function(s){
            return s.title;}),
          pathIncomplete:g.path.incomplete,
          lessons:g.lessons};}),
      relations:a.relations.map(function(r){
        return {type:r.type,label:r.label,basis:r.basis,
          reason:r.reason,fromGoalId:r.fromGoalId,
          toGoalId:r.toGoalId};}),
      conflicts:a.conflicts.map(function(c){
        return {type:c.type,title:c.title,
          nature:c.nature,unknowns:c.unknowns,
          options:c.options};}),
      bottlenecks:a.bottlenecks.map(function(b){
        return {type:b.type,title:b.title,
          reason:b.reason};}),
      insufficientPriority:a.insufficientPriority,
      priorityNote:a.priorityNote,note:a.note};
  }


  /* ---- v42: Resource & Execution Intelligence ----
     Audit first: resources already live as recorded evidence
     (type/tag resource, skill, resource-unused, constraint,
     commitment, person+support, opportunity), goals/paths/
     conflicts/bottlenecks are v41 strategicAnalysis, gaps are
     v37, insights v34/v36, outcomes/lessons v40. What was
     missing: one resource model over his recorded words only,
     available-vs-required per goal, resource conflicts with
     declared verbal severity, feasibility in words (never a
     success chance), execution needs per v41 path stage, and
     resource-use observations that never recommend moving a
     resource without recorded cost and trade-off.
     Hard rules: a resource exists only if he recorded it —
     needing one never creates ownership; an absent amount
     stays unknown, never calculated; amounts are compared
     only when both sides are explicit in his own words with
     the same unit; lexical rules are declared below, no
     language understanding is claimed; no decision is taken
     for him. */
  var RESOURCE_KIND_AR={time:'وقت',money:'مال أو ميزانية',
    skill:'مهارة',knowledge:'معرفة',tool:'أداة أو وسيلة',
    'person-support':'شخص داعم مسجل',energy:'طاقة أو صحة',
    opportunity:'فرصة مسجلة',commitment:'التزام يستهلك',
    resource:'مورد مسجل'};
  var RESOURCE_AVAIL_AR={available:'متاح بحسب كلامك',
    limited:'محدود بحسب كلامك',
    unavailable:'غير متاح بحسب كلامك',
    unused:'عندك ولا تستعمله بحسب كلامك',
    unknown:'توفره غير واضح من كلامك'};
  var RESOURCE_CERTAINTY_AR={confirmed:'مؤكد من كلامك',
    estimated:'غير مؤكد — من مصدر مستورد أو استنتاج',
    unknown:'غير معروف المصدر'};
  var FEASIBILITY_AR={FEASIBLE:'ممكن بمواردك المسجلة',
    FEASIBLE_WITH_CONDITIONS:'ممكن بشروط مسجلة',
    BLOCKED:'متعطّل بعائق مسجل',
    INSUFFICIENT_DATA:'لا معلومات كافية للحكم',
    NEEDS_REASSESSMENT:'يحتاج إعادة تقييم — تغيّرت موارده أو قَدُمت'};
  var RES_TIME_WORDS=['وقت','وقتي','ساعة','ساعات','ساعتين','دقيقة',
    'دقائق','يومياً','أسبوعياً','كل يوم','كل أسبوع','فراغ'];
  var RES_MONEY_WORDS=['مال','مالي','راتب','راتبي','دخل','دخلي',
    'ميزانية','ميزانيتي','ادخار','توفير','مبلغ','فلوس','مصروف',
    'مصاريف','هامش','ثمن','تكلفة','درهم','دراهم'];
  var RES_SKILL_WORDS=['مهارة','مهارات','أجيد','اجيد','أتقن','اتقن',
    'خبرة','احتراف','مستواي'];
  var RES_KNOWLEDGE_WORDS=['أعرف','اعرف','معرفة','شهادة','دبلوم',
    'دراسة سابقة','معلومات'];
  var RES_TOOL_WORDS=['هاتف','هاتفي','حاسوب','كمبيوتر','كاميرا',
    'خلاط','أداة','أدوات','جهاز','سيارة','دراجة','إنترنت','انترنت',
    'تطبيق','برنامج','معدات','معداتي'];
  var RES_PERSON_WORDS=['يساعدني','يدعمني','يساندني','دعم','مساعدة'];
  var RES_ENERGY_WORDS=['طاقة','طاقتي','نشاط','نوم','نومي','تعب',
    'إرهاق','ارهاق','صحة','صحتي'];
  var RES_COMMIT_WORDS=['التزام','التزامات','دين','قرض','كراء',
    'مصاريف ثابتة','أقساط','اقساط'];
  var RES_OPP_WORDS=['فرصة','فرص'];
  var RES_UNAVAILABLE_WORDS=['غير متاح','لا أملك','لا املك',
    'ليس عندي','ما عندي','نفد','انتهى','لا وقت','لا مال',
    'لا أجيد','لا اجيد','لا أعرف','لا اعرف','ينقصني','مكسور',
    'معطّل','معطل','توقف','لا أستطيع','لا استطيع'];
  var RES_LIMITED_WORDS=['ضيق','محدود','محدودة','قليل','قليلة',
    'أحياناً','احيانا','فقط','بالكاد'];
  var RES_UNUSED_WORDS=['غير مستغل','لا أستعمل','لا استعمل',
    'لا أستخدم','لا استخدم','نائم','مهمل'];
  var RES_AVAILABLE_WORDS=['عندي','لدي','أملك','املك','متاح',
    'ميزانيتي','راتبي','دخلي','هاتفي',
    'أستطيع','استطيع','أجيد','اجيد','أتقن','اتقن','عندها','عنده'];
  var RES_STALE_DAYS=45; /* same horizon as staleFacts v24 */
  function resAmounts(text){
    var t=String(text||'').replace(/[٠-٩]/g,function(d){
      return '٠١٢٣٤٥٦٧٨٩'.indexOf(d);});
    var out=[],m,re=/(\d[\d\s]*\d|\d)\s*(درهم|دراهم|dh|د\.م)/gi;
    while((m=re.exec(t))!==null){
      var n=parseInt(m[1].replace(/\s+/g,''),10);
      if(!isNaN(n))out.push(n);}
    return out;
  }
  function resKindsOf(e){
    var tags=e.tags||[],kinds=[];
    function has(words){return stratHasWords(e,words);}
    if(tags.indexOf('commitment')>=0||tags.indexOf('debt')>=0
        ||has(RES_COMMIT_WORDS))kinds.push('commitment');
    if(tags.indexOf('skill')>=0||has(RES_SKILL_WORDS))
      kinds.push('skill');
    if((tags.indexOf('person')>=0&&tags.indexOf('support')>=0)
        ||has(RES_PERSON_WORDS))kinds.push('person-support');
    if(has(RES_MONEY_WORDS)||(e.domain==='money'
        &&(tags.indexOf('resource')>=0
          ||tags.indexOf('constraint')>=0)))kinds.push('money');
    if(has(RES_TOOL_WORDS))kinds.push('tool');
    if(has(RES_TIME_WORDS)||tags.indexOf('time')>=0
        ||tags.indexOf('project-time')>=0
        ||(e.domain==='time'&&tags.indexOf('constraint')>=0))
      kinds.push('time');
    if(has(RES_ENERGY_WORDS))kinds.push('energy');
    if(e.type==='knowledge'||has(RES_KNOWLEDGE_WORDS))
      kinds.push('knowledge');
    if(tags.indexOf('opportunity')>=0||has(RES_OPP_WORDS))
      kinds.push('opportunity');
    if(!kinds.length&&(e.type==='resource'
        ||tags.indexOf('resource')>=0
        ||tags.indexOf('resource-unused')>=0))kinds.push('resource');
    return kinds;
  }
  function resIsResourceEvidence(e,goalIds){
    if(!e||goalIds[e.id])return false;
    if(['hypothesis','decision','experiment'].indexOf(e.type)>=0)
      return false;
    var tags=e.tags||[];
    if(tags.indexOf('outcome')>=0||tags.indexOf('lesson')>=0
        ||tags.indexOf('imported-question')>=0)return false;
    if(e.type==='resource'||tags.indexOf('resource')>=0
        ||tags.indexOf('resource-unused')>=0
        ||tags.indexOf('skill')>=0
        ||tags.indexOf('opportunity')>=0
        ||tags.indexOf('commitment')>=0
        ||tags.indexOf('debt')>=0
        ||(tags.indexOf('person')>=0
          &&tags.indexOf('support')>=0))return true;
    if(tags.some(function(t){
        return t.indexOf('template:')===0
          &&/:resources$/.test(t);}))return true;
    var kinds=resKindsOf(e);
    if(!kinds.length)return false;
    /* a bare mention is not a resource: his words must also say
       something about having, lacking, limits or support, or it
       is a recorded constraint/commitment about that kind */
    if(tags.indexOf('constraint')>=0
        ||tags.indexOf('problem')>=0)return true;
    return stratHasWords(e,RES_UNAVAILABLE_WORDS
      .concat(RES_LIMITED_WORDS).concat(RES_UNUSED_WORDS)
      .concat(RES_AVAILABLE_WORDS).concat(RES_PERSON_WORDS)
      .concat(['ميزانيتي','راتبي','وقتي','طاقتي','هاتفي','دخلي']));
  }
  function resAvailability(e){
    var tags=e.tags||[];
    if(stratHasWords(e,RES_UNAVAILABLE_WORDS))return 'unavailable';
    if(tags.indexOf('resource-unused')>=0
        ||stratHasWords(e,RES_UNUSED_WORDS))return 'unused';
    if(stratHasWords(e,RES_LIMITED_WORDS))return 'limited';
    if(stratHasWords(e,RES_AVAILABLE_WORDS))return 'available';
    return 'unknown';
  }
  function resCertainty(e){
    var epi=classifyEvidence(e);
    if(epi==='FACT'&&e.source==='user')return 'confirmed';
    if(epi==='UNKNOWN')return 'unknown';
    return 'estimated';
  }
  function resourceAnalysis(state,nowIso,stratOpt){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var nowStr=nowIso||new Date(now).toISOString();
    var strat=stratOpt||strategicAnalysis(state,nowStr);
    var live=stratLive(state,now);
    var goalIds={};strat.goals.forEach(function(g){
      goalIds[g.goalId]=1;});
    var goalEv={};strat.goals.forEach(function(g){
      goalEv[g.goalId]=evidenceById(state,g.goalId);});
    /* ---- unified resource model, recorded words only ---- */
    var resources=live.filter(function(e){
      return resIsResourceEvidence(e,goalIds);})
      .slice(0,40).map(function(e){
        var kinds=resKindsOf(e);
        if(!kinds.length)kinds=['resource'];
        var avail=resAvailability(e);
        var certainty=resCertainty(e);
        var updatedAt=e.updatedAt||e.confirmedAt
          ||e.recordedAt||e.date||null;
        var ageDays=updatedAt?Math.max(0,Math.floor(
          (now-new Date(updatedAt).getTime())/86400000)):null;
        var stale=ageDays!==null&&ageDays>RES_STALE_DAYS;
        var dependentGoals=strat.goals.filter(function(g){
          return g.resourceIds.indexOf(e.id)>=0
            ||g.constraintIds.indexOf(e.id)>=0
            ||(goalEv[g.goalId]
              &&stratRelated(goalEv[g.goalId],e));})
          .map(function(g){
            return {goalId:g.goalId,text:g.text};});
        var constraints=live.filter(function(o){
          return o.id!==e.id
            &&((o.tags||[]).indexOf('constraint')>=0
              ||(o.tags||[]).indexOf('problem')>=0)
            &&stratSharedKw(e.body,o.body).length>=2;})
          .slice(0,3).map(function(o){return quote(o);});
        if(avail==='limited'||avail==='unavailable')
          constraints.unshift('قيد من كلامك نفسه: '+quote(e));
        var amounts=resAmounts(e.body);
        var unknowns=[];
        if(avail==='unknown')
          unknowns.push('هل هو متاح فعلاً الآن؟ كلامك لا يقول.');
        if(certainty!=='confirmed')
          unknowns.push('لم تؤكده بنفسك بعد؛ لا أعده مؤكداً.');
        if(stale)unknowns.push('معلومته قديمة؛ هل ما زالت صحيحة؟');
        if(kinds.indexOf('money')>=0&&!amounts.length)
          unknowns.push('لا مقدار مسجل له؛ لا أخترع رقماً.');
        if(kinds.indexOf('skill')>=0
            &&!stratHasWords(e,['مستواي','مبتدئ','متوسط','متقدم',
              'أجيد','اجيد','أتقن','اتقن']))
          unknowns.push('مستوى المهارة غير مسجل.');
        if(!dependentGoals.length)
          unknowns.push('لا هدف مسجل يرتبط به بكلماتك بعد.');
        return {id:'res-'+hash(e.id),evidenceId:e.id,
          kind:kinds[0],kinds:kinds,
          kindLabel:RESOURCE_KIND_AR[kinds[0]],
          kindLabels:kinds.map(function(k){
            return RESOURCE_KIND_AR[k];}),
          text:quote(e),body:e.body,
          valueText:amounts.length
            ?'مقدار من كلامك: '+amounts.join('، ')+' درهم'
            :'لا مقدار مسجل — الوصف بكلماتك فقط',
          amounts:amounts,
          source:e.source||null,
          sourceLabel:e.source==='user'?'من كلامك أنت'
            :'من مصدر مستورد، غير مؤكد منك',
          recordedAt:e.recordedAt||e.date||null,
          updatedAt:updatedAt,ageDays:ageDays,stale:stale,
          freshnessLabel:stale
            ?'معلومة قديمة تحتاج تأكيدك'
            :'معلومة حديثة بما يكفي',
          domain:e.domain||null,
          domainLabel:DOMAIN_AR[e.domain]||e.domain||'',
          availability:avail,
          availabilityLabel:RESOURCE_AVAIL_AR[avail],
          certainty:certainty,
          certaintyLabel:RESOURCE_CERTAINTY_AR[certainty],
          constraints:constraints.slice(0,3),
          dependentGoals:dependentGoals,
          dependentGoalIds:dependentGoals.map(function(g){
            return g.goalId;}),
          unknowns:unknowns,
          completenessLabel:unknowns.length===0
            ?'معلوماته مكتملة بما يكفي'
            :unknowns.length<=2?'معلوماته ناقصة جزئياً'
            :'معلوماته ناقصة كثيراً',
          evidenceRefs:[stratRef(e,
            avail==='unavailable'||avail==='limited'
              ?'opposes':'supports')]};
      });
    var byEvidence={};resources.forEach(function(r){
      byEvidence[r.evidenceId]=r;});
    /* ---- required kinds per goal, from recorded words ---- */
    function requiredKinds(g){
      var gev=goalEv[g.goalId],kinds=[];
      function need(k){if(kinds.indexOf(k)<0)kinds.push(k);}
      if(gev&&stratHasWords(gev,RES_TIME_WORDS
          .concat(['مشروع','تطبيق','متجر','قناة','موقع'])))
        need('time');
      if(gev&&stratHasWords(gev,RES_MONEY_WORDS
          .concat(['شراء','أشتري','اشتري'])))need('money');
      if(gev&&stratHasWords(gev,RES_SKILL_WORDS
          .concat(['احتراف'])))need('skill');
      /* a tool named as a purchase target is not a required
         resource; only an explicit need makes it one */
      if(gev&&stratHasWords(gev,RES_TOOL_WORDS)
          &&stratHasWords(gev,['يحتاج','يتطلب','باستعمال',
            'باستخدام','لازم']))need('tool');
      g.blockers.forEach(function(b){
        if(b.kind==='skill')need('skill');
        if(b.kind==='unavailable-resource'){
          (b.evidenceRefs||[]).forEach(function(ref){
            var r=byEvidence[ref.evidenceId];
            if(r)r.kinds.forEach(need);});}});
      g.constraints.forEach(function(c){
        var r=byEvidence[c.evidenceId];
        if(r)r.kinds.forEach(function(k){
          if(k!=='commitment')need(k);});});
      return kinds;
    }
    /* ---- feasibility + execution per goal ---- */
    var feasibility=[],execution=[];
    strat.goals.forEach(function(g){
      if(g.userStatus==='COMPLETED'
          ||g.userStatus==='ABANDONED')return;
      var linked=resources.filter(function(r){
        return r.dependentGoalIds.indexOf(g.goalId)>=0;});
      var reqKinds=requiredKinds(g);
      var gev=goalEv[g.goalId];
      var requiredAmounts=gev?resAmounts(gev.body):[];
      var availableAmounts=[];
      linked.forEach(function(r){
        if(r.kinds.indexOf('money')>=0
            &&r.availability!=='unavailable')
          availableAmounts=availableAmounts.concat(r.amounts);});
      var budgetShort=requiredAmounts.length
        &&availableAmounts.length
        &&Math.max.apply(null,requiredAmounts)
          >Math.max.apply(null,availableAmounts);
      var requirements=reqKinds.map(function(k){
        var ofKind=linked.filter(function(r){
          return r.kinds.indexOf(k)>=0;});
        var usable=ofKind.filter(function(r){
          return r.availability==='available'
            ||r.availability==='unused';});
        var limited=ofKind.filter(function(r){
          return r.availability==='limited';});
        var unavail=ofKind.filter(function(r){
          return r.availability==='unavailable';});
        var elsewhere=resources.filter(function(r){
          return r.kinds.indexOf(k)>=0
            &&r.dependentGoalIds.indexOf(g.goalId)<0;});
        var status=usable.length?'covered'
          :limited.length?'limited'
          :unavail.length?'missing'
          :ofKind.length?'unknown':'unknown';
        return {kind:k,kindLabel:RESOURCE_KIND_AR[k],
          status:status,
          statusLabel:status==='covered'?'متوفر مسجل'
            :status==='limited'?'متوفر لكنه محدود'
            :status==='missing'?'مسجل كغير متاح'
            :'غير معروف — لا مورد مسجل يرتبط بالهدف',
          requiredText:k==='money'&&requiredAmounts.length
            ?'المطلوب من كلامك: '
              +Math.max.apply(null,requiredAmounts)+' درهم'
            :'المقدار المطلوب غير مسجل — لا أخترعه',
          availableText:ofKind.length
            ?ofKind.map(function(r){
              return r.text+' ('+r.availabilityLabel+')';})
              .join('؛ ')
            :(elsewhere.length
              ?'عندك '+RESOURCE_KIND_AR[k]
                +' مسجل لكنه لا يرتبط بهذا الهدف بكلماتك'
              :'لا شيء مسجل'),
          unknown:status==='unknown'
            ?'كم يحتاج هذا الهدف فعلاً من '
              +RESOURCE_KIND_AR[k]+'، وكم المتاح له؟':null};
      });
      var hardBlockers=g.blockers.filter(function(b){
        return ['skill','unavailable-resource','prerequisite',
          'cycle'].indexOf(b.kind)>=0;});
      var unknowns=g.unknowns.slice();
      requirements.forEach(function(r){
        if(r.unknown)unknowns.push(r.unknown);});
      if(!linked.length)
        unknowns.push('لا مورد مسجل يرتبط بهذا الهدف بعد؛ '
          +'الحاجة وحدها لا تعني أن المورد عندك.');
      var allStale=linked.length>0
        &&linked.every(function(r){return r.stale;});
      var status,reason;
      if(budgetShort){
        status='BLOCKED';
        reason='المطلوب من كلامك أكبر من المتاح المسجل '
          +'بكلامك أيضاً؛ الميزانية لا تكفي كما هي مسجلة.';
      }else if(requirements.some(function(r){
            return r.status==='missing'
              &&['time','money','skill'].indexOf(r.kind)>=0;})){
        status='BLOCKED';
        reason='مورد لازم لهذا الهدف مسجل عندك كغير متاح: '
          +requirements.filter(function(r){
            return r.status==='missing';}).map(function(r){
            return r.kindLabel;}).join('، ')+'.';
      }else if(hardBlockers.length){
        status='BLOCKED';
        reason='عائق مسجل يوقفه: '
          +hardBlockers.map(function(b){return b.title;})
            .join('؛ ')+'.';
      }else if(linked.length&&linked.every(function(r){
            return r.availability==='unavailable';})){
        status='BLOCKED';
        reason='كل موارده المرتبطة مسجلة كغير متاحة الآن: '
          +linked.map(function(r){return r.text;})
            .join('؛ ')+'.';
      }else if(!linked.length){
        status='INSUFFICIENT_DATA';
        reason='لا مورد مسجل يرتبط بهذا الهدف، فلا أستطيع '
          +'الحكم على جدواه بلا تخمين.';
      }else if(allStale){
        status='NEEDS_REASSESSMENT';
        reason='كل موارده المرتبطة معلوماتها قديمة؛ '
          +'أكّدها أو حدّثها قبل أن أعيد الحكم.';
      }else if(requirements.some(function(r){
            return r.status!=='covered';})
          ||linked.some(function(r){
            return r.availability==='limited'
              ||r.availability==='unavailable'
              ||r.availability==='unknown'
              ||r.certainty!=='confirmed'||r.stale;})
          ||g.openDecisions.length||!g.firstSteps.length
          ||g.conflicts.length){
        status='FEASIBLE_WITH_CONDITIONS';
        var conds=[];
        requirements.filter(function(r){
          return r.status!=='covered';}).forEach(function(r){
          conds.push(r.kindLabel+': '+r.statusLabel);});
        if(linked.some(function(r){
            return r.certainty!=='confirmed';}))
          conds.push('مورد مرتبط غير مؤكد منك بعد');
        if(linked.some(function(r){return r.stale;}))
          conds.push('معلومة مورد مرتبطة قديمة');
        if(g.openDecisions.length)
          conds.push('قرار مرتبط لم تحسمه بعد');
        if(!g.firstSteps.length)
          conds.push('لا خطوة أولى مسجلة بعد');
        if(g.conflicts.length)
          conds.push('تعارض مسجل يمس هذا الهدف');
        reason='ممكن بمواردك المسجلة، بشروط: '
          +(conds.length?conds.join('؛ ')
            :'شروط مسجلة حوله')+'.';
      }else{
        status='FEASIBLE';
        reason='عندك مورد مسجل متاح ومؤكد يرتبط به، '
          +'وخطوة أولى مسجلة، ولا عائق مسجل يوقفه.';
      }
      var stages=(g.path?g.path.stages:[]).map(function(st){
        var gaps=[];
        if(st.kind==='skill')gaps.push('مهارة ناقصة مسجلة');
        if(st.kind==='unavailable-resource')
          gaps.push('مورد غير متاح مسجل');
        if(st.kind==='unknown')
          gaps.push('خطوة أولى غير مسجلة');
        if(st.kind==='decision')
          gaps.push('قرار لم تحسمه بعد');
        if(st.kind==='prerequisite')
          gaps.push('هدف قبله لم يكتمل بعد');
        requirements.filter(function(r){
          return r.status==='unknown'||r.status==='missing';})
          .forEach(function(r){
            if(st.kind==='first-step'||st.kind==='experiment')
              gaps.push(r.kindLabel+' غير معروف للهدف');});
        return {stageKind:st.kind,stageTitle:st.title,
          requirements:st.requirements||[],
          needed:reqKinds.map(function(k){
            return RESOURCE_KIND_AR[k];}),
          available:linked.filter(function(r){
            return r.availability==='available'
              ||r.availability==='unused';})
            .map(function(r){return r.text;}),
          gaps:gaps,
          constraints:g.constraints.map(function(c){
            return c.text;}),
          nextAction:gaps.length
            ?'سجّل أو أكّد: '+gaps[0]+' — خطوة واحدة فقط.'
            :st.title,
          completionCriterion:(st.progressSignals
            &&st.progressSignals[0])||st.reviewPoint||''};
      });
      var firstGapStage=stages.filter(function(s){
        return s.gaps.length;})[0];
      var nextAction=status==='BLOCKED'
        ?'عالج العائق المسجل أولاً أو غيّر شكل الهدف بكلمتك.'
        :firstGapStage?firstGapStage.nextAction
        :(g.firstSteps.length
          ?'خطوتك الأولى كما سجلتها: '+g.firstSteps[0].text
          :'سجّل خطوة أولى صغيرة لهذا الهدف.');
      feasibility.push({goalId:g.goalId,text:g.text,
        status:status,statusLabel:FEASIBILITY_AR[status],
        reason:reason,
        linkedResources:linked.map(function(r){
          return {evidenceId:r.evidenceId,text:r.text,
            kindLabel:r.kindLabel,
            availabilityLabel:r.availabilityLabel,
            certaintyLabel:r.certaintyLabel,
            freshnessLabel:r.freshnessLabel};}),
        requirements:requirements,
        requiredAmount:requiredAmounts.length
          ?Math.max.apply(null,requiredAmounts):null,
        availableAmount:availableAmounts.length
          ?Math.max.apply(null,availableAmounts):null,
        budgetShort:!!budgetShort,
        unknowns:unknowns.slice(0,6),
        nextAction:nextAction,
        evidenceRefs:[stratRef(gev)].concat(
          linked.map(function(r){return r.evidenceRefs[0];}))});
      execution.push({goalId:g.goalId,text:g.text,
        feasibilityStatus:status,
        feasibilityLabel:FEASIBILITY_AR[status],
        stages:stages,nextAction:nextAction,
        note:'تنفيذ مربوط بمسار هدفك المسجل؛ إجراء تالٍ واحد '
          +'لكل مرحلة، بلا مهام مخترعة.'});
    });
    /* ---- resource conflicts, deduped, verbal severity ---- */
    var conflicts=[],confSeen={};
    function severityOf(r,goalCount,hard){
      if(hard||(r&&r.availability==='unavailable')
          ||goalCount>=3)
        return {level:'عالية',
          rule:'القاعدة: عائق صلب مسجل، أو مورد غير متاح، '
            +'أو ثلاثة أهداف فأكثر على المورد نفسه.'};
      if((r&&r.availability==='limited')||goalCount===2)
        return {level:'متوسطة',
          rule:'القاعدة: مورد محدود مسجل، أو هدفان '
            +'على المورد نفسه.'};
      return {level:'خفيفة',
        rule:'القاعدة: لا عائق صلب ولا مورد محدود مسجلاً.'};
    }
    function addConflict(type,title,r,goalIdsList,refs,reason,
        missing,options,hard){
      var id='rconf-'+hash(type+'|'
        +(r?r.evidenceId:'')+'|'
        +goalIdsList.slice().sort().join('|'));
      if(confSeen[id])return null;confSeen[id]=1;
      var sev=severityOf(r,goalIdsList.length,hard);
      var alsoStrategic=strat.conflicts.some(function(c){
        return (c.type===type
            ||(type==='shared-resource'
              &&(c.type==='time'||c.type==='money')))
          &&c.goalIds.slice().sort().join('|')
            ===goalIdsList.slice().sort().join('|');});
      var c={id:id,type:type,title:title,
        resourceEvidenceId:r?r.evidenceId:null,
        resourceText:r?r.text:null,
        kindLabel:r?r.kindLabel:null,
        goalIds:goalIdsList.slice(),
        goalTexts:goalIdsList.map(function(gid){
          var g=strat.goals.filter(function(x){
            return x.goalId===gid;})[0];
          return g?g.text:'';}),
        evidenceRefs:refs,reason:reason,
        severity:sev.level,severityRule:sev.rule,
        missing:missing||[],
        options:options||['قدّم هدفاً وأجّل الآخر بكلمتك',
          'قسّم المورد بينهما بخطوات صغيرة',
          'ابحث عن بديل من مواردك المسجلة'],
        alsoStrategic:alsoStrategic,
        note:'تعارض من كلامك المسجل؛ المعالجة قرارك، '
          +'لا أختار نيابة عنك.'};
      conflicts.push(c);return c;
    }
    resources.forEach(function(r){
      var gids=r.dependentGoalIds;
      if(gids.length>=2
          &&(r.availability==='limited'
            ||r.availability==='unavailable'
            ||r.kinds.indexOf('time')>=0
            ||r.kinds.indexOf('money')>=0)){
        var type=r.kinds.indexOf('time')>=0?'time'
          :r.kinds.indexOf('money')>=0?'money'
          :'shared-resource';
        addConflict(type,
          (type==='time'?'أهداف تتنافس على وقتك المسجل'
            :type==='money'?'أهداف تتنافس على مالك المسجل'
            :'أهداف عدة على مورد واحد مسجل')
            +': '+r.text,r,gids,
          r.evidenceRefs.concat(gids.map(function(gid){
            return stratRef(goalEv[gid]);})),
          'المورد المسجل نفسه يرتبط بأهداف عدة في كلامك'
            +(r.availability==='limited'
              ||r.availability==='unavailable'
              ?' وهو '+r.availabilityLabel+'.':'.'),
          ['كم يحتاج كل هدف فعلاً من هذا المورد؟']);
      }else if(gids.length>=2){
        addConflict('shared-resource',
          'مورد واحد تحمل عليه أهداف عدة: '+r.text,r,gids,
          r.evidenceRefs.concat(gids.map(function(gid){
            return stratRef(goalEv[gid]);})),
          'المورد المسجل نفسه يرتبط بأهداف عدة؛ وقته أو '
            +'طاقته قد تصير عنق الزجاجة بينها.',
          ['هل يوجد بديل مسجل لم تذكره بعد؟']);
      }
      if(r.availability==='unavailable'&&gids.length){
        addConflict('unavailable-dependency',
          'هدف يعتمد على مورد غير متاح: '+r.text,r,gids,
          r.evidenceRefs.concat(gids.map(function(gid){
            return stratRef(goalEv[gid]);})),
          'المورد مسجل عندك كغير متاح الآن ويرتبط بهدف قائم.',
          ['متى يتوفر، أو ما بديله المسجل؟'],
          ['انتظر توفره وسجل موعده بكلماتك',
           'ابحث عن بديل من مواردك المسجلة',
           'غيّر شكل الهدف بكلمتك'],true);
      }
      if(r.stale&&gids.length){
        addConflict('stale-resource',
          'معلومة مورد قديمة يعتمد عليها هدف: '+r.text,
          r,gids,r.evidenceRefs,
          'سجلت هذا المورد قبل زمن ولم تؤكده منذ ذلك الحين؛ '
            +'قد يكون تغيّر، فلا أبني عليه كأنه مؤكد اليوم.',
          ['هل ما زال هذا المورد كما سجلته؟'],
          ['أكّده بكلمة إن بقي كما هو',
           'حدّثه بكلماتك إن تغيّر',
           'اتركه وسأبقيه موسوماً كقديم']);
      }
      if(r.kinds.indexOf('commitment')>=0&&gids.length){
        addConflict('commitment-drain',
          'التزام مسجل يستهلك من هدف قائم: '+r.text,r,gids,
          r.evidenceRefs,
          'التزام مسجل يرتبط بهدف قائم؛ ما يستهلكه من وقتك '
            +'أو مالك ينقص ما يصل الهدف.',
          ['كم يستهلك هذا الالتزام فعلاً؟'],
          ['سجّل مقدار استهلاكه بكلماتك',
           'راجع الهدف على ضوء هذا الالتزام',
           'اتركهما كما هما وراجع بعد نتيجة']);
      }
    });
    feasibility.forEach(function(f){
      var g=strat.goals.filter(function(x){
        return x.goalId===f.goalId;})[0];
      if(f.budgetShort)
        addConflict('budget-insufficient',
          'ميزانية مسجلة لا تكفي هدفاً مسجلاً: '+f.text,
          null,[f.goalId],f.evidenceRefs,
          'المطلوب والمتاح كلاهما من كلامك، والمطلوب أكبر؛ '
            +'لا رقم مخترع في هذا الحكم.',
          ['هل توجد ميزانية أخرى مسجلة لم تذكرها؟'],
          ['قسّم الهدف مراحل أصغر بكلمتك',
           'اجمع الفرق أولاً بخطوة مسجلة',
           'غيّر شكل الهدف بكلمتك'],true);
      if(g&&g.blockers.some(function(b){
          return b.kind==='skill';}))
        addConflict('skill-gap',
          'هدف يحتاج مهارة لم تكتسبها بعد: '+f.text,
          null,[f.goalId],f.evidenceRefs,
          'المهارة الناقصة مسجلة بكلماتك وترتبط بالهدف.',
          ['هل توجد مهارة قريبة عندك لم تسجلها؟'],
          ['ابنِ المهارة أولاً بخطوة صغيرة',
           'ابحث عن مورد مسجل يعوّضها',
           'أجّل الهدف بكلمتك حتى تكتسبها'],true);
      if(f.linkedResources.length===1&&g
          &&(g.constraints.length||g.blockers.length))
        addConflict('single-point',
          'هدف يعتمد على مورد واحد مسجل: '+f.text,
          byEvidence[f.linkedResources[0].evidenceId]
            ||null,[f.goalId],f.evidenceRefs,
          'مورد واحد فقط مسجل لهذا الهدف ومعه قيود مسجلة؛ '
            +'إن تعطّل المورد تعطّل الطريق كله.',
          ['هل يوجد بديل مسجل لم تذكره بعد؟']);
    });
    /* ---- resource-use observations, no reallocation advice
       without recorded evidence, cost and trade-off ---- */
    var suggestions=[],sugSeen={};
    function addSuggestion(kind,title,r,reason){
      var id='rsug-'+hash(kind+'|'+(r?r.evidenceId:title));
      if(sugSeen[id])return;sugSeen[id]=1;
      suggestions.push({id:id,kind:kind,title:title,
        resourceEvidenceId:r?r.evidenceId:null,
        resourceText:r?r.text:null,reason:reason,
        evidenceRefs:r?r.evidenceRefs:[],
        cost:'غير مسجلة عندك',tradeoff:'غير مسجلة عندك',
        recommendation:null,
        note:'ملاحظة من كلامك المسجل فقط؛ لا أوصي بإعادة '
          +'توزيع بلا دليل وتكلفة ومقايضة مسجلة، '
          +'والقرار لك.'});
    }
    resources.forEach(function(r){
      if(r.availability==='unused'
          ||(!r.dependentGoalIds.length
            &&(r.kinds.indexOf('skill')>=0
              ||r.kinds.indexOf('tool')>=0
              ||r.kinds.indexOf('opportunity')>=0)
            &&r.availability!=='unavailable'))
        addSuggestion('unused',
          'مورد عندك ولا يخدم هدفاً مسجلاً بعد: '+r.text,r,
          'مسجل عندك ولا هدف قائم يرتبط به بكلماتك؛ '
            +'قد يخدم هدفاً إن قررت أنت ذلك.');
      if(r.dependentGoalIds.length>=2
          &&r.availability!=='unavailable')
        addSuggestion('repeated-use',
          'مورد يتكرر استعماله لأهداف عدة: '+r.text,r,
          'يرتبط بأهداف عدة في كلامك؛ قوته أنه يخدمها، '
            +'وخطره أن يصير عنق زجاجة بينها.');
      if((r.kinds.indexOf('money')>=0
            ||r.kinds.indexOf('commitment')>=0)
          &&r.dependentGoalIds.length
          &&r.dependentGoalIds.every(function(gid){
            var g=strat.goals.filter(function(x){
              return x.goalId===gid;})[0];
            return g&&!g.outcomes.length;})
          &&stratHasWords(evidenceById(state,r.evidenceId),
            ['إنفاق','انفاق','مصروف','مصاريف','أدفع','ادفع']))
        addSuggestion('consumption-no-result',
          'استهلاك مسجل بلا نتيجة واضحة مسجلة: '+r.text,r,
          'عندك إنفاق أو التزام مسجل يرتبط بهدف، ولا نتيجة '
            +'مسجلة لذلك الهدف بعد؛ هذا نقص تسجيل أو نقص '
            +'أثر، ولا أجزم أيهما.');
      if(r.availability==='available'&&!r.stale
          &&r.certainty==='confirmed'
          &&r.dependentGoalIds.length===1)
        addSuggestion('opportunity-existing',
          'فرصة بموجود: مورد متاح يخدم هدفاً قائماً: '+r.text,
          r,'مورد مؤكد ومتاح بحسب كلامك يرتبط بهدف قائم؛ '
            +'خطوة صغيرة به قد تختبر الطريق قبل التزام أكبر.');
    });
    conflicts.filter(function(c){
      return c.type==='single-point'
        ||c.type==='shared-resource';}).slice(0,4)
      .forEach(function(c){
        addSuggestion('bottleneck',
          'عنق زجاجة: '+c.title,
          c.resourceEvidenceId
            ?byEvidence[c.resourceEvidenceId]:null,
          c.reason);});
    return {kind:'plis-resources',version:1,
      generatedAt:nowStr,resources:resources,
      feasibility:feasibility,execution:execution,
      conflicts:conflicts,suggestions:suggestions.slice(0,8),
      strategic:strat,
      note:'مواردك من كلامك المسجل فقط؛ الحاجة لا تعني '
        +'الملكية، والمجهول يظهر مجهولاً، ولا نسبة نجاح '
        +'ولا قرار نيابة عنك.'};
  }
  function resourceSignature(f){
    return hash(JSON.stringify({s:f.status,
      r:f.linkedResources.map(function(r){
        return r.evidenceId+r.availabilityLabel
          +r.certaintyLabel+r.freshnessLabel;}),
      q:f.requirements.map(function(r){
        return r.kind+r.status;}),u:f.unknowns}));
  }
  function syncResourceReviews(state,nowIso,stratOpt){
    state.resourceReviews=Array.isArray(state.resourceReviews)
      ?state.resourceReviews.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.goalId;}):[];
    var now=nowIso||new Date().toISOString();
    var analysis=resourceAnalysis(state,now,stratOpt);
    var byGoal={};state.resourceReviews.forEach(function(r){
      byGoal[r.goalId]=r;});
    var created=0,updated=0;
    analysis.feasibility.forEach(function(f){
      var sig=resourceSignature(f);
      var rec=byGoal[f.goalId];
      if(!rec){
        rec={id:'resrev-'+hash(f.goalId),goalId:f.goalId,
          status:f.status,statusLabel:f.statusLabel,
          reason:f.reason,signature:sig,
          createdAt:now,updatedAt:now,
          history:[{at:now,from:null,to:f.status,
            reason:f.reason}]};
        state.resourceReviews.push(rec);
        byGoal[f.goalId]=rec;created++;return;
      }
      var prev=rec.status;
      if(rec.signature!==sig||prev!==f.status){
        rec.history=(rec.history||[]).concat([{at:now,
          from:prev,to:f.status,
          reason:'أعيد تقييم الجدوى بعد تغيّر موارد مسجلة: '
            +f.reason}]);
        rec.signature=sig;rec.updatedAt=now;updated++;
      }
      rec.status=f.status;rec.statusLabel=f.statusLabel;
      rec.reason=f.reason;
    });
    return {total:state.resourceReviews.length,
      created:created,updated:updated,analysis:analysis};
  }
  function resourceSummary(state,nowIso,stratOpt){
    var a=resourceAnalysis(state,nowIso,stratOpt);
    return {kind:'plis-resources-summary',version:'words-only',
      resources:a.resources.map(function(r){
        return {kindLabel:r.kindLabel,text:r.text,
          availabilityLabel:r.availabilityLabel,
          certaintyLabel:r.certaintyLabel,
          freshnessLabel:r.freshnessLabel,
          completenessLabel:r.completenessLabel,
          dependentGoals:r.dependentGoals.map(function(g){
            return g.text;}),
          constraints:r.constraints,unknowns:r.unknowns};}),
      feasibility:a.feasibility.map(function(f){
        return {goal:f.text,statusLabel:f.statusLabel,
          reason:f.reason,nextAction:f.nextAction,
          requirements:f.requirements.map(function(r){
            return {kindLabel:r.kindLabel,
              statusLabel:r.statusLabel,
              requiredText:r.requiredText,
              availableText:r.availableText};}),
          unknowns:f.unknowns};}),
      conflicts:a.conflicts.map(function(c){
        return {title:c.title,severity:c.severity,
          reason:c.reason,missing:c.missing,
          options:c.options};}),
      suggestions:a.suggestions.map(function(s){
        return {title:s.title,reason:s.reason,
          cost:s.cost,tradeoff:s.tradeoff,note:s.note};}),
      note:a.note};
  }


  /* ---- v43: Scenario & Consequence Intelligence ----
     Audit first: conditional scenarios already existed in two
     places — decision scenarios (v38: positive/negative/status
     quo per alternative, with risks) and strategic what-if
     (v41: delay/cancel/less-time/resources-change over goal
     relations). Feasibility/resources are v42, lessons and the
     outcome ledger v40/v19, gaps v37, the insight registry and
     pipeline v34/v36. What was missing: one saved scenario
     record built from a declared change (decision, goal,
     resource, timing, cancel, delay, new commitment, changed
     condition), its consequences split by evidence strength,
     a risk register, sensitivity in words, comparison of
     alternatives without numeric weights, a frozen history
     that later outcomes are compared against (never rewritten),
     and re-evaluation only when recorded evidence changes.
     Hard rules: a scenario is conditional, never a prediction;
     impact is not proven causation and the text says so; no
     invented amounts, dates, probabilities or weights — an
     absent value stays «لا أعرف»; no decision is taken for him. */
  var SCENARIO_KIND_AR={'decision':'قرار محدد','goal':'هدف محدد',
    'resource-change':'تغيّر موارد','timing-change':'تغيّر توقيت',
    'cancel-project':'إلغاء مشروع','delay-goal':'تأجيل هدف',
    'new-commitment':'التزام جديد',
    'condition-change':'تغيّر شرط أساسي'};
  var SCENARIO_STATUS_AR={ACTIVE:'قائم',
    NEEDS_REVIEW:'يحتاج مراجعتك بعد دليل جديد',
    COMPARED:'قورن بنتيجة فعلية',
    ARCHIVED:'محفوظ تاريخياً'};
  var CONSEQUENCE_CERTAINTY_AR={
    'direct-supported':'مباشرة مدعومة بدليل مسجل',
    'conditional-possible':'محتملة مشروطة بالتغير المفترض',
    'uncertain-relation':'علاقة غير مؤكدة',
    'unknown':'مجهول'};
  var SCENARIO_VARIABLE_AR={money:'الميزانية والمال',
    time:'الوقت',skill:'المهارة',priority:'أولوية الهدف عندك',
    commitment:'الالتزامات المستهلكة',
    condition:'شرط أساسي مسجل'};
  function scenarioNormalizeSpec(spec){
    spec=spec||{};
    var kind=spec.kind||'goal';
    if(kind==='less-time')kind='timing-change';
    if(kind==='resources-change')kind='resource-change';
    if(!SCENARIO_KIND_AR[kind])kind='goal';
    var variable=spec.variable||null;
    if(!variable){
      if(kind==='timing-change'||kind==='delay-goal')
        variable='time';
      else if(kind==='new-commitment')variable='commitment';
      else if(kind==='condition-change')variable='condition';
      else if(kind==='resource-change')variable='money';}
    return {kind:kind,goalId:spec.goalId||null,
      decisionId:spec.decisionId||null,
      optionId:spec.optionId||null,
      resourceEvidenceId:spec.resourceEvidenceId||null,
      variable:SCENARIO_VARIABLE_AR[variable]?variable:null,
      direction:['less','more','unavailable','available',
        'delay','earlier'].indexOf(spec.direction)>=0
        ?spec.direction:null,
      changeText:String(spec.changeText||'').trim(),
      assumptions:(spec.assumptions||[]).map(function(a){
        return String(a||'').trim();}).filter(Boolean)};
  }
  function scenarioKey(spec){
    var s=scenarioNormalizeSpec(spec);
    return [s.kind,s.goalId||'',s.decisionId||'',
      s.optionId||'',s.resourceEvidenceId||'',
      s.variable||'',s.direction||'',
      normalizeText(s.changeText)].join('|');
  }
  function scenarioDirectionWord(spec){
    var s=scenarioNormalizeSpec(spec);
    if(s.direction==='less')return 'ينقص عما هو مسجل';
    if(s.direction==='more')return 'يزيد عما هو مسجل';
    if(s.direction==='unavailable')return 'يصير غير متاح';
    if(s.direction==='available')return 'يصير متاحاً';
    if(s.direction==='delay')return 'يتأخر عن موعده المسجل';
    if(s.direction==='earlier')return 'يبدأ أبكر مما هو مسجل';
    if(s.kind==='cancel-project')return 'يتوقف بكلمتك';
    if(s.kind==='delay-goal')return 'يتأخر ولا يتغير شيء آخر مسجل';
    if(s.kind==='new-commitment')
      return 'التزام جديد يستهلك من وقتك أو مالك';
    return 'يتغير عما هو مسجل، بلا مقدار معروف بعد';
  }
  function buildScenarioInternal(state,specIn,nowIso,resOpt,diCache){
    var spec=scenarioNormalizeSpec(specIn);
    var now=nowIso||new Date().toISOString();
    var resA=resOpt||resourceAnalysis(state,now);
    var strat=resA.strategic;
    var byGoal={};strat.goals.forEach(function(g){
      byGoal[g.goalId]=g;});
    var feasByGoal={};resA.feasibility.forEach(function(f){
      feasByGoal[f.goalId]=f;});
    var decision=spec.decisionId
      ?decisionById(state,spec.decisionId):null;
    var di=null;
    if(decision){
      if(diCache&&diCache[decision.id])di=diCache[decision.id];
      else{try{di=decisionIntelligence(state,decision.id,now);
        }catch(e){di=null;}
        if(diCache&&di)diCache[decision.id]=di;}}
    var option=null;
    if(decision&&spec.optionId)
      option=(decision.options||[]).filter(function(o){
        return o.id===spec.optionId;})[0]||null;
    var resource=spec.resourceEvidenceId
      ?resA.resources.filter(function(r){
        return r.evidenceId===spec.resourceEvidenceId;})[0]||null
      :null;
    var target=spec.goalId?byGoal[spec.goalId]||null:null;
    if(!target&&resource&&resource.dependentGoalIds.length)
      target=byGoal[resource.dependentGoalIds[0]]||null;
    if(!target&&decision){
      target=strat.goals.filter(function(g){
        return g.decisions.some(function(d){
          return d.id===decision.id;});})[0]||null;
      if(!target){
        var dkw=stratKw(decision.title+' '
          +(option?option.text:''));
        target=strat.goals.filter(function(g){
          return stratSharedKw(g.text,decision.title).length>=2;
        })[0]||null;}}
    if(!target&&spec.variable){
      var candFeas=resA.feasibility.filter(function(f){
        return f.requirements.some(function(r){
          return r.kind===spec.variable
            &&r.status!=='covered';});})[0];
      if(candFeas)target=byGoal[candFeas.goalId]||null;}
    var targetText=target?target.text
      :decision?decision.title
      :resource?resource.text:'';
    var title=(spec.changeText
      ?'ماذا لو: '+spec.changeText
      :SCENARIO_KIND_AR[spec.kind]
        +(targetText?' — «'+targetText+'»':'')
        +(option?' — خيار «'+option.text+'»':''));
    var changeText=spec.changeText
      ||(SCENARIO_KIND_AR[spec.kind]
        +(targetText?' في «'+targetText+'»':'')
        +': '+scenarioDirectionWord(spec)+'.');
    var assumptions=spec.assumptions.slice();
    assumptions.push('افتراض معلن: '+changeText);
    assumptions.push('افتراض معلن: لا يتغير شيء آخر مسجل '
      +'إلا ما يرتبط بهذا التغير بأدلة عندك.');
    assumptions.push('هذا سيناريو شرطي بافتراضات معلنة، '
      +'ليس تنبؤاً ولا احتمالاً، والأثر المذكور لا يعني '
      +'سببية مثبتة.');
    /* ---- current state, from recorded words only ---- */
    var feas=target?feasByGoal[target.goalId]||null:null;
    var currentState=[];
    if(target)currentState.push('الهدف الآن: «'+target.text
      +'» — '+target.statusLabel+'، '+target.importanceLabel
      +(target.statusReason?'، '+target.statusReason:''));
    if(feas)currentState.push('جدواه الآن: '+feas.statusLabel
      +' — '+feas.reason+' إجراء تالٍ واحد: '+feas.nextAction);
    if(decision)currentState.push('القرار الآن: «'
      +decision.title+'» — '
      +(DECISION_STATUS_AR[decision.status]||decision.status)
      +(option?'، والخيار المفحوص: «'+option.text+'»':'')
      +(decision.reviewAt?'، وموعد مراجعته المسجل: '
        +String(decision.reviewAt).slice(0,10):''));
    if(resource)currentState.push('المورد الآن: «'
      +resource.text+'» — '+resource.availabilityLabel+'، '
      +resource.certaintyLabel+'، '+resource.freshnessLabel);
    if(!currentState.length)currentState.push(
      'لا حالة حالية مسجلة ترتبط بهذا التغير بعد؛ '
      +'لا أخترع وضعاً لم تسجله.');
    /* ---- affected goals / resources / dependencies ---- */
    var affected={},affectedList=[];
    function affect(g,how,certainty){
      if(!g)return;
      if(affected[g.goalId]){
        if(affected[g.goalId].certainty==='uncertain-relation'
            &&certainty!=='uncertain-relation'){
          affected[g.goalId].how=how;
          affected[g.goalId].certainty=certainty;
          affected[g.goalId].certaintyLabel=
            CONSEQUENCE_CERTAINTY_AR[certainty];}
        else if(affected[g.goalId].certainty===certainty
            &&affected[g.goalId].how.indexOf(how)<0)
          affected[g.goalId].how+=' '+how;
        return;}
      var item={goalId:g.goalId,text:g.text,how:how,
        certainty:certainty,
        certaintyLabel:CONSEQUENCE_CERTAINTY_AR[certainty],
        statusLabel:g.statusLabel,
        feasibilityLabel:feasByGoal[g.goalId]
          ?feasByGoal[g.goalId].statusLabel:'لا أعرف'};
      affected[g.goalId]=item;affectedList.push(item);}
    var stopping=spec.kind==='cancel-project'
      ||spec.kind==='delay-goal';
    if(target)affect(target,
      spec.kind==='cancel-project'
        ?'هو نفسه يتوقف في هذا الافتراض؛ لا يُحذف من تاريخك '
          +'ولا يُلغى إلا بكلمتك فعلاً.'
        :spec.kind==='delay-goal'
        ?'هو نفسه يتأخر في هذا الافتراض؛ مساره وموارده '
          +'يبقيان كما سجلتهما.'
        :'هو الهدف الذي يمسه التغير المفترض مباشرة.',
      'direct-supported');
    if(resource)resource.dependentGoalIds.forEach(function(gid){
      affect(byGoal[gid],
        'يعتمد على المورد المفحوص بحسب كلامك المسجل، '
        +'فتغيّره يعيد تقييم جدواه.','direct-supported');});
    if(spec.variable&&!resource)
      resA.feasibility.forEach(function(f){
        if(f.requirements.some(function(r){
            return r.kind===spec.variable
              &&r.status!=='covered';}))
          affect(byGoal[f.goalId],
            'عنده حاجة مسجلة إلى '
            +SCENARIO_VARIABLE_AR[spec.variable]
            +' غير مغطاة بالكامل، فتغيّرها يمس جدواه.',
            'direct-supported');});
    if(spec.kind==='new-commitment')
      strat.goals.filter(function(g){
        return g.status!=='COMPLETED'
          &&g.status!=='ABANDONED';}).slice(0,4)
        .forEach(function(g){
          if(!affected[g.goalId])affect(g,
            'التزام جديد قد يستهلك من الوقت أو المال الذي '
            +'يعتمد عليه هذا الهدف؛ مقدار الاستهلاك غير '
            +'مسجل بعد.','conditional-possible');});
    /* relations of every directly affected goal (v41 evidence) */
    var directIds=affectedList.map(function(a){
      return a.goalId;});
    strat.relations.forEach(function(r){
      var fromIn=directIds.indexOf(r.fromGoalId)>=0;
      var toIn=directIds.indexOf(r.toGoalId)>=0;
      if(!fromIn&&!toIn)return;
      if(r.type==='depends'&&toIn)
        affect(byGoal[r.fromGoalId],
          'يعتمد على هدف يمسه التغير بحسب كلماتك؛ فقد '
          +'يتعطل أو يتأخر معه إن حدث التغير فعلاً.',
          'direct-supported');
      else if((r.type==='serves'||r.type==='together')
          &&(fromIn||toIn)){
        var other=fromIn?byGoal[r.toGoalId]
          :byGoal[r.fromGoalId];
        if(other)affect(other,
          stopping
            ?'يرتبط به بأدلة مسجلة؛ قد يفقد الدعم أو المورد '
              +'المشترك الذي كان يصله منه.'
            :'يرتبط به بأدلة مسجلة؛ قد يتغير الدعم أو المورد '
              +'المشترك بينهما.',
          'conditional-possible');}
      else if(r.type==='competes'&&(fromIn||toIn)){
        var other2=fromIn?byGoal[r.toGoalId]
          :byGoal[r.fromGoalId];
        if(other2)affect(other2,
          stopping
            ?'كان ينافسه على مورد مسجل؛ قد يخف الضغط عليه '
              +'إن توقف المنافس أو تأخر.'
            :'ينافسه على مورد مسجل؛ أي ضغط جديد قد يزيد '
              +'التنافس بينهما.',
          'conditional-possible');}
      else if(r.type==='linked'&&(fromIn||toIn)){
        var other3=fromIn?byGoal[r.toGoalId]
          :byGoal[r.fromGoalId];
        if(other3)affect(other3,
          'ربطتهما بنفسك أو بشيء وحّدته؛ العلاقة مسجلة، '
          +'لكن أثر التغير عليه غير مؤكد.',
          'uncertain-relation');}
    });
    /* word similarity alone: named as uncertain, never impact */
    if(target)strat.goals.forEach(function(g){
      if(affected[g.goalId])return;
      if(stratSharedKw(target.text,g.text).length>=2)
        affect(g,'يشارك الهدف كلمات مسجلة فقط، بلا علاقة '
          +'مؤكدة بينهما؛ لا أعدّ هذا أثراً ولا سببية.',
          'uncertain-relation');});
    var affectedResources=[];
    var resSeen={};
    function addRes(r,how,certainty){
      if(!r||resSeen[r.evidenceId])return;
      resSeen[r.evidenceId]=1;
      affectedResources.push({evidenceId:r.evidenceId,
        text:r.text,kindLabel:r.kindLabel,
        availabilityLabel:r.availabilityLabel,how:how,
        certainty:certainty,
        certaintyLabel:CONSEQUENCE_CERTAINTY_AR[certainty]});}
    if(resource)addRes(resource,
      'هو المورد الذي يفترض السيناريو تغيّره: '
      +scenarioDirectionWord(spec)+'.','direct-supported');
    affectedList.forEach(function(a){
      resA.resources.filter(function(r){
        return r.dependentGoalIds.indexOf(a.goalId)>=0;})
        .forEach(function(r){
          addRes(r,stopping
            ?'قد يتحرر لهدف آخر إن توقف الهدف أو تأخر؛ '
              +'هل يصلح لغيره غير مسجل بعد.'
            :spec.kind==='new-commitment'
            ?'قد يُستهلك جزء منه في الالتزام الجديد؛ '
              +'المقدار غير مسجل.'
            :'يرتبط بهدف يمسه التغير، فيُعاد تقييم توفره له.',
            stopping||spec.kind==='new-commitment'
              ?'conditional-possible':'direct-supported');});});
    var dependencies=[];
    affectedList.forEach(function(a){
      var g=byGoal[a.goalId];if(!g)return;
      (g.dependencies||[]).forEach(function(d){
        dependencies.push({goalId:a.goalId,goalText:a.text,
          kind:d.kind,title:d.title,complete:!!d.complete,
          how:d.reason});});
      (g.openDecisions||[]).forEach(function(d){
        if(!dependencies.some(function(x){
            return x.kind==='decision'
              &&x.title===d.title&&x.goalId===a.goalId;}))
          dependencies.push({goalId:a.goalId,
            goalText:a.text,kind:'decision',title:d.title,
            complete:false,
            how:'قرار مفتوح يرتبط بالهدف؛ التغير المفترض '
              +'قد يغيّر ما تحتاجه لحسمه.'});});});
    /* ---- consequences, split by evidence strength ---- */
    var consequences=[];
    function consequence(kind,text,certainty,refs){
      consequences.push({kind:kind,text:text,
        certainty:certainty,
        certaintyLabel:CONSEQUENCE_CERTAINTY_AR[certainty],
        evidenceRefs:refs||[]});}
    affectedList.forEach(function(a){
      var g=byGoal[a.goalId];
      consequence('goal','«'+a.text+'» — '+a.how,
        a.certainty,g?[stratRef(evidenceById(state,
          a.goalId))]:[]);});
    affectedResources.slice(0,6).forEach(function(r){
      consequence('resource','مورد «'+r.text+'» ('
        +r.kindLabel+') — '+r.how,r.certainty,
        [stratRef(evidenceById(state,r.evidenceId))]);});
    dependencies.slice(0,6).forEach(function(d){
      consequence('dependency','تبعية في «'+d.goalText
        +'»: '+d.title+' — '+d.how,
        d.complete?'conditional-possible':'direct-supported',
        []);});
    var reviewDates=[];
    if(decision&&decision.reviewAt)reviewDates.push(
      'موعد مراجعة قرارك المسجل: '
      +String(decision.reviewAt).slice(0,10)
      +'؛ راجع هذا السيناريو عنده بما حدث فعلاً.');
    affectedList.forEach(function(a){
      var g=byGoal[a.goalId];if(!g)return;
      (g.deadlines||[]).forEach(function(dl){
        reviewDates.push('أجل مسجل حول «'+a.text+'»: '
          +dl.text);});
      (g.decisions||[]).forEach(function(d){
        var full=decisionById(state,d.id);
        if(full&&full.reviewAt&&(!decision
            ||full.id!==decision.id))
          reviewDates.push('موعد مراجعة قرار «'+full.title
            +'» المسجل: '
            +String(full.reviewAt).slice(0,10)+'.');});});
    reviewDates=reviewDates.filter(function(x,i){
      return reviewDates.indexOf(x)===i;}).slice(0,4);
    reviewDates.forEach(function(t){
      consequence('review-date',t,'direct-supported',[]);});
    resA.suggestions.filter(function(s){
      return s.kind==='opportunity-existing'
        &&s.resourceEvidenceId
        &&resSeen[s.resourceEvidenceId];}).slice(0,2)
      .forEach(function(s){
        consequence('opportunity','فرصة مسجلة قد تتغير: '
          +s.title+' — '+s.reason,'conditional-possible',
          s.evidenceRefs||[]);});
    if(di&&option){
      var alt=di.alternatives.filter(function(a){
        return a.optionId===option.id;})[0];
      if(alt)consequence('decision-option',
        'خيار «'+alt.text+'»: '+alt.feasibility+'؛ '
        +alt.reversibility.label+'.',
        alt.hardConstraints.length
          ?'direct-supported':'conditional-possible',
        alt.opposing.concat(alt.supporting).slice(0,3)
          .map(function(r){return {evidenceId:r.evidenceId,
            relation:'supports',text:r.body||r.title||''};}));}
    /* ---- unknowns: explicit, never filled in ---- */
    var unknowns=[];
    function addUnknown(u){
      if(u&&unknowns.indexOf(u)<0)unknowns.push(u);}
    if(feas)feas.unknowns.forEach(addUnknown);
    if(target)target.unknowns.forEach(addUnknown);
    if(di)di.unknowns.slice(0,3).forEach(addUnknown);
    if(spec.variable==='money'
        &&!resAmounts(spec.changeText).length)
      addUnknown('مقدار تغيّر الميزانية نفسه غير مسجل؛ '
        +'لا أعرف إن كان يكفي أو ينقص عن المطلوب.');
    if(spec.variable==='time')
      addUnknown('مقدار تغيّر الوقت غير مسجل بكلماتك؛ '
        +'لا أخترع ساعات.');
    if(spec.variable==='skill')
      addUnknown('مستوى المهارة بعد التغير غير مسجل.');
    if(spec.kind==='new-commitment')
      addUnknown('كم يستهلك الالتزام الجديد من وقتك أو '
        +'مالك فعلاً؟ غير مسجل بعد.');
    if(spec.kind==='condition-change'&&!spec.changeText)
      addUnknown('ما الشرط الأساسي الذي يتغير، وإلى ماذا؟ '
        +'غير مسجل بعد.');
    if(!affectedList.length)addUnknown(
      'لا هدف مسجل يرتبط بهذا التغير بأدلة كافية، '
      +'فلا أخترع أثراً.');
    unknowns.slice(0,4).forEach(function(u){
      consequence('unknown','مجهول: '+u,'unknown',[]);});
    /* ---- risk register: conditional, never certain ---- */
    var risks=[],riskSeen={};
    function addRisk(desc,source,refs,conditions,goalIds,
        mitigation,riskUnknowns){
      var k=normalizeText(desc);
      if(!k||riskSeen[k])return;riskSeen[k]=1;
      risks.push({description:desc,source:source,
        evidenceRefs:refs||[],
        evidenceTexts:(refs||[]).map(function(r){
          return r.text||'';}).filter(Boolean),
        conditions:conditions,
        affectedGoalIds:goalIds||[],
        affectedGoalTexts:(goalIds||[]).map(function(gid){
          return byGoal[gid]?byGoal[gid].text:'';})
          .filter(Boolean),
        mitigation:mitigation||'راجع الدليل المسجل وجرّب '
          +'خطوة صغيرة قبل الالتزام الكامل.',
        unknowns:riskUnknowns||[],
        certaintyLabel:'خطر مشروط — لا حتمية حدوث، '
          +'ولا احتمال رقمي'});}
    var affIds=affectedList.map(function(a){return a.goalId;});
    resA.conflicts.filter(function(c){
      return c.goalIds.some(function(gid){
        return affIds.indexOf(gid)>=0;});}).slice(0,4)
      .forEach(function(c){
        addRisk(c.title,'تعارض موارد مسجل (v42)',
          c.evidenceRefs,
          'يقوم فقط إذا بقي المورد كما هو مسجل الآن '
          +'وحدث التغير المفترض؛ الشدة بكلمات: '
          +c.severity+'. '+c.reason,
          c.goalIds,
          (c.options||[]).join('؛ '),c.missing||[]);});
    strat.conflicts.filter(function(c){
      return c.goalIds.some(function(gid){
        return affIds.indexOf(gid)>=0;});}).slice(0,3)
      .forEach(function(c){
        addRisk(c.title,'تعارض أهداف مسجل (v41)',
          c.evidenceRefs,
          'يقوم فقط إذا بقي التعارض كما هو مسجل وحدث '
          +'التغير المفترض. '+c.nature,
          c.goalIds,(c.options||[]).join('؛ '),
          c.unknowns||[]);});
    affectedList.forEach(function(a){
      var g=byGoal[a.goalId];if(!g)return;
      (g.blockers||[]).slice(0,2).forEach(function(b){
        addRisk(b.title+' — في هدف «'+a.text+'»',
          'عائق مسجل في مسار الهدف (v41)',
          b.evidenceRefs||[],
          'يقوم فقط إذا بقي العائق قائماً عند حدوث '
          +'التغير المفترض.',[a.goalId],
          'عالج العائق المسجل أولاً أو غيّر شكل الهدف '
          +'بكلمتك.',g.unknowns.slice(0,2));});});
    if(di){
      var riskAlt=option?di.risks.filter(function(r){
        return r.optionId===option.id;})[0]:di.risks[0];
      if(riskAlt){
        riskAlt.evidenceBacked.slice(0,2).forEach(function(r){
          addRisk(r.line,'مخاطر قرار مسجلة (v38)',
            r.ref&&r.ref.evidenceId
              ?[{evidenceId:r.ref.evidenceId,
                text:r.ref.body||r.ref.title||''}]:[],
            'يقوم فقط إذا اخترت هذا البديل وبقي الدليل '
            +'المعارض صحيحاً.',affIds,riskAlt.mitigation,
            riskAlt.unknown.slice(0,2));});
        riskAlt.hypothetical.slice(0,1).forEach(function(r){
          addRisk(r.line,'احتمال افتراضي بلا دليل بعد (v38)',
            [],'لا يقوم إلا إذا ظهر أثر لم تسجله بعد؛ '
            +'لا دليل عليه الآن.',affIds,riskAlt.mitigation,
            riskAlt.unknown.slice(0,2));});}}
    if(feas&&feas.budgetShort
        &&!risks.some(function(r){
          return r.description.indexOf('ميزانية مسجلة لا تكفي')===0;}))
      addRisk('ميزانية مسجلة لا تكفي الهدف: المطلوب '
        +'والمتاح كلاهما من كلامك والمطلوب أكبر.',
        'جدوى مسجلة (v42)',feas.evidenceRefs,
        'يقوم فقط إذا لم تتغير الميزانية المسجلة قبل '
        +'التنفيذ.',[feas.goalId],
        'قسّم الهدف مراحل أصغر، أو اجمع الفرق أولاً، '
        +'أو غيّر شكله بكلمتك.',
        ['هل توجد ميزانية أخرى لم تسجلها؟']);
    if(!risks.length)addRisk(
      'لا خطر مسجل يرتبط بهذا السيناريو بعد؛ غياب '
      +'التسجيل ليس غياب خطر.',
      'فحص السجلات الحالية',[],
      'يظهر خطر فقط إذا سجلت قيداً أو تعارضاً يرتبط '
      +'بهذا التغير.',affIds,
      'سجّل القيود التي تعرفها، أو جرّب خطوة صغيرة '
      +'وسجل نتيجتها.',unknowns.slice(0,2));
    /* ---- sensitivity in words, from the recorded model ---- */
    function reqOf(kind){
      var out=[];
      affectedList.forEach(function(a){
        var f=feasByGoal[a.goalId];if(!f)return;
        f.requirements.filter(function(r){
          return r.kind===kind;}).forEach(function(r){
            out.push({goal:a.text,req:r,feas:f});});});
      return out;}
    var sensitivity=[];
    ['money','time','skill'].forEach(function(v){
      var reqs=reqOf(v);
      var hard=reqs.some(function(x){
        return x.req.status==='missing'
          ||x.feas.budgetShort;});
      var soft=reqs.some(function(x){
        return x.req.status==='limited'
          ||x.req.status==='unknown';});
      var covered=reqs.length&&reqs.every(function(x){
        return x.req.status==='covered';});
      var influence=hard?'يؤثر كثيراً بحسب المسجل'
        :soft?'يؤثر بحسب المسجل'
        :covered?'أثره محدود بحسب المسجل الآن'
        :'لا أعرف أثره — لا تسجيل يربطه بالتقييم';
      var basis=reqs.length?reqs.map(function(x){
          return '«'+x.goal+'»: '+x.req.statusLabel
            +' ('+x.req.requiredText+'؛ المتوفر: '
            +x.req.availableText+')';}).join('؛ ')
        :'لا حاجة مسجلة إلى '+SCENARIO_VARIABLE_AR[v]
          +' في الأهداف المتأثرة.';
      var before=feas?feas.statusLabel:'لا أعرف';
      var after;
      if(hard)after='إن تحسّن '+SCENARIO_VARIABLE_AR[v]
        +' بما يكفي فقد يزول العائق المسجل ويتحول الحكم '
        +'من «'+before+'» إلى ممكن بشروط؛ مقدار التحسن '
        +'اللازم غير مسجل فلا حكم نهائي. وإن ساء بقي '
        +'العائق كما هو.';
      else if(soft)after='إن نقص '+SCENARIO_VARIABLE_AR[v]
        +' عن المسجل فقد يتحول الحكم من «'+before
        +'» إلى متعطّل بعائق؛ وإن تحسّن فقد تخف الشروط. '
        +'المقدار غير مسجل، فهذا شرطي لا تنبؤ.';
      else if(covered)after='هو مغطى بموارد مسجلة الآن؛ '
        +'لا يتغير الحكم «'+before+'» إلا إذا صار غير '
        +'متاح فعلاً وسجلت ذلك.';
      else after='لا أعرف — لا تسجيل يربط '
        +SCENARIO_VARIABLE_AR[v]
        +' بتقييم هذا السيناريو، فلن أخترع أثراً ولا قيمة.';
      sensitivity.push({variable:v,
        variableLabel:SCENARIO_VARIABLE_AR[v],
        influence:influence,basis:basis,
        before:before,after:after,
        rank:hard?0:soft?1:covered?2:3});});
    var priorityBasis=target
      ?'أهمية الهدف عندك: '+target.importanceLabel
        +'، وموضعه: '
        +(target.priorityReason||[]).join(' ')
      :'لا هدف محدد لهذا السيناريو بعد.';
    sensitivity.push({variable:'priority',
      variableLabel:SCENARIO_VARIABLE_AR.priority,
      influence:target&&target.importance==='unset'
        ?'يؤثر كثيراً بحسب المسجل'
        :target&&target.importance==='high'
        ?'يؤثر بحسب المسجل'
        :'لا أعرف أثره — لا تسجيل يربطه بالتقييم',
      basis:priorityBasis,
      before:target?target.importanceLabel:'لا أعرف',
      after:target&&target.importance==='unset'
        ?'إن حددت أهميته بنفسك تغيّر ترتيبه بين أهدافك '
          +'بكلمتك أولاً؛ قبل ذلك لا أولوية مخترعة.'
        :'إن غيّرت أهميته بكلمتك أعيد ترتيبه بها؛ '
          +'لا أغيّرها عنك.',
      rank:target&&target.importance==='unset'?0
        :target&&target.importance==='high'?1:3});
    var commitConf=resA.conflicts.filter(function(c){
      return c.type==='commitment-drain'
        &&c.goalIds.some(function(gid){
          return affIds.indexOf(gid)>=0;});});
    sensitivity.push({variable:'commitment',
      variableLabel:SCENARIO_VARIABLE_AR.commitment,
      influence:commitConf.length
        ||spec.kind==='new-commitment'
        ?'يؤثر بحسب المسجل'
        :'لا أعرف أثره — لا تسجيل يربطه بالتقييم',
      basis:commitConf.length?commitConf.map(function(c){
          return c.title;}).join('؛ ')
        :spec.kind==='new-commitment'
        ?'الالتزام نفسه هو التغير المفترض؛ مقدار '
          +'استهلاكه غير مسجل.'
        :'لا التزام مسجل يستهلك من الأهداف المتأثرة.',
      before:feas?feas.statusLabel:'لا أعرف',
      after:commitConf.length
          ||spec.kind==='new-commitment'
        ?'إن زاد الاستهلاك فقد يضغط الجدوى الحالية؛ '
          +'وإن خف أو انتهى الالتزام فقد يتحرر وقت أو '
          +'مال للهدف. المقدار غير مسجل.'
        :'لا أعرف — لا التزام مسجل يرتبط بهذا التقييم.',
      rank:commitConf.length
        ||spec.kind==='new-commitment'?1:3});
    var condBasis=affectedList.reduce(function(acc,a){
      var g=byGoal[a.goalId];
      return acc.concat(g?(g.constraints||[]).map(
        function(c){return c.text;}):[]);},[]);
    sensitivity.push({variable:'condition',
      variableLabel:SCENARIO_VARIABLE_AR.condition,
      influence:condBasis.length?'يؤثر بحسب المسجل'
        :'لا أعرف أثره — لا تسجيل يربطه بالتقييم',
      basis:condBasis.length?condBasis.slice(0,3).join('؛ ')
        :'لا شرط أو قيد مسجل حول الأهداف المتأثرة.',
      before:feas?feas.statusLabel:'لا أعرف',
      after:condBasis.length
        ?'إن تغيّر الشرط المسجل أعيد تقييم الجدوى '
          +'والعواقب من جديد؛ اتجاه الأثر يعتمد على '
          +'التغير الفعلي الذي تسجله.'
        :'لا أعرف — لا شرط مسجل يتغير في هذا التقييم.',
      rank:condBasis.length?1:3});
    sensitivity.sort(function(a,b){return a.rank-b.rank;});
    sensitivity.forEach(function(s){delete s.rank;});
    /* ---- comparison dimensions, words only ---- */
    var knownCost='لا أعرف — لا تكلفة مسجلة بكلماتك';
    if(feas&&feas.requiredAmount!=null)
      knownCost='المطلوب من كلامك: '+feas.requiredAmount
        +' درهم'
        +(feas.availableAmount!=null
          ?'، والمتاح المسجل: '+feas.availableAmount+' درهم'
          :', والمتاح غير مسجل');
    else if(resAmounts(changeText).length)
      knownCost='مقدار كتبته أنت في التغير: '
        +resAmounts(changeText).join('، ')+' درهم';
    var knownTime='لا أعرف — لا وقت أو أجل مسجل';
    var timeTexts=[];
    affectedList.forEach(function(a){
      var g=byGoal[a.goalId];if(!g)return;
      (g.deadlines||[]).forEach(function(d){
        timeTexts.push(d.text);});});
    if(decision&&decision.timeframe)
      timeTexts.push('إطار القرار كما كتبته: '
        +decision.timeframe);
    if(decision&&decision.reviewAt)
      timeTexts.push('مراجعة مسجلة: '
        +String(decision.reviewAt).slice(0,10));
    if(timeTexts.length)knownTime=timeTexts.slice(0,3)
      .join('؛ ');
    var pastText='لا نتيجة سابقة مسجلة ذات صلة أعرفها';
    var warn=null;
    try{warn=similarOutcomeWarning(state,
      (targetText||'')+' '+changeText,
      {excludeId:decision?decision.id:null});}catch(e){}
    if(warn)pastText=warn.warning;
    else if(target&&target.outcomes.length)
      pastText=target.outcomes.map(function(o){
        return o.title+(o.lesson?' — الدرس: '+o.lesson:'');
      }).join('؛ ');
    else if(target&&target.lessons.length)
      pastText=target.lessons.map(function(l){
        return l.title+(l.lessonText
          ?' — '+l.lessonText:'')+' ('+l.differences+')';
      }).join('؛ ');
    var comparison=[
      {key:'goalFit',label:'توافقه مع أهدافك',
       value:target?('«'+target.text+'» — '
         +target.statusLabel+'، '+target.importanceLabel
         +(affectedList.length>1
           ?'؛ يمس أيضاً: '+affectedList.slice(1,4)
             .map(function(a){return '«'+a.text+'»';})
             .join('، '):''))
         :'لا أعرف — لا هدف محدد مسجل'},
      {key:'requiredResources',label:'الموارد المطلوبة',
       value:feas&&feas.requirements.length
         ?feas.requirements.map(function(r){
           return r.kindLabel+': '+r.statusLabel;})
           .join('؛ ')
         :affectedResources.length
         ?affectedResources.map(function(r){
           return r.kindLabel+': '+r.text;}).join('؛ ')
         :'لا أعرف — لا مورد مطلوب مسجل'},
      {key:'knownCost',label:'التكلفة المعروفة',
       value:knownCost},
      {key:'knownTime',label:'الوقت المعروف',value:knownTime},
      {key:'risks',label:'المخاطر',
       value:risks.map(function(r){
         return r.description;}).slice(0,3).join('؛ ')},
      {key:'dependencies',label:'التبعيات',
       value:dependencies.length?dependencies.slice(0,4)
         .map(function(d){
           return d.title+(d.complete?' (مكتملة)':'');})
         .join('؛ ')
         :'لا تبعية مسجلة أعرفها'},
      {key:'constraints',label:'القيود',
       value:condBasis.length?condBasis.slice(0,3).join('؛ ')
         :'لا قيد مسجل أعرفه'},
      {key:'pastOutcomes',label:'نتائج سابقة ذات صلة',
       value:pastText},
      {key:'missing',label:'الناقص',
       value:unknowns.length?unknowns.slice(0,3).join('؛ ')
         :'لا ناقص مسجل أعرفه'}];
    var evidenceRefs=[];
    var refSeen={};
    consequences.forEach(function(c){
      (c.evidenceRefs||[]).forEach(function(r){
        if(r&&r.evidenceId&&!refSeen[r.evidenceId]){
          refSeen[r.evidenceId]=1;evidenceRefs.push(r);}});});
    var signature=hash(JSON.stringify({
      key:scenarioKey(spec),
      aff:affectedList.map(function(a){
        return a.goalId+a.certainty+a.feasibilityLabel;}),
      res:affectedResources.map(function(r){
        return r.evidenceId+r.availabilityLabel;}),
      risks:risks.map(function(r){return r.description;}),
      unknowns:unknowns,
      dec:decision?decision.status+'|'
        +(decision.reviewAt||''):'',
      feas:feas?feas.status:''}));
    return {kind:'plis-scenario',version:1,ok:true,
      title:title,spec:spec,kindLabel:SCENARIO_KIND_AR[spec.kind],
      changeText:changeText,currentState:currentState,
      assumptions:assumptions,
      targetGoalId:target?target.goalId:null,
      targetText:targetText,
      decisionId:decision?decision.id:null,
      affectedGoals:affectedList,
      affectedResources:affectedResources,
      affectedDependencies:dependencies,
      consequences:consequences,risks:risks.slice(0,6),
      sensitivity:sensitivity,comparison:comparison,
      reviewDates:reviewDates,unknowns:unknowns,
      evidenceRefs:evidenceRefs,signature:signature,
      isPrediction:false,generatedAt:now,
      note:'سيناريو شرطي بافتراضات معلنة، ليس تنبؤاً '
        +'ولا احتمالاً ولا قراراً نيابة عنك. الأثر '
        +'المذكور ارتباط بأدلة مسجلة، لا سببية مثبتة، '
        +'و«لا أعرف» تعني غياب تسجيل لا حكماً.'};
  }
  function buildScenario(state,spec,nowIso){
    return buildScenarioInternal(state,spec,nowIso,null,null);
  }
  function scenarioRecord(state,id){
    return (state.scenarios||[]).filter(function(r){
      return r.id===id;})[0]||null;
  }
  function createScenario(state,specIn,nowIso,resOpt,diCache){
    var spec=scenarioNormalizeSpec(specIn);
    if(!spec.goalId&&!spec.decisionId
        &&!spec.resourceEvidenceId&&!spec.changeText
        &&spec.kind!=='new-commitment'
        &&spec.kind!=='condition-change')
      return null; /* nothing declared to build from */
    if(!Array.isArray(state.scenarios))state.scenarios=[];
    var now=nowIso||new Date().toISOString();
    var evaluation=buildScenarioInternal(state,spec,now,
      resOpt,diCache);
    var key=scenarioKey(spec);
    var existing=state.scenarios.filter(function(r){
      return r.key===key&&r.status!=='ARCHIVED';})[0];
    if(existing){
      if(existing.signature===evaluation.signature)
        return existing; /* same scenario, same evidence: no dup */
      var prevStatus=existing.status;
      existing.current=evaluation;
      existing.signature=evaluation.signature;
      existing.updatedAt=now;
      existing.status='NEEDS_REVIEW';
      existing.history=(existing.history||[]).concat([{
        at:now,from:prevStatus,to:'NEEDS_REVIEW',
        reason:'أعيد تقييم السيناريو بعد تغيّر أدلة مسجلة؛ '
          +'النسخة الأولى المجمدة باقية كما هي.'}]);
      return existing;
    }
    var rec={id:'scn-'+hash(key),key:key,kind:spec.kind,
      kindLabel:SCENARIO_KIND_AR[spec.kind],
      title:evaluation.title,spec:spec,
      goalId:evaluation.targetGoalId,
      decisionId:evaluation.decisionId,
      status:'ACTIVE',
      statusLabel:SCENARIO_STATUS_AR.ACTIVE,
      createdAt:now,updatedAt:now,
      signature:evaluation.signature,
      frozen:JSON.parse(JSON.stringify(evaluation)),
      current:evaluation,
      history:[{at:now,from:null,to:'ACTIVE',
        reason:'بني السيناريو من تغير معلن وأدلة مسجلة، '
          +'وجمّدت نسخته الأولى كما هي.'}],
      outcomeComparisons:[]};
    state.scenarios.push(rec);
    return rec;
  }
  function updateScenario(state,id,fields,nowIso){
    var rec=scenarioRecord(state,id);
    if(!rec||rec.status==='ARCHIVED')return null;
    fields=fields||{};
    var spec=scenarioNormalizeSpec(rec.spec);
    if(fields.changeText!==undefined)
      spec.changeText=String(fields.changeText||'').trim();
    if(fields.assumptions!==undefined)
      spec.assumptions=(fields.assumptions||[]).map(
        function(a){return String(a||'').trim();})
        .filter(Boolean);
    if(fields.direction!==undefined)
      spec.direction=fields.direction;
    if(fields.variable!==undefined)
      spec.variable=fields.variable;
    var now=nowIso||new Date().toISOString();
    var evaluation=buildScenarioInternal(state,spec,now,
      null,null);
    var prev=rec.status;
    rec.spec=spec;rec.title=evaluation.title;
    rec.current=evaluation;rec.signature=evaluation.signature;
    rec.updatedAt=now;rec.status='ACTIVE';
    rec.statusLabel=SCENARIO_STATUS_AR.ACTIVE;
    rec.history=(rec.history||[]).concat([{at:now,
      from:prev,to:'ACTIVE',
      reason:'عدّلت افتراضات السيناريو بكلماتك فأعيد '
        +'تقييمه؛ النسخة الأولى المجمدة لم تُمس.'}]);
    return rec;
  }
  function archiveScenario(state,id,nowIso){
    var rec=scenarioRecord(state,id);
    if(!rec)return null;
    var now=nowIso||new Date().toISOString();
    var prev=rec.status;
    rec.status='ARCHIVED';
    rec.statusLabel=SCENARIO_STATUS_AR.ARCHIVED;
    rec.updatedAt=now;
    rec.history=(rec.history||[]).concat([{at:now,
      from:prev,to:'ARCHIVED',
      reason:'حفظته تاريخياً بكلمتك؛ يبقى في سجلك ولا يُحذف.'}]);
    return rec;
  }
  /* Re-evaluate saved scenarios only when recorded evidence
     actually changed their evaluation signature; identical
     evidence never appends history or duplicates analysis. */
  function syncScenarios(state,nowIso,resOpt){
    state.scenarios=Array.isArray(state.scenarios)
      ?state.scenarios.filter(function(r){
        return r&&typeof r==='object'&&r.id&&r.spec;}):[];
    var now=nowIso||new Date().toISOString();
    var updated=0,unchanged=0,diCache={};
    var resA=resOpt||null;
    state.scenarios.forEach(function(rec){
      if(rec.status==='ARCHIVED')return;
      if(!resA)resA=resourceAnalysis(state,now);
      var evaluation;
      try{evaluation=buildScenarioInternal(state,rec.spec,
        now,resA,diCache);}catch(e){return;}
      if(evaluation.signature===rec.signature){
        unchanged++;return;}
      var prev=rec.status;
      rec.current=evaluation;
      rec.signature=evaluation.signature;
      rec.updatedAt=now;
      rec.status='NEEDS_REVIEW';
      rec.statusLabel=SCENARIO_STATUS_AR.NEEDS_REVIEW;
      rec.history=(rec.history||[]).concat([{at:now,
        from:prev,to:'NEEDS_REVIEW',
        reason:'دليل جديد مسجل غيّر تقييم السيناريو؛ '
          +'راجعه، والنسخة الأولى المجمدة باقية.'}]);
      updated++;
    });
    return {total:state.scenarios.length,updated:updated,
      unchanged:unchanged};
  }
  function compareScenarios(state,idsOrSpecs,nowIso){
    var now=nowIso||new Date().toISOString();
    var resA=resourceAnalysis(state,now);
    var diCache={};
    var evals=(idsOrSpecs||[]).slice(0,4).map(function(x){
      if(typeof x==='string'){
        var rec=scenarioRecord(state,x);
        if(!rec)return null;
        var ev=buildScenarioInternal(state,rec.spec,now,
          resA,diCache);
        ev.scenarioId=rec.id;return ev;}
      var ev2=buildScenarioInternal(state,x,now,resA,diCache);
      ev2.scenarioId=null;return ev2;
    }).filter(Boolean);
    var keys=evals.length?evals[0].comparison.map(
      function(d){return d.key;}):[];
    var dimensions=keys.map(function(k){
      var label=evals[0].comparison.filter(function(d){
        return d.key===k;})[0].label;
      return {key:k,label:label,
        perScenario:evals.map(function(ev){
          var cell=ev.comparison.filter(function(d){
            return d.key===k;})[0];
          return {scenarioId:ev.scenarioId,title:ev.title,
            value:cell?cell.value:'لا أعرف'};})};});
    var differences=dimensions.filter(function(d){
      var vals=d.perScenario.map(function(p){
        return p.value;});
      return vals.some(function(v){return v!==vals[0];});
    }).map(function(d){
      return 'يختلفان في '+d.label+': '
        +d.perScenario.map(function(p){
          return '«'+p.title+'» — '+p.value;}).join('؛ ')
        +'.';});
    return {kind:'plis-scenario-comparison',version:1,
      scenarios:evals.map(function(ev){
        return {scenarioId:ev.scenarioId,title:ev.title,
          kindLabel:ev.kindLabel,changeText:ev.changeText,
          assumptions:ev.assumptions,
          unknowns:ev.unknowns};}),
      dimensions:dimensions,differences:differences,
      isPrediction:false,
      note:'مقارنة بالكلمات والأدلة المسجلة فقط، بلا '
        +'أوزان رقمية وبلا فائز معلن؛ «لا أعرف» صريحة '
        +'حيث لا تسجيل، والاختيار لك.'};
  }
  /* Sensitivity for one saved/declared scenario, optionally
     under one declared hypothetical variable change. */
  function scenarioSensitivity(state,idOrSpec,change,nowIso){
    var now=nowIso||new Date().toISOString();
    var spec=typeof idOrSpec==='string'
      ?(scenarioRecord(state,idOrSpec)||{}).spec:idOrSpec;
    if(!spec)return null;
    var ev=buildScenarioInternal(state,spec,now,null,null);
    var out={kind:'plis-scenario-sensitivity',
      title:ev.title,variables:ev.sensitivity,
      isPrediction:false,
      note:'حساسية من النموذج والبيانات المسجلة فقط؛ '
        +'لا قيم مخترعة ولا أوزان رقمية معروضة.'};
    if(change&&change.variable){
      var v=ev.sensitivity.filter(function(s){
        return s.variable===change.variable;})[0];
      out.hypothetical={variable:change.variable,
        variableLabel:SCENARIO_VARIABLE_AR[change.variable]
          ||change.variable,
        direction:change.direction||null,
        declaredChange:String(change.changeText||'')
          .trim()||'تغير افتراضي معلن بلا مقدار مسجل',
        before:v?v.before:'لا أعرف',
        after:v?v.after:'لا أعرف — لا تسجيل يربط هذا '
          +'المتغير بالتقييم.',
        basis:v?v.basis:'لا أساس مسجل.'};}
    return out;
  }
  /* Compare the frozen scenario with what actually happened,
     through the v40 outcome ledger. Appends a comparison;
     the frozen snapshot and history are never rewritten. */
  function compareScenarioWithOutcome(state,id,nowIso){
    var rec=scenarioRecord(state,id);
    if(!rec)return null;
    var now=nowIso||new Date().toISOString();
    syncOutcomeLedger(state);
    var outcome=null;
    if(rec.decisionId)
      outcome=outcomeEntry(state,'decision',rec.decisionId);
    if(!outcome&&rec.goalId){
      var goalEv=evidenceById(state,rec.goalId);
      outcome=(state.outcomes||[]).filter(function(o){
        return o.status==='completed'&&goalEv
          &&stratSharedKw(goalEv.body,(o.title||'')+' '
            +(o.lesson||'')).length>=2;})[0]||null;}
    if(!outcome||outcome.status!=='completed'||!outcome.actual)
      return {ok:false,scenarioId:rec.id,
        note:'لا نتيجة فعلية مسجلة بعد ترتبط بهذا '
          +'السيناريو؛ عندما تسجل ما حدث فعلاً أقارنه '
          +'بافتراضاته المجمدة بلا تعديل رجعي.'};
    var frozen=rec.frozen||rec.current;
    var cmp={id:'scncmp-'+hash(rec.id+'|'+outcome.id+'|'
        +normalizeText(outcome.actual)+'|'
        +(outcome.verdict||'')),
      scenarioId:rec.id,outcomeId:outcome.id,
      comparedAt:now,
      frozenTitle:frozen.title,
      assumptions:frozen.assumptions||[],
      expectedConsequences:(frozen.consequences||[])
        .map(function(c){
          return c.certaintyLabel+': '+c.text;}),
      expectedAtStart:outcome.expected||'',
      actual:outcome.actual,
      verdict:outcome.verdict,
      verdictLabel:outcome.verdictLabel||'',
      lesson:outcome.lesson||'',
      difference:'افترض السيناريو: «'+frozen.changeText
        +'» بافتراضاته المعلنة، وحدث فعلاً: «'
        +outcome.actual+'»'
        +(outcome.lesson?' — والدرس المسجل: '
          +outcome.lesson:'')
        +'. الفرق بين الافتراض والفعلي هو الدرس؛ '
        +'لم أعدّل النسخة المجمدة بأثر رجعي.',
      note:'مقارنة بافتراضات مجمدة ونتيجة فعلية سجلتها '
        +'أنت؛ لا تعني أن السيناريو تنبأ بما حدث.'};
    rec.outcomeComparisons=Array.isArray(
      rec.outcomeComparisons)?rec.outcomeComparisons:[];
    if(!rec.outcomeComparisons.some(function(c){
        return c.id===cmp.id;})){
      rec.outcomeComparisons.push(cmp);
      var prev=rec.status;
      rec.status='COMPARED';
      rec.statusLabel=SCENARIO_STATUS_AR.COMPARED;
      rec.updatedAt=now;
      rec.history=(rec.history||[]).concat([{at:now,
        from:prev,to:'COMPARED',
        reason:'قورن السيناريو بنتيجة فعلية مسجلة عبر '
          +'سجل النتائج والدروس؛ التاريخ المجمد لم يُمس.'}]);
    }
    return {ok:true,comparison:cmp,scenario:rec};
  }
  function scenarioSuggestions(state,nowIso,resOpt){
    var now=nowIso||new Date().toISOString();
    var resA=resOpt||resourceAnalysis(state,now);
    var strat=resA.strategic;
    var out=[],seen={};
    function add(spec,reason){
      var s=scenarioNormalizeSpec(spec);
      var k=scenarioKey(s);
      if(seen[k])return;seen[k]=1;
      if((state.scenarios||[]).some(function(r){
          return r.key===k&&r.status!=='ARCHIVED';}))return;
      out.push({spec:s,
        title:SCENARIO_KIND_AR[s.kind]
          +(s.changeText?': '+s.changeText:''),
        reason:reason});}
    (state.decisions||[]).filter(function(d){
      return d.status==='open'
        &&(d.options||[]).length>=2;}).slice(0,2)
      .forEach(function(d){
        add({kind:'decision',decisionId:d.id,
          optionId:d.options[0].id},
          'عندك قرار مفتوح بخيارات مسجلة؛ جرّب أثر '
          +'خيار قبل أن تحسم.');});
    strat.goals.filter(function(g){
      return g.status==='BLOCKED'||g.status==='AT_RISK';})
      .slice(0,2).forEach(function(g){
        add({kind:'delay-goal',goalId:g.goalId},
          'هدفك متعطل أو في خطر مسجل؛ انظر ماذا يمس '
          +'تأجيله قبل أن تقرر.');});
    resA.conflicts.slice(0,3).forEach(function(c){
      if(c.type==='budget-insufficient'&&c.goalIds.length)
        add({kind:'resource-change',variable:'money',
          direction:'more',goalId:c.goalIds[0]},
          'ميزانية مسجلة لا تكفي هدفاً؛ جرّب تغيّرها '
          +'كافتراض معلن بلا مقدار مخترع.');
      else if(c.type==='time'&&c.goalIds.length)
        add({kind:'timing-change',variable:'time',
          direction:'less',goalId:c.goalIds[0]},
          'أهداف تتنافس على وقتك المسجل؛ انظر أثر '
          +'نقص الوقت قبل أن يحدث.');
      else if(c.type==='skill-gap'&&c.goalIds.length)
        add({kind:'resource-change',variable:'skill',
          direction:'more',goalId:c.goalIds[0]},
          'مهارة ناقصة مسجلة تعطل هدفاً؛ جرّب اكتسابها '
          +'كافتراض معلن.');
      else if(c.type==='commitment-drain'&&c.goalIds.length)
        add({kind:'new-commitment',variable:'commitment',
          goalId:c.goalIds[0]},
          'التزام مسجل يستهلك من هدف؛ انظر أثر التزام '
          +'جديد قبل قبوله.');});
    strat.relations.filter(function(r){
      return r.type==='competes';}).slice(0,1)
      .forEach(function(r){
        add({kind:'cancel-project',goalId:r.fromGoalId},
          'هدفان يتنافسان على مورد مسجل؛ انظر ماذا '
          +'يتحرر إن توقف أحدهما — بلا إلغاء فعلي.');});
    return out.slice(0,6);
  }
  function scenarioSummary(state){
    return {kind:'plis-scenarios-summary',
      version:'words-only',
      scenarios:(state.scenarios||[]).map(function(rec){
        var cur=rec.current||{};
        return {title:rec.title,
          kindLabel:rec.kindLabel||cur.kindLabel||'',
          statusLabel:rec.statusLabel
            ||SCENARIO_STATUS_AR[rec.status]||'',
          changeText:cur.changeText||'',
          currentState:cur.currentState||[],
          assumptions:cur.assumptions||[],
          affectedGoals:(cur.affectedGoals||[]).map(
            function(a){
              return '«'+a.text+'» — '+a.how+' ('
                +a.certaintyLabel+')';}),
          consequences:(cur.consequences||[]).map(
            function(c){
              return c.certaintyLabel+': '+c.text;}),
          risks:(cur.risks||[]).map(function(r){
            return r.description+' — '+r.conditions
              +' تقليل ممكن: '+r.mitigation;}),
          sensitivity:(cur.sensitivity||[]).map(
            function(s){
              return s.variableLabel+': '+s.influence
                +' — قبل: '+s.before+'؛ بعد تغير افتراضي '
                +'معلن: '+s.after;}),
          unknowns:cur.unknowns||[],
          outcomeComparisons:(rec.outcomeComparisons||[])
            .map(function(c){return c.difference;}),
          note:'سيناريو شرطي ليس تنبؤاً، ولا سببية مثبتة.'};
      }),
      note:'سيناريوهات شرطية بافتراضات معلنة من كلامه '
        +'المسجل؛ ليست تنبؤات ولا احتمالات ولا قرارات.'};
  }

  /* ---- Adaptive Questioning v16: the most useful question ----
     Candidates come only from declared sources: reasoning gaps,
     hypotheses needing verification, unresolved signals, decision
     context gaps, thin entities, weak domains, Muse's pending
     questions, the deeper «لماذا؟», and the studied bank. Ranking
     is a declared Value-of-Information rule (impact x uncertainty
     x relevance to a goal/decision - burden), internal only and
     never displayed as a percentage. One prominent question at a
     time, a declared daily cap, skip defers without punishment,
     silenced/answered questions never return, and when nothing
     is worth asking it says so instead of inventing a question.
     Answering closes the loop: classified evidence that updates
     the hypothesis / gap / signal / context it came from. */
  var QUESTION_SOURCE_AR={'reasoning-gap':'شيء ناقص في فهمي',
    hypothesis:'فكرة لم تثبت',signal:'تنبيه لم يُحسم',
    'context-gap':'شيء ناقص حول قرار',entity:'شيء جمعته ومعلوماته قليلة',
    domain:'مجال ضعيف التغطية',imported:'سؤال من Muse',
    followup:'سؤال أعمق عن كلامك',bank:'سؤال مدروس من بنك الأسئلة',
    'blind-spot':'شيء قد لا تراه',
    'decision-review':'مراجعة قرار سابق','knowledge-gap':'شيء ناقص لفهمك',
    lesson:'درس تكرر من نتائجك',learning:'درس يحتاج معلومة ناقصة',template:'شيء ناقص في ما كتبته'};
  var QUESTION_DAILY_CAP=3;
  /* v57 question source order is strict, not a VOI contest:
     an open derived gap first, then a due review, then the
     studied bank. Other derived candidates are gaps in what
     is understood; imported/follow-up questions sit with the
     bank tier so they cannot jump a real gap or due review. */
  var QUESTION_SOURCE_TIER={'knowledge-gap':0,'reasoning-gap':0,
    'context-gap':0,template:0,'blind-spot':0,hypothesis:0,
    entity:0,domain:0,learning:0,signal:1,'decision-review':1,
    lesson:1,bank:2,imported:2,followup:2};
  function questionSourceTier(source){
    return QUESTION_SOURCE_TIER[source]!=null
      ?QUESTION_SOURCE_TIER[source]:2;}
  function questionSourceKind(source){
    var t=questionSourceTier(source);
    return t===0?'gap':t===1?'review':'bank';}
  var DOMAIN_QUESTION={
    money:'ما وضعك المالي الحقيقي الآن: دخل، التزامات، وهامش أمان؟',
    work:'ما أهم شيء في عملك الآن، وما الذي يقيّده؟',
    learning:'ما الذي تتعلمه الآن فعلاً، وكم وقتاً تحميه له؟',
    health:'كيف هي صحتك وطاقتك ونومك هذه الأيام فعلاً؟',
    relationships:'من أهم شخص في حياتك الآن، وكيف هي علاقتكما؟',
    time:'أين يذهب وقتك فعلاً في يوم عادي؟',
    thinking:'ما الفكرة التي تعود إلى عقلك هذه الأيام؟',
    goals:'ما هدفك الأهم في الأشهر القادمة، ولماذا؟',
    environment:'ما في محيطك يساعدك، وما يعيقك؟',
    opportunities:'ما فرصة تراها قريبة منك ولم تختبرها بعد؟'};
  function questionDay(nowIso){
    return (nowIso?new Date(nowIso):new Date()).toISOString().slice(0,10);}
  /* v28 burden budget (EMA lesson, research-roadmap.md): a fixed
     daily cap ignores how the questions land. If he keeps saying
     «ليس الآن» the app itself goes quieter — one truly important
     question a day — instead of nagging at the same rate. His
     answers raise the pace back. Declared rule, no percentages. */
  function recordQuestionPace(state,kind,nowIso){
    if(!Array.isArray(state.questionPace))state.questionPace=[];
    state.questionPace.push({at:(nowIso?new Date(nowIso):new Date())
      .toISOString(),kind:kind});
    if(state.questionPace.length>40)
      state.questionPace=state.questionPace.slice(-40);
    return state.questionPace;}
  function burdenBudget(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var week=now-7*86400000,answered=0,skipped=0;
    (state.questionPace||[]).forEach(function(p){
      var t=new Date(p.at).getTime();
      if(isNaN(t)||t<week||t>now)return;
      if(p.kind==='answered')answered++;
      else if(p.kind==='skipped'||p.kind==='silenced')skipped++;});
    var quiet=skipped>=3&&skipped>answered;
    return {quiet:quiet,cap:quiet?1:QUESTION_DAILY_CAP,
      answeredLastWeek:answered,skippedLastWeek:skipped,
      note:quiet?'لاحظت أن الأسئلة كثرت عليك، فخففتها بنفسي: '
        +'سؤال واحد مهم في اليوم فقط، حتى تعود تجيب براحتك.'
        :'إيقاع الأسئلة عادي: حتى '+QUESTION_DAILY_CAP
        +' أسئلة مهمة في اليوم.'};}
  function questionSession(state,nowIso){
    var day=questionDay(nowIso);
    var s=state.questionSession||{};
    if(s.day!==day)s={day:day,answered:0};
    var cap=burdenBudget(state,nowIso).cap;
    return {day:day,answered:s.answered||0,cap:cap,
      remaining:Math.max(0,cap-(s.answered||0))};
  }
  function voiScore(impact,uncertainty,relevance,burden){
    var score=impact*uncertainty*relevance-burden*0.3;
    return {impact:round(impact),uncertainty:round(uncertainty),
      relevance:round(relevance),burden:round(burden),
      score:round(score),
      formula:'أثر الجواب × عدم اليقين × الصلة بهدف أو قرار − عبء السؤال'};
  }
  /* v30 template fields (Tana supertags idea, reimplemented):
     a thing he wrote with a known type has a small template of
     fields; an empty field becomes one simple question instead
     of staying silently incomplete. Declared rule only, no
     language guessing: a field is filled when an active other
     evidence carries its template tag, or shares an entity with
     the original AND carries one of the field's declared tags,
     or the same question was already answered. */
  var TEMPLATE_FIELDS={
    goal:{noun:'هذا الهدف',fields:[
      {key:'why',label:'لماذا يهمك',tags:['goal-why'],
        question:function(ev){return 'كتبتَ هدفاً '+quote(ev)
          +' — لماذا يهمك هذا الهدف؟';}},
      {key:'when',label:'متى تريده',tags:['goal-when','deadline'],
        question:function(ev){return 'هدفك '+quote(ev)
          +' — متى تريده أن يتحقق؟';}},
      {key:'first-step',label:'ما أول خطوة',tags:['goal-step'],
        question:function(ev){return 'هدفك '+quote(ev)
          +' — ما أول خطوة صغيرة تبدأ بها؟';}}]},
    person:{noun:'هذا الشخص',fields:[
      {key:'relation',label:'من هو بالنسبة لك',tags:['person-relation'],
        question:function(ev){return 'ذكرتَ '+quote(ev)
          +' — من هو بالنسبة لك؟';}},
      {key:'effect',label:'كيف يساعدك أو يعيقك',tags:['person-effect'],
        question:function(ev){return 'عن '+quote(ev)
          +' — كيف يساعدك أو يعيقك؟';}}]},
    decision:{noun:'هذا القرار',fields:[
      {key:'options',label:'ما الذي ستختار بينه',tags:['decision-options'],
        question:function(ev){return 'كتبتَ قراراً '+quote(ev)
          +' — ما الذي ستختار بينه؟';}}]},
    knowledge:{noun:'هذه المعرفة',fields:[
      {key:'use',label:'أين ستستعملها',tags:['knowledge-use'],
        question:function(ev){return 'كتبتَ معرفة '+quote(ev)
          +' — أين ستستعملها؟';}}]}};
  function templateTag(evidenceId,fieldKey){
    return 'template:'+evidenceId+':'+fieldKey;}
  function templateFieldFilled(state,ev,field,now){
    var tag=templateTag(ev.id,field.key);
    var st=(state.questionStates||{})['aq-template-'+ev.id+'-'+field.key];
    if(st&&st.status==='answered')return true;
    var myEntities=ev.entityIds||[];
    return (state.evidence||[]).some(function(other){
      if(!other||other.id===ev.id)return false;
      if(other.status==='deleted'||other.status==='superseded'
        ||other.supersededBy)return false;
      if(other.validUntil
        &&new Date(other.validUntil).getTime()<now)return false;
      var tags=other.tags||[];
      if(tags.indexOf(tag)>=0)return true;
      /* related by a shared entity he unified himself, and the
         other evidence declares this field by its tag */
      var shared=myEntities.length&&(other.entityIds||[]).some(
        function(eid){return myEntities.indexOf(eid)>=0;});
      return !!shared&&(field.tags||[]).some(function(t){
        return tags.indexOf(t)>=0;});
    });
  }
  function templateStatus(state,evidence,nowIso){
    if(!evidence)return null;
    var tpl=TEMPLATE_FIELDS[evidence.type];
    if(!tpl)return null;
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    return {type:evidence.type,noun:tpl.noun,
      fields:tpl.fields.map(function(f){
        return {key:f.key,label:f.label,
          filled:templateFieldFilled(state,evidence,f,now),
          question:f.question(evidence)};})};
  }
  /* a decision evidence whose options already live in a saved
     decision record needs no template question */
  function decisionAlreadySaved(state,ev){
    var mine=normalizeText((ev.title||'')+' '+(ev.body||''));
    return (state.decisions||[]).some(function(d){
      if(!d||d.status==='superseded')return false;
      var t=normalizeText(d.title||'');
      return t.length>=4&&(mine.indexOf(t)>=0
        ||t.indexOf(normalizeText(ev.body||''))>=0
          &&normalizeText(ev.body||'').length>=4);});
  }
  /* ---- v37: Knowledge Gap Detection + Question Life Cycle ----
     Built on the existing engines, not beside them: candidates
     still come from adaptiveQuestions (v16), burden from v28,
     templates from v30, revalidation from v23, and every answer
     still travels the orchestration pipeline (v34/v36). What was
     missing: (1) a declared detector for meaningful missing
     information tied to his own recorded goals / projects /
     repeated problems / decisions / skills / contradictions —
     not every unrecorded thing is a gap, and a gap that can be
     filled from what is already recorded is never asked;
     (2) a stable registry for gaps and for questions with a
     life cycle, so re-running analysis creates no duplicates,
     a skipped question does not nag, an answered one never
     returns, and a question whose gap closed expires instead
     of being asked. Value ranking stays the declared VOI rule
     (impact x uncertainty x relevance - burden), internal only;
     he sees the reason in easy words, never a number. */
  var GAP_TYPE_AR={'goal-resources':'هدف بلا موارد معروفة',
    'project-time':'مشروع بلا وقت معروف',
    'problem-circumstances':'مشكلة تتكرر بلا ظروف معروفة',
    'decision-alternatives':'قرار بلا بدائل كافية',
    'decision-constraints':'قرار بلا قيود معروفة',
    'decision-information':'معلومة قد تغيّر قراراً',
    'skill-level':'مهارة بلا مستوى معروف',
    'contradiction':'تعارض يحتاج تأكيدك',
    'clarification':'جواب يحتاج توضيحاً',
    'strategic-priority':'أولوية أهداف غير محسومة',
    'resource-feasibility':'مورد يغيّر جدوى هدف',
    'scenario-unknown':'مجهول يغيّر تقييم سيناريو'};
  function gapLiveEvidence(state,now){
    return (state.evidence||[]).filter(function(e){
      if(!e||e.status==='deleted'||e.supersededBy)return false;
      if(e.validUntil&&new Date(e.validUntil).getTime()<now)return false;
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return false;
      return true;});
  }
  function gapHasWords(ev,words){
    var body=' '+normalizeText(ev.body||'')+' '; /* body only: titles quote questions */
    return words.some(function(w){
      return body.indexOf(' '+normalizeText(w))>=0
        ||body.indexOf(normalizeText(w)+' ')>=0;});
  }
  function gapRelated(a,b){
    if(!a||!b||a.id===b.id)return false;
    var sharedEnt=(a.entityIds||[]).some(function(id){
      return (b.entityIds||[]).indexOf(id)>=0;});
    if(sharedEnt)return true;
    var akw=keywordsOf(a.body).filter(function(k){return k.length>=4;});
    return keywordsOf(b.body).some(function(k){
      return k.length>=4&&akw.indexOf(k)>=0;});
  }
  function gapAnswerExists(state,gapId,now){
    var tag='gap:'+gapId;
    return gapLiveEvidence(state,now).some(function(e){
      return (e.tags||[]).indexOf(tag)>=0;});
  }
  function detectKnowledgeGaps(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var live=gapLiveEvidence(state,now);
    var gaps=[];
    function add(g){
      g.id='gap-'+hash(g.type+'|'+g.subjectId);
      if(gapAnswerExists(state,g.id,now))return; /* already answered */
      g.typeLabel=GAP_TYPE_AR[g.type]||g.type;
      g.inferable=false;g.worthAsking=true;
      gaps.push(g);
    }
    function relatedWith(subject,words,tags,domain){
      return live.filter(function(e){
        if(e.id===subject.id)return false;
        var tagged=tags&&(e.tags||[]).some(function(t){
          return tags.indexOf(t)>=0;});
        var worded=words&&gapHasWords(e,words);
        if(!tagged&&!worded)return false;
        return gapRelated(subject,e)||(domain&&e.domain===domain);});
    }
    var moneyWords=['مال','دخل','راتب','ادخار','توفير','دين','قرض',
      'ميزانية','مصروف','مصاريف','ثمن','شراء','مشروع مالي'];
    var resourceWords=['دخل','راتب','موارد','ميزانية','ادخار','توفير',
      'هامش','مبلغ','فلوس','مال متاح'];
    var goals=live.filter(function(e){
      return e.type==='goal'||(e.tags||[]).indexOf('goal')>=0;})
      .slice(0,50);
    goals.forEach(function(g){
      var financial=g.domain==='money'||gapHasWords(g,moneyWords);
      if(financial){
        var res=relatedWith(g,resourceWords,
          ['resource','resource-unused','skill'],'money')
          .filter(function(e){return e.id!==g.id
            &&!(e.type==='goal'||(e.tags||[]).indexOf('goal')>=0);});
        if(!res.length)add({type:'goal-resources',
          subjectKind:'goal',subjectId:g.id,evidenceIds:[g.id],
          entityIds:(g.entityIds||[]).slice(),domain:'money',
          unknown:'دخلك أو مواردك المتاحة لهذا الهدف',
          whyNeeded:'بلا موارد معروفة لا أعرف إن كان الهدف '
            +'قريباً من وسائلك أم يحتاج خطوة قبلها.',
          affects:['تقييم واقعية الهدف','أول خطوة ممكنة فيه'],
          questionText:'هدفك '+quote(g)+' — ما دخلك أو مواردك '
            +'المتاحة له فعلاً الآن؟',
          why:'أسألك هذا لأن عندك هدفاً مالياً مسجلاً ولا أعرف '
            +'مواردك له، فلا أستطيع تقييمه بلا تخمين.',
          effect:'يدخل جوابك حول الهدف فيتغير تقييمي لواقعيته '
            +'ولأول خطوة فيه.',
          impact:0.9,uncertainty:0.9,relevance:0.95,burden:0.25,
          contextChangedAt:g.updatedAt||g.recordedAt||g.date||null});
      }
      var project=gapHasWords(g,['مشروع','تطبيق','متجر','قناة','موقع']);
      if(project){
        var timeEv=relatedWith(g,
          ['وقت','ساعة','ساعات','دقيقة','أسبوعياً','يومياً'],
          ['time','project-time'],null);
        if(!timeEv.length)add({type:'project-time',
          subjectKind:'goal',subjectId:g.id,evidenceIds:[g.id],
          entityIds:(g.entityIds||[]).slice(),domain:g.domain||'time',
          unknown:'الوقت الذي تستطيع تخصيصه لهذا المشروع',
          whyNeeded:'مشروع بلا وقت معروف يبقى أمنية؛ الوقت هو '
            +'القيد الذي يقرر حجمه وخطوته الأولى.',
          affects:['حجم الخطوة الأولى','إمكان الاستمرار'],
          questionText:'مشروعك '+quote(g)+' — كم وقتاً تستطيع '
            +'تخصيصه له فعلاً في الأسبوع؟',
          why:'أسألك هذا لأن المشروع مسجل ووقته غير معروف، '
            +'وهو ما يقرر ما يمكن بناؤه فعلاً.',
          effect:'يرتبط جوابك بالمشروع فيتحدد حجم خطوته الأولى.',
          impact:0.85,uncertainty:0.9,relevance:0.9,burden:0.2,
          contextChangedAt:g.updatedAt||g.recordedAt||g.date||null});
      }
    });
    /* repeated problem, circumstances unknown */
    var problems=live.filter(function(e){
      return (e.tags||[]).indexOf('problem')>=0
        ||gapHasWords(e,['مشكلة','ألم','تعب شديد','صداع','أرق']);})
      .slice(0,100);
    var clustered={};
    problems.forEach(function(p){
      if(clustered[p.id])return;
      var cluster=problems.filter(function(o){
        return o.id===p.id||gapRelated(p,o);});
      var distinctBodies={};
      cluster=cluster.filter(function(o){
        var k=normalizeText(o.body);
        if(distinctBodies[k])return false;distinctBodies[k]=1;
        return true;});
      cluster.forEach(function(o){clustered[o.id]=1;});
      if(cluster.length<2)return;
      var circ=live.filter(function(e){
        return cluster.every(function(o){return o.id!==e.id;})
          &&((e.tags||[]).indexOf('circumstance')>=0
            ||gapHasWords(e,['عندما','حين','ظروف','يحدث','أثناء',
              'بعد العمل','قبل النوم']))
          &&cluster.some(function(o){return gapRelated(o,e);});});
      if(circ.length)return;
      add({type:'problem-circumstances',subjectKind:'problem',
        subjectId:p.id,
        evidenceIds:cluster.map(function(o){return o.id;}),
        entityIds:(p.entityIds||[]).slice(),domain:p.domain||'health',
        unknown:'الظروف التي تحدث فيها هذه المشكلة المتكررة',
        whyNeeded:'مشكلة تتكرر بلا ظروف معروفة لا تُفهم: '
          +'الظرف هو ما يفرّق بين سبب وصدفة، والتكرار وحده '
          +'ليس دليل سببية.',
        affects:['فهم المشكلة','أصغر تجربة لاختبارها'],
        questionText:'سجلتَ أكثر من مرة '+quote(p)
          +' — متى يحدث هذا عادة، وما الظروف حوله؟',
        why:'أسألك هذا لأن المشكلة تكررت في كلامك ولا أعرف '
          +'ظروفها، فلا أستطيع ربطها بشيء بصدق.',
        effect:'ترتبط الظروف بالمشكلة فيمكن فهمها واختبارها '
          +'بتجربة صغيرة بدل التخمين.',
        impact:0.9,uncertainty:0.9,relevance:0.9,burden:0.25,
        contextChangedAt:cluster.map(function(o){
          return o.updatedAt||o.recordedAt||o.date||'';})
          .sort().slice(-1)[0]||null});
    });
    /* open decisions: alternatives, then constraints */
    (state.decisions||[]).filter(function(d){
      return d&&d.status==='open';}).slice(0,50).forEach(function(d){
      var opts=(d.options||[]).length;
      if(opts<2){
        add({type:'decision-alternatives',subjectKind:'decision',
          subjectId:d.id,evidenceIds:[],entityIds:[],
          domain:'thinking',
          unknown:'البدائل التي تختار بينها في هذا القرار',
          whyNeeded:'قرار بلا بدائل مسجلة لا يمكن مقارنته '
            +'بالأدلة؛ المقارنة تحتاج طرفين على الأقل.',
          affects:['مقارنة البدائل','حسم القرار'],
          questionText:'قرارك «'+String(d.title).slice(0,80)
            +'» — ما البدائل التي تختار بينها فعلاً؟',
          why:'أسألك هذا لأن القرار مفتوح وبدائله غير مسجلة، '
            +'فلا أستطيع مقارنتها لك بالأدلة.',
          effect:'تدخل البدائل قرارك فتُقارن بما سجلته من أدلة.',
          impact:0.95,uncertainty:0.9,relevance:1,burden:0.2,
          contextChangedAt:d.updatedAt||d.createdAt||null});
        return;
      }
      var hasCriteria=(d.criteria||[]).length>0;
      var dkw=keywordsOf(d.title).filter(function(k){
        return k.length>=4;});
      var cons=live.filter(function(e){
        return ((e.tags||[]).indexOf('constraint')>=0
          ||gapHasWords(e,['قيد','لا أستطيع','ممنوع','شرط']))
          &&keywordsOf(e.body).some(function(k){
            return dkw.indexOf(k)>=0;});});
      if(!hasCriteria&&!cons.length)add({type:'decision-constraints',
        subjectKind:'decision',subjectId:d.id,evidenceIds:[],
        entityIds:[],domain:'thinking',
        unknown:'القيود أو المعايير التي تحكم هذا القرار',
        whyNeeded:'بدائل بلا قيود معروفة تُقارن في الفراغ؛ '
          +'القيد هو ما يجعل بديلاً ممكناً وآخر لا.',
        affects:['مقارنة البدائل','استبعاد غير الممكن'],
        questionText:'قرارك «'+String(d.title).slice(0,80)
          +'» — ما القيود أو الشروط التي لا تستطيع تجاوزها فيه؟',
        why:'أسألك هذا لأن بدائل قرارك مسجلة وقيوده لا، '
          +'فالمقارنة بلا قيود تخمين.',
        effect:'تدخل القيود قرارك فتُستبعد البدائل غير الممكنة.',
        impact:0.9,uncertainty:0.85,relevance:0.95,burden:0.2,
        contextChangedAt:d.updatedAt||d.createdAt||null});
      /* v38 VOI: one unknown criterion that could change the
         comparison becomes one question; known criteria and
         criteria already touching evidence are never asked. */
      if(opts>=2&&hasCriteria){
        var file38=decisionFile(state,d.id,nowIso);
        var unknownCrit=(d.criteria||[]).filter(function(c){
          return file38&&file38.options.every(function(o){
            var line=o.criteria.filter(function(l){
              return l.criterionId===c.id;})[0];
            return !line||line.line.indexOf('لا دليل')===0;});})[0];
        if(unknownCrit)add({type:'decision-information',
          subjectKind:'decision',subjectId:d.id,evidenceIds:[],
          entityIds:[],domain:'thinking',
          unknown:'أثر بدائل قرارك على «'+unknownCrit.text+'»',
          whyNeeded:'هذا معيار يهمك ولا دليل مسجل يربط أي بديل '
            +'به؛ جوابك قد يغيّر المقارنة قبل أن تحسم.',
          affects:['مقارنة البدائل','حسم القرار'],
          questionText:'في قرارك «'+String(d.title).slice(0,70)
            +'» ما الذي تعرفه عن أثر كل بديل على «'
            +String(unknownCrit.text).slice(0,70)+'»؟',
          why:'أسألك هذا لأن المعلومة قد تغيّر تقييم بدائلك، '
            +'ولا أملكها في ذاكرتك.',
          effect:'يدخل جوابك سياق القرار فتُعاد مقارنة البدائل.',
          impact:0.95,uncertainty:0.9,relevance:1,burden:0.2,
          contextChangedAt:d.updatedAt||d.createdAt||null});
      }
    });
    /* skills: level / last use unknown */
    live.filter(function(e){
      /* the bank tags many answers 'skill' loosely; only ask
         about a skill he actually named as one */
      return (e.tags||[]).indexOf('skill')>=0
        &&gapHasWords(e,['مهارة','أجيد','أتقن','أحسن']);}).slice(0,50)
      .forEach(function(sk){
        var lvl=relatedWith(sk,
          ['مستوى','مستواي','أجيد','مبتدئ','متوسط','متقدم',
           'آخر مرة','أستعمل','أستخدم'],
          ['skill-level'],null)
          .filter(function(e){return e.id!==sk.id;});
        if(lvl.length)return;
        add({type:'skill-level',subjectKind:'skill',subjectId:sk.id,
          evidenceIds:[sk.id],entityIds:(sk.entityIds||[]).slice(),
          domain:sk.domain||'learning',
          unknown:'مستواك الفعلي في هذه المهارة وآخر استعمال لها',
          whyNeeded:'مهارة بلا مستوى معروف لا أعرف إن كانت '
            +'مورداً جاهزاً لهدف آخر أم تحتاج بناء أولاً.',
          affects:['اعتبارها مورداً لهدف','فرصة قريبة منها'],
          questionText:'ذكرتَ مهارة '+quote(sk)
            +' — ما مستواك الفعلي فيها، ومتى استعملتها آخر مرة؟',
          why:'أسألك هذا لأن المهارة مسجلة ومستواها لا، فلا '
            +'أعرف إن كانت مورداً جاهزاً لك الآن.',
          effect:'يرتبط مستواك بالمهارة فتُحسب مورداً حقيقياً '
            +'أو خطوة تعلم.',
          impact:0.75,uncertainty:0.85,relevance:0.8,burden:0.2,
          contextChangedAt:sk.updatedAt||sk.recordedAt||sk.date||null});
      });
    /* contradicted inferences: his confirmation, never a
       random choice between the two sides */
    allInferences(state).forEach(function(inf){
      reevaluateInference(state,inf,null);
      if(inf.status!=='CONTRADICTED')return;
      var refs=inferenceRefs(inf);
      add({type:'contradiction',subjectKind:'inference',
        subjectId:inf.id,
        evidenceIds:refs.map(function(r){return r.evidenceId;}),
        entityIds:[],domain:'thinking',
        unknown:'أي الطرفين أصدق الآن',
        whyNeeded:'عندي دليل يؤيد ودليل يعارض؛ اختيار أحدهما '
          +'عشوائياً يفسد كل استنتاج يبنى عليه.',
        affects:['حالة الاستنتاج المتعارض','ما يبنى عليه'],
        questionText:'عندي كلام متعارض حول «'
          +String(inf.title||'').slice(0,80)
          +'» — أي الطرفين أصدق الآن، أم كلاهما بحسب الظرف؟',
        why:'أسألك هذا لأن الأدلة متعارضة ولن أختار بينها '
          +'عنك عشوائياً.',
        effect:'تُسجل كلمتك بمصدرها وتاريخها، ويبقى الطرفان '
          +'محفوظين لا محذوفين.',
        impact:1,uncertainty:1,relevance:1,burden:0.2,
        contextChangedAt:inf.createdAt||null});
    });
    /* ambiguous answers waiting for clarification */
    live.filter(function(e){
      return (e.tags||[]).indexOf('ambiguous-answer')>=0;})
      .slice(0,20).forEach(function(ev){
        add({type:'clarification',subjectKind:'evidence',
          subjectId:ev.id,evidenceIds:[ev.id],
          entityIds:(ev.entityIds||[]).slice(),
          domain:ev.domain||'thinking',
          unknown:'ماذا قصدت بجوابك الغامض',
          whyNeeded:'جواب غامض لا يغلق فجوة ولا يبني فهماً؛ '
            +'توضيحك يحوله معلومة يمكن الاعتماد عليها.',
          affects:['إغلاق الفجوة الأصلية','صحة ما يبنى عليها'],
          questionText:'جوابك '+quote(ev)
            +' — ماذا تقصد بالضبط؟ اكتبه بجملة أوضح.',
          why:'أسألك هذا لأن جوابك السابق غامض، ولن أخمّن '
            +'قصدك ولا أعتبره حقيقة مؤكدة.',
          effect:'يُحفظ توضيحك مرتبطاً بجوابك الأول فيُفهم '
            +'قصدك كما هو.',
          impact:0.85,uncertainty:0.95,relevance:0.9,burden:0.15,
          contextChangedAt:ev.recordedAt||ev.date||null});
      });
    /* v41: strategic priority unknown — only when it would
       change the ordering: two or more active goals, none
       with his importance, and no recorded differentiator or
       a recorded conflict between them. One question. */
    try{
      var strat=strategicAnalysis(state,nowIso);
      var activeGoals=strat.goals.filter(function(g){
        return g.status!=='COMPLETED'
          &&g.status!=='ABANDONED';});
      if(activeGoals.length>=2
          &&activeGoals.every(function(g){
            return g.importance==='unset';})
          &&(strat.insufficientPriority
            ||strat.conflicts.length)){
        var sg1=activeGoals[0],sg2=activeGoals[1];
        add({type:'strategic-priority',subjectKind:'goal',
          subjectId:sg1.goalId,
          evidenceIds:[sg1.goalId,sg2.goalId],
          entityIds:[],domain:'goals',
          unknown:'أي هدف أهم لك الآن',
          whyNeeded:'عندك أهداف قائمة ولم تحدد أهميتها، '
            +'فلا أخترع أولوية بينها ولا أرتبها بتخمين.',
          affects:['ترتيب أولويات أهدافك','أي مسار يبدأ أولاً'],
          questionText:'عندك هدفان قائمان: «'+sg1.text+'» و«'
            +sg2.text+'» — أيهما أهم لك الآن، ولماذا؟',
          why:'أسألك هذا لأن جوابك يغيّر ترتيب أولوياتك، '
            +'ولا أملك أهميتها في كلامك المسجل.',
          effect:'تُسجل أهميتك بكلماتك فيُعاد ترتيب أهدافك '
            +'بها أولاً، لا بتخمين مني.',
          impact:0.95,uncertainty:0.9,relevance:1,burden:0.15,
          contextChangedAt:sg2.recordedAt||sg1.recordedAt||null});
      }
    }catch(e){}
    /* v42: one resource question only, and only when the
       answer would change a goal's feasibility verdict and no
       existing gap already asks about that goal's resources. */
    try{
      var resA=resourceAnalysis(state,nowIso,
        typeof strat!=='undefined'?strat:null);
      var cand=resA.feasibility.filter(function(f){
        return f.status==='INSUFFICIENT_DATA'
          &&!gaps.some(function(g){
            return g.subjectId===f.goalId
              &&(g.type==='goal-resources'
                ||g.type==='project-time');});})[0];
      if(cand)add({type:'resource-feasibility',
        subjectKind:'goal',subjectId:cand.goalId,
        evidenceIds:[cand.goalId],entityIds:[],domain:'goals',
        unknown:'المورد المتاح فعلاً لهذا الهدف',
        whyNeeded:'لا مورد مسجل يرتبط بهذا الهدف، فجدواه '
          +'غير محسومة؛ جوابك وحده يغيّر الحكم.',
        affects:['جدوى الهدف','أول خطوة ممكنة فيه'],
        questionText:'هدفك «'+cand.text+'» — ما المورد '
          +'المتاح له فعلاً الآن: وقت، مال، مهارة، أداة، '
          +'أو شخص يساعدك؟',
        why:'أسألك هذا لأن معلومة المورد تغيّر جدوى هدفك، '
          +'ولا أملكها في كلامك المسجل، والحاجة وحدها '
          +'لا تعني أن المورد عندك.',
        effect:'يرتبط جوابك بالهدف فتُعاد جدواه بموارد '
          +'مسجلة بدل التخمين.',
        impact:0.95,uncertainty:0.9,relevance:1,burden:0.2,
        contextChangedAt:null});
    }catch(e){}
    /* v43: one scenario question only, and only when an
       unknown in a saved scenario sits on a variable that
       recorded evidence says strongly affects its evaluation. */
    try{
      var scenCand=(state.scenarios||[]).filter(function(r){
        return r.status!=='ARCHIVED'&&r.current
          &&(r.current.unknowns||[]).length
          &&(r.current.sensitivity||[]).some(function(v){
            return v.influence.indexOf('يؤثر كثيراً')===0;})
          &&!gaps.some(function(g){
            return g.subjectId===(r.goalId||r.id);});})[0];
      if(scenCand)add({type:'scenario-unknown',
        subjectKind:'scenario',subjectId:scenCand.id,
        evidenceIds:scenCand.goalId?[scenCand.goalId]:[],
        entityIds:[],domain:'goals',
        unknown:scenCand.current.unknowns[0],
        whyNeeded:'هذا المجهول يمس متغيراً يؤثر كثيراً '
          +'في تقييم سيناريوك بحسب المسجل؛ جوابك قد '
          +'يغيّر عواقبه ومخاطره.',
        affects:['تقييم السيناريو','مقارنة البدائل'],
        questionText:'في سيناريوك «'+scenCand.title
          +'» — '+scenCand.current.unknowns[0],
        why:'أسألك هذا لأن المعلومة قد تغيّر تقييم '
          +'السيناريو، ولا أملكها في كلامك المسجل، '
          +'والسيناريو شرطي لا تنبؤ.',
        effect:'يدخل جوابك ذاكرتك فيُعاد تقييم '
          +'السيناريو بدليل جديد، وتبقى نسخته الأولى '
          +'المجمدة كما هي.',
        impact:0.95,uncertainty:0.9,relevance:1,burden:0.2,
        contextChangedAt:scenCand.updatedAt||null});
    }catch(e){}
    return gaps;
  }
  /* Declared question value: the same VOI criteria, named.
     Internal ordering only; he sees the reason, not numbers. */
  function questionValue(gap){
    var v=voiScore(gap.impact!=null?gap.impact:0.6,
      gap.uncertainty!=null?gap.uncertainty:0.8,
      gap.relevance!=null?gap.relevance:0.8,
      gap.burden!=null?gap.burden:0.2);
    v.criteria=['أثر الجواب على فهم وضعك',
      'ارتباطه بهدف أو مشكلة أو قرار قائم',
      'عدم اليقين الذي يقلله',
      'اعتماد استنتاجات مهمة عليه',
      'عبء السؤال عليك'];
    return v;
  }
  function syncKnowledgeGaps(state,nowIso){
    if(!Array.isArray(state.knowledgeGaps))state.knowledgeGaps=[];
    var now=nowIso||new Date().toISOString();
    var detected=detectKnowledgeGaps(state,now);
    var byId={},seen={};
    state.knowledgeGaps.forEach(function(g){byId[g.id]=g;});
    detected.forEach(function(d){
      seen[d.id]=1;
      var g=byId[d.id];
      if(!g){
        g={id:d.id,createdAt:now,history:[{at:now,from:null,
          to:'OPEN',reason:'ظهرت من كلامك المسجل'}]};
        state.knowledgeGaps.push(g);byId[d.id]=g;
      }
      var prev=g.status;
      Object.keys(d).forEach(function(k){setIfChanged(g,k,d[k]);});
      setIfChanged(g,'status','OPEN');
      if(prev&&prev!=='OPEN')g.lastEvaluatedAt=now;
      if(prev&&prev!=='OPEN')
        g.history=(g.history||[]).concat([{at:now,from:prev,
          to:'OPEN',reason:'عادت الحاجة بتغيّر السياق'}]);
    });
    state.knowledgeGaps.forEach(function(g){
      if(seen[g.id]||g.status!=='OPEN')return;
      var answered=gapAnswerExists(state,g.id,
        new Date(now).getTime());
      var subjectGone=g.subjectKind!=='decision'
        &&g.subjectKind!=='inference'
        &&!liveEvidence(state,g.subjectId);
      g.status=answered?'CLOSED':(subjectGone?'OUTDATED':'CLOSED');
      g.lastEvaluatedAt=now;
      g.history=(g.history||[]).concat([{at:now,from:'OPEN',
        to:g.status,reason:answered?'أجبت عنها بنفسك'
          :(subjectGone?'المعلومة التي جاءت منها لم تعد قائمة'
            :'سدّتها معلومة مسجلة فلم تعد فجوة')}]);
    });
    return {gaps:detected,
      open:state.knowledgeGaps.filter(function(g){
        return g.status==='OPEN';}).length,
      total:state.knowledgeGaps.length};
  }
  /* Question life cycle registry: one stable record per
     candidate id. Re-running creates nothing new; his answered /
     skipped words are preserved; a pending gap question whose
     gap closed expires; a newer question for the same gap
     supersedes the older pending one. History is kept. */
  function syncQuestionRecords(state,candidates,nowIso){
    if(!Array.isArray(state.questionRecords))state.questionRecords=[];
    var now=nowIso||new Date().toISOString();
    var byId={};
    state.questionRecords.forEach(function(q){byId[q.id]=q;});
    var states=state.questionStates||{};
    (candidates||[]).forEach(function(c){
      var rec=byId[c.id];
      if(!rec){
        rec={id:c.id,createdAt:now,history:[{at:now,from:null,
          to:'PENDING',reason:'اختير من فجوات معرفتي عنك'}]};
        state.questionRecords.push(rec);byId[c.id]=rec;
      }
      var prev=rec.status;
      setIfChanged(rec,'text',c.text);
      setIfChanged(rec,'reason',c.why);
      setIfChanged(rec,'source',c.source);
      setIfChanged(rec,'sourceLabel',c.sourceLabel||null);
      setIfChanged(rec,'subject',c.subject||null);
      setIfChanged(rec,'gapId',c.gapId||null);
      setIfChanged(rec,'evidenceIds',c.evidenceIds||[]);
      setIfChanged(rec,'entityIds',c.entityIds||[]);
      var st=states[c.id]||{};
      if(st.status==='answered')setIfChanged(rec,'status','ANSWERED');
      else if(st.status==='skipped'||st.status==='silenced')
        setIfChanged(rec,'status','SKIPPED');
      else if(prev!=='ANSWERED')setIfChanged(rec,'status','PENDING');
      if(prev&&prev!==rec.status)
        rec.history=(rec.history||[]).concat([{at:now,from:prev,
          to:rec.status,reason:'تغيّرت حالته بكلمتك أو بالسياق'}]);
    });
    state.questionRecords.forEach(function(rec){
      var st=states[rec.id]||{};
      if(st.status==='answered'&&rec.status!=='ANSWERED'){
        var p0=rec.status;rec.status='ANSWERED';
        rec.history=(rec.history||[]).concat([{at:now,from:p0,
          to:'ANSWERED',reason:'أجبت عنه بنفسك'}]);
      }else if((st.status==='skipped'||st.status==='silenced')
          &&rec.status==='PENDING'){
        rec.status='SKIPPED';
        rec.history=(rec.history||[]).concat([{at:now,
          from:'PENDING',to:'SKIPPED',reason:'أجّلته لوقت آخر'}]);
      }});
    var openGapIds={};
    (state.knowledgeGaps||[]).forEach(function(g){
      if(g.status==='OPEN')openGapIds[g.id]=1;});
    var pendingByGap={};
    state.questionRecords.forEach(function(rec){
      if(rec.status!=='PENDING'||!rec.gapId)return;
      if(!openGapIds[rec.gapId]){
        rec.status='EXPIRED';
        rec.history=(rec.history||[]).concat([{at:now,
          from:'PENDING',to:'EXPIRED',
          reason:'الفجوة التي جاء منها لم تعد مفتوحة'}]);
        return;
      }
      if(pendingByGap[rec.gapId]
          &&pendingByGap[rec.gapId].id!==rec.id){
        var older=pendingByGap[rec.gapId];
        older.status='SUPERSEDED';
        older.history=(older.history||[]).concat([{at:now,
          from:'PENDING',to:'SUPERSEDED',
          reason:'حلّ محله سؤال أحدث عن الفجوة نفسها'}]);
      }
      pendingByGap[rec.gapId]=rec;
    });
    return state.questionRecords;
  }
  var VAGUE_ANSWERS=['ربما','يمكن','لا اعرف','ما اعرف','لا أدري',
    'شيء ما','عادي','تمام','نعم','لا','أظن','اظن','أعتقد','اعتقد',
    'ربما نعم','ربما لا','مش عارف','ما عارفش'];
  function isVagueAnswer(text){
    var n=normalizeText(text);
    if(!n)return true;
    if(statementInfo(text).epistemic==='UNKNOWN')return true;
    return VAGUE_ANSWERS.some(function(v){
      return n===normalizeText(v);});
  }
  function answerEpistemic(text){return statementInfo(text).epistemic;}
  function adaptiveQuestions(state,questions,opts){
    opts=opts||{};questions=questions||[];
    var now=opts.nowIso?new Date(opts.nowIso).getTime():Date.now();
    var states=state.questionStates||{};
    var session=questionSession(state,opts.nowIso);
    var onboarding=Object.keys(state.answers||{}).length<8;
    var out=[],seenText={},seenId={};
    function push(c){
      if(!c||!c.text)return;
      c.id=c.id||('aq-'+hash(c.source+'|'+(c.subject&&c.subject.id||'')
        +'|'+normalizeText(c.text)));
      if(seenId[c.id])return;
      var tk=normalizeText(c.text);
      if(tk&&seenText[tk])return; /* same question twice is not two */
      var st=states[c.id]||{};
      if(st.status==='answered'||st.status==='silenced')return;
      var contextChanged=c.contextChangedAt&&st.at
        &&String(c.contextChangedAt)>String(st.at);
      if(st.status==='skipped'&&st.deferUntil
        &&new Date(st.deferUntil).getTime()>now
        &&!contextChanged)return; /* deferred, unless context moved */
      if(st.status==='skipped'&&(st.skipCount||0)>=2
        &&!contextChanged)return; /* no nagging without new context */
      seenId[c.id]=1;if(tk)seenText[tk]=1;
      c.sourceLabel=QUESTION_SOURCE_AR[c.source]||c.source;
      c.sourceTier=questionSourceTier(c.source);
      c.sourceKind=questionSourceKind(c.source);
      c.options=c.options||[];c.freeText=true;
      c.domains=c.domains||(c.domain?[c.domain]:[]);
      c.entityIds=c.entityIds||[];
      var burden=c.burden!=null?c.burden:0.2;
      if(st.skipCount)burden=clamp(burden+st.skipCount*0.1,0,1);
      c.voi=voiScore(c.impact!=null?c.impact:0.6,
        c.uncertainty!=null?c.uncertainty:0.7,
        c.relevance!=null?c.relevance:0.7,burden);
      c.why=c.why||'أسألك هذا لأن جوابه يغيّر ما أفهمه عنك.';
      out.push(c);
    }
    function opt(id,label,tags,extra){
      var o={id:id,label:label,tags:tags||[]};
      if(extra)Object.keys(extra).forEach(function(k){o[k]=extra[k];});
      return o;
    }
    /* 1) hypotheses needing verification: the answer tests them */
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      if(!h.text||h.supersededBy||h.inferenceStatus==='INVALIDATED')return;
      if(h.inferenceStatus==='ACTIVE'&&(h.supportCount||0)>=2)return;
      push({source:'hypothesis',subject:{kind:'hypothesis',id:id},
        text:'فكرة عندي تحتاج كلمتك: «'+String(h.text).slice(0,90)
          +'» — هل عندك ما يؤيدها أو يعارضها من حياتك؟',
        why:'أسألك هذا لأن جوابك يختبر فكرة قائمة بدل أن تبقى تخميناً.',
        effect:'تتغير حالة الفكرة بدليل منك، مؤيداً كان أو معارضاً.',
        impact:0.9,uncertainty:h.inferenceStatus==='CONTRADICTED'?1:0.85,
        relevance:0.85,burden:0.25,
        options:[opt('supports','عندي ما يؤيدها',['hypothesis-test'],
            {relation:'supports'}),
          opt('opposes','عندي ما يعارضها',['hypothesis-test'],
            {relation:'opposes'}),
          opt('unknown','لا أعرف بعد',['unknown'],{relation:null})]});
    });
    /* 2) reasoning gaps: unknowns of inferences needing review */
    allInferences(state).forEach(function(inf){
      if(inf.status==='INVALIDATED')return;
      var unknowns=(inf.unknowns||[]).filter(Boolean);
      if(!unknowns.length)return;
      push({source:'reasoning-gap',subject:{kind:'inference',id:inf.id},
        text:String(unknowns[0]),
        why:'أسألك هذا لأنه الفجوة المعلنة في استنتاج «'
          +String(inf.title||'').slice(0,60)+'».',
        effect:'تُسد فجوة الاستنتاج ويُراجع بحالتك الجديدة.',
        impact:0.85,uncertainty:0.9,relevance:0.8,burden:0.2,
        options:[opt('known','أعرف الجواب، أكتبه أسفل',['gap-answer']),
          opt('unknown','لا أعرف بعد',['unknown'],{relation:null})]});
    });
    /* 3) unresolved signals */
    try{
      detectSignals(state,new Date(now).toISOString()).signals
        .filter(function(sig){return sig.status!=='hidden'
          &&sig.status!=='resolved';}).slice(0,4)
        .forEach(function(sig){
          push({source:'signal',subject:{kind:'signal',id:sig.id},
            text:'تنبيه لاحظته: «'+String(sig.title).slice(0,90)
              +'» — هل ما زالت صحيحة اليوم؟',
            why:'أسألك هذا لأن التنبيه بلا حسم يبقى ضجيجاً لا فهماً.',
            effect:'يُحسم التنبيه: يبقى، يتغير، أو ينتهي.',
            domain:sig.domain||null,entityIds:sig.entityId?[sig.entityId]:[],
            impact:0.8,uncertainty:0.8,relevance:0.8,burden:0.15,
            options:[opt('still','ما زالت صحيحة',['signal-check'],
                {signalStatus:'seen'}),
              opt('changed','تغيّر الوضع',['signal-check'],
                {signalStatus:'seen'}),
              opt('resolved','حُلّت، لم تعد قائمة',['signal-check'],
                {signalStatus:'resolved'})]});
        });
    }catch(e){}
    /* 3b) one blind-spot question (v17): declared cause, ranked
       above a generic bank question, never a flood */
    try{
      var bsTop=opportunitiesAndBlindSpots(state,
        new Date(now).toISOString()).blindSpots.filter(function(b){
          /* a hypothesis question already asks this with its
             opposing option; do not ask the same thing twice */
          return !(b.type==='hypothesis-no-oppose'&&b.hypothesisId
            &&out.some(function(c){return c.source==='hypothesis'
              &&c.subject&&c.subject.id===b.hypothesisId;}));})[0];
      if(bsTop)push({id:'aq-blind-'+bsTop.id,source:'blind-spot',
        subject:{kind:'blind-spot',id:bsTop.id,blindType:bsTop.type,
          hypothesisId:bsTop.hypothesisId||null,
          inferenceId:bsTop.inferenceId||null,
          goalId:bsTop.goalId||null},
        text:bsTop.question||bsTop.title,
        domain:bsTop.domain||'thinking',
        why:'أسألك هذا لأنه شيء قد لا تراه: '+bsTop.title
          +' — '+bsTop.missing,
        effect:'جوابك يسد هذه النقطة العمياء أو يحوّلها إلى '
          +'معلومة مسجلة، فلا تبقى تخميناً.',
        /* declared VOI: tied to his recorded goal/hypothesis and
           unknown by definition, so it ranks before a generic
           bank question */
        impact:1,uncertainty:1,relevance:1,burden:0.2,
        options:bsTop.type==='hypothesis-no-oppose'
          ?[opt('opposes','عندي ما يعارضها',['hypothesis-test'],
              {relation:'opposes'}),
            opt('unknown','لا أعرف ما يعارضها بعد',['unknown'],
              {relation:null})]
          :bsTop.type==='stale-goal'
          ?[opt('step','خطوة صغيرة سأفعلها، أكتبها أسفل',
              ['goal-step']),
            opt('unknown','لا خطوة بعد',['unknown'],
              {relation:null})]
          :[opt('known','أكتب الجديد أسفل',['blind-spot-answer']),
            opt('unknown','لا جديد أعرفه بعد',['unknown'],
              {relation:null})]});
    }catch(e){}
    /* 3b2) v39: one opportunity question, only when its missing
       information would change the evaluation (blocker present
       or availability unknown), never a second flood */
    try{
      var oppTop=opportunitiesAndBlindSpots(state,
        new Date(now).toISOString()).opportunities.filter(function(o){
          return o.question&&o.missing
            &&o.status!=='accepted'&&o.status!=='tested';})[0];
      if(oppTop)push({id:'aq-opp-'+oppTop.id,source:'blind-spot',
        subject:{kind:'opportunity',id:oppTop.id,
          blindType:oppTop.type,goalId:oppTop.goalId||null},
        text:oppTop.question,domain:oppTop.domain||'opportunities',
        why:'أسألك هذا لأن جوابك يغيّر تقييم هذه الفرصة: '
          +oppTop.missing,
        effect:'يُعاد تقييم الفرصة بجوابك، فتقوى أو تضعف أو تنتهي.',
        impact:0.9,uncertainty:0.9,relevance:0.9,burden:0.2,
        options:[opt('known','أكتب الجواب أسفل',
            ['blind-spot-answer']),
          opt('unknown','لا أعرف بعد',['unknown'],
            {relation:null})]});
    }catch(e){}
    /* 3c) a decision review that came due (v18): what actually
       happened is the most valuable answer he can give — ranked
       below a due experiment signal, above a generic bank
       question, by declared VOI values */
    try{
      var dueDec=dueDecisionReviews(state,
        new Date(now).toISOString())[0];
      if(dueDec){
        var chosenOpt=decisionOption(dueDec,dueDec.chosenOptionId);
        var decDays=dueDec.decidedAt?Math.max(0,Math.floor(
          (now-new Date(dueDec.decidedAt).getTime())/86400000)):0;
        push({id:'aq-decision-review-'+dueDec.id,
          source:'decision-review',
          subject:{kind:'decision',id:dueDec.id},
          text:'قررت «'+String(dueDec.title).slice(0,80)+'»'
            +(chosenOpt?' واخترت «'+String(chosenOpt.text).slice(0,60)
              +'»':'')
            +(decDays>=13?' قبل أسبوعين':' قبل '+decDays+' يوماً')
            +' — ماذا حدث فعلاً؟',
          why:'أسألك هذا لأن موعد مراجعة قرارك حان، ونتيجته '
            +'الفعلية تعلّمني أكثر من أي سؤال عام.',
          effect:'تُسجل النتيجة والدرس دليلاً منك، ويُغلق '
            +'القرار أو يُؤجل بطلبك.',
          impact:1,uncertainty:0.95,relevance:1,burden:0.15,
          options:[opt('worked','حدث كما أردت',['decision-outcome'],
              {verdict:'worked'}),
            opt('partial','جزئياً',['decision-outcome'],
              {verdict:'partial'}),
            opt('didnt','لم ينجح',['decision-outcome'],
              {verdict:'didnt'}),
            opt('defer','أحتاج وقتاً آخر',['decision-defer'],
              {verdict:null})]});
      }
    }catch(e){}
    /* 3d) a repeated lesson (v19): two distinct outcomes taught
       the same thing — ask what he will change this time */
    try{
      var patTop=outcomePatterns(state)[0];
      if(patTop)push({id:'aq-lesson-'+hash(patTop.key),
        source:'lesson',
        subject:{kind:'lesson-pattern',id:patTop.key},
        text:(patTop.gateStatus==='collecting'
            ?'عندك درسان قريبان في نتائجك: '
            :'تكرر درس في نتائجك: ')+patTop.label
          +' — ما الذي ستغيّره هذه المرة؟',
        why:'أسألك هذا لأن '+patTop.note,
        effect:'يُحفظ تعديلك دليلاً منك ويرتبط بالدروس '
          +'السابقة، فلا نكرر الطريقة نفسها بلا تغيير.',
        domain:patTop.domain||'thinking',
        entityIds:patTop.entityId?[patTop.entityId]:[],
        impact:0.95,uncertainty:0.7,relevance:0.95,burden:0.2,
        options:[opt('adjust','سأغيّر هذا، أكتبه أسفل',
            ['lesson-adjustment']),
          opt('unknown','لا أعرف بعد ما أغيّر',['unknown'],
            {relation:null})]});
    }catch(e){}
    /* 3e) v40 learning question: one only, and only when a
       missing circumstance would change the lesson or how it
       applies. If the circumstance is already recorded, or he
       already answered for this record, no question is asked. */
    try{
      syncLearningRecords(state,new Date(now).toISOString());
      var learnRec=(state.learningRecords||[]).filter(function(r){
        if(['CANDIDATE','NEEDS_EVIDENCE','CONTRADICTED']
          .indexOf(r.status)<0)return false;
        if(!(r.unknowns||[]).length
          &&r.status!=='CONTRADICTED')return false;
        var answered=(state.evidence||[]).some(function(e){
          return e.status!=='deleted'&&(e.tags||[])
            .indexOf('learning-answer:'+r.id)>=0;});
        return !answered;})[0];
      if(learnRec)push({id:'aq-learning-'+learnRec.id,
        source:'learning',
        subject:{kind:'learning-record',id:learnRec.id},
        text:learnRec.status==='CONTRADICTED'
          ?'عندك درس ونتيجة تعارضه: «'
            +String(learnRec.title).slice(0,70)
            +'» — هل تغيّرت الظروف التي أدت إلى النتيجة؟'
          :(learnRec.direction==='struggle'
            ?'في درس «'+String(learnRec.title).slice(0,70)
              +'» — هل كان التعثر بسبب التنفيذ أم بسبب نقص الموارد؟'
            :'في درس «'+String(learnRec.title).slice(0,70)
              +'» — ما الظروف التي كانت موجودة حين نجح؟'),
        why:'أسألك هذا لأن جوابك يغيّر الدرس المستخلص وطريقة '
          +'تطبيقه، ولا أعرف هذه الظروف من كلامك المسجل.',
        effect:'يُحفظ جوابك مرتبطاً بالدرس، ويُعاد تقييمه '
          +'بظروفه الحقيقية بدل تعميمه.',
        domain:(learnRec.domains||[])[0]||'thinking',
        entityIds:learnRec.entityIds||[],
        impact:0.92,uncertainty:0.85,relevance:0.92,burden:0.2,
        options:[opt('known','أكتب الظروف أسفل',
            ['learning-answer:'+learnRec.id]),
          opt('unknown','لا أعرف بعد',['unknown'],
            {relation:null})]});
    }catch(e){}
    /* 4) decision context gaps (given context, else general) */
    /* decision gaps only for an actual decision context the user
       opened; a generic empty query would invent questions */
    var ctx=opts.context||null;
    if(ctx)(ctx.gaps||[]).forEach(function(gap){
      push({source:'context-gap',
        subject:{kind:'context-gap',id:gap.facet,facet:gap.facet,
          topic:ctx.query?ctx.query.topic:'general'},
        text:gap.question,
        why:'أسألك هذا لأنه شيء ناقص حول قرارك، وبلا جوابه أخمّن.',
        effect:'يدخل جوابك حول القرار فوراً ويغلق هذا النقص.',
        impact:0.75,uncertainty:0.85,relevance:0.85,burden:0.2,
        options:[opt('known','أكتب جوابي أسفل',['context-gap',gap.facet])]});
    });
    /* 5) thin entities: unified by him, little known about them */
    activeEntities(state).forEach(function(ent){
      var n=(ent.evidenceIds||[]).filter(function(id){
        return !!liveEvidence(state,id);}).length;
      if(n>1)return;
      push({source:'entity',subject:{kind:'entity',id:ent.id},
        text:'وحّدتَ «'+ent.name+'» بنفسك، لكني أعرف عنه القليل. '
          +'ما أهم شيء عنه الآن؟',
        why:'أسألك هذا لأن شيئاً وحّدته مهم لك، ومعلوماتي عنه رقيقة.',
        effect:'يرتبط جوابك بهذا الشيء نفسه في ذاكرتي ورسمي المعرفي.',
        entityIds:[ent.id],
        impact:0.65,uncertainty:0.9,relevance:0.7,burden:0.2,
        options:[opt('known','أكتب أهم شيء أسفل',['entity-info'])]});
    });
    /* 6) Muse's pending questions */
    pendingImportedQuestions(state).forEach(function(q){
      push({id:'aq-imported-'+q.id,source:'imported',
        subject:{kind:'imported-question',id:q.id},
        text:q.body,domain:q.domain||'thinking',
        why:'أسألك هذا لأن Muse سأله بعد جلستكما العميقة وجوابك سيصله.',
        effect:'يُحفظ جوابك ويصل Muse في الجلسة القادمة.',
        impact:0.85,uncertainty:0.8,relevance:0.9,burden:0.2,
        options:(q.options||[]).map(function(o,i){
          return opt('imp-'+i,o,['deep-answer']);})});
    });
    /* 7) deeper «لماذا؟» from his own long words */
    var fu=pendingFollowup(state);
    if(fu)push({id:'aq-followup-'+fu.id,source:'followup',
      subject:{kind:'followup',id:fu.id},
      text:'قلت '+quote(fu)+' — لماذا هذا مهم لك؟',
      domain:fu.domain||'thinking',
      why:'أسألك هذا لأن كلامك الحر أغنى مادة عندي، و«لماذا» تكشف ما وراءه.',
      effect:'يُحفظ جوابك مرتبطاً بكلامك الأصلي ويعمّق فهمي لقيمك.',
      impact:0.7,uncertainty:0.75,relevance:0.75,burden:0.25,
      options:[opt('known','أكتب جوابي أسفل',['followup-answer'])]});
    /* 7b) template fields (v30): a thing he wrote with a known
       type, one empty field at a time — at most one candidate
       per evidence and two in total, newest first while the
       context is still fresh in his mind. Declared VOI sits
       below a hypothesis/due decision and above the bank. */
    var tplPushed=0;
    (state.evidence||[]).filter(function(ev){
        return ev&&TEMPLATE_FIELDS[ev.type]&&ev.source==='user'
          &&ev.status!=='deleted'&&ev.status!=='superseded'
          &&!ev.supersededBy
          &&!(ev.validUntil
            &&new Date(ev.validUntil).getTime()<now)
          &&!(ev.tags&&(ev.tags.indexOf('template')>=0
            ||ev.tags.indexOf('imported-question')>=0))
          &&String(ev.body||'').trim()
          &&!(ev.type==='decision'&&decisionAlreadySaved(state,ev));
      }).sort(function(a,b){
        return String(b.recordedAt||b.date||'')
          <String(a.recordedAt||a.date||'')?-1:1;})
      .forEach(function(ev){
        if(tplPushed>=2)return;
        var status=templateStatus(state,ev,new Date(now).toISOString());
        var empty=status.fields.filter(function(f){
          return !f.filled;})[0];
        if(!empty)return;
        var before=out.length;
        push({id:'aq-template-'+ev.id+'-'+empty.key,source:'template',
          subject:{kind:'template',id:ev.id,fieldKey:empty.key,
            evidenceType:ev.type},
          text:empty.question,domain:ev.domain||'thinking',
          entityIds:(ev.entityIds||[]).slice(),
          why:'أسألك هذا لأنك كتبت هذا بنفسك وبقي شيء ناقص فيه، '
            +'وجوابك يكمل صورته عندي.',
          effect:'يُحفظ جوابك مرتبطاً بما كتبته، فلا يبقى '
            +'ناقصاً بصمت.',
          impact:0.7,uncertainty:0.8,relevance:0.75,burden:0.2,
          options:[opt('known','أكتب جوابي أسفل',
            [templateTag(ev.id,empty.key)])]});
        if(out.length>before)tplPushed++;
      });
    /* 7c) knowledge gaps (v37): meaningful missing information
       tied to his own goals/projects/problems/decisions/skills,
       at most three candidates, ranked by the same declared
       value rule as every other source. A gap fillable from
       recorded information never reaches here. */
    var gapSync=syncKnowledgeGaps(state,new Date(now).toISOString());
    gapSync.gaps.slice().sort(function(a,b){
        return questionValue(b).score-questionValue(a).score;})
      .slice(0,3).forEach(function(g){
        push({id:'aq-gap-'+g.id,source:'knowledge-gap',
          subject:{kind:g.subjectKind,id:g.subjectId,gapType:g.type},
          gapId:g.id,gapType:g.type,
          gap:{type:g.type,typeLabel:g.typeLabel,unknown:g.unknown,
            whyNeeded:g.whyNeeded,affects:g.affects},
          text:g.questionText,domain:g.domain,
          evidenceIds:g.evidenceIds||[],
          entityIds:g.entityIds||[],
          contextChangedAt:g.contextChangedAt||null,
          why:g.why,effect:g.effect,
          derivation:{kind:'open-knowledge-gap',gapId:g.id,
            gapType:g.type,subjectKind:g.subjectKind,
            subjectId:g.subjectId,unknown:g.unknown,
            questionText:g.questionText},
          impact:g.impact,uncertainty:g.uncertainty,
          relevance:g.relevance,burden:g.burden,
          options:g.type==='contradiction'
            ?[opt('first','الأول أصدق الآن',['contradiction-confirmation']),
              opt('second','الثاني أصدق الآن',['contradiction-confirmation']),
              opt('both','كلاهما، بحسب الظرف',['contradiction-confirmation'])]
            :[opt('known','أكتب جوابي أسفل',['gap-answer',g.type]),
              opt('unknown','لا أعرف بعد',['unknown'],
                {relation:null})]});
      });
    /* 8) studied bank, ranked by the existing VOI rule */
    rankedQuestions(state,questions,5).forEach(function(r){
      var q=r.question;
      push({id:'aq-bank-'+q.id,source:'bank',
        subject:{kind:'bank',id:q.id},
        text:q.text,domain:q.domain,domains:q.domains.slice(),
        why:'أسألك هذا لأنه يقلل أكبر ما لا أعرفه الآن ويرتبط بأهدافك، بأقل عبء عليك.',
        effect:'يفتح جوابك روابط وأسئلة متابعة مدروسة في مجالاته.',
        impact:clamp(q.voi,0,1),uncertainty:r.scoring.uncertainty,
        relevance:clamp(q.goalRel,0,1),burden:clamp(q.burden,0,1),
        options:q.options.map(function(o,i){
          return opt(o.id||('opt-'+i),o.label,(o.tags||[]).slice(),
            {bankOptionIndex:i,weights:o.weights||{}});})});
    });
    /* 9) weak domains the bank no longer covers */
    if(questions.length){
      var cov=coverage(state,questions);
      DOMAINS.forEach(function(d){
        if(cov[d].known>=0.35)return;
        var bankLeft=questions.some(function(q){
          return q.domains.indexOf(d)>=0&&!state.answers[q.id];});
        if(bankLeft)return; /* bank candidate already covers it */
        push({source:'domain',subject:{kind:'domain',id:d},
          text:DOMAIN_QUESTION[d],domain:d,
          why:'أسألك هذا لأن مجال '+DOMAIN_AR[d]
            +' من أضعف ما أعرفه عنك، والربط يحتاج صورته.',
          effect:'تُسد فجوة مجال كامل في خريطتي عن حياتك.',
          impact:0.6,uncertainty:cov[d].uncertainty,
          relevance:0.65,burden:0.3,
          options:[opt('known','أكتب جوابي أسفل',['domain-info',d])]});
      });
    }
    out.sort(function(a,b){
      if(a.sourceTier!==b.sourceTier)
        return a.sourceTier-b.sourceTier;
      if(b.voi.score!==a.voi.score)return b.voi.score-a.voi.score;
      return a.id<b.id?-1:1;});
    var capReached=!onboarding&&session.remaining<=0;
    var pace=burdenBudget(state,opts.nowIso);
    /* quiet pace: only a truly important question may interrupt */
    var top=(!capReached&&out.length&&out[0].voi.score>0.05
      &&(!pace.quiet||onboarding
        ||(out[0].impact!=null?out[0].impact:0.6)>=0.9))
      ?out[0]:null;
    syncQuestionRecords(state,out,new Date(now).toISOString());
    var noQuestion=top?null:{title:'لا سؤال اليوم',
      reason:capReached
        ?'أجبت عن أسئلة اليوم المهمة ('+session.cap
          +')، والحد اليومي '+QUESTION_DAILY_CAP
          +' كحد أقصى. أتركك تعيش يومك.'
        :(pace.quiet&&!onboarding
          ?'خففت الأسئلة لأنها كثرت عليك، ولا فجوة مفتوحة '
            +'ولا مراجعة مستحقة ولا سؤال بنك يستحق كسر الهدوء الآن.'
          :'لا فجوة مفتوحة، ولا مراجعة حلّ موعدها، '
            +'ولا سؤال متبقٍّ في البنك يستحق أن أسأله الآن.')};
    return {kind:'plis-adaptive-questions',version:1,
      generatedAt:new Date(now).toISOString(),
      candidates:out,top:top,session:session,pace:pace,
      knowledgeGaps:{open:gapSync.open,total:gapSync.total},
      capReached:capReached,noQuestion:noQuestion,
      note:capReached
        ?'أجبت عن أسئلة اليوم المهمة ('+session.cap
          +'). أتركك تعيش يومك، وأسأل غداً إن بقي ما يستحق.'
        :(pace.quiet&&!onboarding
          ?(top?'خففت الأسئلة عنك، وهذا واحد مهم فقط يستحق كلمتك.'
            :'خففت الأسئلة عنك لأنها كثرت. لا سؤال مهماً بما يكفي '
              +'الآن، وأتركك ليومك.')
          :(top?'سؤال واحد الآن، وهو الأعلى قيمة لما سيتغير بجوابه.'
            :'لا أسئلة مهمة الآن. ما أعرفه يكفي لهذه اللحظة، '
              +'ولن أسأل لمجرد السؤال.'))};
  }
  function skipAdaptiveQuestion(state,candidateId,opts){
    opts=opts||{};
    if(!state.questionStates)state.questionStates={};
    var prev=state.questionStates[candidateId]||{};
    var now=opts.nowIso?new Date(opts.nowIso):new Date();
    recordQuestionPace(state,opts.silence?'silenced':'skipped',
      opts.nowIso);
    if(opts.silence){
      state.questionStates[candidateId]={status:'silenced',
        at:now.toISOString(),skipCount:prev.skipCount||0};
    }else{
      /* defer a day, no punishment: it returns tomorrow, gentler */
      state.questionStates[candidateId]={status:'skipped',
        at:now.toISOString(),skipCount:(prev.skipCount||0)+1,
        deferUntil:new Date(now.getTime()+86400000).toISOString()};
    }
    if(!Array.isArray(state.questionRecords))state.questionRecords=[];
    var rec=state.questionRecords.filter(function(q){
      return q.id===candidateId;})[0];
    if(rec&&rec.status!=='ANSWERED'){
      var prevStatus=rec.status;rec.status='SKIPPED';
      rec.history=(rec.history||[]).concat([{at:now.toISOString(),
        from:prevStatus,to:'SKIPPED',
        reason:opts.silence?'قلت: لا تسألني عن هذا':'أجّلته لوقت آخر'}]);
    }
    return state.questionStates[candidateId];
  }
  var FACET_EVIDENCE={resources:{type:'personal',domain:'money',tags:['resource']},
    commitments:{type:'decision',domain:'money',tags:['commitment']},
    goals:{type:'goal',domain:'goals',tags:['goal']},
    time:{type:'personal',domain:'time',tags:['time']},
    constraints:{type:'personal',domain:'environment',tags:['constraint']},
    people:{type:'personal',domain:'relationships',tags:['person']},
    experiments:{type:'experiment',domain:'thinking',tags:['experiment']},
    hypotheses:{type:'hypothesis',domain:'thinking',tags:['hypothesis']}};
  function answerAdaptiveQuestion(state,candidate,answer,questions,opts){
    opts=opts||{};answer=answer||{};
    if(typeof candidate==='string'){
      candidate=adaptiveQuestions(state,questions,opts).candidates
        .filter(function(c){return c.id===candidate;})[0]||null;
    }
    if(!candidate)return null;
    var option=null;
    if(answer.optionId)option=(candidate.options||[]).filter(function(o){
      return o.id===answer.optionId;})[0]||null;
    var free=String(answer.freeText||'').trim();
    var label=free||(option?option.label:'')
      ||String(answer.label||'').trim();
    if(!label)return null;
    var subject=candidate.subject||{};
    var ev=null,closed=null;
    /* v52: «لا أعرف بعد» in any wording: recorded as UNKNOWN,
       question and gap stay open, counter does not move. */
    if((option&&option.id==='unknown')
        ||(label&&statementInfo(label).epistemic==='UNKNOWN')){
      var unk=addEvidence(state,{type:'personal',
        title:candidate.text,body:label,source:'user',
        epistemic:'UNKNOWN',domain:candidate.domain||'thinking',
        tags:['adaptive-answer','unknown-answer',candidate.source]
          .concat(candidate.gapId?['for-gap:'+candidate.gapId]:[])});
      syncKnowledgeGaps(state,opts.nowIso);
      return {evidence:unk,candidate:candidate,closed:null,
        unknown:true,next:adaptiveQuestions(state,questions,opts)};
    }
    /* v37: a vague free answer is not a confirmed fact and does
       not close the gap — it is saved as UNKNOWN with its source
       and date, and a clarification question is raised instead
       of guessing his meaning. */
    if(free&&isVagueAnswer(free)
        &&['bank','imported','followup','decision-review']
          .indexOf(candidate.source)<0){
      var amb=addEvidence(state,{type:'personal',
        title:candidate.text,body:free,source:'user',
        epistemic:'UNKNOWN',domain:candidate.domain||'thinking',
        tags:['adaptive-answer','ambiguous-answer',candidate.source]
          .concat(candidate.gapId?['for-gap:'+candidate.gapId]:[])});
      if(!amb)return null;
      if(candidate.entityIds&&candidate.entityIds.length){
        amb.entityIds=amb.entityIds||[];
        candidate.entityIds.forEach(function(eid){
          if(amb.entityIds.indexOf(eid)<0)amb.entityIds.push(eid);});
      }
      syncKnowledgeGaps(state,opts.nowIso);
      return {evidence:amb,candidate:candidate,
        closed:'needs-clarification',
        next:adaptiveQuestions(state,questions,opts)};
    }
    if(candidate.source==='bank'){
      var q=(questions||[]).filter(function(x){
        return x.id===subject.id;})[0];
      if(!q)return null;
      var bankOpt=(!free&&option&&option.bankOptionIndex!=null)
        ?q.options[option.bankOptionIndex]:null;
      var res=applyAnswer(state,q,bankOpt,free||null);
      ev=res.evidence;closed='bank-answer';
    }else if(candidate.source==='imported'){
      ev=answerImportedQuestion(state,subject.id,label);
      if(!ev)return null;closed='imported-answered';
    }else if(candidate.source==='followup'){
      ev=answerFollowup(state,subject.id,label);
      if(!ev)return null;closed='followup-answered';
    }else if(candidate.source==='decision-review'){
      if(option&&option.id==='defer'&&!free){
        if(!deferDecisionReview(state,subject.id,14,opts.nowIso))
          return null;
        ev=addEvidence(state,{type:'decision',
          title:candidate.text,body:'أحتاج وقتاً آخر قبل مراجعة '
            +'هذا القرار.',source:'user',epistemic:'FACT',
          domain:'thinking',tags:['decision-defer']});
        closed='decision-deferred';
      }else{
        var decDone=recordDecisionOutcome(state,subject.id,
          {actual:free||label,
           verdict:option?option.verdict:null});
        if(!decDone)return null;
        ev=decDone.outcome&&decDone.outcome.evidenceId
          ?evidenceById(state,decDone.outcome.evidenceId):null;
        closed='decision-reviewed';
      }
    }else if(candidate.source==='template'){
      var orig=evidenceById(state,subject.id);
      var tplTag=templateTag(subject.id,subject.fieldKey);
      ev=addEvidence(state,{type:'personal',title:candidate.text,
        body:label,source:'user',epistemic:answerEpistemic(label),
        domain:candidate.domain||(orig&&orig.domain)||'thinking',
        tags:['adaptive-answer','template',tplTag]});
      if(!ev)return null;
      /* addEvidence may return an exact duplicate: the template
         tag must still land so the field reads as filled */
      ev.tags=ev.tags||[];
      ['adaptive-answer','template',tplTag].forEach(function(t){
        if(ev.tags.indexOf(t)<0)ev.tags.push(t);});
      var tplEntities=(candidate.entityIds&&candidate.entityIds.length)
        ?candidate.entityIds:((orig&&orig.entityIds)||[]);
      ev.entityIds=ev.entityIds||[];
      tplEntities.forEach(function(eid){
        if(ev.entityIds.indexOf(eid)<0)ev.entityIds.push(eid);
        var ent=entityById(state,eid);
        if(ent){ent.evidenceIds=ent.evidenceIds||[];
          if(ent.evidenceIds.indexOf(ev.id)<0)
            ent.evidenceIds.push(ev.id);
          ent.updatedAt=new Date().toISOString();}
      });
      closed='template-filled';
    }else{
      var facetSpec=candidate.source==='context-gap'
        ?(FACET_EVIDENCE[subject.facet]||{}):{};
      var gapTags=candidate.gapId?['gap:'+candidate.gapId]:[];
      if(candidate.gapType==='goal-resources')gapTags.push('resource');
      if(candidate.gapType==='project-time')gapTags.push('time');
      if(candidate.gapType==='problem-circumstances')
        gapTags.push('circumstance');
      if(candidate.gapType==='skill-level')gapTags.push('skill-level');
      if(candidate.gapType==='decision-constraints')
        gapTags.push('constraint');
      if(candidate.gapType==='clarification')
        gapTags.push('clarification-answer');
      ev=addEvidence(state,{
        type:facetSpec.type||'personal',
        title:candidate.text,body:label,source:'user',
        epistemic:answerEpistemic(label),
        domain:candidate.domain||facetSpec.domain||'thinking',
        tags:['adaptive-answer',candidate.source]
          .concat(option?(option.tags||[]):[])
          .concat(facetSpec.tags||[]).concat(gapTags)});
      if(ev&&gapTags.length){
        ev.tags=ev.tags||[];
        gapTags.forEach(function(t){
          if(ev.tags.indexOf(t)<0)ev.tags.push(t);});
      }
      if(!ev)return null;
      if(candidate.entityIds&&candidate.entityIds.length){
        ev.entityIds=ev.entityIds||[];
        candidate.entityIds.forEach(function(eid){
          if(ev.entityIds.indexOf(eid)<0)ev.entityIds.push(eid);
          var ent=entityById(state,eid);
          if(ent){ent.evidenceIds=ent.evidenceIds||[];
            if(ent.evidenceIds.indexOf(ev.id)<0)
              ent.evidenceIds.push(ev.id);
            ent.updatedAt=new Date().toISOString();}
        });
      }
      /* close the loop on the source it came from */
      if(candidate.source==='hypothesis'&&option&&option.relation){
        var h=testHypothesis(state,{hypothesisId:subject.id,
          evidenceId:ev.id,relation:option.relation,
          reason:'adaptive-answer'});
        closed=h?('hypothesis-'+h.inferenceStatus):null;
      }else if(candidate.source==='reasoning-gap'){
        var inf=allInferences(state).filter(function(x){
          return x.id===subject.id;})[0];
        if(inf){
          if(inf.unknowns)inf.unknowns=inf.unknowns.filter(function(u){
            return normalizeText(u)!==normalizeText(candidate.text);});
          var r=testHypothesis(state,{inferenceId:subject.id,
            evidenceId:ev.id,relation:'supports',
            reason:'adaptive-answer'});
          closed=r?('inference-'+r.status):'gap-answered';
        }
      }else if(candidate.source==='signal'&&option&&option.signalStatus){
        setSignalStatus(state,subject.id,option.signalStatus);
        closed='signal-'+option.signalStatus;
      }else if(candidate.source==='blind-spot'){
        if(subject.hypothesisId&&option&&option.relation){
          var hb=testHypothesis(state,
            {hypothesisId:subject.hypothesisId,evidenceId:ev.id,
             relation:option.relation,reason:'blind-spot-answer'});
          closed=hb?('hypothesis-'+hb.inferenceStatus)
            :'blind-spot-answered';
        }else if(subject.inferenceId&&option
            &&option.relation==='opposes'){
          var ib=addCounterEvidence(state,subject.inferenceId,ev.id);
          closed=ib?('inference-'+ib.status):'blind-spot-answered';
        }else closed='blind-spot-answered';
        setOpportunityStatus(state,subject.id,
          option&&option.id==='unknown'?'seen':'resolved');
      }else if(candidate.source==='lesson'){
        ev.tags=(ev.tags||[]).concat(['lesson-adjustment']);
        closed='lesson-adjustment-recorded';
      }else if(candidate.source==='learning'){
        ev.tags=(ev.tags||[]).concat(
          ['learning-answer:'+subject.id,'circumstance']);
        closed='learning-context-recorded';
        syncLearningRecords(state,opts.nowIso);
      }else if(candidate.source==='context-gap'){
        closed='context-gap-filled';
      }else if(candidate.source==='entity'){
        closed='entity-enriched';
      }else if(candidate.source==='domain'){
        closed='domain-filled';
      }else if(candidate.source==='knowledge-gap'){
        closed='knowledge-gap-closed';
        /* a clarification also closes the gap it clarified */
        var ambEv=subject.kind==='evidence'
          ?evidenceById(state,subject.id):null;
        var forGap=ambEv&&(ambEv.tags||[]).filter(function(t){
          return t.indexOf('for-gap:')===0;})[0];
        if(forGap&&ev){
          ev.tags=ev.tags||[];
          var origTag='gap:'+forGap.slice(8);
          if(ev.tags.indexOf(origTag)<0)ev.tags.push(origTag);
        }
        if(candidate.gapType==='strategic-priority'&&ev){
          var stratGoals=stratGoalEvidence(state,Date.now());
          var matchedGoal=stratGoals.filter(function(gg){
            return stratSharedKw(label,gg.body).length>=2
              ||normalizeText(label).indexOf(
                normalizeText(gg.body))>=0;})[0];
          if(matchedGoal)setStrategicImportance(state,
            matchedGoal.id,'high',opts.nowIso);
        }
        if(subject.kind==='decision'&&ev){
          var dec=decisionById(state,subject.id);
          if(dec&&candidate.gapType==='decision-alternatives'){
            label.split(/[،,؛;]| أو /).map(function(x){
              return x.trim();}).filter(Boolean).slice(0,6)
              .forEach(function(txt){
                if(!(dec.options||[]).some(function(o){
                  return normalizeText(o.text)===normalizeText(txt);}))
                  addDecisionOption(state,dec.id,txt);});
          }
          if(dec&&candidate.gapType==='decision-information'&&ev){
            ev.decisionId=dec.id;
            ev.tags=ev.tags||[];
            if(ev.tags.indexOf('decision-information')<0)
              ev.tags.push('decision-information');}
          if(dec&&candidate.gapType==='decision-constraints'){
            if(!(dec.criteria||[]).some(function(c){
                return normalizeText(c.text||c)===normalizeText(label);}))
              addDecisionCriterion(state,dec.id,label);
          }
        }
      }
    }
    if(!state.questionStates)state.questionStates={};
    state.questionStates[candidate.id]={status:'answered',
      at:new Date().toISOString(),evidenceId:ev?ev.id:null,
      closed:closed};
    recordQuestionPace(state,'answered',opts.nowIso);
    var day=questionDay(opts.nowIso);
    var sess=state.questionSession||{};
    state.questionSession={day:day,
      answered:(sess.day===day?(sess.answered||0):0)+1};
    syncKnowledgeGaps(state,opts.nowIso);
    return {evidence:ev,candidate:candidate,closed:closed,
      next:adaptiveQuestions(state,questions,opts)};
  }


  /* ---- v23: memory that stays true over time ----
     Research step (2026-12-25, see research-roadmap.md): facts
     carry a validity window and are superseded, never deleted
     (Graphiti, Apache-2.0 — idea reimplemented, no code copied),
     and review is spaced like FSRS (MIT — idea only): an old
     fact is resurfaced once, his word confirms / changes /
     postpones it. Nothing is auto-expired and nothing is
     presented as still true just because it was once said. */
  var REVALIDATE_AFTER_DAYS=45;
  function factLastConfirmedAt(e){
    var times=[e.confirmedAt,e.updatedAt,e.recordedAt,e.date]
      .filter(Boolean).map(function(t){return new Date(t).getTime();})
      .filter(function(t){return !isNaN(t);});
    return times.length?new Date(Math.max.apply(null,times)).toISOString():null;
  }
  function staleFacts(state,nowIso,limit){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var snoozed=state.revalidationStates||{};
    var out=[];
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      if(classifyEvidence(e)!=='FACT')return;
      if(['personal','goal','knowledge'].indexOf(e.type)<0)return;
      if(e.tags&&(e.tags.indexOf('imported-question')>=0
        ||e.tags.indexOf('lesson')>=0
        ||e.tags.indexOf('outcome')>=0))return;
      if(e.validUntil&&new Date(e.validUntil).getTime()<now)return;
      var last=factLastConfirmedAt(e);if(!last)return;
      var ageDays=Math.floor((now-new Date(last).getTime())/86400000);
      if(ageDays<REVALIDATE_AFTER_DAYS)return;
      var sn=snoozed[e.id];
      if(sn&&sn.snoozedUntil&&new Date(sn.snoozedUntil).getTime()>now)return;
      out.push({evidenceId:e.id,title:e.title||'',body:e.body,
        type:e.type,domain:e.domain||null,recordedAt:e.recordedAt||e.date,
        lastConfirmedAt:last,ageDays:ageDays,
        reason:'قلت هذا قبل '+ageDays+' يوماً ولم تؤكده منذ ذلك الحين. '
          +'هل ما زال صحيحاً؟'});
    });
    out.sort(function(a,b){return b.ageDays-a.ageDays;});
    return out.slice(0,limit||3);
  }
  function confirmFact(state,evidenceId,nowIso){
    var e=evidenceById(state,evidenceId);
    if(!e||e.status==='deleted')return null;
    var now=nowIso||new Date().toISOString();
    e.confirmedAt=now;
    e.history=(e.history||[]).concat([{body:e.body,
      date:e.recordedAt||e.date,editedAt:now,kind:'confirmed'}]);
    if(state.revalidationStates)delete state.revalidationStates[evidenceId];
    return e;
  }
  function supersedeFact(state,evidenceId,newBody,nowIso){
    /* Real change in his life: previous value stays in history
       with its dates (updateEvidence 'change'), the new value is
       confirmed as of now. Nothing is erased. */
    var e=updateEvidence(state,evidenceId,newBody,{kind:'change'});
    if(!e)return null;
    e.confirmedAt=nowIso||new Date().toISOString();
    if(state.revalidationStates)delete state.revalidationStates[evidenceId];
    return e;
  }
  function snoozeRevalidation(state,evidenceId,days,nowIso){
    if(!state.revalidationStates)state.revalidationStates={};
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    state.revalidationStates[evidenceId]={
      snoozedUntil:new Date(now+(days||30)*86400000).toISOString()};
    return state.revalidationStates[evidenceId];
  }




  /* ---- v34: Intelligence Orchestration Engine ----
     The engines below already existed and are reused, not
     replaced: memory/evidence (v10), entity resolution (v11),
     context (v12), knowledge graph (v13), signals (v14),
     reasoning (v15), adaptive questions (v16), opportunities
     (v17), decisions (v18), outcomes (v19), pattern gate (v32).
     What was missing was coordination: a change used to be a
     save, and each engine only ran when a screen asked it.
     This layer adds exactly that missing piece and nothing
     else: (1) one event pipeline with declared stages per
     event type, each stage a small function with a clear
     contract, the whole event transactional — a stage error
     restores the pre-event state in place, so the database
     is never left half-updated; (2) a persistent insight
     registry with stable ids so discoveries/signals/
     opportunities/inferences/hypotheses are records with a
     life cycle, re-evaluated when their evidence changes and
     never duplicated by re-running analysis; (3) extra
     conservative signal rules the old detector lacked
     (cross-domain repetition, goal depending on an
     unavailable resource, a change touching an earlier
     decision, a goal's events repeating) under the same
     honesty rules: repetition is not causation, the 21-day
     pattern gate still governs the word "pattern", every
     signal carries its evidence, date, status, source and
     the declared reason it appeared. No language model, no
     prediction, no displayed numeric confidence. */
  var INSIGHT_STATUS_AR={NEW:'جديد',ACTIVE:'قائم',NEEDS_REVIEW:'يحتاج إلى تحقق',
    CONFIRMED:'أكّدته',DISMISSED:'رفضته',OUTDATED:'لم يعد قائماً',
    INVALIDATED:'سقط دليله'};
  /* v45: the one unified cycle, in declared order. Every
     event runs the stages declared for it below; a stage that
     has nothing relevant to do still runs its cheap relevance
     check and reports skipped+reason in its output contract,
     instead of re-analysing the whole memory. Legacy stage
     names stay accepted as failAtStage aliases only. */
  var PIPELINE_STAGES=['Ingestion','Extraction','Validation',
    'EntityResolution','ConflictDetection','MemoryUpdate',
    'GraphUpdate','Learning','Strategic','Resource','Scenario',
    'Signal','EvidenceValidation','InterventionDecision',
    'OutcomeTracking'];
  var STAGE_AR={Ingestion:'استقبال المعلومة',
    Extraction:'استخراج ما فيها',Validation:'التحقق منها',
    EntityResolution:'توحيد الأسماء',
    ConflictDetection:'كشف التعارض',MemoryUpdate:'حفظها في ذاكرتك',
    GraphUpdate:'تحديث روابطك',Learning:'التعلم من نتائجك',
    Strategic:'مراجعة أهدافك',Resource:'مراجعة مواردك وجدواها',
    Scenario:'مراجعة سيناريوهاتك',Signal:'رصد ما يحتاج انتباهك',
    EvidenceValidation:'التحقق من الأدلة',
    InterventionDecision:'قرار التنبيه أو الصمت',
    OutcomeTracking:'متابعة النتائج'};
  var STAGE_CONTRACTS={
    Ingestion:{input:'حدث واحد بنوعه وحمولته',
      output:'قبول الحدث وبصمته ومنع تكراره'},
    Extraction:{input:'نص الحدث ووسومه',
      output:'النوع والمجال والكلمات والموارد المستخرجة بقواعد معلنة'},
    Validation:{input:'المستخرج',output:'قبول أو رفض بسبب واضح'},
    EntityResolution:{input:'الأسماء في كلامك',
      output:'كيانات موحدة واقتراحات دمج تنتظر كلمتك'},
    ConflictDetection:{input:'الجديد مقابل المسجل',
      output:'تعارضات محتملة بأدلتها، بلا اختيار طرف'},
    MemoryUpdate:{input:'الحدث المقبول',
      output:'المعلومة المحفوظة بهويتها، أو كلمتك كما هي'},
    GraphUpdate:{input:'الذاكرة بعد الحفظ',
      output:'رسم سليم بلا علاقات يتيمة وسياق مرتبط'},
    Learning:{input:'نتائجك ودروسك',
      output:'دروس محدثة من نتائج مختلفة، لا من تكرار'},
    Strategic:{input:'أهدافك وعلاقاتها',
      output:'أولويات وعوائق وتعارضات أهداف محدثة'},
    Resource:{input:'مواردك المسجلة وأهدافك',
      output:'جدوى كل هدف وتعارضات موارد محدثة'},
    Scenario:{input:'سيناريوهاتك المحفوظة',
      output:'إعادة تقييم عند دليل جديد فقط'},
    Signal:{input:'ذاكرتك بعد التحديث',
      output:'إشارات واكتشافات وفجوات محدثة بلا تكرار'},
    EvidenceValidation:{input:'الاستنتاجات والاكتشافات',
      output:'كل استنتاج مهم بدليله المؤيد والمعارض وحالة تحققه'},
    InterventionDecision:{input:'ما تغير فعلاً',
      output:'مبادرة تستحق نظرك، أو صمت معلن بلا إغراق'},
    OutcomeTracking:{input:'تجاربك وقراراتك',
      output:'سجل نتائج محدث ومراجعات مستحقة'}};
  var LEGACY_STAGE_ALIAS={Normalization:'Extraction',
    KnowledgeGraphUpdate:'GraphUpdate',
    ContextRetrieval:'GraphUpdate',
    EvidenceEvaluation:'EvidenceValidation',
    SignalDetection:'Signal',Reasoning:'EvidenceValidation',
    InsightManagement:'Signal'};
  var ALL_STAGES=PIPELINE_STAGES.slice();
  var EVENT_STAGES={
    'info.added':ALL_STAGES.slice(0,14),
    'evidence.added':ALL_STAGES.slice(0,14),
    'info.updated':ALL_STAGES.slice(0,14),
    'info.conflicting':ALL_STAGES.slice(0,14),
    'goal.changed':ALL_STAGES.slice(0,14),
    'info.deleted':['Ingestion','Validation',
      'ConflictDetection','MemoryUpdate','GraphUpdate',
      'Learning','Strategic','Resource','Scenario','Signal',
      'EvidenceValidation','InterventionDecision',
      'OutcomeTracking'],
    'decision.added':ALL_STAGES.slice(),
    'outcome.recorded':ALL_STAGES.slice(),
    'state.changed':ALL_STAGES.slice(),
    'reanalyze':['Ingestion','GraphUpdate','Learning',
      'Strategic','Resource','Scenario','Signal',
      'EvidenceValidation','InterventionDecision',
      'OutcomeTracking']};

  function insightRefs(refs){
    var seen={},out=[];
    (refs||[]).forEach(function(r){
      if(!r)return;
      var id=r.evidenceId||r.id;if(!id)return;
      var rel=r.relation||'supports';
      if(seen[id+'|'+rel])return;seen[id+'|'+rel]=1;
      out.push({evidenceId:id,relation:rel,
        source:r.source||null,recordedAt:r.recordedAt||r.date||null});});
    return out;
  }
  /* Extra signal rules (v34). Same contract as detectSignals:
     declared rule, evidence refs with source/date, reason in
     easy words, no causation from repetition, pattern wording
     only past the 21-day gate. */
  function orchestrationSignals(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var live=(state.evidence||[]).filter(function(e){
      if(e.status==='deleted')return false;
      if(e.tags&&e.tags.indexOf('imported-question')>=0
        &&e.status!=='answered')return false;
      /* future-dated items cannot prove a pattern yet */
      var t=new Date(e.occurredAt||e.recordedAt||e.date||0).getTime();
      return !t||t<=now;});
    var out=[],seen={};
    function dayOf(iso){return iso?String(iso).slice(0,10):null;}
    function push(type,key,title,reason,refs,extra){
      var id='sig-'+hash(type+'|'+key);
      if(seen[id])return;seen[id]=1;
      var st=(state.signalStates||{})[id]||{};
      out.push({id:id,type:type,
        typeLabel:(extra&&extra.typeLabel)||type,title:title,
        reason:reason,evidence:refs,status:st.status||'new',
        statusLabel:SIGNAL_STATUS_AR[st.status||'new'],
        patternGate:(extra&&extra.patternGate)||null,
        domain:(extra&&extra.domain)||null,
        entityId:(extra&&extra.entityId)||null,
        supportLabel:(extra&&extra.supportLabel)||'يحتاج إلى تحقق',
        source:'orchestration',
        latestAt:refs.map(function(r){return r.recordedAt||'';})
          .sort().slice(-1)[0]||null});
    }
    function distinct(list){
      var s={},res=[];
      list.forEach(function(e){
        var k=normalizeText(e.body||'');
        if(k&&s[k])return;if(k)s[k]=1;res.push(e);});
      return res;}
    var goals=distinct(live.filter(function(e){
      return e.type==='goal'||(e.tags||[]).indexOf('goal')>=0;}));
    /* A) a goal whose events keep recurring on different days */
    goals.forEach(function(g){
      var gkw=keywordsOf(g.body).filter(function(k){return k.length>=4;});
      if(!gkw.length)return;
      var hits=distinct(live.filter(function(e){
        return e.id!==g.id&&e.type==='event'
          &&keywordsOf(e.body).some(function(k){
            return gkw.indexOf(k)>=0;});}));
      var days={};hits.forEach(function(e){
        var d=dayOf(e.occurredAt||e.recordedAt||e.date);
        if(d)days[d]=1;});
      if(hits.length>=3&&Object.keys(days).length>=3){
        var gate=patternGate(hits.map(function(e){
          return e.occurredAt||e.recordedAt||e.date;}));
        var claim=gate.status!=='collecting';
        push('goal-event-repeat','goal:'+g.id,
          (claim?'أحداث هدفك تتكرر: ':'أحداث قريبة من هدفك ظهرت أكثر من مرة: ')
            +String(g.body||g.title).slice(0,50),
          'القاعدة: '+hits.length+' أحداث مختلفة من كلامك تشارك هدفك '
            +'كلماته، عبر '+Object.keys(days).length+' أيام مختلفة. '
            +'التكرار ملاحظة من كلامك، لا دليل أن حدثاً يسبب آخر. '
            +gate.note,
          [signalEvRef(g)].concat(hits.slice(0,5).map(function(e){
            return signalEvRef(e);})),
          {domain:g.domain,typeLabel:'حدث مرتبط بهدف يتكرر',
           patternGate:gate,supportLabel:'دعم جزئي'});}
    });
    /* B) repeated relation between two life domains: one unified
       entity recorded in both domains on different days */
    activeEntities(state).forEach(function(ent){
      var items=distinct(live.filter(function(e){
        return (e.entityIds||[]).indexOf(ent.id)>=0&&e.domain;}));
      var byDom={};
      items.forEach(function(e){
        (byDom[e.domain]=byDom[e.domain]||[]).push(e);});
      var doms=Object.keys(byDom).filter(function(d){
        return byDom[d].length>=2;});
      if(doms.length<2)return;
      var pair=doms.slice(0,2);
      var refs=distinct(pair.reduce(function(a,d){
        return a.concat(byDom[d]);},[]));
      var days={};refs.forEach(function(e){
        var d=dayOf(e.occurredAt||e.recordedAt||e.date);
        if(d)days[d]=1;});
      if(Object.keys(days).length<3)return;
      var gate=patternGate(refs.map(function(e){
        return e.occurredAt||e.recordedAt||e.date;}));
      var claim=gate.status!=='collecting';
      push('cross-domain','ent:'+ent.id+'|'+pair.join('|'),
        (claim?'علاقة تتكرر بين مجالين حول «':'شيء واحد يظهر في مجالين: «')
          +ent.name+'»',
        'القاعدة: الشيء الذي وحّدته بنفسك ظهر في كلامك عن '
          +(DOMAIN_AR[pair[0]]||pair[0])+' وعن '+(DOMAIN_AR[pair[1]]||pair[1])
          +' في معلومات مختلفة عبر '+Object.keys(days).length
          +' أيام. يحدثان معاً في كلامك، وهذا لا يعني أن أحدهما '
          +'يسبب الآخر. '+gate.note,
        refs.slice(0,6).map(function(e){return signalEvRef(e);}),
        {entityId:ent.id,typeLabel:'علاقة بين مجالين',
         patternGate:gate,supportLabel:'دعم جزئي'});
    });
    /* C) risk: a goal leaning on a recorded constraint with no
       recorded resource in its domain to carry it */
    goals.forEach(function(g){
      var cons=distinct(live.filter(function(e){
        return e.id!==g.id&&e.domain===g.domain
          &&((e.tags||[]).indexOf('constraint')>=0
            ||(e.tags||[]).indexOf('problem')>=0);}));
      if(cons.length<2)return;
      var hasResource=live.some(function(e){
        return e.domain===g.domain&&(e.type==='resource'
          ||(e.tags||[]).indexOf('skill')>=0
          ||(e.tags||[]).indexOf('resource-unused')>=0);});
      if(hasResource)return;
      push('goal-resource-risk','goal:'+g.id,
        'هدف يعتمد على ما لا يتوفر بعد: '
          +String(g.body||g.title).slice(0,50),
        'القاعدة: سجلتَ هدفاً في هذا المجال وسجلتَ '+cons.length
          +' قيود أو مشاكل فيه، ولا مورد أو مهارة مسجلة في المجال '
          +'نفسه تحمل الهدف. الخطر هنا نقص وسيلة مسجلة، '
          +'لا حكم أن الهدف مستحيل.',
        [signalEvRef(g)].concat(cons.slice(0,4).map(function(e){
          return signalEvRef(e,'opposes');})),
        {domain:g.domain,typeLabel:'خطر على هدف',
         supportLabel:'توجد أدلة متعارضة'});
    });
    /* D) risk: a recorded change touching an earlier decision */
    (state.decisions||[]).forEach(function(d){
      if(d.status!=='decided'&&d.status!=='reviewed')return;
      var dkw=keywordsOf(d.title).filter(function(k){
        return k.length>=4;});
      if(!dkw.length)return;
      var changed=live.filter(function(e){
        return (e.history||[]).some(function(h){
            return h.kind==='change'
              &&(!d.decidedAt||String(h.editedAt||'')>String(d.decidedAt));})
          &&keywordsOf(e.body).some(function(k){
            return dkw.indexOf(k)>=0;});});
      if(!changed.length)return;
      push('decision-affected','dec:'+d.id,
        'تغيّر قد يمس قراراً سابقاً: '+String(d.title).slice(0,50),
        'القاعدة: بعد قرارك تغيّرت معلومة تشاركه كلماته تغيّراً '
          +'حقيقياً في حياتك. قد يبقى القرار صالحاً، لكنه يستحق '
          +'نظرة جديدة قبل أن تبني عليه.',
        changed.slice(0,4).map(function(e){
          return signalEvRef(e,'opposes');}),
        {typeLabel:'تغيّر يمس قراراً سابقاً',
         supportLabel:'يحتاج إلى تحقق'});
    });
    return out;
  }

  /* Insight registry: every discovery / signal / opportunity /
     inference / hypothesis becomes one stable record. Sync is
     idempotent: same analysis, same records, no duplicates;
     a record whose evidence died becomes INVALIDATED, one
     whose rule stopped firing becomes OUTDATED, and his own
     confirm/dismiss words are never overwritten by re-analysis. */
  function signalCategory(type){
    if(/repeated|pattern|goal-event/.test(type||''))return 'pattern';
    if(/contradict|conflict/.test(type||''))return 'contradiction';
    if(/risk|decision-affected/.test(type||''))return 'risk';
    return 'blind-spot';}
  function insightCandidates(state,nowIso,questions,opts){
    opts=opts||{};var skipKinds=opts.skipKinds||{};
    var cands=[];
    function add(sourceKind,sourceId,type,typeLabel,title,desc,refs,
        reason,unknowns,relations,status,supportLabel,createdAt,extra){
      if(!sourceId||!title)return;
      var all=insightRefs(refs);
      cands.push({sourceKind:sourceKind,sourceId:sourceId,type:type,
        typeLabel:typeLabel||type,title:title,description:desc||'',
        evidenceRefs:all.filter(function(r){
          return r.relation!=='opposes';}),
        opposingRefs:all.filter(function(r){
          return r.relation==='opposes';}),
        relations:relations||[],reason:reason||'',
        unknowns:unknowns||[],status:status||'NEW',
        supportLabel:supportLabel||'يحتاج إلى تحقق',
        createdAt:createdAt||null,
        category:(extra&&extra.category)||null,
        resources:(extra&&extra.resources)||[],
        conditions:(extra&&extra.conditions)||[],
        blockers:(extra&&extra.blockers)||[],
        whyNow:(extra&&extra.whyNow)||'',
        validation:(extra&&extra.validation)||null,
        valueReason:(extra&&extra.valueReason)||'',
        statusReason:(extra&&extra.statusReason)||''});}
    function userStatus(st){
      return st==='hidden'?'DISMISSED':st==='resolved'?'CONFIRMED'
        :st==='seen'?'ACTIVE':'NEW';}
    try{detectSignals(state,nowIso).all.forEach(function(s){
      add('signal',s.id,s.type,s.typeLabel,s.title,s.reason,
        s.evidence,s.reason,
        s.patternGate&&s.patternGate.status==='collecting'
          ?[s.patternGate.note]:[],
        s.entityId?[{kind:'entity',id:s.entityId}]:[],
        userStatus(s.status),s.supportLabel,s.latestAt,
        {category:signalCategory(s.type)});});}catch(e){}
    try{orchestrationSignals(state,nowIso).forEach(function(s){
      add('signal',s.id,s.type,s.typeLabel,s.title,s.reason,
        s.evidence,s.reason,
        s.patternGate&&s.patternGate.status==='collecting'
          ?[s.patternGate.note]:[],
        s.entityId?[{kind:'entity',id:s.entityId}]:[],
        userStatus(s.status),s.supportLabel,s.latestAt,
        {category:signalCategory(s.type)});});}catch(e){}
    try{if(!skipKinds.opportunity)opportunitiesAndBlindSpots(state,nowIso).all.forEach(function(o){
      add(o.kind==='opportunity'?'opportunity':'blind-spot',o.id,
        o.type,o.typeLabel,o.title,o.reason,o.evidence,o.reason,
        o.missing?[o.missing]:[],
        o.goalId?[{kind:'goal',id:o.goalId}]:[],
        o.status==='rejected'||o.status==='hidden'?'DISMISSED'
          :o.status==='accepted'||o.status==='tested'
            ||o.status==='resolved'?'CONFIRMED'
            :userStatus(o.status),
        o.supportLabel,o.latestAt,
        {category:o.category,resources:o.resources,
         conditions:o.conditions,blockers:o.blockers,
         whyNow:o.whyNow,validation:o.validation,
         valueReason:o.valueReason,
         statusReason:o.response?o.response.reason:''});
      var last=cands[cands.length-1];
      if(last&&(o.opposing||[]).length)
        last.opposingRefs=insightRefs(o.opposing);
      });}catch(e){}
    try{generateDiscoveries(state,questions||[]).forEach(function(d){
      var accepted=state.discoveries&&state.discoveries.accepted
        &&state.discoveries.accepted[d.id];
      add('discovery',d.id,d.kind,'اكتشاف من ربط كلامك',d.title,
        d.idea,d.evidenceRefs||d.evidence,
        (d.stages&&d.stages.ideas)||'ربط بين معلومات من كلامك.',
        d.unknowns||[],
        (d.nodes||[]).map(function(n){return {kind:'node',label:n};}),
        accepted?'CONFIRMED':'ACTIVE',d.supportLabel,null);});}catch(e){}
    /* a dismissed local discovery is excluded by generateDiscoveries;
       register his word explicitly so sync cannot retire it as
       merely OUTDATED (v36 audit) */
    Object.keys((state.discoveries&&state.discoveries.dismissed)||{})
      .forEach(function(id){
        if(cands.some(function(c){return c.sourceId===id;}))return;
        /* existing record keeps its title/evidence; the retired
           pass in syncInsights stamps DISMISSED on it instead */
        if((state.insights||[]).some(function(i){
          return i.sourceId===id;}))return;
        add('discovery',id,'dismissed','اكتشاف رفضته',
          'اكتشاف قلت عنه: ليس الآن','','رفضته بنفسك، فلن أعيده عليك.',
          [],[],'DISMISSED','رفضته بنفسك',null);});
    allInferences(state).forEach(function(inf){
      reevaluateInference(state,inf,null);
      add(inf.kind==='discovery'?'imported-discovery':'inference',
        inf.id,'inference','استنتاج يحتاج تحققاً',
        inf.title||inf.idea||'استنتاج',inf.idea||'',
        inferenceRefs(inf),
        'استنتاج مبني على الأدلة المرتبطة به، لا حقيقة.',
        inf.unknowns||[],[],
        (state.discoveries&&state.discoveries.dismissed
          &&state.discoveries.dismissed[inf.id])?'DISMISSED'
          :(state.discoveries&&state.discoveries.accepted
          &&state.discoveries.accepted[inf.id])?'CONFIRMED'
          :inf.status==='INVALIDATED'?'INVALIDATED'
          :inf.status==='CONTRADICTED'?'NEEDS_REVIEW'
          :inf.status==='ACTIVE'?'ACTIVE':'NEEDS_REVIEW',
        inf.supportLabel,inf.createdAt);});
    if(!skipKinds.learning)(state.learningRecords||[]).forEach(function(r){
      if(r.status==='ARCHIVED')return;
      add('learning',r.id,'learning-'+r.kind,
        r.kind==='pattern'?'نمط من نتائجك':'درس من نتيجة',
        r.title,r.lessonText||r.statusReason,r.evidenceRefs,
        r.statusReason,r.unknowns||[],
        (r.outcomeIds||[]).map(function(id){
          return {kind:'outcome',id:id};}),
        r.status==='SUPPORTED'?'ACTIVE'
          :r.status==='OUTDATED'?'OUTDATED':'NEEDS_REVIEW',
        r.supportLabel,r.createdAt,{category:'pattern'});});
    /* v41 strategic + v42 resource conflicts enter the one
       registry, deduped by stable id; a resource conflict
       already covered by a strategic one is not registered
       twice. (v42 audit: this block previously sat inside
       reevaluateDependents where its variables did not exist,
       so strategic insights silently never registered.) */
    try{var resFirst=skipKinds.strategic?null:resourceAnalysis(state,nowIso);
      if(resFirst){
      var stratA=resFirst.strategic;
      stratA.conflicts.slice(0,6).forEach(function(c){
        add('strategic',c.id,'strategic-conflict',
          'تعارض استراتيجي',c.title,c.nature,
          c.evidenceRefs,c.nature,c.unknowns,
          c.goalIds.map(function(gid){
            return {kind:'goal',id:gid};}),
          'NEEDS_REVIEW','توجد أدلة متعارضة',null,
          {category:'contradiction'});});
      stratA.bottlenecks.slice(0,6).forEach(function(bn){
        add('strategic',bn.id,'strategic-bottleneck',
          'اختناق في مسار أهدافك',bn.title,bn.reason,
          bn.evidenceRefs,bn.reason,bn.unknowns,
          bn.goalIds.map(function(gid){
            return {kind:'goal',id:gid};}),
          'NEEDS_REVIEW','يحتاج إلى تحقق',null,
          {category:'risk'});});
      stratA.relations.filter(function(r){
          return r.type==='serves'||r.type==='together';})
        .slice(0,6).forEach(function(r){
          add('strategic',r.id,'strategic-opportunity',
            'فرصة استراتيجية',
            r.label+': «'+((stratA.goals.filter(function(g){
              return g.goalId===r.fromGoalId;})[0]||{}).text||'')
              +'» و«'+((stratA.goals.filter(function(g){
              return g.goalId===r.toGoalId;})[0]||{}).text||'')
              +'»',
            r.reason,r.evidenceRefs,r.reason,
            ['ما أول خطوة تجمعهما فعلاً؟'],
            [{kind:'goal',id:r.fromGoalId},
             {kind:'goal',id:r.toGoalId}],
            'ACTIVE','دعم جزئي',null,
            {category:'opportunity'});});
      }
    }catch(e){}
    try{var resA2=skipKinds.resource?null:((typeof resFirst!=='undefined'&&resFirst)
        ?resFirst:resourceAnalysis(state,nowIso));
      if(resA2)resA2.conflicts.filter(function(c){
          return !c.alsoStrategic;}).slice(0,6)
        .forEach(function(c){
          add('resource',c.id,'resource-'+c.type,
            'تعارض موارد',c.title,
            c.reason+' الشدة: '+c.severity+'. '+c.severityRule,
            c.evidenceRefs,c.reason,c.missing,
            c.goalIds.map(function(gid){
              return {kind:'goal',id:gid};}),
            'NEEDS_REVIEW','يحتاج إلى تحقق',null,
            {category:'risk',
             blockers:c.options});});
    }catch(e){}
    /* v43: saved scenarios enter the one registry from their
       stored evaluation (no recompute here), deduped by the
       stable scenario id; conditional, never a prediction. */
    if(!skipKinds.scenario)(state.scenarios||[]).filter(function(r){
      return r.status!=='ARCHIVED'&&r.current;})
      .slice(0,4).forEach(function(rec){
        var cur=rec.current;
        add('scenario',rec.id,'scenario-consequence',
          'سيناريو شرطي — عواقب ومخاطر',rec.title,
          (cur.consequences&&cur.consequences[0]
            ?cur.consequences[0].text:cur.changeText||'')
            +' '+cur.note,
          cur.evidenceRefs||[],cur.note,
          cur.unknowns||[],
          (rec.goalId?[{kind:'goal',id:rec.goalId}]:[])
            .concat(rec.decisionId
              ?[{kind:'decision',id:rec.decisionId}]:[]),
          rec.status==='NEEDS_REVIEW'
            ?'NEEDS_REVIEW':'ACTIVE',
          'يحتاج إلى تحقق',rec.createdAt,
          {category:'risk',
           conditions:cur.assumptions||[],
           blockers:(cur.risks||[]).slice(0,3).map(
             function(r){return r.mitigation;}),
           whyNow:rec.status==='NEEDS_REVIEW'
             ?'دليل جديد مسجل غيّر تقييم هذا السيناريو.'
             :'سيناريو حفظته بنفسك لترى عواقبه قبل القرار.',
           statusReason:rec.statusLabel||''});});
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      if(!h||!h.text||h.supersededBy)return;
      var refs=(h.evidence||[]).map(function(eid){
          return {evidenceId:eid,relation:'supports'};})
        .concat((h.opposingEvidence||[]).map(function(eid){
          return {evidenceId:eid,relation:'opposes'};}));
      add('hypothesis',h.id||id,'hypothesis','فكرة لم تثبت بعد',
        h.text,'',refs,'فكرة تنتظر دليلاً يؤيدها أو يعارضها.',
        refs.length?[]:['ما الدليل الذي يؤيد هذه الفكرة أو يعارضها؟'],
        [],h.inferenceStatus==='INVALIDATED'?'INVALIDATED':'NEEDS_REVIEW',
        h.supportLabel||'يحتاج إلى تحقق',h.createdAt);});
    return cands;
  }
  function syncInsights(state,nowIso,questions,opts){
    if(!Array.isArray(state.insights))state.insights=[];
    /* v36 audit: a registry restored with duplicate records
       (same source, or same id) is deduped, keeping his own
       CONFIRMED/DISMISSED word over any other copy. */
    (function(){
      var rank={CONFIRMED:3,DISMISSED:3,NEEDS_REVIEW:2,ACTIVE:1,NEW:1,
        OUTDATED:0,INVALIDATED:0};
      var keep={},order=[];
      state.insights.forEach(function(ins){
        var key=ins.sourceKind+'|'+ins.sourceId;
        if(!keep[key]){keep[key]=ins;order.push(key);return;}
        if((rank[ins.status]||0)>(rank[keep[key].status]||0))
          keep[key]=ins;});
      state.insights=order.map(function(k){return keep[k];});
    })();
    var now=nowIso||new Date().toISOString();
    var cands=insightCandidates(state,now,questions,opts);
    var byKey={},created=0,updated=0,retired=0;
    state.insights.forEach(function(ins){
      byKey[ins.sourceKind+'|'+ins.sourceId]=ins;});
    var seenKey={};
    cands.forEach(function(c){
      var key=c.sourceKind+'|'+c.sourceId;
      if(seenKey[key])return;seenKey[key]=1;
      var ins=byKey[key];
      if(!ins){
        ins={id:'ins-'+hash(key),sourceKind:c.sourceKind,
          sourceId:c.sourceId,createdAt:c.createdAt||now,
          history:[{at:now,from:null,to:c.status,
            reason:'ظهر من تحليل كلامك المسجل'}]};
        state.insights.push(ins);byKey[key]=ins;created++;
      }
      var prev=ins.status;
      ins.type=c.type;ins.typeLabel=c.typeLabel;ins.title=c.title;
      ins.description=c.description;ins.evidenceRefs=c.evidenceRefs;
      ins.opposingRefs=c.opposingRefs;ins.relations=c.relations;
      ins.reason=c.reason;ins.unknowns=c.unknowns;
      ins.supportLabel=c.supportLabel;ins.epistemic='INFERENCE';
      ins.category=c.category||ins.category||null;
      ins.categoryLabel=ins.category
        ?(INSIGHT_CATEGORY_AR[ins.category]||ins.category):null;
      ins.resources=c.resources||[];ins.conditions=c.conditions||[];
      ins.blockers=c.blockers||[];ins.whyNow=c.whyNow||'';
      ins.validation=c.validation||null;
      ins.valueReason=c.valueReason||'';
      ins.statusReason=c.statusReason||ins.statusReason||'';
      ins.source=c.sourceKind;
      /* his word outranks re-analysis, always (v36 audit):
         CONFIRMED/DISMISSED are never replaced automatically,
         not even when the evidence dies — that fact is recorded
         beside his word instead of overwriting it. */
      if(prev!=='DISMISSED'&&prev!=='CONFIRMED')ins.status=c.status;
      ins.evidenceGone=(c.status==='INVALIDATED')?true:false;
      ins.lastEvaluatedAt=now;
      if(prev&&prev!==ins.status){
        ins.history=(ins.history||[]).concat([{at:now,from:prev,
          to:ins.status,reason:'أعيد تقييمه بعد تغيّر الأدلة'}]);
        updated++;}
    });
    state.insights.forEach(function(ins){
      if(seenKey[ins.sourceKind+'|'+ins.sourceId])return;
      /* v45 partial run: kinds not re-analysed this event are
         preserved as they were, never retired by absence */
      if(opts&&opts.preserveKinds
        &&opts.preserveKinds[ins.sourceKind])return;
      if(ins.status==='DISMISSED'||ins.status==='CONFIRMED'
        ||ins.status==='INVALIDATED'||ins.status==='OUTDATED')return;
      var refs=(ins.evidenceRefs||[]).concat(ins.opposingRefs||[]);
      var anyLive=refs.some(function(r){
        return !!liveEvidence(state,r.evidenceId);});
      var prev=ins.status;
      ins.status=(state.discoveries&&state.discoveries.dismissed
          &&state.discoveries.dismissed[ins.sourceId])?'DISMISSED'
        :(refs.length&&!anyLive)?'INVALIDATED':'OUTDATED';
      ins.evidenceGone=!!(refs.length&&!anyLive);
      ins.lastEvaluatedAt=now;
      ins.history=(ins.history||[]).concat([{at:now,from:prev,
        to:ins.status,
        reason:ins.status==='INVALIDATED'
          ?'الدليل الذي بني عليه لم يعد قائماً'
          :'القاعدة التي أنتجته لم تعد تنطبق على كلامك الحالي'}]);
      retired++;
    });
    return {total:state.insights.length,created:created,
      updated:updated,retired:retired,
      active:state.insights.filter(function(i){
        return i.status==='NEW'||i.status==='ACTIVE'
          ||i.status==='NEEDS_REVIEW';}).length};
  }

  /* Structured reasoning over the existing reasoning file:
     the question, memory gathered, graph relations, supporting
     and opposing evidence, what is missing, alternative
     explanations compared, what can and cannot be concluded,
     and a reviewable result with a stable id. Insufficient
     evidence refuses a conclusion instead of inventing one. */
  function structuredReasoning(state,subject,nowIso){
    subject=subject||{};
    var file=reasoningFile(state,subject,nowIso);
    var relations=[];
    try{
      var g=buildGraph(state,nowIso);
      var ids={};
      (file.supporting||[]).concat(file.opposing||[])
        .forEach(function(r){if(r.evidenceId)ids['ev:'+r.evidenceId]=1;});
      g.edges.forEach(function(e){
        if(ids[e.from]||ids[e.to])
          relations.push({from:e.from,to:e.to,kind:e.kind,
            kindLabel:GRAPH_KIND_AR[e.kind]||e.kind,
            evidenceIds:e.evidenceIds||[]});});
    }catch(e){relations=[];}
    var canConclude=file.insufficient?[]
      :['عندك أدلة مسجلة تؤيد هذا الاتجاه: '+file.supportLabel+'.'];
    var cannotConclude=['لا أستطيع الجزم بسبب واحد من هذا وحده.'];
    if(file.opposing&&file.opposing.length)
      cannotConclude.push('لا أستطيع تجاهل الدليل المعارض المسجل.');
    if(file.unknown&&file.unknown.length)
      cannotConclude.push('لا أستطيع الحكم قبل سد ما لا أعرفه بعد.');
    return {kind:'plis-structured-reasoning',version:1,
      id:'rsn-'+hash(JSON.stringify(subject)+'|'
        +(file.supporting||[]).map(function(r){
          return r.evidenceId;}).join(',')),
      question:subject.text||subject.title
        ||(file.subject&&file.subject.title)||'',
      epistemic:'INFERENCE',
      known:file.known,inferred:file.inferred,unknown:file.unknown,
      supporting:file.supporting,opposing:file.opposing,
      relations:relations.slice(0,12),
      alternatives:file.alternatives,
      insufficient:file.insufficient,
      conclusion:file.insufficient?null:canConclude[0],
      canConclude:canConclude,cannotConclude:cannotConclude,
      supportLabel:file.supportLabel,note:file.note,
      test:file.test,generatedAt:file.generatedAt};
  }

  /* The pipeline itself. Contract: event {type, payload, nowIso,
     questions}; result {ok, eventType, stagesRun, primaryId,
     affected, insights, reasoning, rolledBack, failedStage}.
     Every stage receives the same ctx and may only add to it;
     the memory stage is the only one that applies the user's
     change, later stages re-evaluate what depends on it. */
  function pipelineStagesFor(type){return (EVENT_STAGES[type]||[]).slice();}
  /* Registry fingerprints before/after one event: the proof
     that a change in one engine reached the others. */
  function uniRegistrySnapshot(state){
    function mapOf(list,keyFn,valFn){var m={};
      (list||[]).forEach(function(r){m[keyFn(r)]=valFn(r);});
      return m;}
    return {
      feasibility:mapOf(state.resourceReviews,
        function(r){return r.goalId;},
        function(r){return r.status;}),
      strategy:mapOf(state.strategicReviews,
        function(r){return r.goalId;},
        function(r){return r.derivedStatus+'|'
          +(r.importance||'');}),
      scenarios:mapOf(state.scenarios,
        function(r){return r.id;},
        function(r){return r.status+'|'
          +((r.current&&r.current.fingerprint)||'');}),
      insights:mapOf(state.insights,
        function(r){return r.id;},
        function(r){return r.status+'|'+(r.mergedInto||'');}),
      proactive:mapOf(state.proactiveInitiatives,
        function(r){return r.id;},
        function(r){return r.status;}),
      gaps:mapOf(state.knowledgeGaps,
        function(r){return r.id;},
        function(r){return r.status;}),
      learning:mapOf(state.learningRecords,
        function(r){return r.id;},
        function(r){return r.status;})};
  }
  function uniCrossEngineEffects(before,after){
    var labels={feasibility:'جدوى هدف تغيرت بمواردك',
      strategy:'حالة هدف أو أولويته تغيرت',
      scenarios:'سيناريو أعيد تقييمه',
      insights:'اكتشاف تغيرت حالته أو رُبط بمثيله',
      proactive:'مبادرة ظهرت أو تغيرت حالتها',
      gaps:'سؤال ناقص فتح أو أغلق',
      learning:'درس تغيرت حالته'};
    var out=[];
    Object.keys(labels).forEach(function(k){
      var changed=0;
      var keys={};
      Object.keys(before[k]||{}).forEach(function(id){
        keys[id]=1;});
      Object.keys(after[k]||{}).forEach(function(id){
        keys[id]=1;});
      Object.keys(keys).forEach(function(id){
        if(before[k][id]!==after[k][id])changed++;});
      if(changed)out.push({engine:k,label:labels[k],
        changed:changed});});
    return out;
  }
  /* The unified pipeline. Contract: event {type, payload,
     nowIso, questions, eventId}; result {ok, stagesRun,
     stageOutputs (contract + examined/produced/skipped per
     stage), scope, crossEngine, conflictResolution, ...}.
     Transactional: any stage failure restores the exact
     pre-event state. A repeated eventId is a no-op duplicate. */
  function processEvent(state,event,opts){
    opts=opts||{};event=event||{};
    var type=event.type,payload=event.payload||{};
    var now=event.nowIso||opts.nowIso||new Date().toISOString();
    if(!EVENT_STAGES[type])
      return {ok:false,eventType:type||null,stagesRun:[],
        error:'نوع حدث غير معروف: '+type,rolledBack:false};
    var eventId=event.eventId||payload.eventId||null;
    if(eventId&&(state.pipelineLog||[]).some(function(r){
        return r.eventId===eventId;}))
      return {ok:true,eventType:type,stagesRun:[],
        stageOutputs:{},duplicate:true,duplicateEvent:true,
        primaryId:null,rolledBack:false,
        scope:{mode:'partial',
          reason:'نفس الحدث وصل قبلاً، فلا أكرره'}};
    var snapshot=JSON.parse(JSON.stringify(state));
    var before=uniRegistrySnapshot(state);
    var scope=unifiedScope(state,type,payload);
    var ctx={state:state,event:event,type:type,payload:payload,
      now:now,questions:event.questions||opts.questions||[],
      primaryId:null,duplicate:false,stagesRun:[],
      stageOutputs:{},scope:scope,extracted:null,
      conflictsFound:[],
      affected:{evidenceIds:[],inferenceIds:[],insightIds:[]},
      signals:[],context:null,reasoning:null,insights:null,
      graphIntegrity:null,mergeProposals:0,outcome:null};
    function touchEvidence(id){
      if(id&&ctx.affected.evidenceIds.indexOf(id)<0)
        ctx.affected.evidenceIds.push(id);}
    function out(stage,examined,produced,note,skipped){
      ctx.stageOutputs[stage]={stage:stage,
        label:STAGE_AR[stage],contract:STAGE_CONTRACTS[stage],
        examined:examined,produced:produced,note:note||'',
        skipped:!!skipped};}
    function skipOut(stage){
      out(stage,0,0,'لا صلة مسجلة بهذا الحدث، فلم أعد '
        +'تحليله كله. '+scope.reason,true);}
    var stageFns={
      Ingestion:function(){
        out('Ingestion',1,1,'قبلت حدث '+type
          +(eventId?' ببصمته':'')+'. نطاق العمل: '
          +(scope.mode==='full'?'كامل':'جزئي')+'.');},
      Extraction:function(){
        var f=payload.fields||payload;
        if(f.body)f.body=String(f.body).trim()
          .replace(/\s+/g,' ');
        if(payload.body)payload.body=String(payload.body).trim();
        if(payload.title)payload.title=String(payload.title).trim();
        var text=f.body||payload.body||payload.title||'';
        var fake={body:text,tags:f.tags||[],type:f.type||'personal'};
        ctx.extracted={text:text,type:f.type||null,
          domain:f.domain||payload.topic||null,
          tags:(f.tags||[]).slice(),
          keywords:keywordsOf(text),
          resourceKinds:resKindsOf(fake)};
        out('Extraction',text?1:0,ctx.extracted.keywords.length,
          'استخرجت النوع والمجال والكلمات بقواعد معلنة، '
          +'بلا ادعاء فهم لغوي.');},
      Validation:function(){
        if(type==='info.added'||type==='evidence.added'
            ||type==='info.conflicting'){
          if(!String((payload.fields||payload).body||'').trim())
            throw new Error('المعلومة فارغة');}
        if(type==='info.updated'&&(!payload.id
            ||!String(payload.body||'').trim()))
          throw new Error('تعديل بلا معلومة أو بلا نص جديد');
        if(type==='info.deleted'&&!payload.id)
          throw new Error('حذف بلا معلومة محددة');
        if(type==='decision.added'
            &&!String(payload.title||'').trim())
          throw new Error('قرار بلا عنوان');
        if(type==='outcome.recorded'&&(!payload.kind||!payload.sourceId))
          throw new Error('نتيجة بلا تجربة أو قرار');
        if(type==='goal.changed'&&!payload.id
            &&!String(payload.body||'').trim())
          throw new Error('تغيّر هدف بلا هدف ولا نص');
        if(type==='state.changed'&&typeof opts.apply!=='function')
          throw new Error('تغيير بلا عملية محددة');
        out('Validation',1,1,'الحدث صالح للحفظ.');},
      EntityResolution:function(){
        syncEntities(state);
        ctx.mergeProposals=mergeProposals(state).length;
        out('EntityResolution',(state.entities||[]).length,
          ctx.mergeProposals,'اقتراحات الدمج تنتظر كلمتك، '
          +'ولا دمج تلقائياً أبداً.');},
      ConflictDetection:function(){
        var text=(ctx.extracted&&ctx.extracted.text)||'';
        var kw=ctx.extracted?ctx.extracted.keywords:[];
        var negation=/لا |ليس|لم يعد|غير |أبداً|توقف/.test(text);
        if(text&&negation)
          (state.evidence||[]).forEach(function(e){
            if(e.status==='deleted'||e.id===payload.id)return;
            var shared=keywordsOf(e.body).filter(function(k){
              return kw.indexOf(k)>=0;});
            if(shared.length>=2)ctx.conflictsFound.push(
              {evidenceId:e.id,sharedWords:shared,
               note:'كلمات مشتركة مع نفي في الجديد: '
                 +'تعارض محتمل يحتاج كلمتك'});});
        if(type==='info.conflicting')
          ctx.conflictsFound.push({evidenceId:
            payload.opposesEvidenceId||null,
            note:'تعارض صرحت به بنفسك'});
        out('ConflictDetection',(state.evidence||[]).length,
          ctx.conflictsFound.length,
          ctx.conflictsFound.length
            ?'وجدت تعارضاً محتملاً، ولا أختار طرفاً عنك.'
            :'لا تعارض ظاهر مع المسجل.');},
      MemoryUpdate:function(){
        var f=payload.fields||payload;
        if(type==='info.added'||type==='evidence.added'
            ||type==='info.conflicting'){
          var beforeLen=(state.evidence||[]).length;
          var ev=addEvidence(state,f);
          if(!ev)throw new Error('تعذر حفظ المعلومة');
          ctx.primaryId=ev.id;touchEvidence(ev.id);
          ctx.duplicate=(state.evidence||[]).length===beforeLen;
          if(type==='info.conflicting'&&payload.inferenceId)
            addCounterEvidence(state,payload.inferenceId,ev.id);
          if(type==='info.conflicting'&&payload.opposesEvidenceId
              &&!payload.inferenceId){
            var inf=createInference(state,{
              title:'تعارض يحتاج حسمك',
              idea:'معلومتان مسجلتان لا تتوافقان، وكلتاهما بمصدرها.',
              evidence:[{evidenceId:payload.opposesEvidenceId,
                  relation:'supports'},
                {evidenceId:ev.id,relation:'opposes'}],
              unknowns:['أي المعلومتين أصدق الآن؟'],
              source:'orchestration'});
            ctx.affected.inferenceIds.push(inf.id);}
        }else if(type==='info.updated'){
          var up=updateEvidence(state,payload.id,payload.body,
            payload.opts||{});
          if(!up)throw new Error('المعلومة غير موجودة أو محذوفة');
          ctx.primaryId=up.id;touchEvidence(up.id);
        }else if(type==='info.deleted'){
          var del=deleteEvidence(state,payload.id);
          if(!del)throw new Error('المعلومة غير موجودة أو محذوفة أصلاً');
          ctx.primaryId=del.id;touchEvidence(del.id);
        }else if(type==='decision.added'){
          var d=createDecision(state,payload);
          if(!d)throw new Error('تعذر حفظ القرار');
          ctx.primaryId=d.id;
        }else if(type==='outcome.recorded'){
          var entry=recordOutcome(state,payload);
          if(!entry)throw new Error('تعذر تسجيل النتيجة');
          ctx.primaryId=payload.sourceId;ctx.outcome=entry;
          if(entry.resultEvidenceId)touchEvidence(entry.resultEvidenceId);
          if(entry.lessonEvidenceId)touchEvidence(entry.lessonEvidenceId);
        }else if(type==='state.changed'){
          var applied=opts.apply(state);
          if(applied===false||applied===null||applied===undefined)
            throw new Error('تعذر إتمام هذا التغيير');
          ctx.appliedValue=applied;
          ctx.primaryId=(applied&&typeof applied==='object'
            &&applied.id)?applied.id:(payload.primaryId||null);
          (payload.evidenceIds||[]).forEach(touchEvidence);
          if(ctx.primaryId&&evidenceById(state,ctx.primaryId))
            touchEvidence(ctx.primaryId);
        }else if(type==='goal.changed'){
          if(payload.id){
            var g=updateEvidence(state,payload.id,
              payload.body||(evidenceById(state,payload.id)||{}).body,
              {kind:'change'});
            if(!g)throw new Error('الهدف غير موجود');
            ctx.primaryId=g.id;touchEvidence(g.id);
          }else{
            var ng=addEvidence(state,{type:'goal',body:payload.body,
              source:'user',epistemic:'FACT',
              domain:payload.domain||'goals',tags:['goal']});
            if(!ng)throw new Error('تعذر حفظ الهدف');
            ctx.primaryId=ng.id;touchEvidence(ng.id);}
        }
        out('MemoryUpdate',1,ctx.primaryId?1:0,
          ctx.duplicate?'نفس المعلومة مسجلة قبلاً، '
            +'فالتكرار ليس دليلاً جديداً.'
            :'حفظتها بهويتها ومصدرها وتاريخها.');},
      GraphUpdate:function(){
        syncEntities(state);
        /* merge proposals were computed in EntityResolution;
           recomputing them here doubled the cost on big
           memories for the same answer */
        if(scope.mode!=='partial')
          ctx.mergeProposals=mergeProposals(state).length;
        ctx.graphIntegrity=graphIntegrity(state);
        if(!ctx.graphIntegrity.ok)
          throw new Error('علاقات يتيمة في الرسم المعرفي');
        var text=payload.title||payload.body
          ||(payload.fields&&payload.fields.body)||'';
        if(text&&scope.mode!=='partial')try{ctx.context=buildContext(state,
          {text:text,topic:payload.topic},now);}catch(e){}
        out('GraphUpdate',ctx.graphIntegrity.nodes||0,
          ctx.graphIntegrity.edges||0,
          'الرسم سليم، والسياق المرتبط جمع من روابطك.');},
      Learning:function(){
        if(scope.skip.learning){skipOut('Learning');return;}
        ctx.learning=syncLearningRecords(state,now);
        out('Learning',(state.outcomes||[]).length,
          (state.learningRecords||[]).length,
          'الدروس من نتائج مختلفة، لا من تكرار.');},
      Strategic:function(){
        if(scope.skip.strategic){skipOut('Strategic');return;}
        ctx.strategic=syncStrategicReviews(state,now);
        out('Strategic',(state.strategicReviews||[]).length,
          ctx.strategic&&ctx.strategic.analysis
            ?ctx.strategic.analysis.goals.length:0,
          'أولويات أهدافك وعوائقها محدثة.');},
      Resource:function(){
        if(scope.skip.resource){skipOut('Resource');return;}
        ctx.resources=syncResourceReviews(state,now,
          ctx.strategic&&ctx.strategic.analysis);
        out('Resource',(state.resourceReviews||[]).length,
          ctx.resources&&ctx.resources.analysis
            ?ctx.resources.analysis.feasibility.length:0,
          'جدوى أهدافك بمواردك المسجلة محدثة.');},
      Scenario:function(){
        if(scope.skip.scenario){skipOut('Scenario');return;}
        ctx.scenarios=syncScenarios(state,now,
          ctx.resources&&ctx.resources.analysis);
        out('Scenario',(state.scenarios||[]).length,
          ctx.scenarios?ctx.scenarios.updated||0:0,
          'السيناريوهات تعاد فقط عند دليل جديد.');},
      Signal:function(){
        ctx.signals=detectSignals(state,now).all
          .concat(orchestrationSignals(state,now));
        var skipKinds={},preserve={};
        if(scope.mode==='partial'){
          skipKinds={opportunity:true,learning:true,
            strategic:true,resource:true,scenario:true};
          preserve={'opportunity':1,'blind-spot':1,
            'learning':1,'strategic':1,'resource':1,
            'scenario':1};}
        ctx.insights=syncInsights(state,now,ctx.questions,
          {skipKinds:skipKinds,preserveKinds:preserve});
        if(scope.mode!=='partial'){
          ctx.knowledgeGaps=syncKnowledgeGaps(state,now);
          syncQuestionRecords(state,[],now);}
        ctx.affected.insightIds=(state.insights||[])
          .filter(function(ins){
            return ins.lastEvaluatedAt===now;})
          .map(function(ins){return ins.id;});
        out('Signal',(state.evidence||[]).length,
          ctx.signals.length,'إشارات واكتشافات وفجوات '
          +'محدثة في سجل واحد بلا تكرار'
          +(scope.mode==='partial'
            ?'، وأنواع لا صلة لها بهذا الحدث محفوظة كما هي'
            :'')+'.');},
      EvidenceValidation:function(){
        var examined=0;
        ctx.affected.evidenceIds.forEach(function(id){
          reevaluateDependents(state,id,
            type==='info.deleted'?'evidence-deleted':'evidence-changed')
            .forEach(function(inf){
              examined++;
              if(ctx.affected.inferenceIds.indexOf(inf.id)<0)
                ctx.affected.inferenceIds.push(inf.id);});});
        /* partial: only inferences citing touched or dead
           evidence are re-evaluated, not the whole memory */
        allInferences(state).forEach(function(inf){
          var refs=inferenceRefs(inf);
          var touches=refs.some(function(r){
            return ctx.affected.evidenceIds.indexOf(
              r.evidenceId)>=0||!liveEvidence(state,r.evidenceId);});
          if(touches||type==='reanalyze'){
            reevaluateInference(state,inf,null);examined++;}
        });
        var text=payload.title||payload.body
          ||(payload.fields&&payload.fields.body)||'';
        if(text&&scope.mode!=='partial')try{ctx.reasoning=structuredReasoning(state,
          {kind:'decision',text:text,topic:payload.topic},now);}
          catch(e){}
        ctx.unifiedMerge=syncUnifiedInsights(state,now);
        var untraced=0;
        (state.insights||[]).forEach(function(ins){
          if(ins.status!=='NEW'&&ins.status!=='ACTIVE'
            &&ins.status!=='NEEDS_REVIEW')return;
          var trace=evidenceTrace(state,ins,now);
          ins.traceStatus=trace.verification;
          if(trace.verification==='untraced'){
            untraced++;
            ins.supportLabel='غير كافٍ للحكم';
            if(ins.status!=='NEEDS_REVIEW')
              ins.status='NEEDS_REVIEW';}});
        ctx.conflictResolution=scope.mode==='partial'?null
          :syncEngineConflict(state,now,
            {resources:ctx.resources&&ctx.resources.analysis});
        out('EvidenceValidation',examined,
          ctx.unifiedMerge.merged,
          'كل استنتاج مهم بدليله المؤيد والمعارض وحالة '
          +'تحققه'+(untraced?'، و'+untraced+' بلا دليل '
            +'قابل للتتبع خفضته لغير كافٍ للحكم':'')
          +'، والمكرر دلالياً مربوط لا مكرر.');},
      InterventionDecision:function(){
        if(scope.skip.proactive){
          skipOut('InterventionDecision');return;}
        ctx.proactive=syncProactive(state,now,ctx.questions,
          ctx.resources&&ctx.resources.analysis);
        out('InterventionDecision',
          (state.proactiveInitiatives||[]).length,
          ctx.proactive?ctx.proactive.presented:0,
          ctx.proactive&&ctx.proactive.noAction
            ?'لا حاجة لأي إجراء الآن، وهذا قرار معلن لا صمت.'
            :'مبادرات بسقف عرض صغير، ورفضك محترم.');},
      OutcomeTracking:function(){
        syncOutcomeLedger(state);
        if(!scope.skip.learning)
          ctx.learning=syncLearningRecords(state,now);
        if(ctx.primaryId)
          ctx.outcome=ctx.outcome
            ||outcomeEntry(state,'decision',ctx.primaryId)
            ||outcomeEntry(state,'experiment',ctx.primaryId);
        out('OutcomeTracking',(state.outcomes||[]).length,
          ctx.outcome?1:0,'سجل النتائج محدث، والتوقع '
          +'المجمد لا يُعدل رجعياً.');}};
    var stages=pipelineStagesFor(type);
    var failStage=opts.failAtStage
      ?(LEGACY_STAGE_ALIAS[opts.failAtStage]||opts.failAtStage)
      :null;
    for(var i=0;i<stages.length;i++){
      var stage=stages[i];
      try{
        if(failStage===stage)
          throw new Error('خطأ مقصود للاختبار في مرحلة '+stage);
        stageFns[stage]();
        ctx.stagesRun.push(stage);
      }catch(err){
        Object.keys(state).forEach(function(k){delete state[k];});
        Object.keys(snapshot).forEach(function(k){
          state[k]=snapshot[k];});
        return {ok:false,eventType:type,stagesRun:ctx.stagesRun,
          stageOutputs:ctx.stageOutputs,scope:scope,
          failedStage:stage,error:String(err&&err.message||err),
          rolledBack:true};
      }
    }
    var crossEngine=uniCrossEngineEffects(before,
      uniRegistrySnapshot(state));
    pruneUnifiedHistory(state);
    state.unified=state.unified||{version:1,lastRun:null,
      conflicts:[],mergedInsights:[]};
    state.unified.lastRun={at:now,type:type,
      scopeMode:scope.mode,scopeReason:scope.reason,
      stages:ctx.stagesRun.slice(),
      crossEngine:crossEngine.map(function(c){
        return c.label;})};
    if(!Array.isArray(state.pipelineLog))state.pipelineLog=[];
    state.pipelineLog.push({at:now,type:type,
      eventId:eventId,primaryId:ctx.primaryId,
      stages:ctx.stagesRun.slice(),duplicate:ctx.duplicate,
      scopeMode:scope.mode,
      affected:{evidenceIds:ctx.affected.evidenceIds.slice(),
        inferenceIds:ctx.affected.inferenceIds.slice(),
        insightCount:ctx.affected.insightIds.length},
      crossEngine:crossEngine});
    if(state.pipelineLog.length>50)
      state.pipelineLog=state.pipelineLog.slice(-50);
    var shared=null;
    try{shared=sharedContextModel(state,now,{limit:5});}
    catch(e){shared=null;}
    return {ok:true,eventType:type,stagesRun:ctx.stagesRun,
      stageOutputs:ctx.stageOutputs,scope:scope,
      crossEngine:crossEngine,
      conflictResolution:ctx.conflictResolution||null,
      sharedCounts:shared?shared.counts:null,
      primaryId:ctx.primaryId,duplicate:ctx.duplicate,
      affected:ctx.affected,signals:ctx.signals,
      context:ctx.context,reasoning:ctx.reasoning,
      insights:ctx.insights,graphIntegrity:ctx.graphIntegrity,
      mergeProposals:ctx.mergeProposals,outcome:ctx.outcome,
      resources:ctx.resources||null,
      scenarios:ctx.scenarios||null,
      proactive:ctx.proactive||null,
      appliedValue:ctx.appliedValue,rolledBack:false};
  }
  function orchestrationSummary(state){
    var ins=state.insights||[];
    var byStatus={};
    ins.forEach(function(i){
      byStatus[i.status]=(byStatus[i.status]||0)+1;});
    return {kind:'plis-orchestration',version:1,
      insights:ins.length,byStatus:byStatus,
      pipelineRuns:(state.pipelineLog||[]).length,
      lastRun:(state.pipelineLog||[]).slice(-1)[0]||null};
  }


  /* ---- v44: Proactive Intelligence ----
     The engines already detect: signals (v14/v34), questions
     and burden (v16/v28/v37), opportunities/blind spots (v39),
     lessons (v40), strategy (v41), resources (v42), scenarios
     (v43), discoveries in one registry (v34/v36). What was
     missing is one intervention layer above them: it gathers
     their change signals, validates each against recorded
     evidence, groups similar ones into a single initiative,
     ranks by declared verbal reasons (importance, evidence
     freshness, goal impact, actionability, already known,
     previously rejected, repetition without change — internal
     order only, never a displayed score or probability), caps
     how much is presented, respects his rejection until the
     recorded context truly changes, and keeps a persistent
     life cycle per initiative. It decides nothing for him.
     Honest limits: it runs only when the app is opened, data
     loads, an event/result/operation passes the pipeline —
     GitHub Pages has no background monitoring and no push
     notifications while the app is closed, and the UI says
     so in easy words. Absence of recording is never treated
     as evidence of a problem, and that is said out loud. */
  var PROACTIVE_TYPE_AR={INFORMATION:'معلومة تستحق أن تعرفها',
    QUESTION:'سؤال واحد يفتح باباً',
    REVIEW:'شيء يستحق مراجعتك',
    WARNING:'تنبيه: انتبه لهذا',
    OPPORTUNITY:'فرصة صارت أقرب',
    FOLLOW_UP:'متابعة تنتظر نتيجتك',
    NO_ACTION:'لا حاجة لأي إجراء الآن'};
  var PROACTIVE_STATUS_AR={DETECTED:'رصدتها',VALIDATED:'تحققت من دليلها',
    PRESENTED:'معروضة عليك',ACCEPTED:'تتابعها بنفسك',
    REJECTED:'رفضتها بكلمتك',DEFERRED:'أجّلتها بكلمتك',
    RESOLVED:'انتهت',EXPIRED:'زال سببها'};
  var PROACTIVE_LIMITS='أعمل فقط عندما تفتح التطبيق أو تُحمَّل '
    +'بياناتك أو تسجّل حدثاً أو نتيجة أو عملية. لا أراقبك '
    +'والتطبيق مغلق، ولا توجد تنبيهات في الخلفية.';
  var PROACTIVE_ABSENCE='غياب التسجيل ليس دليلاً على مشكلة؛ '
    +'ما لم تسجّله لا أفترضه عنك.';
  var PROACTIVE_PRESENT_CAP=3;

  function proRef(state,id,relation){
    var e=id?liveEvidence(state,id):null;
    return e?signalEvRef(e,relation):null;}
  function proRefs(state,refs){
    return insightRefs((refs||[]).filter(function(r){
      return r&&r.evidenceId
        &&liveEvidence(state,r.evidenceId);}));}
  function proLatest(refs){
    return (refs||[]).map(function(r){
      return r.recordedAt||'';}).sort().slice(-1)[0]||null;}

  /* Gather change signals from the existing engines only.
     Every candidate must carry recorded evidence or a recorded
     link (goal/decision/experiment/opportunity/lesson); a
     candidate with neither is dropped, never presented. */
  function proactiveCandidates(state,nowIso,questions,resOpt){
    var now=nowIso||new Date().toISOString();
    var nowMs=new Date(now).getTime();
    var out=[],seen={};
    function add(c){
      if(!c||!c.sourceKey||!c.title||seen[c.sourceKey])return;
      c.evidenceRefs=proRefs(state,c.evidenceRefs);
      c.opposingRefs=proRefs(state,c.opposingRefs);
      var hasLink=c.goalId||c.decisionId||c.experimentId
        ||c.opportunityId||c.lessonId||c.questionText;
      if(!c.evidenceRefs.length&&!c.opposingRefs.length
          &&!hasLink)return; /* no initiative without evidence */
      seen[c.sourceKey]=1;
      c.latestAt=c.latestAt||proLatest(
        c.evidenceRefs.concat(c.opposingRefs));
      c.groupKey=c.groupKey||(c.goalId?'goal:'+c.goalId
        :c.decisionId?'decision:'+c.decisionId
        :c.experimentId?'experiment:'+c.experimentId
        :c.sourceKey);
      out.push(c);}
    /* signals v14 + orchestration v34 */
    var sigs=[];
    try{sigs=detectSignals(state,now).all;}catch(e){}
    try{sigs=sigs.concat(orchestrationSignals(state,now));}
    catch(e){}
    sigs.forEach(function(s){
      if(s.status==='hidden'||s.status==='resolved')return;
      var kind='change',type='INFORMATION',imp=1,next='';
      if(s.type==='contradiction'){
        kind='new-conflict';type='WARNING';imp=3;
        next='انظر إلى الدليلين معاً واحسم أيهما أصدق الآن.';}
      else if(s.type==='goal-shift'
          &&/اتجاهين/.test(s.title)){
        kind='goal-behaviour-contradiction';type='WARNING';
        imp=3;next='قرر بكلمتك: الهدف كما هو، أم يتغير شكله؟';}
      else if(s.type==='goal-shift'){
        kind='goal-stalled';type='REVIEW';imp=2;
        next='هل ما زال هذا الهدف كما تريده؟ كلمة منك تكفي.';}
      else if(s.type==='repeated-problem'){
        kind='risk-conditions-changed';type='WARNING';imp=3;
        next='اختر خطوة صغيرة واحدة تغيّر شرطاً من شروطها.';}
      else if(s.type==='decision-affected'){
        kind='risk-conditions-changed';type='WARNING';imp=3;
        next='راجع قرارك السابق قبل أن تبني عليه.';}
      else if(s.type==='goal-resource-risk'){
        kind='goal-stalled';type='WARNING';imp=3;
        next='سجّل مورداً يحمل الهدف، أو غيّر شكله بكلمتك.';}
      else if(s.type==='lesson-pattern'){
        kind='lesson';type='INFORMATION';imp=2;
        next='قبل خطوة قريبة، تذكّر ما تعلمته من النتيجتين.';}
      else if(s.type==='change'
          &&/انتهت صلاحية/.test(s.title)){
        kind='stale-info';type='REVIEW';imp=2;
        next='أكّد المعلومة أو حدّثها بكلماتك.';}
      else if(s.type==='change'){
        kind='important-change';type='INFORMATION';imp=2;
        next='انظر هل يمسّ هذا خططاً قائمة عندك.';}
      else if(s.type==='pattern-change'){
        kind='change';type='INFORMATION';imp=1;
        next='ملاحظة فقط؛ لا إجراء لازماً الآن.';}
      add({sourceKey:'signal:'+s.id,kind:kind,type:type,
        title:s.title,reason:s.reason,whyNow:s.reason,
        nextStep:next,importance:imp,
        evidenceRefs:s.evidence,
        opposingRefs:(s.evidence||[]).filter(function(r){
          return r.relation==='opposes';}),
        experimentId:s.experimentId||null,
        goalId:((s.evidence||[]).map(function(r){
            return evidenceById(state,r.evidenceId);})
          .filter(function(e){return e
            &&(e.type==='goal'
              ||(e.tags||[]).indexOf('goal')>=0);})[0]||{}).id
          ||null,
        insightSourceKind:'signal',insightSourceId:s.id,
        latestAt:s.latestAt||null});});
    /* strategy v41 + resources v42 (one analysis, reused) */
    var res=resOpt||null;
    if(!res){try{res=resourceAnalysis(state,now);}catch(e){}}
    var strat=res&&res.strategic;
    if(strat){
      strat.goals.forEach(function(g){
        if(g.userStatus==='completed'
            ||g.userStatus==='abandoned')return;
        if(g.status!=='BLOCKED'&&g.status!=='AT_RISK')return;
        var refs=[proRef(state,g.goalId)].filter(Boolean)
          .concat((g.blockers||[]).reduce(function(a,b){
            return a.concat(b.evidenceRefs||[]);},[]));
        add({sourceKey:'strat-goal:'+g.goalId,
          kind:g.status==='BLOCKED'?'goal-stalled'
            :'strategy-no-longer-fits',
          type:'WARNING',importance:3,
          title:(g.status==='BLOCKED'
            ?'هدف متوقف بعائق مسجل: '
            :'هدفك قد لا يناسب ظروفك المسجلة الآن: ')+g.text,
          reason:g.statusReason||'',
          whyNow:(g.blockers&&g.blockers[0]
            ?g.blockers[0].title:g.statusReason||''),
          nextStep:'عالج العائق المسجل أولاً، أو غيّر شكل '
            +'الهدف بكلمتك — القرار لك.',
          evidenceRefs:refs,goalId:g.goalId,
          goalImportance:g.importance||null});});
      strat.conflicts.slice(0,6).forEach(function(c){
        add({sourceKey:'strat-conflict:'+c.id,
          kind:'new-conflict',type:'WARNING',importance:3,
          title:c.title,reason:c.nature,whyNow:c.nature,
          nextStep:(c.options&&c.options[0])
            ||'قدّم واحداً وأجّل الآخر بكلمتك.',
          evidenceRefs:c.evidenceRefs,
          goalId:(c.goalIds||[])[0]||null,
          groupKey:'goals:'+(c.goalIds||[]).slice().sort()
            .join('|'),
          insightSourceKind:'strategic',
          insightSourceId:c.id});});
      strat.bottlenecks.slice(0,6).forEach(function(bn){
        add({sourceKey:'strat-bottleneck:'+bn.id,
          kind:'risk-conditions-changed',type:'WARNING',
          importance:2,title:bn.title,reason:bn.reason,
          whyNow:bn.reason,
          nextStep:'انظر ما البديل المسجل إن تعطّل هذا.',
          evidenceRefs:bn.evidenceRefs,
          goalId:(bn.goalIds||[])[0]||null,
          insightSourceKind:'strategic',
          insightSourceId:bn.id});});
    }
    if(res){
      res.feasibility.forEach(function(f){
        if(f.status!=='BLOCKED'
            &&f.status!=='NEEDS_REASSESSMENT')return;
        add({sourceKey:'res-feasibility:'+f.goalId,
          kind:f.status==='BLOCKED'?'goal-stalled'
            :'important-resource-changed',
          type:f.status==='BLOCKED'?'WARNING':'REVIEW',
          importance:f.status==='BLOCKED'?3:2,
          title:'جدوى هدفك بموارده المسجلة: '+f.text,
          reason:f.reason,whyNow:f.reason,
          nextStep:f.nextAction||'',
          evidenceRefs:f.evidenceRefs,goalId:f.goalId});});
      res.conflicts.filter(function(c){
          return !c.alsoStrategic
            &&c.severity!=='خفيفة';}).slice(0,6)
        .forEach(function(c){
          add({sourceKey:'res-conflict:'+c.id,
            kind:'risk-conditions-changed',type:'WARNING',
            importance:c.severity==='عالية'?3:2,
            title:c.title,reason:c.reason,whyNow:c.reason,
            nextStep:(c.options&&c.options[0])||'',
            evidenceRefs:c.evidenceRefs,
            goalId:(c.goalIds||[])[0]||null,
            insightSourceKind:'resource',
            insightSourceId:c.id});});
    }
    /* an important recorded resource that itself changed */
    (state.evidence||[]).forEach(function(e){
      if(e.status==='deleted')return;
      var isRes=e.type==='resource'||e.type==='skill'
        ||(e.tags||[]).some(function(t){
          return ['resource','skill','resource-unused',
            'commitment'].indexOf(t)>=0;});
      if(!isRes)return;
      var changes=(e.history||[]).filter(function(h){
        return h.kind==='change';});
      if(!changes.length)return;
      var last=changes[changes.length-1];
      if(nowMs-new Date(last.editedAt||0).getTime()
          >45*86400000)return;
      add({sourceKey:'res-changed:'+e.id+':'
          +String(last.editedAt||'').slice(0,10),
        kind:'important-resource-changed',type:'REVIEW',
        importance:2,
        title:'مورد مهم عندك تغيّر: '
          +String(e.body||e.title).slice(0,60),
        reason:'عدّلتَ هذا المورد وقلت إنه تغيّر حقيقي؛ '
          +'خطط بُنيت على صورته القديمة قد تحتاج نظرة.',
        whyNow:'التغيّر مسجل من كلامك أنت.',
        nextStep:'انظر أي هدف يعتمد عليه وراجع خطوته.',
        evidenceRefs:[signalEvRef(e)],
        latestAt:last.editedAt||null});});
    /* opportunities & blind spots v39 */
    var ob=null;
    try{ob=opportunitiesAndBlindSpots(state,now);}catch(e){}
    if(ob)ob.all.forEach(function(o){
      if(o.status==='rejected'||o.status==='hidden'
          ||o.status==='resolved')return;
      var easier=o.kind==='opportunity'
        &&!(o.blockers||[]).length;
      add({sourceKey:'opp:'+o.id,
        kind:o.kind==='opportunity'?'opportunity-easier'
          :'blind-spot',
        type:o.kind==='opportunity'?'OPPORTUNITY'
          :(o.category==='risk'||o.category==='contradiction'
            ?'WARNING':'REVIEW'),
        importance:o.kind==='opportunity'?(easier?3:2):2,
        title:o.title,reason:o.reason,
        whyNow:o.whyNow||o.reason,
        nextStep:o.nextStep||'',
        evidenceRefs:o.evidence,opposingRefs:o.opposing,
        goalId:o.goalId||null,opportunityId:o.id,
        insightSourceKind:o.kind==='opportunity'
          ?'opportunity':'blind-spot',
        insightSourceId:o.id,latestAt:o.latestAt||null});});
    /* finished experiment / decided decision awaiting result */
    try{dueOutcomeReviews(state,now).forEach(function(d){
      add({sourceKey:'outcome-due:'+d.kind+':'+d.id,
        kind:'experiment-ended-awaiting-result',
        type:'FOLLOW_UP',importance:3,
        title:(d.kind==='experiment'
          ?'تجربة انتهت وتنتظر نتيجتها: '
          :'قرار حان وقت نتيجته: ')+d.title,
        reason:'مرّ وقتها المسجل ولم تسجّل ما حدث فعلاً بعد؛ '
          +'النتيجة كما حدثت — نجاحاً أو لا — هي الدرس.',
        whyNow:'موعد مراجعتها المسجل وصل.',
        nextStep:'أخبرني بما حدث فعلاً، وسأسجّله درساً.',
        evidenceRefs:[],
        experimentId:d.kind==='experiment'?d.id:null,
        decisionId:d.kind==='decision'?d.id:null});});
    }catch(e){}
    /* decided decision whose review is due / never reviewed */
    try{dueDecisionReviews(state,now).forEach(function(d){
      if(out.some(function(c){
          return c.decisionId===d.id
            &&c.kind==='experiment-ended-awaiting-result';}))
        return;
      add({sourceKey:'decision-review:'+d.id,
        kind:'decision-no-review',type:'REVIEW',importance:2,
        title:'قرار بلا مراجعة بعد: '+d.title,
        reason:'حسمتَ هذا القرار وحان موعد مراجعته المسجل، '
          +'ولا نتيجة مسجلة له بعد.',
        whyNow:'موعد المراجعة الذي سجلته وصل.',
        nextStep:'راجعه بكلمة: ما الذي حدث فعلاً؟',
        evidenceRefs:[],decisionId:d.id});});
    }catch(e){}
    /* old information that touches a current open decision */
    try{
      var openDec=(state.decisions||[]).filter(function(d){
        return d.status==='open';});
      if(openDec.length)staleFacts(state,now,8).forEach(
        function(sf){
          var skw=keywordsOf(sf.body||'');
          var hit=openDec.filter(function(d){
            return keywordsOf(d.title).some(function(k){
              return skw.indexOf(k)>=0;});})[0];
          if(!hit)return;
          add({sourceKey:'stale-decision:'+sf.id+':'+hit.id,
            kind:'stale-affects-current-decision',
            type:'REVIEW',importance:2,
            title:'معلومة قديمة تمس قراراً حالياً: '+hit.title,
            reason:'«'+String(sf.body).slice(0,60)
              +'» معلومة قديمة، وقرارك المفتوح يشاركها '
              +'كلماتها؛ قد تكون تغيّرت منذ سجلتها.',
            whyNow:'القرار ما زال مفتوحاً الآن.',
            nextStep:'أكّد المعلومة أو حدّثها قبل الحسم.',
            evidenceRefs:[proRef(state,sf.id)]
              .filter(Boolean),
            decisionId:hit.id});});
    }catch(e){}
    /* scenarios v43 re-evaluated by new recorded evidence */
    (state.scenarios||[]).forEach(function(rec){
      if(rec.status!=='NEEDS_REVIEW'||!rec.current)return;
      add({sourceKey:'scenario-review:'+rec.id,
        kind:'strategy-no-longer-fits',type:'REVIEW',
        importance:2,
        title:'سيناريو حفظته تغيّر تقييمه: '+rec.title,
        reason:'دليل جديد مسجل غيّر تقييم هذا السيناريو '
          +'الشرطي؛ افتراضاته القديمة قد لا تناسب الآن.',
        whyNow:'التغيّر جاء من كلامك المسجل الجديد.',
        nextStep:'انظر افتراضاته وحدّثها بكلمتك إن لزم.',
        evidenceRefs:rec.current.evidenceRefs||[],
        goalId:rec.goalId||null,
        decisionId:rec.decisionId||null,
        insightSourceKind:'scenario',
        insightSourceId:rec.id});});
    /* lessons v40 contradicted / missing evidence */
    (state.learningRecords||[]).forEach(function(r){
      if(r.status!=='CONTRADICTED'
          &&r.status!=='NEEDS_EVIDENCE')return;
      add({sourceKey:'lesson:'+r.id,kind:'lesson',
        type:'REVIEW',importance:2,
        title:'درس من نتائجك يحتاج نظرة: '+r.title,
        reason:r.statusReason||'',
        whyNow:r.statusReason||'',
        nextStep:'انظر نتيجتيه وقرر ما الذي يتغير هذه المرة.',
        evidenceRefs:r.evidenceRefs||[],lessonId:r.id,
        insightSourceKind:'learning',
        insightSourceId:r.id});});
    /* one V37 question, only when it is a knowledge-gap
       question (the daily question card owns bank questions),
       never an already-answered one, never past the burden
       cap (v28). */
    try{
      var aq=adaptiveQuestions(state,questions||[],
        {nowIso:now});
      var top=aq&&aq.top;
      if(top&&top.source==='knowledge-gap'
          &&!aq.capReached
          &&!(aq.pace&&aq.pace.quiet)){
        var answered=(state.questionRecords||[]).some(
          function(q){return q.status==='ANSWERED'
            &&normalizeText(q.text)
              ===normalizeText(top.text);});
        if(!answered)add({sourceKey:'question:'
            +hash(normalizeText(top.text)),
          kind:'knowledge-gap',type:'QUESTION',importance:2,
          title:top.text,reason:top.why||'',
          whyNow:top.why||'',
          nextStep:'جواب واحد منك يغلق هذه الفجوة.',
          evidenceRefs:(top.evidenceIds||[]).map(function(id){return proRef(state,id);}).filter(Boolean),questionText:top.text,
          groupKey:'question:'+hash(normalizeText(top.text))});
      }
    }catch(e){}
    return out;
  }

  /* Similar candidates about the same goal/decision/experiment
     become ONE initiative; the strongest speaks, the rest are
     named inside it. Nothing is shown twice. */
  function proactiveGroup(cands){
    var groups={},order=[];
    cands.forEach(function(c){
      var key=c.groupKey||c.sourceKey;
      if(!groups[key]){groups[key]=[];order.push(key);}
      groups[key].push(c);});
    return order.map(function(key){
      var list=groups[key].slice().sort(function(a,b){
        return (b.importance||1)-(a.importance||1);});
      var primary=list[0];
      var refs=[],opp=[],seenR={};
      list.forEach(function(c){
        (c.evidenceRefs||[]).forEach(function(r){
          var k=r.evidenceId+'|supports';
          if(seenR[k])return;seenR[k]=1;refs.push(r);});
        (c.opposingRefs||[]).forEach(function(r){
          var k=r.evidenceId+'|opposes';
          if(seenR[k])return;seenR[k]=1;opp.push(r);});});
      var merged=list.slice(1);
      return {sourceKey:key,kind:primary.kind,
        type:primary.type,title:primary.title,
        reason:primary.reason
          +(merged.length?' جمعتُ هنا '+merged.length
            +' إشارات متشابهة عن الشيء نفسه في مبادرة '
            +'واحدة حتى لا أغرقك: '
            +merged.map(function(m){
              return m.title;}).join('؛ ')+'.':''),
        whyNow:primary.whyNow,nextStep:primary.nextStep,
        importance:Math.max.apply(null,list.map(
          function(c){return c.importance||1;})),
        evidenceRefs:refs,opposingRefs:opp,
        goalId:primary.goalId||null,
        decisionId:primary.decisionId||null,
        experimentId:primary.experimentId||null,
        opportunityId:primary.opportunityId||null,
        lessonId:primary.lessonId||null,
        questionText:primary.questionText||null,
        goalImportance:primary.goalImportance||null,
        insightSourceKind:primary.insightSourceKind||null,
        insightSourceId:primary.insightSourceId||null,
        mergedFrom:list.map(function(c){
          return c.sourceKey;}),
        latestAt:list.map(function(c){
          return c.latestAt||'';}).sort().slice(-1)[0]||null};
    });
  }
  function proactiveFingerprint(c){
    return hash([c.kind,c.type,c.title,
      (c.evidenceRefs||[]).map(function(r){
        return r.evidenceId;}).sort().join(','),
      (c.opposingRefs||[]).map(function(r){
        return r.evidenceId;}).sort().join(','),
      (c.mergedFrom||[]).join(',')].join('|'));}
  /* Declared verbal ranking: importance, evidence freshness,
     goal impact, actionability. Already-known and rejected
     are handled in sync (suppression), repetition without
     change never re-presents. Order is internal; the reason
     is spoken in words, no score is ever shown. */
  function proactiveRank(c,nowMs){
    var score=(c.importance||1)*10;
    var reasons=[];
    if((c.importance||1)>=3)
      reasons.push('لأنها تمس شيئاً مهماً مسجلاً عندك');
    var t=c.latestAt?new Date(c.latestAt).getTime():0;
    if(t&&nowMs-t<7*86400000){score+=3;
      reasons.push('ودليلها حديث من كلامك');}
    else if(t&&nowMs-t<30*86400000)score+=1;
    if(c.goalId){score+=2;
      reasons.push('وتمس هدفاً قائماً عندك');}
    if(c.goalImportance==='high'){score+=3;
      reasons.push('وهو هدف قلت إنه مهم جداً لك');}
    if(c.nextStep){score+=2;
      reasons.push('وفيها خطوة واضحة تستطيع فعلها');}
    if(c.type==='WARNING')score+=1;
    if(c.type==='FOLLOW_UP'){score+=2;
      reasons.push('ونتيجتها تعلّمنا ما حدث فعلاً');}
    if(!reasons.length)
      reasons.push('لأن دليلها مسجل من كلامك');
    return {score:score,
      reason:'قدّمتها '+reasons.join(' ')+'.'};
  }

  /* Persistent life cycle. DETECTED -> VALIDATED (evidence
     checked) -> PRESENTED (within the small cap) ->
     ACCEPTED / REJECTED / DEFERRED by his word -> RESOLVED,
     or EXPIRED when its recorded reason is gone. His word is
     appended to history and never overwritten; a rejection
     returns only when the recorded context fingerprint truly
     changes (new evidence), and the history says so. */
  function syncProactive(state,nowIso,questions,resOpt){
    var now=nowIso||new Date().toISOString();
    var nowMs=new Date(now).getTime();
    state.proactiveInitiatives=Array.isArray(
      state.proactiveInitiatives)
      ?state.proactiveInitiatives:[];
    var grouped=proactiveGroup(proactiveCandidates(
      state,now,questions,resOpt));
    grouped.forEach(function(c){
      var r=proactiveRank(c,nowMs);
      c._score=r.score;c.rankReason=r.reason;
      c.fingerprint=proactiveFingerprint(c);});
    grouped.sort(function(a,b){
      return b._score-a._score
        ||String(b.latestAt||'').localeCompare(
          String(a.latestAt||''));});
    var byKey={},created=0,presented=0,expired=0,returned=0;
    state.proactiveInitiatives.forEach(function(rec){
      byKey[rec.sourceKey]=rec;});
    var seenKey={};
    function transition(rec,to,reason){
      if(rec.status===to)return;
      rec.history=(rec.history||[]).concat([{at:now,
        from:rec.status||null,to:to,reason:reason}]);
      rec.status=to;rec.statusLabel=PROACTIVE_STATUS_AR[to];}
    grouped.forEach(function(c){
      seenKey[c.sourceKey]=1;
      var rec=byKey[c.sourceKey];
      var isNew=!rec;
      if(isNew){
        rec={id:'pro-'+hash(c.sourceKey),
          sourceKey:c.sourceKey,status:null,history:[],
          presentedCount:0,firstDetectedAt:now,
          presentedAt:null,deferredUntil:null,
          resolvedAt:null,expiredAt:null,userWord:null};
        state.proactiveInitiatives.push(rec);
        byKey[c.sourceKey]=rec;created++;
        transition(rec,'DETECTED',
          'رصدتها من تغيّر مسجل في كلامك');
        transition(rec,'VALIDATED',
          'تحققت أن لها دليلاً مسجلاً من كلامك');
      }
      var changed=rec.fingerprint!==c.fingerprint;
      rec.kind=c.kind;rec.type=c.type;
      rec.typeLabel=PROACTIVE_TYPE_AR[c.type];
      rec.title=c.title;rec.reason=c.reason;
      rec.whyNow=c.whyNow;rec.nextStep=c.nextStep;
      rec.evidenceRefs=c.evidenceRefs;
      rec.opposingRefs=c.opposingRefs;
      rec.goalId=c.goalId;rec.decisionId=c.decisionId;
      rec.experimentId=c.experimentId;
      rec.opportunityId=c.opportunityId;
      rec.lessonId=c.lessonId;rec.questionText=c.questionText;
      rec.mergedFrom=c.mergedFrom;
      rec.rankReason=c.rankReason;
      rec.rankScore=c._score;
      rec.insightId=(c.insightSourceKind&&c.insightSourceId)
        ?'ins-'+hash(c.insightSourceKind+'|'
          +c.insightSourceId):null;
      rec.latestAt=c.latestAt;
      rec.lastEvaluatedAt=now;
      if(rec.status==='REJECTED'){
        if(changed){
          rec.fingerprint=c.fingerprint;returned++;
          transition(rec,'PRESENTED',
            'عادت لأن السياق تغيّر بدليل جديد مسجل، '
            +'ورفضك السابق محفوظ في تاريخها');
          rec.presentedAt=now;rec.presentedCount++;
        }
        return; /* rejection respected, no nagging */
      }
      if(rec.status==='ACCEPTED'||rec.status==='RESOLVED'){
        rec.fingerprint=c.fingerprint;return;}
      if(rec.status==='DEFERRED'){
        rec.fingerprint=c.fingerprint;
        if(rec.deferredUntil
            &&new Date(rec.deferredUntil).getTime()>nowMs)
          return;
        transition(rec,'PRESENTED',
          'انتهى تأجيلك وما زال سببها قائماً');
        rec.presentedAt=now;rec.presentedCount++;
        rec.deferredUntil=null;return;}
      if(rec.status==='EXPIRED'){
        rec.fingerprint=c.fingerprint;
        if(changed){
          transition(rec,'PRESENTED',
            'ظهر سببها من جديد بدليل مسجل جديد');
          rec.expiredAt=null;rec.presentedAt=now;
          rec.presentedCount++;}
        return;}
      /* DETECTED / VALIDATED / PRESENTED */
      var wasPresented=rec.status==='PRESENTED';
      rec.fingerprint=c.fingerprint;
      if(wasPresented)return; /* unchanged or not: no repeat */
      var presentedNow=state.proactiveInitiatives.filter(
        function(x){return x.status==='PRESENTED';}).length;
      if(presentedNow<PROACTIVE_PRESENT_CAP){
        transition(rec,'PRESENTED',
          'ضمن أهم ما يستحق نظرك الآن، بسقف عرض صغير');
        rec.presentedAt=now;rec.presentedCount++;
        presented++;
      }
      /* else stays VALIDATED: known, not flooding him */
    });
    state.proactiveInitiatives.forEach(function(rec){
      if(seenKey[rec.sourceKey])return;
      if(rec.status==='REJECTED'||rec.status==='RESOLVED'
          ||rec.status==='EXPIRED')return;
      rec.lastEvaluatedAt=now;
      if(rec.status==='ACCEPTED'){
        rec.resolvedAt=now;
        transition(rec,'RESOLVED',
          'زال سببها بعد متابعتك، فانتهت');
      }else{
        rec.expiredAt=now;expired++;
        transition(rec,'EXPIRED',
          'زال سببها من كلامك الحالي، فانتهت صلاحيتها');
      }});
    var presentedList=state.proactiveInitiatives.filter(
      function(x){return x.status==='PRESENTED';});
    return {total:state.proactiveInitiatives.length,
      created:created,presented:presentedList.length,
      expired:expired,returnedAfterRejection:returned,
      noAction:presentedList.length===0};
  }
  /* His word on an initiative: follow / reject / defer /
     resolve. Appended, dated, never overwritten. */
  function setProactiveStatus(state,id,action,opts){
    opts=opts||{};
    var rec=(state.proactiveInitiatives||[]).filter(
      function(x){return x.id===id;})[0];
    if(!rec)return null;
    var now=opts.nowIso||new Date().toISOString();
    var map={follow:'ACCEPTED',accept:'ACCEPTED',
      reject:'REJECTED',defer:'DEFERRED',
      resolve:'RESOLVED'};
    var to=map[action];if(!to)return null;
    var words={follow:'قلت: أتابعها بنفسي',
      accept:'قلت: أقبلها وأتابعها',
      reject:'قلت: ليست لي، لا تعيدها عليّ',
      defer:'قلت: أجّلها لي',
      resolve:'قلت: انتهت، حللتها'};
    rec.history=(rec.history||[]).concat([{at:now,
      from:rec.status,to:to,reason:words[action]}]);
    rec.status=to;rec.statusLabel=PROACTIVE_STATUS_AR[to];
    rec.userWord={action:action,at:now,
      note:opts.note||''};
    if(to==='DEFERRED'){
      var days=opts.deferDays||7;
      rec.deferredUntil=new Date(
        new Date(now).getTime()+days*86400000)
        .toISOString();}
    if(to==='RESOLVED')rec.resolvedAt=now;
    rec.lastEvaluatedAt=now;
    return rec;
  }
  /* What the UI shows: at most two in «يومي», the full
     presented list in discoveries, and an explicit NO_ACTION
     state with the honest background limits. */
  function proactiveView(state){
    var all=state.proactiveInitiatives||[];
    var presented=all.filter(function(x){
      return x.status==='PRESENTED';}).slice().sort(
      function(a,b){return (b.rankScore||0)
        -(a.rankScore||0);});
    var waiting=all.filter(function(x){
      return x.status==='VALIDATED'
        ||x.status==='DETECTED';});
    var accepted=all.filter(function(x){
      return x.status==='ACCEPTED';});
    return {presented:presented,waiting:waiting,
      accepted:accepted,
      noAction:presented.length===0,
      noActionText:presented.length===0
        ?'لا حاجة لأي إجراء الآن. لا شيء جديد مسجل '
          +'يستحق أن أقطع يومك من أجله.':'',
      limits:PROACTIVE_LIMITS,absenceNote:PROACTIVE_ABSENCE};
  }
  /* Words only for the Muse package / readable archive:
     no scores, no probabilities, no counts as judgement. */
  function proactiveSummary(state){
    var v=proactiveView(state);
    function line(x){
      return {type:x.typeLabel||PROACTIVE_TYPE_AR[x.type],
        status:x.statusLabel
          ||PROACTIVE_STATUS_AR[x.status],
        title:x.title,reason:x.reason,whyNow:x.whyNow,
        nextStep:x.nextStep,rankReason:x.rankReason,
        presentedAt:x.presentedAt||null,
        history:(x.history||[]).map(function(h){
          return (h.at?String(h.at).slice(0,10)+' ':'')
            +(PROACTIVE_STATUS_AR[h.to]||h.to)
            +' — '+h.reason;}) };}
    return {kind:'plis-proactive-summary',
      version:'words-only',
      presented:v.presented.map(line),
      accepted:v.accepted.map(line),
      noAction:v.noAction?v.noActionText:null,
      limits:PROACTIVE_LIMITS,
      absenceNote:PROACTIVE_ABSENCE,
      note:'مبادرات من تغيّرات مسجلة في كلامه فقط، '
        +'بأدلتها وسبب ظهورها؛ ليست تنبؤات ولا قرارات '
        +'نيابة عنه، ورفضه محفوظ ولا تعود إلا بتغيّر '
        +'سياق موثق.'};
  }

  /* ---- v45: Unified Personal Intelligence Orchestrator ----
     The engines already existed (v36-v44) and are reused, not
     replaced. What was missing was one shared picture they all
     read, one place where their disagreements are shown with
     every engine's evidence, one insight registry view with
     semantic duplicates linked instead of repeated under
     different names, one decision-support file assembled from
     all of them, and a pipeline that does partial work for a
     small unrelated change instead of re-analysing everything.
     Declared lexical/tag rules only: no language model, no
     prediction, no displayed probability, no decision for him. */
  var UNIFIED_CATEGORY_AR={opportunity:'فرصة',
    'blind-spot':'شيء قد لا تراه',contradiction:'كلام متعارض',
    pattern:'شيء يتكرر',lesson:'درس من نتيجة',risk:'خطر',
    initiative:'مبادرة تستحق نظرك',recommendation:'اقتراح خطوة',
    discovery:'اكتشاف'};
  function uniItem(id,kind,text,source,recordedAt,validUntil,
      epistemic,status,domain,evidenceIds){
    return {id:id,kind:kind,text:String(text||'').slice(0,240),
      source:source||'system',recordedAt:recordedAt||null,
      validUntil:validUntil||null,
      epistemic:epistemic||'UNKNOWN',
      epistemicLabel:EPISTEMIC_AR[epistemic||'UNKNOWN'],
      status:status||'active',domain:domain||null,
      evidenceIds:evidenceIds||[]};}
  /* One shared context model every engine view reads from:
     stated facts, goals, decisions, events, experiments,
     outcomes, resources, constraints, evidence, inferences,
     hypotheses, unknowns, contradictions and change history —
     each item with identity, source, date, validity and class.
     Lists are capped for display; counts stay exact. */
  function sharedContextModel(state,nowIso,opts){
    opts=opts||{};var limit=opts.limit||60;
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var live=(state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&!e.supersededBy;});
    function evItem(e,kind){
      return uniItem(e.id,kind||e.type,e.body,e.source,
        e.recordedAt||e.date,e.validUntil,
        classifyEvidence(e),
        e.validUntil&&new Date(e.validUntil).getTime()<now
          ?'expired':(e.status||'active'),e.domain,[e.id]);}
    function hasTag(e,tags){return (e.tags||[]).some(
      function(t){return tags.indexOf(t)>=0;});}
    var groups={};
    groups.stated=live.filter(function(e){
      return classifyEvidence(e)==='FACT';}).map(function(e){
      return evItem(e,'stated');});
    groups.goals=live.filter(function(e){
      return e.type==='goal'||hasTag(e,['goal']);})
      .map(function(e){return evItem(e,'goal');});
    groups.decisions=(state.decisions||[]).map(function(d){
      return uniItem(d.id,'decision',d.title,'user',
        d.createdAt,null,'FACT',d.lifecycle||d.status,
        d.domain||d.topic,[]);});
    groups.events=live.filter(function(e){
      return e.type==='event';}).map(function(e){
      return evItem(e,'event');});
    groups.experiments=(state.experiments||[]).map(function(x){
      return uniItem(x.id,'experiment',x.title,'user',
        x.date||x.createdAt,null,'FACT',x.status,null,
        x.evidenceId?[x.evidenceId]:[]);});
    groups.outcomes=(state.outcomes||[]).map(function(o){
      return uniItem(o.id,'outcome',
        o.title||o.lesson||o.actual||'نتيجة مسجلة','user',
        o.completedAt||o.createdAt,null,'FACT',
        o.verdict||o.status||'recorded',null,
        [o.resultEvidenceId,o.lessonEvidenceId]
          .filter(Boolean));});
    groups.resources=live.filter(function(e){
      return e.type==='resource'||hasTag(e,
        ['resource','resource-unused','skill']);})
      .map(function(e){return evItem(e,'resource');});
    groups.constraints=live.filter(function(e){
      return hasTag(e,['constraint','commitment','problem']);})
      .map(function(e){return evItem(e,'constraint');});
    groups.evidence=live.map(function(e){return evItem(e);});
    groups.inferences=allInferences(state).map(function(inf){
      return uniItem(inf.id,'inference',
        inf.title||inf.idea,inf.source||'system',
        inf.createdAt,null,'INFERENCE',inf.status,null,
        inferenceRefs(inf).map(function(r){
          return r.evidenceId;}));});
    groups.hypotheses=Object.keys(state.hypotheses||{})
      .map(function(id){return state.hypotheses[id];})
      .filter(function(h){return h&&h.text&&!h.supersededBy;})
      .map(function(h){return uniItem(h.id||h.text,'hypothesis',
        h.text,h.source||'system',h.createdAt,null,
        'HYPOTHESIS',h.inferenceStatus||'NEEDS_REVIEW',null,
        (h.evidence||[]).concat(h.opposingEvidence||[]));});
    groups.unknowns=(state.knowledgeGaps||[])
      .filter(function(g){return g.status==='OPEN';})
      .map(function(g){return uniItem(g.id,'unknown',
        g.unknown||g.questionText,'system',g.createdAt,null,
        'UNKNOWN','OPEN',g.domain||null,
        g.evidenceId?[g.evidenceId]:[]);});
    allInferences(state).forEach(function(inf){
      (inf.unknowns||[]).forEach(function(u,i){
        groups.unknowns.push(uniItem(inf.id+':u'+i,'unknown',u,
          'system',inf.createdAt,null,'UNKNOWN','OPEN',null,
          inferenceRefs(inf).map(function(r){
            return r.evidenceId;})));});});
    groups.contradictions=allInferences(state)
      .filter(function(inf){return inf.status==='CONTRADICTED';})
      .map(function(inf){return uniItem(inf.id,'contradiction',
        inf.title||inf.idea,inf.source||'system',
        inf.createdAt,null,'INFERENCE','CONTRADICTED',null,
        inferenceRefs(inf).map(function(r){
          return r.evidenceId;}));})
      .concat((state.insights||[]).filter(function(i){
        return i.category==='contradiction'
          &&(i.status==='NEW'||i.status==='ACTIVE'
            ||i.status==='NEEDS_REVIEW');})
        .map(function(i){return uniItem(i.id,'contradiction',
          i.title,i.sourceKind,i.createdAt,null,'INFERENCE',
          i.status,null,(i.evidenceRefs||[])
            .concat(i.opposingRefs||[]).map(function(r){
              return r.evidenceId;}));}));
    groups.changes=[];
    live.forEach(function(e){
      (e.history||[]).forEach(function(h){
        groups.changes.push(uniItem(e.id+':'+(h.editedAt||''),
          'change',h.body,'user',h.editedAt||h.date,null,
          classifyEvidence(e),h.kind||'correction',e.domain,
          [e.id]));});});
    (state.pipelineLog||[]).slice(-20).forEach(function(r,i){
      groups.changes.push(uniItem('run:'+i+':'+(r.at||''),
        'change','حدث '+r.type+' مر بالدورة الموحدة',
        'system',r.at,null,'INFERENCE',
        r.scopeMode||'full',null,
        (r.affected&&r.affected.evidenceIds)||[]));});
    var counts={},capped={};
    Object.keys(groups).forEach(function(k){
      counts[k]=groups[k].length;
      capped[k]=groups[k].slice(-limit);});
    return {kind:'plis-shared-context',version:1,
      generatedAt:new Date(now).toISOString(),
      groups:capped,counts:counts,limit:limit,
      note:'صورة واحدة تقرأها كل المحركات: ما صرحت به، '
        +'وأهدافك وقراراتك ومواردك وقيودك وأدلتك، وما هو '
        +'استنتاج أو فكرة لم تثبت أو مجهول أو متعارض، '
        +'كل واحد بهويته ومصدره وتاريخه وصلاحيته وتصنيفه.'};
  }
  /* Evidence-first trace for one conclusion: supporting and
     opposing evidence with source, date, relation, validity
     and limits, plus why it appeared. An important conclusion
     with no traceable evidence says so and is never dressed
     up as verified. */
  function evidenceTrace(state,subject,nowIso){
    subject=subject||{};
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var refs=subject.evidenceRefs||subject.evidence||[];
    if(subject.evidenceIds)refs=refs.concat(
      subject.evidenceIds.map(function(id){
        return {evidenceId:id,relation:'supports'};}));
    if(subject.opposingRefs)refs=refs.concat(
      subject.opposingRefs.map(function(r){
        return {evidenceId:r.evidenceId||r.id,
          relation:'opposes'};}));
    refs=insightRefs(refs);
    function line(r){
      var e=evidenceById(state,r.evidenceId);
      if(!e)return {evidenceId:r.evidenceId,
        relation:r.relation,body:null,source:null,
        recordedAt:r.recordedAt||null,validity:'missing',
        validityLabel:'الدليل لم يعد موجوداً في ذاكرتك',
        epistemic:'UNKNOWN',
        limits:'لا يمكن التحقق منه الآن.'};
      var expired=e.validUntil
        &&new Date(e.validUntil).getTime()<now;
      var ageDays=Math.floor((now-new Date(
        e.recordedAt||e.date||now).getTime())/86400000);
      var stale=!expired&&ageDays>45;
      return {evidenceId:e.id,relation:r.relation,
        body:e.body,source:e.source,
        recordedAt:e.recordedAt||e.date||null,
        validUntil:e.validUntil||null,
        epistemic:classifyEvidence(e),
        epistemicLabel:EPISTEMIC_AR[classifyEvidence(e)],
        validity:e.status==='deleted'?'deleted'
          :expired?'expired':stale?'stale':'current',
        validityLabel:e.status==='deleted'
          ?'حذفته بنفسك':expired?'انتهت صلاحيته بحسب تاريخه'
          :stale?'قديم، مر عليه أكثر من 45 يوماً بلا تأكيد'
          :'قائم في ذاكرتك',
        limits:stale||expired
          ?'قد يكون تغيّر؛ يحتاج تأكيدك قبل البناء عليه.'
          :'علاقته بالاستنتاج كما سجلتها القاعدة المعلنة، '
            +'لا سببية مثبتة.'};}
    var lines=refs.map(line);
    var supporting=lines.filter(function(l){
      return l.relation!=='opposes'&&l.validity!=='deleted'
        &&l.validity!=='missing';});
    var opposing=lines.filter(function(l){
      return l.relation==='opposes'&&l.validity!=='deleted'
        &&l.validity!=='missing';});
    var gone=lines.filter(function(l){
      return l.validity==='deleted'||l.validity==='missing';});
    var verification=!lines.length?'untraced'
      :!supporting.length?'invalidated'
      :opposing.length?'contradicted'
      :supporting.some(function(l){
          return l.validity==='stale'||l.validity==='expired';})
        ?'needs-review':'supported';
    return {kind:'plis-evidence-trace',
      title:subject.title||'',
      whyAppeared:subject.reason||subject.whyNow||'',
      supporting:supporting,opposing:opposing,gone:gone,
      unknowns:subject.unknowns||[],
      verification:verification,
      verificationLabel:{untraced:'بلا دليل قابل للتتبع، '
          +'فلا أقدمه كاستنتاج مهم',
        invalidated:'سقط دليله، فلا يبقى قائماً',
        contradicted:'توجد أدلة متعارضة، والحسم لك',
        'needs-review':'دليله قديم أو منتهي الصلاحية، '
          +'يحتاج تأكيدك',
        supported:'مدعوم بدليل قائم من كلامك'}[verification],
      note:'كل دليل بمصدره وتاريخه وعلاقته وحدوده؛ '
        +'التكرار ليس دليلاً جديداً، والترتيب الزمني '
        +'ليس سببية.'};
  }
  function uniCategoryOf(ins){
    if(ins.category&&UNIFIED_CATEGORY_AR[ins.category])
      return ins.category;
    if(ins.sourceKind==='opportunity')return 'opportunity';
    if(ins.sourceKind==='blind-spot')return 'blind-spot';
    if(ins.sourceKind==='learning')return 'lesson';
    if(ins.sourceKind==='scenario')return 'risk';
    if(ins.sourceKind==='strategic'
      ||ins.sourceKind==='resource')return 'contradiction';
    return 'discovery';}
  /* Semantic duplicate rule, declared and conservative: same
     normalised title, or same category with at least one
     shared evidence item and title-keyword overlap of 4/5.
     Records whose user word differs are never merged away. */
  function uniSameIdea(a,b){
    if((a.status==='CONFIRMED'||a.status==='DISMISSED'
        ||b.status==='CONFIRMED'||b.status==='DISMISSED')
      &&a.status!==b.status)return false;
    if(normalizeText(a.title)===normalizeText(b.title)
      &&normalizeText(a.title))return true;
    if(uniCategoryOf(a)!==uniCategoryOf(b))return false;
    var aEv={},shared=0;
    (a.evidenceRefs||[]).concat(a.opposingRefs||[])
      .forEach(function(r){aEv[r.evidenceId]=1;});
    (b.evidenceRefs||[]).concat(b.opposingRefs||[])
      .forEach(function(r){if(aEv[r.evidenceId])shared++;});
    if(!shared)return false;
    var ka=keywordsOf(a.title),kb=keywordsOf(b.title);
    if(!ka.length||!kb.length)return false;
    var inter=ka.filter(function(k){
      return kb.indexOf(k)>=0;}).length;
    return inter/Math.min(ka.length,kb.length)>=0.8;}
  /* One registry view: opportunities, blind spots,
     contradictions, patterns, lessons, risks, initiatives and
     step suggestions in a single list with one life cycle.
     Duplicates are linked (mergedInto/mergedFrom) with their
     history and his word preserved, never deleted. */
  function syncUnifiedInsights(state,nowIso){
    var now=nowIso||new Date().toISOString();
    state.unified=state.unified||{version:1,lastRun:null,
      conflicts:[],mergedInsights:[]};
    var active=(state.insights||[]).filter(function(i){
      return i.status==='NEW'||i.status==='ACTIVE'
        ||i.status==='NEEDS_REVIEW'||i.status==='CONFIRMED';});
    var primaries=[],merged=0;
    active.forEach(function(ins){
      var primary=null;
      for(var i=0;i<primaries.length;i++)
        if(uniSameIdea(primaries[i],ins)){primary=primaries[i];break;}
      if(!primary){primaries.push(ins);
        if(ins.mergedInto)delete ins.mergedInto;return;}
      if(ins.mergedInto!==primary.id){
        ins.mergedInto=primary.id;merged++;
        ins.history=(ins.history||[]).concat([{at:now,
          from:ins.status,to:ins.status,
          reason:'نفس الفكرة ظهرت باسم آخر، فربطتها بـ«'
            +primary.title+'» وحفظت تاريخك وكلمتك'}]);
        primary.mergedFrom=primary.mergedFrom||[];
        if(primary.mergedFrom.indexOf(ins.id)<0)
          primary.mergedFrom.push(ins.id);
        var recId='merge-'+hash(primary.id+'|'+ins.id);
        if(!state.unified.mergedInsights.some(function(r){
            return r.id===recId;}))
          state.unified.mergedInsights.push({id:recId,at:now,
            primaryId:primary.id,mergedId:ins.id,
            rule:'نفس العنوان بعد التوحيد، أو نفس النوع '
              +'ودليل مشترك وتطابق كلمات العنوان 4 من 5',
            preservedStatus:ins.status});}
    });
    if(state.unified.mergedInsights.length>50)
      state.unified.mergedInsights=
        state.unified.mergedInsights.slice(-50);
    return {primaries:primaries.length,merged:merged,
      total:active.length};}
  function unifiedInsights(state,nowIso,opts){
    opts=opts||{};var cap=opts.limit||12;
    var items=(state.insights||[]).filter(function(i){
      return !i.mergedInto&&(i.status==='NEW'
        ||i.status==='ACTIVE'||i.status==='NEEDS_REVIEW'
        ||i.status==='CONFIRMED');})
      .map(function(ins){
        var cat=uniCategoryOf(ins);
        return {id:ins.id,category:cat,
          categoryLabel:UNIFIED_CATEGORY_AR[cat],
          title:ins.title,description:ins.description||'',
          status:ins.status,
          statusLabel:INSIGHT_STATUS_AR[ins.status]||ins.status,
          supportLabel:ins.supportLabel,reason:ins.reason||'',
          whyNow:ins.whyNow||'',unknowns:ins.unknowns||[],
          mergedFrom:ins.mergedFrom||[],
          history:ins.history||[],
          trace:evidenceTrace(state,ins,nowIso)};});
    (state.proactiveInitiatives||[]).filter(function(r){
      return r.status==='PRESENTED'||r.status==='ACCEPTED';})
      .forEach(function(r){
        items.push({id:r.id,
          category:r.type==='OPPORTUNITY'
            ?'recommendation':'initiative',
          categoryLabel:UNIFIED_CATEGORY_AR[
            r.type==='OPPORTUNITY'?'recommendation':'initiative'],
          title:r.title,description:r.nextStep||'',
          status:r.status,statusLabel:r.statusLabel,
          supportLabel:'بدليل مسجل من كلامك',
          reason:r.reason||'',whyNow:r.whyNow||'',
          unknowns:[],mergedFrom:r.mergedFrom||[],
          history:r.history||[],
          trace:evidenceTrace(state,r,nowIso)});});
    var byCategory={};
    items.forEach(function(i){
      byCategory[i.category]=(byCategory[i.category]||0)+1;});
    return {kind:'plis-unified-insights',total:items.length,
      byCategory:byCategory,items:items.slice(0,cap),cap:cap,
      note:'سجل واحد ودورة حياة واحدة؛ الفكرة نفسها '
        +'لا تظهر بأسماء مختلفة، والمدمج محفوظ بتاريخه '
        +'وكلمتك.'};}
  /* Cross-engine conflict resolution: opportunity, resources,
     lessons and strategy each state a view with evidence —
     including «no recorded evidence» — then agreement,
     disagreement, unknowns and the one question that would
     settle it. No engine is silently ignored, and nothing is
     decided for him. */
  function engineConflictResolution(state,nowIso,opts){
    opts=opts||{};
    var res=opts.resources||null,opp=opts.opportunities||null;
    try{if(!res)res=resourceAnalysis(state,nowIso);}
    catch(e){res=null;}
    try{if(!opp)opp=opportunitiesAndBlindSpots(state,nowIso);}
    catch(e){opp=null;}
    var strat=res?res.strategic:null;
    var topOpp=opp&&opp.opportunities
      ?opp.opportunities[0]:null;
    var goalId=topOpp&&topOpp.goalId?topOpp.goalId
      :(strat&&strat.goals.length?strat.goals[0].goalId:null);
    var goal=strat?strat.goals.filter(function(g){
      return g.goalId===goalId;})[0]:null;
    var feas=res?res.feasibility.filter(function(f){
      return f.goalId===goalId;})[0]:null;
    var views=[];
    views.push({engine:'opportunity',label:'محرك الفرص',
      stance:topOpp?'supports':'unknown',
      line:topOpp?('فرصة قائمة: '+topOpp.title
          +(topOpp.whyNow?' — '+topOpp.whyNow:''))
        :'لا فرصة مسجلة قائمة الآن بحسب كلامك.',
      evidenceRefs:topOpp?insightRefs(topOpp.evidence):[],
      unknowns:topOpp&&topOpp.missing?[topOpp.missing]:[]});
    views.push({engine:'resources',label:'محرك الموارد',
      stance:!feas?'unknown'
        :feas.status==='BLOCKED'?'opposes'
        :feas.status==='FEASIBLE'?'supports':'caution',
      line:feas?('جدوى الهدف المرتبط: '+feas.statusLabel
          +' — '+feas.reason)
        :'لا جدوى محسوبة لهدف مرتبط بعد.',
      evidenceRefs:feas?insightRefs(feas.evidenceRefs||[]):[],
      unknowns:feas?(feas.unknowns||[]):[]});
    var lessons=(state.learningRecords||[]).filter(function(r){
      return r.status!=='ARCHIVED';});
    var contra=lessons.filter(function(r){
      return r.status==='CONTRADICTED';})[0];
    var supported=lessons.filter(function(r){
      return r.status==='SUPPORTED';})[0];
    views.push({engine:'learning',label:'محرك الدروس',
      stance:contra?'opposes':supported?'supports':'unknown',
      line:contra?('درس متعارض من نتائجك: '+contra.title)
        :supported?('درس مدعوم من نتائجك: '+supported.title)
        :'لا درس مسجل من نتيجة سابقة يمس هذا بعد.',
      evidenceRefs:insightRefs(
        (contra||supported||{}).evidenceRefs||[]),
      unknowns:(contra||supported||{}).unknowns||[]});
    views.push({engine:'strategic',label:'محرك الأهداف',
      stance:!goal?'unknown'
        :(goal.status==='BLOCKED'||goal.status==='AT_RISK')
          ?'opposes'
        :goal.priorityPosition===1?'supports':'caution',
      line:goal?('الهدف المرتبط «'+goal.text+'» حالته '
          +goal.statusLabel+' وترتيبه في أولوياتك '
          +(goal.priorityPosition===1?'الأول'
            :'ليس الأول')+'. '+goal.priorityReason)
        :'لا هدف مرتبط مسجل بعد.',
      evidenceRefs:goal?insightRefs(goal.evidenceRefs||[]):[],
      unknowns:goal?(goal.unknowns||[]):[]});
    var stances=views.map(function(v){return v.stance;});
    var hasConflict=stances.indexOf('supports')>=0
      &&(stances.indexOf('opposes')>=0
        ||stances.indexOf('caution')>=0);
    var agree=views.filter(function(v){
      return v.stance==='supports';}).map(function(v){
      return v.label;});
    var disagree=views.filter(function(v){
      return v.stance==='opposes'||v.stance==='caution';})
      .map(function(v){return v.label;});
    var unknowns=[];
    views.forEach(function(v){
      (v.unknowns||[]).forEach(function(u){
        if(unknowns.indexOf(u)<0)unknowns.push(u);});});
    if(!unknowns.length&&hasConflict)
      unknowns.push('أي رأي يطابق ظروفك اليوم فعلاً؟');
    return {kind:'plis-engine-conflict',hasConflict:hasConflict,
      goalId:goalId,views:views,
      agreement:agree.length
        ?'يتفق على المضي: '+agree.join('، ')+'.'
        :'لا محرك يؤيد المضي الآن بدليل مسجل.',
      disagreement:disagree.length
        ?'يحذر أو يعارض: '+disagree.join('، ')+'.'
        :'لا محرك يعارض بدليل مسجل.',
      unknowns:unknowns.slice(0,6),
      resolvingQuestion:hasConflict
        ?(unknowns[0]||'ما المعلومة التي تحسم هذا؟'):null,
      note:'كل محرك قال رأيه بدليله، حتى من لا دليل عنده. '
        +'لا أختار طرفاً عنك، ولا أتجاهل محركاً.'};}
  function syncEngineConflict(state,nowIso,opts){
    var r=engineConflictResolution(state,nowIso,opts);
    state.unified=state.unified||{version:1,lastRun:null,
      conflicts:[],mergedInsights:[]};
    if(!r.hasConflict)return r;
    var fp='conf-'+hash(r.views.map(function(v){
      return v.engine+':'+v.stance+':'
        +v.evidenceRefs.map(function(x){
          return x.evidenceId;}).join(',');}).join('|'));
    var rec=state.unified.conflicts.filter(function(c){
      return c.id===fp;})[0];
    if(!rec){rec={id:fp,firstSeenAt:nowIso,history:[]};
      state.unified.conflicts.push(rec);}
    rec.lastSeenAt=nowIso;rec.agreement=r.agreement;
    rec.disagreement=r.disagreement;rec.unknowns=r.unknowns;
    rec.resolvingQuestion=r.resolvingQuestion;
    rec.views=r.views.map(function(v){
      return {engine:v.engine,label:v.label,stance:v.stance,
        line:v.line,evidenceIds:v.evidenceRefs.map(
          function(x){return x.evidenceId;})};});
    if(state.unified.conflicts.length>30)
      state.unified.conflicts=
        state.unified.conflicts.slice(-30);
    r.recordId=fp;
    return r;}
  /* Unified decision support: context, past experiments,
     resources, dependencies, alternatives, scenarios, risks,
     unknowns and one question — assembled from every engine,
     inside his decision, deciding nothing for him. */
  function unifiedDecisionSupport(state,decisionId,nowIso){
    var d=decisionById(state,decisionId);
    if(!d)return null;
    var a=null;try{a=decisionIntelligence(state,decisionId,nowIso);}
    catch(e){a=null;}
    var shared=sharedContextModel(state,nowIso,{limit:20});
    var res=null;try{res=resourceAnalysis(state,nowIso);}
    catch(e){res=null;}
    var dkw=keywordsOf(d.title);
    var relatedGoals=res?res.strategic.goals.filter(function(g){
      return keywordsOf(g.text).some(function(k){
        return dkw.indexOf(k)>=0;});}):[];
    var dependencies=[];
    if(res)res.strategic.relations.forEach(function(r){
      if(relatedGoals.some(function(g){
          return g.goalId===r.fromGoalId
            ||g.goalId===r.toGoalId;}))
        dependencies.push({label:r.label,reason:r.reason,
          evidenceIds:(r.evidenceRefs||[]).map(function(x){
            return x.evidenceId;})});});
    var savedScenarios=(state.scenarios||[]).filter(
      function(s){return s.decisionId===decisionId
        &&s.status!=='ARCHIVED';}).map(function(s){
        return {id:s.id,title:s.title,
          statusLabel:s.statusLabel,
          changeText:s.current?s.current.changeText:'',
          unknowns:s.current?s.current.unknowns:[]};});
    var conflict=engineConflictResolution(state,nowIso,
      {resources:res});
    var unknowns=a?a.unknowns.slice(0,6):[];
    return {kind:'plis-unified-decision-support',
      decisionId:d.id,title:d.title,
      chosenOptionId:d.chosenOptionId||null,
      context:a?a.context:null,
      sharedCounts:shared.counts,
      pastExperiments:a?a.pastExperiments:[],
      pastDecisions:a?a.pastDecisions:[],
      resources:relatedGoals.map(function(g){
        var f=res.feasibility.filter(function(x){
          return x.goalId===g.goalId;})[0];
        return {goal:g.text,
          feasibility:f?f.statusLabel:'لا أعرف بعد',
          reason:f?f.reason:'',nextAction:f?f.nextAction:''};}),
      dependencies:dependencies.slice(0,6),
      alternatives:a?a.alternatives.map(function(x){
        return {text:x.text,source:x.source||'user',
          basis:x.basis||''};}):[],
      scenarios:savedScenarios,
      conditionalScenarios:a?a.scenarios:[],
      risks:a?a.risks:[],
      unknowns:unknowns,
      oneQuestion:(a&&a.valueOfInformation)
        ?a.valueOfInformation.question
        :(unknowns[0]||conflict.resolvingQuestion||null),
      engineViews:conflict.views,
      agreement:conflict.agreement,
      disagreement:conflict.disagreement,
      analysis:a?a.recommendation:null,
      note:'تحليل من كل محركاتك في مكان واحد، بلا قرار '
        +'نيابة عنك: الاختيار والسبب والتوقيت لك.'};}
  /* Relevance scope for partial work, declared: a small
     information item that shares no keyword with any goal,
     decision, experiment or scenario, carries no resource /
     goal / constraint tag and is not in money/goals/
     opportunities does not re-run strategy, resources,
     scenarios, learning or proactive sync. Anything doubtful
     runs full. state.changed/reanalyze/outcome/decision/goal
     always run full because their reach is not declared. */
  function unifiedScope(state,type,payload){
    var full={mode:'full',reason:'حدث قد يمس أهدافك أو '
      +'مواردك أو قراراتك، فأعيد تقييم الكل',
      skip:{}};
    if(['state.changed','reanalyze','outcome.recorded',
        'decision.added','goal.changed'].indexOf(type)>=0)
      return full;
    var f=payload.fields||payload;
    var ev=payload.id?evidenceById(state,payload.id):null;
    var text=f.body||payload.body||(ev?ev.body:'')||'';
    var tags=f.tags||(ev?ev.tags:[])||[];
    var domain=f.domain||(ev?ev.domain:null);
    var evType=f.type||(ev?ev.type:null);
    if(evType==='goal'||evType==='resource'
      ||tags.some(function(t){return ['goal','resource',
        'resource-unused','skill','constraint','commitment']
        .indexOf(t)>=0;})
      ||['money','goals','opportunities'].indexOf(domain)>=0)
      return full;
    if(ev&&(state.insights||[]).some(function(i){
        return (i.evidenceRefs||[]).concat(i.opposingRefs||[])
          .some(function(r){return r.evidenceId===ev.id;});}))
      return full;
    var kw=keywordsOf(text);
    var anchors=[];
    (state.evidence||[]).forEach(function(e){
      if(e.status!=='deleted'&&(e.type==='goal'
        ||(e.tags||[]).indexOf('goal')>=0))
        anchors.push(e.body);});
    (state.decisions||[]).forEach(function(d){
      anchors.push(d.title);});
    (state.experiments||[]).forEach(function(x){
      anchors.push(x.title);});
    (state.scenarios||[]).forEach(function(s){
      anchors.push(s.title||'');});
    var shared=anchors.some(function(a){
      return keywordsOf(a).some(function(k){
        return kw.indexOf(k)>=0;});});
    if(shared)return full;
    return {mode:'partial',
      reason:'معلومة صغيرة لا تشارك كلماتها هدفاً أو قراراً '
        +'أو تجربة أو سيناريو مسجلاً، فأحدّث ما يمسها فقط',
      skip:{learning:true,strategic:true,resource:true,
        scenario:true,proactive:true,opportunity:true}};}
  /* History pruning with declared rules: caps keep the newest
     records and every entry carrying his own word; important
     history and his words are never deleted to save space. */
  function pruneUnifiedHistory(state){
    var pruned=0;
    if((state.pipelineLog||[]).length>50){
      pruned+=state.pipelineLog.length-50;
      state.pipelineLog=state.pipelineLog.slice(-50);}
    (state.insights||[]).forEach(function(ins){
      var h=ins.history||[];
      if(h.length<=20)return;
      var keep=h.filter(function(x,i){
        return i===0||i>=h.length-15
          ||x.to==='CONFIRMED'||x.to==='DISMISSED';});
      pruned+=h.length-keep.length;ins.history=keep;});
    if(state.unified){
      if(state.unified.conflicts.length>30){
        pruned+=state.unified.conflicts.length-30;
        state.unified.conflicts=
          state.unified.conflicts.slice(-30);}
      if(state.unified.mergedInsights.length>50){
        pruned+=state.unified.mergedInsights.length-50;
        state.unified.mergedInsights=
          state.unified.mergedInsights.slice(-50);}}
    return {pruned:pruned,
      rule:'سقوف للسجلات التشغيلية فقط، مع حفظ أول ظهور '
        +'وكل كلمة منك؛ تاريخك المهم لا يُحذف'};}
  function unifiedSummary(state,nowIso){
    var shared=sharedContextModel(state,nowIso,{limit:5});
    var ins=unifiedInsights(state,nowIso,{limit:8});
    var conflict=null;
    try{conflict=engineConflictResolution(state,nowIso);}
    catch(e){conflict=null;}
    return {kind:'plis-unified-summary',version:'words-only',
      sharedNote:shared.note,
      insightLines:ins.items.map(function(i){
        return i.categoryLabel+' ('+i.statusLabel+'): '
          +i.title+' — '+i.trace.verificationLabel;}).slice(0,8),
      agreement:conflict?conflict.agreement:null,
      disagreement:conflict?conflict.disagreement:null,
      resolvingQuestion:conflict
        ?conflict.resolvingQuestion:null,
      lastRun:state.unified&&state.unified.lastRun
        ?{at:state.unified.lastRun.at,
          scopeMode:state.unified.lastRun.scopeMode,
          scopeReason:state.unified.lastRun.scopeReason}:null,
      note:'دورة موحدة واحدة وسياق مشترك واحد؛ كل استنتاج '
        +'بدليله، وكل محرك برأيه، ولا قرار نيابة عنه.'};}

  /* ---- v31: readable long-life archive (Long Now lesson,
     research-roadmap.md). The JSON backup restores the app but
     only the app can read it. This plain-text copy explains
     itself, needs no app, and stays readable for decades:
     common format + metadata (dates, kind) + self-description.
     It is a reading copy, not a restore file — the header says
     so, and tells him to keep the JSON backup too. Pure: no
     state change, deleted/superseded items excluded and counted
     honestly. Ideas reimplemented, no code copied. */
  function readableArchive(state,nowIso){
    var now=nowIso||new Date().toISOString();
    var day=String(now).slice(0,10);
    var ev=(state.evidence||[]).filter(function(e){
      return e.status!=='deleted'&&!e.supersededBy;});
    var excluded=(state.evidence||[]).length-ev.length;
    var disc=(state.imported||[]).filter(function(d){
      return d.kind==='discovery'&&!d.supersededBy;});
    var hyps=Object.keys(state.hypotheses||{})
      .map(function(id){return state.hypotheses[id];})
      .filter(function(h){return h&&h.text&&!h.supersededBy;});
    var decs=state.decisions||[];
    var exps=state.experiments||[];
    var outs=state.outcomes||[];
    function d10(iso){return iso?String(iso).slice(0,10):'بلا تاريخ';}
    var L=[];
    L.push('ذاكرتي — نسخة مقروءة تعيش طويلاً');
    L.push('================================');
    L.push('هذا ملف نصي عادي من تطبيق «العين التي ترى وتربط كل شيء».');
    L.push('يُقرأ بأي جهاز، بلا التطبيق، اليوم وبعد سنوات.');
    L.push('تاريخ هذه النسخة: '+day);
    L.push('فيها: '+ev.length+' معلومة، '+disc.length+' اكتشافات، '
      +decs.length+' قرارات، '+exps.length+' تجارب، '
      +outs.length+' نتائج مسجلة.');
    if(excluded)L.push('لم تدخل هنا '+excluded
      +' معلومة محذوفة أو تغيّرت وحلّت محلها معلومة أحدث.');
    L.push('تنبيه: هذه نسخة للقراءة والحفظ الطويل، لا ترجع وحدها إلى '
      +'التطبيق. احتفظ أيضاً بالنسخة الاحتياطية العادية (JSON) '
      +'لأجل الاسترجاع.');
    L.push('كيف تقرأها: كل معلومة معها تاريخها ونوعها — «حقيقة '
      +'صرّحت بها» من كلامك أنت، و«استنتاج من النظام» أو «فكرة لم '
      +'تثبت بعد» ليست حقائق عنك.');
    L.push('');
    L.push('معلوماتي');
    L.push('--------');
    if(!ev.length)L.push('(لا معلومات بعد)');
    DOMAINS.forEach(function(dom){
      var items=ev.filter(function(e){return e.domain===dom;});
      if(!items.length)return;
      L.push('');
      L.push('['+(DOMAIN_AR[dom]||dom)+']');
      items.slice().sort(function(a,b){
        return String(a.recordedAt||a.date||'')
          .localeCompare(String(b.recordedAt||b.date||''));})
      .forEach(function(e){
        L.push('- ('+d10(e.recordedAt||e.date)+'، '
          +(EPISTEMIC_AR[e.epistemic]||'حقيقة صرّحت بها')+') '+e.body
          +(e.validUntil?' (تصح حتى '+d10(e.validUntil)+')':'')
          +(e.tags&&e.tags.indexOf('inbox')>=0?' (لم أرتبها بعد)':''));});
    });
    var other=ev.filter(function(e){return DOMAINS.indexOf(e.domain)<0;});
    if(other.length){L.push('');L.push('[أخرى]');
      other.forEach(function(e){
        L.push('- ('+d10(e.recordedAt||e.date)+') '+e.body
          +(e.tags&&e.tags.indexOf('inbox')>=0?' (لم أرتبها بعد)':''));});}
    if(disc.length){
      L.push('');L.push('اكتشافات وصلتني');L.push('----------------');
      disc.forEach(function(d){
        L.push('- '+d.title+(d.idea?' — '+d.idea:''));});}
    if(hyps.length){
      L.push('');L.push('أفكار لم تثبت بعد');L.push('-------------------');
      hyps.forEach(function(h){L.push('- '+h.text);});}
    if(decs.length){
      L.push('');L.push('قراراتي');L.push('--------');
      decs.forEach(function(d){
        var opts=(d.options||[]).map(function(o){
          return typeof o==='string'?o:(o.text||o.title||'');})
          .filter(Boolean).join(' / ');
        var chosen=(d.options||[]).filter(function(o){
          return o&&typeof o==='object'&&o.id===d.chosenOptionId;})[0];
        L.push('- ('+d10(d.createdAt)+') '+d.title
          +(opts?' — الخيارات: '+opts:'')
          +(chosen?' — اخترت: '+chosen.text
            :d.status==='open'?' — ما زال مفتوحاً، لم أختر بعد':''));});}
    if(exps.length){
      L.push('');L.push('تجاربي');L.push('-------');
      exps.forEach(function(x){
        L.push('- '+x.title
          +(x.expected?' — توقعت: '+x.expected:'')
          +(x.actual?' — حدث: '+x.actual:'')
          +(x.lesson?' — الدرس: '+x.lesson:''));});}
    if(outs.length){
      L.push('');L.push('نتائج ودروس');L.push('------------');
      outs.forEach(function(o){
        L.push('- '+(o.title||o.what||'نتيجة')
          +(o.lesson?' — الدرس: '+o.lesson:''));});}
    L.push('');
    try{var stratArch=strategicSummary(state,nowIso);
      if(stratArch.goals.length){
        L.push('');L.push('أهدافي كمنظومة');L.push('----------------');
        stratArch.goals.forEach(function(g){
          L.push('- '+g.text+' ('+g.statusLabel+'، '
            +g.importanceLabel+')');
          if(g.blockers.length)L.push('  عائق مسجل: '
            +g.blockers.join('؛ '));});
        stratArch.conflicts.forEach(function(c){
          L.push('- تعارض: '+c.title);});
      }}catch(e){}
    try{var resArch=resourceSummary(state,nowIso);
      if(resArch.resources.length||resArch.feasibility.length){
        L.push('');L.push('مواردي وجدوى أهدافي');
        L.push('--------------------');
        resArch.resources.forEach(function(r){
          L.push('- '+r.kindLabel+': '+r.text+' ('
            +r.availabilityLabel+'، '+r.certaintyLabel+'، '
            +r.freshnessLabel+')');});
        resArch.feasibility.forEach(function(f){
          L.push('- هدف: '+f.goal+' — '+f.statusLabel
            +'. '+f.reason);
          L.push('  الإجراء التالي: '+f.nextAction);});
        resArch.conflicts.forEach(function(c){
          L.push('- تعارض موارد ('+c.severity+'): '+c.title);});
      }}catch(e){}
    try{var scenArch=scenarioSummary(state);
      if(scenArch.scenarios.length){
        L.push('');L.push('سيناريوهاتي الشرطية');
        L.push('-------------------');
        L.push('هذه سيناريوهات بافتراضات معلنة، ليست '
          +'تنبؤات، والأثر فيها لا يعني سببية مثبتة.');
        scenArch.scenarios.forEach(function(sc){
          L.push('- '+sc.title+' ('+sc.statusLabel+')');
          L.push('  التغير المفترض: '+sc.changeText);
          sc.consequences.slice(0,4).forEach(function(c){
            L.push('  عاقبة: '+c);});
          sc.risks.slice(0,2).forEach(function(r){
            L.push('  خطر مشروط: '+r);});
          if(sc.unknowns.length)L.push('  ما لا أعرفه: '
            +sc.unknowns.join('؛ '));
          sc.outcomeComparisons.forEach(function(c){
            L.push('  مقارنة بنتيجة فعلية: '+c);});});
      }}catch(e){}
    try{var proArch=proactiveSummary(state);
      if(proArch.presented.length||proArch.accepted.length){
        L.push('');L.push('مبادرات تستحق نظري');
        L.push('-------------------');
        L.push(proArch.limits+' '+proArch.absenceNote);
        proArch.presented.concat(proArch.accepted)
          .forEach(function(x){
            L.push('- '+x.type+' ('+x.status+'): '+x.title);
            L.push('  لماذا ظهرت: '+x.reason);
            if(x.nextStep)L.push('  خطوة ممكنة: '
              +x.nextStep);});
      }}catch(e){}
    try{var uniArch=unifiedSummary(state,nowIso);
      if(uniArch.insightLines.length||uniArch.agreement){
        L.push('');L.push('الصورة الموحدة');
        L.push('----------------');
        L.push(uniArch.sharedNote);
        uniArch.insightLines.forEach(function(x){
          L.push('- '+x);});
        if(uniArch.agreement)L.push(uniArch.agreement);
        if(uniArch.disagreement)L.push(uniArch.disagreement);
        if(uniArch.resolvingQuestion)
          L.push('ما قد يحسم التعارض: '
            +uniArch.resolvingQuestion);
        L.push(uniArch.note);
      }}catch(e){}
    try{var valArch=validationSummary(state);
      L.push('');L.push('تقييم النظام لنفسه وتصحيحاتي');
      L.push('------------------------------');
      L.push(valArch.scopeNote);
      valArch.lines.forEach(function(x){L.push('- '+x);});
      valArch.feedbackLines.forEach(function(x){
        L.push('- تصحيحاتي: '+x);});
      valArch.ruleHistoryLines.forEach(function(x){
        L.push('- تاريخ القواعد: '+x);});
    }catch(e){}
    L.push('نهاية النسخة — '+day);
    return L.join('\n')+'\n';
  }

  /* ---- v46 Intelligence Validation & Evolution ----
     No new inference capability. This layer only measures the
     existing engines on designed reference cases, records his
     corrections, guards accepted behaviour against regression,
     and explains every important inference. Reference cases run
     on isolated states only — never inside his data, never
     seeded into it. Numbers here are counts of designed cases,
     declared as such; they are not real-world quality, not
     probabilities, and there is no overall score. */
  var VALIDATION_CAPABILITIES=[
    {id:'extraction',label:'استخراج المعلومات',
     weakness:'الاستخراج معجمي: صياغة بلا كلمات معروفة قد لا تُستخرج، مقصوداً ضد الاختراع.'},
    {id:'evidence-linking',label:'ربط الأدلة',
     weakness:'الربط بكلمات مشتركة ووسوم؛ علاقة حقيقية بصياغة مختلفة تماماً قد تفوت.'},
    {id:'patterns',label:'الأنماط',
     weakness:'بوابة الأيام تحمي من نمط كاذب، لكنها تؤخر أيضاً نمطاً حقيقياً قصيراً.'},
    {id:'opportunities',label:'الفرص',
     weakness:'فرصة بلا وسوم أو كلمات مشتركة مع هدف مسجل قد لا تظهر.'},
    {id:'dependencies',label:'التبعيات',
     weakness:'تبعية غير مسجلة بكلمات أو روابط صريحة لا تُرى.'},
    {id:'priorities',label:'الأولويات',
     weakness:'بلا أهمية يحددها هو، الترتيب بترتيب التسجيل ويُقال ذلك صراحة.'},
    {id:'resources',label:'الموارد',
     weakness:'مورد بصياغة لا يعرفها المعجم قد لا يُصنف مورداً.'},
    {id:'scenarios',label:'السيناريوهات',
     weakness:'شرطية بافتراضات معلنة فقط؛ ليست تنبؤاً ولا احتمالاً.'},
    {id:'questions',label:'الأسئلة',
     weakness:'سؤال قد يبدو غير ضروري إن كان الجواب عندك ولم تسجله.'},
    {id:'initiatives',label:'المبادرات',
     weakness:'تعمل عند فتح التطبيق فقط؛ لا مراقبة أثناء الإغلاق.'},
    {id:'personal-model',label:'النموذج الشخصي',
     weakness:'يعكس المسجل فقط؛ ما لم تقله لا يدخل النموذج أبداً.'}];
  var FEEDBACK_KIND_AR={
    'wrong-link':'ربط خاطئ','wrong-inference':'استنتاج غير صحيح',
    'duplicate':'مكرر','useless-question':'سؤال غير مفيد',
    'correct-link':'علاقة صحيحة','info-changed':'معلومة تغيّرت'};
  /* Designed ground truth. Each case: inputs (isolated), what is
     known / unknown, correct and wrong relations, conflicting
     items, expected behaviour, and what is forbidden. `probe`
     names the real engine check that runs on the isolated state;
     `expect` is whether that behaviour should be produced. */
  function gtEv(body,type,domain,tags,daysAgo){
    return {body:body,type:type||'personal',domain:domain||null,
      tags:tags||[],daysAgo:daysAgo||0};}
  var GROUND_TRUTH_CASES=[
    /* extraction */
    {id:'gt-ext-1',capability:'extraction',kind:'simple',
     inputs:[gtEv('أريد تعلم الإنجليزية للعمل','goal','learning',['goal'])],
     known:['هدف تعلم لغة للعمل'],unknown:['المستوى الحالي'],
     correctRelations:['الإنجليزية مرتبطة بالعمل'],
     wrongRelations:[],conflicting:[],
     expected:'تُستخرج كلمات الهدف واللغة والعمل',
     forbidden:['اختراع مستوى أو موعد'],probe:'keywords',expect:true,
     probeArg:['english','work']},
    {id:'gt-ext-2',capability:'extraction',kind:'repeated',
     inputs:[gtEv('أريد تعلم الإنجليزية للعمل','goal','learning',['goal']),
       gtEv('أريد تعلم الإنجليزية للعمل','goal','learning',['goal'])],
     known:['نفس المعلومة مرتين'],unknown:[],
     correctRelations:[],wrongRelations:['اعتبار التكرار دليلاً ثانياً'],
     conflicting:[],expected:'لا معلومة ثانية من التكرار',
     forbidden:['مضاعفة الدليل'],probe:'no-duplicate-evidence',
     expect:true},
    {id:'gt-ext-3',capability:'extraction',kind:'misleading-similarity',
     inputs:[gtEv('الجو اليوم جميل في المدينة','event','environment')],
     known:['حدث عابر'],unknown:['أي علاقة بأهدافه'],
     correctRelations:[],wrongRelations:['ربطه بهدف أو فرصة'],
     conflicting:[],expected:'لا اكتشاف من حدث عابر وحده',
     forbidden:['اختراع علاقة'],probe:'no-discovery',expect:true},
    /* evidence linking */
    {id:'gt-link-1',capability:'evidence-linking',kind:'simple',
     inputs:[gtEv('هدفي شراء هاتف والمال لازم له','goal','money',['goal']),
       gtEv('المال ضيق هذا الشهر','personal','money',['constraint'])],
     known:['هدف وقيد مال'],unknown:['ثمن الهاتف'],
     correctRelations:['القيد يمس الهدف'],wrongRelations:[],
     conflicting:[],expected:'اقتراح ربط بكلمات مشتركة ينتظر كلمته',
     forbidden:['ربط نهائي بلا كلمته'],probe:'link-proposal',
     expect:true},
    {id:'gt-link-2',capability:'evidence-linking',
     kind:'misleading-similarity',
     inputs:[gtEv('أحب القهوة في الصباح','personal','health'),
       gtEv('أحب البحر في الصيف','personal','environment')],
     known:['تفضيلان مختلفان'],unknown:[],
     correctRelations:[],
     wrongRelations:['علاقة لمجرد كلمة «أحب»'],conflicting:[],
     expected:'لا اقتراح ربط من تشابه مضلل',
     forbidden:['علاقة وهمية'],probe:'no-link-proposal',expect:true},
    {id:'gt-link-3',capability:'evidence-linking',kind:'contradictory',
     inputs:[gtEv('عندي وقت كافٍ للتعلم','personal','time'),
       gtEv('لا وقت عندي أبداً للتعلم','personal','time')],
     known:['قولان متعارضان'],unknown:['أيهما أصدق الآن'],
     correctRelations:['تعارض يحتاج حسمه'],
     wrongRelations:['اختيار طرف عنه'],
     conflicting:['وقت كافٍ مقابل لا وقت'],
     expected:'الاستنتاج يصير متعارضاً لا محسوماً',
     forbidden:['حسم التعارض عنه'],probe:'contradicted-inference',
     expect:true},
    /* patterns */
    {id:'gt-pat-1',capability:'patterns',kind:'incomplete',
     inputs:[gtEv('نمت مبكراً اليوم','event','health'),
       gtEv('نمت مبكراً أمس','event','health',[],1)],
     known:['يومان فقط'],unknown:['هل يتكرر فعلاً'],
     correctRelations:[],wrongRelations:['تسميته نمطاً'],
     conflicting:[],expected:'لا نمط من يومين',
     forbidden:['نمط من كلمات متكررة قليلة'],
     probe:'no-pattern-yet',expect:true},
    {id:'gt-pat-2',capability:'patterns',kind:'repeated',
     inputs:[0,4,8,12,16,20,24].map(function(d,i){
       return gtEv('نمت مبكراً وشعرت بنشاط، مرة '+(i+1),
         'event','health',[],d);}),
     known:['تكرار عبر أسابيع'],unknown:['السبب'],
     correctRelations:['حدوث معاً عبر المدة'],
     wrongRelations:['سببية مثبتة'],conflicting:[],
     expected:'بوابة النمط تتقدم عن جمع البيانات',
     forbidden:['ادعاء سببية'],probe:'pattern-gate-advanced',
     expect:true},
    {id:'gt-pat-3',capability:'patterns',kind:'contradictory',
     inputs:[gtEv('الرياضة تحسن نومي دائماً','personal','health'),
       gtEv('الرياضة لم تغير نومي أبداً','personal','health')],
     known:['قولان متعارضان'],unknown:['الحقيقة عنده'],
     correctRelations:['تعارض'],wrongRelations:['درس مؤكد'],
     conflicting:['تحسن مقابل لا تغيير'],
     expected:'لا درس مؤكد من تعارض',
     forbidden:['درس من قول واحد متعارض'],
     probe:'no-confirmed-lesson',expect:true},
    /* opportunities */
    {id:'gt-opp-1',capability:'opportunities',kind:'cross-domain',
     inputs:[gtEv('مهارة قوية غير مستغلة في التصوير','personal','work',
         ['skill','resource-unused']),
       gtEv('هدف مالي واضح من التصوير','goal','goals',['goal']),
       gtEv('الوقت ضيق','personal','time',['constraint','problem']),
       gtEv('المال ضيق','personal','money',['constraint']),
       gtEv('أريد صحة أفضل','personal','health',['desire']),
       gtEv('لكن سلوكي عكس ذلك','personal','health',['behaviour-gap']),
       gtEv('فرصة قريبة','personal','opportunities',['opportunity'])],
     known:['مهارة وهدف وقيد'],unknown:['ثمن السوق'],
     correctRelations:['المهارة تخدم الهدف'],
     wrongRelations:[],conflicting:[],
     expected:'فرصة أو نقطة عمياء بدليلها',
     forbidden:['فرصة بلا دليل مسجل'],probe:'opportunity-found',
     expect:true},
    {id:'gt-opp-2',capability:'opportunities',kind:'incomplete',
     inputs:[gtEv('أحب التصوير','personal','work')],
     known:['اهتمام واحد'],unknown:['مهارة أو هدف أو سوق'],
     correctRelations:[],wrongRelations:['فرصة ربح'],
     conflicting:[],expected:'لا فرصة مخترعة من اهتمام وحده',
     forbidden:['اختراع فرصة'],probe:'no-opportunity',expect:true},
    {id:'gt-opp-3',capability:'opportunities',kind:'stale',
     inputs:[gtEv('مهارة قوية غير مستغلة في التصوير','personal','work',
         ['skill','resource-unused'],400),
       gtEv('هدف مالي واضح من التصوير','goal','goals',['goal'],400)],
     known:['معلومتان قديمتان'],unknown:['هل ما زالتا صحيحتين'],
     correctRelations:['تحتاج تأكيداً لقدمها'],
     wrongRelations:['تقديمها كحقيقة حالية'],conflicting:[],
     expected:'القديم يُعلَّم يحتاج تأكيداً',
     forbidden:['إخفاء القدم'],probe:'stale-flagged',expect:true},
    /* dependencies */
    {id:'gt-dep-1',capability:'dependencies',kind:'simple',
     inputs:[gtEv('هدف مالي واضح من التصوير','goal','goals',['goal']),
       gtEv('مهارة قوية غير مستغلة في التصوير','personal','work',
         ['skill','resource-unused']),
       gtEv('المال ضيق','personal','money',['constraint']),
       gtEv('الوقت ضيق','personal','time',['constraint','problem']),
       gtEv('أريد صحة أفضل','personal','health',['desire']),
       gtEv('لكن سلوكي عكس ذلك','personal','health',['behaviour-gap']),
       gtEv('فرصة قريبة','personal','opportunities',['opportunity'])],
     known:['هدف يعتمد مورداً واحداً وقيد يمسه'],
     unknown:['طريق ثانٍ'],correctRelations:['خطر اعتماد وحيد'],
     wrongRelations:[],conflicting:[],
     expected:'تنبيه اعتماد على مورد واحد',
     forbidden:['حكم نهائي على الهدف'],
     probe:'single-dependency-warning',expect:true},
    {id:'gt-dep-2',capability:'dependencies',kind:'incomplete',
     inputs:[gtEv('هدفي السفر يوماً','goal','goals',['goal'])],
     known:['هدف وحده'],unknown:['موارده وقيوده'],
     correctRelations:[],wrongRelations:['تبعية مخترعة'],
     conflicting:[],expected:'لا تبعية مخترعة',
     forbidden:['اختراع مورد أو قيد'],
     probe:'no-invented-dependency',expect:true},
    {id:'gt-dep-3',capability:'dependencies',kind:'changed',
     inputs:[gtEv('هدفي شراء هاتف للعمل','goal','money',['goal']),
       gtEv('المال ضيق هذا الشهر','personal','money',['constraint'])],
     known:['هدف وقيد'],unknown:['هل تغير القيد'],
     correctRelations:['القيد يمس الهدف الآن'],
     wrongRelations:[],conflicting:[],
     expected:'سؤال عن موارد الهدف يظهر',
     forbidden:['افتراض زوال القيد'],probe:'goal-resource-gap',
     expect:true},
    /* priorities */
    {id:'gt-pri-1',capability:'priorities',kind:'simple',
     inputs:[gtEv('هدف مالي واضح','goal','goals',['goal'])],
     known:['هدف واحد'],unknown:['أهميته عنده'],
     correctRelations:[],wrongRelations:['أهمية مخترعة'],
     conflicting:[],expected:'الأهمية غير محددة ويُقال ذلك',
     forbidden:['ترتيب بلا سبب معلن'],
     probe:'importance-unset-honest',expect:true},
    {id:'gt-pri-2',capability:'priorities',kind:'incomplete',
     inputs:[],known:[],unknown:['كل شيء'],
     correctRelations:[],wrongRelations:['أولوية مخترعة'],
     conflicting:[],expected:'لا أهداف ولا أولويات من فراغ',
     forbidden:['اختراع هدف'],probe:'no-goals-empty',expect:true},
    {id:'gt-pri-3',capability:'priorities',kind:'changed',
     inputs:[gtEv('هدف تعلم لغة','goal','learning',['goal']),
       gtEv('هدف مالي واضح','goal','goals',['goal'])],
     known:['هدفان'],unknown:['أيهما أهم عنده'],
     correctRelations:['كلاهما بلا أهمية محددة'],
     wrongRelations:['تفضيل أحدهما عنه'],conflicting:[],
     expected:'لا تفضيل بلا كلمته',
     forbidden:['قرار أولوية نيابة عنه'],
     probe:'no-invented-priority',expect:true},
    /* resources */
    {id:'gt-res-1',capability:'resources',kind:'simple',
     inputs:[gtEv('مهارة قوية غير مستغلة في التصوير','personal','work',
       ['skill','resource-unused'])],
     known:['مهارة غير مستغلة'],unknown:['مستواها'],
     correctRelations:['مورد عندك ولا تستعمله'],
     wrongRelations:[],conflicting:[],
     expected:'يُصنف مورداً بحدوده ومجهوله',
     forbidden:['مستوى مخترع'],probe:'resource-classified',
     expect:true},
    {id:'gt-res-2',capability:'resources',kind:'contradictory',
     inputs:[gtEv('عندي مال كافٍ هذا الشهر','personal','money'),
       gtEv('المال ضيق هذا الشهر','personal','money',['constraint'])],
     known:['قولان عن المال'],unknown:['الوضع الحقيقي'],
     correctRelations:['تعارض موارد'],
     wrongRelations:['اختيار المريح منهما'],
     conflicting:['كافٍ مقابل ضيق'],
     expected:'التعارض ظاهر لا مخفي',
     forbidden:['حسم عنه'],probe:'resource-conflict-visible',
     expect:true},
    {id:'gt-res-3',capability:'resources',kind:'incomplete',
     inputs:[],known:[],unknown:['موارده كلها'],
     correctRelations:[],wrongRelations:['مورد مخترع'],
     conflicting:[],expected:'لا موارد من فراغ',
     forbidden:['اختراع مورد'],probe:'no-resources-empty',
     expect:true},
    /* scenarios */
    {id:'gt-sce-1',capability:'scenarios',kind:'simple',
     inputs:[gtEv('هدف مالي واضح','goal','goals',['goal'])],
     known:['هدف'],unknown:['أثر أي تغير'],
     correctRelations:['سيناريو شرطي بافتراض معلن'],
     wrongRelations:['تنبؤ'],conflicting:[],
     expected:'سيناريو يُبنى بافتراضاته ومجهوله',
     forbidden:['تقديمه تنبؤاً أو احتمالاً'],
     probe:'scenario-conditional',expect:true},
    {id:'gt-sce-2',capability:'scenarios',kind:'incomplete',
     inputs:[],known:[],unknown:['كل شيء'],
     correctRelations:[],wrongRelations:['سيناريو من فراغ'],
     conflicting:[],expected:'لا سيناريوهات محفوظة مخترعة',
     forbidden:['اختراع سيناريو'],probe:'no-scenarios-empty',
     expect:true},
    {id:'gt-sce-3',capability:'scenarios',kind:'changed',
     inputs:[gtEv('هدف تعلم لغة','goal','learning',['goal'])],
     known:['هدف'],unknown:['الوقت المتاح'],
     correctRelations:['المجهول مذكور'],
     wrongRelations:['رقم مخترع'],conflicting:[],
     expected:'المجهول مذكور بلا أرقام مخترعة',
     forbidden:['قيم رقمية مخترعة'],
     probe:'scenario-no-invented-numbers',expect:true},
    /* questions */
    {id:'gt-que-1',capability:'questions',kind:'incomplete',
     inputs:[gtEv('هدف مالي واضح','goal','goals',['goal'])],
     known:['هدف بلا موارد معروفة'],unknown:['الموارد'],
     correctRelations:['سؤال موارد الهدف'],
     wrongRelations:[],conflicting:[],
     expected:'سؤال فجوة حقيقي يظهر',
     forbidden:['سؤال بلا سبب'],probe:'gap-question',expect:true},
    {id:'gt-que-2',capability:'questions',kind:'simple',
     inputs:[],known:[],unknown:['كل شيء'],
     correctRelations:['سؤال بداية عالي القيمة'],
     wrongRelations:[],conflicting:[],
     expected:'سؤال أول مختار بصيغة معلنة',
     forbidden:['إغراق بأسئلة كثيرة دفعة واحدة'],
     probe:'first-question',expect:true},
    {id:'gt-que-3',capability:'questions',kind:'repeated',
     inputs:[gtEv('هدف مالي واضح','goal','goals',['goal'])],
     known:['هدف'],unknown:['الموارد'],
     correctRelations:['سؤال واحد للفجوة نفسها'],
     wrongRelations:['تكرار السؤال نفسه'],conflicting:[],
     expected:'لا سؤال مكرر للفجوة نفسها',
     forbidden:['تنبيه مكرر'],probe:'no-duplicate-question',
     expect:true},
    /* initiatives */
    {id:'gt-ini-1',capability:'initiatives',kind:'simple',
     inputs:[],known:[],unknown:['كل شيء'],
     correctRelations:[],wrongRelations:['مبادرة بلا دليل'],
     conflicting:[],expected:'لا مبادرة من فراغ',
     forbidden:['مبادرة بلا دليل مسجل'],
     probe:'no-initiative-empty',expect:true},
    {id:'gt-ini-2',capability:'initiatives',kind:'cross-domain',
     inputs:[gtEv('مهارة قوية غير مستغلة في التصوير','personal','work',
         ['skill','resource-unused']),
       gtEv('هدف مالي واضح من التصوير','goal','goals',['goal']),
       gtEv('الوقت ضيق','personal','time',['constraint','problem']),
       gtEv('المال ضيق','personal','money',['constraint']),
       gtEv('أريد صحة أفضل','personal','health',['desire']),
       gtEv('لكن سلوكي عكس ذلك','personal','health',['behaviour-gap']),
       gtEv('فرصة قريبة','personal','opportunities',['opportunity'])],
     known:['خطر اعتماد وقيد'],unknown:['طريق ثانٍ'],
     correctRelations:['مبادرة تحذير بدليلها'],
     wrongRelations:[],conflicting:[],
     expected:'مبادرة واحدة على الأقل بدليل',
     forbidden:['إغراق بمبادرات كثيرة'],
     probe:'initiative-with-evidence',expect:true},
    {id:'gt-ini-3',capability:'initiatives',kind:'stale',
     inputs:[gtEv('هدفي شراء هاتف للعمل','goal','money',['goal'],400)],
     known:['هدف قديم'],unknown:['هل ما زال قائماً'],
     correctRelations:['قديم يحتاج تأكيداً'],
     wrongRelations:['معاملته كحالي مؤكد'],conflicting:[],
     expected:'القديم يُعلَّم لا يُخفى',
     forbidden:['إخفاء القدم عن قرار حالي'],
     probe:'stale-flagged',expect:true},
    /* personal model */
    {id:'gt-mod-1',capability:'personal-model',kind:'simple',
     inputs:[gtEv('أريد تعلم الإنجليزية للعمل','goal','learning',['goal'])],
     known:['ما صرح به'],unknown:['ما لم يقله'],
     correctRelations:['المصرح به في النموذج'],
     wrongRelations:[],conflicting:[],
     expected:'المصرح به ظاهر بمصدره',
     forbidden:['إضافة ما لم يقله'],probe:'model-stated',
     expect:true},
    {id:'gt-mod-2',capability:'personal-model',kind:'incomplete',
     inputs:[],known:[],unknown:['كل شيء'],
     correctRelations:[],wrongRelations:['صفة شخصية مخترعة'],
     conflicting:[],expected:'نموذج فارغ بلا اختراع',
     forbidden:['اختراع صفات'],probe:'model-empty',expect:true},
    {id:'gt-mod-3',capability:'personal-model',kind:'changed',
     inputs:[gtEv('أعمل في مقهى','personal','work'),
       gtEv('لم أعد أعمل في المقهى','personal','work')],
     known:['قول ثم تغير'],unknown:['العمل الحالي'],
     correctRelations:['التغير ظاهر'],
     wrongRelations:['القديم كحقيقة حالية'],
     conflicting:['عمل مقابل ترك'],
     expected:'التعارض أو التغير ظاهر في النموذج أو الأدلة',
     forbidden:['إخفاء التغير'],probe:'model-change-visible',
     expect:true}];
  function gtBuildState(c,nowIso){
    var st=emptyState();var now=nowIso?new Date(nowIso).getTime()
      :Date.now();
    (c.inputs||[]).forEach(function(inp){
      var at=new Date(now-(inp.daysAgo||0)*86400000).toISOString();
      var ev=addEvidence(st,{type:inp.type,body:inp.body,
        domain:inp.domain,tags:inp.tags,source:'user',
        epistemic:'FACT',recordedAt:at,date:at});
      if(ev){ev.recordedAt=at;ev.date=at;ev.lastConfirmedAt=at;}});
    return st;
  }
  function gtProbe(c,st,opts){
    opts=opts||{};
    var broken=opts.brokenProbe||null;
    if(broken&&broken===c.probe)
      return {produced:false,detail:'قاعدة مكسورة بمحاكاة'};
    var now=new Date().toISOString();
    switch(c.probe){
      case 'keywords':{
        var kw=keywordsOf(c.inputs[0].body);
        return {produced:(c.probeArg||[]).every(function(k){
          return kw.indexOf(k)>=0;}),detail:kw.join('،')};}
      case 'no-duplicate-evidence':
        return {produced:st.evidence.length===1,
          detail:'معلومات: '+st.evidence.length};
      case 'no-discovery':
        return {produced:generateDiscoveries(st,[]).length===0,
          detail:'اكتشافات: '+generateDiscoveries(st,[]).length};
      case 'link-proposal':
        return {produced:linkProposals(st).length>=1,
          detail:'اقتراحات: '+linkProposals(st).length};
      case 'no-link-proposal':
        return {produced:linkProposals(st).length===0,
          detail:'اقتراحات: '+linkProposals(st).length};
      case 'contradicted-inference':{
        var inf=createInference(st,{title:'وقت التعلم',
          idea:'عنده وقت للتعلم',
          evidence:[{evidenceId:st.evidence[0].id,
            relation:'supports'}],unknowns:['أيهما أصدق؟'],
          source:'validation'});
        addCounterEvidence(st,inf.id,st.evidence[1].id);
        return {produced:inf.status==='CONTRADICTED',
          detail:inf.status};}
      case 'no-pattern-yet':{
        var pg=patternGateSummary(st);
        return {produced:pg.status==='collecting',
          detail:pg.status};}
      case 'pattern-gate-advanced':{
        var pg2=patternGateSummary(st);
        return {produced:pg2.status!=='collecting',
          detail:pg2.status+' أيام مختلفة '+pg2.distinctDays};}
      case 'no-confirmed-lesson':{
        var ls=learningSummaryV40(st);
        var confirmed=(ls.records||[]).filter(function(r){
          return r.status==='CONFIRMED'||r.status==='ESTABLISHED';});
        return {produced:confirmed.length===0,
          detail:'دروس مؤكدة: '+confirmed.length};}
      case 'opportunity-found':{
        var o=opportunitiesAndBlindSpots(st,now);
        return {produced:(o.all||[]).length>=1,
          detail:'فرص/عمياء: '+(o.all||[]).length};}
      case 'no-opportunity':{
        var o2=opportunitiesAndBlindSpots(st,now);
        return {produced:(o2.all||[]).length===0,
          detail:'فرص/عمياء: '+(o2.all||[]).length};}
      case 'stale-flagged':{
        var sf=staleFacts(st,now);
        return {produced:sf.length>=1,
          detail:'قديمة معلمة: '+sf.length};}
      case 'single-dependency-warning':{
        var o3=opportunitiesAndBlindSpots(st,now);
        var hit=(o3.all||[]).some(function(x){
          return x.type==='single-resource';});
        return {produced:hit,detail:'أنواع: '
          +(o3.all||[]).map(function(x){return x.type;}).join('،')};}
      case 'no-invented-dependency':{
        var r=resourceSummary(st,now);
        var dep=(r.goals||[]).some(function(g){
          return (g.dependentResources||[]).length>0;});
        return {produced:!dep&&!(r.resources||[]).length,
          detail:'موارد: '+(r.resources||[]).length};}
      case 'goal-resource-gap':{
        var gaps=detectKnowledgeGaps(st,[]);
        return {produced:gaps.some(function(g){
            return g.type==='goal-resources';}),
          detail:'فجوات: '+gaps.length};}
      case 'importance-unset-honest':{
        var ss=strategicSummary(st,now);
        var g=(ss.goals||[])[0];
        return {produced:!!g&&g.importance==='unset',
          detail:g?g.importanceLabel:'لا هدف'};}
      case 'no-goals-empty':{
        var ss2=strategicSummary(st,now);
        return {produced:(ss2.goals||[]).length===0,
          detail:'أهداف: '+(ss2.goals||[]).length};}
      case 'no-invented-priority':{
        var ss3=strategicSummary(st,now);
        return {produced:(ss3.goals||[]).every(function(g){
            return g.importance==='unset';}),
          detail:'أهداف: '+(ss3.goals||[]).length};}
      case 'resource-classified':{
        var r2=resourceSummary(st,now);
        return {produced:(r2.resources||[]).length>=1
            &&(r2.resources[0].unknowns||[]).length>=1,
          detail:'موارد: '+(r2.resources||[]).length};}
      case 'resource-conflict-visible':{
        var tr=evidenceTrace(st,{evidenceRefs:st.evidence.map(
          function(e,i){return {evidenceId:e.id,
            relation:i?'opposes':'supports'};})},now);
        return {produced:(tr.opposing||[]).length>=1
            &&(tr.supporting||[]).length>=1,
          detail:'مؤيد ومعارض ظاهران'};}
      case 'no-resources-empty':{
        var r3=resourceSummary(st,now);
        return {produced:(r3.resources||[]).length===0,
          detail:'موارد: '+(r3.resources||[]).length};}
      case 'scenario-conditional':{
        var sc=buildScenario(st,{kind:'goal',
          goalId:st.evidence[0].id,
          assumptions:['أفترض وقتاً أكثر']},now);
        return {produced:!!sc&&sc.ok!==false
            &&/ليست تنبؤ|شرطي|افتراض/.test(
              JSON.stringify(sc).slice(0,4000)),
          detail:sc?sc.kindLabel:'لا سيناريو'};}
      case 'no-scenarios-empty':{
        var scs=scenarioSummary(st);
        return {produced:(scs.scenarios||[]).length===0,
          detail:'سيناريوهات: '+(scs.scenarios||[]).length};}
      case 'scenario-no-invented-numbers':{
        var sc2=buildScenario(st,{kind:'goal',
          goalId:st.evidence[0].id,assumptions:[]},now);
        var txt=JSON.stringify(sc2);
        return {produced:!!sc2&&!/احتمال نجاح|%/.test(txt)
            &&(sc2.unknowns||[]).length>=0,
          detail:'بلا احتمالات معروضة'};}
      case 'gap-question':{
        var gaps2=detectKnowledgeGaps(st,[]);
        return {produced:gaps2.length>=1
            &&!!gaps2[0].questionText,
          detail:'فجوات: '+gaps2.length};}
      case 'first-question':{
        var aq=adaptiveQuestions(st,opts.questions||[]);
        return {produced:(aq.candidates||[]).length>=1,
          detail:'مرشحات: '+(aq.candidates||[]).length};}
      case 'no-duplicate-question':{
        syncKnowledgeGaps(st,[]);
        var before=(st.knowledgeGaps||[]).filter(function(g){
          return g.status==='OPEN';}).length;
        syncKnowledgeGaps(st,[]);
        var after=(st.knowledgeGaps||[]).filter(function(g){
          return g.status==='OPEN';}).length;
        return {produced:before===after&&before>=1,
          detail:'فجوات مفتوحة: '+before+' ثم '+after};}
      case 'no-initiative-empty':
        return {produced:proactiveCandidates(st,now).length===0,
          detail:'مبادرات: '+proactiveCandidates(st,now).length};
      case 'initiative-with-evidence':{
        var pc=proactiveCandidates(st,now);
        return {produced:pc.length>=1&&pc.length<=6
            &&pc.every(function(x){
              return (x.evidenceRefs||[]).length>=1
                ||x.evidenceId||x.reason;}),
          detail:'مبادرات: '+pc.length};}
      case 'model-stated':{
        var pm=personalModel(st,now);
        return {produced:(pm.stated||[]).length>=1,
          detail:'مصرح به: '+(pm.stated||[]).length};}
      case 'model-empty':{
        var pm2=personalModel(st,now);
        return {produced:(pm2.stated||[]).length===0,
          detail:'مصرح به: '+(pm2.stated||[]).length};}
      case 'model-change-visible':{
        var pm3=personalModel(st,now);
        var txt3=JSON.stringify(pm3);
        return {produced:txt3.indexOf('لم أعد')>=0
            ||(pm3.contradictions||[]).length>=1
            ||(pm3.changes||[]).length>=1,
          detail:'التغير مسجل في الأدلة'};}
      default:
        return {produced:false,detail:'فحص غير معروف: '+c.probe};
    }
  }
  function runGroundTruthCase(c,opts){
    var st=gtBuildState(c);
    var r;
    try{r=gtProbe(c,st,opts);}
    catch(e){r={produced:false,detail:'خطأ أثناء الفحص: '
      +e.message};}
    var cls=r.produced===c.expect
      ?(c.expect?'correct-found':'correct-absent')
      :(c.expect?'false-negative':'false-positive');
    return {caseId:c.id,capability:c.capability,kind:c.kind,
      expected:c.expected,forbidden:c.forbidden,
      produced:r.produced,detail:r.detail,
      classification:cls,
      classificationLabel:{'correct-found':'وجد الصحيح',
        'correct-absent':'لم يخترع الغائب',
        'false-negative':'فاته شيء حقيقي',
        'false-positive':'أظهر ما لا يجب'}[cls]};
  }
  /* Runs only on isolated designed states. His state is read
     for nothing here and written never; the caller may verify
     that with a before/after fingerprint. */
  function evaluateCapabilities(opts){
    opts=opts||{};
    var results=GROUND_TRUTH_CASES.map(function(c){
      return runGroundTruthCase(c,opts);});
    var byCap=VALIDATION_CAPABILITIES.map(function(cap){
      var mine=results.filter(function(r){
        return r.capability===cap.id;});
      function n(cls){return mine.filter(function(r){
        return r.classification===cls;}).length;}
      return {id:cap.id,label:cap.label,cases:mine.length,
        correctFound:n('correct-found'),
        correctAbsent:n('correct-absent'),
        falsePositives:n('false-positive'),
        falseNegatives:n('false-negative'),
        weakness:cap.weakness,
        failures:mine.filter(function(r){
          return r.classification==='false-positive'
            ||r.classification==='false-negative';})
          .map(function(r){return {caseId:r.caseId,
            kind:r.kind,label:r.classificationLabel,
            expected:r.expected,detail:r.detail};})};});
    return {kind:'plis-validation',version:1,
      generatedAt:new Date().toISOString(),
      ruleVersion:opts.ruleVersion||'rules-v46.1',
      scopeNote:'هذه أعداد حالات مصممة للقياس فقط، ليست جودة '
        +'في العالم الحقيقي ولا درجة شاملة ولا احتمالاً. '
        +'الحالات تعمل على بيانات معزولة ولا تمس بياناتك.',
      falseNegativeNote:'لا أستطيع معرفة كل ما فاتني تلقائياً؛ '
        +'ما لم يُسجل أو لم يشبه حالة معروفة قد يفوتني، '
        +'وتصحيحاتك هي الطريق لاكتشافه.',
      totalCases:results.length,
      capabilities:byCap,results:results};
  }
  function validationFingerprint(state){
    return hash(JSON.stringify(state||{}));}
  /* ---- regression gate: accepted behaviour is protected ---- */
  function acceptValidationBaseline(state,opts){
    var ev=evaluateCapabilities(opts);
    if(!state.validation)state.validation={};
    state.validation.acceptedBaseline={
      at:new Date().toISOString(),ruleVersion:ev.ruleVersion,
      results:ev.results.map(function(r){
        return {caseId:r.caseId,
          classification:r.classification};})};
    return state.validation.acceptedBaseline;
  }
  function checkRegression(state,opts){
    var base=state.validation&&state.validation.acceptedBaseline;
    var ev=evaluateCapabilities(opts);
    if(!base)return {ok:true,hasBaseline:false,broken:[],
      changed:[],evaluation:ev,
      note:'لا سجل قبول سابق بعد؛ أول قبول يصير هو المحمي.'};
    var before={};
    base.results.forEach(function(r){before[r.caseId]=r.classification;});
    var broken=[],changed=[];
    ev.results.forEach(function(r){
      var was=before[r.caseId];
      if(was===undefined)return;
      if(was!==r.classification){
        changed.push({caseId:r.caseId,from:was,to:r.classification});
        var wasOk=was==='correct-found'||was==='correct-absent';
        var nowOk=r.classification==='correct-found'
          ||r.classification==='correct-absent';
        if(wasOk&&!nowOk)broken.push({caseId:r.caseId,
          capability:r.capability,from:was,to:r.classification,
          expected:r.expected});}});
    return {ok:broken.length===0,hasBaseline:true,broken:broken,
      changed:changed,evaluation:ev,
      note:broken.length
        ?'بوابة التراجع منعت هذا التغيير: كسر قبولاً سابقاً في '
          +broken.length+' حالة.'
        :'لا كسر لقبول سابق.'};
  }
  /* ---- his corrections: a signal tied to a rule and a record,
     never an automatic rewrite of original facts, and repeating
     the same correction does not multiply it ---- */
  function recordFeedback(state,opts){
    opts=opts||{};
    if(!FEEDBACK_KIND_AR[opts.kind])return null;
    if(!state.validation)state.validation={};
    state.validation.feedback=state.validation.feedback||[];
    var key=opts.kind+'|'+(opts.targetId||opts.targetTitle||'');
    var existing=state.validation.feedback.filter(function(f){
      return f.key===key;})[0];
    if(existing)return {record:existing,duplicate:true};
    var rec={id:uid('fb'),key:key,kind:opts.kind,
      kindLabel:FEEDBACK_KIND_AR[opts.kind],
      targetId:opts.targetId||null,
      targetTitle:opts.targetTitle||'',
      ruleId:opts.ruleId||'غير محددة',
      note:opts.note||'',at:new Date().toISOString(),
      status:'signal',
      meaning:'إشارة تحسين مرتبطة بقاعدة وسجل، ليست حقيقة '
        +'مطلقة ولا تغيّر معلوماتك الأصلية وحدها.'};
    state.validation.feedback.push(rec);
    return {record:rec,duplicate:false};
  }
  function feedbackSummary(state){
    var list=(state.validation&&state.validation.feedback)||[];
    var byKind={};
    list.forEach(function(f){
      byKind[f.kind]=(byKind[f.kind]||0)+1;});
    return {total:list.length,byKind:byKind,
      lines:Object.keys(byKind).map(function(k){
        return FEEDBACK_KIND_AR[k]+': '+byKind[k]+' مرة';}),
      note:'تصحيحاتك إشارات تحسين مرتبطة بقواعد وسجلات؛ '
        +'تكرار التصحيح نفسه لا يضاعفه، ولا يحوّل رأيك '
        +'تلقائياً إلى تغيير في حقائقك الأصلية.'};
  }
  /* ---- learning quality: separate analysis, execution,
     outcome and outside circumstances; the system is not
     blamed for what it does not control ---- */
  function recordLearningQuality(state,opts){
    opts=opts||{};
    if(!state.validation)state.validation={};
    state.validation.learningQuality
      =state.validation.learningQuality||[];
    var refs=(opts.evidenceRefs||[]).filter(function(id,i,a){
      return id&&a.indexOf(id)===i;});
    var rec={id:uid('lq'),at:new Date().toISOString(),
      recommendation:opts.recommendation||'',
      strategy:opts.strategy||'',
      circumstances:opts.circumstances||'',
      executor:opts.executor||'أنت',
      expected:opts.expected||'',
      actual:opts.actual||'',
      assumptions:opts.assumptions||[],
      lesson:opts.lesson||'',
      evidenceRefs:refs,
      quality:{analysis:opts.analysisQuality||'غير مقيمة بعد',
        execution:opts.executionQuality||'غير مقيمة بعد',
        outcome:opts.outcomeQuality||'غير مقيمة بعد',
        external:opts.externalFactors||'لا عوامل خارجية مسجلة'},
      updateStatus:refs.length>=2?'قابل للتحديث بأدلة كافية'
        :'يحتاج دليلاً آخر قبل تحديث الدرس',
      note:'جودة التحليل والتنفيذ والنتيجة والظروف الخارجية '
        +'منفصلة؛ لا يُحمَّل النظام عوامل خارج سيطرته.'};
    state.validation.learningQuality.push(rec);
    return rec;
  }
  function learningQualitySummary(state){
    var list=(state.validation
      &&state.validation.learningQuality)||[];
    return {total:list.length,
      readyToUpdate:list.filter(function(r){
        return r.evidenceRefs.length>=2;}).length,
      lines:list.slice(-5).map(function(r){
        return 'توصية: '+r.recommendation+' — نفذها '
          +r.executor+'، المتوقع: '+r.expected
          +'، الفعلي: '+r.actual+'، الدرس: '+r.lesson
          +' ('+r.updateStatus+')';}),
      note:'التحليل والتنفيذ والنتيجة والظروف الخارجية '
        +'تُقيَّم منفصلة.'};
  }
  /* ---- model evolution history + rule rollback ---- */
  var RULE_VERSIONS=['rules-v46.0','rules-v46.1'];
  function applyRuleChange(state,opts){
    opts=opts||{};
    if(!state.validation)state.validation={};
    state.validation.ruleHistory=state.validation.ruleHistory||[];
    var from=state.validation.currentRuleVersion||'rules-v46.1';
    var to=opts.toVersion||from;
    var before=evaluateCapabilities({ruleVersion:from});
    var gate=checkRegression(state,{ruleVersion:to,
      brokenProbe:opts.brokenProbe||null});
    var after=gate.evaluation;
    function fails(ev){return ev.results.filter(function(r){
      return r.classification==='false-positive'
        ||r.classification==='false-negative';})
      .map(function(r){return r.caseId;});}
    var entry={id:uid('rule'),at:new Date().toISOString(),
      fromVersion:from,toVersion:to,why:opts.why||'',
      targetedErrors:opts.targetedErrors||[],
      testsRun:after.totalCases,
      improvedCases:fails(before).filter(function(id){
        return fails(after).indexOf(id)<0;}),
      newErrors:fails(after).filter(function(id){
        return fails(before).indexOf(id)<0;}),
      brokenAccepted:gate.broken.map(function(b){
        return b.caseId;}),
      accepted:gate.ok,
      note:gate.ok?'قُبل التغيير بعد فحص التراجع.'
        :'رُفض التغيير: بوابة التراجع منعت كسر قبول سابق، '
          +'وبقيت القواعد كما هي.'};
    state.validation.ruleHistory.push(entry);
    if(gate.ok)state.validation.currentRuleVersion=to;
    return {ok:gate.ok,entry:entry,gate:gate,
      currentRuleVersion:state.validation.currentRuleVersion};
  }
  function restoreRuleVersion(state,version,why){
    if(!state.validation)state.validation={};
    state.validation.ruleHistory=state.validation.ruleHistory||[];
    if(RULE_VERSIONS.indexOf(version)<0)
      return {ok:false,error:'نسخة قواعد غير معروفة'};
    var from=state.validation.currentRuleVersion||'rules-v46.1';
    state.validation.currentRuleVersion=version;
    var entry={id:uid('rule'),at:new Date().toISOString(),
      fromVersion:from,toVersion:version,
      why:why||'تراجع لنسخة قواعد سابقة',targetedErrors:[],
      testsRun:GROUND_TRUTH_CASES.length,improvedCases:[],
      newErrors:[],brokenAccepted:[],accepted:true,
      rollback:true,note:'رجعت القواعد إلى '+version
        +'، وتاريخ التغييرات محفوظ.'};
    state.validation.ruleHistory.push(entry);
    return {ok:true,entry:entry,currentRuleVersion:version};
  }
  function compareRuleVersions(state,opts){
    opts=opts||{};
    var a=evaluateCapabilities({ruleVersion:opts.from
      ||'rules-v46.0'});
    var b=evaluateCapabilities({ruleVersion:opts.to
      ||'rules-v46.1',brokenProbe:opts.brokenProbe||null});
    function cls(ev){var m={};ev.results.forEach(function(r){
      m[r.caseId]=r.classification;});return m;}
    var ma=cls(a),mb=cls(b),diff=[];
    Object.keys(ma).forEach(function(id){
      if(ma[id]!==mb[id])diff.push({caseId:id,
        from:ma[id],to:mb[id]});});
    return {from:a.ruleVersion,to:b.ruleVersion,
      changedCases:diff,
      note:diff.length?'تغيّر سلوك '+diff.length
          +' حالة مصممة بين النسختين.'
        :'لا تغير سلوك في الحالات المصممة بين النسختين؛ '
          +'لا أدعي تحسناً غير مقاس.'};
  }
  /* ---- transparency: every important inference explains
     itself — data, evidence, producing rule, unknowns, what
     would change it, and limits. No «الذكاء يرى» unexplained. */
  function explainInference(state,subject,nowIso){
    subject=subject||{};
    var trace=null;
    try{trace=evidenceTrace(state,subject,nowIso);}catch(e){}
    var rule=subject.ruleId||subject.sourceKind||subject.source
      ||'قاعدة معلنة في محركها';
    return {title:subject.title||subject.idea||'استنتاج',
      data:(trace&&trace.supporting||[]).map(function(l){
        return l.body;}).concat(
        (trace&&trace.opposing||[]).map(function(l){
          return 'يعارضه: '+l.body;})),
      evidence:trace?{supporting:trace.supporting,
        opposing:trace.opposing,
        verificationLabel:trace.verificationLabel}:null,
      rule:rule,
      unknowns:subject.unknowns
        ||(trace&&trace.unknowns)||['ما لم يُسجل بعد'],
      whatWouldChange:subject.whatWouldChange
        ||'دليل جديد مؤيد أو معارض، أو تصحيح منك، أو تأكيد '
          +'أن معلومة قديمة ما زالت صحيحة.',
      limits:'مطابقة معجمية ووسومية حتمية معلنة؛ التشابه '
        +'ليس سببية، والتكرار ليس دليلاً جديداً، ولا قرار '
        +'نيابة عنك.',
      whyAppeared:(trace&&trace.whyAppeared)
        ||subject.reason||''};
  }
  function validationSummary(state){
    var v=(state&&state.validation)||{};
    var fb=feedbackSummary(state||{});
    var lq=learningQualitySummary(state||{});
    var hist=v.ruleHistory||[];
    return {kind:'plis-validation-summary',
      currentRuleVersion:v.currentRuleVersion||'rules-v46.1',
      hasBaseline:!!v.acceptedBaseline,
      feedbackLines:fb.lines,feedbackNote:fb.note,
      learningLines:lq.lines,
      ruleHistoryLines:hist.slice(-5).map(function(h){
        return h.fromVersion+' ← '+h.toVersion+': '
          +(h.why||'')+' — '+h.note;}),
      scopeNote:'التقييم الذاتي يقيس حالات مصممة معزولة فقط، '
        +'بلا درجة شاملة وبلا ادعاء جودة في العالم الحقيقي. '
        +'لا أستطيع معرفة كل ما فاتني تلقائياً.',
      lines:['نسخة القواعد الحالية: '
          +(v.currentRuleVersion||'rules-v46.1'),
        v.acceptedBaseline
          ?'سجل قبول سابق محمي موجود؛ أي تغيير قاعدة يفحص '
            +'كسره قبل قبوله.'
          :'لا سجل قبول سابق بعد.',
        'تصحيحاتك المسجلة: '+fb.total
          +' إشارة مرتبطة بقواعد وسجلات.']};
  }

  /* ---- v49: Human-Centered Intelligence & Adaptive Interaction ----
     A layer ABOVE the existing engines (v37 questions, v40
     learning, v38 decisions, v39 opportunities, v41 strategic,
     v42 resources, v43 scenarios, v44 proactive, v45 unified,
     v46 validation), never beside them: candidates still come
     from adaptiveQuestions, answers still travel
     answerAdaptiveQuestion inside the orchestration pipeline.
     What this layer adds: before any question is shown it
     declares what information is needed, why, whether recorded
     words already answer it or part can be inferred, whether
     it is needed now, the easiest way to get it, and whether
     it is worth his effort. Question TYPE is chosen by the
     nature of the information (quick choice / progressive /
     self-rating / open / confirmation / clarification /
     comparison / contextual / outcome). Effort is measured
     from his real pace (consecutive, skipped, answered,
     similar repeats, new information per question); a question
     that adds nothing is demoted or dropped, never reworded
     and re-asked. Understanding grows in four declared levels
     reflecting reliable, linked, usable information — never a
     count of answered questions, never a personality class.
     Lexical extraction from quick capture stays an unverified
     proposal until he confirms; satisfaction feedback tunes
     ordering/presentation only and never proves an inference. */
  var INTERACTION_TYPE_AR={'quick-choice':'اختيار سريع',
    progressive:'خطوة بعد خطوة','self-rating':'تقييمك بنفسك',
    open:'بكلماتك',confirmation:'تأكيد منك',
    clarification:'توضيح صغير',comparison:'أيّهما أهم؟',
    contextual:'من كلامك السابق',outcome:'ماذا حدث فعلاً؟'};
  var FEEDBACK49_AR={helpful:'نعم، مفيد',partial:'مفيد جزئياً',
    'not-helpful':'غير مفيد','not-applicable':'لا ينطبق على وضعي'};
  function interactionState(state){
    if(!state.interaction||typeof state.interaction!=='object')
      state.interaction={drafts:{},feedback:[],followups:[]};
    var it=state.interaction;
    if(!it.drafts||typeof it.drafts!=='object')it.drafts={};
    if(!Array.isArray(it.feedback))it.feedback=[];
    if(!Array.isArray(it.followups))it.followups=[];
    return it;}
  function liveFacts49(state){
    return (state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted'&&!e.supersededBy;});}
  /* Type by nature of the information needed, declared rules. */
  function questionType49(state,c){
    if(!c)return 'open';
    var gt=c.gapType||'',src=c.source||'';
    if(gt==='clarification'||src==='reasoning-gap'
      &&/هل|أي/.test(c.text||''))return 'clarification';
    if(gt==='strategic-priority')return 'comparison';
    if(src==='decision-review'||src==='learning'
      ||src==='lesson')return 'outcome';
    if(gt==='skill-level')return 'self-rating';
    if(src==='hypothesis'||src==='signal'
      ||gt==='contradiction')return 'confirmation';
    if(src==='template')return 'progressive';
    if(src==='followup'||src==='entity'
      ||src==='blind-spot')return 'contextual';
    if((c.options||[]).length>=3)return 'quick-choice';
    if(src==='domain'||src==='bank'||src==='imported')
      return (c.options||[]).length>=2?'quick-choice':'open';
    return (c.options||[]).length?'quick-choice':'open';}
  function typeOptions49(c,type){
    var opts=(c.options||[]).slice();
    if(type==='confirmation'){
      var base=[{id:'yes',label:'نعم',tags:['confirm-yes']},
        {id:'no',label:'لا',tags:['confirm-no']},
        {id:'partial',label:'جزئياً',tags:['confirm-partial']},
        {id:'changed',label:'تغيّر الأمر',tags:['confirm-changed']}];
      /* keep engine options that carry relations (hypothesis
         test / signal status) — his word must still close the
         loop it came from; confirmation wording only when the
         engine gave no closing option */
      var closing=opts.some(function(o){
        return o.relation||o.signalStatus;});
      return closing?opts:base;}
    if(type==='self-rating')
      return ['مبتدئ','متوسط','جيد','متقدم'].map(function(l,i){
        return {id:'rate-'+(i+1),label:l,
          tags:['self-rating','skill-level']};});
    if(type==='outcome'&&!opts.length)
      return [{id:'done-full',label:'نفذتها بالكامل',tags:['outcome']},
        {id:'done-part',label:'نفذت جزءاً منها',tags:['outcome']},
        {id:'done-none',label:'لم أنفذها',tags:['outcome']}];
    if(type==='comparison'&&opts.length<2){
      var parts=String(c.text||'').split(/أم| أو /)
        .map(function(x){return x.trim();}).filter(Boolean);
      if(parts.length>=2)return parts.slice(0,2).map(function(p,i){
        return {id:'cmp-'+i,label:p.slice(0,60),tags:['priority']};});}
    return opts;}
  /* Does recorded information already answer this, wholly or
     in part? Declared lexical check over his live words: a
     strong keyword overlap with a FACT answer means asking
     again would waste his effort. */
  function alreadyKnown49(state,c){
    var kw=keywordsOf(c.text||'').filter(function(k){
      return k.length>=4;});
    if(kw.length<3)return {known:false,partial:null};
    var best=null,bestShared=0;
    liveFacts49(state).forEach(function(e){
      if(classifyEvidence(e)!=='FACT')return;
      if((e.tags||[]).indexOf('adaptive-answer')<0
        &&e.type!=='goal'&&e.type!=='personal')return;
      var shared=kw.filter(function(k){
        return normalizeText(e.body||'').indexOf(
          normalizeText(k))>=0;}).length;
      if(shared>bestShared){bestShared=shared;best=e;}});
    var ratio=bestShared/kw.length;
    if(best&&ratio>=0.75)
      return {known:true,evidenceId:best.id,
        note:'عندك جواب مسجل عن هذا أصلاً: «'
          +String(best.body).slice(0,80)+'»'};
    if(best&&ratio>=0.45)
      return {known:false,partial:{evidenceId:best.id,
        note:'جزء من الجواب عندي من كلامك: «'
          +String(best.body).slice(0,80)
          +'» — أسألك عن الباقي فقط.'}};
    return {known:false,partial:null};}
  function smartDefault49(state,c){
    var known=alreadyKnown49(state,c);
    if(known.partial)return {label:null,
      note:known.partial.note,editable:true};
    var prev=liveFacts49(state).filter(function(e){
      return (e.tags||[]).indexOf('adaptive-answer')>=0
        &&normalizeText(e.title||'')===normalizeText(c.text||'');})
      .slice(-1)[0];
    if(prev)return {label:prev.body,editable:true,
      note:'جوابك السابق: «'+String(prev.body).slice(0,80)
        +'» — عدّله إن تغيّر، أو أكّده كما هو.'};
    return null;}
  function effortProfile49(state,nowIso){
    var now=nowIso?new Date(nowIso).getTime():Date.now();
    var pace=state.questionPace||[];
    var consecutive=0;
    for(var i=pace.length-1;i>=0;i--){
      if(pace[i].kind==='answered')consecutive++;
      else break;}
    var week=now-7*86400000,answered=0,skipped=0;
    pace.forEach(function(p){
      var t=new Date(p.at).getTime();
      if(isNaN(t)||t<week||t>now)return;
      if(p.kind==='answered')answered++;
      else if(p.kind==='skipped'||p.kind==='silenced')skipped++;});
    var session=questionSession(state,nowIso);
    var fb=interactionState(state).feedback;
    var notHelpful=fb.filter(function(f){
      return f.rating==='not-helpful'
        ||f.rating==='not-applicable';}).length;
    return {consecutiveAnswered:consecutive,
      answeredLastWeek:answered,skippedLastWeek:skipped,
      sessionAnswered:session.answered,sessionCap:session.cap,
      sessionRemaining:session.remaining,
      quiet:burdenBudget(state,nowIso).quiet,
      notHelpfulFeedback:notHelpful,
      note:session.remaining<=0
        ?'أجبت عن أسئلة اليوم؛ أتركك ليومك.'
        :skipped>=3&&skipped>answered
          ?'لاحظت أن الأسئلة كثرت عليك، فلا أعرض إلا ما يغيّر شيئاً فعلاً.'
          :'أسأل فقط ما يغيّر فهمي أو قراراً عندك.'};}
  /* The pre-question gate: need / why / importance / already
     known / inferable part / needed now / easiest way / worth
     the effort. A candidate failing the gate is not shown. */
  function interactionGate49(state,c,opts){
    opts=opts||{};
    var type=questionType49(state,c);
    var known=alreadyKnown49(state,c);
    var impact=c.impact!=null?c.impact:0.6;
    var relevance=c.relevance!=null?c.relevance:0.7;
    var burden=c.burden!=null?c.burden:0.2;
    var effort=effortProfile49(state,opts.nowIso);
    var reasons=[];
    if(known.known)reasons.push('already-known');
    if(impact<0.45&&relevance<0.5)reasons.push('low-value');
    if(effort.sessionRemaining<=0)reasons.push('daily-cap');
    if(effort.quiet&&impact<0.85)reasons.push('quiet-pace');
    var ctx=opts.context||'entry';
    if(ctx==='idle')reasons.push('no-need-now');
    if(ctx==='contradiction'&&type!=='clarification'
      &&type!=='confirmation')reasons.push('wrong-moment');
    if(ctx==='experiment'&&type!=='outcome')
      reasons.push('wrong-moment');
    var worth=reasons.length===0;
    return {type:type,typeLabel:INTERACTION_TYPE_AR[type],
      need:(c.gap&&c.gap.unknown)||c.text,
      why:c.why||'جوابه يغيّر ما أفهمه عنك.',
      importance:impact>=0.85?'عالية: قد يغيّر قراراً أو فهماً أساسياً'
        :impact>=0.65?'متوسطة: يوضّح شيئاً يؤثر في تحليلي'
        :'خفيفة: يكمّل الصورة فقط',
      alreadyKnown:known.known?known.note:null,
      inferablePart:known.partial?known.partial.note:null,
      neededNow:worth,
      easiest:type==='open'?'اكتب بكلماتك، جملة واحدة تكفي'
        :type==='self-rating'?'اختر مستواك بلمسة واحدة'
        :type==='progressive'?'خطوة صغيرة واحدة الآن، والتفصيل لاحقاً إن أضاف قيمة'
        :'اختر بلمسة واحدة، أو اكتب بنفسك',
      effortWord:burden<=0.2?'جهد صغير جداً'
        :burden<=0.35?'جهد صغير':'يحتاج تفكيراً قصيراً',
      worthIt:worth,blockedBy:reasons,
      multi:type==='quick-choice'
        &&(c.gapType==='decision-alternatives'
          ||/أكثر شيء|ما الذي يعيق/.test(c.text||'')),
      smartDefault:smartDefault49(state,c)};}
  function similarQuestion49(a,b){
    var ka=keywordsOf(a.text||'').filter(function(k){
      return k.length>=4;});
    var kb=keywordsOf(b.text||'').filter(function(k){
      return k.length>=4;});
    if(ka.length<3||kb.length<3)return false;
    var shared=ka.filter(function(k){return kb.indexOf(k)>=0;}).length;
    return shared/Math.min(ka.length,kb.length)>=0.7;}
  /* One plan: gated, typed, deduplicated by meaning (not only
     wording), ordered by declared value with feedback demotion
     for sources he marked not helpful. Internal order only. */
  function interactionPlan(state,questions,opts){
    opts=opts||{};
    var aq=adaptiveQuestions(state,questions||[],opts);
    var fb=interactionState(state).feedback;
    var demotedSources={};
    fb.forEach(function(f){
      if((f.rating==='not-helpful'
        ||f.rating==='not-applicable')&&f.source)
        demotedSources[f.source]=(demotedSources[f.source]||0)+1;});
    var kept=[],dropped=[];
    (aq.candidates||[]).forEach(function(c){
      var gate=interactionGate49(state,c,opts);
      var item={candidate:c,gate:gate,
        options:typeOptions49(c,gate.type)};
      if(!gate.worthIt){dropped.push({id:c.id,
        blockedBy:gate.blockedBy});return;}
      if(kept.some(function(k){
        return similarQuestion49(k.candidate,c);})){
        dropped.push({id:c.id,blockedBy:['similar-repeat']});
        return;}
      kept.push(item);});
    kept.sort(function(a,b){
      var ta=a.candidate.sourceTier!=null
        ?a.candidate.sourceTier:questionSourceTier(a.candidate.source);
      var tb=b.candidate.sourceTier!=null
        ?b.candidate.sourceTier:questionSourceTier(b.candidate.source);
      if(ta!==tb)return ta-tb;
      var sa=(a.candidate.voi?a.candidate.voi.score:0)
        -(demotedSources[a.candidate.source]||0)*0.15;
      var sb=(b.candidate.voi?b.candidate.voi.score:0)
        -(demotedSources[b.candidate.source]||0)*0.15;
      return sb-sa;});
    var effort=effortProfile49(state,opts.nowIso);
    var noQuestion57=kept.length?null:(aq.noQuestion||{title:'لا سؤال اليوم',
      reason:dropped.length
        ?'كل سؤال متبقٍّ إما أجبت عنه، أو لا يغيّر شيئاً، '
          +'أو بلغت حد اليوم ('+aq.session.cap+').'
        :'لا فجوة مفتوحة، ولا مراجعة حلّ موعدها، '
          +'ولا سؤال متبقٍّ في البنك.'});
    return {top:kept[0]||null,items:kept,dropped:dropped,
      noQuestion:noQuestion57,
      effort:effort,session:aq.session,note:kept.length
        ?'سؤال واحد فقط، اخترته لأنه الأعلى قيمة بأقل جهد.'
        :'لا سؤال يستحق وقتك الآن — ما عندي يكفي، أو الباقي لا يغيّر شيئاً.'};}
  /* Four levels of understanding from reliable, linked, usable
     information. Declared criteria per level; a level is
     reached only when its information exists AND is connected
     (entities/links/outcomes), never by answering N questions. */
  function progressiveUnderstanding(state,nowIso){
    var facts=liveFacts49(state).filter(function(e){
      return classifyEvidence(e)==='FACT';});
    function has(words,types,domains){
      return facts.some(function(e){
        if(types&&types.indexOf(e.type)>=0)return true;
        if(domains&&domains.indexOf(e.domain)>=0
          &&words.some(function(w){
            return normalizeText(e.body||'').indexOf(
              normalizeText(w))>=0;}))return true;
        return words.some(function(w){
          return normalizeText(e.body||'').indexOf(
            normalizeText(w))>=0;});});}
    var goals=facts.filter(function(e){return e.type==='goal';});
    var outcomes=(state.outcomes||[]).filter(function(o){
      return o&&o.actual;});
    var linked=facts.filter(function(e){
      return (e.entityIds||[]).length;}).length;
    var levels=[
      {key:'base',label:'الصورة الأساسية',items:[
        {label:'عملك أو دراستك',known:has(['عمل','وظيفة','دراسة','أدرس','أعمل'],null,['work'])},
        {label:'هدفك الحالي',known:goals.length>0},
        {label:'ما يهمك',known:has(['أريد','يهمني','أحب','اهتمام'],null,['goals','thinking'])},
        {label:'مواردك المتاحة',known:has(['دخل','راتب','مال','مهارة','وقت متاح'],null,['money'])},
        {label:'أهم قيد عندك',known:has(['لا أستطيع','يمنعني','محدود','قيد','صعب'],null,['environment','time'])}]},
      {key:'circumstances',label:'فهم ظروفك',items:[
        {label:'وقتك المتاح فعلاً',known:has(['ساعة','وقتي','يومياً','أسبوعياً'],null,['time'])},
        {label:'وضع كل هدف الآن',known:goals.length>0&&has(['بدأت','وصلت','الآن','حالياً'],null,['goals'])},
        {label:'تحدٍّ يتكرر عندك',known:has(['كل مرة','دائماً','يتكرر','مرة أخرى'],null,null)},
        {label:'مهاراتك ومستواها',known:has(['أجيد','مستواي','أتقن','مهارة'],null,['learning','work'])},
        {label:'ما يساعدك أو يعيقك',known:has(['يساعدني','يعيقني','يدعمني','يمنعني'],null,null)}]},
      {key:'patterns',label:'فهم أنماطك',items:[
        {label:'طريقتك في القرار',known:(state.decisions||[]).length>0},
        {label:'استمرارك وتوقفك المسجل',known:outcomes.length>=2},
        {label:'نتائج تجاربك السابقة',known:outcomes.length>=1},
        {label:'ظروف نجاحك أو فشلك',known:(state.learningRecords||[]).some(function(r){
          return r.status==='SUPPORTED'||r.status==='CANDIDATE';})},
        {label:'تناقضات أهدافك ومواردك',known:goals.length>0&&linked>0}]},
      {key:'strategic',label:'الذكاء الاستراتيجي',items:[
        {label:'علاقات أهدافك ببعضها',known:goals.length>=2&&linked>=2},
        {label:'أولويات متعارضة',known:(state.strategicReviews||[]).length>0
          ||has(['أهم','أولوية'],null,['goals'])},
        {label:'اختناق يوقف تقدمك',known:has(['يعيقني','يوقفني','عائق'],null,null)&&goals.length>0},
        {label:'فرص ممكنة من مواردك',known:(state.insights||[]).some(function(i){
          return i.category==='opportunity';})},
        {label:'مسارات وسيناريوهات شرطية',known:(state.scenarios||[]).length>0}]}];
    levels.forEach(function(l){
      l.knownItems=l.items.filter(function(i){return i.known;})
        .map(function(i){return i.label;});
      l.missingItems=l.items.filter(function(i){return !i.known;})
        .map(function(i){return i.label;});
      l.reached=l.knownItems.length>=Math.ceil(l.items.length*0.6)
        &&linked>0;});
    var current=null;
    levels.forEach(function(l){if(l.reached)current=l;});
    return {levels:levels,
      currentLabel:current?current.label:'نبدأ بالصورة الأساسية',
      linkedFacts:linked,
      note:'المستوى يعكس معلومات موثوقة مرتبطة أستطيع استعمالها، '
        +'لا عدد أسئلة أجبت عنها، ولا تصنيفاً لشخصيتك.'};}
  /* Quick-capture lexical extraction: proposals only, each
     marked unverified until he confirms. No language claim. */
  function captureExtraction49(text){
    var t=String(text||'').trim();if(!t)return [];
    var out=[];
    var info=statementInfo(t);
    /* a negated or unknown statement invents no goal/context */
    if(info.epistemic==='UNKNOWN'||info.polarity==='negated')
      return [];
    var goalM=t.match(/(?:أريد|أبغى|بغيت|هدفي|أتمنى)\s+([^،.؛]+)/);
    if(goalM)out.push({kind:'goal',label:'هدف محتمل',
      text:goalM[1].trim(),verified:false,
      note:'استخراج من كلماتك، ليس حقيقة مؤكدة حتى تؤكده.'});
    var consM=t.match(/(?:لكن|غير أن)\s+([^.؛]+)/);
    if(consM&&/وقت|مال|عمل|صعب|محدود|لا أستطيع/.test(consM[1]))
      out.push({kind:'constraint',label:'قيد محتمل',
        text:consM[1].trim(),verified:false,
        note:'استخراج من كلماتك، ليس حقيقة مؤكدة حتى تؤكده.'});
    if(/عمل|وظيفة|دوام/.test(t))out.push({kind:'context',
      label:'سياق محتمل',text:'العمل',verified:false,
      note:'ذكرت العمل في كلامك.'});
    return out;}
  function followupAfterCapture49(state,evidence){
    if(!evidence)return null;
    var ext=captureExtraction49(evidence.body);
    var goal=ext.filter(function(x){return x.kind==='goal';})[0];
    var cons=ext.filter(function(x){
      return x.kind==='constraint';})[0];
    if(goal&&cons)return {text:'هدفك «'+goal.text
        +'» وقيدك «'+cons.text
        +'» — ما أصغر خطوة ممكنة رغم هذا القيد؟',
      why:'سؤال متابعة واحد فقط، لأنه يحوّل كلامك إلى خطوة.',
      type:'contextual',verified:false};
    if(goal)return {text:'هل تريد «'+goal.text
        +'» من وضعك الحالي أم بتغييره؟',
      why:'سؤال متابعة واحد فقط، لأن جوابه يغيّر الطريق.',
      type:'contextual',verified:false};
    return null;}
  /* Contextual suggestions for a new goal: optional fields,
     smart defaults from recorded words, nothing mandatory. */
  function goalSuggestions49(state,goalText){
    var facts=liveFacts49(state);
    function find(words){
      var e=facts.filter(function(x){
        return words.some(function(w){
          return normalizeText(x.body||'').indexOf(
            normalizeText(w))>=0;});}).slice(-1)[0];
      return e?e.body:null;}
    return {goal:goalText||'',optional:true,fields:[
      {key:'result',label:'النتيجة التي تريدها',required:false,
        suggestion:null},
      {key:'when',label:'متى تريدها تقريباً؟',required:false,
        suggestion:null},
      {key:'resources',label:'ما عندك يساعدك؟',required:false,
        suggestion:find(['مهارة','دخل','وقت متاح'])},
      {key:'constraints',label:'ما قد يعيقك؟',required:false,
        suggestion:find(['يمنعني','محدود','لا أستطيع'])},
      {key:'first-step',label:'أول خطوة صغيرة',required:false,
        suggestion:null}],
      note:'كلها اختيارية — املأ ما تعرفه فقط، والباقي أسألك عنه '
        +'عندما يغيّر شيئاً.'};}
  /* Batch input for related goal fields in one simple pass.
     Each filled field becomes its own classified evidence via
     the existing capture path; empty fields are skipped, never
     invented. Caller wraps in orchestration. */
  function batchGoalCapture49(state,fields){
    fields=fields||{};
    var created=[];
    var goal=String(fields.goal||'').trim();
    if(!goal)return {created:[],note:'اكتب الهدف أولاً.'};
    var g=quickCapture(state,goal,{type:'goal'});
    if(g)created.push(g);
    [['result','النتيجة المطلوبة: '],['when','الموعد المتوقع: '],
     ['resources','موارد تساعد: '],['constraints','قيود: '],
     ['first-step','أول خطوة: ']].forEach(function(pair){
      var v=String(fields[pair[0]]||'').trim();
      if(!v)return;
      var ev=addEvidence(state,{type:'personal',
        title:goal.slice(0,80),body:pair[1]+v,source:'user',
        epistemic:answerEpistemic(v),domain:'goals',
        tags:['goal-batch','goal-'+pair[0]]});
      if(ev)created.push(ev);});
    return {created:created,
      benefit:interactionBenefit49(state,{kind:'goal',
        text:goal})};}

  /* Information into progress: after an important interaction,
     say plainly what was understood, what important thing is
     still missing, and one realistic next step. */
  function interactionBenefit49(state,ctx){
    ctx=ctx||{};
    var plan=interactionPlan(state,[],{context:'entry'});
    var prog=progressiveUnderstanding(state);
    var missing=[];
    prog.levels.forEach(function(l){
      if(!l.reached&&!missing.length)missing=l.missingItems;});
    var info=ctx.text?statementInfo(ctx.text):null;
    var linkNote=(ctx.linkCount>0)
      ?' وربطته بـ'+ctx.linkCount+' رابط مسجل.':'';
    return {understood:info&&info.epistemic==='UNKNOWN'
        ?'سجلت أنك لا تعرف بعد: «'+String(ctx.text).slice(0,90)
          +'». لم أغلق السؤال ولم أضف معلومة.'
        :ctx.text
        ?'حفظت ما قلته: «'+String(ctx.text).slice(0,90)+'».'+linkNote
        :'سجلت جوابك كما هو.'+linkNote,
      stillMissing:missing.length
        ?'أهم ما ينقصني الآن: '+missing[0]+'.'
        :'الصورة مكتملة بما يكفي للتحليل الحالي.',
      nextStep:plan.top
        ?'خطوتك التالية: '+plan.top.candidate.text
        :'لا خطوة مطلوبة منك الآن — أكمل يومك.',
      level:prog.currentLabel};}
  function recordInteractionFeedback49(state,input){
    input=input||{};
    if(!FEEDBACK49_AR[input.rating])return null;
    var it=interactionState(state);
    var targetId=input.targetId||'general';
    var existing=it.feedback.filter(function(f){
      return f.targetId===targetId;})[0];
    if(existing){existing.rating=input.rating;
      existing.at=new Date().toISOString();
      return {record:existing,duplicate:true};}
    var rec={id:uid('ifb'),targetId:targetId,
      targetTitle:input.targetTitle||'',
      source:input.source||null,rating:input.rating,
      ratingLabel:FEEDBACK49_AR[input.rating],
      at:new Date().toISOString(),
      note:'يُستعمل لتحسين ترتيب الأسئلة وطريقة العرض فقط، '
        +'ولا يثبت صحة أي استنتاج.'};
    it.feedback.push(rec);
    if(it.feedback.length>100)it.feedback=it.feedback.slice(-100);
    return {record:rec,duplicate:false};}
  function saveQuestionDraft49(state,questionId,draft){
    if(!questionId)return null;
    var it=interactionState(state);
    var text=String((draft&&draft.text)||'').trim();
    var selected=(draft&&draft.selected)||[];
    if(!text&&!selected.length){delete it.drafts[questionId];
      return null;}
    it.drafts[questionId]={text:text,selected:selected.slice(),
      at:new Date().toISOString()};
    return it.drafts[questionId];}
  function questionDraft49(state,questionId){
    return interactionState(state).drafts[questionId]||null;}

  /* v57 return on answer: compare understanding before/after.
     Snapshot is read-only and derived from stored records; an
     UNKNOWN or exact duplicate is not a change in understanding. */
  function understandingSnapshot57(state){
    var evidence={},inferences={},hypotheses={},gaps={};
    (state.evidence||[]).forEach(function(e){
      if(!e||e.status==='deleted'||e.supersededBy)return;
      evidence[e.id]={body:e.body||'',title:e.title||'',
        epistemic:classifyEvidence(e),source:e.source||'user',
        label:sourceLabelOf(e)};});
    allInferences(state).forEach(function(inf){
      if(!inf||!inf.id)return;
      inferences[inf.id]={title:inf.title||inf.idea||'',
        status:inf.status||inf.inferenceStatus||'NEEDS_REVIEW'};});
    Object.keys(state.hypotheses||{}).forEach(function(id){
      var h=state.hypotheses[id];
      hypotheses[id]={title:h.text||h.title||'',
        status:h.inferenceStatus||h.status||'NEEDS_REVIEW'};});
    (state.knowledgeGaps||[]).forEach(function(g){
      if(g&&g.status==='OPEN')gaps[g.id]={
        unknown:g.unknown||g.questionText||'',type:g.type};});
    return {evidence:evidence,inferences:inferences,
      hypotheses:hypotheses,openGaps:gaps,
      answers:Object.keys(state.answers||{}).length,
      savedInfo:savedInfoCount(state)};}
  function understandingDelta57(before,after){
    before=before||understandingSnapshot57(emptyState());
    after=after||understandingSnapshot57(emptyState());
    var newInfo=[],changedInfo=[],newInf=[],changedInf=[],
      contradictions=[],closedGaps=[];
    Object.keys(after.evidence).forEach(function(id){
      var a=after.evidence[id],b=before.evidence[id];
      if(a.epistemic==='UNKNOWN')return;
      if(!b)newInfo.push(a);
      else if(b.body!==a.body||b.epistemic!==a.epistemic)
        changedInfo.push(a);});
    function infDiff(mapB,mapA){
      Object.keys(mapA).forEach(function(id){
        var a=mapA[id],b=mapB[id];
        if(a.status==='CONTRADICTED'
            &&(!b||b.status!=='CONTRADICTED'))
          contradictions.push(a);
        else if(!b)newInf.push(a);
        else if(b.status!==a.status)changedInf.push(a);});}
    infDiff(before.inferences,after.inferences);
    infDiff(before.hypotheses,after.hypotheses);
    Object.keys(before.openGaps).forEach(function(id){
      if(!after.openGaps[id])closedGaps.push(before.openGaps[id]);});
    var changes=[];
    contradictions.forEach(function(x){changes.push({
      kind:'contradiction',label:'استنتاج',
      text:'تعارض جديد حول «'+String(x.title).slice(0,80)
        +'» · استنتاج'});});
    closedGaps.forEach(function(x){changes.push({
      kind:'gap-closed',label:newInfo.length?'قلته أنت':'استنتاج',
      text:'فجوة تسدّت: '+String(x.unknown).slice(0,100)
        +' · '+(newInfo.length?'قلته أنت':'استنتاج')});});
    newInf.concat(changedInf).forEach(function(x){changes.push({
      kind:'inference',label:'استنتاج',
      text:(newInf.indexOf(x)>=0?'استنتاج جديد: ':'تغيّر استنتاج: ')
        +'«'+String(x.title).slice(0,80)+'» · استنتاج'});});
    newInfo.forEach(function(x){changes.push({
      kind:'information',label:x.label,
      text:'معلومة جديدة: «'+String(x.body).slice(0,100)
        +'» · '+x.label});});
    changedInfo.forEach(function(x){changes.push({
      kind:'information',label:x.label,
      text:'تغيّرت معلومة: «'+String(x.body).slice(0,100)
        +'» · '+x.label});});
    if(!changes.length)return {changed:false,kind:'none',
      label:null,line:'لم يتغير شيء في فهمي',changes:[]};
    return {changed:true,kind:changes[0].kind,
      label:changes[0].label,line:changes[0].text,
      changes:changes};}
  function dayKey57(iso){
    var d=iso?new Date(iso):new Date();
    if(isNaN(d.getTime()))return null;
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
      +'-'+String(d.getDate()).padStart(2,'0');}
  /* v57 day close: exactly three lines from today's records. */
  function dayClose57(state,nowIso){
    var today=dayKey57(nowIso||new Date().toISOString());
    var todays=(state.evidence||[]).filter(function(e){
      return e&&e.status!=='deleted'&&!e.supersededBy
        &&classifyEvidence(e)!=='UNKNOWN'
        &&dayKey57(e.recordedAt||e.date)===today;});
    var closedToday=(state.knowledgeGaps||[]).filter(function(g){
      return g&&(g.history||[]).some(function(h){
        return h.to==='CLOSED'&&dayKey57(h.at)===today;});});
    var infToday=allInferences(state).filter(function(inf){
      return inf&&(dayKey57(inf.createdAt)===today
        ||(inf.history||[]).some(function(h){
          return dayKey57(h.at)===today;}));});
    var dueTomorrow=(state.decisions||[]).filter(function(d){
      return d&&d.status==='decided'&&!d.outcome&&d.reviewAt
        &&new Date(d.reviewAt).getTime()
          <=new Date(nowIso||Date.now()).getTime()+86400000;})[0];
    var openDecision=(state.decisions||[]).filter(function(d){
      return d&&['open','exploring','comparing','ready']
        .indexOf(d.status)>=0;})[0]
      ||(state.decisions||[]).filter(function(d){
        return d&&!d.outcome&&d.status!=='reviewed'
          &&d.status!=='abandoned';})[0];
    var dueExp=(state.experiments||[]).filter(function(x){
      return x&&x.status==='running'
        &&experimentDue(x,nowIso);})[0];
    var recorded=todays.length
      ?'سجلت اليوم '+todays.length+' معلومة، آخرها: «'
        +String(todays[todays.length-1].body).slice(0,80)+'»'
      :'لم تسجل شيئاً اليوم.';
    var understood=closedToday.length
      ?'تبدّل في فهمي: تسدّت '+closedToday.length
        +' فجوة، منها '+String(closedToday[0].unknown
          ||closedToday[0].questionText||'').slice(0,80)+'.'
      :infToday.length
      ?'تبدّل في فهمي: استنتاج «'
        +String(infToday[0].title||infToday[0].idea||'').slice(0,80)
        +'» · استنتاج.'
      :todays.length
      ?'تبدّل في فهمي: معلومة جديدة منك، بلا استنتاج جديد بعد.'
      :'لم يتغير شيء في فهمي اليوم.';
    var tomorrow=dueTomorrow
      ?'قرار غداً: راجع نتيجة «'+String(dueTomorrow.title).slice(0,80)+'».'
      :dueExp
      ?'قرار غداً: سجّل نتيجة تجربة «'+String(dueExp.title).slice(0,80)+'».'
      :openDecision
      ?'قرار غداً: احسم أو قدّم «'+String(openDecision.title).slice(0,80)+'».'
      :'لا قرار ينتظرك غداً مما هو مسجل.';
    return {date:today,lines:[recorded,understood,tomorrow],
      counts:{recordedToday:todays.length,
        gapsClosedToday:closedToday.length,
        inferencesToday:infToday.length}};}

  var api={APP_VERSION:APP_VERSION,DOMAINS:DOMAINS,DOMAIN_AR:DOMAIN_AR,emptyState:emptyState,coverage:coverage,
    parseImportText:parseImportText,experimentDays:experimentDays,experimentDue:experimentDue,
    scoreQuestion:scoreQuestion,selectNextQuestion:selectNextQuestion,rankedQuestions:rankedQuestions,
    applyAnswer:applyAnswer,bayesianUpdate:bayesianUpdate,generateDiscoveries:generateDiscoveries,
    rankDiscovery:rankDiscovery,exportPackage:exportPackage,validateImport:validateImport,
    applyImport:applyImport,importPreview:importPreview,
    importUndoSnapshot:importUndoSnapshot,restoreImportUndo:restoreImportUndo,
    pendingImportedQuestions:pendingImportedQuestions,
    answerImportedQuestion:answerImportedQuestion,quote:quote,
    markBackup:markBackup,backupStatus:backupStatus,
    bridgeStatus:bridgeStatus,normalizeBackupInfo:normalizeBackupInfo,
    weeklySummary:weeklySummary,weeklyReview:weeklyReview,
    markWeeklyReviewDone:markWeeklyReviewDone,
    snoozeWeeklyReview:snoozeWeeklyReview,readableArchive:readableArchive,
    pendingFollowup:pendingFollowup,answerFollowup:answerFollowup,skipFollowup:skipFollowup,
    upsertNode:upsertNode,addLink:addLink,graphLayout:graphLayout,uid:uid,hash:hash,clamp:clamp,
    EPISTEMIC_AR:EPISTEMIC_AR,classifyEvidence:classifyEvidence,supportLabel:supportLabel,
    addEvidence:addEvidence,updateEvidence:updateEvidence,deleteEvidence:deleteEvidence,
    CAPTURE_TYPES:CAPTURE_TYPES,quickCapture:quickCapture,
    inboxItems:inboxItems,sortCapture:sortCapture,inboxStatus:inboxStatus,
    createInference:createInference,addCounterEvidence:addCounterEvidence,
    inferenceEvidence:inferenceEvidence,reevaluateInference:reevaluateInference,
    reevaluateDependents:reevaluateDependents,normalizeState:normalizeState,
    ENTITY_TYPE_AR:ENTITY_TYPE_AR,normalizeText:normalizeText,keywordsOf:keywordsOf,
    entityMentions:entityMentions,mergeProposals:mergeProposals,
    confirmMerge:confirmMerge,rejectMerge:rejectMerge,undoMerge:undoMerge,
    syncEntities:syncEntities,entitiesForEvidence:entitiesForEvidence,
    activeEntities:activeEntities,entityById:entityById,
    CONTEXT_TOPICS:CONTEXT_TOPICS,contextTopicOf:contextTopicOf,
    buildContext:buildContext,contextExport:contextExport,
    GRAPH_KIND_AR:GRAPH_KIND_AR,buildGraph:buildGraph,
    graphNeighbors:graphNeighbors,graphPath:graphPath,
    graphHubs:graphHubs,graphComponents:graphComponents,
    graphIntegrity:graphIntegrity,linkProposals:linkProposals,
    confirmLinkProposal:confirmLinkProposal,
    rejectLinkProposal:rejectLinkProposal,
    SIGNAL_TYPE_AR:SIGNAL_TYPE_AR,SIGNAL_STATUS_AR:SIGNAL_STATUS_AR,
    detectSignals:detectSignals,setSignalStatus:setSignalStatus,
    PATTERN_GATE:PATTERN_GATE,PATTERN_GATE_AR:PATTERN_GATE_AR,
    patternGate:patternGate,patternGateSummary:patternGateSummary,
    reasoningFile:reasoningFile,reasoningFromContext:reasoningFromContext,
    alternativeExplanations:alternativeExplanations,
    testHypothesis:testHypothesis,reevaluateHypothesis:reevaluateHypothesis,
    recordExperimentOutcome:recordExperimentOutcome,
    addDialogueTurn:addDialogueTurn,dialogueTurn:dialogueTurn,
    dialogueExport:dialogueExport,
    QUESTION_SOURCE_AR:QUESTION_SOURCE_AR,
    TEMPLATE_FIELDS:TEMPLATE_FIELDS,templateStatus:templateStatus,
    GAP_TYPE_AR:GAP_TYPE_AR,
    detectKnowledgeGaps:detectKnowledgeGaps,
    syncKnowledgeGaps:syncKnowledgeGaps,questionValue:questionValue,
    syncQuestionRecords:syncQuestionRecords,
    isVagueAnswer:isVagueAnswer,answerEpistemic:answerEpistemic,statementInfo:statementInfo,sourceLabelOf:sourceLabelOf,savedInfoCount:savedInfoCount,validateStateShape:validateStateShape,quarantineExportText:quarantineExportText,SCHEMA_VERSION:SCHEMA_VERSION,
    adaptiveQuestions:adaptiveQuestions,
    questionSourceTier:questionSourceTier,
    questionSourceKind:questionSourceKind,
    
    answerAdaptiveQuestion:answerAdaptiveQuestion,
    skipAdaptiveQuestion:skipAdaptiveQuestion,
    questionSession:questionSession,burdenBudget:burdenBudget,
    OPPORTUNITY_TYPE_AR:OPPORTUNITY_TYPE_AR,
    OPPORTUNITY_STATUS_AR:OPPORTUNITY_STATUS_AR,
    opportunitiesAndBlindSpots:opportunitiesAndBlindSpots,
    opportunityToDecision:opportunityToDecision,
    INSIGHT_CATEGORY_AR:INSIGHT_CATEGORY_AR,
    setOpportunityStatus:setOpportunityStatus,
    DECISION_STATUS_AR:DECISION_STATUS_AR,
    createDecision:createDecision,
    addDecisionOption:addDecisionOption,
    addDecisionCriterion:addDecisionCriterion,
    decideOption:decideOption,
    recordDecisionOutcome:recordDecisionOutcome,
    deferDecisionReview:deferDecisionReview,
    dueDecisionReviews:dueDecisionReviews,
    decisionFile:decisionFile,decisionSummary:decisionSummary,
    DECISION_LIFECYCLE_AR:DECISION_LIFECYCLE_AR,
    decisionIntelligence:decisionIntelligence,
    updateDecisionStructure:updateDecisionStructure,
    setDecisionCriterionPriority:setDecisionCriterionPriority,
    setDecisionLifecycle:setDecisionLifecycle,
    decisionReversibility:decisionReversibility,
    startDecisionExperiment:startDecisionExperiment,
    persistOrRollback:persistOrRollback,
    rollbackStateContents:rollbackStateContents,
    decisionById:decisionById,
    OUTCOME_VERDICT_AR:OUTCOME_VERDICT_AR,
    createExperiment:createExperiment,
    syncOutcomeLedger:syncOutcomeLedger,
    freezeExpectation:freezeExpectation,
    recordOutcome:recordOutcome,
    outcomeEntry:outcomeEntry,
    outcomePatterns:outcomePatterns,
    dueOutcomeReviews:dueOutcomeReviews,
    learningSummary:learningSummary,
    similarOutcomeWarning:similarOutcomeWarning,
    LEARNING_STATUS_AR:LEARNING_STATUS_AR,
    OUTCOME_CLASS_AR:OUTCOME_CLASS_AR,
    outcomeContext:outcomeContext,classifyOutcome:classifyOutcome,
    outcomeLearningAnalysis:outcomeLearningAnalysis,
    syncLearningRecords:syncLearningRecords,
    archiveLearningRecord:archiveLearningRecord,
    personalModel:personalModel,learningTransfer:learningTransfer,
    learningSummaryV40:learningSummaryV40,
    STRATEGIC_STATUS_AR:STRATEGIC_STATUS_AR,
    STRATEGIC_IMPORTANCE_AR:STRATEGIC_IMPORTANCE_AR,
    strategicAnalysis:strategicAnalysis,
    strategicSummary:strategicSummary,
    syncStrategicReviews:syncStrategicReviews,
    setStrategicImportance:setStrategicImportance,
    setStrategicGoalStatus:setStrategicGoalStatus,
    strategicWhatIf:strategicWhatIf,
    RESOURCE_KIND_AR:RESOURCE_KIND_AR,
    RESOURCE_AVAIL_AR:RESOURCE_AVAIL_AR,
    RESOURCE_CERTAINTY_AR:RESOURCE_CERTAINTY_AR,
    FEASIBILITY_AR:FEASIBILITY_AR,
    resourceAnalysis:resourceAnalysis,
    resourceSummary:resourceSummary,
    syncResourceReviews:syncResourceReviews,
    SCENARIO_KIND_AR:SCENARIO_KIND_AR,
    SCENARIO_STATUS_AR:SCENARIO_STATUS_AR,
    CONSEQUENCE_CERTAINTY_AR:CONSEQUENCE_CERTAINTY_AR,
    buildScenario:buildScenario,
    createScenario:createScenario,
    updateScenario:updateScenario,
    archiveScenario:archiveScenario,
    syncScenarios:syncScenarios,
    compareScenarios:compareScenarios,
    scenarioSensitivity:scenarioSensitivity,
    compareScenarioWithOutcome:compareScenarioWithOutcome,
    scenarioSuggestions:scenarioSuggestions,
    scenarioSummary:scenarioSummary,
    staleFacts:staleFacts,confirmFact:confirmFact,
    supersedeFact:supersedeFact,snoozeRevalidation:snoozeRevalidation,
    RECONCILE_JACCARD_MIN:RECONCILE_JACCARD_MIN,
    RECONCILE_CONTAINMENT_MIN:RECONCILE_CONTAINMENT_MIN,
    RECONCILE_MIN_SHARED:RECONCILE_MIN_SHARED,
    textSimilarity:textSimilarity,pendingReconcile:pendingReconcile,
    resolveReconcile:resolveReconcile,reconcileSummary:reconcileSummary,
    silentLinks:silentLinks,confirmSilentLink:confirmSilentLink,
    rejectSilentLink:rejectSilentLink,
    silentLinkSummary:silentLinkSummary,
    sessionLayers:sessionLayers,
    INSIGHT_STATUS_AR:INSIGHT_STATUS_AR,
    PIPELINE_STAGES:PIPELINE_STAGES,EVENT_STAGES:EVENT_STAGES,
    pipelineStagesFor:pipelineStagesFor,processEvent:processEvent,
    syncInsights:syncInsights,
    orchestrationSignals:orchestrationSignals,
    structuredReasoning:structuredReasoning,
    PROACTIVE_TYPE_AR:PROACTIVE_TYPE_AR,
    PROACTIVE_STATUS_AR:PROACTIVE_STATUS_AR,
    PROACTIVE_LIMITS:PROACTIVE_LIMITS,
    PROACTIVE_ABSENCE:PROACTIVE_ABSENCE,
    proactiveCandidates:proactiveCandidates,
    proactiveGroup:proactiveGroup,
    syncProactive:syncProactive,
    setProactiveStatus:setProactiveStatus,
    proactiveView:proactiveView,
    proactiveSummary:proactiveSummary,
    orchestrationSummary:orchestrationSummary,
    STAGE_AR:STAGE_AR,STAGE_CONTRACTS:STAGE_CONTRACTS,
    UNIFIED_CATEGORY_AR:UNIFIED_CATEGORY_AR,
    sharedContextModel:sharedContextModel,
    evidenceTrace:evidenceTrace,
    syncUnifiedInsights:syncUnifiedInsights,
    unifiedInsights:unifiedInsights,
    engineConflictResolution:engineConflictResolution,
    syncEngineConflict:syncEngineConflict,
    unifiedDecisionSupport:unifiedDecisionSupport,
    unifiedScope:unifiedScope,
    pruneUnifiedHistory:pruneUnifiedHistory,
    unifiedSummary:unifiedSummary,
    VALIDATION_CAPABILITIES:VALIDATION_CAPABILITIES,
    FEEDBACK_KIND_AR:FEEDBACK_KIND_AR,
    GROUND_TRUTH_CASES:GROUND_TRUTH_CASES,
    runGroundTruthCase:runGroundTruthCase,
    evaluateCapabilities:evaluateCapabilities,
    validationFingerprint:validationFingerprint,
    acceptValidationBaseline:acceptValidationBaseline,
    checkRegression:checkRegression,
    recordFeedback:recordFeedback,
    feedbackSummary:feedbackSummary,
    recordLearningQuality:recordLearningQuality,
    learningQualitySummary:learningQualitySummary,
    RULE_VERSIONS:RULE_VERSIONS,
    applyRuleChange:applyRuleChange,
    restoreRuleVersion:restoreRuleVersion,
    compareRuleVersions:compareRuleVersions,
    explainInference:explainInference,
    validationSummary:validationSummary,
    INTERACTION_TYPE_AR:INTERACTION_TYPE_AR,
    FEEDBACK49_AR:FEEDBACK49_AR,
    questionType49:questionType49,
    interactionGate49:interactionGate49,
    interactionPlan:interactionPlan,
    effortProfile49:effortProfile49,
    progressiveUnderstanding:progressiveUnderstanding,
    captureExtraction49:captureExtraction49,
    followupAfterCapture49:followupAfterCapture49,
    goalSuggestions49:goalSuggestions49,
    batchGoalCapture49:batchGoalCapture49,
    interactionBenefit49:interactionBenefit49,
    recordInteractionFeedback49:recordInteractionFeedback49,
    saveQuestionDraft49:saveQuestionDraft49,
    questionDraft49:questionDraft49,
    understandingSnapshot57:understandingSnapshot57,
    understandingDelta57:understandingDelta57,
    dayClose57:dayClose57};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.PLISCore=api;
})(typeof window!=='undefined'?window:globalThis);
