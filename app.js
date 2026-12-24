/* Personal Life Intelligence System v2 — وجه بسيط، محرك عميق.
   خطوتك الآن: بطاقة واحدة. الاكتشاف بثلاثة أسطر، والدليل خلف زر.
   البيانات كما هي في v1: نفس IndexedDB ونفس شكل الحالة. */
(function(){
'use strict';
var C=window.PLISCore, QUESTIONS=window.QUESTIONS||[];
var state=C.emptyState();
var _vb=document.getElementById('app-version'); if(_vb&&C.APP_VERSION)_vb.textContent=C.APP_VERSION;
var currentSec='now', memSearch='', selectedNode=null;
var homeMode=null; /* null | 'question' | 'capture' | 'impq' | 'followup' */
var impqDismissed=false; /* «ليس الآن» لهذه الجلسة فقط، يعود عند الفتح القادم */
var followupDismissed=false; /* نفس الشيء لسؤال «لماذا؟» الأعمق */

/* ---------- IndexedDB (نفس v1 تماماً) ---------- */
function idb(){return new Promise(function(res,rej){
  var r=indexedDB.open('plis-db',1);
  r.onupgradeneeded=function(){r.result.createObjectStore('kv');};
  r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
function save(){return idb().then(function(db){return new Promise(function(res,rej){
  var tx=db.transaction('kv','readwrite');tx.objectStore('kv').put(JSON.stringify(state),'state');
  tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});}).catch(function(e){toast('تعذر الحفظ: '+e.message);});}
function load(){return idb().then(function(db){return new Promise(function(res){
  var rq=db.transaction('kv').objectStore('kv').get('state');
  rq.onsuccess=function(){if(rq.result){try{state=Object.assign(C.emptyState(),JSON.parse(rq.result));}catch(e){}}res();};
  rq.onerror=function(){res();};});}).catch(function(){});}

/* ---------- helpers ---------- */
function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function toast(msg){var t=$('#toast');t.textContent=msg;t.classList.add('show');
  clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('show');},3000);}
function fmtDate(iso){try{return new Date(iso).toLocaleDateString('ar-MA',{dateStyle:'medium'});}catch(e){return iso;}}
function firstSentences(text,n){
  var parts=String(text||'').split(/(?<=[.。؟!])\s+/).filter(Boolean);
  return parts.slice(0,n||2).join(' ')||String(text||'');}
function download(name,text){var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);},4000);}
function pickFile(cb){var i=document.createElement('input');i.type='file';i.accept='.json,application/json';
  i.onchange=function(){var f=i.files[0];if(!f)return;f.text().then(cb);};i.click();}
function copyText(text,okMsg){
  function fallback(){
    var ta=document.createElement('textarea');ta.value=text;
    ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);
    ta.focus();ta.select();
    var done=false;try{done=document.execCommand('copy');}catch(e){}
    document.body.removeChild(ta);
    toast(done?okMsg:'تعذر النسخ. استعمل زر تنزيل الملف.');}
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(function(){toast(okMsg);},fallback);
  }else fallback();}
function daysWord(n){
  if(n===0)return 'بدأتها اليوم';
  if(n===1)return 'بدأتها أمس';
  if(n===2)return 'بدأتها قبل يومين';
  return 'بدأتها قبل '+n+' أيام';}

/* ---------- navigation: 3 أقسام فقط ---------- */
document.querySelectorAll('#dock button').forEach(function(b){
  b.addEventListener('click',function(){show(b.dataset.sec);});});
function show(sec){currentSec=sec;homeMode=null;
  document.querySelectorAll('#dock button').forEach(function(b){b.classList.toggle('active',b.dataset.sec===sec);});
  document.querySelectorAll('.section').forEach(function(s){s.classList.remove('active');});
  $('#sec-'+sec).classList.add('active');render();window.scrollTo(0,0);}
function render(){
  if(currentSec==='now')renderNow();
  else if(currentSec==='discoveries')renderDiscoveries();
  else renderMemory();
}

/* ---------- ما هي الخطوة الآن؟ ---------- */
function runningExperiment(){
  return state.experiments.filter(function(x){return x.status==='running';}).slice(-1)[0]||null;}
function importedDiscoveries(){
  return (state.imported||[]).filter(function(d){return d.kind==='discovery'
    &&!state.discoveries.dismissed[d.id]
    &&!state.experiments.some(function(x){return x.discoveryId===d.id;});});}
function localDiscoveries(){
  if(Object.keys(state.answers).length<8)return[];
  return C.generateDiscoveries(state,QUESTIONS);}

/* ---------- سؤال واحد، أزرار كبيرة ---------- */
function questionHTML(sel){
  var q=sel.question,s=sel.scoring;
  var h='<p class="step-title">'+esc(q.text)+'</p>';
  q.options.forEach(function(o,i){
    h+='<button class="opt" data-answer="'+esc(q.id)+'" data-opt="'+i+'">'+esc(o.label)+'</button>';});
  h+='<details><summary>أكتب جوابي بنفسي</summary>'
    +'<textarea id="free-'+esc(q.id)+'" placeholder="جوابك بكلماتك…"></textarea>'
    +'<button class="btn" data-free="'+esc(q.id)+'">إرسال جوابي</button></details>';
  h+='<button class="btn ghost" data-skip="'+esc(q.id)+'">تخطي هذا السؤال</button>';
  h+='<details><summary>لماذا هذا السؤال؟</summary><div class="formula">'
    +'اخترته بالحساب: '+esc(s.formula)+'<br>= '+s.voi+' × '+s.uncertainty+' × '+s.goalRel
    +' − '+(Math.round(s.burden*0.3*1000)/1000)
    +(s.followBoost?' + '+s.followBoost:'')+(s.skipPenalty?' − '+s.skipPenalty:'')
    +' = <b class="gold">'+s.score+'</b></div></details>';
  return h;
}
function bindQuestions(root){
  root.querySelectorAll('[data-answer]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.answer;})[0];
      C.applyAnswer(state,q,q.options[+b.dataset.opt],null);
      save();homeMode=null;toast('سجلت جوابك. شكراً.');render();});});
  root.querySelectorAll('[data-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.free;})[0];
      var txt=$('#free-'+q.id).value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      C.applyAnswer(state,q,null,txt);save();homeMode=null;toast('سجلت جوابك. شكراً.');render();});});
  root.querySelectorAll('[data-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      state.skipped[b.dataset.skip]=new Date().toISOString();save();
      toast('حسناً، سؤال آخر.');render();});});
}

