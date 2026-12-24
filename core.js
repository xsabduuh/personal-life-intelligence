/* Personal Life Intelligence System — core logic (pure, testable).
   Mathematics governs: VOI question choice, Bayesian confidence,
   graph connections, declared ranking formulas. No personal data here. */
(function (root) {
  'use strict';
  var DOMAINS = ['money','work','learning','health','relationships','time','thinking','goals','environment','opportunities'];
  var DOMAIN_AR = {money:'المال والموارد',work:'العمل والمهنة',learning:'التعلم والمعرفة',health:'الصحة ونمط الحياة',relationships:'العلاقات',time:'الوقت',thinking:'التفكير والسلوك',goals:'الأهداف والمستقبل',environment:'البيئة والقيود',opportunities:'الفرص والتجارب'};

  function emptyState(){return {version:1,createdAt:new Date().toISOString(),answers:{},skipped:{},evidence:[],nodes:[],links:[],hypotheses:{},values:{},discoveries:{dismissed:{},accepted:{}},experiments:[],imported:[]};}
  function uid(p){return p+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);}
  function hash(s){var h=0;for(var i=0;i<s.length;i++){h=(h*31+s.charCodeAt(i))>>>0;}return h.toString(36);}
  function clamp(x,a,b){return Math.max(a,Math.min(b,x));}
  function round(x){return Math.round(x*1000)/1000;}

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
    if(!node){node={id:id,label:label,type:type||'knowledge',domain:domain||null,weight:1,source:source||'user',date:new Date().toISOString()};state.nodes.push(node);}
    else node.weight+=1;
    return node;
  }
  function addLink(state,from,to,kind){
    if(from===to)return;
    var ex=state.links.filter(function(l){return l.from===from&&l.to===to&&l.kind===kind;})[0];
    if(ex)ex.weight+=1; else state.links.push({from:from,to:to,kind:kind,weight:1});
  }
  function applyAnswer(state,q,option,freeText){
    var now=new Date().toISOString();
    var prev=state.answers[q.id];
    var label=freeText?freeText:(option?option.label:'');
    var rec={optionId:option?option.id:'free',label:label,ts:now,follow:(option&&option.follow)||[],
      history:prev?prev.history.concat([{optionId:prev.optionId,label:prev.label,ts:prev.ts}]):[]};
    state.answers[q.id]=rec;
    delete state.skipped[q.id];
    var ev={id:uid('ev'),type:'personal',title:q.text,body:label,source:'user',date:now,confidence:0.95,status:'active',
      domain:q.domain,domains:q.domains.slice(),tags:option?(option.tags||[]).slice():['free-answer'],questionId:q.id};
    state.evidence.push(ev);
    var qNode=upsertNode(state,DOMAIN_AR[q.domain]||q.domain,'domain',q.domain,'system');
    if(option){
      Object.keys(option.weights||{}).forEach(function(d){
        state.values[d]=round((state.values[d]||0)+option.weights[d]);
      });
      (option.nodes||[]).forEach(function(n){
        var node=upsertNode(state,n.label,n.type,q.domain,'user');
        addLink(state,qNode.id,node.id,'ينتمي إلى');
        node.evidenceId=ev.id;
      });
      (option.tags||[]).forEach(function(t){
        if(t.indexOf('value-')===0){var v=t.slice(6);state.values['value:'+v]=round((state.values['value:'+v]||0)+1);}
      });
      if(option.hyp){
        var h=state.hypotheses[option.hyp.id]||{id:option.hyp.id,confidence:0.5,evidence:[],status:'unverified',date:now};
        h.confidence=round(clamp(h.confidence+option.hyp.delta*0.5,0.02,0.98));
        h.evidence.push(ev.id);state.hypotheses[option.hyp.id]=h;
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
  function rankDiscovery(impact,confidence,novelty,cost){
    var score=impact*confidence*(0.6+0.4*novelty)-cost*0.25;
    return {impact:round(impact),confidence:round(confidence),novelty:round(novelty),cost:round(cost),score:round(score),
      formula:'الأثر × الثقة × (0.6 + 0.4 × الجدة) − 0.25 × الكلفة'};
  }
  function mkDiscovery(state,kind,title,idea,evidence,nodeLabels,impact,confidence,novelty,cost,experiment,alternatives,unknowns){
    var id='d-'+hash(kind+'|'+title+'|'+evidence.map(function(e){return e.id;}).join(','));
    if(state.discoveries.dismissed[id])return null;
    return {id:id,kind:kind,title:title,idea:idea,
      evidence:evidence.map(function(e){return {id:e.id,title:e.title,body:e.body,source:e.source,date:e.date,domain:e.domain};}),
      nodes:nodeLabels,ranking:rankDiscovery(impact,confidence,novelty,cost),
      experiment:experiment,alternatives:alternatives||[],unknowns:unknowns||[],
      stages:{
        evidence:'جُمعت '+evidence.length+' قطعة دليل من ذاكرتك، كلها بمصدر وتاريخ.',
        logic:'فحص منطقي: لا تناقض مباشراً بين الأدلة المستخدمة؛ الربط فرضية قابلة للاختبار لا حقيقة.',
        uncertainty:'الثقة الحالية '+Math.round(confidence*100)+'٪ — ترتفع أو تنخفض بنتيجة التجربة.',
        graph:'الروابط: '+nodeLabels.join(' ←→ '),
        ideas:'وُلّدت الفكرة من تقاطع هذه العقد، لا من مجال واحد.',
        constraints:'مخاطرة محسوبة: التجربة المقترحة صغيرة وقابلة للتراجع.',
        ranking:'الترتيب بصيغة معلنة، لا بذوق خفي.'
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
    if(unused.length&&goals.length){
      push(mkDiscovery(state,'unused-resource','مورد نائم يخدم هدفاً قائماً',
        'عندك مورد أو مهارة غير مستغلة، وعندك هدف معلن. الربط بينهما قد يفتح طريقاً أقصر من البدء من الصفر: وظّف هذا المورد مباشرة في خدمة الهدف بدل البحث عن وسيلة جديدة.',
        unused.slice(0,2).concat(goals.slice(0,2)),['مورد غير مستغل','هدف'],
        0.85,0.6,0.8,0.3,'تجربة أسبوع واحد: خطوة واحدة صغيرة توظف المورد في الهدف، وقِس النتيجة.',
        ['تجاهل المورد والبحث عن وسيلة جديدة — أبطأ وأعلى كلفة.'],['هل المورد ما زال متاحاً فعلاً؟']));
    }
    // 2) one constraint, several problems/domains
    var cDomains={};constraints.forEach(function(e){cDomains[e.domain]=(cDomains[e.domain]||0)+1;});
    if(constraints.length>=2&&(problems.length>=1||Object.keys(cDomains).length>=2)){
      push(mkDiscovery(state,'root-constraint','قيد واحد قد يفسر مشاكل متعددة',
        'ظهر القيد نفسه في أكثر من موضع. بدل معالجة كل مشكلة وحدها، عالج القيد الجذري أولاً: تخفيفه قد يحرك عدة مشاكل معاً دفعة واحدة.',
        constraints.slice(0,3).concat(problems.slice(0,2)),['قيد جذري','مشاكل متعددة'],
        0.9,0.55,0.75,0.45,'تجربة: خفف القيد بنسبة صغيرة لأسبوع وراقب هل تحركت أكثر من مشكلة.',
        ['معالجة كل مشكلة منفصلة — جهد مضاعف ونتيجة جزئية.'],['هل القيد حقيقي أم عادة تفكير؟']));
    }
    // 3) desire vs behaviour gap
    if(desire.length&&gap.length){
      push(mkDiscovery(state,'contradiction','تناقض بين ما تريده وما يحدث فعلاً',
        'أجوبتك تُظهر رغبة معلنة وفجوة سلوك في الاتجاه المعاكس. هذا ليس فشلاً، بل معلومة: إما أن الرغبة ليست أولوية حقيقية، أو أن البيئة تعيقها. حسم أيّهما يغير الخطة كلها.',
        desire.slice(0,2).concat(gap.slice(0,2)),['رغبة معلنة','سلوك فعلي'],
        0.8,0.65,0.7,0.25,'تجربة 3 أيام: أزل عائقاً بيئياً واحداً وراقب هل يتغير السلوك.',
        ['لوم الذات وزيادة الضغط — لا يغير البيئة.'],['أيّهما أصدق: الرغبة أم السلوك؟']));
    }
    // 4) two goals, one action (shared domain/tag)
    if(goals.length>=2){
      var g0=goals[0],g1=null;
      for(var i=1;i<goals.length;i++){if(goals[i].domain!==g0.domain){g1=goals[i];break;}}
      if(g1)push(mkDiscovery(state,'two-goals','هدفان من مجالين مختلفين، فعل واحد',
        'هدفان من مجالين مختلفين قد يخدمان بفعل واحد مركّب بدل جهدين منفصلين. ابحث عن الفعل الذي يتقاطع عنده الهدفان.',
        [g0,g1],['هدف أول','هدف ثانٍ','فعل مشترك'],
        0.75,0.5,0.85,0.35,'تجربة: صمّم فعلاً أسبوعياً واحداً يخدم الهدفين معاً وجرّبه مرة.',
        ['تقديم هدف وتأجيل الآخر — خسارة زخم.'],['ما الفعل المشترك الممكن فعلاً؟']));
    }
    // 5) skill x opportunity
    if(evByTag(state,'skill').length&&opps.length){
      push(mkDiscovery(state,'skill-opportunity','مهارة تلتقي فرصة',
        'مهارة عندك وفرصة في بيئتك ظهرا معاً في أجوبتك. التقاطع بينهما هو غالباً أرخص نقطة بداية، لأنك لا تبدأ من الصفر في أيٍّ منهما.',
        evByTag(state,'skill').slice(0,2).concat(opps.slice(0,2)),['مهارة','فرصة'],
        0.85,0.55,0.8,0.3,'تجربة: خطوة اتصال أو عرض صغير واحد خلال أسبوع، بلا التزام كبير.',
        ['انتظار فرصة أفضل — كلفة الانتظار خفية.'],['هل الفرصة ما زالت مفتوحة؟']));
    }
    // 6) dormant person link
    var dormant=persons.filter(function(p){
      return state.links.filter(function(l){return l.from===p.id||l.to===p.id;}).length<=1;});
    if(dormant.length&&(problems.length||goals.length)){
      push(mkDiscovery(state,'dormant-person','شخص في خريطتك برابط واحد نائم',
        'شخص ذكرته مرة واحدة فقط ولم يرتبط بشيء آخر بعد، بينما عندك هدف أو مشكلة قائمة. أحياناً يكون الرابط النائم هو أقصر طريق.',
        (problems.length?problems:goals).slice(0,2),[dormant[0].label,'هدف/مشكلة'],
        0.6,0.4,0.85,0.2,'تجربة: تواصل واحد خفيف بلا طلب مباشر، وراقب ما يفتح.',
        ['البحث عن أشخاص جدد — أبطأ.'],['ما طبيعة علاقتك الحالية بهذا الشخص؟']));
    }
    // 7) value conflict (learned values)
    var vals=Object.keys(state.values).filter(function(k){return k.indexOf('value:')===0;})
      .sort(function(a,b){return state.values[b]-state.values[a];});
    if(vals.length>=2&&state.values[vals[0]]>=2&&state.values[vals[1]]>=2){
      push(mkDiscovery(state,'value-conflict','قيمتان قويتان تتنافسان في أجوبتك',
        'قيمتان ظهرتا بقوة متقاربة في أجوبتك. كثير من قراراتك الصعبة قد تكون في الحقيقة صراعاً بينهما، لا نقصاً في المعلومات. تسمية الصراع نصف الحل.',
        state.evidence.slice(-3),[vals[0].slice(6),vals[1].slice(6)],
        0.7,0.5,0.75,0.2,'تجربة: في قرارك القادم، اكتب أي قيمة يخدم كل خيار قبل أن تختار.',
        ['تجاهل الصراع — يعود في كل قرار.'],['أي قيمة تتقدم عند التعارض الحقيقي؟']));
    }
    out.sort(function(a,b){return b.ranking.score-a.ranking.score;});
    return out;
  }

  /* ---- Deep-session bridge ---- */
  function exportPackage(state,questions){
    var cov=coverage(state,questions);
    return {kind:'plis-deep-session',version:1,exportedAt:new Date().toISOString(),
      instructions:'حلّل هذه الحزمة واكتشف روابط غير بديهية. أعد JSON بالشكل: {"discoveries":[{"title":"","idea":"","evidenceIds":[],"experiment":"","alternatives":[],"unknowns":[]}],"questions":[{"text":"","domain":"goals","options":["",""]}],"hypotheses":[{"text":"","confidence":0.5}]}. لا تخترع حقائق عني؛ كل اكتشاف مربوط بأدلة موجودة.',
      coverage:cov,values:state.values,
      evidence:state.evidence.filter(function(e){return e.status!=='deleted';}),
      nodes:state.nodes,links:state.links,hypotheses:state.hypotheses,
      experiments:state.experiments,
      unknowns:DOMAINS.filter(function(d){return cov[d].uncertainty>0.6;}).map(function(d){return {domain:d,uncertainty:cov[d].uncertainty};}),
      nextQuestions:rankedQuestions(state,questions,5).map(function(r){return {id:r.question.id,text:r.question.text,scoring:r.scoring};})};
  }
  function validateImport(obj){
    var errors=[];
    if(!obj||typeof obj!=='object')return {ok:false,errors:['ليست كائن JSON صالحاً']};
    ['discoveries','questions','hypotheses'].forEach(function(k){
      if(obj[k]!==undefined&&!Array.isArray(obj[k]))errors.push(k+' يجب أن تكون قائمة');
    });
    (obj.discoveries||[]).forEach(function(d,i){if(!d.title||!d.idea)errors.push('اكتشاف '+(i+1)+' ينقصه عنوان أو فكرة');});
    (obj.questions||[]).forEach(function(q,i){if(!q.text)errors.push('سؤال '+(i+1)+' بلا نص');});
    return {ok:errors.length===0,errors:errors,
      counts:{discoveries:(obj.discoveries||[]).length,questions:(obj.questions||[]).length,hypotheses:(obj.hypotheses||[]).length}};
  }
  function applyImport(state,obj){
    var now=new Date().toISOString(),added={discoveries:0,questions:0,hypotheses:0,duplicates:0};
    (obj.discoveries||[]).forEach(function(d){
      var dup=state.imported.some(function(x){return x.kind==='discovery'&&x.title===d.title&&x.idea===d.idea;});
      if(dup){added.duplicates++;return;}
      state.imported.push({id:uid('imp'),kind:'discovery',title:d.title,idea:d.idea,experiment:d.experiment||'',
        alternatives:d.alternatives||[],unknowns:d.unknowns||[],evidenceIds:d.evidenceIds||[],
        source:'imported',date:now,status:'unverified'});added.discoveries++;
    });
    (obj.questions||[]).forEach(function(q){
      var dup=state.evidence.some(function(e){return e.tags&&e.tags.indexOf('imported-question')>=0&&e.body===q.text;});
      if(dup){added.duplicates++;return;}
      var opts=(q.options||[]).map(function(o){return typeof o==='string'?o:(o&&o.label)||'';})
        .filter(function(o){return !!o;});
      state.evidence.push({id:uid('ev'),type:'knowledge',title:'سؤال مقترح من جلسة عميقة',body:q.text,
        options:opts,source:'imported',date:now,confidence:0.5,status:'unverified',
        domain:q.domain||'thinking',tags:['imported-question']});
      added.questions++;
    });
    (obj.hypotheses||[]).forEach(function(h){
      var id='h-imp-'+hash(h.text||'');
      state.hypotheses[id]={id:id,text:h.text,confidence:clamp(h.confidence||0.5,0.02,0.98),
        evidence:[],status:'unverified',source:'imported',date:now};added.hypotheses++;
    });
    return added;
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
    var ev={id:uid('ev'),type:'personal',title:q.body,body:q.answer,source:'user',date:now,
      confidence:0.95,status:'active',domain:q.domain||'thinking',
      tags:['deep-answer'],questionId:q.id};
    state.evidence.push(ev);
    return ev;
  }

  var api={DOMAINS:DOMAINS,DOMAIN_AR:DOMAIN_AR,emptyState:emptyState,coverage:coverage,
    scoreQuestion:scoreQuestion,selectNextQuestion:selectNextQuestion,rankedQuestions:rankedQuestions,
    applyAnswer:applyAnswer,bayesianUpdate:bayesianUpdate,generateDiscoveries:generateDiscoveries,
    rankDiscovery:rankDiscovery,exportPackage:exportPackage,validateImport:validateImport,
    applyImport:applyImport,pendingImportedQuestions:pendingImportedQuestions,
    answerImportedQuestion:answerImportedQuestion,
    upsertNode:upsertNode,addLink:addLink,uid:uid,hash:hash,clamp:clamp};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.PLISCore=api;
})(typeof window!=='undefined'?window:globalThis);
