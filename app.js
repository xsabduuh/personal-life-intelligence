/* Personal Life Intelligence System v25 — إعادة تصميم كاملة بأمر عبدو: خمسة أقسام واضحة
   (يومي، اكتشافات، قراراتي وتجاربي، ذاكرتي، أدواتي) ولغة عربية سهلة في كل نص.
   Dark Premium والهوية محفوظة، البيانات كما هي: نفس IndexedDB ونفس الحالة. */
(function(){
'use strict';
var C=window.PLISCore, QUESTIONS=window.QUESTIONS||[];
var state=C.emptyState();
var _vb=document.getElementById('app-version'); if(_vb&&C.APP_VERSION)_vb.textContent=C.APP_VERSION;
var currentSec='now', memSearch='', selectedNode=null;
var selectedGraphId='', graphFrom='', graphTo='', graphPathResult=null;
var graphZoom=1, graphPanX=0, graphPanY=0; /* v47 عرض الخريطة فقط */
var discFilter='all', memFilter='all', discDetail=null, memDetail=null, composerType=''; /* v34: الالتقاط كما هو أولاً، الترتيب لاحقاً أو أبداً */
var homeMode=null; /* null | 'question' | 'capture' | 'impq' | 'followup' */
var impqDismissed=false; /* «ليس الآن» لهذه الجلسة فقط، يعود عند الفتح القادم */
var followupDismissed=false;
var lastBenefit=null,lastFeedback=null,lastFollowup49=null; /* v49 */ /* نفس الشيء لسؤال «لماذا؟» الأعمق */

/* ---------- IndexedDB (نفس v1 تماماً) ---------- */
function idb(){return new Promise(function(res,rej){
  var r=indexedDB.open('plis-db',1);
  r.onupgradeneeded=function(){r.result.createObjectStore('kv');};
  r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error);};});}
var pendingSaveSnapshot=null;
/* row-zero: a failed read must never become an empty
   overwrite. loadFailed blocks every save until he explicitly
   restores a backup or resets; the unreadable raw copy is
   quarantined under its own key first. */
var loadFailed=false, staleTab=false;
var tabId='tab-'+Math.random().toString(36).slice(2);
var tabChannel=null;
try{
  tabChannel=new BroadcastChannel('plis-tabs');
  tabChannel.onmessage=function(ev){
    if(ev.data&&ev.data.tabId&&ev.data.tabId!==tabId
      &&ev.data.kind==='saved'&&!staleTab){
      staleTab=true;
      render();
      toast('لم أستطع الحفظ هنا: نسخة أخرى حفظت بعد هذه. '
        +'أغلق هذه النسخة وافتح التطبيق من جديد.');}};
}catch(e){}
function idbPut(key,value){return idb().then(function(db){
  return new Promise(function(res,rej){
    var tx=db.transaction('kv','readwrite');
    tx.objectStore('kv').put(value,key);
    tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});});}
function idbGet(key){return idb().then(function(db){
  return new Promise(function(res,rej){
    var rq=db.transaction('kv').objectStore('kv').get(key);
    rq.onsuccess=function(){res(rq.result);};
    rq.onerror=function(){rej(rq.error);};});});}
/* Rotating internal snapshot: before any whole-state replace,
   the currently stored state is copied to state.bak. If the
   snapshot cannot be written, the replace does not happen. */
function snapshotBeforeReplace(label){
  return idbGet('state').then(function(raw){
    if(raw===undefined||raw===null)return true;
    return idbPut('state.bak',JSON.stringify(
      {at:new Date().toISOString(),label:label,raw:raw}))
      .then(function(){return true;});});}
function save(){
  if(loadFailed){
    toast('لم أستطع الحفظ: لم أستطع قراءة ذاكرتك، فلم أكتب فوقها شيئاً. '
      +'استرجع نسخة احتياطية من أدواتي، أو ابدأ من الصفر '
      +'من هناك إن اخترت ذلك.');
    return Promise.resolve({ok:false,loadFailed:true});}
  if(staleTab){
    toast('لم أستطع الحفظ: هذه النسخة قديمة لأن نسخة أخرى حفظت بعدها. '
      +'أغلقها وافتح التطبيق من جديد.');
    return Promise.resolve({ok:false,staleTab:true});}
  var snapshot=pendingSaveSnapshot;pendingSaveSnapshot=null;
  var result=C.persistOrRollback(state,snapshot,function(){
    return idb().then(function(db){return new Promise(function(res,rej){
      var tx=db.transaction('kv','readwrite');
      tx.objectStore('kv').put(JSON.stringify(state),'state');
      tx.oncomplete=res;tx.onerror=function(){rej(tx.error);};});});});
  return Promise.resolve(result).then(function(r){
    if(!r.ok){toast('لم أستطع الحفظ. تعذر الحفظ الدائم، فأرجعت التغيير كما كان. '
      +'لم يتقدم شيء عندك.');render();}
    else if(tabChannel){try{tabChannel.postMessage(
      {kind:'saved',tabId:tabId});}catch(e){}}
    return r;});}
function load(){
  return idbGet('state').then(function(raw){
    if(raw===undefined||raw===null)return {status:'first'};
    var parsed;
    try{parsed=JSON.parse(raw);}
    catch(e){return quarantine(raw,'parse');}
    var v=C.validateStateShape(parsed);
    if(!v.ok)return quarantine(raw,'shape');
    try{
      state=C.normalizeState(Object.assign(C.emptyState(),parsed));
    }catch(e){return quarantine(raw,'normalize');}
    return {status:'ok'};
  }).catch(function(){loadFailed=true;return {status:'failed'};});
  function quarantine(raw,why){
    loadFailed=true;
    return idbPut('state.quarantine',JSON.stringify(
      {at:new Date().toISOString(),why:why,raw:raw}))
      .then(function(){return {status:'failed',why:why};},
        function(){return {status:'failed',why:why};});}}
/* ---------- helpers ---------- */
function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function writesBlocked(){return loadFailed||staleTab;}
/* Instinct: no false state text over a failed read. An unread
   memory is not an empty memory: badge, hero, map and counters
   must say so, exactly as toasts must not claim success. */
var LOAD_FAILED_TEXT='لم أستطع قراءة ذاكرتك المحفوظة';
function loadFailedHTML(title){
  return screenHead('',title,LOAD_FAILED_TEXT+' — ليست فارغة، '
    +'هي غير مقروءة الآن ولم أكتب فوقها شيئاً.',false)
    +'<div class="card hero"><div class="step-label">ذاكرتك محجورة كما هي</div>'
    +'<p class="step-title">'+LOAD_FAILED_TEXT+'</p>'
    +'<p>ما عندك محفوظ ولم يُمحَ، لكن لا أستطيع قراءته الآن، '
    +'فلن أعرض أرقاماً أو فراغاً كأنه الحقيقة. صدّر النص الخام '
    +'المحجور من البطاقة أعلاه، أو استرجع نسخة احتياطية من أدواتي.</p>'
    +'<button class="btn" id="lf-tools">اذهب إلى أدواتي للاسترجاع</button></div>';}
function blockedSaveMsg(){return staleTab
  ?'لم أستطع الحفظ هنا: نسخة أخرى حفظت بعد هذه. أغلق هذه النسخة وافتح التطبيق من جديد.'
  :'لم أستطع الحفظ: لم أستطع قراءة ذاكرتك المحفوظة، فلم أكتب فوقها شيئاً. استرجع نسخة احتياطية من أدواتي.';}
/* Instinct gap: a blocked save must never wear a success
   message. While writes are blocked, any toast that is not an
   explicit failure/export/restore message is replaced by the
   failure message, so no caller can claim a save that did not
   happen. */
function toast(msg){
  if(writesBlocked()&&!/^(لم أستطع|تعذر|صدّرت|رجعت بياناتك|بدأنا من الصفر|لا توجد قيمة|اكتب|اختر)/.test(String(msg)))
    msg=blockedSaveMsg();
  var t=$('#toast');t.textContent=msg;t.classList.add('show');
  clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('show');},3000);}
/* internal: dialog only. Every outcome (confirm, choice,
   cancel, empty input) resolves here; callers toast success or
   failure in all paths. Labels reuse words already in the app. */
function appDialog(opts){
  return new Promise(function(resolve){
    var host=document.getElementById('app-dialog');
    if(!host){resolve(null);return;}
    var prevFocus=document.activeElement;
    var inputHTML=opts.input
      ?(opts.input.multiline
        ?'<textarea id="app-dialog-input"></textarea>'
        :'<input type="'+(opts.input.type||'text')
          +'" id="app-dialog-input" autocomplete="off">'):'';
    var actions=(opts.actions||[{id:'confirm',label:'تم'}])
      .map(function(a){return '<button type="button" class="btn'
        +(a.danger?' danger':a.ghost?' ghost':'')
        +'" data-dialog-action="'+esc(a.id)+'">'
        +esc(a.label)+'</button>';}).join('');
    host.innerHTML='<div class="app-dialog-card" role="dialog" '
      +'aria-modal="true" aria-label="'+esc(opts.message)+'"><p>'
      +esc(opts.message)+'</p>'+inputHTML
      +'<div class="app-dialog-actions">'+actions
      +'<button type="button" class="btn ghost" '
      +'data-dialog-action="cancel">إلغاء</button></div></div>';
    host.hidden=false;
    var input=document.getElementById('app-dialog-input');
    if(input&&opts.input&&opts.input.value!=null)
      input.value=opts.input.value;
    function close(value){
      host.hidden=true;host.innerHTML='';
      document.removeEventListener('keydown',onKey,true);
      if(prevFocus&&prevFocus.focus)prevFocus.focus();
      resolve(value);}
    function onKey(e){
      if(e.key==='Escape'){e.preventDefault();close(null);}
      if(e.key==='Tab'){
        var f=host.querySelectorAll('button,input,textarea');
        if(!f.length)return;
        var first=f[0],last=f[f.length-1];
        if(e.shiftKey&&document.activeElement===first){
          e.preventDefault();last.focus();}
        else if(!e.shiftKey&&document.activeElement===last){
          e.preventDefault();first.focus();}}}
    document.addEventListener('keydown',onKey,true);
    host.querySelectorAll('[data-dialog-action]').forEach(function(b){
      b.addEventListener('click',function(){
        var id=b.dataset.dialogAction;
        if(id==='cancel'){close(null);return;}
        close({action:id,value:input?input.value:null});});});
    host.onclick=function(e){if(e.target===host)close(null);};
    (input||host.querySelector('[data-dialog-action]')).focus();
  });}
function dialogCancelled(){toast('لم يتغير شيء.');}
/* bottom: padding is measured from the two fixed bars, and
   while a focused question is open the composer shrinks to one
   compact capture line; measured padding keeps escape buttons
   clear, and quick capture stays available. Full size returns
   afterwards. */
function updateBottomBars(){
  var dock=document.getElementById('dock');
  var comp=document.getElementById('composer');
  var questionOpen=currentSec==='now'
    &&(homeMode==='question'||homeMode==='impq'
      ||homeMode==='followup'
      ||!!document.querySelector('#sec-now [data-aq-answer],'
        +'#sec-now [data-aq-skip],#sec-now [data-answer],'
        +'#sec-now [data-impq-answer],#sec-now [data-fu-send],'
        +'#sec-now #qod-skip'));
  document.body.classList.toggle('question-open',questionOpen);
  var dockH=dock?dock.offsetHeight:60;
  var compH=comp?comp.offsetHeight:0;
  var gap=questionOpen?16:26;
  document.documentElement.style.setProperty('--dock-h',dockH+'px');
  document.documentElement.style.setProperty('--composer-h',compH+'px');
  document.documentElement.style.setProperty('--bottom-bars-h',
    'calc('+(dockH+compH+gap)+'px + env(safe-area-inset-bottom))');
}
window.addEventListener('resize',updateBottomBars);
if(window.ResizeObserver){
  var barsRO=new ResizeObserver(updateBottomBars);
  ['dock','composer'].forEach(function(id){
    var el=document.getElementById(id);if(el)barsRO.observe(el);});}
/* v34: every change passes the central pipeline, which
   re-evaluates relations, inferences, signals and insights.
   The interface itself is unchanged. */
function orchestrate(type,payload){
  if(writesBlocked()){toast(blockedSaveMsg());
    return {ok:false,blocked:true};}
  if(!pendingSaveSnapshot)pendingSaveSnapshot=JSON.stringify(state);
  var r=C.processEvent(state,{type:type,payload:payload||{},
    questions:QUESTIONS});
  if(!r.ok)toast('تعذر إتمام هذا التغيير، ولم يتغير شيء عندك.');
  return r;}
/* v36 audit: every other UI write also enters the central
   pipeline. fn performs the existing engine call inside the
   MemoryUpdate stage; later stages re-evaluate dependents and
   sync insights, and any stage failure rolls the write back
   whole. Callers save() only when r.ok. */
function orchestrateApply(label,fn,text){
  if(writesBlocked()){toast(blockedSaveMsg());
    return {ok:false,blocked:true,value:undefined};}
  if(!pendingSaveSnapshot)pendingSaveSnapshot=JSON.stringify(state);
  var value;
  var r=C.processEvent(state,{type:'state.changed',
    payload:{label:label,text:text||''},questions:QUESTIONS},
    {apply:function(st){value=fn(st);
      return value===undefined?true:value;}});
  if(!r.ok)toast('تعذر إتمام هذا التغيير، ولم يتغير شيء عندك.');
  r.value=value;return r;}
function replaceStateContents(st,next){
  Object.keys(st).forEach(function(k){delete st[k];});
  Object.keys(next).forEach(function(k){st[k]=next[k];});
  return true;}
function fmtDate(iso){try{return new Date(iso).toLocaleDateString('ar-MA',{dateStyle:'medium'});}catch(e){return iso;}}
function firstSentences(text,n){
  var parts=String(text||'').split(/(?<=[.。؟!])\s+/).filter(Boolean);
  return parts.slice(0,n||2).join(' ')||String(text||'');}
function download(name,text){var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);},4000);}
/* row-zero: export the quarantined raw text exactly as stored,
   without parsing it; quarantine stays until he decides. */
function exportQuarantineRaw(){
  return idbGet('state.quarantine').then(function(wrapper){
    var raw=C.quarantineExportText(wrapper);
    if(raw===null){toast('لا توجد قيمة محجورة لتصديرها.');return false;}
    download('plis-quarantine-raw.txt',raw);
    toast('صدّرت النص الخام كما هو. القيمة المحجورة باقية حتى تقرر أنت.');
    return true;}).catch(function(){
    toast('تعذر قراءة القيمة المحجورة للتصدير. لم أمسح شيئاً.');
    return false;});}
function pickFile(cb){var i=document.createElement('input');i.type='file';i.accept='.json,application/json';
  i.onchange=function(){var f=i.files[0];if(!f)return;f.text().then(cb);};i.click();}
function copyText(text,okMsg,onOk){
  function fallback(){
    var ta=document.createElement('textarea');ta.value=text;
    ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);
    ta.focus();ta.select();
    var done=false;try{done=document.execCommand('copy');}catch(e){}
    document.body.removeChild(ta);
    if(done&&onOk)onOk();
    toast(done?okMsg:'تعذر النسخ. استعمل زر تنزيل الملف.');}
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(function(){
      if(onOk)onOk();toast(okMsg);},fallback);
  }else fallback();}
function daysWord(n){
  if(n===0)return 'بدأتها اليوم';
  if(n===1)return 'بدأتها أمس';
  if(n===2)return 'بدأتها قبل يومين';
  return 'بدأتها قبل '+n+' أيام';}
function agoWord(n){
  if(n===0)return 'اليوم';
  if(n===1)return 'أمس';
  if(n===2)return 'قبل يومين';
  if(n>=11)return 'قبل '+n+' يوماً';
  return 'قبل '+n+' أيام';}

/* ---------- التنقل: خمسة أقسام واضحة ---------- */
document.querySelectorAll('#dock button').forEach(function(b){
  b.addEventListener('click',function(){show(b.dataset.sec);});});
function show(sec){currentSec=sec;homeMode=null;discDetail=null;memDetail=null;
  /* v24: الإدخال السريع ثابت في كل الأقسام، بمتناول الإبهام دائماً */
  document.querySelectorAll('#dock button').forEach(function(b){b.classList.toggle('active',b.dataset.sec===sec);});
  document.querySelectorAll('.section').forEach(function(s){s.classList.remove('active');});
  $('#sec-'+sec).classList.add('active');render();window.scrollTo(0,0);updateBottomBars();}
/* Render reads only: screens render from a deep copy, so any
   sync/write inside a view function can never touch real state.
   All real writes go through orchestrate/orchestrateApply. */
function render(){
  var realState=state;
  try{state=JSON.parse(JSON.stringify(realState));renderScreen();}
  finally{state=realState;}
  updateBottomBars();
}
function renderScreen(){
  if(loadFailed&&currentSec!=='tools'){
    var titles={now:'يومي',discoveries:'اكتشافات',
      decisions:'قراراتي وتجاربي',memory:'ذاكرتي'};
    var host0=$('#sec-'+currentSec);
    if(host0){host0.innerHTML=loadFailedHTML(titles[currentSec]||'يومي');
      var lf=$('#lf-tools');
      if(lf)lf.addEventListener('click',function(){show('tools');});}
  }
  else if(currentSec==='now')renderNow();
  else if(currentSec==='discoveries')renderDiscoveries();
  else if(currentSec==='decisions')renderDecisions();
  else if(currentSec==='tools')renderTools();
  else renderMemory();
  if(staleTab){
    var hostS=document.querySelector('.section.active')||$('#sec-now');
    if(hostS&&!hostS.querySelector('#stale-tab-card')){
      var cardS=document.createElement('div');
      cardS.className='card';cardS.id='stale-tab-card';
      cardS.innerHTML='<h2>لم أستطع الحفظ في هذه النسخة</h2>'
        +'<p>نسخة أخرى من التطبيق حفظت بعد هذه، فأوقفت الكتابة '
        +'هنا حتى لا تدهس إحداهما الأخرى. أغلق هذه النسخة '
        +'وافتح التطبيق من جديد، وكل ما حفظته النسخة الأخرى '
        +'سيظهر لك.</p>'
        +'<button class="btn" id="stale-reload">'
        +'أعد فتح التطبيق الآن</button>';
      hostS.insertBefore(cardS,hostS.firstChild);
      cardS.querySelector('#stale-reload')
        .addEventListener('click',function(){location.reload();});}}
  if(loadFailed){
    var host=document.querySelector('.section.active')||$('#sec-now');
    if(host&&!host.querySelector('#quarantine-card')){
      var card=document.createElement('div');
      card.className='card';card.id='quarantine-card';
      card.innerHTML='<h2>لم أستطع قراءة ذاكرتك المحفوظة</h2>'
        +'<p>لم أكتب فوقها شيئاً ولم أمحها. صدّر النص الخام '
        +'المحجور كما هو، أو استرجع نسخة احتياطية من أدواتي. '
        +'القيمة المحجورة تبقى حتى تقرر أنت.</p>'
        +'<button class="btn" id="export-quarantine">'
        +'تصدير النص الخام المحجور</button>';
      host.insertBefore(card,host.firstChild);
      card.querySelector('#export-quarantine')
        .addEventListener('click',exportQuarantineRaw);}}
}

/* ---------- ما هي الخطوة الآن؟ ---------- */
function runningExperiment(){
  return state.experiments.filter(function(x){return x.status==='running';}).slice(-1)[0]||null;}
function importedDiscoveries(){
  return (state.imported||[]).filter(function(d){return d.kind==='discovery'
    &&!d.supersededBy&&d.status!=='INVALIDATED'
    &&!state.discoveries.dismissed[d.id]
    &&!state.experiments.some(function(x){return x.discoveryId===d.id;});});}
function localDiscoveries(){
  if(Object.keys(state.answers).length<8)return[];
  return C.generateDiscoveries(state,QUESTIONS);}

/* ---------- سؤال واحد، أزرار كبيرة ---------- */
function bindQuestions(root){
  root.querySelectorAll('[data-answer]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.answer;})[0];
      var r=orchestrateApply('answer',function(st){
        return C.applyAnswer(st,q,q.options[+b.dataset.opt],null);},q.text);
      if(!r.ok)return;
      save();homeMode=null;toast('سجلت جوابك. شكراً.');render();});});
  root.querySelectorAll('[data-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.free;})[0];
      var txt=$('#free-'+q.id).value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      var r=orchestrateApply('answer',function(st){
        return C.applyAnswer(st,q,null,txt);},txt);
      if(!r.ok)return;
      save();homeMode=null;toast('سجلت جوابك. شكراً.');render();});});
  root.querySelectorAll('[data-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('skip-question',function(st){
        st.skipped[b.dataset.skip]=new Date().toISOString();return true;});
      if(!r.ok)return;
      save();
      toast('حسناً، سؤال آخر.');render();});});
}

/* ---------- سؤال من Muse: يصله فعلاً ويجيب عليه ---------- */
function impQuestionHTML(q,pendingCount){
  var h='<p class="muted">سؤال من Muse بعد كلامكما. '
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
      var r=orchestrateApply('answer-imported',function(st){
        return C.answerImportedQuestion(st,b.dataset.impqAnswer,b.dataset.label);});
      if(r.ok&&r.value)done();});});
  root.querySelectorAll('[data-impq-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var txt=$('#impq-free').value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      var r=orchestrateApply('answer-imported',function(st){
        return C.answerImportedQuestion(st,b.dataset.impqFree,txt);},txt);
      if(r.ok&&r.value)done();});});
  var later=$('#impq-later');
  if(later)later.addEventListener('click',function(){
    impqDismissed=true;homeMode=null;render();});
}

/* ---------- سؤال عن السبب واحد من كلامه الحر: لماذا؟ ---------- */
function followupHTML(ev){
  return '<p class="muted">سؤال عن السبب عن كلامك أنت. جوابك يعلّمني ما وراء الجواب.</p>'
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
      var r=orchestrateApply('answer-followup',function(st){
        return C.answerFollowup(st,b.dataset.fuSend,txt);},txt);
      if(r.ok&&r.value){
        homeMode=null;save();toast('سجلت جوابك. شكراً.');render();}});});
  root.querySelectorAll('[data-fu-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('skip-followup',function(st){
        C.skipFollowup(st,b.dataset.fuSkip);return true;});
      if(!r.ok)return;
      homeMode=null;save();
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
function startExperiment(title,hypothesis,discoveryId,confidence){
  var r=orchestrateApply('experiment-start',function(st){
    return C.createExperiment(st,{title:title,hypothesis:hypothesis||'',
      duration:'أسبوع',confidence:confidence||0.5,
      discoveryId:discoveryId||null});},title);
  if(!r.ok)return;
  save();toast('بدأت التجربة. خطوتك الآن في الأعلى.');show('now');
}
function bindDiscoveryActions(root,locals){
  root.querySelectorAll('[data-feedback]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('validation-feedback',function(st){
        return C.recordFeedback(st,{kind:b.dataset.feedback,
          targetId:b.dataset.fbTarget,
          targetTitle:b.dataset.fbTitle,
          ruleId:b.dataset.fbRule});});
      if(!r.ok)return;
      save();
      toast(r.value&&r.value.duplicate
        ?'تصحيحك هذا مسجل من قبل، ولن أضاعفه.'
        :'سجلت تصحيحك كإشارة تحسين مرتبطة بهذا السجل.');
      render();});});
  root.querySelectorAll('[data-start-imp]').forEach(function(b){
    b.addEventListener('click',function(){
      var d=state.imported.filter(function(x){return x.id===b.dataset.startImp;})[0];if(!d)return;
      startExperiment(d.title,d.experiment||d.idea,d.id,0.55);});});
  root.querySelectorAll('[data-dismiss-imp]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('dismiss-discovery',function(st){
        st.discoveries.dismissed[b.dataset.dismissImp]=new Date().toISOString();
        return true;});
      if(!r.ok)return;
      save();toast('حسناً. تعلمت من رفضك.');render();});});
  root.querySelectorAll('[data-start-local]').forEach(function(b){
    b.addEventListener('click',function(){
      var d=(locals||[]).filter(function(x){return x.id===b.dataset.startLocal;})[0];if(!d)return;
      startExperiment(d.title,d.experiment||d.idea,d.id,d.ranking.confidence);});});
  root.querySelectorAll('[data-dismiss-local]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('dismiss-discovery',function(st){
        st.discoveries.dismissed[b.dataset.dismissLocal]=new Date().toISOString();
        return true;});
      if(!r.ok)return;
      save();toast('حسناً. تعلمت من رفضك.');render();});});
}

/* ---------- الآن: نظرة على حياتك ---------- */
var TYPE_AR={personal:'معلومة شخصية',event:'حدث',decision:'قرار',goal:'هدف',
  knowledge:'معرفة',experiment:'تجربة',hypothesis:'فكرة لم تثبت'};
function typeLabel(t){return TYPE_AR[t]||'معلومة';}
function sourceLabel(e){
  if(e.tags&&e.tags.indexOf('imported-question')>=0)
    return e.status==='answered'?'سؤال من Muse، أجبت عنه':'سؤال من Muse ينتظر جوابك';
  /* v52: screen reads the one source field, never writes it */
  return C.sourceLabelOf(e);}