/* ---------- سؤال من Muse: يصله فعلاً ويجيب عليه ---------- */
function impQuestionHTML(q,pendingCount){
  var h='<p class="muted">سؤال من Muse بعد جلستكما العميقة. '
    +'جوابك سيصله في الجلسة القادمة.'
    +(pendingCount>1?' عندك '+pendingCount+' أسئلة تنتظر.':'')+'</p>'
    +'<p class="step-title">'+esc(q.body)+'</p>';
  (q.options||[]).forEach(function(o){
    h+='<button class="opt" data-impq-answer="'+esc(q.id)+'" data-label="'+esc(o)+'">'+esc(o)+'</button>';});
  h+='<details'+((q.options||[]).length?'':' open')+'><summary>أكتب جوابي بنفسي</summary>'
    +'<textarea id="impq-free" placeholder="جوابك بكلماتك…"></textarea>'
    +'<button class="btn" data-impq-free="'+esc(q.id)+'">إرسال جوابي</button></details>';
  h+='<button class="btn ghost" id="impq-later">ليس الآن</button>';
  return h;
}
function bindImpQuestion(root){
  function done(){homeMode=null;save();
    toast('سجلت جوابك. سيصل Muse في الجلسة القادمة.');render();}
  root.querySelectorAll('[data-impq-answer]').forEach(function(b){
    b.addEventListener('click',function(){
      if(C.answerImportedQuestion(state,b.dataset.impqAnswer,b.dataset.label))done();});});
  root.querySelectorAll('[data-impq-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var txt=$('#impq-free').value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      if(C.answerImportedQuestion(state,b.dataset.impqFree,txt))done();});});
  var later=$('#impq-later');
  if(later)later.addEventListener('click',function(){
    impqDismissed=true;homeMode=null;render();});
}

/* ---------- سؤال أعمق واحد من كلامه الحر: لماذا؟ ---------- */
function followupHTML(ev){
  return '<p class="muted">سؤال أعمق عن كلامك أنت. جوابك يعلّمني ما وراء الجواب.</p>'
    +'<p class="step-title">قلت '+esc(C.quote(ev))+'</p>'
    +'<p>لماذا هذا مهم لك؟</p>'
    +'<textarea id="fu-free" placeholder="بكلماتك…"></textarea>'
    +'<button class="btn" data-fu-send="'+esc(ev.id)+'">إرسال جوابي</button>'
    +'<div class="btn-row"><button class="btn ghost" id="fu-later">ليس الآن</button>'
    +'<button class="btn ghost" data-fu-skip="'+esc(ev.id)+'">لا تسألني عن هذا</button></div>';
}
function bindFollowup(root){
  root.querySelectorAll('[data-fu-send]').forEach(function(b){
    b.addEventListener('click',function(){
      var txt=$('#fu-free').value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      if(C.answerFollowup(state,b.dataset.fuSend,txt)){
        homeMode=null;save();toast('سجلت جوابك. شكراً.');render();}});});
  root.querySelectorAll('[data-fu-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      C.skipFollowup(state,b.dataset.fuSkip);homeMode=null;save();
      toast('حسناً، لن أسألك عن هذا.');render();});});
  var later=$('#fu-later');
  if(later)later.addEventListener('click',function(){
    followupDismissed=true;homeMode=null;render();});
}

