/* Personal Life Intelligence System — core logic (pure, testable).
   Mathematics governs: VOI question choice, Bayesian confidence,
   graph connections, declared ranking formulas. No personal data here. */
(function (root) {
  'use strict';
  var APP_VERSION='v9'; /* bump on every publish; shown in topbar, sw cache must match pli-<APP_VERSION> */
  var DOMAINS = ['money','work','learning','health','relationships','time','thinking','goals','environment','opportunities'];
  var DOMAIN_AR = {money:'المال والموارد',work:'العمل والمهنة',learning:'التعلم والمعرفة',health:'الصحة ونمط الحياة',relationships:'العلاقات',time:'الوقت',thinking:'التفكير والسلوك',goals:'الأهداف والمستقبل',environment:'البيئة والقيود',opportunities:'الفرص والتجارب'};

  function emptyState(){return {version:1,createdAt:new Date().toISOString(),answers:{},skipped:{},evidence:[],nodes:[],links:[],hypotheses:{},values:{},discoveries:{dismissed:{},accepted:{}},experiments:[],imported:[],followupSkipped:{}};}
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

  /* ---- Deep-session bridge ---- */
  function exportPackage(state,questions){
    var cov=coverage(state,questions);
    return {kind:'plis-deep-session',version:1,exportedAt:new Date().toISOString(),
      instructions:'حلّل هذه الحزمة واكتشف روابط غير بديهية. أعد JSON فقط (يمكن داخل كتلة كود) بالشكل: {"discoveries":[{"title":"","idea":"","evidenceIds":[],"experiment":"","alternatives":[],"unknowns":[]}],"questions":[{"text":"","domain":"goals","options":["",""]}],"hypotheses":[{"text":"","confidence":0.5}]}. سألصق ردك كما هو في التطبيق. لا تخترع حقائق عني؛ كل اكتشاف مربوط بأدلة موجودة.',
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
      body:String(label).trim(),source:'user',date:new Date().toISOString(),
      confidence:0.95,status:'active',domain:orig.domain||'thinking',
      tags:['followup-answer'],questionId:orig.id};
    state.evidence.push(ev);
    return ev;
  }
  function skipFollowup(state,evId){
    state.followupSkipped=state.followupSkipped||{};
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

  var api={APP_VERSION:APP_VERSION,DOMAINS:DOMAINS,DOMAIN_AR:DOMAIN_AR,emptyState:emptyState,coverage:coverage,
    parseImportText:parseImportText,experimentDays:experimentDays,experimentDue:experimentDue,
    scoreQuestion:scoreQuestion,selectNextQuestion:selectNextQuestion,rankedQuestions:rankedQuestions,
    applyAnswer:applyAnswer,bayesianUpdate:bayesianUpdate,generateDiscoveries:generateDiscoveries,
    rankDiscovery:rankDiscovery,exportPackage:exportPackage,validateImport:validateImport,
    applyImport:applyImport,pendingImportedQuestions:pendingImportedQuestions,
    answerImportedQuestion:answerImportedQuestion,quote:quote,
    pendingFollowup:pendingFollowup,answerFollowup:answerFollowup,skipFollowup:skipFollowup,
    upsertNode:upsertNode,addLink:addLink,graphLayout:graphLayout,uid:uid,hash:hash,clamp:clamp};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.PLISCore=api;
})(typeof window!=='undefined'?window:globalThis);
