/* Personal Life Intelligence System v1 — app layer.
   Data lives only in this phone's IndexedDB. Starts empty. */
(function(){
'use strict';
var C=window.PLISCore, QUESTIONS=window.QUESTIONS||[];
var state=C.emptyState();
var currentSec='now', memFilter='all', memSearch='', selectedNode=null;

/* ---------- IndexedDB ---------- */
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
  clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('show');},2800);}
function fmtDate(iso){try{return new Date(iso).toLocaleString('ar-MA',{dateStyle:'medium',timeStyle:'short'});}catch(e){return iso;}}
var SRC_AR={user:'قلته أنت',imported:'مستورد',inferred:'مستنتج',hypothesis:'فرضية',system:'النظام'};
var TYPE_AR={personal:'شخصي',event:'حدث',decision:'قرار',experiment:'تجربة',knowledge:'معرفة',hypothesis:'فرضية'};
function download(name,text){var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);},4000);}
function pickFile(cb){var i=document.createElement('input');i.type='file';i.accept='.json,application/json';
  i.onchange=function(){var f=i.files[0];if(!f)return;f.text().then(cb);};i.click();}

/* ---------- navigation ---------- */
document.querySelectorAll('#dock button').forEach(function(b){
  b.addEventListener('click',function(){show(b.dataset.sec);});});
function show(sec){currentSec=sec;
  document.querySelectorAll('#dock button').forEach(function(b){b.classList.toggle('active',b.dataset.sec===sec);});
  document.querySelectorAll('.section').forEach(function(s){s.classList.remove('active');});
  $('#sec-'+sec).classList.add('active');render();window.scrollTo(0,0);}
function render(){
  if(currentSec==='now')renderNow();
  else if(currentSec==='discoveries')renderDiscoveries();
  else if(currentSec==='life')renderLife();
  else if(currentSec==='decisions')renderDecisions();
  else if(currentSec==='memory')renderMemory();
}

/* ---------- question card ---------- */
function questionCardHTML(sel){
  var q=sel.question,s=sel.scoring;
  var h='<div class="card"><div class="muted">سؤال من النظام · '+esc(C.DOMAIN_AR[q.domain])+'</div>';
  h+='<h2>'+esc(q.text)+'</h2>';
  h+='<div class="formula">لماذا هذا السؤال الآن؟<br>'+esc(s.formula)+'<br>= '+s.voi+' × '+s.uncertainty+' × '+s.goalRel+' − '+(Math.round(s.burden*0.3*1000)/1000)+(s.followBoost?' + '+s.followBoost:'')+(s.skipPenalty?' − '+s.skipPenalty:'')+' = <b class="gold">'+s.score+'</b></div>';
  q.options.forEach(function(o,i){
    h+='<button class="opt" data-answer="'+esc(q.id)+'" data-opt="'+i+'">'+esc(o.label)+'</button>';});
  h+='<label>أو اكتب جوابك بنفسك</label><textarea id="free-'+esc(q.id)+'" placeholder="جوابك بكلماتك… يؤخذ على محمل الجد ويربط كغيره"></textarea>';
  h+='<button class="btn" data-free="'+esc(q.id)+'">إرسال جوابي</button>';
  h+='<button class="btn ghost" data-skip="'+esc(q.id)+'">تخطي الآن</button></div>';
  return h;
}
function bindQuestionCards(root){
  root.querySelectorAll('[data-answer]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.answer;})[0];
      C.applyAnswer(state,q,q.options[+b.dataset.opt],null);
      save();toast('سُجّل جوابك في الذاكرة وربط في الخريطة');render();});});
  root.querySelectorAll('[data-free]').forEach(function(b){
    b.addEventListener('click',function(){
      var q=QUESTIONS.filter(function(x){return x.id===b.dataset.free;})[0];
      var txt=$('#free-'+q.id).value.trim();
      if(!txt){toast('اكتب جوابك أولاً');return;}
      C.applyAnswer(state,q,null,txt);save();toast('سُجّل جوابك في الذاكرة');render();});});
  root.querySelectorAll('[data-skip]').forEach(function(b){
    b.addEventListener('click',function(){
      state.skipped[b.dataset.skip]=new Date().toISOString();save();
      toast('تُخطي — سيعود لاحقاً إن بقي مهماً');render();});});
}