/* ---------- اكتشاف بثلاثة أسطر ---------- */
function threeLines(found,why,doIt){
  return '<div class="three">'
    +'<div class="row"><div class="q">ماذا وجدت؟</div><div class="a">'+esc(found)+'</div></div>'
    +'<div class="row"><div class="q">لماذا يهمك؟</div><div class="a">'+esc(why)+'</div></div>'
    +(doIt?'<div class="row"><div class="q">ماذا تفعل؟</div><div class="a">'+esc(doIt)+'</div></div>':'')
    +'</div>';
}
function importedCardHTML(d,withActions){
  var h=threeLines(d.title,firstSentences(d.idea,2),d.experiment);
  if(withActions){
    h+='<button class="btn" data-start-imp="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
      +'<button class="btn ghost" data-dismiss-imp="'+esc(d.id)+'">ليس الآن</button>';
  }
  h+='<details><summary>أرني الدليل</summary>'
    +'<p>'+esc(d.idea)+'</p>';
  var evs=(d.evidenceIds||[]).map(function(id){
    return state.evidence.filter(function(e){return e.id===id;})[0];}).filter(Boolean);
  if(evs.length){h+='<h3>من كلامك أنت</h3>';
    evs.forEach(function(e){h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div>'
      +'<div class="b">«'+esc(e.body)+'»</div><div class="meta">'+fmtDate(e.date)+'</div></div>';});}
  if(d.alternatives&&d.alternatives.length){h+='<h3>طرق أخرى فكرت فيها ورفضتها</h3>';
    d.alternatives.forEach(function(a){h+='<p>· '+esc(a)+'</p>';});}
  if(d.unknowns&&d.unknowns.length){h+='<h3>ما لا نعرفه بعد</h3>';
    d.unknowns.forEach(function(u){h+='<p>· '+esc(u)+'</p>';});}
  h+='<p class="muted">هذا الاكتشاف جاء من جلسة عميقة مع Muse، من كلامك أنت. '
    +'يبقى فكرة قيد الاختبار حتى تثبته التجربة. '+fmtDate(d.date)+'</p></details>';
  return h;
}
function localCardHTML(d,withActions){
  var h=threeLines(d.title,firstSentences(d.idea,2),d.experiment);
  if(withActions){
    h+='<button class="btn" data-start-local="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
      +'<button class="btn ghost" data-dismiss-local="'+esc(d.id)+'">ليس الآن</button>';
  }
  var r=d.ranking,st=d.stages;
  var stages=[['جمعت كلامك',st.evidence],['تحققت أنه لا تناقض',st.logic],
    ['كم أنا متأكدة؟',st.uncertainty],['الروابط التي وجدتها',st.graph],
    ['من أين جاءت الفكرة؟',st.ideas],['هل هي ممكنة وآمنة؟',st.constraints],
    ['لماذا هذا الاكتشاف أولاً؟',st.ranking]];
  h+='<details><summary>أرني الدليل</summary><p>'+esc(d.idea)+'</p>';
  stages.forEach(function(s,i){h+='<div class="stage"><div class="num">'+(i+1)+'</div><div><b>'
    +s[0]+'</b><p>'+esc(s[1])+'</p></div></div>';});
  h+='<div class="formula">'+esc(r.formula)+'<br>= '+r.impact+' × '+r.confidence
    +' × (0.6 + 0.4 × '+r.novelty+') − 0.25 × '+r.cost+' = <b class="gold">'+r.score+'</b></div>';
  h+='<h3>من كلامك أنت</h3>';
  d.evidence.forEach(function(e){h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div>'
    +'<div class="b">«'+esc(e.body)+'»</div><div class="meta">'+fmtDate(e.date)+'</div></div>';});
  if(d.alternatives.length){h+='<h3>طرق أخرى فكرت فيها ورفضتها</h3>';
    d.alternatives.forEach(function(a){h+='<p>· '+esc(a)+'</p>';});}
  if(d.unknowns.length){h+='<h3>ما لا نعرفه بعد</h3>';
    d.unknowns.forEach(function(u){h+='<p>· '+esc(u)+'</p>';});}
  h+='</details>';
  return h;
}
function startExperiment(title,hypothesis,discoveryId,confidence){
  state.experiments.push({id:C.uid('exp'),title:title,hypothesis:hypothesis||'',
    expected:'',metric:'',duration:'أسبوع',actual:'',lesson:'',status:'running',
    confidence:confidence||0.5,discoveryId:discoveryId||null,date:new Date().toISOString()});
  if(discoveryId)state.discoveries.accepted[discoveryId]=new Date().toISOString();
  save();toast('بدأت التجربة. خطوتك الآن في الأعلى.');show('now');
}
function bindDiscoveryActions(root,locals){
  root.querySelectorAll('[data-start-imp]').forEach(function(b){
    b.addEventListener('click',function(){
      var d=state.imported.filter(function(x){return x.id===b.dataset.startImp;})[0];if(!d)return;
      startExperiment(d.title,d.experiment||d.idea,d.id,0.55);});});
  root.querySelectorAll('[data-dismiss-imp]').forEach(function(b){
    b.addEventListener('click',function(){
      state.discoveries.dismissed[b.dataset.dismissImp]=new Date().toISOString();
      save();toast('حسناً. تعلمت من رفضك.');render();});});
  root.querySelectorAll('[data-start-local]').forEach(function(b){
    b.addEventListener('click',function(){
      var d=(locals||[]).filter(function(x){return x.id===b.dataset.startLocal;})[0];if(!d)return;
      startExperiment(d.title,d.experiment||d.idea,d.id,d.ranking.confidence);});});
  root.querySelectorAll('[data-dismiss-local]').forEach(function(b){
    b.addEventListener('click',function(){
      state.discoveries.dismissed[b.dataset.dismissLocal]=new Date().toISOString();
      save();toast('حسناً. تعلمت من رفضك.');render();});});
}

