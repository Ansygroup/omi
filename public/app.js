const log=document.getElementById('log');const input=document.getElementById('text');
function add(cls,text){const d=document.createElement('div');d.className='msg '+cls;d.textContent=text;log.appendChild(d);log.scrollTop=log.scrollHeight}
async function loadRoutines(){const r=await fetch('/routines');const j=await r.json();const box=document.getElementById('routines');box.textContent='الروتينات: '+j.length+' (موقوفة افتراضيًا)';}
loadRoutines();
async function loadMemory(){const j=await fetch('/memory').then(r=>r.json());const box=document.getElementById('memory');box.textContent='الذاكرة: '+j.length+' ملاحظة';}
loadMemory();
async function loadTelemetry(){const m=await fetch('/metrics').then(r=>r.json());document.getElementById('telemetry').textContent='طلبات: '+m.requests+' · أخطاء: '+m.errors+' · p95: '+m.latency.p95+'ms';}
loadTelemetry();
async function loadBots(){const j=await fetch('/bots').then(r=>r.json());document.getElementById('bots').textContent='بوتات: '+j.map(b=>b.id+'('+b.tier+')').join('، ');}
loadBots();
async function loadOnboard(){const j=await fetch('/onboard').then(r=>r.json());document.getElementById('on-status').textContent=j.done?'تم الإعداد':'بانتظار الإعداد';}
loadOnboard();
async function loadChannels(){const j=await fetch('/channels').then(r=>r.json());document.getElementById('ch-status').textContent='قنوات: '+j.length;}
loadChannels();
document.getElementById('audit-save').onclick=async()=>{const r=await fetch('/audit/save',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const j=await r.json();document.getElementById('audit-status').textContent='تدقيق: '+(j.entries||j.error)+(j.verified?' · سلسلة سليمة':'');};
document.getElementById('report-show').onclick=async()=>{const j=await fetch('/report').then(r=>r.json());document.getElementById('report-status').textContent='تقرير '+j.product.version+' · أهداف مغلقة '+j.goals.closed+'/'+j.goals.count;};
fetch('/toolchain').then(r=>r.json()).then(j=>{document.getElementById('tc-status').textContent='Rust: '+(j.installed?'مثبت':'غير مثبت');});
document.getElementById('tc-check').onclick=async()=>{const j=await fetch('/toolchain').then(r=>r.json());document.getElementById('tc-status').textContent='Rust: '+(j.installed?'مثبت':'غير مثبت')+' · live=false';};
fetch('/routes').then(r=>r.json()).then(j=>{document.getElementById('api').textContent='مسارات API: '+j.length;});
document.getElementById('ch-add').onclick=async()=>{await fetch('/channels',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:document.getElementById('ch-name').value,tier:'owner'})});loadChannels();};
document.getElementById('ch-send').onclick=async()=>{const cs=await fetch('/channels').then(r=>r.json());if(!cs.length){document.getElementById('ch-status').textContent='أنشئ قناة أولًا';return;}const r=await fetch('/channel/message',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({channel:cs[0].id,from:'owner-agent',to:'owner-agent',text:document.getElementById('ch-text').value,tier:'owner'})});const j=await r.json();document.getElementById('ch-status').textContent=j.trusted===false?'رسالة غير موثوقة':(j.error||'تم');};
document.getElementById('on-submit').onclick=async()=>{const r=await fetch('/onboard',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:document.getElementById('on-name').value,preference:document.getElementById('on-pref').value,tier:'owner'})});const j=await r.json();document.getElementById('on-status').textContent=j.done?'تم الإعداد':(j.error||'فشل');loadBots();};
document.getElementById('state-save').onclick=async()=>{const r=await fetch('/state/save',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const j=await r.json();add('bot','حفظ الحالة: '+(j.saved||j.error));};
document.getElementById('state-load').onclick=async()=>{const r=await fetch('/state/load',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const j=await r.json();add('bot','استعادة الحالة: '+(j.loaded||j.error));};
document.getElementById('team-import').onclick=async()=>{const md=document.getElementById('team-md').value;const r=await fetch('/team/import',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({markdown:md})});const j=await r.json();add('bot','استيراد الفريق: '+(j.name||j.error)+' (روتينات موقوفة: '+((j.routinesPaused||[]).length)+')');};
document.getElementById('send').onclick=async()=>{const m=input.value.trim();if(!m)return;add('user','أنت: '+m);input.value='';
 const r=await fetch('/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:m})});
 const j=await r.json();add('bot','OMI: '+(j.reply||j.status));
 if(j.approval&&j.approval.needed){const a=document.createElement('div');a.className='approval';a.textContent='يحتاج موافقة: '+(j.approval.reason||'')+' ['+j.approval.cardId+']';
   const yes=document.createElement('button');yes.textContent='وافق';yes.onclick=async()=>{const r2=await fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:j.approval.cardId,decision:'approved'})});const v=await r2.json();add('bot','بعد الموافقة: '+(v.status||v.error));};
   const no=document.createElement('button');no.textContent='ارفض';no.onclick=async()=>{await fetch('/approve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:j.approval.cardId,decision:'denied'})});add('bot','مرفوض');};
   a.appendChild(yes);a.appendChild(no);log.appendChild(a);}
};