/* ---------- الآن ---------- */
function renderNow(){
  var el=$('#sec-now');
  var answered=Object.keys(state.answers).length;
  var discs=C.generateDiscoveries(state,QUESTIONS);
  var sel=C.selectNextQuestion(state,QUESTIONS);
  var h='<div class="chips"><span class="chip">أجوبة: '+answered+'</span><span class="chip">أدلة: '+state.evidence.length+'</span><span class="chip">عقد في الخريطة: '+state.nodes.length+'</span><span class="chip">اكتشافات: '+discs.length+'</span></div>';
  if(answered===0){
    h+='<div class="card"><h2>أبدأ فارغاً، وأسألك من الصفر</h2><p>لا أعرف عنك شيئاً بعد، ولن أخترع. أنا أختار الأسئلة وأجوبتها المدروسة، وكل جواب منك له قيمة وروابط. من أجوبتك أبني خريطة حياتك وأربط ما لم تره مرتبطاً.</p></div>';
  }
  if(discs.length&&answered>=8){
    h+='<div class="card"><div class="muted">أهم اكتشاف الآن — بصيغة ترتيب معلنة، درجته '+discs[0].ranking.score+'</div><h2>'+esc(discs[0].title)+'</h2><p>'+esc(discs[0].idea)+'</p><button class="btn" id="go-disc">التحليل الكامل بالأدلة</button></div>';
  }
  if(answered>=15&&!state.imported.length){
    h+='<div class="card"><h2>حان وقت جلسة عميقة</h2><p>النظام قرر: تراكمت أدلة كافية، والذكاء العميق مع Muse قد يرى روابط لا تراها النواة المحلية. صدّر الحزمة من قسم الذاكرة وأرسلها إليه.</p><button class="btn" id="go-memory">إلى الذاكرة للتصدير</button></div>';
  }
  if(sel)h+=questionCardHTML(sel);
  else h+='<div class="card"><h2>أجبت عن كل الأسئلة الحالية</h2><p>الآن دور الاكتشافات والتجارب، وجلسة عميقة مع Muse من قسم الذاكرة.</p></div>';
  h+='<div class="card"><h3>التقاط سريع</h3><p class="muted">حدث، فكرة، أو قرار — يذهب مباشرة إلى الذاكرة.</p>'
    +'<select id="cap-type"><option value="event">حدث</option><option value="knowledge">فكرة / معرفة</option><option value="decision">قرار</option></select>'
    +'<textarea id="cap-text" placeholder="ماذا حدث أو خطر ببالك؟"></textarea>'
    +'<button class="btn" id="cap-add">حفظ في الذاكرة</button></div>';
  el.innerHTML=h;bindQuestionCards(el);
  var gd=$('#go-disc');if(gd)gd.addEventListener('click',function(){show('discoveries');});
  var gm=$('#go-memory');if(gm)gm.addEventListener('click',function(){show('memory');});
  $('#cap-add').addEventListener('click',function(){
    var txt=$('#cap-text').value.trim();if(!txt){toast('اكتب شيئاً أولاً');return;}
    state.evidence.push({id:C.uid('ev'),type:$('#cap-type').value,title:txt.slice(0,80),body:txt,
      source:'user',date:new Date().toISOString(),confidence:0.95,status:'active',domain:'thinking',tags:['manual']});
    save();toast('حُفظ في الذاكرة');render();});
}