/* ---------- الآن: بطاقة واحدة، خطوتك الآن ---------- */
function captureHTML(){
  return '<p class="step-title">ماذا حدث؟</p>'
    +'<p class="muted">حدث، فكرة، أو قرار. اكتبه بكلماتك، وأنا أربطه بما أعرفه.</p>'
    +'<select id="cap-type"><option value="event">حدث</option>'
    +'<option value="knowledge">فكرة</option><option value="decision">قرار</option></select>'
    +'<textarea id="cap-text" placeholder="ماذا حدث أو خطر ببالك؟"></textarea>'
    +'<button class="btn" id="cap-add">احفظه</button>'
    +'<button class="btn ghost" id="cap-back">رجوع</button>';
}
function renderNow(){
  var el=$('#sec-now');
  var answered=Object.keys(state.answers).length;
  var exp=runningExperiment();
  var imp=importedDiscoveries();
  var locals=localDiscoveries();
  var sel=C.selectNextQuestion(state,QUESTIONS);
  var impq=C.pendingImportedQuestions(state);
  var showImpq=impq.length&&!impqDismissed;
  var fu=C.pendingFollowup(state);
  var showFu=!!fu&&!followupDismissed;
  var h='<div class="card"><div class="step-label">خطوتك الآن</div>'
    +(answered>0?'<p class="muted">أجبت عن '+answered+' من '+QUESTIONS.length+' سؤالاً.</p>':'');

  if(homeMode==='impq'&&impq.length){
    h+=impQuestionHTML(impq[0],impq.length);
  }else if(homeMode==='followup'&&fu){
    h+=followupHTML(fu);
  }else if(homeMode==='capture'){
    h+=captureHTML();
  }else if(homeMode==='question'&&sel){
    h+='<p class="muted">أجب عن هذا السؤال، وأنا أربط جوابك بكل ما قلته من قبل.</p>'+questionHTML(sel);
  }else if(exp){
    var expDays=C.experimentDays(exp),expDue=C.experimentDue(exp);
    h+='<p class="step-title">'+esc(exp.title)+'</p>'
      +threeLines(expDue
            ?'مر أسبوع على تجربتك ('+daysWord(expDays)+'). ماذا حدث؟'
            :'عندك تجربة جارية، '+daysWord(expDays)+'.',
          'التجربة الصغيرة هي كيف نعرف الحقيقة، لا التخمين.',
          expDue?'أخبرني بالنتيجة كما حدثت، نجاحاً كانت أو لا. كل نتيجة تعلّمني.'
            :(exp.hypothesis||'أكمل تجربتك هذا الأسبوع، ثم أخبرني بالنتيجة.'))
      +'<button class="btn" id="go-exp">'
      +(expDue?'أخبرك بما حدث':'أنهيتها — أخبرك بالنتيجة')+'</button>'
      +(expDue?'<button class="btn ghost" id="exp-more">أحتاج أسبوعاً آخر</button>':'')
      +'<button class="btn ghost" id="go-disc">أرني كل اكتشافاتي</button>';
  }else if(imp.length){
    h+='<p class="muted">وجدت رابطاً في كلامك. هذه أهم خطوة الآن:</p>'
      +importedCardHTML(imp[0],true);
  }else if(locals.length){
    h+='<p class="muted">وجدت رابطاً في كلامك. هذه أهم خطوة الآن:</p>'
      +localCardHTML(locals[0],true);
  }else if(showImpq){
    h+=impQuestionHTML(impq[0],impq.length);
  }else if(showFu){
    h+=followupHTML(fu);
  }else if(answered===0&&sel){
    h+='<p class="step-title">أبدأ فارغة، وأسألك من الصفر</p>'
      +'<p>لا أعرف عنك شيئاً بعد، ولن أخترع. أجب عن أسئلتي، '
      +'وسأربط أجوبتك لأريك ما لم تره مرتبطاً.</p>'
      +'<div class="next-line">خطوتك: أجب عن هذا السؤال الأول.</div>'
      +questionHTML(sel);
  }else if(sel){
    h+='<p class="muted">أحتاج جواباً واحداً آخر لأربط الصورة أكثر.</p>'+questionHTML(sel);
  }else{
    h+='<p class="step-title">أجبت عن كل أسئلتي</p>'
      +'<p>الآن وقت النظر بعمق. أرسل ما جمعته إلى Muse، '
      +'وسيبحث عن روابط لا أراها وحدي.</p>'
      +'<button class="btn" id="go-deep">كيف أرسله؟</button>'
      +'<button class="btn ghost" id="go-disc">أرني اكتشافاتي</button>';
  }

  var impqIsMain=showImpq&&!exp&&!imp.length&&!locals.length&&homeMode!=='question';
  var fuIsMain=showFu&&!exp&&!imp.length&&!locals.length&&!showImpq&&homeMode!=='question';
  if(homeMode!=='capture'){
    h+='<div class="link-row">'
      +(impq.length&&homeMode!=='impq'&&!impqIsMain
        ?'<button class="link-btn" id="home-impq">سؤال من Muse ('+impq.length+')</button>':'')
      +(fu&&homeMode!=='followup'&&!fuIsMain
        ?'<button class="link-btn" id="home-fu">سؤال أعمق</button>':'')
      +(sel&&homeMode!=='question'&&answered>0?'<button class="link-btn" id="home-q">سؤال جديد</button>':'')
      +'<button class="link-btn" id="home-cap">اكتب شيئاً حدث</button>'
      +'<button class="link-btn" id="home-disc">اكتشافاتي</button>'
      +'</div>';
  }
  h+='</div>';
  el.innerHTML=h;
  bindQuestions(el);bindDiscoveryActions(el,locals);bindImpQuestion(el);bindFollowup(el);
  var bind=function(id,fn){var n=$(id);if(n)n.addEventListener('click',fn);};
  bind('#home-impq',function(){impqDismissed=false;homeMode='impq';render();});
  bind('#home-fu',function(){followupDismissed=false;homeMode='followup';render();});
  bind('#home-q',function(){homeMode='question';render();});
  bind('#home-cap',function(){homeMode='capture';render();});
  bind('#home-disc',function(){show('discoveries');});
  bind('#go-disc',function(){show('discoveries');});
  bind('#go-exp',function(){show('discoveries');});
  bind('#exp-more',function(){
    var x=runningExperiment();if(!x)return;
    x.extendedAt=new Date().toISOString();save();
    toast('حسناً، أسبوع آخر. سأسألك بعده.');render();});
  bind('#go-deep',function(){show('memory');});
  bind('#cap-back',function(){homeMode=null;render();});
  bind('#cap-add',function(){
    var txt=$('#cap-text').value.trim();if(!txt){toast('اكتب شيئاً أولاً');return;}
    state.evidence.push({id:C.uid('ev'),type:$('#cap-type').value,title:txt.slice(0,80),body:txt,
      source:'user',date:new Date().toISOString(),confidence:0.95,status:'active',
      domain:'thinking',tags:['manual']});
    save();homeMode=null;toast('حفظته. سأربطه بما أعرفه.');render();});
}