var ICON={
  settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  scale:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>',
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
  pen:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'};
function screenHead(kicker,title,desc,withSettings){
  return '<div class="screen-head"><div class="grow">'
    +(kicker?'<div class="screen-kicker">'+esc(kicker)+'</div>':'')
    +'<h1 class="screen-title">'+esc(title)+'</h1>'
    +(title==='يومي'?'<div class="screen-date">'
      +esc(new Date().toLocaleDateString('ar-MA',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))
      +'</div>':'')
    +(desc?'<p class="screen-desc">'+esc(desc)+'</p>':'')
    +'</div>'
    +(withSettings?'<button class="icon-btn" id="go-settings" aria-label="الأدواتي">'+ICON.settings+'</button>':'')
    +'</div>';
}
/* v34: التقط الآن، رتّب لاحقاً — النص أولاً وزر الحفظ،
   والنوع والتاريخ تفاصيل اختيارية مطوية لا تعترض الفكرة. */
function captureHTML(){
  return '<p class="step-title">ماذا حدث؟</p>'
    +'<p class="muted">اكتبه بكلماتك كما هو، وأحفظه كما هو. '
    +'الترتيب لاحقاً، أو أبداً.</p>'
    +'<textarea id="cap-text" placeholder="ماذا حدث أو خطر ببالك؟"></textarea>'
    +'<button class="btn" id="cap-add">احفظه الآن</button>'
    +'<details class="fold"><summary>تفاصيل اختيارية</summary>'
    +'<div class="fold-body">'
    +'<label>نوعه؟</label>'
    +'<select id="cap-type"><option value="">لا أعرف بعد — أرتّبها لاحقاً</option>'
    +'<option value="event">حدث</option>'
    +'<option value="knowledge">فكرة</option><option value="decision">قرار</option>'
    +'<option value="goal">هدف</option></select>'
    +'<label>متى حدث؟ (إن كان في يوم آخر)</label>'
    +'<input type="date" id="cap-date">'
    +'</div></details>'
    +'<details class="fold"><summary>هدف جديد؟ املأ ما تعرفه فقط</summary>'
    +'<div class="fold-body">'
    +'<label>الهدف</label><input id="gb-goal" placeholder="مثال: أتعلم الإنجليزية">'
    +'<label>النتيجة التي تريدها (اختياري)</label><input id="gb-result">'
    +'<label>متى تقريباً؟ (اختياري)</label><input id="gb-when">'
    +'<label>ما عندك يساعدك؟ (اختياري)</label><input id="gb-resources">'
    +'<label>ما قد يعيقك؟ (اختياري)</label><input id="gb-constraints">'
    +'<label>أول خطوة صغيرة (اختياري)</label><input id="gb-step">'
    +'<button class="btn" id="gb-save">احفظ الهدف</button>'
    +'</div></details>'
    +'<button class="btn ghost" id="cap-back">رجوع</button>';
}
function saveCapture(type,txt,occurredAt){
  var before=state.evidence.length;
  var r=orchestrateApply('capture',function(st){
    return C.quickCapture(st,txt,{type:type||'',
      occurredAt:occurredAt||null});},txt);
  if(!r.ok)return;
  var ev=r.value;
  if(state.evidence.length>before){
    save();
    try{lastBenefit=C.interactionBenefit49(state,{text:txt});
      lastFollowup49=ev?C.followupAfterCapture49(state,ev):null;
      lastFeedback=null;}catch(e){}
    toast(ev&&C.classifyEvidence(ev)==='UNKNOWN'
      ?'سجلت أنك لا تعرف بعد، ولم أضف معلومة.'
      :ev&&ev.tags&&ev.tags.indexOf('inbox')>=0
      ?'حفظته كما هو. رتّبه متى شئت، أو اتركه.'
      :'تم الحفظ في ذاكرتك.');
  }else{
    save();
    toast('هذا مسجل عندي أصلاً؛ التكرار لا يضيف دليلاً جديداً.');
  }
}
function heroDiscoveryHTML(item){
  var d=item.d;
  return '<div class="card hero"><div class="step-label">أهم ما يستحق انتباهك</div>'
    +'<p class="step-title">'+esc(d.title)+'</p>'
    +'<p class="hero-summary">'+esc(firstSentences(d.idea,2))+'</p>'
    +'<p class="hero-reason">ظهر لأنه يربط '+item.evCount+' من كلامك'
    +(item.domains.length?' في '+esc(item.domains.join(' و')):'')+'.</p>'
    +'<button class="btn" data-hero-detail="'+esc(item.key)+'">اكتشف التفاصيل</button>'
    +(item.src==='imp'
      ?'<button class="btn ghost" data-start-imp="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
       +'<button class="btn ghost" data-dismiss-imp="'+esc(d.id)+'">ليس الآن</button>'
      :'<button class="btn ghost" data-start-local="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
       +'<button class="btn ghost" data-dismiss-local="'+esc(d.id)+'">ليس الآن</button>')
    +'</div>';
}

/* ---------- توحيد الكيانات: اقتراح فقط، والتأكيد لك ---------- */
function mergeProposals(){try{return C.mergeProposals(state);}catch(e){return[];}}
function mergeCardHTML(p){
  return '<div class="card"><div class="step-label">يبدو أن هذين عن الشيء نفسه</div>'
    +'<p class="b">«'+esc(p.aLabel)+'»</p>'
    +'<p class="b">«'+esc(p.bLabel)+'»</p>'
    +'<p class="muted">'+esc(p.reason)+'. لن أدمج شيئاً حتى تؤكد أنت، '
    +'والدمج لا يحذف أي معلومة.</p>'
    +'<div class="btn-row">'
    +'<button class="btn" data-merge-yes="'+esc(p.key)+'">نعم، الشيء نفسه</button>'
    +'<button class="btn ghost" data-merge-no="'+esc(p.key)+'">ليس نفسه</button>'
    +'</div></div>';
}
function bindMergeActions(root){
  root.querySelectorAll('[data-merge-yes]').forEach(function(b){
    b.addEventListener('click',function(){
      var p=mergeProposals().filter(function(x){return x.key===b.dataset.mergeYes;})[0];
      if(!p){render();return;}
      var r=orchestrateApply('merge-confirm',function(st){
        return C.confirmMerge(st,p.aKey,p.bKey);});
      var ent=r.ok?r.value:null;
      if(r.ok)save();
      toast(ent?'جمعتهما تحت «'+ent.name+'». كل كلامك محفوظ كما هو.'
        :'لم أستطع الجمع، لم يتغير شيء.');
      render();});});
  root.querySelectorAll('[data-merge-no]').forEach(function(b){
    b.addEventListener('click',function(){
      var p=mergeProposals().filter(function(x){return x.key===b.dataset.mergeNo;})[0];
      if(!p){render();return;}
      var r=orchestrateApply('merge-reject',function(st){
        C.rejectMerge(st,p.aKey,p.bKey);return true;});
      if(!r.ok)return;
      save();
      toast('حسناً، لن أقترح هذين مجدداً.');render();});});
}

/* ---------- محرك السياق: عندي قرار ---------- */
var ctxTopic='money', ctxText='', ctxResult=null;
var CTX_TOPICS=[['money','مالي'],['work','عمل'],['learning','تعلم'],
  ['health','صحة'],['relationships','علاقات'],['general','عام']];
var CTX_DOMAIN={money:'money',work:'work',learning:'learning',
  health:'health',relationships:'relationships',general:'thinking'};
function contextHTML(){
  var h='<div class="card"><div class="step-label">عندي قرار</div>'
    +'<p class="step-title">ما القرار الذي تفكر فيه؟</p>'
    +'<p class="muted">سأجمع من ذاكرتك ما يرتبط بهذا القرار فقط: '
    +'مواردك وأهدافك والتزاماتك ووقتك وقيودك، كل عنصر بمصدره وسبب إدراجه. '
    +'وما لا أعرفه سأقوله لك كسؤال، لا أخترعه.</p>'
    +'<div class="chips">'+CTX_TOPICS.map(function(t){
      return '<button class="chip'+(ctxTopic===t[0]?' active':'')
        +'" data-ctx-topic="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div>'
    +'<textarea id="ctx-text" placeholder="اكتب قرارك بكلماتك…">'
    +esc(ctxText)+'</textarea>'
    +'<button class="btn" id="ctx-build">اجمع ما يرتبط بهذا القرار</button>'
    +'<button class="btn ghost" id="ctx-back">رجوع</button></div>';
  if(!ctxResult)return h;
  var r=ctxResult;
  h+='<div class="card"><div class="step-label">ما حول قرارك · '
    +esc(r.query.topicLabel)+'</div>'
    +'<p>'+esc(r.note)+'</p>'
    +(r.entities.length?'<p class="muted">عن: '
      +esc(r.entities.map(function(e){return e.name;}).join('، '))+'</p>':'')
    +'</div>';
  r.groups.forEach(function(g){
    h+='<div class="sec-label">'+esc(g.label)+'</div>';
    g.items.forEach(function(it){
      var meta=[C.EPISTEMIC_AR[it.epistemic]||'',
        it.source==='imported'?'جاء من كلام مع Muse':'قلته أنت',
        it.recordedAt?fmtDate(it.recordedAt):'',
        it.supportLabel||'',
        it.status==='CONTRADICTED'?'متعارض مع أدلته':'',
        it.status==='NEEDS_REVIEW'?'يحتاج إلى تحقق':'']
        .filter(Boolean).join(' · ');
      var inner='<span class="grow"><span class="t">'+esc(it.title)+'</span><br>'
        +'<span class="b" style="white-space:normal">'+esc(it.body)+'</span><br>'
        +'<span class="b">'+esc(meta)+'</span><br>'
        +'<span class="b">لماذا هنا؟ '+esc(it.reasons.join('؛ '))+'</span></span>';
      if(it.kind==='evidence')
        h+='<button class="list-item" data-ctx-ev="'+esc(it.id)+'">'+inner
          +'<span class="chev">'+ICON.chev+'</span></button>';
      else
        h+='<div class="list-item" style="cursor:default">'+inner+'</div>';
    });
  });
  if(r.gaps.length){
    h+='<div class="sec-label">ما لا أعرفه بعد عن هذا القرار</div>';
    r.gaps.forEach(function(gap,i){
      h+='<div class="card"><p class="b">'+esc(gap.question)+'</p>'
        +'<textarea id="ctx-gap-'+i+'" placeholder="جوابك بكلماتك…"></textarea>'
        +'<button class="btn ghost" data-ctx-gap="'+i+'">احفظ جوابي</button></div>';
    });
  }
  if(r.signals&&r.signals.length){
    h+='<div class="sec-label">تنبيهات مرتبطة بهذا القرار</div>';
    r.signals.forEach(function(sig){
      h+='<div class="card"><div class="step-label">تنبيه · '
        +esc(sig.typeLabel)+'</div><p class="b">'+esc(sig.title)+'</p>'
        +'<p class="muted">'+esc(sig.reason)+'</p></div>';});
  }
  var obCtx=(r.opportunities||[]).concat(r.blindSpots||[]);
  if(obCtx.length){
    h+='<div class="sec-label">فرص وأشياء قد لا تراها مرتبطة بقرارك</div>';
    obCtx.forEach(function(item){
      h+='<div class="card"><div class="step-label">'
        +esc(item.typeLabel)+'</div><p class="b">'
        +esc(item.title)+'</p><p class="muted">'
        +esc(item.reason)+'</p><p class="muted">'
        +esc(item.missing)+'</p></div>';});
  }
  if(r.lessons&&r.lessons.length){
    h+='<div class="sec-label">دروس من نتائجك ترتبط بهذا القرار</div>';
    r.lessons.forEach(function(l){h+=lessonCardHTML(l);});
  }
  if(r.reasoning)h+=reasoningHTML(r.reasoning);
  /* v18: save this context as a decision with his own options,
     or reopen the saved decision for the same words */
  var savedDec=ctxDecisionId?C.decisionById(state,ctxDecisionId):null;
  if(!savedDec){
    savedDec=(state.decisions||[]).filter(function(d){
      return C.normalizeText(d.title)===C.normalizeText(ctxText);})[0]
      ||null;
    if(savedDec)ctxDecisionId=savedDec.id;
  }
  if(savedDec){
    h+=decisionHTML(savedDec);
  }else{
    if(r.decisions&&r.decisions.length){
      h+='<div class="sec-label">قرار محفوظ يرتبط بهذا</div>';
      r.decisions.forEach(function(ds){
        h+='<div class="card"><p class="b">'+esc(ds.title)+'</p>'
          +'<p class="muted">'+esc(ds.statusLabel)
          +(ds.chosen?' · اخترت: '+esc(ds.chosen):'')+'</p>'
          +ds.options.map(function(o){
            return '<p class="muted">· '+esc(o.text)+': '
              +esc(o.summary)+'</p>';}).join('')
          +'<button class="btn ghost" data-dec-open="'+esc(ds.id)
          +'">افتح ملف القرار</button></div>';});
    }
    h+='<div class="card"><p class="step-title">احفظه كقرار بخياراتك</p>'
      +'<p class="muted">اكتب خياراتك بكلماتك، وسأعرض بجانب كل خيار '
      +'بأدلتك المؤيدة والمعارضة وما لا نعرفه عنه، بلا حكم من عندي. '
      +'وعندما تقرر، أراجع معك ما حدث فعلاً بعد أسبوعين.</p>'
      +'<button class="btn" id="ctx-save-decision">'
      +'احفظه كقرار</button></div>';
  }
  var ex=r.excluded,exParts=[];
  if(ex.unrelated)exParts.push(ex.unrelated+' معلومة لا ترتبط بهذا القرار');
  if(ex.expired)exParts.push(ex.expired+' انتهت صلاحيتها');
  if(ex.invalidated)exParts.push(ex.invalidated+' استنتاج بلا دليل حي');
  if(ex.duplicate)exParts.push(ex.duplicate+' مكررة لا تضيف دليلاً');
  if(exParts.length)
    h+='<p class="muted">استبعدت: '+esc(exParts.join('، '))+'.</p>';
  h+='<div class="card"><p class="muted">تريد نظرة أعمق في هذا القرار؟ '
    +'انسخ نص قرارك والصقها عند Muse. بياناتك لا تخرج إلا بفعلك.</p>'
    +'<button class="btn" id="ctx-copy">انسخ نص قرارك لـ Muse</button></div>';
  return h;
}
function bindContext(el){
  el.querySelectorAll('[data-ctx-topic]').forEach(function(b){
    b.addEventListener('click',function(){
      ctxTopic=b.dataset.ctxTopic;render();});});
  var back=$('#ctx-back');
  if(back)back.addEventListener('click',function(){
    homeMode=null;ctxResult=null;ctxDecisionId=null;decChoosing=null;
    render();window.scrollTo(0,0);});
  var build=$('#ctx-build');
  if(build)build.addEventListener('click',function(){
    ctxText=$('#ctx-text').value.trim();
    ctxDecisionId=null;decChoosing=null;
    ctxResult=C.buildContext(state,{text:ctxText,topic:ctxTopic});
    render();});
  el.querySelectorAll('[data-ctx-ev]').forEach(function(b){
    b.addEventListener('click',function(){
      memDetail=b.dataset.ctxEv;show('memory');});});
  el.querySelectorAll('[data-ctx-gap]').forEach(function(b){
    b.addEventListener('click',function(){
      var i=Number(b.dataset.ctxGap);
      var gap=ctxResult&&ctxResult.gaps[i];if(!gap)return;
      var txt=$('#ctx-gap-'+i).value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      var r=orchestrate('evidence.added',{fields:{type:'personal',
        title:gap.question,body:txt,source:'user',epistemic:C.answerEpistemic(txt),
        domain:CTX_DOMAIN[ctxTopic]||'thinking',
        tags:['context-gap',gap.facet]}});
      if(!r.ok)return;
      save();toast(C.answerEpistemic(txt)==='UNKNOWN'?'سجلت أنك لا تعرف بعد، ولم أضف معلومة.':'حفظته.');
      ctxResult=C.buildContext(state,{text:ctxText,topic:ctxTopic});
      render();});});
  var copy=$('#ctx-copy');
  if(copy)copy.addEventListener('click',function(){
    copyText(JSON.stringify(
      C.contextExport(state,{text:ctxText,topic:ctxTopic}),null,2),
      'نسخت نص قرارك. الصقها الآن عند Muse.');});
}



/* ---------- Decision Engine v18: خياراته بكلماته، أدلة بلا حكم ----------
   Inside «عندي قرار»: save the context as a decision, write his
   options, see per-option evidence and unknowns in simple lines
   (evidence behind «أرني الدليل»), choose with his reason and a
   review date. A due review asks what actually happened. No new
   section, no scores, no predictions. */
var ctxDecisionId=null, decChoosing=null, decReviewDays=14;
function decisionEvidenceListHTML(title,list){
  if(!list||!list.length)return '';
  var h='<h3>'+title+'</h3>';
  list.slice(0,5).forEach(function(r){
    h+='<button class="list-item" data-dec-ev="'+esc(r.evidenceId)+'">'
      +'<span class="grow"><span class="t">«'
      +esc(String(r.body||r.title||'').slice(0,120))+'»</span><br>'
      +'<span class="b">'+esc(C.EPISTEMIC_AR[r.epistemic]||'')+' · '
      +(r.source==='imported'?'جاء من كلام مع Muse':'قلته أنت')
      +(r.recordedAt?' · '+fmtDate(r.recordedAt):'')
      +(r.sharedWords&&r.sharedWords.length
        ?' · كلمات مشتركة: '+esc(r.sharedWords.join('، ')):'')
      +'</span></span><span class="chev">'+ICON.chev+'</span></button>';});
  return h;
}
function decisionReviewHTML(d){
  var chosen=(d.options||[]).filter(function(o){
    return o.id===d.chosenOptionId;})[0];
  var days=d.decidedAt?Math.max(0,Math.floor(
    (Date.now()-new Date(d.decidedAt).getTime())/86400000)):0;
  return '<p class="step-title">'
    +(days>=13?'مر أسبوعان على قرارك':'حان وقت مراجعة قرارك')
    +'… ماذا حدث؟</p>'
    +'<p>قررت في «'+esc(d.title)+'»'
    +(chosen?' واخترت: '+esc(chosen.text):'')
    +(d.reason?' — سببك يومها: '+esc(d.reason):'')
    +(d.expected?'<br>توقعت يومها: '+esc(d.expected):'')+'</p>'
    +'<p class="muted">النتيجة كما حدثت فعلاً هي ما يعلّمني، '
    +'نجاحاً كانت أو لا.</p>'
    +'<label>ماذا حدث فعلاً؟</label>'
    +'<textarea id="dec-outcome" placeholder="بكلماتك…"></textarea>'
    +'<label>ماذا تعلمت؟</label>'
    +'<textarea id="dec-lesson" placeholder="الدرس…"></textarea>'
    +'<label>ما الذي ستعدّله؟ (اختياري)</label>'
    +'<textarea id="dec-adjust" placeholder="التعديل…"></textarea>'
    +'<button class="btn" data-dec-verdict="worked">حدث كما أردت</button>'
    +'<div class="btn-row">'
    +'<button class="btn ghost" data-dec-verdict="partial">جزئياً</button>'
    +'<button class="btn danger" data-dec-verdict="didnt">لم ينجح</button></div>'
    +'<button class="btn ghost" data-dec-verdict="unresolved">لم يتضح بعد</button>'
    +'<button class="btn ghost" data-dec-defer="1">أحتاج وقتاً آخر</button>';
}

function decisionAnalysisHTML(d){
  var a=C.decisionIntelligence(state,d.id);
  if(!a)return '';
  var h='<div class="card"><div class="step-label">تحليل قرارك · '
    +esc(a.lifecycleLabel)+'</div>'
    +'<p class="step-title">'
    +esc(a.recommendation.label)+'</p>'
    +'<p>'+esc(a.recommendation.line)+'</p>'
    +'<p class="muted">'+esc(a.note)+'</p>';
  if(a.valueOfInformation)
    h+='<p><b class="gold">معلومة قد تغيّر القرار:</b> '
      +esc(a.valueOfInformation.question)+'<br>'
      +'<span class="muted">'+esc(a.valueOfInformation.why)
      +' ستظهر لك في سؤال اليوم، سؤالاً واحداً في كل مرة.</span></p>';
  h+='<details><summary>السياق الذي جمعته من ذاكرتك</summary>';
  if(!a.context.items.length)
    h+='<p class="muted">لا معلومات مرتبطة مسجلة بعد.</p>';
  a.context.groups.forEach(function(g){
    h+='<h3>'+esc(g.label)+'</h3>';
    g.items.slice(0,5).forEach(function(it){
      h+='<p>· «'+esc(String(it.body||it.title||'').slice(0,120))
        +'» <span class="muted">('
        +esc(C.EPISTEMIC_AR[it.epistemic]||'')+' · '
        +(it.source==='imported'?'من كلام مع Muse':'قلته أنت')
        +(it.recordedAt?' · '+fmtDate(it.recordedAt):'')+')</span></p>';});});
  h+='<p class="muted">استبعدت ما لا يرتبط بقرارك، ولم أجمع '
    +'ذاكرتك كلها عشوائياً.</p></details>';
  h+='<details><summary>هيكل القرار: ما أعرفه وما ينقصني</summary>'
    +'<p>المجال: '+esc(a.structure.domain)+'</p>'
    +'<p>الهدف: '+esc(a.structure.goalStated
      ||a.structure.goalInferred||'غير مسجل')
    +' <span class="muted">('+esc(a.structure.goalNote)+')</span></p>'
    +(a.structure.reasonStated?'<p>سبب التفكير: '
      +esc(a.structure.reasonStated)+'</p>':'')
    +(a.structure.timeframe?'<p>الإطار الزمني: '
      +esc(a.structure.timeframe)+'</p>':'')
    +'<p>قيود مسجلة: '+a.structure.constraints.length
    +' · موارد مرتبطة: '+a.structure.resources.length+'</p>';
  a.unknowns.slice(0,6).forEach(function(u){
    h+='<p class="muted">لا أعرف: '+esc(u)+'</p>';});
  h+='<label>هدفك من هذا القرار بكلماتك</label>'
    +'<input type="text" id="dec-goal" value="'
    +esc(d.goalText||'')+'" placeholder="مثال: دخل أفضل بلا إرهاق">'
    +'<label>لماذا تفكر فيه الآن؟</label>'
    +'<input type="text" id="dec-why" value="'
    +esc(d.reasonWhy||'')+'" placeholder="سببك بكلماتك">'
    +'<label>متى يجب أن يُحسم؟</label>'
    +'<input type="text" id="dec-when" value="'
    +esc(d.timeframe||'')+'" placeholder="مثال: قبل نهاية الشهر">'
    +'<button class="btn ghost" data-dec-structure="1">'
    +'احفظ هيكل القرار</button></details>';
  if(a.derivedAlternatives.length){
    h+='<details><summary>بدائل مشتقة من كلامك ومواردك</summary>';
    a.derivedAlternatives.forEach(function(alt,i){
      h+='<p>· '+esc(alt.text)+'<br><span class="muted">أساسه: '
        +esc(alt.basis)
        +(alt.assumptions.length?' · يفترض: '
          +esc(alt.assumptions.join('؛ ')):'')+'</span></p>'
        +'<button class="btn ghost" data-dec-derived="'+i+'">'
        +'أضفه خياراً عندي</button>';});
    h+='<p class="muted">لا أخترع موارد غير مسجلة؛ كل مشتق '
      +'من خياراتك أو مواردك أو قيودك.</p></details>';}
  h+='<details><summary>مقارنة البدائل بمعاييرك</summary>'
    +'<p class="muted">'+esc(a.comparison.note)+'</p>';
  a.comparison.userCriteria.forEach(function(c){
    h+='<h3>'+esc(c.text)+' <span class="muted">(أولوية: '
      +(c.priority==='high'?'عالية':c.priority==='low'?'منخفضة':'عادية')
      +')</span></h3>';
    c.perOption.forEach(function(cell){
      h+='<p class="muted">· '+esc(cell.text)+': '
        +esc(cell.line)+'</p>';});
    h+='<div class="btn-row">'
      +'<button class="btn ghost" data-dec-prio="'+esc(c.criterionId)
      +':high">أولوية عالية</button>'
      +'<button class="btn ghost" data-dec-prio="'+esc(c.criterionId)
      +':normal">عادية</button>'
      +'<button class="btn ghost" data-dec-prio="'+esc(c.criterionId)
      +':low">منخفضة</button></div>';});
  a.comparison.dimensions.forEach(function(dim){
    h+='<p><b>'+esc(dim.label)+':</b> '
      +dim.perOption.map(function(cell){
        return esc(cell.text)+' — '+esc(cell.verdict);}).join(' · ')
      +'</p>';});
  h+='</details>';
  h+='<details><summary>المخاطر والسيناريوهات المشروطة</summary>';
  a.risks.forEach(function(r){
    h+='<h3>'+esc(r.text)+' · '+esc(r.reversibility.label)+'</h3>';
    r.evidenceBacked.forEach(function(x){
      h+='<p>· '+esc(x.line)+'</p>';});
    r.hypothetical.forEach(function(x){
      h+='<p class="muted">· '+esc(x.line)+'</p>';});
    r.pastActual.forEach(function(x){
      h+='<p>· حدث فعلاً قبلاً في «'+esc(x.title)+'»: '
        +esc(x.outcome)+'</p>';});
    h+='<p class="muted">تقليل الضرر: '+esc(r.mitigation)
      +'<br>'+esc(r.secondary)+'</p>';});
  a.scenarios.forEach(function(sc){
    h+='<h3>سيناريوهات «'+esc(sc.text)+'»</h3>';
    sc.scenarios.forEach(function(x){
      h+='<p>· <b>'+esc(x.label)+':</b> '+esc(x.line)+'</p>';});
    h+='<p class="muted">'+esc(sc.note)+' ما قد يغيّرها: '
      +esc(sc.whatChangesIt)+'</p>';});
  h+='</details>';
  if(a.experimentSuggestion&&d.status==='open')
    h+='<p><b class="gold">قبل الالتزام الكامل:</b> '
      +esc(a.experimentSuggestion.text)+'</p>'
      +'<button class="btn ghost" data-dec-experiment="1">'
      +'ابدأ هذه التجربة الصغيرة</button>';
  if(a.learning)
    h+='<details><summary>ما تعلمته من نتيجة هذا القرار</summary>'
      +'<p>اخترت: '+esc(a.learning.chosen)
      +(a.learning.reason?' — سببك: '+esc(a.learning.reason):'')
      +'</p><p>'+esc(a.learning.difference)+'</p>'
      +(a.learning.lesson?'<p>الدرس: '+esc(a.learning.lesson)+'</p>':'')
      +'<p class="muted">تحليل يوم القرار محفوظ كما كان'
      +(a.learning.snapshotFrozenAt?' في '
        +fmtDate(a.learning.snapshotFrozenAt):'')
      +'، ولا يُعدَّل بمعلومات جديدة.</p></details>';
  h+='</div>';
  return h;
}
function decisionHTML(d){
  var file=C.decisionFile(state,d.id);
  if(!file)return '';
  var h='<div class="card hero"><div class="step-label">قراري · '
    +esc(file.decision.statusLabel)+'</div>'
    +'<p class="step-title">'+esc(d.title)+'</p>'
    +'<p class="muted">'+esc(file.note)+'</p>';
  if(file.criteria.length){
    h+='<h3>ما يهمك في هذا القرار</h3>';
    file.criteria.forEach(function(c){
      h+='<p>· '+esc(c.text)
        +' <span class="muted">('
        +(c.source==='recorded'?'من ذاكرتك المسجلة':'أضفته أنت')
        +')</span></p>';});
  }
  h+='<details><summary>أضف معياراً يهمك</summary>'
    +'<input type="text" id="dec-new-criterion" '
    +'placeholder="مثال: لا يأخذ من وقت عائلتي">'
    +'<button class="btn ghost" data-dec-add-criterion="1">'
    +'أضف المعيار</button></details></div>';
  h+=decisionAnalysisHTML(d);
  h+=unifiedDecisionHTML(d);
  if(!file.options.length)
    h+='<div class="card"><div class="empty">لا خيارات مكتوبة بعد.<br>'
      +'اكتب خياراتك بكلماتك أسفله.</div></div>';
  file.options.forEach(function(o){
    h+='<div class="card"><div class="step-label">خيار'
      +(o.chosen?' · اخترته':'')+'</div>'
      +'<p class="step-title">'+esc(o.text)+'</p>'
      +'<p>'+esc(o.summary)+'.</p>'
      +'<p class="muted">'+esc(o.note)+'</p>';
    o.criteria.forEach(function(l){
      h+='<p class="muted">· '+esc(l.line)+'</p>';});
    o.unknowns.forEach(function(u){
      h+='<p class="muted">لا أعرف: '+esc(u)+'</p>';});
    h+='<details><summary>أرني الدليل</summary>'
      +decisionEvidenceListHTML('أدلة تؤيده من ذاكرتك',o.supporting)
      +decisionEvidenceListHTML('أدلة تعارضه من ذاكرتك',o.opposing)
      +decisionEvidenceListHTML('مرتبط به بلا حكم',o.related)
      +(o.supporting.length||o.opposing.length||o.related.length
        ?'':'<p class="muted">لا أدلة مرتبطة مسجلة بعد.</p>')
      +'</details>';
    if(d.status==='reviewed'){
      h+='<p class="muted">سجلت نتيجته، فلا اختيار جديد هنا.</p>';
    }else if(decChoosing===o.optionId){
      h+='<label>لماذا تختار هذا؟</label>'
        +'<textarea id="dec-reason" placeholder="سببك بكلماتك…">'
        +esc(d.reason||'')+'</textarea>'
        +'<label>ماذا تتوقع أن يحدث؟ (يُحفظ كما هو قبل النتيجة)</label>'
        +'<textarea id="dec-expected" placeholder="توقعك بكلماتك…">'
        +esc(d.expected||'')+'</textarea>'
        +'<p class="muted">متى أراجع معك ما حدث؟</p>'
        +'<div class="chips">'
        +[[7,'بعد أسبوع'],[14,'بعد أسبوعين'],[30,'بعد شهر']]
          .map(function(r){
            return '<button class="chip'
              +(decReviewDays===r[0]?' active':'')
              +'" data-dec-review-days="'+r[0]+'">'+r[1]
              +'</button>';}).join('')
        +'</div>'
        +'<button class="btn" data-dec-confirm="'+esc(o.optionId)
        +'">أقرر هذا الخيار</button>'
        +'<button class="btn ghost" data-dec-choose="">رجوع</button>';
    }else{
      h+='<button class="btn'+(o.chosen?' ghost':'')
        +'" data-dec-choose="'+esc(o.optionId)+'">'
        +(o.chosen?'هذا اختياري — أغيّره':'أختار هذا')+'</button>';
    }
    h+='</div>';
  });
  h+='<div class="card"><label>خيار آخر تفكر فيه؟</label>'
    +'<input type="text" id="dec-new-option" '
    +'placeholder="اكتب الخيار بكلماتك…">'
    +'<button class="btn" data-dec-add-option="1">أضف الخيار</button>'
    +'</div>';
  if(file.unknowns.length){
    h+='<div class="card"><h3>ما لا أعرفه عن هذا القرار</h3>';
    file.unknowns.forEach(function(u){h+='<p>· '+esc(u)+'</p>';});
    h+='</div>';
  }
  if(file.lessonWarning){
    h+='<div class="card"><div class="step-label">درس من نتائجك</div>'
      +'<p>'+esc(file.lessonWarning)+'</p></div>';
  }
  if(file.pastDecisions.length||file.pastExperiments.length){
    h+='<div class="card"><h3>قرارات وتجارب مشابهة من ذاكرتك</h3>'
      +'<p class="muted">تشابه بالكلمات فقط، لا توقع أن يتكرر '
      +'ما حدث.</p>';
    file.pastDecisions.forEach(function(p){
      h+='<p>· قرار «'+esc(p.title)+'»'
        +(p.chosen?' اخترت فيه: '+esc(p.chosen):'')
        +(p.outcome?' — حدث: '+esc(p.outcome):'')
        +(p.lesson?' — الدرس: '+esc(p.lesson):'')+'</p>';});
    file.pastExperiments.forEach(function(p){
      h+='<p>· تجربة «'+esc(p.title)+'»'
        +(p.outcome?' — نتيجتها: '+esc(p.outcome):'')
        +(p.lesson?' — الدرس: '+esc(p.lesson):'')+'</p>';});
    h+='</div>';
  }
  if(d.status==='decided'){
    var due=C.dueDecisionReviews(state).some(function(x){
      return x.id===d.id;});
    if(due)h+='<div class="card hero"><div class="step-label">'
      +'مراجعة قرارك</div>'+decisionReviewHTML(d)+'</div>';
    else h+='<div class="card"><p>قررته في '
      +fmtDate(d.decidedAt)+'، وأراجع معك ما حدث في '
      +fmtDate(d.reviewAt)+'.</p></div>';
  }
  if(d.status==='reviewed'&&d.outcome){
    h+='<div class="card"><h3>ما حدث فعلاً</h3><p>'
      +esc(d.outcome.actual)+'</p>'
      +(d.outcome.lesson?'<p><b class="gold">الدرس:</b> '
        +esc(d.outcome.lesson)+'</p>':'')
      +'<p class="muted">راجعته في '
      +fmtDate(d.outcome.recordedAt)+'.</p></div>';
  }
  return h;
}
function openDecision(id){
  var d=C.decisionById(state,id);if(!d)return;
  ctxDecisionId=d.id;decChoosing=null;
  ctxText=d.title;ctxTopic=d.topic||'general';
  ctxResult=C.buildContext(state,{text:ctxText,topic:ctxTopic});
  homeMode='context';show('now');homeMode='context';render();
  window.scrollTo(0,0);
}
function bindDecisionActions(root){
  root.querySelectorAll('[data-dec-ev]').forEach(function(b){
    b.addEventListener('click',function(){
      memDetail=b.dataset.decEv;show('memory');});});
  root.querySelectorAll('[data-dec-open]').forEach(function(b){
    b.addEventListener('click',function(){
      openDecision(b.dataset.decOpen);});});

  root.querySelectorAll('[data-dec-prio]').forEach(function(b){
    b.addEventListener('click',function(){
      var parts=b.dataset.decPrio.split(':');
      var r=orchestrateApply('decision-criterion-priority',function(st){
        return C.setDecisionCriterionPriority(st,ctxDecisionId,
          parts[0],parts[1]);});
      if(!r.ok||!r.value)return;
      save();toast('غيّرت أولوية المعيار وأعدت المقارنة.');render();});});
  var structBtn=root.querySelector('[data-dec-structure]');
  if(structBtn)structBtn.addEventListener('click',function(){
    var r=orchestrateApply('decision-structure',function(st){
      return C.updateDecisionStructure(st,ctxDecisionId,{
        goalText:($('#dec-goal')||{}).value||'',
        reasonWhy:($('#dec-why')||{}).value||'',
        timeframe:($('#dec-when')||{}).value||''});});
    if(!r.ok||!r.value)return;
    save();toast('حفظت هيكل قرارك بكلماتك.');render();});
  root.querySelectorAll('[data-dec-derived]').forEach(function(b){
    b.addEventListener('click',function(){
      var a=C.decisionIntelligence(state,ctxDecisionId);
      var alt=a&&a.derivedAlternatives[Number(b.dataset.decDerived)];
      if(!alt)return;
      var r=orchestrateApply('decision-derived-option',function(st){
        return C.addDecisionOption(st,ctxDecisionId,alt.text,
          {source:'derived',basis:alt.basis,
           assumptions:alt.assumptions});},alt.text);
      if(!r.ok)return;
      save();toast('أضفت البديل المشتق خياراً عندك.');render();});});
  var expBtn=root.querySelector('[data-dec-experiment]');
  if(expBtn)expBtn.addEventListener('click',function(){
    var r=orchestrateApply('decision-experiment',function(st){
      return C.startDecisionExperiment(st,ctxDecisionId);});
    if(!r.ok||!r.value){toast('تعذر بدء التجربة');return;}
    save();toast('بدأت تجربة صغيرة، ونتائجها تُتابع في تجاربك.');
    render();});
  var saveBtn=$('#ctx-save-decision');
  if(saveBtn)saveBtn.addEventListener('click',function(){
    var pr=orchestrate('decision.added',
      {title:ctxText||'قرار بلا عنوان',topic:ctxTopic});
    if(!pr.ok){toast('اكتب قرارك أولاً');return;}
    ctxDecisionId=pr.primaryId;save();
    toast('حفظته كقرار. اكتب خياراتك بكلماتك.');
    render();});
  var addOpt=root.querySelector('[data-dec-add-option]');
  if(addOpt)addOpt.addEventListener('click',function(){
    var txt=$('#dec-new-option').value.trim();
    if(!txt){toast('اكتب الخيار أولاً');return;}
    var r=orchestrateApply('decision-option',function(st){
      return C.addDecisionOption(st,ctxDecisionId,txt);},txt);
    if(!r.ok)return;
    save();toast('أضفت الخيار.');render();});
  var addCrit=root.querySelector('[data-dec-add-criterion]');
  if(addCrit)addCrit.addEventListener('click',function(){
    var txt=$('#dec-new-criterion').value.trim();
    if(!txt){toast('اكتب المعيار أولاً');return;}
    var r=orchestrateApply('decision-criterion',function(st){
      return C.addDecisionCriterion(st,ctxDecisionId,txt);},txt);
    if(!r.ok)return;
    save();toast('أضفت المعيار.');render();});
  root.querySelectorAll('[data-dec-choose]').forEach(function(b){
    b.addEventListener('click',function(){
      decChoosing=b.dataset.decChoose||null;render();});});
  root.querySelectorAll('[data-dec-review-days]').forEach(function(b){
    b.addEventListener('click',function(){
      decReviewDays=Number(b.dataset.decReviewDays);render();});});
  root.querySelectorAll('[data-dec-confirm]').forEach(function(b){
    b.addEventListener('click',function(){
      var reasonEl=$('#dec-reason');
      var expEl=$('#dec-expected');
      var r=orchestrateApply('decision-choose',function(st){
        return C.decideOption(st,ctxDecisionId,b.dataset.decConfirm,
          {reason:reasonEl?reasonEl.value:'',
           expected:expEl?expEl.value:'',
           reviewDays:decReviewDays});});
      var d=r.ok?r.value:null;
      if(!d){toast('تعذر تسجيل القرار');return;}
      decChoosing=null;save();
      toast('سجلت قرارك وسببك. أراجع معك ما حدث في موعده.');
      render();});});
  root.querySelectorAll('[data-dec-verdict]').forEach(function(b){
    b.addEventListener('click',function(){
      var due=C.dueDecisionReviews(state)[0];
      var id=ctxDecisionId&&C.decisionById(state,ctxDecisionId)
        &&C.decisionById(state,ctxDecisionId).status==='decided'
        ?ctxDecisionId:(due?due.id:null);
      var outEl=$('#dec-outcome'),lesEl=$('#dec-lesson'),
        adjEl=$('#dec-adjust');
      var actual=outEl?outEl.value.trim():'';
      if(!id){toast('لا قرار ينتظر مراجعة الآن');return;}
      if(b.dataset.decVerdict!=='unresolved'&&!actual){
        toast('اكتب ماذا حدث فعلاً أولاً');return;}
      var verdictMap={worked:'success',partial:'partial',
        didnt:'failure',unresolved:'unresolved'};
      var pr=orchestrate('outcome.recorded',{kind:'decision',sourceId:id,
        actual:actual,lesson:lesEl?lesEl.value:'',
        adjustment:adjEl?adjEl.value:'',
        verdict:verdictMap[b.dataset.decVerdict]});
      if(!pr.ok){toast('تعذر تسجيل النتيجة');return;}
      save();
      toast('سجلت ما حدث والدرس. العين تعلمت من قرارك.');
      render();});});
  root.querySelectorAll('[data-dec-defer]').forEach(function(b){
    b.addEventListener('click',function(){
      var due=C.dueDecisionReviews(state)[0];
      var id=ctxDecisionId&&C.decisionById(state,ctxDecisionId)
        &&C.decisionById(state,ctxDecisionId).status==='decided'
        ?ctxDecisionId:(due?due.id:null);
      if(!id)return;
      var r=orchestrateApply('decision-defer',function(st){
        return C.deferDecisionReview(st,id,14);});
      if(!r.ok||!r.value)return;
      save();
      toast('حسناً، أراجع معك بعد أسبوعين.');
      render();});});
}


/* ---------- Reasoning Engine + الكلام معاً (UI 6) ----------
   One connected flow: enter information/a decision, answer the
   system's question, review a discovery/signal, reply to a gap.
   Every user turn is classified evidence; system cards are
   reasoning, never new facts. Inside الآن, no new section. */
function reasoningHTML(file){
  if(!file)return '';
  var h='<div class="card"><h2>كيف فكرت في هذا؟</h2>'
    +'<div class="meta-row"><span class="status-pill">'
    +esc(file.supportLabel)+'</span></div>'
    +'<p class="muted">'+esc(file.note)+'</p>';
  function evList(title,list){
    if(!list||!list.length)return '';
    var x='<h3>'+title+'</h3>';
    list.slice(0,5).forEach(function(r){
      x+='<div class="ev-item"><div class="b">«'+esc(r.body||r.title)+'»</div>'
        +'<div class="meta">'+esc(C.EPISTEMIC_AR[r.epistemic]||'')
        +' · '+(r.source==='imported'?'جاء من كلام مع Muse':'قلته أنت')
        +(r.recordedAt?' · '+fmtDate(r.recordedAt):'')+'</div></div>';});
    return x;
  }
  h+=evList('ما أعرفه من كلامك',file.known);
  h+=evList('ما أستنتجه بحذر',file.inferred);
  h+=evList('أدلة تعارض هذا الاستنتاج',file.opposing);
  if(file.unknown&&file.unknown.length){
    h+='<h3>ما لا أعرفه بعد</h3>';
    file.unknown.forEach(function(u){
      h+='<p>· '+esc(u.question||u.text||'')+'</p>';});
  }
  if(file.alternatives&&file.alternatives.length){
    h+='<h3>تفسيرات بديلة، بأدلتها ونواقصها</h3>';
    file.alternatives.forEach(function(a){
      h+='<div class="ev-item"><div class="t">'+esc(a.title)
        +' <span class="status-pill">'+esc(a.supportLabel)+'</span></div>'
        +'<div class="b">أدلته: '+a.evidence.length+' من كلامك</div>'
        +'<div class="meta">ينقصه: '+esc(a.missing)+'</div>'
        +'<div class="meta">ما قد يجعله خاطئاً؟ '+esc(a.falsifier)
        +'</div></div>';});
  }
  if(file.test&&!file.insufficient)
    h+='<h3>'+esc(file.test.title)+'</h3><p>'+esc(file.test.hypothesis)
      +'</p><p class="muted">علامة الحكم: '+esc(file.test.metric)
      +' · '+esc(file.test.duration)+'</p>';
  return h+'</div>';
}
var dlgType='personal';
function dialogueHTML(){
  var turns=(state.dialogue||[]).slice(-30);
  var h='<div class="card hero"><div class="step-label">نتكلم معاً</div>'
    +'<p class="step-title">نتكلم ونسأل ما ينقص</p>'
    +'<p class="muted">اكتب معلومة أو قراراً، أو انظر إلى اكتشاف أو تنبيه، '
    +'أو رد على فجوة. كل كلمة منك تُحفظ دليلاً مصنفاً بمصدره، '
    +'وردّي ظن مني، ليس حقيقة جديدة.</p>'
    +'<div class="btn-row">'
    +'<button class="btn ghost" data-dlg-act="question">سؤال من النظام</button>'
    +'<button class="btn ghost" data-dlg-act="discovery">راجع اكتشافاً</button></div>'
    +'<div class="btn-row">'
    +'<button class="btn ghost" data-dlg-act="signal">انظر إلى تنبيه</button>'
    +'<button class="btn ghost" data-dlg-act="gap">رد على فجوة</button></div>'
    +'</div>';
  if(!turns.length)
    h+='<div class="card"><div class="empty">لا حوار بعد.<br>'
      +'ابدأ بجملة واحدة عن شيء حدث أو قرار يفكر فيه عقلك.</div></div>';
  turns.forEach(function(t){
    h+='<div class="dlg-turn '+(t.role==='system'?'sys':'me')+'">'
      +'<div class="dlg-who">'+(t.role==='system'
        ?'العين · ما أظنه':'أنت · حقيقة قلتها')+'</div>'
      +'<p>'+esc(t.text)+'</p>'
      +'<div class="meta">'+fmtDate(t.at)+'</div></div>';
  });
  var types=[['personal','معلومة'],['decision','قرار'],['event','حدث'],
    ['goal','هدف'],['knowledge','فكرة']];
  h+='<div class="card"><div class="chips">'+types.map(function(t){
      return '<button class="chip'+(dlgType===t[0]?' active':'')
        +'" data-dlg-type="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div>'
    +'<textarea id="dlg-text" placeholder="اكتب بكلماتك…"></textarea>'
    +'<button class="btn" id="dlg-send">أرسل</button>'
    +'<button class="btn ghost" id="dlg-copy">انسخ ملخص الحوار لـ Muse</button>'
    +'<button class="btn ghost" id="dlg-back">رجوع</button></div>';
  return h;
}
function bindDialogue(el){
  el.querySelectorAll('[data-dlg-type]').forEach(function(b){
    b.addEventListener('click',function(){dlgType=b.dataset.dlgType;render();});});
  var back=$('#dlg-back');
  if(back)back.addEventListener('click',function(){
    homeMode=null;render();window.scrollTo(0,0);});
  var send=$('#dlg-send');
  if(send)send.addEventListener('click',function(){
    var txt=$('#dlg-text').value.trim();
    if(!txt){toast('اكتب شيئاً أولاً');return;}
    var r=orchestrateApply('dialogue',function(st){
      return C.dialogueTurn(st,{text:txt,type:dlgType});},txt);
    if(!r.ok)return;
    var out=r.value;
    save();
    toast(out&&out.evidence&&C.classifyEvidence(out.evidence)==='UNKNOWN'?'سجلت أنك لا تعرف بعد، ولم أضف معلومة.':out&&out.evidence?'حفظته كما قلته.':'هذا مسجل عندي أصلاً؛ التكرار لا يضيف دليلاً.');
    render();window.scrollTo(0,document.body.scrollHeight);});
  var copy=$('#dlg-copy');
  if(copy)copy.addEventListener('click',function(){
    copyText(JSON.stringify(C.dialogueExport(state),null,2),
      'نسخت ملخص الحوار. الصقه الآن عند Muse.');});
  el.querySelectorAll('[data-dlg-act]').forEach(function(b){
    b.addEventListener('click',function(){
      var act=b.dataset.dlgAct,text='';
      if(act==='question'){
        var aq=adaptiveState();
        text=aq.top?'سؤالي الأهم لك الآن: '+aq.top.text+' '+aq.top.why
          :aq.note+' اكتب ما حدث معك اليوم.';
      }else if(act==='discovery'){
        var all=unifiedDiscoveries(importedDiscoveries(),localDiscoveries());
        if(all.length){
          var f=C.reasoningFile(state,{kind:'discovery',object:all[0].d});
          text='نراجع اكتشاف «'+all[0].d.title+'»: '+f.supportLabel
            +'. تفسيرات بديلة: '
            +(f.alternatives.map(function(a){return a.title;}).join('؛ ')
              ||'لا تفسيرات كافية بعد')
            +'. ما لا أعرفه: '
            +(f.unknown.length?(f.unknown[0].question||''):'لا فجوة مسجلة')
            +'. ما رأيك أنت؟';
        }else text='لا اكتشافات بعد لمراجعتها. أجب عن أسئلة أكثر وسأبدأ الربط.';
      }else if(act==='signal'){
        var sig=currentSignals().signals[0];
        text=sig?'نانظر إلى تنبيه «'+sig.title+'»: '+sig.reason
            +' هل ما زالت صحيحة اليوم؟'
          :'لا تنبيهات تحتاج انتباهك الآن.';
      }else{
        var ctx=C.buildContext(state,{text:'',topic:'general'});
        text=ctx.gaps.length?'فجوة تنتظر جوابك: '+ctx.gaps[0].question
          :'لا فجوات مفتوحة في ما حولك الآن.';
      }
      var r=orchestrateApply('dialogue-system',function(st){
        return C.addDialogueTurn(st,{role:'system',kind:act,text:text,
          epistemic:'INFERENCE'});},text);
      if(!r.ok)return;
      save();render();window.scrollTo(0,document.body.scrollHeight);});});
}

/* ---------- الأسئلة التكيفية v16: سؤال واحد، وسبب واضح ----------
   One prominent question, why it is asked in one simple line,
   studied options, free answer, skip that defers without
   punishment. Inside الآن والحوار، no new section. */
function adaptiveState(){try{
    var plan=C.interactionPlan(state,QUESTIONS,{context:'entry'});
    var items=plan.items.map(function(it){
      it.candidate._gate=it.gate;it.candidate._options=it.options;
      return it.candidate;});
    return {candidates:items,top:items[0]||null,note:plan.note,
      session:plan.session,pace:C.burdenBudget(state),
      effort:plan.effort,capReached:plan.session.remaining<=0};}
  catch(e){return {candidates:[],top:null,note:'لا أسئلة مهمة الآن.',
    session:{answered:0,cap:3,remaining:3},capReached:false};}}
function adaptiveHTML(aq){
  var c=aq.top;
  if(!c)return '<p class="step-title">لا أسئلة مهمة الآن</p>'
    +'<p>'+esc(aq.note)+'</p>';
  var h='<p class="muted">'+esc(c.sourceLabel)+'</p>'
    +'<p class="step-title">'+esc(c.text)+'</p>'
    +'<p class="hero-reason">'+esc(c.why)+'</p>'
    +'<details><summary>لماذا تسأل؟</summary>'
    +(c.gap?'<p class="muted">ما لا أعرفه: '+esc(c.gap.unknown)
      +'. لماذا أحتاجه: '+esc(c.gap.whyNeeded)
      +' قد يتغير بجوابك: '+esc((c.gap.affects||[]).join('، '))
      +'.</p>':'')
    +'<p class="muted">بجوابك: '+esc(c.effect)
    +' أجب برقاقة، أو اكتب، أو تخطَّ — التخطي يؤجله بلا عقاب.</p></details>';
  var gate=c._gate||{},opts49=c._options||c.options;
  if(gate.typeLabel)h+='<p class="muted">'+esc(gate.typeLabel)
    +' · '+esc(gate.easiest||'')+'</p>';
  if(gate.inferablePart)h+='<p class="muted">'+esc(gate.inferablePart)+'</p>';
  if(gate.smartDefault&&gate.smartDefault.note)
    h+='<p class="muted">'+esc(gate.smartDefault.note)+'</p>'
      +(gate.smartDefault.label
        ?'<button class="btn ghost" data-aq-default="'+esc(c.id)
          +'" data-label="'+esc(gate.smartDefault.label)
          +'">أكّد جوابي السابق</button>':'');
  opts49.forEach(function(o){
    h+=gate.multi
      ?'<button class="opt" data-aq-multi-opt="'+esc(o.id)
        +'" aria-pressed="false">'+esc(o.label)+'</button>'
      :'<button class="opt" data-aq-answer="'+esc(c.id)
        +'" data-opt-id="'+esc(o.id)+'">'+esc(o.label)+'</button>';});
  if(gate.multi)h+='<button class="opt" data-aq-multi-opt="other" aria-pressed="false">شيء آخر — أكتبه أسفل</button>'
    +'<button class="btn" data-aq-multi="'+esc(c.id)+'">أكّد اختياراتي</button>';
  if(gate.type==='comparison')
    h+='<button class="btn ghost" data-aq-skip="'+esc(c.id)+'">غير واضح لي بعد</button>';
  var draft49=C.questionDraft49(state,c.id);
  h+='<details'+(opts49.length&&gate.type!=='open'?'':' open')
    +'><summary>أكتب جوابي بنفسي</summary>'
    +(gate.type==='open'?'<p class="muted">مثال يساعدك: جملة واحدة عن وضعك الآن تكفي، بلا تفاصيل كثيرة.</p>':'')
    +'<textarea id="aq-free" placeholder="جوابك بكلماتك…">'
    +esc(draft49?draft49.text:'')+'</textarea>'
    +(draft49?'<p class="muted">مسودتك محفوظة كما تركتها.</p>':'')
    +'<button class="btn" data-aq-free="'+esc(c.id)
    +'">إرسال جوابي</button></details>';
  h+='<div class="btn-row">'
    +'<button class="btn ghost" data-aq-skip="'+esc(c.id)
    +'">ليس الآن</button>'
    +'<button class="btn ghost" data-aq-silence="'+esc(c.id)
    +'">لا تسألني عن هذا</button></div>';
  if(aq.session)
    h+='<p class="muted">سؤال اليوم: أجبت عن '+aq.session.answered
      +'، والحد '+aq.session.cap+' في اليوم — بعدها أتركك ليومك.'
      +(aq.pace&&aq.pace.quiet
        ?' لاحظت أن الأسئلة كثرت عليك، فخففتها بنفسي إلى سؤال '
          +'واحد مهم في اليوم.':'')+'</p>';
  return h;
}
function bindAdaptive(root){
  function done(r){
    var out=r&&r.ok?r.value:null;
    homeMode=null;if(r&&r.ok){save();
      try{lastBenefit=C.interactionBenefit49(state,
        {text:out&&out.evidence?out.evidence.body:''});
        lastFeedback=out&&out.candidate
          ?{id:out.candidate.id,source:out.candidate.source,
            title:out.candidate.text}:null;}catch(e){}}
    toast(out&&out.closed==='needs-clarification'
      ?'سجلت جوابك كما هو، لكنه غامض — سأسألك توضيحه بدل تخمين قصدك.'
      :out&&out.unknown?'سجلت أنك لا تعرف بعد، والسؤال ما زال مفتوحاً.':out?'سجلت جوابك. شكراً.'
      :'تعذر تسجيل الجواب، لم يتغير شيء.');
    render();}
  root.querySelectorAll('[data-aq-answer]').forEach(function(b){
    b.addEventListener('click',function(){
      done(orchestrateApply('answer-adaptive',function(st){
        return C.answerAdaptiveQuestion(st,b.dataset.aqAnswer,
          {optionId:b.dataset.optId},QUESTIONS);}));});});
  root.querySelectorAll('[data-aq-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var txt=$('#aq-free').value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      done(orchestrateApply('answer-adaptive',function(st){
        return C.answerAdaptiveQuestion(st,b.dataset.aqFree,
          {freeText:txt},QUESTIONS);},txt));});});
  root.querySelectorAll('[data-aq-multi-opt]').forEach(function(b){
    b.addEventListener('click',function(){
      var on=b.classList.toggle('selected');
      b.setAttribute('aria-pressed',on?'true':'false');});});
  root.querySelectorAll('[data-aq-multi]').forEach(function(b){
    b.addEventListener('click',function(){
      var labels=[];
      root.querySelectorAll('[data-aq-multi-opt].selected')
        .forEach(function(x){if(x.dataset.aqMultiOpt!=='other')
          labels.push(x.textContent.trim());});
      var freeEl=$('#aq-free');
      if(freeEl&&freeEl.value.trim())labels.push(freeEl.value.trim());
      if(!labels.length){toast('اختر واحداً على الأقل، أو اكتب بنفسك');return;}
      done(orchestrateApply('answer-adaptive',function(st){
        return C.answerAdaptiveQuestion(st,b.dataset.aqMulti,
          {freeText:labels.join('، ')},QUESTIONS);},
        labels.join('، ')));});});
  root.querySelectorAll('[data-aq-default]').forEach(function(b){
    b.addEventListener('click',function(){
      done(orchestrateApply('answer-adaptive',function(st){
        return C.answerAdaptiveQuestion(st,b.dataset.aqDefault,
          {freeText:b.dataset.label},QUESTIONS);},b.dataset.label));});});
  var aqFree=$('#aq-free');
  if(aqFree)aqFree.addEventListener('change',function(){
    var top=adaptiveState().top;if(!top)return;
    var r=orchestrateApply('question-draft',function(st){
      return C.saveQuestionDraft49(st,top.id,
        {text:aqFree.value});});
    if(r.ok)save();});
  root.querySelectorAll('[data-aq-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('skip-adaptive',function(st){
        C.skipAdaptiveQuestion(st,b.dataset.aqSkip);return true;});
      if(!r.ok)return;
      homeMode=null;save();
      toast('حسناً، أؤجله لوقت آخر بلا إزعاج.');render();});});
  root.querySelectorAll('[data-aq-silence]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('silence-adaptive',function(st){
        C.skipAdaptiveQuestion(st,b.dataset.aqSilence,{silence:true});
        return true;});
      if(!r.ok)return;
      homeMode=null;save();
      toast('حسناً، لن أسألك عن هذا مجدداً.');render();});});
}