/* ---------- الاكتشافات ---------- */
function discoveryHTML(d){
  var r=d.ranking,st=d.stages;
  var stages=[['جمع الأدلة',st.evidence],['التحقق المنطقي',st.logic],['قياس عدم اليقين',st.uncertainty],
    ['الربط في الخريطة',st.graph],['توليد الفكرة',st.ideas],['فحص القيود',st.constraints],
    ['التقييم والترتيب',st.ranking+' الدرجة = '+r.score]];
  var h='<div class="card"><h2>'+esc(d.title)+'</h2><p>'+esc(d.idea)+'</p>';
  h+='<div class="formula">'+esc(r.formula)+'<br>= '+r.impact+' × '+r.confidence+' × (0.6 + 0.4 × '+r.novelty+') − 0.25 × '+r.cost+' = <b class="gold">'+r.score+'</b></div>';
  h+='<p class="muted">إن كان هذا الاكتشاف مزعجاً، فسيقال كما هو — بالأدلة، لا بالمجاملة.</p>';
  h+='<h3>مراحل البرهان</h3>';
  stages.forEach(function(s,i){h+='<div class="stage"><div class="num">'+(i+1)+'</div><div><b>'+s[0]+'</b><p>'+esc(s[1])+'</p></div></div>';});
  h+='<h3>الأدلة</h3>';
  d.evidence.forEach(function(e){h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div><div class="b">'+esc(e.body)+'</div><div class="meta">'+esc(SRC_AR[e.source]||e.source)+' · '+fmtDate(e.date)+' · '+esc(C.DOMAIN_AR[e.domain]||e.domain||'')+'</div></div>';});
  if(d.alternatives.length){h+='<h3>بدائل رُفضت ولماذا</h3>';d.alternatives.forEach(function(a){h+='<p>· '+esc(a)+'</p>';});}
  if(d.unknowns.length){h+='<h3>ما لا نعرفه بعد</h3>';d.unknowns.forEach(function(u){h+='<p>· '+esc(u)+'</p>';});}
  h+='<h3>أصغر تجربة للاختبار</h3><p>'+esc(d.experiment)+'</p>';
  h+='<button class="btn" data-exp="'+esc(d.id)+'">حوّلها إلى تجربة</button>'
    +'<button class="btn ghost" data-dismiss="'+esc(d.id)+'">تجاهل — وسأتعلم من رفضك</button></div>';
  return h;
}
function renderDiscoveries(){
  var el=$('#sec-discoveries');
  var answered=Object.keys(state.answers).length;
  var mature=answered>=8;
  var discs=mature?C.generateDiscoveries(state,QUESTIONS):[];
  var h='';
  if(!mature&&!state.imported.length){
    var sel0=C.selectNextQuestion(state,QUESTIONS);
    h+='<div class="card"><span class="empty"><span class="big-eye">◉</span>البيانات لم تنضج بعد، والنظام هو من يقرر متى نضجت.<br>لحظة الإثبات هي رابط لم تره بين أشياء تعرفها — ولن أدّعي اكتشافاً قبل أن تكفي الأدلة. أجبت عن '+answered+' من 8 أسئلة على الأقل قبل أول ادعاء.</span></div>';
    if(sel0)h+=questionCardHTML(sel0);
  }
  if(mature&&!discs.length&&!state.imported.length){
    var sel=C.selectNextQuestion(state,QUESTIONS);
    h+='<div class="card"><span class="empty"><span class="big-eye">◉</span>البيانات غير كافية بعد لأي اكتشاف صادق.<br>لن أخترع روابط من فراغ. أجب عن أسئلة أكثر، وستبدأ العين في الربط.</span></div>';
    if(answered>=15&&!state.imported.length){
    h+='<div class="card"><h2>حان وقت جلسة عميقة</h2><p>النظام قرر: تراكمت أدلة كافية، والذكاء العميق مع Muse قد يرى روابط لا تراها النواة المحلية. صدّر الحزمة من قسم الذاكرة وأرسلها إليه.</p><button class="btn" id="go-memory">إلى الذاكرة للتصدير</button></div>';
  }
  if(sel)h+=questionCardHTML(sel);
  }
  discs.forEach(function(d){h+=discoveryHTML(d);});
  state.imported.forEach(function(d){
    h+='<div class="card"><div class="muted">من جلسة عميقة · مستورد · غير موثّق بعد</div><h2>'+esc(d.title)+'</h2><p>'+esc(d.idea)+'</p>'
      +(d.experiment?'<h3>أصغر تجربة</h3><p>'+esc(d.experiment)+'</p>':'')
      +'<div class="meta">'+fmtDate(d.date)+'</div></div>';});
  el.innerHTML=h;bindQuestionCards(el);
  el.querySelectorAll('[data-dismiss]').forEach(function(b){
    b.addEventListener('click',function(){
      state.discoveries.dismissed[b.dataset.dismiss]=new Date().toISOString();
      save();toast('رُفض وسُجّل — لن يعود بنفس الأدلة');render();});});
  el.querySelectorAll('[data-exp]').forEach(function(b){
    b.addEventListener('click',function(){
      var d=discs.filter(function(x){return x.id===b.dataset.exp;})[0];if(!d)return;
      state.experiments.push({id:C.uid('exp'),title:d.title,hypothesis:d.idea,expected:'',metric:'',
        duration:'أسبوع',actual:'',lesson:'',status:'running',confidence:d.ranking.confidence,
        discoveryId:d.id,date:new Date().toISOString()});
      state.discoveries.accepted[d.id]=new Date().toISOString();
      save();toast('صارت تجربة — أكمل توقعك ومقياسك في القرارات');show('decisions');});});
}

/* ---------- حياتي ---------- */
var DOMAIN_COLORS={money:'#D6AD55',work:'#7FB2E5',learning:'#9FE5C0',health:'#E58AA5',relationships:'#C39FE5',time:'#E5D07F',thinking:'#8FE0E5',goals:'#F0B27F',environment:'#A8B8A0',opportunities:'#E5E58A'};
function renderLife(){
  var el=$('#sec-life');
  var cov=C.coverage(state,QUESTIONS);
  var h='<div class="card"><h2>تغطية مجالات حياتك</h2><p class="muted">كلما ارتفعت التغطية انخفض عدم اليقين، وصارت الروابط أصدق.</p>';
  C.DOMAINS.forEach(function(d){
    h+='<div class="bar-row"><span class="lbl">'+esc(C.DOMAIN_AR[d])+'</span><span class="bar"><i style="width:'+Math.round(cov[d].known*100)+'%"></i></span><span class="pct">'+Math.round(cov[d].known*100)+'٪</span></div>';});
  h+='</div>';
  h+='<div class="card"><h2>خريطة حياتك</h2>';
  if(!state.nodes.length){
    h+='<div class="empty"><span class="big-eye">◎</span>الخريطة فارغة بعد.<br>كل جواب يضيف عقداً وروابط هنا.</div>';
  }else{
    var W=360,H=360,cx=W/2,cy=H/2,R=128;
    var pos={};
    state.nodes.forEach(function(n,i){
      var a=(i/state.nodes.length)*Math.PI*2-Math.PI/2;
      var rr=n.type==='domain'?R*0.55:R;
      pos[n.id]={x:cx+Math.cos(a)*rr,y:cy+Math.sin(a)*rr};});
    h+='<svg id="graph" viewBox="0 0 '+W+' '+H+'">';
    state.links.forEach(function(l){
      if(!pos[l.from]||!pos[l.to])return;
      h+='<line x1="'+pos[l.from].x+'" y1="'+pos[l.from].y+'" x2="'+pos[l.to].x+'" y2="'+pos[l.to].y+'" stroke="rgba(214,173,85,.35)" stroke-width="'+Math.min(1+l.weight,4)+'"/>';});
    state.nodes.forEach(function(n){
      var p=pos[n.id],col=DOMAIN_COLORS[n.domain]||'#D6AD55';
      var r=n.type==='domain'?13:8+Math.min(n.weight,5);
      h+='<circle data-node="'+esc(n.id)+'" cx="'+p.x+'" cy="'+p.y+'" r="'+r+'" fill="'+col+'" fill-opacity="0.85" stroke="#050914" stroke-width="1.5"/>';
      h+='<text x="'+p.x+'" y="'+(p.y+r+13)+'">'+esc(n.label.length>16?n.label.slice(0,15)+'…':n.label)+'</text>';});
    h+='</svg><p class="muted">المس أي عقدة لفحصها.</p><div id="node-info">';
    if(selectedNode){
      var n=state.nodes.filter(function(x){return x.id===selectedNode;})[0];
      if(n){
        var rels=state.links.filter(function(l){return l.from===n.id||l.to===n.id;}).map(function(l){
          var other=state.nodes.filter(function(x){return x.id===(l.from===n.id?l.to:l.from);})[0];
          return other?other.label:'';}).filter(Boolean);
        h+='<div class="formula"><b class="gold">'+esc(n.label)+'</b><br>النوع: '+esc(n.type)+' · المجال: '+esc(C.DOMAIN_AR[n.domain]||'—')+' · الوزن: '+n.weight+'<br>مرتبطة بـ: '+esc(rels.join('، ')||'لا روابط بعد')+'</div>';
      }
    }
    h+='</div>';
  }
  h+='</div>';
  var vals=Object.keys(state.values).filter(function(k){return k.indexOf('value:')===0;});
  if(vals.length){
    h+='<div class="card"><h2>قيم تعلّمتها من أجوبتك</h2>';
    vals.sort(function(a,b){return state.values[b]-state.values[a];}).forEach(function(v){
      h+='<p>· '+esc(v.slice(6))+' — وزن '+state.values[v]+'</p>';});
    h+='</div>';
  }
  el.innerHTML=h;
  el.querySelectorAll('[data-node]').forEach(function(c){
    c.addEventListener('click',function(){selectedNode=c.dataset.node;render();});});
}

/* ---------- القرارات والتجارب ---------- */
function renderDecisions(){
  var el=$('#sec-decisions');
  var h='<div class="card"><h2>تجربة أو قرار جديد</h2>'
    +'<label>العنوان</label><input type="text" id="exp-title">'
    +'<label>الفرضية</label><textarea id="exp-hyp" placeholder="أعتقد أن… لأن…"></textarea>'
    +'<label>النتيجة المتوقعة</label><input type="text" id="exp-expected">'
    +'<label>مقياس النجاح</label><input type="text" id="exp-metric" placeholder="كيف سنعرف أنها نجحت؟">'
    +'<label>المدة</label><input type="text" id="exp-duration" placeholder="أسبوع مثلاً">'
    +'<button class="btn" id="exp-add">بدء التجربة</button></div>';
  if(!state.experiments.length)h+='<div class="card"><div class="empty">لا تجارب بعد.<br>كل فكرة مهمة تتحول هنا إلى تجربة صغيرة قابلة للقياس.</div></div>';
  state.experiments.slice().reverse().forEach(function(x){
    h+='<div class="card"><div class="muted">'+(x.status==='running'?'جارية':'منتهية')+' · '+fmtDate(x.date)+' · الثقة '+Math.round((x.confidence||0.5)*100)+'٪</div>'
      +'<h2>'+esc(x.title)+'</h2>'
      +(x.hypothesis?'<p><b class="gold">الفرضية:</b> '+esc(x.hypothesis)+'</p>':'')
      +(x.expected?'<p><b class="gold">المتوقع:</b> '+esc(x.expected)+'</p>':'')
      +(x.metric?'<p><b class="gold">المقياس:</b> '+esc(x.metric)+'</p>':'')
      +(x.duration?'<p><b class="gold">المدة:</b> '+esc(x.duration)+'</p>':'')
      +(x.actual?'<p><b class="gold">الواقع:</b> '+esc(x.actual)+'</p>':'')
      +(x.lesson?'<p><b class="gold">الدرس:</b> '+esc(x.lesson)+'</p>':'')
      +(x.updateFormula?'<div class="formula">'+esc(x.updateFormula)+'</div>':'');
    if(x.status==='running'){
      h+='<label>النتيجة الفعلية</label><textarea id="act-'+esc(x.id)+'" placeholder="ماذا حدث فعلاً؟"></textarea>'
        +'<label>الدرس المستفاد</label><textarea id="les-'+esc(x.id)+'" placeholder="ماذا تعلمت؟"></textarea>'
        +'<button class="btn small" data-outcome="success" data-exp="'+esc(x.id)+'">نجحت</button>'
        +'<button class="btn small ghost" data-outcome="partial" data-exp="'+esc(x.id)+'">نجاح جزئي</button>'
        +'<button class="btn small danger" data-outcome="failure" data-exp="'+esc(x.id)+'">فشلت</button>';
    }
    h+='</div>';});
  el.innerHTML=h;
  $('#exp-add').addEventListener('click',function(){
    var title=$('#exp-title').value.trim();if(!title){toast('اكتب عنواناً');return;}
    state.experiments.push({id:C.uid('exp'),title:title,hypothesis:$('#exp-hyp').value.trim(),
      expected:$('#exp-expected').value.trim(),metric:$('#exp-metric').value.trim(),
      duration:$('#exp-duration').value.trim(),actual:'',lesson:'',status:'running',
      confidence:0.5,date:new Date().toISOString()});
    save();toast('بدأت التجربة');render();});
  el.querySelectorAll('[data-outcome]').forEach(function(b){
    b.addEventListener('click',function(){
      var x=state.experiments.filter(function(e){return e.id===b.dataset.exp;})[0];if(!x)return;
      x.actual=$('#act-'+x.id).value.trim();x.lesson=$('#les-'+x.id).value.trim();
      var upd=C.bayesianUpdate(x.confidence||0.5,b.dataset.outcome);
      x.confidence=upd.posterior;x.status='done';x.outcome=b.dataset.outcome;
      x.updateFormula='تحديث الثقة: '+upd.formula+' ← من '+Math.round(upd.prior*100)+'٪ إلى '+Math.round(upd.posterior*100)+'٪';
      if(x.lesson)state.evidence.push({id:C.uid('ev'),type:'experiment',title:'درس: '+x.title,body:x.lesson,
        source:'user',date:new Date().toISOString(),confidence:0.9,status:'active',domain:'thinking',tags:['lesson']});
      save();toast('سُجّلت النتيجة وحُدّثت الثقة');render();});});
}

/* ---------- الذاكرة ---------- */
function renderMemory(){
  var el=$('#sec-memory');
  var h='<div class="card"><h2>الذاكرة</h2><p class="muted">كل ما يعرفه النظام عنك، بمصدره وتاريخه وثقته. لك التصحيح والحذف والتصدير. التاريخ لا يمحى بصمت.</p>'
    +'<select id="mem-filter"><option value="all">كل الأنواع</option>'
    +Object.keys(TYPE_AR).map(function(t){return '<option value="'+t+'"'+(memFilter===t?' selected':'')+'>'+TYPE_AR[t]+'</option>';}).join('')
    +'</select><input type="text" id="mem-search" placeholder="ابحث في الذاكرة…" value="'+esc(memSearch)+'"></div>';
  var items=state.evidence.filter(function(e){return e.status!=='deleted';})
    .filter(function(e){return memFilter==='all'||e.type===memFilter;})
    .filter(function(e){return !memSearch||(e.title+' '+e.body).indexOf(memSearch)>=0;})
    .slice().reverse();
  h+='<div class="card">';
  if(!items.length)h+='<div class="empty">لا شيء هنا بعد.</div>';
  items.forEach(function(e){
    h+='<div class="ev-item"><div class="t">'+esc(e.title)+'</div><div class="b">'+esc(e.body)+'</div>'
      +'<div class="meta">'+esc(TYPE_AR[e.type]||e.type)+' · '+esc(SRC_AR[e.source]||e.source)+' · '+fmtDate(e.date)
      +' · الثقة '+Math.round((e.confidence||0)*100)+'٪ · '+esc(e.status)
      +(e.domain?' · '+esc(C.DOMAIN_AR[e.domain]||e.domain):'')+'</div>'
      +((e.tags||[]).map(function(t){return '<span class="tag">'+esc(t)+'</span>';}).join(''))
      +(e.history&&e.history.length?'<div class="meta">نسخ سابقة محفوظة: '+e.history.length+'</div>':'')
      +'<div><button class="btn small ghost" data-correct="'+esc(e.id)+'">تصحيح</button>'
      +'<button class="btn small danger" data-delete="'+esc(e.id)+'">حذف</button></div></div>';});
  h+='</div>';
  var hyps=Object.keys(state.hypotheses);
  if(hyps.length){
    h+='<div class="card"><h2>فرضيات قيد التحقق</h2>';
    hyps.forEach(function(id){var x=state.hypotheses[id];
      h+='<div class="ev-item"><div class="t">'+esc(x.text||id)+'</div><div class="meta">الثقة '+Math.round(x.confidence*100)+'٪ · '+esc(x.status)+' · أدلة: '+(x.evidence||[]).length+'</div></div>';});
    h+='</div>';
  }
  h+='<div class="card"><h2>جلسة عميقة مع Muse</h2>'
    +'<p>١. صدّر حزمة الجلسة العميقة. ٢. أرسلها إلى Muse في المحادثة واطلب تحليلها. ٣. استورد ردّه هنا — يدخل موسوماً «مستورد / غير موثّق»، ولا يصير أبداً حقيقة قلتها أنت.</p>'
    +'<button class="btn" id="deep-export">تصدير حزمة الجلسة</button>'
    +'<button class="btn ghost" id="deep-import">استيراد رد Muse</button></div>';
  h+='<div class="card"><h2>النسخ الاحتياطي</h2><p class="muted">بياناتك في هذا الهاتف فقط. النسخة المشفرة بكلمة سر تختارها أنت (AES-GCM).</p>'
    +'<label>كلمة سر النسخة المشفرة</label><input type="password" id="bk-pass" placeholder="اختر كلمة سر قوية واحفظها">'
    +'<button class="btn" id="bk-enc">نسخة مشفرة</button>'
    +'<button class="btn ghost" id="bk-plain">نسخة JSON عادية</button>'
    +'<button class="btn ghost" id="bk-import">استيراد نسخة</button></div>';
  h+='<div class="card"><h2>منطقة الخطر</h2><p class="muted">تصفير النظام كاملاً يمحو كل شيء من هذا الهاتف.</p>'
    +'<button class="btn danger" id="reset-all">تصفير كل شيء</button></div>';
  el.innerHTML=h;
  $('#mem-filter').addEventListener('change',function(){memFilter=this.value;render();});
  $('#mem-search').addEventListener('input',function(){memSearch=this.value;
    var pos=this.selectionStart;render();
    var inp=$('#mem-search');inp.focus();inp.setSelectionRange(pos,pos);});
  el.querySelectorAll('[data-delete]').forEach(function(b){
    b.addEventListener('click',function(){
      if(!confirm('حذف هذا العنصر نهائياً من الذاكرة؟'))return;
      state.evidence=state.evidence.filter(function(e){return e.id!==b.dataset.delete;});
      save();toast('حُذف');render();});});
  el.querySelectorAll('[data-correct]').forEach(function(b){
    b.addEventListener('click',function(){
      var e=state.evidence.filter(function(x){return x.id===b.dataset.correct;})[0];if(!e)return;
      var txt=prompt('التصحيح — النسخة القديمة ستبقى في التاريخ:',e.body);
      if(txt===null||!txt.trim())return;
      e.history=(e.history||[]).concat([{body:e.body,date:e.date}]);
      e.body=txt.trim();e.date=new Date().toISOString();e.source='user';e.confidence=0.95;
      save();toast('صُحّح وبقي التاريخ');render();});});
  $('#deep-export').addEventListener('click',function(){
    download('plis-deep-session.json',JSON.stringify(C.exportPackage(state,QUESTIONS),null,2));
    toast('صُدّرت الحزمة — أرسلها إلى Muse');});
  $('#deep-import').addEventListener('click',function(){
    pickFile(function(text){
      var obj;try{obj=JSON.parse(text);}catch(e){toast('ملف JSON غير صالح');return;}
      var v=C.validateImport(obj);
      if(!v.ok){toast('رفض الاستيراد: '+v.errors.join('؛ '));return;}
      var added=C.applyImport(state,obj);save();
      toast('استُورد: '+added.discoveries+' اكتشاف، '+added.questions+' سؤال، '+added.hypotheses+' فرضية');
      show('discoveries');});});
  $('#bk-plain').addEventListener('click',function(){
    download('plis-backup.json',JSON.stringify({kind:'plis-backup',version:1,exportedAt:new Date().toISOString(),state:state},null,2));
    toast('صُدّرت النسخة العادية');});
  $('#bk-enc').addEventListener('click',function(){
    var pass=$('#bk-pass').value;
    if(!pass||pass.length<6){toast('كلمة سر من 6 أحرف على الأقل');return;}
    encryptBackup(pass).then(function(env){
      download('plis-backup-encrypted.json',JSON.stringify(env,null,2));
      toast('صُدّرت النسخة المشفرة — لا تنسَ كلمة السر');})
    .catch(function(e){toast('فشل التشفير: '+e.message);});});
  $('#bk-import').addEventListener('click',function(){
    pickFile(function(text){
      var obj;try{obj=JSON.parse(text);}catch(e){toast('ملف JSON غير صالح');return;}
      if(obj.kind==='plis-backup'&&obj.state){
        if(!confirm('استبدال البيانات الحالية بهذه النسخة؟'))return;
        state=Object.assign(C.emptyState(),obj.state);save();toast('استُعيدت النسخة');show('now');
      }else if(obj.kind==='plis-backup-encrypted'){
        var pass=prompt('كلمة سر هذه النسخة المشفرة:');if(!pass)return;
        decryptBackup(obj,pass).then(function(restored){
          if(!confirm('استبدال البيانات الحالية بهذه النسخة؟'))return;
          state=Object.assign(C.emptyState(),restored);save();toast('استُعيدت النسخة المشفرة');show('now');})
        .catch(function(){toast('كلمة سر خاطئة أو ملف تالف');});
      }else toast('هذا ليس ملف نسخة احتياطية للنظام');});});
  $('#reset-all').addEventListener('click',function(){
    if(!confirm('تصفير كل شيء نهائياً؟ لا رجعة.'))return;
    if(!confirm('متأكد تماماً؟ كل الذاكرة والخريطة والتجارب ستُمحى.'))return;
    state=C.emptyState();save();toast('صُفّر النظام — يبدأ فارغاً من جديد');show('now');});
}

/* ---------- encryption (WebCrypto AES-GCM + PBKDF2) ---------- */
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