/* ---------- اكتشافاتي + تجاربي ---------- */
function experimentHTML(x){
  var h='<div class="card"><div class="step-label">'
    +(x.status==='running'
      ?(C.experimentDue(x)?'مر أسبوع — ماذا حدث؟':'تجربة جارية · '+daysWord(C.experimentDays(x)))
      :'تجربة منتهية · بدأت '+fmtDate(x.date))+'</div>'
    +'<p class="step-title" style="font-size:20px">'+esc(x.title)+'</p>';
  if(x.hypothesis)h+='<p><b class="gold">ماذا تفعل؟</b> '+esc(x.hypothesis)+'</p>';
  if(x.expected)h+='<p><b class="gold">ماذا تتوقع؟</b> '+esc(x.expected)+'</p>';
  if(x.metric)h+='<p><b class="gold">كيف نعرف النجاح؟</b> '+esc(x.metric)+'</p>';
  if(x.duration)h+='<p><b class="gold">المدة:</b> '+esc(x.duration)+'</p>';
  if(x.actual)h+='<p><b class="gold">ماذا حدث فعلاً؟</b> '+esc(x.actual)+'</p>';
  if(x.lesson)h+='<p><b class="gold">الدرس:</b> '+esc(x.lesson)+'</p>';
  if(x.status==='running'){
    h+='<div class="next-line">عندما تنتهي، أخبرني: هل نجحت؟</div>'
      +'<label>ماذا حدث فعلاً؟</label><textarea id="act-'+esc(x.id)+'" placeholder="بكلماتك…"></textarea>'
      +'<label>ماذا تعلمت؟</label><textarea id="les-'+esc(x.id)+'" placeholder="الدرس…"></textarea>'
      +'<button class="btn" data-outcome="success" data-exp="'+esc(x.id)+'">نجحت</button>'
      +'<div class="btn-row">'
      +'<button class="btn ghost" data-outcome="partial" data-exp="'+esc(x.id)+'">جزئياً</button>'
      +'<button class="btn danger" data-outcome="failure" data-exp="'+esc(x.id)+'">لم تنجح</button></div>'
      +(C.experimentDue(x)
        ?'<button class="btn ghost" data-extend="'+esc(x.id)+'">أحتاج أسبوعاً آخر</button>':'');
  }
  if(x.updateFormula){
    h+='<details><summary>أرني الدليل</summary><div class="formula">'+esc(x.updateFormula)+'</div></details>';
  }
  return h+'</div>';
}
function renderDiscoveries(){
  var el=$('#sec-discoveries');
  var answered=Object.keys(state.answers).length;
  var imp=importedDiscoveries();
  var locals=localDiscoveries();
  var h='<p class="sec-intro">هذه روابط وجدتها العين في كلامك. '
    +'كل اكتشاف بثلاثة أسطر، والدليل خلف زر.</p>';
  if(!imp.length&&!locals.length){
    h+='<div class="card"><div class="empty"><span class="big-eye">◉</span>'
      +(answered<8
        ?'لم أكتشف شيئاً بعد.<br>أجب عن أسئلة أكثر، وسأبدأ الربط. أجبت عن '+answered+' حتى الآن.'
        :'لا اكتشاف جديد الآن.<br>أكمل تجاربك، أو أرسل ما جمعته إلى Muse لينظر بعمق.')
      +'</div><button class="btn" id="disc-now">ارجع إلى خطوتك الآن</button></div>';
  }
  imp.forEach(function(d){h+='<div class="card">'+importedCardHTML(d,true)+'</div>';});
  locals.forEach(function(d){h+='<div class="card">'+localCardHTML(d,true)+'</div>';});

  h+='<p class="sec-intro" style="margin-top:22px">تجاربي</p>';
  if(!state.experiments.length){
    h+='<div class="card"><div class="empty">لا تجربة بعد.<br>'
      +'عندما يعجبك اكتشاف، اضغط «أبدأ هذه التجربة».</div></div>';
  }
  state.experiments.slice().reverse().forEach(function(x){h+=experimentHTML(x);});
  h+='<div class="card"><details><summary>أبدأ تجربة من عندي</summary>'
    +'<label>ما التجربة؟</label><input type="text" id="exp-title" placeholder="مثال: ربع ساعة لغة كل يوم">'
    +'<label>ماذا ستفعل بالضبط؟</label><textarea id="exp-hyp" placeholder="سأفعل… كل يوم…"></textarea>'
    +'<label>ماذا تتوقع أن يحدث؟</label><input type="text" id="exp-expected">'
    +'<label>كيف تعرف أنها نجحت؟</label><input type="text" id="exp-metric">'
    +'<label>كم تدوم؟</label><input type="text" id="exp-duration" placeholder="أسبوع مثلاً">'
    +'<button class="btn" id="exp-add">ابدأ التجربة</button></details></div>';
  el.innerHTML=h;
  bindDiscoveryActions(el,locals);
  el.querySelectorAll('[data-extend]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.extend;})[0];if(!x)return;
      x.extendedAt=new Date().toISOString();save();
      toast('حسناً، أسبوع آخر. سأسألك بعده.');render();});});
  var dn=$('#disc-now');if(dn)dn.addEventListener('click',function(){show('now');});
  $('#exp-add').addEventListener('click',function(){
    var title=$('#exp-title').value.trim();if(!title){toast('اكتب ما التجربة أولاً');return;}
    state.experiments.push({id:C.uid('exp'),title:title,hypothesis:$('#exp-hyp').value.trim(),
      expected:$('#exp-expected').value.trim(),metric:$('#exp-metric').value.trim(),
      duration:$('#exp-duration').value.trim(),actual:'',lesson:'',status:'running',
      confidence:0.5,date:new Date().toISOString()});
    save();toast('بدأت التجربة.');show('now');});
  el.querySelectorAll('[data-outcome]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.exp;})[0];if(!x)return;
      x.actual=$('#act-'+x.id).value.trim();x.lesson=$('#les-'+x.id).value.trim();
      var upd=C.bayesianUpdate(x.confidence||0.5,b.dataset.outcome);
      x.confidence=upd.posterior;x.status='done';x.outcome=b.dataset.outcome;
      x.updateFormula='تحديث الثقة بالحساب: '+upd.formula+' ← من '
        +Math.round(upd.prior*100)+'٪ إلى '+Math.round(upd.posterior*100)+'٪';
      if(x.actual)state.evidence.push({id:C.uid('ev'),type:'experiment',
        title:'نتيجة تجربة: '+x.title,body:x.actual,source:'user',
        date:new Date().toISOString(),confidence:0.95,
        status:'active',domain:'thinking',tags:['experiment-result']});
      if(x.lesson)state.evidence.push({id:C.uid('ev'),type:'experiment',title:'درس: '+x.title,
        body:x.lesson,source:'user',date:new Date().toISOString(),confidence:0.9,
        status:'active',domain:'thinking',tags:['lesson']});
      save();toast('سجلت النتيجة. العين تعلمت.');render();});});
}