function isStandalone(){
  try{return window.matchMedia('(display-mode: standalone)').matches
    ||window.navigator.standalone===true;}catch(e){return false;}}
function standaloneBannerHTML(savedCount){
  if(!savedCount||isStandalone())return '';
  return '<div class="card"><div class="step-label">حماية ذاكرتك</div>'
    +'<p class="b">ثبّتني على الشاشة الرئيسية حتى لا تضيع ذاكرتك.</p>'
    +'<details class="fold"><summary>كيف؟ ولماذا؟</summary>'
    +'<div class="fold-body"><p class="muted">أنت تفتحني من Safari. '
    +'زر المشاركة ثم «إضافة إلى الشاشة الرئيسية» — '
    +'Safari قد يحذف بيانات المواقع غير المستعملة، '
    +'وذاكرتك هنا على هاتفك فقط.</p></div></details></div>';
}
function staleHTML(){
  var stale=[];try{stale=C.staleFacts(state);}catch(e){}
  var h='<div class="sec-label">معلومات قديمة — هل ما زالت صحيحة؟</div>';
  if(!stale.length)
    return h+'<p class="empty-line">لا حقائق قديمة تنتظر تأكيدك الآن — '
      +'ما قلته منذ زمن سأعيد سؤالك عنه هنا حتى لا أبني على ماضٍ تغيّر.</p>';
  stale.forEach(function(s){
    h+='<div class="disc-card"><div class="disc-type warn">'
      +'أعد التحقق · قبل '+s.ageDays+' يوماً</div>'
      +'<div class="disc-title">«'+esc(s.body)+'»</div>'
      +'<p class="disc-desc">'+esc(s.reason)+'</p>'
      +'<button class="btn" data-stale-confirm="'+esc(s.evidenceId)+'">ما زال صحيحاً</button>'
      +'<details><summary>تغيّر — أكتب الجديد</summary>'
      +'<textarea id="stale-new-'+esc(s.evidenceId)+'" placeholder="ما الصحيح الآن؟"></textarea>'
      +'<button class="btn" data-stale-change="'+esc(s.evidenceId)+'">احفظ الجديد</button></details>'
      +'<button class="btn ghost" data-stale-snooze="'+esc(s.evidenceId)+'">اسألني بعد شهر</button>'
      +'</div>';});
  return h;
}
function bindStale(root){
  root.querySelectorAll('[data-stale-confirm]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('fact-confirm',function(st){
        return C.confirmFact(st,b.dataset.staleConfirm);});
      if(!r.ok)return;
      save();
      toast('أكدته. سأبني عليه بثقة.');render();});});
  root.querySelectorAll('[data-stale-change]').forEach(function(b){
    b.addEventListener('click',function(){
      var ta=document.getElementById('stale-new-'+b.dataset.staleChange);
      var txt=ta?ta.value.trim():'';
      if(!txt){toast('اكتب الجديد أولاً');return;}
      var r=orchestrate('goal.changed',{id:b.dataset.staleChange,body:txt});
      if(!r.ok)return;
      var r2=orchestrateApply('fact-confirm',function(st){
        return C.confirmFact(st,b.dataset.staleChange);});
      if(!r2.ok)return;
      save();
      toast('حفظت الجديد، والقديم باقٍ في تاريخه.');render();});});
  root.querySelectorAll('[data-stale-snooze]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('fact-snooze',function(st){
        return C.snoozeRevalidation(st,b.dataset.staleSnooze,30);});
      if(!r.ok)return;
      save();
      toast('حسناً، بعد شهر.');render();});});
}

function benefitHTML(){
  var h='';
  if(lastBenefit)h+='<div class="card benefit"><div class="step-label green">ماذا تغيّر بجوابك؟</div>'
    +'<p>'+esc(lastBenefit.understood)+'</p>'
    +'<p class="muted">'+esc(lastBenefit.stillMissing)+'</p>'
    +'<p class="muted">'+esc(lastBenefit.nextStep)+'</p>'
    +(lastFeedback?'<p class="muted">هل ساعدك هذا؟</p><div class="link-row">'
      +[['helpful','نعم، مفيد'],['partial','مفيد جزئياً'],
        ['not-helpful','غير مفيد'],['not-applicable','لا ينطبق على وضعي']]
        .map(function(f){return '<button class="link-btn" data-ifb="'+f[0]+'">'+f[1]+'</button>';}).join('')
      +'</div>':'')
    +'</div>';
  if(lastFollowup49)h+='<div class="card"><div class="step-label">سؤال متابعة واحد</div>'
    +'<p class="step-title">'+esc(lastFollowup49.text)+'</p>'
    +'<p class="muted">'+esc(lastFollowup49.why)+'</p>'
    +'<textarea id="fu49-text" placeholder="بكلماتك، جملة واحدة تكفي…"></textarea>'
    +'<button class="btn" id="fu49-send">إرسال</button>'
    +'<button class="btn ghost" id="fu49-later">ليس الآن</button></div>';
  return h;}
function bindBenefit(root){
  root.querySelectorAll('[data-ifb]').forEach(function(b){
    b.addEventListener('click',function(){
      if(!lastFeedback)return;
      var r=orchestrateApply('interaction-feedback',function(st){
        return C.recordInteractionFeedback49(st,
          {targetId:lastFeedback.id,source:lastFeedback.source,
           targetTitle:lastFeedback.title,rating:b.dataset.ifb});});
      if(!r.ok)return;save();lastFeedback=null;
      toast('شكراً — أستعمله لتحسين أسئلتي، لا لإثبات شيء عنك.');
      render();});});
  var fs=$('#fu49-send');
  if(fs)fs.addEventListener('click',function(){
    var txt=$('#fu49-text').value.trim();
    if(!txt){toast('اكتب جملة واحدة أولاً');return;}
    lastFollowup49=null;saveCapture('',txt);render();});
  var fl=$('#fu49-later');
  if(fl)fl.addEventListener('click',function(){
    lastFollowup49=null;render();});}
function understandingHTML(){
  var prog;try{prog=C.progressiveUnderstanding(state);}
  catch(e){return '';}
  var h='<div class="sec-label">ما أصبحت أفهمه عنك</div>'
    +'<div class="card"><p class="b">'+esc(prog.currentLabel)+'</p>'
    +'<p class="muted">'+esc(prog.note)+'</p>';
  prog.levels.forEach(function(l){
    h+='<details class="fold"><summary>'+esc(l.label)
      +(l.reached?' · وصلنا إليه':'')+'</summary>'
      +'<div class="fold-body">'
      +(l.knownItems.length?'<p class="muted">أعرفه: '
        +esc(l.knownItems.join('، '))+'</p>':'')
      +(l.missingItems.length?'<p class="muted">ما زلت أحتاج فهمه: '
        +esc(l.missingItems.join('، '))+'</p>':'')
      +'</div></details>';});
  return h+'</div>';}