/* ---------- ذاكرتي: كل شيء هنا، ببساطة ---------- */
var DOMAIN_COLORS={money:'#D6AD55',work:'#7FB2E5',learning:'#9FE5C0',health:'#E58AA5',relationships:'#C39FE5',time:'#E5D07F',thinking:'#8FE0E5',goals:'#F0B27F',environment:'#A8B8A0',opportunities:'#E5E58A'};
function graphHTML(){
  if(!state.nodes.length)return '<div class="empty">الخريطة فارغة بعد.<br>كل جواب يضيف إليها.</div>';
  var cov=C.coverage(state,QUESTIONS);
  var h='<p class="muted">هذه خريطة حياتك، كل مجال في جهته ولونه. المس أي نقطة لترى اسمها وروابطها.</p>';
  var W=360,H=360;
  var pos=C.graphLayout(state.nodes,W);
  h+='<svg id="graph" viewBox="0 0 '+W+' '+H+'">';
  state.links.forEach(function(l){
    if(!pos[l.from]||!pos[l.to])return;
    h+='<line x1="'+pos[l.from].x+'" y1="'+pos[l.from].y+'" x2="'+pos[l.to].x+'" y2="'+pos[l.to].y
      +'" stroke="rgba(214,173,85,.35)" stroke-width="'+Math.min(1+l.weight,4)+'"/>';});
  state.nodes.forEach(function(n){
    var p=pos[n.id],col=DOMAIN_COLORS[n.domain]||'#D6AD55';
    var r=n.type==='domain'?13:8+Math.min(n.weight,5);
    h+='<circle data-node="'+esc(n.id)+'" cx="'+p.x+'" cy="'+p.y+'" r="'+r+'" fill="'+col
      +'" fill-opacity="0.85" stroke="#050914" stroke-width="1.5"/>';
    /* Labels only where they help: domain names always, a tapped
       point shows its name below. Seventy labels were unreadable. */
    if(n.type==='domain'||n.id===selectedNode)
      h+='<text x="'+p.x+'" y="'+(p.y+r+13)+'">'
        +esc(n.label.length>16?n.label.slice(0,15)+'…':n.label)+'</text>';});
  h+='</svg><div id="node-info">';
  if(selectedNode){
    var n=state.nodes.filter(function(x){return x.id===selectedNode;})[0];
    if(n){
      var rels=state.links.filter(function(l){return l.from===n.id||l.to===n.id;}).map(function(l){
        var other=state.nodes.filter(function(x){return x.id===(l.from===n.id?l.to:l.from);})[0];
        return other?other.label:'';}).filter(Boolean);
      h+='<div class="next-line"><b>'+esc(n.label)+'</b><br>مرتبطة بـ: '
        +esc(rels.join('، ')||'لا روابط بعد')+'</div>';
    }
  }
  h+='</div><h3>كم أعرف عن كل مجال؟</h3>';
  C.DOMAINS.forEach(function(d){
    h+='<div class="bar-row"><span class="lbl">'+esc(C.DOMAIN_AR[d])+'</span>'
      +'<span class="bar"><i style="width:'+Math.round(cov[d].known*100)+'%"></i></span>'
      +'<span class="pct">'+Math.round(cov[d].known*100)+'٪</span></div>';});
  var vals=Object.keys(state.values).filter(function(k){return k.indexOf('value:')===0;});
  if(vals.length){
    h+='<h3>قيم تعلمتها من أجوبتك</h3>';
    vals.sort(function(a,b){return state.values[b]-state.values[a];}).forEach(function(v){
      h+='<p>· '+esc(v.slice(6))+'</p>';});
  }
  return h;
}
function renderMemory(){
  var el=$('#sec-memory');
  var answered=Object.keys(state.answers).length;
  var h='<p class="sec-intro">كل ما قلته لي محفوظ هنا، في هاتفك فقط. '
    +'أجبت عن '+answered+' سؤالاً حتى الآن.</p>';

  h+='<div class="card"><h2>جلسة عميقة مع Muse</h2>'
    +'<p>عندما تريد نظرة أعمق، بلا ملفات:</p>'
    +'<p>١. انسخ نص الجلسة والصقه عند Muse في المحادثة.</p>'
    +'<p>٢. انسخ رد Muse والصقه هنا كما هو.</p>'
    +'<button class="btn" id="deep-copy">١ — انسخ نص الجلسة</button>'
    +'<textarea id="deep-paste" placeholder="٢ — الصق رد Muse هنا…"></textarea>'
    +'<button class="btn" id="deep-paste-btn">أدخل هذا الرد</button>'
    +'<details><summary>أفضّل الملفات</summary>'
    +'<button class="btn ghost" id="deep-export">نزّل ملف الجلسة</button>'
    +'<button class="btn ghost" id="deep-import">أدخل رد Muse من ملف</button>'
    +'</details></div>';

  h+='<div class="card"><details'+(selectedNode?' open':'')+'><summary>خريطة حياتي</summary>'
    +graphHTML()+'</details></div>';

  var items=state.evidence.filter(function(e){return e.status!=='deleted';})
    .filter(function(e){return !memSearch||(e.title+' '+e.body).indexOf(memSearch)>=0;})
    .slice().reverse();
  h+='<div class="card"><h2>ما قلته لي</h2>'
    +'<input type="text" id="mem-search" placeholder="ابحث…" value="'+esc(memSearch)+'">';
  if(!items.length)h+='<div class="empty">لا شيء هنا بعد.</div>';
  items.forEach(function(e){
    var isImpQ=e.tags&&e.tags.indexOf('imported-question')>=0;
    h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div>'
      +'<div class="b">'+esc(e.body)+'</div>'
      +(isImpQ&&e.status==='answered'?'<div class="b"><b class="gold">جوابك:</b> '+esc(e.answer||'')+'</div>':'')
      +'<div class="meta">'+fmtDate(e.date)
      +(isImpQ?(e.status==='answered'?' · سؤال من Muse، أجبت عنه':' · سؤال من Muse ينتظر جوابك في «الآن»')
        :e.source==='imported'?' · جاء من جلسة عميقة':' · قلته أنت')
      +(e.history&&e.history.length?' · عندي نسخ أقدم محفوظة':'')+'</div>'
      +'<div><button class="btn small ghost" data-correct="'+esc(e.id)+'">صحّح</button>'
      +'<button class="btn small danger" data-delete="'+esc(e.id)+'">احذف</button></div></div>';});
  h+='</div>';

  var hyps=Object.keys(state.hypotheses).filter(function(id){return state.hypotheses[id].text;});
  if(hyps.length){
    h+='<div class="card"><details><summary>أفكار قيد الاختبار</summary>'
      +'<p class="muted">هذه ليست حقائق. هي أفكار نختبرها معاً بالتجربة.</p>';
    hyps.forEach(function(id){h+='<div class="ev-item"><div class="b">'
      +esc(state.hypotheses[id].text)+'</div></div>';});
    h+='</details></div>';
  }

  h+='<div class="card"><details><summary>نسخة احتياطية من بياناتي</summary>'
    +'<p class="muted">بياناتك في هذا الهاتف فقط. احفظ نسخة عندك حتى لا تضيع.</p>'
    +'<label>كلمة سر النسخة المشفرة</label>'
    +'<input type="password" id="bk-pass" placeholder="اختر كلمة سر واحفظها">'
    +'<button class="btn" id="bk-enc">نزّل نسخة مشفرة</button>'
    +'<button class="btn ghost" id="bk-plain">نزّل نسخة عادية</button>'
    +'<button class="btn ghost" id="bk-import">استرجع نسخة</button></details></div>';

  h+='<div class="card"><details><summary>ابدأ من الصفر</summary>'
    +'<p class="muted">هذا يمحو كل شيء من هذا الهاتف. لا رجعة.</p>'
    +'<button class="btn danger" id="reset-all">امحُ كل شيء</button></details></div>';
  el.innerHTML=h;

  el.querySelectorAll('[data-node]').forEach(function(c){
    c.addEventListener('click',function(){selectedNode=c.dataset.node;render();});});
  $('#mem-search').addEventListener('input',function(){memSearch=this.value;
    var pos=this.selectionStart;render();
    var inp=$('#mem-search');inp.focus();inp.setSelectionRange(pos,pos);});
  el.querySelectorAll('[data-delete]').forEach(function(b){
    b.addEventListener('click',function(){
      if(!confirm('أحذف هذا نهائياً؟'))return;
      state.evidence=state.evidence.filter(function(e){return e.id!==b.dataset.delete;});
      save();toast('حذفته.');render();});});
  el.querySelectorAll('[data-correct]').forEach(function(b){
    b.addEventListener('click',function(){
      var e=state.evidence.filter(function(x){return x.id===b.dataset.correct;})[0];if(!e)return;
      var txt=prompt('اكتب الصحيح. القديم يبقى محفوظاً عندي:',e.body);
      if(txt===null||!txt.trim())return;
      e.history=(e.history||[]).concat([{body:e.body,date:e.date}]);
      e.body=txt.trim();e.date=new Date().toISOString();e.source='user';e.confidence=0.95;
      save();toast('صححته، والقديم محفوظ.');render();});});
  function doImport(obj,errMsg){
    if(!obj){toast(errMsg);return;}
    var v=C.validateImport(obj);
    if(!v.ok){toast('لا أستطيع إدخال هذا الرد: '+v.errors.join('؛ '));return;}
    if(!v.counts.discoveries&&!v.counts.questions&&!v.counts.hypotheses){
      toast('هذا الرد فارغ، لا اكتشاف ولا سؤال فيه.');return;}
    var added=C.applyImport(state,obj);save();impqDismissed=false;
    var msg='دخلت '+added.discoveries+' اكتشافات و'+added.questions+' أسئلة من Muse.';
    if(added.duplicates)msg+=' تجاهلت '+added.duplicates+' مكررة.';
    toast(msg);
    show(added.discoveries?'discoveries':'now');}
  $('#deep-copy').addEventListener('click',function(){
    copyText(JSON.stringify(C.exportPackage(state,QUESTIONS),null,2),
      'نسخت نص الجلسة. الصقه الآن عند Muse.');});
  $('#deep-paste-btn').addEventListener('click',function(){
    var txt=$('#deep-paste').value.trim();
    if(!txt){toast('الصق رد Muse أولاً.');return;}
    doImport(C.parseImportText(txt),
      'لم أجد رد Muse في هذا النص. انسخ رده كاملاً كما هو.');});
  $('#deep-export').addEventListener('click',function(){
    download('plis-deep-session.json',JSON.stringify(C.exportPackage(state,QUESTIONS),null,2));
    toast('نزّل الملف. أرسله الآن إلى Muse.');});
  $('#deep-import').addEventListener('click',function(){
    pickFile(function(text){
      doImport(C.parseImportText(text),'هذا الملف غير صالح.');});});
  $('#bk-plain').addEventListener('click',function(){
    download('plis-backup.json',JSON.stringify(
      {kind:'plis-backup',version:1,exportedAt:new Date().toISOString(),state:state},null,2));
    toast('نزّلت النسخة. احفظها عندك.');});
  $('#bk-enc').addEventListener('click',function(){
    var pass=$('#bk-pass').value;
    if(!pass||pass.length<6){toast('كلمة السر: 6 أحرف على الأقل.');return;}
    encryptBackup(pass).then(function(env){
      download('plis-backup-encrypted.json',JSON.stringify(env,null,2));
      toast('نزّلت النسخة المشفرة. لا تنسَ كلمة السر.');})
    .catch(function(e){toast('فشل: '+e.message);});});
  $('#bk-import').addEventListener('click',function(){
    pickFile(function(text){
      var obj;try{obj=JSON.parse(text);}catch(e){toast('هذا الملف غير صالح.');return;}
      if(obj.kind==='plis-backup'&&obj.state){
        if(!confirm('أستبدل بياناتك الحالية بهذه النسخة؟'))return;
        state=Object.assign(C.emptyState(),obj.state);save();toast('رجعت بياناتك.');show('now');
      }else if(obj.kind==='plis-backup-encrypted'){
        var pass=prompt('كلمة سر هذه النسخة:');if(!pass)return;
        decryptBackup(obj,pass).then(function(restored){
          if(!confirm('أستبدل بياناتك الحالية بهذه النسخة؟'))return;
          state=Object.assign(C.emptyState(),restored);save();toast('رجعت بياناتك.');show('now');})
        .catch(function(){toast('كلمة السر خاطئة، أو الملف تالف.');});
      }else toast('هذا ليس ملف نسخة من هذا التطبيق.');});});
  $('#reset-all').addEventListener('click',function(){
    if(!confirm('أمحو كل شيء نهائياً؟ لا رجعة.'))return;
    if(!confirm('متأكد تماماً؟ كل ما قلته لي سيُمحى.'))return;
    state=C.emptyState();save();toast('بدأنا من الصفر.');show('now');});
}