function renderNow(){
  var el=$('#sec-now');
  var answered=Object.keys(state.answers).length;
  var exp=runningExperiment();
  var imp=importedDiscoveries();
  var locals=localDiscoveries();
  var allDisc=unifiedDiscoveries(imp,locals);
  var sel=C.selectNextQuestion(state,QUESTIONS);
  var impq=C.pendingImportedQuestions(state);
  var showImpq=impq.length&&!impqDismissed;
  var fu=C.pendingFollowup(state);
  var showFu=!!fu&&!followupDismissed;
  var savedCount=C.savedInfoCount(state); /* v52 one counter source */
  var aq=adaptiveState();
  var openQuestions=aq.candidates.length;
  var dueDec=C.dueDecisionReviews(state)[0]||null;
  var h=screenHead('','يومي',
    'خطوتك اليوم، وسؤال واحد، وما ينتظر انتباهك.',true);
  /* v24 سطر حالة واحد: أين أنت الآن، بنظرة واحدة */
  var lastEv=state.evidence.filter(function(e){return e.status!=='deleted';}).slice(-1)[0];
  h+='<div class="status-line"><span class="dot '+(loadFailed?'amber':'green')+'"></span>'
    +(loadFailed?'<span>'+LOAD_FAILED_TEXT+'</span>'
      :savedCount
      ?'<span><b>'+savedCount+'</b> معلومة محفوظة</span>'
       +(aq.top?'<span>· سؤال ينتظرك</span>':'<span>· لا أسئلة تنتظرك</span>')
      :'<span>ذاكرتك فارغة بعد — أول خطوة تحتك مباشرة</span>')
    +'</div>';
  var bannerHTML=standaloneBannerHTML(savedCount);

  if(homeMode==='dialogue'){
    el.innerHTML=h+dialogueHTML();
    bindDialogue(el);
    return;
  }
  if(homeMode==='context'){
    el.innerHTML=h+contextHTML();
    bindContext(el);bindDecisionActions(el);
    var gs=$('#go-settings');
    if(gs)gs.addEventListener('click',function(){show('tools');
      var t=document.getElementById('tools');
      if(t)t.scrollIntoView({behavior:'smooth'});});
    return;
  }

  var heroShown=false;
  if(homeMode==='impq'&&impq.length){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'+impQuestionHTML(impq[0],impq.length)+'</div>';
  }else if(homeMode==='followup'&&fu){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'+followupHTML(fu)+'</div>';
  }else if(homeMode==='capture'){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'+captureHTML()+'</div>';
  }else if(homeMode==='question'){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'
      +adaptiveHTML(aq)+'</div>';
  }else if(exp&&(!dueDec||C.experimentDue(exp))){
    var expDays=C.experimentDays(exp),expDue=C.experimentDue(exp);
    h+='<div class="card hero"><div class="step-label">خطوتك الآن</div>'
      +'<p class="step-title">'+esc(exp.title)+'</p>'
      +threeLines(expDue
            ?'مر أسبوع على تجربتك ('+daysWord(expDays)+'). ماذا حدث؟'
            :'عندك تجربة جارية، '+daysWord(expDays)+'.',
          'التجربة الصغيرة هي كيف نعرف الحقيقة، لا التخمين.',
          expDue?'أخبرني بالنتيجة كما حدثت، نجاحاً كانت أو لا. كل نتيجة تعلّمني.'
            :(exp.hypothesis||'أكمل تجربتك هذا الأسبوع، ثم أخبرني بالنتيجة.'))
      +'<button class="btn" id="go-exp">'
      +(expDue?'أخبرك بما حدث':'أنهيتها — أخبرك بالنتيجة')+'</button>'
      +(expDue?'<button class="btn ghost" id="exp-more">أحتاج أسبوعاً آخر</button>':'')
      +'<button class="btn ghost" id="go-disc">أرني كل الاكتشافات</button></div>';
  }else if(dueDec){
    /* a due decision review: after a due experiment, before
       discoveries and generic questions */
    h+='<div class="card hero"><div class="step-label">خطوتك الآن</div>'
      +decisionReviewHTML(dueDec)+'</div>';
  }else if(allDisc.length){
    h+=heroDiscoveryHTML(allDisc[0]);heroShown=true;
  }else if(aq.top&&answered>0){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'
      +adaptiveHTML(aq)+'</div>';
  }else if(loadFailed){
    h+='<div class="card hero"><div class="step-label">خطوتك الآن</div>'
      +'<p class="step-title">'+LOAD_FAILED_TEXT+'</p>'
      +'<p>ذاكرتك ليست فارغة، هي غير مقروءة الآن ومحجورة كما هي.</p></div>';
  }else if(answered===0&&sel){
    h+='<div class="card hero"><div class="step-label">خطوتك الآن</div>'
      +'<p class="step-title">أبدأ فارغة، وأسألك من الصفر</p>'
      +'<p>لا أعرف عنك شيئاً بعد، ولن أخترع. أجب عن أسئلتي، '
      +'ولن أدّعي رابطاً لم يحدث.</p>'
      +'<div class="next-line">خطوتك: أجب عن هذا السؤال الأول.</div>'
      +adaptiveHTML(aq)+'</div>';
  }else if(aq.top){
    h+='<div class="card"><div class="step-label">خطوتك الآن</div>'
      +adaptiveHTML(aq)+'</div>';
  }else{
    h+='<div class="card hero"><div class="step-label">خطوتك الآن</div>'
      +'<p class="step-title">أجبت عن كل أسئلتي</p>'
      +'<p>'+esc(aq.note)+' الآن وقت النظر بعمق. أرسل ما جمعته إلى Muse، '
      +'وسيبحث عن روابط لا أراها وحدي.</p>'
      +'<button class="btn" id="go-deep">أرني كيف أرسله</button>'
      +'<button class="btn ghost" id="go-disc">أرني الاكتشافات</button></div>';
  }

  /* v24: ثلاثة أفعال واضحة بمتناول الإبهام، والباقي رقائق */
  var impqIsMain=showImpq&&!exp&&!allDisc.length&&homeMode!=='question';
  var fuIsMain=showFu&&!exp&&!allDisc.length&&!showImpq&&homeMode!=='question';
  var heroIsQuestion=homeMode==='question'
    ||(!exp&&!dueDec&&!allDisc.length&&homeMode!=='impq'
       &&homeMode!=='followup'&&homeMode!=='capture'&&!!aq.top);
  if(homeMode!=='capture'){
    h+='<div class="action-row">'
      +'<button class="action-btn" id="home-ctx">'+ICON.scale+'عندي قرار</button>'
      +'<button class="action-btn" id="home-dlg">'+ICON.chat+'نتكلم معاً</button>'
      +'<button class="action-btn" id="home-write">'+ICON.pen+'اكتب شيئاً</button>'
      +'</div>';
    var extraChips=''
      +(impq.length&&homeMode!=='impq'&&!impqIsMain
        ?'<button class="link-btn" id="home-impq">سؤال من Muse ('+impq.length+')</button>':'')
      +(fu&&homeMode!=='followup'&&!fuIsMain
        ?'<button class="link-btn" id="home-fu">سؤال عن السبب</button>':'')
      +'<button class="link-btn" id="home-cap">اكتب شيئاً حدث في يوم آخر</button>'
      +'<button class="link-btn" id="home-disc">الاكتشافات</button>';
    h+='<div class="link-row">'+extraChips+'</div>';
  }
  h+=benefitHTML();
  h+=bannerHTML;

  /* سؤال اليوم: واحد فقط، إن لم يكن هو الخطوة نفسها */
  var qodShown=false;
  if(aq.top&&!heroIsQuestion&&homeMode!=='capture'
     &&homeMode!=='impq'&&homeMode!=='followup'){
    qodShown=true;
    h+='<div class="card qod-card"><div class="step-label green">سؤال اليوم</div>'
      +'<p class="step-title">'+esc(aq.top.text)+'</p>'
      +'<p class="hero-reason">'+esc(aq.top.why)+'</p>'
      +'<div class="btn-row"><button class="btn" id="home-q">أجب الآن</button>'
      +'<button class="btn ghost" id="qod-skip">ليس الآن</button></div></div>';
  }

  h+=proactiveHomeHTML(savedCount);

  /* v51: مراجعة أسبوعية خفيفة مرة في الأسبوع كحد أقصى، من
     بياناته هو: ثلاثة أسطر، التفاصيل خلف زر، و«ليس هذا
     الأسبوع» يؤجل بلا عقاب. عند ظهورها تحل محل «أسبوعك
     باختصار» حتى لا تتكدس بطاقتان عن الأسبوع نفسه. */
  var wrShown=false;
  if(savedCount>0){
    try{
      var wr=C.weeklyReview(state);
      if(wr.due){
        wrShown=true;
        var wrDetails=[];
        if(wr.inbox.count)wrDetails.push('أقدم فكرة لم ترتّبها: «'+wr.inbox.oldest+'»');
        if(wr.waitingQuestions.count)wrDetails.push('سؤال ينتظرك: «'+wr.waitingQuestions.first+'»');
        if(wr.waitingHypotheses.count)wrDetails.push('فكرة لم تثبت بعد: «'+wr.waitingHypotheses.first+'»');
        if(wr.dueExperiment)wrDetails.push('تجربة حان تسجيل نتيجتها: «'+wr.dueExperiment.title+'»');
        if(wr.dueDecision)wrDetails.push('قرار حان النظر في نتيجته: «'+wr.dueDecision.title+'»');
        if(wr.lastLesson)wrDetails.push('آخر درس: «'+wr.lastLesson.lesson+'»');
        h+='<div class="sec-label">مراجعتك الأسبوعية الخفيفة</div><div class="card">'
          +wr.lines.slice(0,3).map(function(l){
            return '<div class="kv"><span class="k">'+esc(l)+'</span></div>';}).join('')
          +(wrDetails.length
            ?'<details class="fold"><summary>أرني التفاصيل</summary><div class="fold-body">'
              +wrDetails.map(function(d){
                return '<div class="kv"><span class="k">'+esc(d)+'</span></div>';}).join('')
              +'</div></details>':'')
          +'<div class="btn-row"><button class="btn" id="wr-done">راجعتها، انتهى</button>'
          +'<button class="btn ghost" id="wr-snooze">ليس هذا الأسبوع</button></div>'
          +'</div>';
      }
    }catch(e){}
  }
  /* أسبوعك باختصار: ثلاثة أسطر كحد أقصى */
  if(savedCount>0&&!wrShown){
    try{
      var wk=C.weeklySummary(state);
      h+='<div class="sec-label">أسبوعك باختصار</div><div class="card">'
        +wk.lines.slice(0,3).map(function(l){
          return '<div class="kv"><span class="k">'+esc(l)+'</span></div>';}).join('')
        +'</div>';
    }catch(e){}
  }

  var attn=[];
  var recPending=C.pendingReconcile(state).length;
  if(recPending)attn.push({dot:'warn',
    t:recPending+' أشياء من Muse تحتاج كلمتك',
    b:'تشبه ما عندك — أنت تقرر: نفسه، يكمّله، أو يغيّره',
    act:'reconcile'});
  if(aq.top&&!qodShown&&!heroIsQuestion)attn.push({dot:'green',t:'أهم سؤال عندي لك الآن',
    b:aq.top.text,act:'aq'});
  if(exp&&C.experimentDue(exp))attn.push({dot:'warn',t:'تجربة تحتاج مراجعة',
    b:exp.title+' — مر أسبوع، ماذا حدث؟',act:'exp'});
  else if(exp)attn.push({dot:'green',t:'تجربة جارية',b:exp.title+' · '+daysWord(C.experimentDays(exp)),act:'exp'});
  if(dueDec)attn.push({dot:'warn',t:'قرار حان وقت النظر في نتيجته',
    b:dueDec.title+' — ماذا حدث فعلاً؟',act:'decision-review'});
  var mprops=mergeProposals();
  if(mprops.length)attn.push({dot:'',t:'كلام قد يكون عن الشيء نفسه',
    b:mprops.length+' اقتراح جمع ينتظر تأكيدك',act:'merge'});
  currentSignals().signals.slice(0,2).forEach(function(sig){
    attn.push({dot:sig.type==='contradiction'?'warn':'',
      t:'تنبيه: '+sig.typeLabel,b:sig.title,act:'signal'});});
  try{
    var stratNow=C.strategicAnalysis(state);
    var blockedGoal=stratNow.goals.filter(function(g){
      return g.status==='BLOCKED';})[0];
    if(blockedGoal)attn.push({dot:'warn',
      t:'هدف متعطّل بعائق مسجل',b:blockedGoal.text
        +' — '+(blockedGoal.blockers[0]
          ?blockedGoal.blockers[0].title:''),act:'strategic'});
    else if(stratNow.conflicts.length)attn.push({dot:'warn',
      t:'تعارض بين أهدافك',b:stratNow.conflicts[0].title,
      act:'strategic'});
    if(!blockedGoal){
      var resBlocked=C.resourceAnalysis(state).feasibility
        .filter(function(f){return f.status==='BLOCKED';})[0];
      if(resBlocked)attn.push({dot:'warn',
        t:'هدف متعطّل بموارده المسجلة',
        b:resBlocked.text+' — '+resBlocked.reason,
        act:'resources'});}
  }catch(e){}
  var obNow=currentOpportunities();
  var obItem=obNow.blindSpots[0]||obNow.opportunities[0];
  if(obItem)attn.push({dot:obItem.kind==='blind-spot'?'warn':'green',
    t:obItem.kind==='blind-spot'?'شيء قد لا تراه، انظر إليه':'فرصة من مواردك',
    b:obItem.title,act:'opportunity'});
  try{
    var silentNow=C.silentLinks(state);
    if(silentNow.length)attn.push({dot:'green',
      t:'روابط قد لا تراها في كلامك',
      b:silentNow.length+' روابط مقترحة — أنت تقرر: اربطهما أم لا علاقة',
      act:'silent'});
  }catch(e){}
  try{
    var learnNow=C.learningSummary(state);
    if(learnNow.dueReviews.length&&!exp&&!dueDec)
      attn.push({dot:'warn',t:'نتيجة تنتظر تسجيلها',
        b:learnNow.dueReviews[0].title+' — ماذا حدث فعلاً؟',
        act:'lesson'});
    else if(learnNow.lessons.length)
      attn.push({dot:'green',t:'آخر درس تعلمته من نتائجك',
        b:learnNow.lessons[0].threeLines.lesson,act:'lesson'});
  }catch(e){}
  try{var staleNow=C.staleFacts(state,undefined,1);
    if(staleNow.length)attn.push({dot:'warn',
      t:'معلومة قديمة — هل ما زالت صحيحة؟',
      b:'«'+staleNow[0].body+'» · قبل '+staleNow[0].ageDays+' يوماً',
      act:'stale'});}catch(e){}
  locals.filter(function(d){return d.kind==='contradiction'||d.kind==='value-conflict';})
    .forEach(function(d){attn.push({dot:'warn',t:'معلومات متعارضة تحتاج حسماً',b:d.title,act:'disc'});});
  try{
    var bkNow=C.backupStatus(state);
    if(bkNow.due)
      attn.unshift({dot:'warn',t:'احفظ نسخة احتياطية الآن',b:bkNow.reason,act:'backup'});
  }catch(e){}
  function attnItem(a){
    return '<button class="list-item" data-attn="'+a.act+'"><span class="dot '+a.dot+'"></span>'
      +'<span class="grow"><span class="t">'+esc(a.t)+'</span><br>'
      +'<span class="b">'+esc(a.b)+'</span></span>'
      +'<span class="chev">'+ICON.chev+'</span></button>';}
  h+='<div class="sec-label">ينتظر انتباهك</div>';
  if(!attn.length){
    h+='<p class="empty-line">لا شيء ينتظر انتباهك الآن. أكمل يومك.</p>';
  }else{
    attn.slice(0,3).forEach(function(a){h+=attnItem(a);});
    if(attn.length>3)
      h+='<details class="fold"><summary>أرني الباقي ('+(attn.length-3)+')</summary>'
        +'<div class="fold-body">'
        +attn.slice(3).map(attnItem).join('')+'</div></details>';
  }

  /* v34: أفكار التقطها ولم يرتّبها — واحدة بلمسة، أو تترك */
  var inboxNow=C.inboxItems(state);
  if(inboxNow.length){
    h+='<div class="card"><div class="step-label">أفكار لم ترتّبها بعد ('
      +inboxNow.length+')</div>'
      +'<p class="b">«'+esc(inboxNow[0].body)+'»</p>'
      +'<p class="muted">رتّب واحدة بلمسة، أو اتركها — هي محفوظة كما هي.</p>'
      +'<div class="link-row">'
      +'<button class="link-btn" data-sort-cap="event">حدث</button>'
      +'<button class="link-btn" data-sort-cap="knowledge">فكرة</button>'
      +'<button class="link-btn" data-sort-cap="decision">قرار</button>'
      +'<button class="link-btn" data-sort-cap="goal">هدف</button>'
      +'<button class="link-btn" data-sort-cap="personal">اتركها كما هي</button>'
      +'</div></div>';
  }

  /* كل شيء آخر: مطوي بمستوى واحد، لا محذوف */
  var recent=state.evidence.filter(function(e){return e.status!=='deleted';})
    .slice().reverse().slice(0,5);
  h+='<details class="fold"><summary>أرقامك وآخر ما كتبته</summary>'
    +'<div class="fold-body">'
    +'<div class="stats">'
    +'<button class="stat" id="stat-mem"><div class="num">'+(loadFailed?'؟':savedCount)+'</div><div class="lbl">المعلومات المحفوظة</div></button>'
    +'<button class="stat" id="stat-disc"><div class="num">'+(loadFailed?'؟':allDisc.length)+'</div><div class="lbl">الاكتشافات</div></button>'
    +'<button class="stat" id="stat-q"><div class="num">'+(loadFailed?'؟':openQuestions)+'</div><div class="lbl">أسئلة تنتظرك</div></button>'
    +'</div>'
    +'<div class="sec-label">آخر ما كتبته</div>';
  if(!recent.length){
    h+='<p class="empty-line">'+(loadFailed?LOAD_FAILED_TEXT+' — ليست فارغة، هي غير مقروءة الآن.':'لا بيانات بعد. أجب عن أول سؤال، أو اكتب شيئاً حدث في الأسفل.')+'</p>';
  }else{
    recent.forEach(function(e){
      h+='<button class="list-item" data-recent="'+esc(e.id)+'"><span class="grow">'
        +'<span class="t">'+esc(e.title)+'</span><br>'
        +'<span class="b">'+esc(e.tags&&e.tags.indexOf('inbox')>=0
            ?'لم ترتّب بعد':typeLabel(e.type))
        +' · '+fmtDate(e.date)+'</span></span>'
        +'<span class="chev">'+ICON.chev+'</span></button>';});
  }
  h+='</div></details>';
  el.innerHTML=h;
  bindQuestions(el);bindDiscoveryActions(el,locals);bindImpQuestion(el);bindFollowup(el);bindAdaptive(el);bindBenefit(el);bindDecisionActions(el);bindProactiveActions(el);
  var bind=function(id,fn){var n=$(id);if(n)n.addEventListener('click',fn);};
  bind('#wr-done',function(){
    if(writesBlocked()){toast(blockedSaveMsg());render();return;}
    var rw=orchestrateApply('weekly-review-done',function(st){C.markWeeklyReviewDone(st);return true;});if(rw.ok)save();
    toast('تم، راجعت أسبوعك. أراك في المراجعة القادمة بعد أسبوع.');render();});
  bind('#wr-snooze',function(){
    if(writesBlocked()){toast(blockedSaveMsg());render();return;}
    var rs=orchestrateApply('weekly-review-snooze',function(st){C.snoozeWeeklyReview(st);return true;});if(rs.ok)save();
    toast('حسناً، ليس هذا الأسبوع. بلا إزعاج، أذكّرك بعد أسبوع.');render();});
  bind('#go-settings',function(){show('tools');
    var t=document.getElementById('tools');if(t)t.scrollIntoView({behavior:'smooth'});});
  bind('#home-impq',function(){impqDismissed=false;homeMode='impq';render();});
  bind('#home-fu',function(){followupDismissed=false;homeMode='followup';render();});
  bind('#home-q',function(){homeMode='question';render();window.scrollTo(0,0);});
  bind('#qod-skip',function(){
    if(aq.top){var r=orchestrateApply('skip-adaptive',function(st){
      C.skipAdaptiveQuestion(st,aq.top.id);return true;});
      if(!r.ok)return;}
    save();toast('حسناً، أؤجله لوقت آخر بلا إزعاج.');render();});
  bind('#home-write',function(){
    var ta=document.getElementById('composer-text');
    if(ta){ta.focus();ta.scrollIntoView({block:'center'});}});
  bind('#home-cap',function(){homeMode='capture';render();});
  bind('#home-ctx',function(){homeMode='context';render();window.scrollTo(0,0);});
  bind('#home-dlg',function(){homeMode='dialogue';render();window.scrollTo(0,0);});
  bind('#home-disc',function(){show('discoveries');});
  bind('#go-disc',function(){show('discoveries');});
  bind('#go-exp',function(){show('decisions');});
  bind('#stat-mem',function(){show('memory');});
  bind('#stat-disc',function(){show('discoveries');});
  bind('#stat-q',function(){homeMode='question';render();window.scrollTo(0,0);});
  bind('#exp-more',function(){
    var x=runningExperiment();if(!x)return;
    var r=orchestrateApply('experiment-extend',function(st){
      var y=st.experiments.filter(function(e){return e.id===x.id;})[0];
      if(!y)return false;y.extendedAt=new Date().toISOString();return true;});
    if(!r.ok)return;
    save();
    toast('حسناً، أسبوع آخر. سأسألك بعده.');render();});
  bind('#go-deep',function(){show('tools');
    var t=document.getElementById('tools');if(t)t.scrollIntoView({behavior:'smooth'});});
  bind('#cap-back',function(){homeMode=null;render();});
  bind('#gb-save',function(){
    var fields={goal:$('#gb-goal').value,result:$('#gb-result').value,
      when:$('#gb-when').value,resources:$('#gb-resources').value,
      constraints:$('#gb-constraints').value,
      'first-step':$('#gb-step').value};
    if(!fields.goal.trim()){toast('اكتب الهدف أولاً');return;}
    var r=orchestrateApply('goal-batch',function(st){
      return C.batchGoalCapture49(st,fields);},fields.goal);
    if(!r.ok)return;save();
    try{lastBenefit=r.value.benefit;
      lastFollowup49=C.followupAfterCapture49(state,
        r.value.created[0]);}catch(e){}
    homeMode=null;toast('حفظت هدفك وما كتبته معه.');
    render();});
  bind('#cap-add',function(){
    var txt=$('#cap-text').value.trim();if(!txt){toast('اكتب شيئاً أولاً');return;}
    saveCapture($('#cap-type').value,txt,$('#cap-date').value||null);homeMode=null;render();});
  el.querySelectorAll('[data-hero-detail]').forEach(function(b){
    b.addEventListener('click',function(){
      discDetail=b.dataset.heroDetail;show('discoveries');});});
  el.querySelectorAll('[data-attn]').forEach(function(b){
    b.addEventListener('click',function(){
      var a=b.dataset.attn;
      if(a==='aq'){homeMode='question';render();window.scrollTo(0,0);}
      else if(a==='impq'){impqDismissed=false;homeMode='impq';render();window.scrollTo(0,0);}
      else if(a==='fu'){followupDismissed=false;homeMode='followup';render();window.scrollTo(0,0);}
      else if(a==='decision-review'&&dueDec){openDecision(dueDec.id);}
      else if(a==='lesson'||a==='strategic'||a==='resources'){show('decisions');}
      else if(a==='signal'||a==='opportunity'||a==='stale'||a==='silent'){discFilter='analysis';show('discoveries');}
      else if(a==='merge'){show('memory');
        var mp=document.getElementById('merge-proposals');
        if(mp)mp.scrollIntoView({behavior:'smooth'});}
      else if(a==='backup'){show('tools');
        var bt=document.getElementById('tools');
        if(bt)bt.scrollIntoView({behavior:'smooth'});}
      else if(a==='reconcile'){show('tools');
        var rc=document.getElementById('reconcile');
        if(rc)rc.scrollIntoView({behavior:'smooth'});}
      else show('discoveries');});});
  el.querySelectorAll('[data-recent]').forEach(function(b){
    b.addEventListener('click',function(){
      memDetail=b.dataset.recent;show('memory');});});
  el.querySelectorAll('[data-sort-cap]').forEach(function(b){
    b.addEventListener('click',function(){
      var oldest=C.inboxItems(state)[0];
      if(!oldest)return;
      var r=orchestrateApply('capture-sort',function(st){
        return C.sortCapture(st,oldest.id,b.dataset.sortCap);});
      if(!r.ok||!r.value)return;
      save();
      var left=C.inboxItems(state).length;
      toast(left?'تم. بقي '+left+' لم ترتّبها.':'رتّبتها كلها.');
      render();});});
}

/* ---------- الاكتشافات + تجاربي ---------- */
var DISC_KIND={
  'unused-resource':{cat:'opportunity',label:'فرصة · عندك ولا تستعمله',cls:'green'},
  'skill-opportunity':{cat:'opportunity',label:'فرصة · مهارة تلتقي فرصة',cls:'green'},
  'two-goals':{cat:'opportunity',label:'فرصة · هدفان بفعل واحد',cls:'green'},
  'dormant-person':{cat:'opportunity',label:'فرصة · شخص نسيته',cls:'green'},
  'root-constraint':{cat:'risk',label:'مخاطرة · مشكل أساسي',cls:'warn'},
  'contradiction':{cat:'contradiction',label:'كلام متعارض',cls:'warn'},
  'value-conflict':{cat:'contradiction',label:'تناقض · قيم تتعارض',cls:'warn'}};
function unifiedDiscoveries(imp,locals){
  var out=[];
  (imp||[]).forEach(function(d){
    var evs=(d.evidenceIds||[]).map(function(id){
      return state.evidence.filter(function(e){return e.id===id;})[0];}).filter(Boolean);
    var domains=[];evs.forEach(function(e){
      var dn=C.DOMAIN_AR[e.domain];if(dn&&domains.indexOf(dn)<0)domains.push(dn);});
    var cat='pattern',label='نمط · من كلام مع Muse',cls='violet';
    if(/فرصة|مورد|مهارة/.test(d.title)){cat='opportunity';label='فرصة · من كلام مع Muse';cls='green';}
    else if(/تناقض|صراع|قيم/.test(d.title)){cat='contradiction';label='تناقض · من كلام مع Muse';cls='warn';}
    else if(/قيد|خطر|هشاشة|أزمة/.test(d.title)){cat='risk';label='مخاطرة · من كلام مع Muse';cls='warn';}
    out.push({key:'imp:'+d.id,src:'imp',d:d,cat:cat,typeLabel:label,cls:cls,
      domains:domains,evCount:evs.length,evs:evs,date:d.date,
      status:(d.supportLabel||'يحتاج إلى تحقق')+' · فكرة لم تثبت بعد'});
  });
  (locals||[]).forEach(function(d){
    var meta=DISC_KIND[d.kind]||{cat:'pattern',label:'شيء يتكرر',cls:'green'};
    var domains=[];(d.evidence||[]).forEach(function(e){
      var dn=C.DOMAIN_AR[e.domain];if(dn&&domains.indexOf(dn)<0)domains.push(dn);});
    var dates=(d.evidence||[]).map(function(e){return e.date;}).sort();
    out.push({key:'local:'+d.id,src:'local',d:d,cat:meta.cat,typeLabel:meta.label,cls:meta.cls,
      domains:domains,evCount:(d.evidence||[]).length,evs:d.evidence||[],
      date:dates.length?dates[dates.length-1]:null,
      status:(d.supportLabel||'يحتاج إلى تحقق')+' · فكرة لم تثبت بعد'});
  });
  return out;
}
function discCardHTML(item){
  var d=item.d;
  return '<div class="disc-card">'
    +'<div class="disc-type '+item.cls+'">'+esc(item.typeLabel)+'</div>'
    +'<div class="disc-title">'+esc(d.title)+'</div>'
    +'<p class="disc-desc">'+esc(firstSentences(d.idea,2))+'</p>'
    +(item.domains.length?'<div class="tag-row">'
      +item.domains.map(function(x){return '<span class="tag">'+esc(x)+'</span>';}).join('')
      +'</div>':'')
    +'<div class="meta-row"><span>الأدلة: '+item.evCount+'</span>'
    +'<span class="status-pill">'+esc(item.status)+'</span>'
    +(item.date?'<span>'+fmtDate(item.date)+'</span>':'')+'</div>'
    +'<button class="btn" data-disc-detail="'+esc(item.key)+'">التفاصيل</button>'
    +(item.src==='imp'
      ?'<div class="btn-row"><button class="btn ghost" data-start-imp="'+esc(d.id)+'">أبدأ التجربة</button>'
       +'<button class="btn ghost" data-dismiss-imp="'+esc(d.id)+'">ليس الآن</button></div>'
      :'<div class="btn-row"><button class="btn ghost" data-start-local="'+esc(d.id)+'">أبدأ التجربة</button>'
       +'<button class="btn ghost" data-dismiss-local="'+esc(d.id)+'">ليس الآن</button></div>')
    +'</div>';
}
function discDetailHTML(item){
  var d=item.d;
  var h='<button class="back-btn" id="disc-back">'+ICON.back+' رجوع إلى الاكتشافات</button>'
    +'<div class="card hero"><div class="disc-type '+item.cls+'">'+esc(item.typeLabel)+'</div>'
    +'<p class="step-title">'+esc(d.title)+'</p>'
    +'<div class="meta-row"><span class="status-pill">'+esc(item.status)+'</span>'
    +(item.date?'<span>'+fmtDate(item.date)+'</span>':'')+'</div>'
    +(item.domains.length?'<div class="tag-row">'
      +item.domains.map(function(x){return '<span class="tag">'+esc(x)+'</span>';}).join('')+'</div>':'')
    +'</div>';
  h+='<div class="card"><h2>ما هذا الاكتشاف؟</h2><p>'+esc(d.idea)+'</p>'
    +threeLines(d.title,firstSentences(d.idea,2),d.experiment)+'</div>';
  h+='<div class="card"><h2>ما يؤيدها من كلامك</h2>';
  if(item.evs.length){
    item.evs.forEach(function(e){
      h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div>'
        +'<div class="b">«'+esc(e.body)+'»</div>'
        +'<div class="meta">'+fmtDate(e.date)
        +(C.DOMAIN_AR[e.domain]?' · '+esc(C.DOMAIN_AR[e.domain]):'')+'</div></div>';});
  }else h+='<p class="muted">لا كلام مرتبط بهذا مباشرة بعد.</p>';
  h+='<h3>ما يعارضها</h3>';
  if(d.alternatives&&d.alternatives.length){
    h+='<p class="muted">طرق أخرى فُكر فيها ورُفضت:</p>';
    d.alternatives.forEach(function(a){h+='<p>· '+esc(a)+'</p>';});
  }else h+='<p class="muted">لا شيء يعارضها مسجل بعد.</p>';
  h+='</div>';
  h+='<div class="card"><h2>لماذا أظن هذا؟</h2>';
  if(item.src==='local'&&d.stages){
    var stages=[['جمعت كلامك',d.stages.evidence],['تحققت أنه لا تناقض',d.stages.logic],
      ['كم أنا متأكدة؟',d.stages.uncertainty],['الروابط التي وجدتها',d.stages.graph],
      ['من أين جاءت الفكرة؟',d.stages.ideas],['هل هي ممكنة وآمنة؟',d.stages.constraints],
      ['لماذا هذا الاكتشاف أولاً؟',d.stages.ranking]];
    stages.forEach(function(s,i){h+='<div class="stage"><div class="num">'+(i+1)
      +'</div><div><b>'+s[0]+'</b><p>'+esc(s[1])+'</p></div></div>';});
    h+='<p class="muted">حالة هذه الفكرة: '+esc(d.supportLabel||'يحتاج إلى تحقق')
      +'. أدلته من كلامك أعلاه، ولا يصير حقيقة إلا بالتجربة.</p>';
  }else{
    h+='<p>جاء هذا الاكتشاف من الكلام مع Muse، مبنياً على كلامك أنت أعلاه. '
      +'يبقى فكرة قيد الاختبار حتى تثبته التجربة.</p>';
  }
  h+='<h3>ما لا نعرفه بعد</h3>';
  if(d.unknowns&&d.unknowns.length)d.unknowns.forEach(function(u){h+='<p>· '+esc(u)+'</p>';});
  else h+='<p class="muted">لا شيء مجهول مسجل بعد.</p>';
  h+='<h3>ما الذي قد يجعل هذه الفكرة خاطئة؟</h3>';
  if(d.unknowns&&d.unknowns.length)
    h+='<p>إن تبيّن عكس أيٍّ من ما لا نعرفه بعد أعلاه، أو فشلت التجربة الصغيرة، '
      +'فالفكرة تحتاج مراجعة، لا دفاعاً عنها.</p>';
  else h+='<p class="muted">غير متوفر بعد؛ التجربة الصغيرة هي الحكم.</p>';
  h+='</div>';
  try{var simWarn=C.similarOutcomeWarning(state,
      d.title+' '+(d.idea||'')+' '+(d.experiment||''),{});
    if(simWarn)h+='<div class="card"><div class="step-label">'
      +'درس من نتائجك</div><p>'+esc(simWarn.warning)+'</p></div>';
  }catch(e){}
  try{h+=reasoningHTML(C.reasoningFile(state,{kind:'discovery',object:d}));}catch(e){}
  h+='<div class="card"><h2>الخطوة التالية المقترحة</h2>'
    +(d.experiment?'<p>'+esc(d.experiment)+'</p>'
      :'<p class="muted">لا خطوة مقترحة مسجلة بعد.</p>')
    +(item.src==='imp'
      ?'<button class="btn" data-start-imp="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
       +'<button class="btn ghost" data-dismiss-imp="'+esc(d.id)+'">ليس الآن</button>'
      :'<button class="btn" data-start-local="'+esc(d.id)+'">أبدأ هذه التجربة</button>'
       +'<button class="btn ghost" data-dismiss-local="'+esc(d.id)+'">ليس الآن</button>')
    +'</div>';
  return h;
}
function experimentHTML(x){
  var h='<div class="card"><div class="step-label">'
    +(x.status==='running'
      ?(C.experimentDue(x)?'مر أسبوع — ماذا حدث؟':'تجربة جارية · '+daysWord(C.experimentDays(x)))
      :'تجربة منتهية · بدأت '+fmtDate(x.date))+'</div>'
    +'<p class="step-title">'+esc(x.title)+'</p>';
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
      +'<label>ما الذي ستعدّله؟ (اختياري)</label><textarea id="adj-'+esc(x.id)+'" placeholder="التعديل…"></textarea>'
      +'<button class="btn" data-outcome="success" data-exp="'+esc(x.id)+'">نجحت</button>'
      +'<div class="btn-row">'
      +'<button class="btn ghost" data-outcome="partial" data-exp="'+esc(x.id)+'">جزئياً</button>'
      +'<button class="btn danger" data-outcome="failure" data-exp="'+esc(x.id)+'">لم تنجح</button></div>'
      +'<button class="btn ghost" data-outcome="unresolved" data-exp="'+esc(x.id)+'">لم يتضح بعد</button>'
      +(C.experimentDue(x)
        ?'<button class="btn ghost" data-extend="'+esc(x.id)+'">أحتاج أسبوعاً آخر</button>':'');
  }
  if(x.outcomeLabel){
    h+='<p class="muted">نتيجة التجربة على الفكرة: '+esc(x.outcomeLabel)+'.</p>';
  }
  return h+'</div>';
}

/* ---------- Signal Detection + واجهة النظرة الأعمق (UI 5) ----------
   Signals by declared rules with their evidence; hypotheses,
   contradictions, decisions and experiments awaiting judgement.
   Inside الاكتشافات, no new section, nothing invented. */
function currentSignals(){
  try{return C.detectSignals(state);}catch(e){
    return {signals:[],all:[],hiddenCount:0,insufficient:true,
      note:'تعذر حساب التنبيهات الآن.'};}
}
function signalCardHTML(sig){
  var h='<div class="disc-card"><div class="disc-type '
    +(sig.type==='contradiction'?'warn':sig.type==='change'?'warn':'violet')
    +'">تنبيه · '+esc(sig.typeLabel)+' · '+esc(sig.statusLabel)+'</div>'
    +'<div class="disc-title">'+esc(sig.title)+'</div>'
    +'<p class="disc-desc">'+esc(sig.reason)+'</p>';
  if(sig.evidence.length){
    h+='<div class="sec-label">الأدلة</div>';
    sig.evidence.forEach(function(r){
      h+='<button class="list-item" data-sig-ev="'+esc(r.evidenceId)+'">'
        +'<span class="grow"><span class="t">'
        +(r.relation==='opposes'?'يعارض: ':'يؤيد: ')+esc(r.title||r.body)
        +'</span><br><span class="b" style="white-space:normal">«'
        +esc(String(r.body||'').slice(0,120))+'»</span><br>'
        +'<span class="b">'+esc(C.EPISTEMIC_AR[r.epistemic]||'')+' · '
        +(r.source==='imported'?'جاء من كلام مع Muse':'قلته أنت')
        +(r.recordedAt?' · '+fmtDate(r.recordedAt):'')+'</span></span>'
        +'<span class="chev">'+ICON.chev+'</span></button>';
    });
  }else if(sig.experimentId){
    h+='<p class="muted">تجربة جارية تنتظر نتيجتها في «تجاربي» أسفله.</p>';
  }
  h+='<div class="meta-row"><span class="status-pill">'
    +esc(sig.supportLabel)+'</span></div>'
    +'<div class="btn-row">'
    +(sig.status!=='seen'
      ?'<button class="btn ghost" data-sig-status="seen" data-sig="'
        +esc(sig.id)+'">شاهدتها</button>':'')
    +'<button class="btn ghost" data-sig-status="resolved" data-sig="'
    +esc(sig.id)+'">حُلّت</button>'
    +'<button class="btn ghost" data-sig-status="hidden" data-sig="'
    +esc(sig.id)+'">أخفها</button></div>';
  if(sig.evidence.length>=2)
    h+='<button class="btn ghost" data-sig-path="'
      +esc(sig.evidence[0].evidenceId)+'|'
      +esc(sig.evidence[sig.evidence.length-1].evidenceId)
      +'">طريقها في خريطة علاقاتك</button>';
  return h+'</div>';
}
function currentOpportunities(){
  try{return C.opportunitiesAndBlindSpots(state);}catch(e){
    return {opportunities:[],blindSpots:[],all:[],hiddenCount:0,
      insufficient:true,note:'تعذر حساب الفرص والنقاط العمياء الآن.'};}
}
function opportunityCardHTML(item){
  var isOpp=item.kind==='opportunity';
  var h='<div class="disc-card"><div class="disc-type '
    +(isOpp?'green':'warn')+'">'
    +esc(item.categoryLabel||item.typeLabel)+' · '
    +esc(item.typeLabel)+' · '
    +esc(item.statusLabel)+'</div>'
    +threeLines(item.title,item.reason,item.nextStep);
  if(item.whyNow)
    h+='<p class="muted">لماذا الآن؟ '+esc(item.whyNow)+'</p>';
  if(item.crossLife)
    h+='<p class="muted">ربط بين مجالين: '
      +esc(item.crossLife.label)+' — '+esc(item.crossLife.note)
      +'</p>';
  h+='<details><summary>أرني الدليل</summary>';
  item.evidence.forEach(function(r){
    h+='<button class="list-item" data-sig-ev="'+esc(r.evidenceId)+'">'
      +'<span class="grow"><span class="t">'
      +esc(r.title||r.body)+'</span><br>'
      +'<span class="b" style="white-space:normal">«'
      +esc(String(r.body||'').slice(0,120))+'»</span><br>'
      +'<span class="b">'+esc(C.EPISTEMIC_AR[r.epistemic]||'')+' · '
      +(r.source==='imported'?'جاء من كلام مع Muse':'قلته أنت')
      +(r.recordedAt?' · '+fmtDate(r.recordedAt):'')
      +'</span></span><span class="chev">'+ICON.chev+'</span></button>';
  });
  if(item.lessonWarning)
    h+='<p class="muted">'+esc(item.lessonWarning)+'</p>';
  if(item.resources&&item.resources.length)
    h+='<p class="muted">تعتمد على: '
      +esc(item.resources.join('؛ '))+'</p>';
  if(item.conditions&&item.conditions.length)
    h+='<p class="muted">شروطها: '
      +esc(item.conditions.join('؛ '))+'</p>';
  if(item.blockers&&item.blockers.length)
    h+='<p class="muted">ما قد يمنعها: '
      +esc(item.blockers.map(function(b){return b.text;})
        .join('؛ '))+'</p>';
  if(item.opposing&&item.opposing.length)
    h+='<p class="muted">دليل معارض: «'
      +esc(String(item.opposing[0].body||'').slice(0,120))
      +'»</p>';
  if(item.validation)
    h+='<p class="muted">تحققها: '+esc(item.validation.relationNote)
      +(item.validation.hasBlocker
        ?' وعندها قيد مسجل قد يمنع التنفيذ الآن.':'')
      +'</p>';
  if(item.valueReason)
    h+='<p class="muted">'+esc(item.valueReason)+'</p>';
  h+='<p class="muted">'+esc(item.missing)+'</p>'
    +'<p class="muted">حالتها: '+esc(item.supportLabel)
    +' — ربط مقترح من كلامك المسجل، لا وعد بنتيجة ولا توقع.</p>'
    +'</details>';
  h+='<div class="btn-row">'
    +(item.status!=='accepted'
      ?'<button class="btn ghost" data-opp-status="accepted" '
        +'data-opp-type="'+esc(item.type)+'" data-opp="'
        +esc(item.id)+'">أقبلها</button>':'')
    +(item.status!=='tested'
      ?'<button class="btn ghost" data-opp-status="tested" '
        +'data-opp-type="'+esc(item.type)+'" data-opp="'
        +esc(item.id)+'">أختبرها</button>':'')
    +'<button class="btn ghost" data-opp-decision="'
    +esc(item.id)+'">حوّلها إلى قرار</button>'
    +'<button class="btn ghost" data-opp-status="rejected" '
    +'data-opp-type="'+esc(item.type)+'" data-opp="'
    +esc(item.id)+'">ليست لي</button>'
    +(item.status!=='seen'
      ?'<button class="btn ghost" data-opp-status="seen" '
        +'data-opp-type="'+esc(item.type)+'" data-opp="'
        +esc(item.id)+'">شاهدتها</button>':'')
    +'<button class="btn ghost" data-opp-status="resolved" '
    +'data-opp-type="'+esc(item.type)+'" data-opp="'
    +esc(item.id)+'">حُلّت</button>'
    +'<button class="btn ghost" data-opp-status="hidden" '
    +'data-opp-type="'+esc(item.type)+'" data-opp="'
    +esc(item.id)+'">أخفها</button></div>';
  return h+'</div>';
}
/* ---- Learning From Outcomes v19 (واجهة متوازية): بطاقة درس
   بثلاثة أسطر — توقعتَ / حدث / الدرس — والدليل خلف زر، داخل
   النظرة الأعمق ومساحة العمل، بلا قسم جديد ---- */
function lessonCardHTML(l){
  var h='<div class="disc-card"><div class="disc-type '
    +(l.verdict==='success'?'green':l.verdict==='failure'?'warn':'violet')
    +'">درس من نتيجة · '+esc(l.verdictLabel||'')+'</div>'
    +'<div class="disc-title">'+esc(l.title)+'</div>'
    +threeLines(l.threeLines.expected,l.threeLines.actual,
      l.threeLines.lesson);
  if(l.adjustment)
    h+='<p class="muted">ما الذي يتعدّل: '+esc(l.adjustment)
      +(l.adjustmentSource==='user'?' (بكلماتك)':' (اقتراح بقاعدة معلنة)')
      +'</p>';
  if(l.hypothesis)
    h+='<p class="muted">الفكرة بعد النتيجة: '
      +esc(l.hypothesis.supportLabel)
      +' — تبقى فكرة جربناها، لا حقيقة.</p>';
  h+='<details><summary>أرني الدليل</summary>'
    +'<p class="muted">توقعك محفوظ كما كتبته قبل النتيجة'
    +(l.metric?' · علامة الحكم: '+esc(l.metric):'')
    +(l.completedAt?' · سجلت النتيجة في '+fmtDate(l.completedAt):'')
    +'</p>';
  if(l.resultEvidenceId)
    h+='<button class="list-item" data-sig-ev="'
      +esc(l.resultEvidenceId)+'"><span class="grow">'
      +'<span class="t">دليل النتيجة كما حدثت</span></span>'
      +'<span class="chev">'+ICON.chev+'</span></button>';
  if(l.lessonEvidenceId)
    h+='<button class="list-item" data-sig-ev="'
      +esc(l.lessonEvidenceId)+'"><span class="grow">'
      +'<span class="t">دليل الدرس بكلماتك</span></span>'
      +'<span class="chev">'+ICON.chev+'</span></button>';
  h+='</details></div>';
  return h;
}
function learningHTML(){
  var learn;
  try{learn=C.learningSummary(state);}catch(e){
    return '<div class="sec-label">ما تعلمته من نتائجك</div>'
      +'<div class="card"><div class="empty">'
      +'تعذر حساب الدروس الآن.</div></div>';}
  var h='<div class="sec-label">ما تعلمته من نتائجك</div>'
    +'<p class="muted">'+esc(learn.note)+'</p>';
  if(learn.dueReviews.length){
    h+='<div class="card"><p class="b">نتائج تنتظر تسجيلها: '
      +learn.dueReviews.map(function(r){
        return esc(r.title);}).join('؛ ')
      +'</p><p class="muted">سجلها من «خطوتك الآن» أو «تجاربي» '
      +'أسفله، بثلاثة أزرار وكلماتك.</p></div>';
  }
  learn.patterns.forEach(function(pat){
    h+='<div class="disc-card"><div class="disc-type warn">'
      +(pat.gateStatus==='collecting'
        ?'درسان قريبان — لم يصيرا نمطاً بعد'
        :'نمط دروس متكرر · '+esc(pat.gate?pat.gate.label:''))
      +'</div><div class="disc-title">'
      +esc(pat.label)+'</div><p class="disc-desc">'
      +esc(pat.note)+'</p></div>';});
  if(!learn.lessons.length)
    h+='<p class="empty-line">لا نتائج مسجلة بعد. عندما تنتهي تجربة أو يحين '
      +'مراجعة قرار، سجل ما حدث فعلاً وسيظهر درسه هنا بثلاثة أسطر.</p>';
  learn.lessons.slice(0,6).forEach(function(l){
    h+=lessonCardHTML(l);});
  h+=learningRecordsHTML(null);
  return h;
}
/* ---- v40 دروسك من نتائجك: سجل دروس بحالة وظروف، داخل
   الأقسام الحالية. الدرس استنتاج من نتائجك، لا حقيقة عنك،
   ونتيجة واحدة لا تصير نمطاً. ---- */
function learningRecordHTML(r){
  var ctx=r.context||{};
  var chain=(ctx.chain||[])[0]||{};
  var h='<div class="disc-card"><div class="disc-type '
    +(r.status==='SUPPORTED'?'green':r.status==='CONTRADICTED'
      ||r.status==='OUTDATED'?'warn':'violet')+'">'
    +(r.kind==='pattern'?'نمط من نتائجك':'درس من نتيجة')
    +' · '+esc(r.statusLabel||'')+'</div>'
    +'<div class="disc-title">'+esc(r.title)+'</div>';
  if(r.lessonText)h+='<p class="disc-desc">الدرس: '
    +esc(r.lessonText)+'</p>';
  h+='<p class="muted">'+esc(r.statusReason||'')+'</p>'
    +'<details><summary>الظروف والدليل</summary>';
  if((ctx.circumstances||[]).length)
    h+='<p class="muted">الظروف: '+esc(ctx.circumstances.map(
      function(i){return i.text;}).join('؛ '))+'</p>';
  if((ctx.constraints||[]).length)
    h+='<p class="muted">القيود: '+esc(ctx.constraints.map(
      function(i){return i.text;}).join('؛ '))+'</p>';
  if((ctx.resources||[]).length)
    h+='<p class="muted">الموارد: '+esc(ctx.resources.map(
      function(i){return i.text;}).join('؛ '))+'</p>';
  if(chain.result)h+='<p class="muted">حدث فعلاً: '
    +esc(chain.result)+'</p>';
  if((r.unknowns||[]).length)
    h+='<p class="muted">ما لا أعرفه بعد: '
      +esc(r.unknowns.join('؛ '))+'</p>';
  h+='<p class="muted">هذا استنتاج من نتائجك المسجلة، '
    +'لا حقيقة صرّحت بها، والحدوث معاً لا يعني أن شيئاً سبب آخر.</p>'
    +'</details>';
  if(r.status!=='ARCHIVED')
    h+='<button class="btn ghost" data-learn-archive="'
      +esc(r.id)+'">احفظه تاريخياً</button>';
  return h+'</div>';
}
function learningRecordsHTML(filter){
  var recs=[];
  try{recs=C.syncLearningRecords(JSON.parse(JSON.stringify(state))).records;}catch(e){return '';} /* render reads only; pipeline owns writes */
  if(filter)recs=recs.filter(filter);
  if(!recs.length)return '';
  var h='<div class="sec-label">دروسك من نتائجك</div>';
  recs.slice(0,6).forEach(function(r){h+=learningRecordHTML(r);});
  return h;
}
function personalModelHTML(){
  var m;
  try{m=C.personalModel(state);}catch(e){return '';}
  var h='<div class="sec-label">نموذجك الشخصي كما يتطور</div>'
    +'<div class="card"><p class="muted">'+esc(m.note)+'</p>'
    +'<p>صرّحت به بنفسك: '+m.stated.length
    +' · دروس مستنتجة: '+m.inferred.length
    +' · أفكار لم تتحقق: '+m.hypotheses.length
    +' · قديم أو محفوظ: '+m.outdated.length
    +' · متعارض: '+m.contradicted.length+'</p>';
  if(m.history.length){
    h+='<details><summary>تاريخ تطور النموذج</summary>';
    m.history.slice().reverse().slice(0,10).forEach(function(x){
      h+='<p class="muted">'+fmtDate(x.at)+' · '
        +esc(C.LEARNING_STATUS_AR[x.previous]||x.previous||'بداية')
        +' ← '+esc(C.LEARNING_STATUS_AR[x.next]||x.next||'')
        +' — '+esc(x.reason||'')+'</p>';});
    h+='</details>';
  }
  return h+'</div>';
}
/* ---- v27 روابط قد لا تراها: كلامك يتشابه ولا رابط بينه بعد.
   اقتراح فقط بكلماته الظاهرة، وكلمته هي التي تربط أو ترفض ---- */
var silentNote='';
function silentLinksHTML(){
  var list=[];
  try{list=C.silentLinks(state);}catch(e){list=[];}
  if(!list.length&&!silentNote)return '';
  var h='<div class="sec-label">روابط قد لا تراها</div>';
  if(silentNote)h+='<p class="empty-line">'+esc(silentNote)+'</p>';
  if(list.length)
    h+='<p class="muted">وجدت كلاماً منك يتشابه ولا رابط بينه بعد. '
      +'لم أربط شيئاً — أنت تقرر في كل واحد.</p>';
  list.forEach(function(sug){
    h+='<div class="card rec-card">'
      +'<div class="disc-type violet">رابط قد لا تراه'
      +(sug.crossDomain&&sug.a.domainLabel&&sug.b.domainLabel
        ?' · '+esc(sug.a.domainLabel)+' و'+esc(sug.b.domainLabel):'')
      +'</div>'
      +'<p class="rec-line">«'+esc(sug.a.quote)+'»</p>'
      +'<p class="rec-line">«'+esc(sug.b.quote)+'»</p>'
      +'<p class="muted">يتشابهان في: '
      +esc(sug.sharedWords.join('، '))+'</p>'
      +'<button class="btn" data-silent-yes="'+esc(sug.key)
      +'">نعم، اربطهما</button>'
      +'<button class="btn ghost" data-silent-no="'+esc(sug.key)
      +'">لا علاقة بينهما</button>'
      +'</div>';});
  return h;
}
function bindSilentLinks(root){
  root.querySelectorAll('[data-silent-yes]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('silent-link-confirm',function(st){
        return C.confirmSilentLink(st,b.dataset.silentYes);});
      var link=r.ok?r.value:null;
      if(!link)return;
      save();
      silentNote='ربطتهما. صار الرابط في خريطتك، ويسافر معك إلى Muse.';
      toast('ربطتهما. أحسنت، هذا رابط منك أنت.');
      render();});});
  root.querySelectorAll('[data-silent-no]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('silent-link-reject',function(st){
        C.rejectSilentLink(st,b.dataset.silentNo);return true;});
      if(!r.ok)return;
      save();
      silentNote='حسناً، لا علاقة بينهما. لن أقترحه عليك مرة أخرى.';
      toast('حسناً، لن أقترحه مرة أخرى.');
      render();});});
}

/* ---- v44 مبادرات تستحق نظرك: طبقة تدخل واحدة فوق
   التنبيهات والفرص والدروس والأهداف والموارد
   والسيناريوهات. سقف عرض صغير في يومي، والقائمة الكاملة
   بتاريخها في نظرة أعمق. المتابعة والتجاهل والتأجيل بيده،
   وحدود الخلفية مكتوبة بصراحة. لا قسم سادس. ---- */
var PRO_CLS={WARNING:'warn',OPPORTUNITY:'green',
  FOLLOW_UP:'violet',QUESTION:'green',REVIEW:'warn',
  INFORMATION:'',NO_ACTION:'green'};
function proactiveCardHTML(x){
  var refs=(x.evidenceRefs||[]).concat(x.opposingRefs||[]);
  var links=[];
  if(x.goalId)links.push('مرتبطة بهدف مسجل عندك');
  if(x.decisionId)links.push('مرتبطة بقرار مسجل عندك');
  if(x.experimentId)links.push('مرتبطة بتجربة مسجلة عندك');
  if(x.opportunityId)links.push('مرتبطة بفرصة في اكتشافاتك');
  if(x.lessonId)links.push('مرتبطة بدرس من نتائجك');
  if(x.questionText)links.push('سؤالها واحد في سؤال اليوم');
  var h='<div class="disc-card">'
    +'<div class="disc-type '+(PRO_CLS[x.type]||'')+'">'
    +esc(x.typeLabel||C.PROACTIVE_TYPE_AR[x.type]||x.type)
    +' · '+esc(x.statusLabel||'')+'</div>'
    +'<div class="disc-title">'+esc(x.title)+'</div>'
    +'<p class="disc-desc">'+esc(x.reason||'')+'</p>'
    +(x.nextStep?'<div class="next-line">خطوة ممكنة بيدك: '
      +esc(x.nextStep)+'</div>':'')
    +'<details class="fold"><summary>أرني الدليل ولماذا ظهرت</summary>'
    +'<div class="fold-body">'
    +'<p class="muted">'+esc(x.rankReason||'')+'</p>'
    +(links.length?'<p class="muted">'+esc(links.join(' · '))
      +'</p>':'')
    +refs.slice(0,5).map(function(r){
        return '<p class="b">'
          +(r.relation==='opposes'?'يعارض: ':'من كلامك: ')
          +'«'+esc(String(r.body||r.title||'').slice(0,120))
          +'»</p>';}).join('')
    +(!refs.length?'<p class="muted">دليلها سجلّها المرتبط '
        +'عندك (تجربة أو قرار أو سؤال)، لا كلام مخترع.</p>':'')
    +'<p class="muted">تاريخها: '
    +(x.history||[]).map(function(hh){
        return esc((hh.at?fmtDate(hh.at)+' ':'')
          +(C.PROACTIVE_STATUS_AR[hh.to]||hh.to)
          +' — '+hh.reason);}).join('؛ ')
    +'</p></div></details>';
  if(x.status==='PRESENTED')
    h+='<div class="btn-row">'
      +'<button class="btn" data-pro-act="follow" data-pro="'
      +esc(x.id)+'">أتابعها</button>'
      +'<button class="btn ghost" data-pro-act="defer" data-pro="'
      +esc(x.id)+'">أجّلها أسبوعاً</button>'
      +'<button class="btn ghost" data-pro-act="reject" data-pro="'
      +esc(x.id)+'">ليست لي</button></div>';
  else if(x.status==='ACCEPTED')
    h+='<div class="btn-row">'
      +'<button class="btn" data-pro-act="resolve" data-pro="'
      +esc(x.id)+'">انتهت — حللتها</button>'
      +'<button class="btn ghost" data-pro-act="reject" data-pro="'
      +esc(x.id)+'">ليست لي</button></div>';
  return h+'</div>';
}
function proactiveHomeHTML(savedCount){
  if(!savedCount)return '';
  var v;
  try{v=C.proactiveView(state);}catch(e){return '';}
  var shown=v.presented.filter(function(x){
    return x.type!=='QUESTION';}).slice(0,2);
  var h='<div class="sec-label">مبادرات تستحق نظرك</div>';
  if(!shown.length){
    if(v.presented.length)return '';
    return h+'<div class="card"><p class="step-title" '
      +'style="font-size:1.05rem">لا حاجة لأي إجراء الآن</p>'
      +'<p>'+esc(v.noActionText)+'</p>'
      +'<p class="muted">'+esc(v.limits)+' '
      +esc(v.absenceNote)+'</p></div>';
  }
  shown.forEach(function(x){h+=proactiveCardHTML(x);});
  h+='<p class="muted">'+esc(v.limits)+'</p>';
  return h;
}
function proactiveDeepHTML(){
  var v;
  try{v=C.proactiveView(state);}catch(e){return '';}
  var h='<div class="sec-label">مبادرات تستحق نظرك</div>';
  h+='<p class="muted">'+esc(v.limits)+' '
    +esc(v.absenceNote)+' المتابعة والتجاهل والتأجيل بيدك، '
    +'وما رفضته لا يعود إلا إن تغيّر وضعك بدليل جديد من كلامك.</p>';
  if(v.noAction&&!v.accepted.length)
    h+='<div class="card"><p class="step-title" '
      +'style="font-size:1.05rem">لا حاجة لأي إجراء الآن</p>'
      +'<p>'+esc(v.noActionText)+'</p></div>';
  v.presented.forEach(function(x){h+=proactiveCardHTML(x);});
  v.accepted.forEach(function(x){h+=proactiveCardHTML(x);});
  if(v.waiting.length)
    h+='<p class="muted">وعندي '+v.waiting.length
      +' مبادرة أخرى تحققت من دليلها وتنتظر دورها، '
      +'لا أعرضها كلها حتى لا أغرقك.</p>';
  return h;
}
function bindProactiveActions(root){
  root.querySelectorAll('[data-pro-act]').forEach(function(b){
    b.addEventListener('click',function(){
      var act=b.dataset.proAct;
      var r=orchestrateApply('proactive-'+act,function(st){
        return C.setProactiveStatus(st,b.dataset.pro,act,
          {deferDays:7});});
      if(!r.ok||!r.value)return;
      save();
      toast(act==='follow'
        ?'سجلتها: تتابعها بنفسك. أخبرني بما يحدث.'
        :act==='reject'
          ?'حسناً، ليست لك. لن أعيدها إلا إن تغيّر وضعك بدليل جديد.'
          :act==='defer'
            ?'أجّلتها أسبوعاً. لن تزعجك قبل ذلك.'
            :'سجلتها منتهية. أحسنت.');
      render();});});
}
/* ---- v32 أنماطك: بوابة صدق الأنماط في نظرة أعمق ----
   بطاقة واحدة صادقة: أيام تسجيله الحقيقية وحالة البوابة،
   فلا نمط مدّعى قبل أيام كافية، والحدوث معاً لا يعني سبباً. */
function patternGateHTML(){
  var g;
  try{g=C.patternGateSummary(state);}catch(e){return '';}
  if(!g)return '';
  return '<div class="sec-label">أنماطك</div>'
    +'<div class="card"><p class="step-title" '
    +'style="font-size:1.05rem">'+esc(g.label)+'</p>'
    +'<p>'+esc(g.line)+'</p>'
    +'<p class="muted">'+esc(g.associationNote)+'</p></div>';
}
function analysisHTML(){
  var res=currentSignals();
  var h='<div class="card hero"><div class="step-label">نظرة أعمق</div>'
    +'<p class="step-title">تنبيهات من كلامك، بأدلتها</p>'
    +'<p class="muted">'+esc(res.note)
    +' كل تنبيه يقول لك لماذا ظهر ومعه دليله، وتستطيع إخفاءه أو إنهاءه '
    +'فلا تتكرر عليك.</p></div>';
  h+=patternGateHTML();
  h+=proactiveDeepHTML();
  h+=unifiedHTML();
  h+=learningRecordsHTML(function(r){
    return r.kind==='pattern'||r.status==='CONTRADICTED'
      ||r.status==='NEEDS_EVIDENCE';});
  h+=staleHTML();
  h+='<div class="sec-label">التنبيهات</div>';
  if(!res.signals.length)
    h+='<p class="empty-line">لا تنبيهات تحتاج انتباهك الآن — وهذا جيد. '
      +'كلما سجلت أكثر عبر الزمن، صارت التنبيهات أصدق.</p>';
  res.signals.forEach(function(sig){h+=signalCardHTML(sig);});
  if(res.hiddenCount)
    h+='<p class="muted">و'+res.hiddenCount
      +' تنبيهاً أخفيته أو أنهيته، لا أعرضها عليك.</p>';
  var ob=currentOpportunities();
  h+='<div class="sec-label">فرص وأشياء قد لا تراها</div>';
  if(!ob.opportunities.length&&!ob.blindSpots.length)
    h+='<p class="empty-line">لا فرص ولا أشياء خفية ظاهرة الآن. '
      +'الروابط المؤكدة فقط تظهر هنا.</p>';
  ob.opportunities.forEach(function(item){
    h+=opportunityCardHTML(item);});
  ob.blindSpots.forEach(function(item){
    h+=opportunityCardHTML(item);});
  if(ob.hiddenCount)
    h+='<p class="muted">و'+ob.hiddenCount
      +' عنصراً أخفيته أو حللته، لا أعرضه عليك.</p>';
  h+=strategicConflictsHTML();
  h+=resourceConflictsHTML();
  h+=silentLinksHTML();
  /* contradictions with opposing evidence */
  var contradicted=(state.inferences||[]).concat(
    (state.imported||[]).filter(function(d){return d.kind==='discovery'&&!d.supersededBy;}))
    .filter(function(inf){return inf.status==='CONTRADICTED';});
  h+='<div class="sec-label">كلام متعارض</div>';
  if(!contradicted.length)
    h+='<p class="empty-line">لا تناقضات مسجلة بين أدلتك الآن.</p>';
  contradicted.slice(0,5).forEach(function(inf){
    h+='<div class="disc-card"><div class="disc-type warn">فكرة يعارضها كلام آخر</div>'
      +'<div class="disc-title">'+esc(inf.title||inf.idea||'')+'</div>'
      +'<p class="disc-desc">'+esc(inf.idea||'')+'</p>';
    C.inferenceEvidence(state,inf).forEach(function(r){
      if(!r.evidence)return;
      h+='<button class="list-item" data-sig-ev="'+esc(r.evidence.id)+'">'
        +'<span class="grow"><span class="t">'
        +(r.relation==='opposes'?'يعارض: ':'يؤيد: ')
        +esc(r.evidence.title||r.evidence.body)+'</span><br>'
        +'<span class="b">'+fmtDate(r.evidence.recordedAt||r.evidence.date)
        +'</span></span><span class="chev">'+ICON.chev+'</span></button>';
    });
    h+='<div class="meta-row"><span class="status-pill">توجد أدلة متعارضة</span></div></div>';
  });
  /* hypotheses and their state */
  var hyps=Object.keys(state.hypotheses||{})
    .map(function(id){return state.hypotheses[id];})
    .filter(function(x){return x.text&&!x.supersededBy;});
  h+='<div class="sec-label">أفكار أظنها ولم تثبت بعد</div>';
  if(!hyps.length)
    h+='<p class="empty-line">لا أفكار من هذا النوع بعد.</p>';
  hyps.slice(0,6).forEach(function(x){
    h+='<div class="disc-card"><div class="disc-type violet">فكرة لم تثبت بعد</div>'
      +'<div class="disc-title">'+esc(x.text)+'</div>'
      +'<div class="meta-row"><span class="status-pill">'
      +esc(x.supportLabel||'يحتاج إلى تحقق')+'</span>'
      +'<span>أدلة مرتبطة: '+((x.evidence||[]).length)+'</span></div>';
    try{var rf=C.reasoningFile(state,{kind:'hypothesis',id:x.id});
      h+='<p class="muted">كيف فكرت فيها: أعرف '+rf.known.length
        +'، أعارض بـ'+rf.opposing.length
        +'، تفسيرات بديلة: '
        +(rf.alternatives.map(function(a){return a.title;}).join('؛ ')
          ||'غير كافٍ للحكم بعد')+'</p>';}catch(e){}
    (x.evidence||[]).slice(0,3).forEach(function(eid){
      var e=state.evidence.filter(function(y){return y.id===eid;})[0];
      if(!e)return;
      h+='<button class="list-item" data-sig-ev="'+esc(e.id)+'">'
        +'<span class="grow"><span class="t">'+esc(e.title||e.body)
        +'</span><br><span class="b">'+fmtDate(e.recordedAt||e.date)
        +'</span></span><span class="chev">'+ICON.chev+'</span></button>';
    });
    h+='</div>';
  });
  return h;
}
function bindSignalActions(root){
  bindProactiveActions(root);
  bindSilentLinks(root);
  root.querySelectorAll('[data-learn-archive]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('learning-archive',function(st){
        return C.archiveLearningRecord(st,b.dataset.learnArchive,
          'حفظته تاريخياً بطلبك.');});
      if(!r.ok||!r.value)return;
      save();
      toast('حفظته تاريخياً. يبقى في ذاكرتك ولا يُستعمل درساً حالياً.');
      render();});});
  root.querySelectorAll('[data-sig-status]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('signal-status',function(st){
        C.setSignalStatus(st,b.dataset.sig,b.dataset.sigStatus);
        return true;});
      if(!r.ok)return;
      save();
      toast(b.dataset.sigStatus==='hidden'
        ?'أخفيتها. لن تتكرر عليك.'
        :b.dataset.sigStatus==='resolved'
          ?'سجلتها محلولة. أحسنت.'
          :'سجلتها مشاهدة.');
      render();});});
  root.querySelectorAll('[data-opp-status]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('opportunity-status',function(st){
        C.setOpportunityStatus(st,b.dataset.opp,b.dataset.oppStatus,
          {type:b.dataset.oppType||null});
        return true;});
      if(!r.ok)return;
      save();
      toast(b.dataset.oppStatus==='hidden'
        ||b.dataset.oppStatus==='rejected'
        ?'حسناً، لن تتكرر عليك. رفضك مسجل ككلمتك لا كحقيقة ضدها.'
        :b.dataset.oppStatus==='resolved'
          ?'سجلتها محلولة. أحسنت.'
          :b.dataset.oppStatus==='accepted'
            ?'سجلتها مقبولة عندك. خطوتها الصغيرة في البطاقة.'
            :b.dataset.oppStatus==='tested'
              ?'سجلتها قيد الاختبار. سجل ما يحدث بعدها.'
              :'سجلتها مشاهدة.');
      render();});});
  root.querySelectorAll('[data-opp-decision]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('opportunity-to-decision',function(st){
        return C.opportunityToDecision(st,b.dataset.oppDecision);});
      if(!r.ok||!r.value)return;
      save();
      toast(r.value.created
        ?'صارت قراراً في قراراتي وتجاربي بأدلتها، والاختيار لك.'
        :'هذا القرار موجود أصلاً، لم أكرره.');
      show('decisions');});});
  root.querySelectorAll('[data-sig-ev]').forEach(function(b){
    b.addEventListener('click',function(){
      memDetail=b.dataset.sigEv;show('memory');});});
  root.querySelectorAll('[data-sig-path]').forEach(function(b){
    b.addEventListener('click',function(){
      var parts=b.dataset.sigPath.split('|');
      graphFrom='ev:'+parts[0];graphTo='ev:'+parts[1];
      selectedGraphId=graphFrom;
      try{graphPathResult=C.graphPath(state,graphFrom,graphTo);}
      catch(e){graphPathResult=null;}
      show('memory');
      var t=document.getElementById('graph-explore');
      if(t)t.scrollIntoView({behavior:'smooth'});});});
}

/* ---- v45 الصورة الموحدة: سياق مشترك واحد، آراء المحركات
   عند تعارضها، وسجل اكتشافات واحد بدليله وسبب ظهوره.
   داخل اكتشافات/نظرة أعمق، بلا قسم سادس. ---- */
function unifiedTraceHTML(trace){
  if(!trace)return '';
  var h='<p class="muted">حالة تحققه: '
    +esc(trace.verificationLabel)+'</p>';
  if(trace.whyAppeared)
    h+='<p class="muted">لماذا ظهر؟ '+esc(trace.whyAppeared)+'</p>';
  trace.supporting.slice(0,4).forEach(function(l){
    h+='<p>· يؤيده: «'+esc(String(l.body||'').slice(0,120))
      +'» <span class="muted">('
      +esc(l.epistemicLabel||'')+' · '
      +(l.source==='imported'?'من كلام مع Muse':'قلته أنت')
      +(l.recordedAt?' · '+fmtDate(l.recordedAt):'')
      +' · '+esc(l.validityLabel)+')</span></p>';});
  trace.opposing.slice(0,4).forEach(function(l){
    h+='<p>· يعارضه: «'+esc(String(l.body||'').slice(0,120))
      +'» <span class="muted">('
      +esc(l.epistemicLabel||'')+' · '
      +(l.recordedAt?fmtDate(l.recordedAt):'')
      +' · '+esc(l.validityLabel)+')</span></p>';});
  if(!trace.supporting.length&&!trace.opposing.length)
    h+='<p class="muted">لا دليل قابل للتتبع، فلا أقدمه '
      +'كاستنتاج مهم.</p>';
  trace.unknowns.slice(0,3).forEach(function(u){
    h+='<p class="muted">لا أعرف بعد: '+esc(u)+'</p>';});
  return h;
}
function unifiedHTML(){
  var shared,ins,conflict;
  try{shared=C.sharedContextModel(state,null,{limit:5});
    ins=C.unifiedInsights(state,null,{limit:8});
    conflict=C.engineConflictResolution(state);}
  catch(e){return '';}
  var c=shared.counts;
  var h='<div class="sec-label">الصورة الموحدة</div>'
    +'<div class="card"><p class="step-title" '
    +'style="font-size:19px">كل محركاتي تنظر إلى صورة واحدة</p>'
    +'<p class="muted">'+esc(shared.note)+'</p>'
    +'<p>عندك الآن: '+c.goals+' هدفاً، '+c.decisions
    +' قراراً، '+c.resources+' مورداً، '+c.constraints
    +' قيداً، '+c.outcomes+' نتيجة، '+c.unknowns
    +' شيئاً لا أعرفه بعد، '+c.contradictions
    +' تعارضاً قائماً.</p>';
  if(state.unified&&state.unified.lastRun)
    h+='<p class="muted">آخر حدث مر بالدورة الموحدة: '
      +esc(state.unified.lastRun.scopeReason||'')+'</p>';
  h+='</div>';
  if(conflict&&conflict.hasConflict){
    h+='<div class="card"><div class="step-label">'
      +'محركاتي لا تتفق هنا</div>'
      +'<p>'+esc(conflict.agreement)+'</p>'
      +'<p>'+esc(conflict.disagreement)+'</p>';
    conflict.views.forEach(function(v){
      h+='<p>· <b>'+esc(v.label)+':</b> '+esc(v.line)+'</p>';});
    if(conflict.resolvingQuestion)
      h+='<p><b class="gold">ما قد يحسمه:</b> '
        +esc(conflict.resolvingQuestion)+'</p>';
    h+='<p class="muted">'+esc(conflict.note)+'</p></div>';
  }
  h+='<div class="sec-label">اكتشافاتك في سجل واحد</div>'
    +'<p class="muted">'+esc(ins.note)
    +' أعرض '+ins.items.length+' من '+ins.total+'.</p>';
  if(!ins.items.length)
    h+='<p class="empty-line">لا اكتشافات قائمة الآن. '
      +'ما يظهر هنا له دليله.</p>';
  ins.items.forEach(function(i){
    h+='<div class="disc-card"><div class="disc-type violet">'
      +esc(i.categoryLabel)+' · '+esc(i.statusLabel)+'</div>'
      +'<div class="disc-title">'+esc(i.title)+'</div>'
      +(i.description?'<p class="disc-desc">'
        +esc(firstSentences(i.description,2))+'</p>':'')
      +(i.mergedFrom.length?'<p class="muted">ربطت به '
        +i.mergedFrom.length+' فكرة بنفس المعنى، '
        +'وتاريخها وكلمتك محفوظة.</p>':'')
      +'<details><summary>أرني الدليل ولماذا ظهر</summary>'
      +unifiedTraceHTML(i.trace)
      +'<p class="muted">صحّحني إن أخطأت — تصحيحك إشارة '
      +'تحسين مرتبطة بهذا السجل وقاعدته، ولا يغيّر '
      +'معلوماتك الأصلية وحدها:</p>'
      +Object.keys(C.FEEDBACK_KIND_AR).map(function(k){
        return '<button class="btn ghost small" data-feedback="'
          +k+'" data-fb-target="'+esc(i.id)
          +'" data-fb-title="'+esc(i.title)
          +'" data-fb-rule="'+esc(i.categoryLabel||i.category||'')
          +'">'+esc(C.FEEDBACK_KIND_AR[k])+'</button>';}).join(' ')
      +'</details></div>';});
  return h;
}
/* v45 دعم قرار موحد داخل قراراتي وتجاربي: سياق وتجارب
   وموارد وتبعيات وبدائل وسيناريوهات ومخاطر ومجهول وسؤال
   واحد، بلا قرار نيابة عنه. */
function unifiedDecisionHTML(d){
  var u;
  try{u=C.unifiedDecisionSupport(state,d.id);}catch(e){return '';}
  if(!u)return '';
  var h='<div class="card"><div class="step-label">'
    +'دعم قرارك من كل محركاتي</div>'
    +'<p class="muted">'+esc(u.note)+'</p>'
    +'<p>'+esc(u.agreement)+' '+esc(u.disagreement)+'</p>';
  if(u.oneQuestion)
    h+='<p><b class="gold">سؤال واحد قد يغيّر الصورة:</b> '
      +esc(u.oneQuestion)+'</p>';
  h+='<details><summary>السياق والتجارب السابقة</summary>';
  if(u.pastExperiments&&u.pastExperiments.length)
    u.pastExperiments.slice(0,4).forEach(function(x){
      h+='<p>· جربت «'+esc(x.title||'')+'»'
        +(x.outcome?' وحدث: '+esc(x.outcome):'')+'</p>';});
  else h+='<p class="muted">لا تجارب سابقة قريبة مسجلة.</p>';
  if(u.pastDecisions&&u.pastDecisions.length)
    u.pastDecisions.slice(0,4).forEach(function(x){
      h+='<p>· قرار قريب سابق: '+esc(x.title||'')+'</p>';});
  h+='</details>';
  h+='<details><summary>الموارد والتبعيات</summary>';
  if(u.resources.length)u.resources.forEach(function(r){
    h+='<p>· هدف «'+esc(r.goal)+'»: '+esc(r.feasibility)
      +(r.reason?' — '+esc(r.reason):'')
      +(r.nextAction?'<br><span class="muted">الإجراء '
        +'التالي: '+esc(r.nextAction)+'</span>':'')+'</p>';});
  else h+='<p class="muted">لا هدف مرتبط بموارد محسوبة بعد.</p>';
  u.dependencies.forEach(function(dep){
    h+='<p class="muted">تبعية: '+esc(dep.label)+' — '
      +esc(dep.reason)+'</p>';});
  h+='</details>';
  h+='<details><summary>البدائل والسيناريوهات والمخاطر</summary>';
  u.alternatives.slice(0,6).forEach(function(a){
    h+='<p>· بديل: '+esc(a.text)
      +(a.basis?' <span class="muted">('+esc(a.basis)
        +')</span>':'')+'</p>';});
  u.scenarios.slice(0,4).forEach(function(s){
    h+='<p>· سيناريو محفوظ: '+esc(s.title)
      +' ('+esc(s.statusLabel||'')+')</p>';});
  if(u.risks&&u.risks.length)
    h+='<p class="muted">مخاطر مفصلة في تحليل قرارك '
      +'أعلاه، بأدلتها وحدودها.</p>';
  u.unknowns.slice(0,5).forEach(function(x){
    h+='<p class="muted">لا أعرف بعد: '+esc(x)+'</p>';});
  h+='</details>';
  h+='<details><summary>رأي كل محرك بدليله</summary>';
  u.engineViews.forEach(function(v){
    h+='<p>· <b>'+esc(v.label)+':</b> '+esc(v.line)+'</p>';});
  h+='</details></div>';
  return h;
}
function renderDiscoveries(){
  var el=$('#sec-discoveries');
  var answered=Object.keys(state.answers).length;
  var imp=importedDiscoveries();
  var locals=localDiscoveries();
  var all=unifiedDiscoveries(imp,locals);
  if(discDetail){
    var item=all.filter(function(x){return x.key===discDetail;})[0];
    if(item){
      el.innerHTML=discDetailHTML(item);
      bindDiscoveryActions(el,locals);
      var bk=$('#disc-back');
      if(bk)bk.addEventListener('click',function(){discDetail=null;render();});
      return;
    }
    discDetail=null;
  }
  var filters=[['all','الكل'],['opportunity','الفرص'],['blind','أشياء قد لا تراها'],
    ['contradiction','التناقضات'],['risk','المخاطر'],['pattern','الأنماط'],
    ['questions','أسئلة تنتظرك'],['analysis','جودة الاكتشافات']];
  var h=screenHead('','اكتشافات','أشياء من كلامك، كل واحد مع دليله.',false);
  var obCount=currentOpportunities();
  function catN(c){return all.filter(function(x){return x.cat===c;}).length;}
  h+='<div class="metric-grid">'
    +'<button class="metric em" data-metric-filter="opportunity"><span class="num">'
    +(catN('opportunity')+obCount.opportunities.length)+'</span><span class="lbl">فرص</span></button>'
    +'<button class="metric vi" data-metric-filter="blind"><span class="num">'
    +obCount.blindSpots.length+'</span><span class="lbl">قد لا تراها</span></button>'
    +'<button class="metric rd" data-metric-filter="contradiction"><span class="num">'
    +catN('contradiction')+'</span><span class="lbl">تناقضات</span></button>'
    +'<button class="metric am" data-metric-filter="risk"><span class="num">'
    +catN('risk')+'</span><span class="lbl">مخاطر</span></button>'
    +'<button class="metric bl" data-metric-filter="pattern"><span class="num">'
    +catN('pattern')+'</span><span class="lbl">أنماط</span></button>'
    +'<button class="metric cy" data-metric-filter="analysis"><span class="num">'
    +all.length+'</span><span class="lbl">كل الاكتشافات</span></button></div>';
  h+='<div class="chips">'+filters.map(function(f){
    return '<button class="chip'+(discFilter===f[0]?' active':'')
      +'" data-dfilter="'+f[0]+'">'+f[1]+'</button>';}).join('')+'</div>';
  if(discFilter!=='analysis')
    h+='<p class="muted">'+all.length+' اكتشافاً من كلامك، كل واحد بدليله خلف زر.</p>';

  if(discFilter==='blind'){
    var obB=currentOpportunities();
    if(!obB.blindSpots.length)
      h+='<div class="card"><div class="empty">لا شيء خفي ظاهر الآن. كلما سجلت أكثر، رأيت أكثر.</div></div>';
    obB.blindSpots.forEach(function(item){h+=opportunityCardHTML(item);});
  }else if(discFilter==='analysis'){
    h+=analysisHTML();
  }else if(discFilter==='questions'){
    var impq=C.pendingImportedQuestions(state);
    var withUnknowns=all.filter(function(x){return x.d.unknowns&&x.d.unknowns.length;});
    if(!impq.length&&!withUnknowns.length){
      h+='<div class="card"><div class="empty">لا أسئلة مهمة مفتوحة الآن.</div></div>';
    }
    impq.forEach(function(q){
      h+='<div class="disc-card"><div class="disc-type violet">سؤال مهم · من Muse</div>'
        +'<div class="disc-title">'+esc(q.body)+'</div>'
        +'<div class="meta-row"><span>'+fmtDate(q.date)+'</span>'
        +'<span class="status-pill">ينتظر جوابك</span></div>'
        +'<button class="btn" id="q-go-now">أجب عنه في «يومي»</button></div>';});
    withUnknowns.forEach(function(x){h+=discCardHTML(x);});
  }else{
    var shown=discFilter==='all'?all:all.filter(function(x){return x.cat===discFilter;});
    if(!all.length){
      h+='<div class="card"><div class="empty"><span class="big-eye">◉</span>'
        +(answered<8
          ?'لا اكتشافات بعد.<br>أجب عن أسئلة أكثر، وسأبدأ الربط. أجبت عن '+answered+' حتى الآن.'
          :'لا اكتشافات جديدة الآن.<br>أكمل تجاربك، أو أرسل ما جمعته إلى Muse لينظر بعمق.')
        +'</div><button class="btn" id="disc-now">ارجع إلى يومي</button></div>';
    }else if(!shown.length){
      h+='<div class="card"><div class="empty">لا اكتشافات في هذا النوع بعد.</div></div>';
    }
    shown.forEach(function(x){h+=discCardHTML(x);});
  }

  el.innerHTML=h;
  bindDiscoveryActions(el,locals);bindSignalActions(el);bindDecisionActions(el);bindStale(el);bindStrategic(el);
  el.querySelectorAll('[data-dfilter]').forEach(function(b){
    b.addEventListener('click',function(){discFilter=b.dataset.dfilter;render();});});
  el.querySelectorAll('[data-metric-filter]').forEach(function(b){
    b.addEventListener('click',function(){discFilter=b.dataset.metricFilter;render();});});
  el.querySelectorAll('[data-disc-detail]').forEach(function(b){
    b.addEventListener('click',function(){
      discDetail=b.dataset.discDetail;render();window.scrollTo(0,0);});});
  var dn=$('#disc-now');if(dn)dn.addEventListener('click',function(){show('now');});
  var qg=$('#q-go-now');if(qg)qg.addEventListener('click',function(){
    impqDismissed=false;homeMode='impq';show('now');homeMode='impq';render();});

}