/* ---------- encryption (WebCrypto AES-GCM + PBKDF2, كما في v1) ---------- */
function b64(buf){var s='';new Uint8Array(buf).forEach(function(b){s+=String.fromCharCode(b);});return btoa(s);}
function unb64(str){var s=atob(str),a=new Uint8Array(s.length);
  for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a;}
function deriveKey(pass,salt){
  return crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey'])
  .then(function(km){return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt:salt,iterations:150000,hash:'SHA-256'},km,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);});}
function encryptBackup(pass){
  var salt=crypto.getRandomValues(new Uint8Array(16));
  var iv=crypto.getRandomValues(new Uint8Array(12));
  return deriveKey(pass,salt).then(function(key){
    return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,
      new TextEncoder().encode(JSON.stringify(state)));})
  .then(function(ct){return {kind:'plis-backup-encrypted',version:1,
    exportedAt:new Date().toISOString(),salt:b64(salt),iv:b64(iv),data:b64(ct)};});}
function decryptBackup(env,pass){
  return deriveKey(pass,unb64(env.salt)).then(function(key){
    return crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(env.iv)},key,unb64(env.data));})
  .then(function(pt){return JSON.parse(new TextDecoder().decode(pt));});}

/* ---------- boot ---------- */
load().then(function(){render();});
if('serviceWorker' in navigator){
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js').catch(function(){});});
}
})();