/* ---------- ذاكرتي: كل شيء هنا، ببساطة ---------- */
var DOMAIN_COLORS={money:'#E8B66A',work:'#7FA8E5',learning:'#56C9A5',health:'#E58AA5',relationships:'#B79CFF',time:'#E5D07F',thinking:'#6FD3E7',goals:'#8B83FF',environment:'#9DB89A',opportunities:'#A5E58A'};
function graphHTML(){
  if(loadFailed)return '<div class="empty">'+LOAD_FAILED_TEXT+'.<br>الخريطة ليست فارغة، هي غير مقروءة الآن.</div>';
  if(!state.nodes.length)return '<div class="empty">الخريطة فارغة بعد.<br>كل جواب يضيف إليها.</div>';
  var cov=C.coverage(state,QUESTIONS);
  var h='<p class="muted">هذه خريطة حياتك، كل مجال في جهته ولونه. المس أي نقطة لترى اسمها وروابطها.</p>';
  var W=360,H=360;
  var pos=C.graphLayout(state.nodes,W);
  var vw=W/graphZoom, vh=H/graphZoom;
  h+='<div class="graph-tools"><button data-graph-zoom="in">تكبير</button>'
    +'<button data-graph-zoom="out">تصغير</button>'
    +'<button data-graph-zoom="left">تحريك</button>'
    +'<button data-graph-zoom="reset">إعادة</button></div>';
  h+='<svg id="graph" viewBox="'+graphPanX+' '+graphPanY+' '+vw+' '+vh+'">';
  state.links.forEach(function(l){
    if(l.status==='invalidated'||!pos[l.from]||!pos[l.to])return;
    h+='<line x1="'+pos[l.from].x+'" y1="'+pos[l.from].y+'" x2="'+pos[l.to].x+'" y2="'+pos[l.to].y
      +'" stroke="rgba(139,131,255,.4)" stroke-width="'+Math.min(1+l.weight,4)+'"/>';});
  state.nodes.forEach(function(n){
    var p=pos[n.id],col=DOMAIN_COLORS[n.domain]||'#8B83FF';
    var r=n.type==='domain'?13:8+Math.min(n.weight,5);
    h+='<circle cx="'+p.x+'" cy="'+p.y+'" r="'+r+'" fill="'+col
      +'" fill-opacity="0.85" stroke="#0B0D12" stroke-width="1.5"/>'
      /* v33 audit: the visible dot is 16-26px; a 44px invisible
         hit circle makes it tappable with one thumb */
      +'<circle class="graph-hit" data-node="'+esc(n.id)+'" cx="'+p.x
      +'" cy="'+p.y+'" r="22" fill="transparent"/>';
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
  h+='</div>';
  /* UI phase 4: interactive exploration of the graph ENGINE —
     pick any node, see neighbours with relation kinds and their
     evidence, find an explained path between two things, and
     confirm/reject proposed links. The map above only draws it. */
  var G=C.buildGraph(state);
  var explore=G.nodeList.filter(function(n){return n.kind!=='domain';});
  var hubs=C.graphHubs(state,5,G);
  var comps=C.graphComponents(state,G);
  h+='<div class="sec-label" id="graph-explore">انظر إلى علاقاتك</div>'
    +'<p class="muted">خريطة علاقاتك فيه '+G.nodeList.length+' شيئاً و'
    +G.edges.length+' علاقة صالحة'
    +(comps.length>1?'، في '+comps.length+' مجموعات مترابطة':'')
    +'. اختر أي شيء لترى ما يرتبط به ولماذا.</p>';
  if(hubs.length){
    h+='<p class="muted">الأكثر ارتباطاً في ذاكرتك: '
      +hubs.map(function(x){return '«'+esc(x.node.label.slice(0,40))
        +'» ('+esc(x.label)+')';}).join('، ')+'.</p>';
  }
  function nodeOptions(sel){
    return explore.slice(0,120).map(function(n){
      return '<option value="'+esc(n.id)+'"'
        +(n.id===sel?' selected':'')+'>'
        +esc((C.GRAPH_KIND_AR[n.kind]||'معلومة')+': '
          +n.label.slice(0,60))+'</option>';}).join('');
  }
  if(!selectedGraphId&&selectedNode)selectedGraphId='node:'+selectedNode;
  if(!selectedGraphId&&hubs.length)selectedGraphId=hubs[0].node.id;
  h+='<label>اختر شيئاً لاستكشاف علاقاته</label>'
    +'<select id="graph-explore-select">'+nodeOptions(selectedGraphId)
    +'</select>';
  var selNode=G.nodes[selectedGraphId];
  if(selNode&&selNode.valid){
    var nbrs=C.graphNeighbors(state,selectedGraphId,1,G);
    h+='<div class="next-line"><b>'+esc(selNode.label)+'</b> · '
      +esc(C.GRAPH_KIND_AR[selNode.kind]||'معلومة')
      +(selNode.recordedAt?' · '+fmtDate(selNode.recordedAt):'')+'</div>';
    if(!nbrs.length)
      h+='<div class="empty">لا علاقات مسجلة لهذا الشيء بعد.</div>';
    nbrs.slice(0,20).forEach(function(nb){
      var evTitles=nb.evidenceIds.map(function(eid){
        var e=state.evidence.filter(function(x){return x.id===eid;})[0];
        return e?e.title||e.body.slice(0,50):null;}).filter(Boolean);
      h+='<button class="ev-item graph-jump" data-graph-jump="'
        +esc(nb.node.id)+'"><span class="b">'
        +(nb.direction==='out'?'—'+esc(nb.kind)+'→ ':'←'+esc(nb.kind)+'— ')
        +'<b>'+esc(nb.node.label)+'</b> · '
        +esc(C.GRAPH_KIND_AR[nb.node.kind]||'معلومة')+'</span>'
        +(evTitles.length?'<span class="meta">الدليل: '
          +esc(evTitles.join('؛ '))+'</span>':'')
        +'<span class="meta">المس لاستكشاف علاقاته</span></button>';
    });
    if(nbrs.length>20)
      h+='<p class="muted">وهناك '+(nbrs.length-20)+' علاقة أخرى.</p>';
  }
  /* explained path between two things he picks */
  if(!graphFrom&&explore.length)graphFrom=explore[0].id;
  if(!graphTo&&explore.length>1)graphTo=explore[1].id;
  h+='<div class="sec-label">مسار بين شيئين</div>'
    +'<label>من</label><select id="path-from">'+nodeOptions(graphFrom)+'</select>'
    +'<label>إلى</label><select id="path-to">'+nodeOptions(graphTo)+'</select>'
    +'<button class="btn" id="path-btn">أرني المسار المفسَّر</button>';
  if(graphPathResult){
    if(graphPathResult.found&&graphPathResult.steps.length){
      h+='<div class="next-line"><b>المسار:</b> '
        +esc(graphPathResult.explanation)+'</div>';
      graphPathResult.steps.forEach(function(st,i){
        h+='<div class="ev-item"><div class="b">'+(i+1)+'. «'
          +esc(st.fromLabel)+'» —'+esc(st.kind)+'→ «'
          +esc(st.toLabel)+'»</div>'
          +(st.evidence.length?'<div class="meta">الدليل: '
            +esc(st.evidence.map(function(e){
              return e.title||e.body.slice(0,50);}).join('؛ '))
            +'</div>':'<div class="meta">علاقة مؤكدة منك أو من النظام، بلا دليل نصي إضافي.</div>')
          +'</div>';
      });
    }else if(graphPathResult.found){
      h+='<div class="next-line">'+esc(graphPathResult.explanation)+'</div>';
    }else{
      h+='<div class="empty">'+esc(graphPathResult.reason)
        +'<br>جرّب شيئين آخرين، أو أكّد رابطاً مقترحاً أسفله إن كان صحيحاً.</div>';
    }
  }
  /* proposed links: nothing becomes a relation without his word */
  var lprops=[];try{lprops=C.linkProposals(state,G);}catch(e){}
  if(lprops.length){
    h+='<div class="sec-label">روابط أقترحها وتنتظر كلمتك</div>'
      +'<p class="muted">وجدت تشابهاً، لكن لن أصنع علاقة حتى تؤكد أنت. '
      +'الرفض محفوظ ولن يتكرر الاقتراح.</p>';
    lprops.slice(0,5).forEach(function(p){
      h+='<div class="card"><div class="step-label">قد يكون هذان مرتبطين</div>'
        +'<p class="b">«'+esc(p.aLabel)+'»</p>'
        +'<p class="b">«'+esc(p.bLabel)+'»</p>'
        +'<p class="muted">'+esc(p.reason)+'.</p>'
        +'<div class="btn-row">'
        +'<button class="btn" data-link-yes="'+esc(p.key)+'">نعم، مرتبطان</button>'
        +'<button class="btn ghost" data-link-no="'+esc(p.key)+'">لا علاقة</button>'
        +'</div></div>';
    });
    if(lprops.length>5)
      h+='<p class="muted">وهناك '+(lprops.length-5)+' اقتراحات أخرى بعد هذه.</p>';
  }
  h+='<h3>كم أعرف عن كل مجال؟</h3>';
  C.DOMAINS.forEach(function(d){
    h+='<div class="bar-row"><span class="lbl">'+esc(C.DOMAIN_AR[d])+'</span>'
      +'<span class="bar"><i style="width:'+Math.round(cov[d].known*100)+'%"></i></span>'
      +'<span class="pct">'+(cov[d].known>=0.75?'أعرف الكثير':cov[d].known>=0.4?'أعرف بعضه':'ما زال مجهولاً')+'</span></div>';});
  var vals=Object.keys(state.values).filter(function(k){return k.indexOf('value:')===0;});
  if(vals.length){
    h+='<h3>قيم تعلمتها من أجوبتك</h3>';
    vals.sort(function(a,b){return state.values[b]-state.values[a];}).forEach(function(v){
      h+='<p>· '+esc(v.slice(6))+'</p>';});
  }
  return h;
}
function memMatchesFilter(e){
  if(memFilter==='all')return true;
  if(memFilter==='personal')return e.type==='personal';
  if(memFilter==='event')return e.type==='event';
  if(memFilter==='goal')return e.type==='goal'||(e.tags&&e.tags.indexOf('goal')>=0);
  if(memFilter==='decision')return e.type==='decision';
  if(memFilter==='experiment')return e.type==='experiment';
  if(memFilter==='knowledge')return e.type==='knowledge';
  return false;
}
function memDetailHTML(e){
  var isImpQ=e.tags&&e.tags.indexOf('imported-question')>=0;
  var rels=[];
  try{
    C.graphNeighbors(state,'ev:'+e.id,1).forEach(function(nb){
      if(nb.node.kind==='domain')return;
      var txt=nb.node.label+' ('+nb.kind+')';
      if(rels.indexOf(txt)<0)rels.push(txt);});
  }catch(err){}
  var conclusions=(state.imported||[]).filter(function(d){
    return d.kind==='discovery'&&d.evidenceIds&&d.evidenceIds.indexOf(e.id)>=0;});
  var h='<button class="back-btn" id="mem-back">'+ICON.back+' رجوع إلى ذاكرتي</button>'
    +'<div class="card"><div class="disc-type">'+esc(typeLabel(e.type))
    +' · '+esc(C.EPISTEMIC_AR[C.classifyEvidence(e)]||'')+'</div>'
    +'<p class="step-title">'+esc(e.title)+'</p>'
    +'<p>'+esc(e.body)+'</p>'
    +(function(){var tpl=C.templateStatus?C.templateStatus(state,e):null;
      if(!tpl)return '';
      return '<div class="next-line">ما أعرفه عن '+esc(tpl.noun)+': '
        +tpl.fields.map(function(f){
          return esc(f.label)+(f.filled?' ✓':' — لم تخبرني بعد');})
          .join(' · ')+'</div>';})()
    +(isImpQ&&e.status==='answered'
      ?'<div class="next-line"><b>جوابك:</b> '+esc(e.answer||'')+'</div>':'')
    +(e.history&&e.history.length
      ?'<details><summary>نسخ أقدم محفوظة ('+e.history.length+')</summary>'
        +e.history.map(function(x){return '<div class="ev-item"><div class="b">'
          +esc(x.body)+'</div><div class="meta">'
          +(x.kind==='change'?'تغيّر حقيقي في حياتك':'تصحيح معلومة')
          +(x.editedAt?' · عُدّل '+fmtDate(x.editedAt):'')
          +'</div></div>';}).join('')
        +'</details>':'')
    +'</div>'
    +'<div class="card">'
    +'<div class="kv"><span class="k">المصدر</span><span class="v">'+esc(sourceLabel(e))+'</span></div>'
    +'<div class="kv"><span class="k">تاريخ التسجيل</span><span class="v">'+fmtDate(e.recordedAt||e.date)+'</span></div>'
    +'<div class="kv"><span class="k">تاريخ الوقوع</span><span class="v">'
    +((e.occurredAt||e.eventDate)?fmtDate(e.occurredAt||e.eventDate):'غير معروف')+'</span></div>'
    +(e.validUntil?'<div class="kv"><span class="k">صالحة حتى</span><span class="v">'+fmtDate(e.validUntil)+'</span></div>':'')
    +(e.updatedAt?'<div class="kv"><span class="k">آخر تعديل</span><span class="v">'+fmtDate(e.updatedAt)+'</span></div>':'')
    +(C.DOMAIN_AR[e.domain]?'<div class="kv"><span class="k">المجال</span><span class="v">'+esc(C.DOMAIN_AR[e.domain])+'</span></div>':'')
    +(function(){var ents2=C.entitiesForEvidence?C.entitiesForEvidence(state,e.id):[];
      return ents2.length?'<div class="kv"><span class="k">الشيء نفسه</span><span class="v">'
        +esc(ents2.map(function(x){return x.name;}).join('، '))+'</span></div>':'';})()
    +'<div class="kv"><span class="k">العلاقات</span><span class="v">'
    +(rels.length?esc(rels.join('، ')):'لا روابط مسجلة بعد')+'</span></div>'
    +'<div class="kv"><span class="k">استنتاجات تعتمد عليه</span><span class="v">'
    +(conclusions.length?esc(conclusions.map(function(d){return d.title;}).join('؛ '))
      :'لا استنتاجات مرتبطة به مباشرة بعد')+'</span></div>'
    +'<div class="btn-row">'
    +'<button class="btn ghost" data-correct="'+esc(e.id)+'">تعديل</button>'
    +'<button class="btn danger" data-delete="'+esc(e.id)+'">حذف</button></div>'
    +'</div>';
  return h;
}

/* ---------- قراراتي وتجاربي: قسم وحده، بلغة سهلة ---------- */
function decisionsListHTML(){
  var replacedDecisions=(state.decisions||[]).filter(function(d){
    return d.status==='superseded';}).length;
  var myDecisions=(state.decisions||[]).filter(function(d){
    return d.status!=='superseded';}).slice().reverse();
  var h='<div class="sec-label">قراراتي</div>';
  if(!myDecisions.length)
    h+='<p class="empty-line">لا قرارات محفوظة بعد. اضغط «عندي قرار جديد» '
      +'في الأعلى، واكتب قرارك وخياراتك، وأساعدك ترى ما عندك لكل خيار.</p>';
  myDecisions.forEach(function(d){
    var chosen=(d.options||[]).filter(function(o){
      return o.id===d.chosenOptionId;})[0];
    h+='<div class="disc-card"><div class="disc-type '
      +(d.status==='reviewed'?'green':d.status==='decided'?'warn':'violet')
      +'">قرار · '+esc(C.DECISION_STATUS_AR[d.status]||d.status)+'</div>'
      +'<div class="disc-title">'+esc(d.title)+'</div>'
      +(chosen?'<p class="disc-desc">اخترت: '+esc(chosen.text)
        +(d.decidedAt?' · '+fmtDate(d.decidedAt):'')+'</p>'
        :'<p class="disc-desc">خياراتك: '
          +esc((d.options||[]).map(function(o){return o.text;}).join('؛ ')
            ||'لم تكتبها بعد')+'</p>')
      +(d.reason?'<p class="muted">سببك: '+esc(d.reason)+'</p>':'')
      +(d.outcome?'<p class="muted">حدث فعلاً: '+esc(d.outcome.actual)
          +(d.outcome.lesson?' · الدرس: '+esc(d.outcome.lesson):'')+'</p>'
        :d.status==='decided'
          ?'<p class="muted">سأسألك عما حدث في '+fmtDate(d.reviewAt)+'.</p>':'')
      +'<button class="btn ghost" data-dec-open="'+esc(d.id)
      +'">افتح هذا القرار</button></div>';
  });
  if(replacedDecisions)
    h+='<p class="muted">وعندك '+replacedDecisions
      +' قرارات قديمة غيّرتها بجديد — محفوظة في تاريخك، ولا تظهر هنا.</p>';
  return h;
}
function waitingHTML(){
  var decisions=state.evidence.filter(function(e){
    return e.status!=='deleted'&&e.type==='decision'
      &&!(e.tags&&(e.tags.indexOf('decision-choice')>=0
        ||e.tags.indexOf('decision-outcome')>=0));}).slice().reverse();
  var running=state.experiments.filter(function(x){return x.status==='running';});
  var h='<div class="sec-label">تنتظر كلمتك</div>';
  if(!decisions.length&&!running.length)
    h+='<p class="empty-line">لا شيء ينتظر كلمتك الآن.</p>';
  running.forEach(function(x){
    h+='<div class="disc-card"><div class="disc-type green">تجربة جارية · '
      +esc(daysWord(C.experimentDays(x)))+'</div>'
      +'<div class="disc-title">'+esc(x.title)+'</div>'
      +(x.expected?'<p class="disc-desc">توقعت: '+esc(x.expected)+'</p>':'')
      +'<p class="muted">عندما تنتهي، اكتب نتيجتها في «تجاربي» تحت.</p></div>';
  });
  decisions.slice(0,5).forEach(function(e){
    h+='<button class="list-item" data-sig-ev="'+esc(e.id)+'">'
      +'<span class="grow"><span class="t">قرار: '+esc(e.title||e.body)+'</span><br>'
      +'<span class="b" style="white-space:normal">«'
      +esc(String(e.body||'').slice(0,140))+'»</span><br>'
      +'<span class="b">'+fmtDate(e.recordedAt||e.date)+'</span></span>'
      +'<span class="chev">'+ICON.chev+'</span></button>';
  });
  return h;
}
function experimentsHTML(){
  var h='<div class="sec-label">تجاربي ('+state.experiments.length+')</div>';
  if(!state.experiments.length)
    h+='<p class="empty-line">لا تجربة بعد. التجربة خطوة صغيرة تجربها أسبوعاً '
      +'لتعرف الحقيقة. ابدأ واحدة من اكتشاف يعجبك، أو من هنا.</p>';
  state.experiments.slice().reverse().forEach(function(x){h+=experimentHTML(x);});
  h+='<div class="card"><h2>ابدأ تجربة جديدة</h2>'
    +'<label>ما التجربة؟</label><input type="text" id="exp-title" placeholder="مثال: ربع ساعة لغة كل يوم">'
    +'<label>ماذا ستفعل بالضبط؟</label><textarea id="exp-hyp" placeholder="سأفعل… كل يوم…"></textarea>'
    +'<label>ماذا تتوقع أن يحدث؟</label><input type="text" id="exp-expected">'
    +'<label>كيف تعرف أنها نجحت؟</label><input type="text" id="exp-metric">'
    +'<label>كم تدوم؟</label><input type="text" id="exp-duration" placeholder="أسبوع مثلاً">'
    +'<button class="btn" id="exp-add">ابدأ التجربة</button></div>';
  return h;
}
/* ---- v41 أهدافك كمنظومة واحدة: خريطة وترتيب ومسارات داخل
   «قراراتي وتجاربي» لأنه قسم القرار والتنفيذ ولا قسم سادس.
   العلاقة بأدلة مسجلة لا تشابه كلمات، الأولوية بأهميتك أنت،
   والسيناريو شرطي لا تنبؤ، ولا هدف يُلغى إلا بكلمتك. ---- */
var stratWhatIfShown=null;
var decTab='decisions'; /* v47: تصنيفات داخلية، لا صفحة واحدة طويلة */
function strategicGoalCardHTML(g,analysis){
  var h='<div class="disc-card"><div class="disc-type '
    +(g.status==='BLOCKED'||g.status==='AT_RISK'?'warn'
      :g.status==='COMPLETED'?'green':'violet')+'">هدف · '
    +esc(g.statusLabel)+' · '+esc(g.importanceLabel)+'</div>'
    +'<div class="disc-title">'+esc(g.text)+'</div>'
    +'<p class="disc-desc">'+esc(g.statusReason||'')+'</p>'
    +'<p class="muted">لماذا موضعه هنا؟ '
    +esc(g.priorityReason.join(' '))+'</p>';
  if(g.blockers.length)
    h+='<p class="muted">ما يعطّله: '+esc(g.blockers.map(
      function(b){return b.title;}).join('؛ '))+'</p>';
  h+='<details><summary>مساره وعلاقاته والدليل</summary>';
  if(g.relations.length){
    h+='<div class="sec-label">علاقاته بأهدافك الأخرى</div>';
    g.relations.forEach(function(r){
      var otherId=r.fromGoalId===g.goalId?r.toGoalId:r.fromGoalId;
      var other=analysis.goals.filter(function(x){
        return x.goalId===otherId;})[0];
      h+='<p class="muted">'+esc(r.label)
        +(other?' — «'+esc(other.text)+'»':'')
        +'<br>'+esc(r.reason)+' '+esc(r.note)+'</p>';
    });
  }
  h+='<div class="sec-label">مساره مرحلة مرحلة</div>';
  g.path.stages.forEach(function(st,idx){
    h+='<p class="muted"><b>'+(idx+1)+'.</b> '+esc(st.title)
      +(st.requirements&&st.requirements.length
        ?'<br>يحتاج: '+esc(st.requirements.join('؛ ')):'')
      +(st.progressSignals&&st.progressSignals.length
        ?'<br>علامة تقدّم: '+esc(st.progressSignals.join('؛ ')):'')
      +(st.reviewPoint?'<br>نقطة مراجعة: '
        +esc(st.reviewPoint):'')+'</p>';
  });
  if(g.path.incomplete&&g.path.neededInfo.length)
    h+='<p class="muted">المسار ناقص بعد. يلزم معرفته قبل '
      +'خطة مفصلة: '+esc(g.path.neededInfo.join('؛ '))+'</p>';
  if(g.lessons.length){
    h+='<div class="sec-label">دروس سابقة ذات صلة</div>';
    g.lessons.forEach(function(l){
      h+='<p class="muted">'+esc(l.title)
        +(l.lessonText?' — '+esc(l.lessonText):'')
        +'<br>'+esc(l.differences)+'</p>';});
  }
  if(g.unknowns.length)
    h+='<p class="muted">ما لا أعرفه عنه: '
      +esc(g.unknowns.join('؛ '))+'</p>';
  h+='<p class="muted">ما قد يغيّر ترتيبه: '
    +esc(g.whatCouldChange.join(' '))+'</p>'
    +'<p class="muted">'+esc(g.path.note)+'</p></details>';
  if(stratWhatIfShown&&stratWhatIfShown.goalId===g.goalId){
    var w=stratWhatIfShown.result;
    h+='<div class="card"><p class="b">'+esc(w.title)+'</p>'
      +w.assumptions.map(function(x){
        return '<p class="muted">'+esc(x)+'</p>';}).join('')
      +w.affected.map(function(x){
        return '<p class="muted">«'+esc(x.text)+'» — '
          +esc(x.how)+'</p>';}).join('')
      +'<p class="muted">'+esc(w.note)+'</p></div>';
  }
  h+='<div class="btn-row">'
    +'<button class="btn ghost" data-strat-whatif="delay-goal" '
    +'data-strat-goal="'+esc(g.goalId)+'">ماذا لو تأخر؟</button>'
    +'<button class="btn ghost" data-strat-whatif="cancel-project" '
    +'data-strat-goal="'+esc(g.goalId)+'">ماذا لو ألغيته؟</button>'
    +'</div>'
    +'<div class="btn-row">'
    +'<span class="muted">أهميته عندك:</span>'
    +'<button class="btn ghost" data-strat-imp="high" '
    +'data-strat-goal="'+esc(g.goalId)+'">عالية</button>'
    +'<button class="btn ghost" data-strat-imp="normal" '
    +'data-strat-goal="'+esc(g.goalId)+'">متوسطة</button>'
    +'<button class="btn ghost" data-strat-imp="low" '
    +'data-strat-goal="'+esc(g.goalId)+'">منخفضة</button>'
    +'</div>';
  if(g.status!=='COMPLETED'&&g.status!=='ABANDONED')
    h+='<div class="btn-row">'
      +'<button class="btn ghost" data-strat-status="COMPLETED" '
      +'data-strat-goal="'+esc(g.goalId)+'">أكملته</button>'
      +'<button class="btn ghost" data-strat-status="ABANDONED" '
      +'data-strat-goal="'+esc(g.goalId)+'">تركته</button></div>';
  else
    h+='<button class="btn ghost" data-strat-status="ACTIVE" '
      +'data-strat-goal="'+esc(g.goalId)+'">أعد تفعيله</button>';
  return h+'</div>';
}
function strategicHTML(){
  var analysis;
  try{analysis=C.syncStrategicReviews(JSON.parse(JSON.stringify(state))).analysis;} /* render reads only */
  catch(e){return '';}
  var h='<div class="sec-label">أهدافك كمنظومة واحدة</div>';
  if(!analysis.goals.length)
    return h+'<p class="empty-line">لا أهداف مسجلة بعد. اكتب '
      +'هدفاً من شريط الإضافة في الأسفل واختر نوعه «هدف»، '
      +'وما تسجله معه يظهر هنا بدليله.</p>';
  h+='<p class="muted">'+esc(analysis.priorityNote)+' '
    +esc(analysis.note)+'</p>';
  analysis.goals.slice(0,6).forEach(function(g){
    h+=strategicGoalCardHTML(g,analysis);});
  if(analysis.goals.length>6)
    h+='<p class="muted">وعندك أهداف أخرى مسجلة؛ أظهر '
      +'الأقرب لانتباهك أولاً حتى لا تزدحم الشاشة.</p>';
  return h;
}
function strategicConflictsHTML(){
  var analysis;
  try{analysis=C.strategicAnalysis(state);}catch(e){return '';}
  if(!analysis.conflicts.length&&!analysis.bottlenecks.length
      &&!analysis.relations.some(function(r){
        return r.type==='serves'||r.type==='together';}))
    return '';
  var h='<div class="sec-label">تعارضات واختناقات بين أهدافك</div>';
  analysis.conflicts.slice(0,4).forEach(function(c){
    h+='<div class="disc-card"><div class="disc-type warn">'
      +'تناقض · تعارض استراتيجي</div>'
      +'<div class="disc-title">'+esc(c.title)+'</div>'
      +'<p class="disc-desc">'+esc(c.nature)+'</p>'
      +'<details><summary>أرني الدليل وخيارات المعالجة</summary>'
      +c.evidenceRefs.map(function(r){
        return '<p class="muted">«'+esc(r.text)+'»</p>';}).join('')
      +(c.unknowns.length?'<p class="muted">ما لا نعرفه: '
        +esc(c.unknowns.join('؛ '))+'</p>':'')
      +'<p class="muted">خيارات معالجة، والقرار لك: '
      +esc(c.options.join('؛ '))+'</p>'
      +'<p class="muted">'+esc(c.note)+'</p></details></div>';
  });
  analysis.bottlenecks.slice(0,4).forEach(function(bn){
    h+='<div class="disc-card"><div class="disc-type warn">'
      +'خطر · اختناق في مسار أهدافك</div>'
      +'<div class="disc-title">'+esc(bn.title)+'</div>'
      +'<p class="disc-desc">'+esc(bn.reason)+'</p>'
      +'<details><summary>أرني الدليل</summary>'
      +bn.evidenceRefs.map(function(r){
        return '<p class="muted">«'+esc(r.text)+'»</p>';}).join('')
      +'<p class="muted">ما لا نعرفه: '
      +esc(bn.unknowns.join('؛ '))+'</p></details></div>';
  });
  analysis.relations.filter(function(r){
      return r.type==='serves'||r.type==='together';})
    .slice(0,4).forEach(function(r){
      var from=analysis.goals.filter(function(g){
        return g.goalId===r.fromGoalId;})[0];
      var to=analysis.goals.filter(function(g){
        return g.goalId===r.toGoalId;})[0];
      h+='<div class="disc-card"><div class="disc-type green">'
        +'فرصة · فرصة استراتيجية</div>'
        +'<div class="disc-title">'+esc(r.label)+'</div>'
        +'<p class="disc-desc">«'+esc(from?from.text:'')
        +'» و«'+esc(to?to.text:'')+'» — '+esc(r.reason)
        +' '+esc(r.note)+'</p></div>';
    });
  return h;
}
function bindStrategic(root){
  root.querySelectorAll('[data-strat-imp]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('strategic-importance',function(st){
        return C.setStrategicImportance(st,b.dataset.stratGoal,
          b.dataset.stratImp);});
      if(!r.ok||!r.value)return;
      save();toast('سجلت أهميته عندك، وأعدت ترتيب أهدافك بها.');
      render();});});
  root.querySelectorAll('[data-strat-status]').forEach(function(b){
    b.addEventListener('click',function(){
      var st=b.dataset.stratStatus;
      var r=orchestrateApply('strategic-status',function(s){
        return C.setStrategicGoalStatus(s,b.dataset.stratGoal,st);});
      if(!r.ok||!r.value)return;
      save();
      toast(st==='COMPLETED'?'مبروك، سجلته مكتملاً بكلمتك.'
        :st==='ABANDONED'
        ?'سجلته متروكاً بكلمتك؛ يبقى في تاريخك ولا يُحذف.'
        :'أعدت تفعيله بكلمتك.');
      render();});});
  root.querySelectorAll('[data-strat-whatif]').forEach(function(b){
    b.addEventListener('click',function(){
      var w=C.strategicWhatIf(state,{kind:b.dataset.stratWhatif,
        goalId:b.dataset.stratGoal});
      stratWhatIfShown=w&&w.ok
        ?{goalId:b.dataset.stratGoal,result:w}:null;
      render();});});
}
/* ---- v42 مواردك وجدوى أهدافك: داخل «قراراتي وتجاربي» قرب
   الاستراتيجية لأنه قسم القرار والتنفيذ، وتعارضات الموارد في
   «اكتشافات/نظرة أعمق»، وتنبيه عائق واحد في «يومي» عند اللزوم.
   لا قسم سادس، تفاصيل متدرجة خلف «أرني الدليل»، والمجهول
   يظهر مجهولاً بلا أرقام مخترعة ولا قرار نيابة عنه. ---- */
function resourceCardHTML(r){
  var h='<div class="disc-card"><div class="disc-type '
    +(r.availability==='unavailable'?'warn'
      :r.availability==='available'?'green':'violet')+'">'
    +esc(r.kindLabel)+' · '+esc(r.availabilityLabel)+'</div>'
    +'<div class="disc-title">'+esc(r.text)+'</div>'
    +'<p class="muted">'+esc(r.certaintyLabel)+' · '
    +esc(r.freshnessLabel)+' · '+esc(r.completenessLabel)
    +'<br>'+esc(r.valueText)+' · '+esc(r.sourceLabel)
    +(r.updatedAt?' · آخر تحديث '+fmtDate(r.updatedAt):'')
    +'</p>';
  if(r.dependentGoals.length)
    h+='<p class="muted">تعتمد عليه أهداف مسجلة: '
      +esc(r.dependentGoals.map(function(g){
        return g.text;}).join('؛ '))+'</p>';
  h+='<details><summary>أرني الدليل والناقص</summary>';
  if(r.constraints.length)
    h+='<p class="muted">قيود حوله: '
      +esc(r.constraints.join('؛ '))+'</p>';
  if(r.unknowns.length)
    h+='<p class="muted">ما لا أعرفه عنه: '
      +esc(r.unknowns.join('؛ '))+'</p>';
  h+='<p class="muted">مجال استعماله المسجل: '
    +esc(r.domainLabel||'غير محدد')+'</p></details></div>';
  return h;
}
function feasibilityCardHTML(f,exec){
  var h='<div class="disc-card"><div class="disc-type '
    +(f.status==='BLOCKED'?'warn'
      :f.status==='FEASIBLE'?'green':'violet')+'">جدوى هدف · '
    +esc(f.statusLabel)+'</div>'
    +'<div class="disc-title">'+esc(f.text)+'</div>'
    +'<p class="disc-desc">'+esc(f.reason)+'</p>'
    +'<p class="muted"><b>إجراءك التالي واحد:</b> '
    +esc(f.nextAction)+'</p>';
  if(f.requirements.length){
    h+='<div class="sec-label">المتوفر مقابل المطلوب</div>';
    f.requirements.forEach(function(r){
      h+='<p class="muted"><b>'+esc(r.kindLabel)+':</b> '
        +esc(r.statusLabel)+'<br>المطلوب: '
        +esc(r.requiredText)+'<br>المتوفر: '
        +esc(r.availableText)+'</p>';});
  }
  h+='<details><summary>تنفيذه مرحلة مرحلة والدليل</summary>';
  if(exec)exec.stages.forEach(function(st,idx){
    h+='<p class="muted"><b>'+(idx+1)+'.</b> '
      +esc(st.stageTitle)
      +(st.needed.length?'<br>يلزم: '
        +esc(st.needed.join('، ')):'')
      +(st.available.length?'<br>متوفر مسجل: '
        +esc(st.available.join('؛ ')):'')
      +(st.gaps.length?'<br>ناقص: '
        +esc(st.gaps.join('؛ ')):'')
      +(st.constraints.length?'<br>قيود: '
        +esc(st.constraints.join('؛ ')):'')
      +'<br>إجراء تالٍ واحد: '+esc(st.nextAction)
      +(st.completionCriterion?'<br>معيار اكتمالها: '
        +esc(st.completionCriterion):'')+'</p>';});
  if(f.unknowns.length)
    h+='<p class="muted">ما لا أعرفه: '
      +esc(f.unknowns.join('؛ '))+'</p>';
  h+='<p class="muted">الحكم من كلامك المسجل فقط؛ '
    +'لا نسبة نجاح ولا قرار نيابة عنك.</p></details></div>';
  return h;
}
function resourcesHTML(){
  var a;
  try{a=C.resourceAnalysis(state);}catch(e){return '';}
  var h='<div class="sec-label">مواردك وجدوى أهدافك</div>';
  if(!a.resources.length&&!a.feasibility.length)
    return h+'<p class="empty-line">لا موارد ولا أهداف مسجلة '
      +'بعد. كلما سجلت وقتك ومالك ومهاراتك وأدواتك بكلماتك، '
      +'وما يرتبط بها بدليل مسجل يظهر هنا بلا تخمين.</p>';
  h+='<p class="muted">'+esc(a.note)+'</p>';
  a.feasibility.slice(0,6).forEach(function(f){
    var exec=a.execution.filter(function(x){
      return x.goalId===f.goalId;})[0];
    h+=feasibilityCardHTML(f,exec);});
  if(a.resources.length){
    h+='<div class="sec-label">مواردك المسجلة</div>';
    a.resources.slice(0,6).forEach(function(r){
      h+=resourceCardHTML(r);});
    if(a.resources.length>6)
      h+='<p class="muted">وعندك موارد مسجلة أخرى؛ أظهر '
        +'الأقرب لأهدافك أولاً حتى لا تزدحم الشاشة.</p>';
  }
  if(a.suggestions.length){
    h+='<div class="sec-label">ملاحظات على استعمال مواردك</div>';
    a.suggestions.slice(0,4).forEach(function(s){
      h+='<div class="disc-card"><div class="disc-type violet">'
        +'ملاحظة موارد</div><div class="disc-title">'
        +esc(s.title)+'</div><p class="disc-desc">'
        +esc(s.reason)+'</p><p class="muted">التكلفة: '
        +esc(s.cost)+' · المقايضة: '+esc(s.tradeoff)
        +'<br>'+esc(s.note)+'</p></div>';});
  }
  return h;
}
/* ---- v43 سيناريوهاتك: ماذا لو؟ داخل «قراراتي وتجاربي» لأنه
   قسم القرار والتنفيذ ولا قسم سادس. باني بسيط باختيارات،
   اقتراحات من سياقه المسجل، بطاقة عواقب مصنفة بقوة الدليل،
   مخاطر مشروطة، حساسية بكلمات، مقارنة بدائل بلا أوزان،
   وتاريخ مجمد يقارن بنتيجة فعلية. شرطي لا تنبؤ، ولا سببية
   مثبتة، وكل كتابة عبر orchestrateApply. ---- */
var scenarioCompareIds=[];
var scenarioSuggestionsShown=[];
function scenarioCardHTML(rec){
  var cur=rec.current||{};
  var h='<div class="disc-card"><div class="disc-type '
    +(rec.status==='NEEDS_REVIEW'?'warn'
      :rec.status==='COMPARED'?'green':'violet')
    +'">سيناريو شرطي · '+esc(rec.kindLabel||cur.kindLabel||'')
    +' · '+esc(rec.statusLabel||'')+'</div>'
    +'<div class="disc-title">'+esc(rec.title)+'</div>'
    +'<p class="disc-desc">التغير المفترض: '
    +esc(cur.changeText||'')+'</p>';
  (cur.currentState||[]).slice(0,2).forEach(function(t){
    h+='<p class="muted">الآن: '+esc(t)+'</p>';});
  if((cur.affectedGoals||[]).length)
    h+='<p class="muted">أهداف يمسها: '
      +esc(cur.affectedGoals.map(function(a){
        return '«'+a.text+'» ('+a.certaintyLabel+')';
      }).join('؛ '))+'</p>';
  h+='<details><summary>العواقب والمخاطر والحساسية والدليل</summary>';
  h+='<div class="sec-label">افتراضات معلنة</div>'
    +(cur.assumptions||[]).map(function(a){
      return '<p class="muted">'+esc(a)+'</p>';}).join('');
  h+='<div class="sec-label">العواقب بحسب قوة الدليل</div>'
    +(cur.consequences||[]).slice(0,8).map(function(c){
      return '<p class="muted"><b>'+esc(c.certaintyLabel)
        +':</b> '+esc(c.text)+'</p>';}).join('');
  h+='<div class="sec-label">سجل المخاطر المشروطة</div>'
    +(cur.risks||[]).slice(0,4).map(function(r){
      return '<p class="muted"><b>'+esc(r.description)
        +'</b><br>المصدر: '+esc(r.source)
        +'<br>ظروف قيامها: '+esc(r.conditions)
        +'<br>تقليل ممكن: '+esc(r.mitigation)
        +'<br>'+esc(r.certaintyLabel)+'</p>';}).join('');
  h+='<div class="sec-label">ما الذي يؤثر أكثر في التقييم؟</div>'
    +(cur.sensitivity||[]).map(function(s){
      return '<p class="muted"><b>'+esc(s.variableLabel)
        +':</b> '+esc(s.influence)
        +'<br>قبل: '+esc(s.before)
        +'<br>بعد تغير افتراضي معلن: '+esc(s.after)
        +'</p>';}).join('');
  if((cur.unknowns||[]).length)
    h+='<p class="muted">ما لا أعرفه: '
      +esc(cur.unknowns.join('؛ '))+'</p>';
  (rec.outcomeComparisons||[]).forEach(function(c){
    h+='<p class="muted"><b>قارنته بنتيجة فعلية:</b> '
      +esc(c.difference)+'</p>';});
  h+='<p class="muted">'+esc(cur.note||'')+'</p></details>';
  var inCompare=scenarioCompareIds.indexOf(rec.id)>=0;
  h+='<div class="btn-row">'
    +'<button class="btn ghost" data-scen-compare="'
    +esc(rec.id)+'">'+(inCompare?'أخرجه من المقارنة'
      :'أضفه للمقارنة')+'</button>'
    +'<button class="btn ghost" data-scen-outcome="'
    +esc(rec.id)+'">قارنه بنتيجة فعلية</button>'
    +'<button class="btn ghost" data-scen-archive="'
    +esc(rec.id)+'">احفظه تاريخياً</button></div></div>';
  return h;
}
function scenariosHTML(){
  var h='<div class="sec-label">سيناريوهاتك: ماذا لو؟</div>';
  var goals=(state.evidence||[]).filter(function(e){
    return e.status!=='deleted'
      &&(e.type==='goal'||(e.tags||[]).indexOf('goal')>=0);});
  var decisions=(state.decisions||[]).filter(function(d){
    return d.status!=='superseded';});
  var resources=[];
  try{resources=C.resourceAnalysis(state).resources;}
  catch(e){resources=[];}
  try{scenarioSuggestionsShown=C.scenarioSuggestions(state);}
  catch(e){scenarioSuggestionsShown=[];}
  h+='<p class="muted">ابنِ سيناريو من تغير معلن، وأريك '
    +'عواقبه ومخاطره وحساسيته من كلامك المسجل فقط. '
    +'شرطي بافتراضات، ليس تنبؤاً، والأثر لا يعني سببية '
    +'مثبتة، ولا أقرر نيابة عنك.</p>';
  if(scenarioSuggestionsShown.length){
    h+='<div class="sec-label">اقتراحات من سياقك المسجل</div>';
    scenarioSuggestionsShown.forEach(function(s,i){
      h+='<div class="disc-card"><div class="disc-title">'
        +esc(s.title)+'</div><p class="muted">'
        +esc(s.reason)+'</p>'
        +'<button class="btn ghost" data-scen-suggest="'+i
        +'">ابنِ هذا السيناريو واحفظه</button></div>';});
  }
  h+='<div class="card"><h2>ابنِ سيناريو بنفسك</h2>'
    +'<label>ما نوع التغير؟</label><select id="scen-kind">'
    +Object.keys(C.SCENARIO_KIND_AR).map(function(k){
      return '<option value="'+esc(k)+'">'
        +esc(C.SCENARIO_KIND_AR[k])+'</option>';}).join('')
    +'</select>'
    +'<label>هدف مرتبط (اختياري)</label>'
    +'<select id="scen-goal"><option value="">بلا هدف محدد</option>'
    +goals.map(function(g){
      return '<option value="'+esc(g.id)+'">'
        +esc(String(g.body||'').slice(0,70))+'</option>';
    }).join('')+'</select>'
    +'<label>قرار مرتبط (اختياري)</label>'
    +'<select id="scen-decision"><option value="">بلا قرار محدد</option>'
    +decisions.map(function(d){
      return '<option value="'+esc(d.id)+'">'
        +esc(String(d.title||'').slice(0,70))+'</option>';
    }).join('')+'</select>'
    +'<label>مورد مرتبط (اختياري)</label>'
    +'<select id="scen-resource"><option value="">بلا مورد محدد</option>'
    +resources.map(function(r){
      return '<option value="'+esc(r.evidenceId)+'">'
        +esc(r.kindLabel+': '+String(r.text).slice(0,60))
        +'</option>';}).join('')+'</select>'
    +'<label>المتغير الأهم</label><select id="scen-variable">'
    +'<option value="money">الميزانية والمال</option>'
    +'<option value="time">الوقت</option>'
    +'<option value="skill">المهارة</option>'
    +'<option value="priority">أولوية الهدف عندي</option>'
    +'<option value="commitment">الالتزامات</option>'
    +'<option value="condition">شرط أساسي</option></select>'
    +'<label>اتجاه التغير</label><select id="scen-direction">'
    +'<option value="">لا أعرف بعد</option>'
    +'<option value="less">ينقص</option>'
    +'<option value="more">يزيد</option>'
    +'<option value="unavailable">يصير غير متاح</option>'
    +'<option value="available">يصير متاحاً</option>'
    +'<option value="delay">يتأخر</option>'
    +'<option value="earlier">يبدأ أبكر</option></select>'
    +'<label>اكتب التغير بكلماتك (اختياري)</label>'
    +'<input type="text" id="scen-change" '
    +'placeholder="مثال: التزام جديد كل مساء">'
    +'<button class="btn" id="scen-create">'
    +'ابنِ السيناريو واحفظه</button></div>';
  var saved=(state.scenarios||[]).filter(function(r){
    return r.status!=='ARCHIVED';}).slice().reverse();
  if(!saved.length)
    h+='<p class="empty-line">لا سيناريوهات محفوظة بعد. '
      +'اختر اقتراحاً من سياقك أو ابنِ واحداً بنفسك، '
      +'وسيبقى تاريخه محفوظاً لتقارنه بما يحدث فعلاً.</p>';
  saved.slice(0,6).forEach(function(rec){
    h+=scenarioCardHTML(rec);});
  if(saved.length>6)
    h+='<p class="muted">وعندك سيناريوهات أخرى محفوظة؛ '
      +'أظهر الأحدث أولاً حتى لا تزدحم الشاشة.</p>';
  var archived=(state.scenarios||[]).filter(function(r){
    return r.status==='ARCHIVED';}).length;
  if(archived)h+='<p class="muted">وعندك '+archived
    +' سيناريوهات محفوظة تاريخياً، لا تظهر هنا.</p>';
  if(scenarioCompareIds.length>=2){
    try{
      var cmp=C.compareScenarios(state,scenarioCompareIds);
      h+='<div class="card"><h2>مقارنة البدائل بكلمات</h2>'
        +'<p class="muted">'+esc(cmp.note)+'</p>';
      cmp.dimensions.forEach(function(d){
        h+='<div class="sec-label">'+esc(d.label)+'</div>'
          +d.perScenario.map(function(p){
            return '<p class="muted"><b>'+esc(p.title)
              +':</b> '+esc(p.value)+'</p>';}).join('');});
      h+='</div>';
    }catch(e){}
  }else if(scenarioCompareIds.length===1)
    h+='<p class="muted">اختر سيناريو ثانياً للمقارنة، '
      +'وسأقارنهما بكلمات بلا أوزان رقمية.</p>';
  return h;
}
function bindScenarios(root){
  var createBtn=root.querySelector('#scen-create');
  if(createBtn)createBtn.addEventListener('click',function(){
    var spec={kind:root.querySelector('#scen-kind').value,
      goalId:root.querySelector('#scen-goal').value||null,
      decisionId:root.querySelector('#scen-decision').value||null,
      resourceEvidenceId:root.querySelector('#scen-resource')
        .value||null,
      variable:root.querySelector('#scen-variable').value,
      direction:root.querySelector('#scen-direction').value
        ||null,
      changeText:root.querySelector('#scen-change').value
        .trim()};
    var r=orchestrateApply('scenario-create',function(st){
      return C.createScenario(st,spec);},spec.changeText);
    if(!r.ok||!r.value){
      toast('اختر هدفاً أو قراراً أو مورداً، أو اكتب '
        +'التغير بكلماتك أولاً.');return;}
    save();toast('حفظت السيناريو بافتراضاته المعلنة؛ '
      +'شرطي لا تنبؤ.');render();});
  root.querySelectorAll('[data-scen-suggest]').forEach(
    function(b){b.addEventListener('click',function(){
      var s=scenarioSuggestionsShown[
        Number(b.dataset.scenSuggest)];
      if(!s)return;
      var r=orchestrateApply('scenario-create',function(st){
        return C.createScenario(st,s.spec);});
      if(!r.ok||!r.value)return;
      save();toast('حفظت السيناريو المقترح من سياقك؛ '
        +'شرطي لا تنبؤ.');render();});});
  root.querySelectorAll('[data-scen-compare]').forEach(
    function(b){b.addEventListener('click',function(){
      var id=b.dataset.scenCompare;
      var i=scenarioCompareIds.indexOf(id);
      if(i>=0)scenarioCompareIds.splice(i,1);
      else{
        if(scenarioCompareIds.length>=3)
          scenarioCompareIds.shift();
        scenarioCompareIds.push(id);}
      render();});});
  root.querySelectorAll('[data-scen-outcome]').forEach(
    function(b){b.addEventListener('click',function(){
      var r=orchestrateApply('scenario-outcome-compare',
        function(st){
          return C.compareScenarioWithOutcome(st,
            b.dataset.scenOutcome);});
      if(!r.ok)return;
      if(r.value&&r.value.ok){
        save();toast('قارنته بنتيجة فعلية مسجلة؛ '
          +'النسخة المجمدة لم تُمس.');}
      else toast(r.value&&r.value.note
        ?r.value.note:'لا نتيجة فعلية مسجلة بعد.');
      render();});});
  root.querySelectorAll('[data-scen-archive]').forEach(
    function(b){b.addEventListener('click',function(){
      var r=orchestrateApply('scenario-archive',function(st){
        return C.archiveScenario(st,b.dataset.scenArchive);});
      if(!r.ok||!r.value)return;
      scenarioCompareIds=scenarioCompareIds.filter(
        function(id){return id!==b.dataset.scenArchive;});
      save();toast('حفظته تاريخياً؛ يبقى في سجلك.');
      render();});});
}
function resourceConflictsHTML(){
  var a;
  try{a=C.resourceAnalysis(state);}catch(e){return '';}
  var list=a.conflicts.filter(function(c){
    return !c.alsoStrategic;});
  if(!list.length)return '';
  var h='<div class="sec-label">تعارضات مواردك</div>';
  list.slice(0,4).forEach(function(c){
    h+='<div class="disc-card"><div class="disc-type warn">'
      +'خطر · تعارض موارد · الشدة '+esc(c.severity)+'</div>'
      +'<div class="disc-title">'+esc(c.title)+'</div>'
      +'<p class="disc-desc">'+esc(c.reason)+'</p>'
      +'<details><summary>أرني الدليل وخيارات المعالجة</summary>'
      +c.evidenceRefs.map(function(r){
        return '<p class="muted">«'+esc(r.text)+'»</p>';}).join('')
      +'<p class="muted">'+esc(c.severityRule)+'</p>'
      +(c.missing.length?'<p class="muted">ما لا نعرفه: '
        +esc(c.missing.join('؛ '))+'</p>':'')
      +'<p class="muted">خيارات معالجة، والقرار لك: '
      +esc(c.options.join('؛ '))+'</p>'
      +'<p class="muted">'+esc(c.note)+'</p></details></div>';
  });
  return h;
}
function renderDecisions(){
  var el=$('#sec-decisions');
  var h=screenHead('','قراراتي وتجاربي',
    'قراراتك، وتجاربك الصغيرة، وما تعلمته منها.',false);
  h+='<button class="btn calm" id="dec-new">عندي قرار جديد — ساعدني أفكر</button>';
  var decTabs=[['decisions','القرارات'],['experiments','التجارب'],
    ['lessons','الدروس'],['goals','الأهداف'],['resources','الموارد'],
    ['scenarios','السيناريوهات']];
  h+='<div class="chips" role="tablist">'+decTabs.map(function(t){
    return '<button class="chip'+(decTab===t[0]?' active':'')
      +'" data-dectab="'+t[0]+'">'+t[1]+'</button>';}).join('')+'</div>';
  if(decTab==='decisions'){h+=waitingHTML();h+=decisionsListHTML();}
  else if(decTab==='experiments'){h+=experimentsHTML();}
  else if(decTab==='lessons'){h+=learningHTML();}
  else if(decTab==='goals'){h+=strategicHTML();}
  else if(decTab==='resources'){h+=resourcesHTML();}
  else if(decTab==='scenarios'){h+=scenariosHTML();}
  el.innerHTML=h;
  el.querySelectorAll('[data-dectab]').forEach(function(b){
    b.addEventListener('click',function(){decTab=b.dataset.dectab;render();});});
  bindDecisionActions(el);bindSignalActions(el);bindStrategic(el);bindScenarios(el);
  var dn=$('#dec-new');
  if(dn)dn.addEventListener('click',function(){
    show('now');homeMode='context';render();window.scrollTo(0,0);});
  var ea=$('#exp-add');
  if(ea)ea.addEventListener('click',function(){
    var title=$('#exp-title').value.trim();
    if(!title){toast('اكتب ما التجربة أولاً');return;}
    var r=orchestrateApply('experiment-start',function(st){
      return C.createExperiment(st,{title:title,
        hypothesis:$('#exp-hyp').value.trim(),
        expected:$('#exp-expected').value.trim(),
        metric:$('#exp-metric').value.trim(),
        duration:$('#exp-duration').value.trim()||'أسبوع',
        confidence:0.5});},title);
    if(!r.ok)return;
    save();toast('بدأت التجربة.');show('now');});
  el.querySelectorAll('[data-extend]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.extend;})[0];if(!x)return;
      var r=orchestrateApply('experiment-extend',function(st){
      var y=st.experiments.filter(function(e){return e.id===x.id;})[0];
      if(!y)return false;y.extendedAt=new Date().toISOString();return true;});
    if(!r.ok)return;
    save();
      toast('حسناً، أسبوع آخر. سأسألك بعده.');render();});});
  el.querySelectorAll('[data-outcome]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.exp;})[0];if(!x)return;
      var adjEl=$('#adj-'+x.id);
      var r=orchestrate('outcome.recorded',{kind:'experiment',sourceId:x.id,
        verdict:b.dataset.outcome,
        actual:$('#act-'+x.id).value,lesson:$('#les-'+x.id).value,
        adjustment:adjEl?adjEl.value:''});
      if(!r.ok)return;
      save();toast(b.dataset.outcome==='unresolved'
        ?'سجلتها: لم يتضح بعد. سأسألك بعد أسبوع آخر.'
        :'سجلت النتيجة. تعلمت منها.');render();});});
}

/* ---------- أشياء تحتاج كلمتك: جديد من Muse يشبه ما عندك ---------- */
var REC_KIND_AR={discovery:'اكتشاف',hypothesis:'فكرة لم تثبت',
  question:'سؤال من Muse',decision:'قرار مفتوح'};
function reconcileHTML(){
  var pending=C.pendingReconcile(state);
  if(!pending.length)return '';
  var h='<div class="sec-label" id="reconcile">أشياء تحتاج كلمتك</div>'
    +'<p class="muted">جاء جديد من Muse يشبه أشياء عندك من قبل. '
    +'لم أضفه ولم أغيّر شيئاً — أنت تقرر في كل واحد.</p>';
  pending.forEach(function(r){
    h+='<div class="card rec-card">'
      +'<div class="disc-type warn">'+esc(REC_KIND_AR[r.kind]||'شيء جديد')
      +' · يشبه ما عندك</div>'
      +'<p class="rec-line"><b>عندك من قبل:</b> '+esc(r.existingText)+'</p>'
      +'<p class="rec-line"><b>جاء جديد من Muse:</b> '
      +esc(r.incomingText)+'</p>'
      +((r.sharedWords&&r.sharedWords.length)
        ?'<p class="muted">يتشابهان في: '+esc(r.sharedWords.join('، '))+'</p>'
        :'')
      +'<button class="btn" data-rec-choice="same" data-rec-id="'
      +esc(r.id)+'">نفس الشيء</button>'
      +'<button class="btn" data-rec-choice="adds" data-rec-id="'
      +esc(r.id)+'">الجديد يكمّل القديم</button>'
      +'<button class="btn ghost" data-rec-choice="replaces" data-rec-id="'
      +esc(r.id)+'">الجديد يغيّر القديم</button>'
      +'<p class="muted">إذا غيّر الجديد القديم، يبقى القديم محفوظاً '
      +'في تاريخك ولا يظهر كحالي. لا يُحذف شيء أبداً.</p>'
      +'</div>';});
  return h;
}
function bindReconcile(root){
  root.querySelectorAll('[data-rec-choice]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('reconcile-resolve',function(st){
        return C.resolveReconcile(st,b.dataset.recId,b.dataset.recChoice);});
      var item=r.ok?r.value:null;
      if(!item)return;
      save();
      toast(item.choice==='same'
        ?'حسناً، هو نفسه. لم أضف شيئاً جديداً.'
        :item.choice==='adds'
          ?'أضفت الجديد، والقديم باقٍ كما هو.'
          :'أضفت الجديد، والقديم محفوظ في تاريخك.');
      render();});});
}

/* ---------- أدواتي: الكلام مع Muse، النسخة الاحتياطية، البدء من الصفر ---------- */
/* ---- v46 تقييم النظام لنفسه: في أدواتي فقط، بلا ازدحام
   في يومي. حالات مصممة معزولة، بلا درجة شاملة، ونقاط
   الضعف ظاهرة. لا تمس بياناته أبداً. ---- */
var validationResult=null;
function validationHTML(){
  var sum;try{sum=C.validationSummary(state);}catch(e){return '';}
  var h='<div class="sec-label">تقييم النظام لنفسه</div>'
    +'<div class="card"><h2>كيف أختبر نفسي بصدق؟</h2>'
    +'<p class="muted">'+esc(sum.scopeNote)+'</p>';
  sum.lines.forEach(function(l){
    h+='<p class="muted">'+esc(l)+'</p>';});
  if(sum.feedbackLines.length){
    h+='<p>تصحيحاتك لي:</p>';
    sum.feedbackLines.forEach(function(l){
      h+='<p class="muted">· '+esc(l)+'</p>';});
    h+='<p class="muted">'+esc(sum.feedbackNote)+'</p>';}
  if(sum.learningLines.length){
    h+='<p>جودة ما تعلمته من النتائج:</p>';
    sum.learningLines.forEach(function(l){
      h+='<p class="muted">· '+esc(l)+'</p>';});}
  if(sum.ruleHistoryLines.length){
    h+='<p>تاريخ تغيّر قواعدي:</p>';
    sum.ruleHistoryLines.forEach(function(l){
      h+='<p class="muted">· '+esc(l)+'</p>';});}
  h+='<button class="btn" id="val-run">قيّم قدراتي الآن '
    +'على حالات مصممة</button>'
    +'<div id="val-result">'
    +(validationResult?validationResultHTML():'')
    +'</div></div>';
  return h;
}
function validationResultHTML(){
  var ev=validationResult;if(!ev)return '';
  var h='<p class="muted">'+esc(ev.scopeNote)+'</p>'
    +'<p class="muted">'+esc(ev.falseNegativeNote)+'</p>';
  ev.capabilities.forEach(function(c){
    h+='<details><summary>'+esc(c.label)+': وجد الصحيح '
      +c.correctFound+'، لم يخترع الغائب '+c.correctAbsent
      +'، أظهر ما لا يجب '+c.falsePositives
      +'، فاته حقيقي '+c.falseNegatives
      +' من '+c.cases+' حالات مصممة</summary>'
      +'<p class="muted">نقطة ضعفي هنا: '+esc(c.weakness)+'</p>';
    c.failures.forEach(function(f){
      h+='<p class="muted">· '+esc(f.label)+' في حالة '
        +esc(f.kind)+': كان المتوقع '+esc(f.expected)
        +' ('+esc(f.detail)+')</p>';});
    h+='</details>';});
  h+='<p class="muted">لا درجة شاملة هنا عمداً: كل قدرة '
    +'وحدها، والعدد قياس حالات مصممة لا جودة حياتك '
    +'الحقيقية.</p>'
    +'<button class="btn ghost" id="val-baseline">'
    +'احفظ هذه النتيجة سجل قبول محمياً</button>';
  return h;
}
function bindValidation(el){
  var run=el.querySelector('#val-run');
  if(run)run.addEventListener('click',function(){
    var before=C.validationFingerprint(state);
    validationResult=C.evaluateCapabilities(
      {questions:QUESTIONS});
    var after=C.validationFingerprint(state);
    if(before!==after){
      toast('توقف التقييم: لمس بياناتك، وهذا ممنوع.');
      validationResult=null;return;}
    var box=el.querySelector('#val-result');
    if(box){box.innerHTML=validationResultHTML();
      bindValidation(el);}
    toast('قيّمت نفسي على حالات معزولة، وبياناتك لم تُمس.');});
  var base=el.querySelector('#val-baseline');
  if(base)base.addEventListener('click',function(){
    var r=orchestrateApply('validation-baseline',function(st){
      return C.acceptValidationBaseline(st,
        {questions:QUESTIONS});});
    if(!r.ok)return;
    save();toast('حفظت سجل القبول المحمي. أي تغيير قاعدة '
      +'يكسره سيُمنع.');render();});
}
function renderTools(){
  var el=$('#sec-tools');
  var bridgeSt=C.bridgeStatus(state),bkSt=bridgeSt.backup;
  var deepStatus=loadFailed?LOAD_FAILED_TEXT+' — لا أعرض حالة من ذاكرة غير مقروءة'
    :bridgeSt.lastSessionAt
    ?'آخر مرة تكلمت مع Muse: '+agoWord(bridgeSt.daysSinceSession)
    :(bridgeSt.pendingClaudeQuestions?'':'لم تتكلم مع Muse من هنا بعد');
  if(bridgeSt.pendingClaudeQuestions)
    deepStatus+=(deepStatus?' · ':'')
      +'أسئلة من Muse تنتظر جوابك: '+bridgeSt.pendingClaudeQuestions;
  var h=screenHead('','أدواتي',
    'الكلام مع Muse، وحفظ نسخة من بياناتك.',false);
  h+='<div class="sec-label" id="tools">الكلام مع Muse</div>';
  h+='<div class="card"><h2>أرسل ما جمعته إلى Muse</h2>'
    +'<p class="muted">Muse ينظر بعمق في كلامك ويربط أشياء قد لا تراها. '
    +'بياناتك لا تخرج من هاتفك إلا إذا نسختها أنت وأرسلتها.</p>'
    +'<div class="bridge-state"><span class="dot '+(loadFailed?'warn':'green')+'"></span>'
    +'<span id="deep-status">'+esc(deepStatus||'الحزمة تُجهز من بياناتك عند النسخ')+'</span></div>'
    +'<p class="muted">ما سترسله:</p>'
    +(loadFailed?'<p class="muted">'+LOAD_FAILED_TEXT+' — لن أجهز حزمة من ذاكرة غير مقروءة.</p>'
      :C.sessionLayers(state).lines.map(function(l){
        return '<p class="muted">'+esc(l)+'</p>';}).join(''))
    +'<div class="stepper">'
    +'<div class="st"><span class="n">١</span>انسخ النص</div>'
    +'<div class="st"><span class="n">٢</span>الصقه عند Muse</div>'
    +'<div class="st"><span class="n">٣</span>الصق رده هنا</div>'
    +'</div>'
    +'<button class="btn" id="deep-copy">١ — انسخ النص الذي سترسله</button>'
    +'<label>٣ — الصق رد Muse هنا</label>'
    +'<textarea id="deep-paste" placeholder="الصق رد Muse هنا كما هو…"></textarea>'
    +'<button class="btn" id="deep-paste-btn">أرني ما سيدخل قبل أن يدخل</button>'
    +'<div id="deep-preview"></div>'
    +'<details><summary>أفضّل إرسال ملف</summary>'
    +'<button class="btn ghost" id="deep-export">نزّل ملفاً ترسله إلى Muse</button>'
    +'<button class="btn ghost" id="deep-import">أدخل رد Muse من ملف</button>'
    +'</details></div>';
  h+=reconcileHTML();
  h+=validationHTML();
  h+='<div class="sec-label">نسخة من بياناتك</div>';
  h+='<div class="card"><h2>نسخة احتياطية من بياناتي</h2>'
    +'<p class="muted" id="bk-status">'
    +(loadFailed?LOAD_FAILED_TEXT+' — لا أعرف آخر نسخة من ذاكرة غير مقروءة'
      :bkSt.lastBackupAt?'آخر نسخة حفظتها: '+agoWord(bkSt.daysSinceBackup)
      :'لم تحفظ نسخة بعد')+'</p>'
    +(bkSt.due?'<p class="muted" id="bk-warn" style="color:var(--warn)">'
      +esc(bkSt.reason)+'</p>':'')
    +'<p class="muted">بياناتك في هذا الهاتف فقط. احفظ نسخة عندك حتى لا تضيع '
    +'إذا ضاع الهاتف.</p>'
    +'<label>كلمة سر النسخة المقفلة</label>'
    +'<input type="password" id="bk-pass" placeholder="اختر كلمة سر واحفظها">'
    +'<button class="btn" id="bk-enc">نزّل نسخة مقفلة بكلمة سر</button>'
    +'<button class="btn ghost" id="bk-plain">نزّل نسخة عادية</button>'
    +'<button class="btn ghost" id="bk-readable">نزّل نسخة مقروءة تعيش طويلاً</button>'
    +'<p class="muted">النسخة المقروءة ملف نصي عادي تقرأه بأي جهاز '
    +'بلا التطبيق، حتى بعد سنوات. هي للقراءة والحفظ، والنسخة '
    +'العادية هي التي ترجع إلى التطبيق.</p>'
    +'<button class="btn ghost" id="bk-import">استرجع نسخة حفظتها من قبل</button></div>';
  h+='<div class="sec-label">إدارة بياناتك</div>'
    +'<div class="set-group">'
    +'<button class="set-row" id="set-memory"><span class="grow">ذاكرتي'
    +'<span class="sub">كل ما قلته، مرتباً وقابلاً للبحث</span></span>'
    +'<span class="chev">'+ICON.chev+'</span></button>'
    +'<button class="set-row" id="set-disc"><span class="grow">اكتشافاتي'
    +'<span class="sub">فرص وتناقضات وجودة الاكتشافات</span></span>'
    +'<span class="chev">'+ICON.chev+'</span></button>'
    +'<div class="set-row"><span class="grow">مكان بياناتك'
    +'<span class="sub">على هذا الهاتف فقط، ولا تخرج إلا بنسخك أنت</span></span></div>'
    +'<div class="set-row"><span class="grow">نسخة التطبيق'
    +'<span class="sub" dir="ltr">'+esc(C.APP_VERSION)+'</span></span></div></div>';
  h+='<div class="sec-label">البدء من الصفر</div>';
  h+='<div class="card"><h2>امحُ كل شيء وابدأ من جديد</h2>'
    +'<p class="muted">هذا يمحو كل ما قلته لي من هذا الهاتف. لا رجعة بعده.</p>'
    +'<button class="btn danger" id="reset-all">امحُ كل شيء</button></div>';
  el.innerHTML=h;
  var sm=$('#set-memory');if(sm)sm.addEventListener('click',function(){show('memory');});
  var sd=$('#set-disc');if(sd)sd.addEventListener('click',function(){show('discoveries');});
  bindTools(el);bindReconcile(el);bindValidation(el);
}
function showImportUndo(snapshot){
  var bar=document.getElementById('undo-bar');
  if(!bar)return;
  bar.innerHTML='<span class="grow">دخل رد Muse. '
    +'إذا لم يعجبك، ارجع كما كنت.</span>'
    +'<button type="button" id="undo-import">تراجع</button>'
    +'<button type="button" id="undo-close" aria-label="إغلاق">×</button>';
  bar.hidden=false;
  document.getElementById('undo-close').addEventListener('click',
    function(){bar.hidden=true;bar.innerHTML='';});
  document.getElementById('undo-import').addEventListener('click',
    function(){
      snapshotBeforeReplace('before-undo-import').then(function(){
        var r=orchestrateApply('undo-import',function(st){
          return C.restoreImportUndo(st,snapshot);});
        if(!r.ok||!r.value){toast('تعذر التراجع.');return;}
        bar.hidden=true;bar.innerHTML='';
        save();toast('رجعت ذاكرتك كما كانت قبل الإدخال.');
        render();},function(){
        toast('تعذر حفظ لقطة أمان، فلم أتراجع. ذاكرتك كما هي.');});});
}
function bindTools(el){
  /* refresh the bridge/backup status lines in place after marking,
     without re-rendering (a pasted reply must not be wiped) */
  function refreshBridgeLines(){
    var b2=C.bridgeStatus(state);
    var ds=$('#deep-status');
    if(ds){var t=b2.lastSessionAt
        ?'آخر مرة تكلمت مع Muse: '+agoWord(b2.daysSinceSession)
        :(b2.pendingClaudeQuestions?'':'لم تبدأ كلام مع Muse بعد');
      if(b2.pendingClaudeQuestions)
        t+=(t?' · ':'')+'أسئلة من Muse تنتظر جوابك: '
          +b2.pendingClaudeQuestions;
      ds.textContent=t;}
    var bs=$('#bk-status');
    if(bs)bs.textContent=b2.backup.lastBackupAt
      ?'آخر نسخة حفظتها: '+agoWord(b2.backup.daysSinceBackup)
       :'لم تحفظ نسخة بعد';
    var bw=$('#bk-warn');
    if(bw&&!b2.backup.due)bw.remove();}
  var pendingImport=null;
  function doImport(obj,errMsg){
    if(!obj){toast(errMsg);return;}
    var v=C.validateImport(obj);
    if(!v.ok){toast('لا أستطيع إدخال هذا الرد: '+v.errors.join('؛ '));return;}
    if(!v.counts.discoveries&&!v.counts.questions&&!v.counts.hypotheses&&!v.counts.decisions){
      toast('هذا الرد فارغ، لا اكتشاف ولا سؤال فيه.');return;}
    /* v50 معاينة دقيقة: تجربة جافة على نسخة، ترى ما سيدخل فعلاً
       بالعناوين، وما هو مكرر، وما سينتظر كلمتك — قبل أي تغيير */
    pendingImport=obj;
    var pv=document.getElementById('deep-preview');
    if(pv){
      var pr=C.importPreview(state,obj);
      function titleList(label,list,total){
        if(!list.length)return '';
        return '<p class="muted">'+label+'</p><ul class="preview-list">'
          +list.map(function(t){return '<li>'+esc(t)+'</li>';}).join('')
          +(total>list.length?'<li>و'+(total-list.length)+' أخرى…</li>':'')
          +'</ul>';}
      var nothingNew=!pr.totalNew&&!pr.added.reconcile;
      pv.innerHTML='<div class="preview-box"><div class="step-label green">انظر أولاً — لم يتغير شيء بعد</div>'
        +pr.lines.map(function(l){return '<p>'+esc(l)+'</p>';}).join('')
        +titleList('الاكتشافات:',pr.titles.discoveries,pr.added.discoveries)
        +titleList('الأسئلة:',pr.titles.questions,pr.added.questions)
        +titleList('أفكار لم تثبت:',pr.titles.hypotheses,pr.added.hypotheses)
        +titleList('قرارات مفتوحة:',pr.titles.decisions,pr.added.decisions)
        +titleList('ينتظر كلمتك:',pr.titles.waiting,pr.added.reconcile)
        +(nothingNew
          ?'<div class="btn-row"><button class="btn ghost" id="deep-cancel">إغلاق</button></div>'
          :'<div class="btn-row"><button class="btn" id="deep-confirm">أدخله</button>'
            +'<button class="btn ghost" id="deep-cancel">إلغاء</button></div>')
        +'</div>';
      pv.scrollIntoView({behavior:'smooth',block:'center'});
      var confirmBtn=document.getElementById('deep-confirm');
      if(confirmBtn)confirmBtn.addEventListener('click',function(){
        var o=pendingImport;pendingImport=null;pv.innerHTML='';
        if(o)applyImportNow(o);});
      document.getElementById('deep-cancel').addEventListener('click',function(){
        pendingImport=null;pv.innerHTML='';
        toast('ألغيت الإدخال. ذاكرتك كما هي.');});
      return;
    }
    applyImportNow(obj);
  }
  function applyImportNow(obj){
    var undoSnap=C.importUndoSnapshot(state);
    var r=orchestrateApply('import',function(st){
      var a=C.applyImport(st,obj);
      if(a.discoveries+a.questions+a.hypotheses+a.decisions
          +(a.reconcile||0)>0)
        C.markBackup(st,'import');
      return a;});
    if(!r.ok)return;
    var added=r.value;
    save();impqDismissed=false;
    var msg='دخلت '+added.discoveries+' اكتشافات و'+added.questions+' أسئلة'
      +(added.decisions?' و'+added.decisions+' قرارات مفتوحة تختار فيها أنت':'')+' من Muse.';
    if(added.duplicates)msg+=' تجاهلت '+added.duplicates+' مكررة.';
    if(added.reconcile)
      msg+=' و'+added.reconcile+' أشياء تشبه ما عندك تحتاج كلمتك — '
        +'لم أضفها بعد، انظر تحت «أشياء تحتاج كلمتك».';
    toast(msg);
    if(added.discoveries+added.questions+added.hypotheses
        +added.decisions+(added.reconcile||0)>0)
      showImportUndo(undoSnap);
    if(added.reconcile){show('tools');
      var rc=document.getElementById('reconcile');
      if(rc)rc.scrollIntoView({behavior:'smooth'});}
    else show(added.discoveries?'discoveries':'now');}
  $('#deep-copy').addEventListener('click',function(){
    copyText(JSON.stringify(C.exportPackage(state,QUESTIONS),null,2),
      'نسخت نص الجلسة. الصقه الآن عند Muse.',
      function(){var r=orchestrateApply('mark-session',function(st){C.markBackup(st,'session');return true;});if(r.ok)save();refreshBridgeLines();});});
  $('#deep-paste-btn').addEventListener('click',function(){
    var txt=$('#deep-paste').value.trim();
    if(!txt){toast('الصق رد Muse أولاً.');return;}
    doImport(C.parseImportText(txt),
      'لم أجد رد Muse في هذا النص. انسخ رده كاملاً كما هو.');});
  $('#deep-export').addEventListener('click',function(){
    download('plis-deep-session.json',JSON.stringify(C.exportPackage(state,QUESTIONS),null,2));
    var r=orchestrateApply('mark-session',function(st){C.markBackup(st,'session');return true;});if(r.ok)save();refreshBridgeLines();
    toast('نزّل الملف. أرسله الآن إلى Muse.');});
  $('#deep-import').addEventListener('click',function(){
    pickFile(function(text){
      doImport(C.parseImportText(text),'هذا الملف غير صالح.');});});
  $('#bk-plain').addEventListener('click',function(){
    download('plis-backup.json',JSON.stringify(
      {kind:'plis-backup',version:1,exportedAt:new Date().toISOString(),state:state},null,2));
    var r=orchestrateApply('mark-backup',function(st){C.markBackup(st,'backup');return true;});if(r.ok)save();refreshBridgeLines();
    toast('نزّلت النسخة. احفظها عندك.');});
  $('#bk-readable').addEventListener('click',function(){
    var a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(
      [C.readableArchive(state)],{type:'text/plain;charset=utf-8'}));
    a.download='ذاكرتي-نسخة-مقروءة.txt';a.click();
    var r=orchestrateApply('mark-backup',function(st){C.markBackup(st,'backup');return true;});if(r.ok)save();refreshBridgeLines();
    toast('نزّلت النسخة المقروءة. احفظها عندك.');});
  $('#bk-enc').addEventListener('click',function(){
    var pass=$('#bk-pass').value;
    if(!pass||pass.length<6){toast('كلمة السر: 6 أحرف على الأقل.');return;}
    encryptBackup(pass).then(function(env){
      download('plis-backup-encrypted.json',JSON.stringify(env,null,2));
      var r=orchestrateApply('mark-backup',function(st){C.markBackup(st,'backup');return true;});if(r.ok)save();refreshBridgeLines();
      toast('نزّلت النسخة المقفلة. لا تنسَ كلمة السر.');})
    .catch(function(e){toast('فشل: '+e.message);});});
  $('#bk-import').addEventListener('click',function(){
    pickFile(function(text){
      var obj;try{obj=JSON.parse(text);}catch(e){toast('هذا الملف غير صالح.');return;}
      if(obj.kind==='plis-backup'&&obj.state){
        if(obj.version!==undefined&&obj.version>1){
          toast('هذه النسخة من إصدار أحدث لا أفهمه. لم ألمس بياناتك.');return;}
        var vchk=C.validateStateShape(obj.state);
        if(!vchk.ok){
          toast('هذا الملف تالف أو ليس نسخة صالحة: '
            +vchk.errors.join('؛ ')+'. لم ألمس بياناتك.');return;}
        appDialog({message:'أستبدل بياناتك الحالية بهذه النسخة؟'})
        .then(function(ans){
        if(!ans){dialogCancelled();return;}
        snapshotBeforeReplace('before-restore').then(function(){
          var next=C.normalizeState(Object.assign(C.emptyState(),obj.state));
          var r=orchestrateApply('restore-backup',function(st){
            return replaceStateContents(st,next);});
          if(!r.ok)return;
          loadFailed=false;staleTab=false;
          save();toast('رجعت بياناتك.');show('now');},function(){
          toast('تعذر حفظ لقطة أمان، فلم أستبدل شيئاً.');});
        });
      }else if(obj.kind==='plis-backup-encrypted'){
        appDialog({message:'كلمة سر هذه النسخة:',
          input:{type:'password'}}).then(function(ans){
        var pass=ans?ans.value:null;
        if(!pass){dialogCancelled();return;}
        decryptBackup(obj,pass).then(function(restored){
          var vchk2=C.validateStateShape(restored);
          if(!vchk2.ok){
            toast('النسخة المقفلة تالفة الشكل. لم ألمس بياناتك.');return;}
          appDialog({message:'أستبدل بياناتك الحالية بهذه النسخة؟'})
          .then(function(ans2){
          if(!ans2){dialogCancelled();return;}
          snapshotBeforeReplace('before-restore-encrypted')
            .then(function(){
              var next=C.normalizeState(
                Object.assign(C.emptyState(),restored));
              var r=orchestrateApply('restore-backup',function(st){
                return replaceStateContents(st,next);});
              if(!r.ok)return;
              loadFailed=false;staleTab=false;
              save();toast('رجعت بياناتك.');show('now');},function(){
              toast('تعذر حفظ لقطة أمان، فلم أستبدل شيئاً.');});
          });})
        .catch(function(){toast('كلمة السر خاطئة، أو الملف تالف.');});
        });
      }else toast('هذا ليس ملف نسخة من هذا التطبيق.');});});
  $('#reset-all').addEventListener('click',function(){
    appDialog({message:'أمحو كل شيء نهائياً؟ لا رجعة.',
      actions:[{id:'confirm',label:'امحُ كل شيء',danger:true}]})
    .then(function(ans){
    if(!ans){dialogCancelled();return {cancelled:true};}
    return appDialog({message:'متأكد تماماً؟ كل ما قلته لي سيُمحى.',
      actions:[{id:'confirm',label:'امحُ كل شيء',danger:true}]});
    }).then(function(ans){
    if(ans&&ans.cancelled)return;
    if(!ans){dialogCancelled();return;}
    snapshotBeforeReplace('before-reset').then(function(){
      var r=orchestrateApply('reset-all',function(st){
        return replaceStateContents(st,C.emptyState());});
      if(!r.ok)return;
      loadFailed=false;staleTab=false;
      save();toast('بدأنا من الصفر.');show('now');},function(){
      toast('تعذر حفظ لقطة أمان، فلم أمحُ شيئاً.');});
    });});
}

function renderMemory(){
  var el=$('#sec-memory');
  if(memDetail){
    var found=state.evidence.filter(function(e){return e.id===memDetail;})[0];
    if(found){
      el.innerHTML=memDetailHTML(found);
      bindMemItemActions(el);
      var bk=$('#mem-back');
      if(bk)bk.addEventListener('click',function(){memDetail=null;render();});
      return;
    }
    memDetail=null;
  }
  var answered=Object.keys(state.answers).length;
  var h=screenHead('','ذاكرتي','كل ما قلته لي، مرتباً ومحفوظاً في هاتفك.',false);
  h+='<p class="muted">محفوظ في هاتفك فقط. أجبت عن '+answered+' سؤالاً حتى الآن. '
    +'البحث فوري، والخريطة عند الطلب في الأسفل.</p>'
    +'<div class="search-wrap'+(memSearch?' has-clear':'')+'">'+ICON.search
    +'<input type="text" id="mem-search" placeholder="ابحث في ذاكرتك…" value="'+esc(memSearch)+'">'
    +(memSearch?'<button class="search-clear" id="mem-search-clear" aria-label="امسح البحث">'
      +ICON.x+'</button>':'')
    +'</div>';
  function typeN(t){return state.evidence.filter(function(e){
    return e.status!=='deleted'&&e.status!=='superseded'&&e.type===t;}).length;}
  var hypN=Object.keys(state.hypotheses||{}).filter(function(id){
    return state.hypotheses[id].text&&!state.hypotheses[id].supersededBy;}).length;
  h+='<div class="metric-grid">'
    +'<button class="metric bl" data-metric-mfilter="personal"><span class="num">'+typeN('personal')+'</span><span class="lbl">شخصية</span></button>'
    +'<button class="metric cy" data-metric-mfilter="event"><span class="num">'+typeN('event')+'</span><span class="lbl">أحداث</span></button>'
    +'<button class="metric vi" data-metric-mfilter="decision"><span class="num">'+typeN('decision')+'</span><span class="lbl">قرارات</span></button>'
    +'<button class="metric em" data-metric-mfilter="experiment"><span class="num">'+state.experiments.length+'</span><span class="lbl">تجارب</span></button>'
    +'<button class="metric am" data-metric-mfilter="knowledge"><span class="num">'+typeN('knowledge')+'</span><span class="lbl">معرفة</span></button>'
    +'<button class="metric rd" data-metric-mfilter="hypothesis"><span class="num">'+hypN+'</span><span class="lbl">لم تثبت بعد</span></button></div>';
  var filters=[['all','الكل'],['personal','معلومات شخصية'],['event','أحداث'],
    ['goal','أهداف'],['decision','قرارات'],['experiment','تجارب'],
    ['knowledge','معرفة'],['hypothesis','أفكار لم تثبت']];
  h+='<div class="chips">'+filters.map(function(f){
    return '<button class="chip'+(memFilter===f[0]?' active':'')
      +'" data-mfilter="'+f[0]+'">'+f[1]+'</button>';}).join('')+'</div>';

  var mprops2=mergeProposals();
  if(mprops2.length&&!memSearch){
    h+='<div class="sec-label" id="merge-proposals">قد تكون عن الشيء نفسه</div>';
    mprops2.slice(0,5).forEach(function(p){h+=mergeCardHTML(p);});
    if(mprops2.length>5)
      h+='<p class="muted">وهناك '+(mprops2.length-5)+' اقتراحات أخرى بعد هذه.</p>';
  }
  var ents=C.activeEntities?C.activeEntities(state):[];
  if(ents.length&&!memSearch){
    h+='<div class="sec-label">أشياء جمعتها أنت في شيء واحد</div>';
    ents.forEach(function(ent){
      var live=(ent.evidenceIds||[]).filter(function(id){
        return state.evidence.some(function(e){
          return e.id===id&&e.status!=='deleted';});}).length;
      h+='<div class="disc-card"><div class="disc-type">'
        +esc(C.ENTITY_TYPE_AR[ent.type]||'موضوع')+'</div>'
        +'<p class="disc-desc" style="-webkit-line-clamp:unset">'+esc(ent.name)+'</p>'
        +((ent.aliases||[]).length
          ?'<div class="meta-row"><span>قلته أيضاً: '
            +esc(ent.aliases.join('؛ '))+'</span></div>':'')
        +'<div class="meta-row"><span>'+live+' معلومة مرتبطة</span></div>'
        +'<button class="btn ghost small" data-unmerge="'+esc(ent.id)+'">ارجع عن آخر جمع</button>'
        +'</div>';});
  }

  if(memFilter==='hypothesis'){
    var hyps=Object.keys(state.hypotheses).filter(function(id){return state.hypotheses[id].text&&!state.hypotheses[id].supersededBy;});
    var hq=memSearch?hyps.filter(function(id){
      return state.hypotheses[id].text.indexOf(memSearch)>=0;}):hyps;
    if(!hq.length)h+='<div class="card"><div class="empty">'
      +(memSearch?'لا نتائج بحث.':'لا أفكار قيد التجربة بعد.')+'</div></div>';
    hq.forEach(function(id){
      var hyp=state.hypotheses[id];
      h+='<div class="disc-card"><div class="disc-type warn">فكرة لم تثبت · ليست حقيقة</div>'
        +'<p class="disc-desc" style="-webkit-line-clamp:unset">'+esc(hyp.text)+'</p>'
        +'<div class="meta-row">'
        +(hyp.date?'<span>'+fmtDate(hyp.date)+'</span>':'')
        +'<span>'+(hyp.source==='imported'?'من كلام مع Muse':'من كلامك')+'</span>'
        +'<span class="status-pill">'+esc(hyp.supportLabel||'يحتاج إلى تحقق')+'</span>'
        +'</div></div>';});
  }else{
    var items=state.evidence.filter(function(e){return e.status!=='deleted'&&e.status!=='superseded';})
      .filter(memMatchesFilter)
      .filter(function(e){return !memSearch||(e.title+' '+e.body).indexOf(memSearch)>=0;})
      .slice().reverse();
    if(memFilter==='experiment'&&state.experiments.length&&!memSearch){
      state.experiments.slice().reverse().forEach(function(x){h+=experimentHTML(x);});
    }
    if(items.length)
      h+='<p class="muted">'+items.length+' معلومة'
        +(memSearch?' تطابق «'+esc(memSearch)+'»':'')+'، الأحدث أولاً.</p>';
    if(!items.length&&!(memFilter==='experiment'&&state.experiments.length)){
      h+='<div class="card"><div class="empty">'
        +(memSearch?'لا نتائج بحث عن «'+esc(memSearch)+'».'
          :'لا شيء هنا بعد.<br>كل ما تقوله لي سيظهر هنا مرتباً.')
        +'</div>'
        +(memSearch?'<button class="btn" id="mem-write-now">اكتبها الآن</button>':'')
        +'</div>';
    }
    var lastGroup='';
    items.forEach(function(e){
      var days=Math.max(0,Math.floor((Date.now()
        -new Date(e.recordedAt||e.date).getTime())/86400000));
      var grp=days===0?'اليوم':days===1?'أمس':days<7?'هذا الأسبوع':'قبل ذلك';
      if(grp!==lastGroup){h+='<div class="group-label">'+grp+'</div>';lastGroup=grp;}
      h+='<button class="list-item" data-mem-open="'+esc(e.id)+'"><span class="grow">'
        +'<span class="t">'+esc(e.title)+'</span><br>'
        +'<span class="b">'+esc(e.body)+'</span><br>'
        +'<span class="b">'+esc(typeLabel(e.type))+' · '+fmtDate(e.date)
        +' · '+esc(sourceLabel(e))+'</span></span>'
        +'<span class="chev">'+ICON.chev+'</span></button>';});
  }

  if(!memSearch)h+=understandingHTML()+personalModelHTML();
  h+='<div class="sec-label">خريطة علاقاتي</div>'
    +'<p class="muted">ترى هنا كيف ترتبط الأشياء في حياتك ببعضها. '
    +'اضغط أي شيء لترى ما يرتبط به، أو اختر شيئين لترى الطريق بينهما.</p>'
    +'<div class="card">'+graphHTML()+'</div>';
  el.innerHTML=h;

  el.querySelectorAll('[data-mfilter]').forEach(function(b){
    b.addEventListener('click',function(){memFilter=b.dataset.mfilter;render();});});
  el.querySelectorAll('[data-metric-mfilter]').forEach(function(b){
    b.addEventListener('click',function(){memFilter=b.dataset.metricMfilter;render();});});
  el.querySelectorAll('[data-mem-open]').forEach(function(b){
    b.addEventListener('click',function(){
      memDetail=b.dataset.memOpen;render();window.scrollTo(0,0);});});
  el.querySelectorAll('[data-graph-zoom]').forEach(function(b){
    b.addEventListener('click',function(){
      var a=b.dataset.graphZoom;
      if(a==='in')graphZoom=Math.min(3,graphZoom*1.3);
      else if(a==='out')graphZoom=Math.max(1,graphZoom/1.3);
      else if(a==='left'){graphPanX=(graphPanX+40)%160;graphPanY=(graphPanY+25)%120;}
      else{graphZoom=1;graphPanX=0;graphPanY=0;}
      render();});});
  el.querySelectorAll('[data-node]').forEach(function(c){
    c.addEventListener('click',function(){selectedNode=c.dataset.node;
      selectedGraphId='node:'+selectedNode;render();});});
  el.querySelectorAll('[data-graph-jump]').forEach(function(b){
    b.addEventListener('click',function(){
      selectedGraphId=b.dataset.graphJump;
      if(selectedGraphId.indexOf('node:')===0)
        selectedNode=selectedGraphId.slice(5);
      graphPathResult=null;render();
      var t=document.getElementById('graph-explore');
      if(t)t.scrollIntoView({block:'start'});});});
  var gsel=$('#graph-explore-select');
  if(gsel)gsel.addEventListener('change',function(){
    selectedGraphId=this.value;
    if(selectedGraphId.indexOf('node:')===0)
      selectedNode=selectedGraphId.slice(5);
    render();});
  var pf=$('#path-from'),pt=$('#path-to'),pb=$('#path-btn');
  if(pf)pf.addEventListener('change',function(){graphFrom=this.value;});
  if(pt)pt.addEventListener('change',function(){graphTo=this.value;});
  if(pb)pb.addEventListener('click',function(){
    if(pf)graphFrom=pf.value;if(pt)graphTo=pt.value;
    graphPathResult=C.graphPath(state,graphFrom,graphTo);render();});
  el.querySelectorAll('[data-link-yes]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('link-confirm',function(st){
        return C.confirmLinkProposal(st,b.dataset.linkYes);});
      var link=r.ok?r.value:null;
      if(r.ok)save();graphPathResult=null;
      toast(link?'ثبّتُ العلاقة بكلمتك. صارت جزءاً من خريطة علاقاتك.'
        :'لم أستطع تثبيت العلاقة، لم يتغير شيء.');
      render();});});
  el.querySelectorAll('[data-link-no]').forEach(function(b){
    b.addEventListener('click',function(){
      var r=orchestrateApply('link-reject',function(st){
        C.rejectLinkProposal(st,b.dataset.linkNo);return true;});
      if(!r.ok)return;
      save();
      toast('حسناً، لا علاقة. لن أقترح هذين مجدداً.');render();});});
  $('#mem-search').addEventListener('input',function(){memSearch=this.value;
    var pos=this.selectionStart;render();
    var inp=$('#mem-search');inp.focus();inp.setSelectionRange(pos,pos);});
  var msc=$('#mem-search-clear');
  if(msc)msc.addEventListener('click',function(){memSearch='';render();
    var inp=$('#mem-search');if(inp)inp.focus();});
  var mwn=$('#mem-write-now');
  if(mwn)mwn.addEventListener('click',function(){
    var ta=document.getElementById('composer-text');
    if(ta){ta.value=memSearch;ta.focus();}});
  bindMemItemActions(el);
  bindMergeActions(el);
  el.querySelectorAll('[data-unmerge]').forEach(function(b){
    b.addEventListener('click',function(){
      appDialog({message:'أارجع عن آخر جمع لهذا الشيء؟ معلوماتك تبقى كلها.'})
      .then(function(ans){
      if(!ans){dialogCancelled();return;}
      var r=orchestrateApply('merge-undo',function(st){
        C.undoMerge(st,b.dataset.unmerge);return true;});
      if(!r.ok)return;
      save();
      toast('رجعت عن الجمع، ولم يُحذف شيء.');render();});});});
  bindExperimentOutcomes(el);

}
function bindMemItemActions(root){
  root.querySelectorAll('[data-delete]').forEach(function(b){
    b.addEventListener('click',function(){
      appDialog({message:'أحذف هذا؟ الأفكار المعتمدة عليه سأراجعها فوراً.',
        actions:[{id:'confirm',label:'تم',danger:true}]})
      .then(function(ans){
      if(!ans){dialogCancelled();return;}
      var r=orchestrate('info.deleted',{id:b.dataset.delete});
      if(!r.ok)return;
      memDetail=null;save();toast('حذفته، وراجعت ما اعتمد عليه.');render();});});});
  root.querySelectorAll('[data-correct]').forEach(function(b){
    b.addEventListener('click',function(){
      var e=state.evidence.filter(function(x){return x.id===b.dataset.correct;})[0];if(!e)return;
      appDialog({message:'اكتب الجديد. القديم يبقى محفوظاً عندي:',
        input:{multiline:true,value:e.body}}).then(function(ans){
      var txt=ans?ans.value:null;
      if(txt===null||!txt.trim()){dialogCancelled();return;}
      return appDialog({message:'هل هذا تصحيح لمعلومة كانت خاطئة؟',
        actions:[{id:'correction',label:'تصحيح'},
          {id:'change',label:'تغيّر حقيقي في حياتك',ghost:true}]})
      .then(function(ans2){
        if(!ans2){dialogCancelled();return;}
        var r=orchestrate('info.updated',{id:e.id,body:txt,
          opts:{kind:ans2.action==='correction'
            ?'correction':'change'}});
        if(!r.ok)return;
        save();toast('حفظته، والقديم محفوظ، وراجعت ما اعتمد عليه.');
        render();});
      });});});
}
function bindExperimentOutcomes(root){
  root.querySelectorAll('[data-extend]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.extend;})[0];if(!x)return;
      var r=orchestrateApply('experiment-extend',function(st){
        var y=st.experiments.filter(function(e){return e.id===x.id;})[0];
        if(!y)return false;y.extendedAt=new Date().toISOString();return true;});
      if(!r.ok)return;
      save();toast('حسناً، أسبوع آخر. سأسألك بعده.');render();});});
  root.querySelectorAll('[data-outcome]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.exp;})[0];if(!x)return;
      /* v36 audit: this legacy path used to write the outcome and
         evidence directly, bypassing the outcome ledger. It now
         uses the same outcome.recorded pipeline event as the
         decisions section. */
      var adjEl=$('#adj-'+x.id);
      var r=orchestrate('outcome.recorded',{kind:'experiment',
        sourceId:x.id,verdict:b.dataset.outcome,
        actual:$('#act-'+x.id).value,lesson:$('#les-'+x.id).value,
        adjustment:adjEl?adjEl.value:''});
      if(!r.ok)return;
      save();toast('سجلت النتيجة. العين تعلمت.');render();});});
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


/* ---------- حقل الإضافة الثابت ---------- */
document.querySelectorAll('.ctype').forEach(function(b){
  b.addEventListener('click',function(){
    composerType=b.dataset.ctype;
    document.querySelectorAll('.ctype').forEach(function(x){
      x.classList.toggle('active',x===b);});
    var ta=document.getElementById('composer-text');if(ta)ta.focus();});});
(function(){
  var send=document.getElementById('composer-send');
  var ta=document.getElementById('composer-text');
  var plus=document.getElementById('composer-plus');
  var types=document.getElementById('composer-types');
  if(!send||!ta)return;
  /* النوع اختياري ومطوي: الالتقاط أولاً، التصنيف لاحقاً أو أبداً */
  var closeTypes=function(){
    if(types)types.hidden=true;
    if(plus)plus.setAttribute('aria-expanded','false');};
  if(plus&&types)plus.addEventListener('click',function(){
    var open=types.hidden;
    types.hidden=!open;
    plus.setAttribute('aria-expanded',open?'true':'false');
    if(open)ta.focus();});
  var typesClose=document.getElementById('composer-types-close');
  if(typesClose)typesClose.addEventListener('click',function(){
    closeTypes();ta.focus();});
  document.addEventListener('click',function(ev){
    if(types&&!types.hidden&&!ev.target.closest('#composer'))closeTypes();});
  document.addEventListener('keydown',function(ev){
    if(ev.key==='Escape')closeTypes();});
  ta.addEventListener('input',function(){
    ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,110)+'px';});
  send.addEventListener('click',function(){
    var txt=ta.value.trim();
    if(!txt){toast('اكتب شيئاً أولاً');ta.focus();return;}
    saveCapture(composerType,txt);
    /* v34: كل التقاط يبدأ من «كما هي» من جديد */
    composerType='';
    document.querySelectorAll('.ctype').forEach(function(x){
      x.classList.toggle('active',x.dataset.ctype==='');});
    ta.value='';ta.style.height='auto';
    if(types)types.hidden=true;
    if(plus)plus.setAttribute('aria-expanded','false');
    render();});
  /* composer فوق لوحة المفاتيح بلا فراغ مضاعف */
  if(window.visualViewport){
    var comp=document.getElementById('composer');
    var fit=function(){
      var kb=Math.max(0,window.innerHeight
        -window.visualViewport.height-window.visualViewport.offsetTop);
      comp.style.bottom=kb>40?(kb+8)+'px':'';
    };
    window.visualViewport.addEventListener('resize',fit);
    window.visualViewport.addEventListener('scroll',fit);
  }
})();

/* ---------- boot ---------- */
load().then(function(boot){
  if(boot&&boot.status==='failed'){
    render();
    toast('لم أستطع قراءة ذاكرتك المحفوظة، فلم أكتب فوقها '
      +'شيئاً ولم أمحها. استرجع نسخة احتياطية من أدواتي.');
    return;}
  var r=orchestrate('reanalyze',{});
  if(r.ok)save();
  render();
  try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();}catch(e){}});
if('serviceWorker' in navigator){
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js').catch(function(){});});
}
})();
