/* Runs before the app. Outside Claude there is no window.claude, so this file supplies the same small
   interface on top of the phone's own storage (IndexedDB). Nothing here talks to a server. */
(function(){
"use strict";
const APP=window.SHELL.id,DBN='daftar-'+APP;
const ua=navigator.userAgent,isIOS=/iP(hone|ad|od)/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),isAndroid=/Android/.test(ua);
const standalone=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;

/* ---------- storage ---------- */
let dbp=null;
function open(){return dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open(DBN,1);let late=false;const t=setTimeout(()=>{late=true;dbp=null;rej(new Error('no answer'))},5000);
  r.onupgradeneeded=()=>{r.result.createObjectStore('docs');r.result.createObjectStore('blobs')};
  r.onsuccess=()=>{const d=r.result;clearTimeout(t);if(late)return d.close();d.onclose=()=>{dbp=null};d.onversionchange=()=>{d.close();dbp=null};res(d)};
  r.onerror=()=>{clearTimeout(t);dbp=null;rej(r.error)};r.onblocked=()=>{dbp=null;rej(new Error('blocked'))}}))}
/* iOS can drop the storage connection while the app sleeps: open it again and repeat once */
async function tx(store,mode,fn){for(let n=0;;n++){try{const d=await open();return await new Promise((res,rej)=>{const t=d.transaction(store,mode),q=fn(t.objectStore(store));
    t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error||q&&q.error);t.onabort=()=>rej(t.error||new Error('abort'))})}
  catch(e){if(e&&e.name==='QuotaExceededError')throw {code:'quota_exceeded',userMsg:'حافظهٔ گوشی پر است؛ چیزی ثبت نشد.'};dbp=null;if(n)throw e}}}
const key=(c,id)=>c+'/'+id;
async function readCol(c){const m=new Map();await tx('docs','readonly',s=>{const q=s.openCursor(IDBKeyRange.bound(c+'/',c+'/\uffff'));q.onsuccess=()=>{const k=q.result;if(k){m.set(String(k.key).slice(c.length+1),k.value);k.continue()}}});return m}
const cols={},subs={},timers={},copy=o=>JSON.parse(JSON.stringify(o));
const bc=window.BroadcastChannel?new BroadcastChannel(DBN):null;
if(bc)bc.onmessage=e=>{const c=e.data;if(cols[c])readCol(c).then(m=>{cols[c]=m;fire(c,true)}).catch(()=>{})};
/* many writes in a row (restoring a backup) are shown together */
function fire(c,quiet){if(!quiet&&bc)bc.postMessage(c);if(timers[c])return;timers[c]=setTimeout(()=>{timers[c]=0;(subs[c]||[]).forEach(f=>f())},25)}
const load=c=>cols[c]?Promise.resolve(cols[c]):readCol(c).then(m=>cols[c]=cols[c]||m);
let asked=false;
function keepForever(){if(asked||!navigator.storage||!navigator.storage.persist)return;asked=true;navigator.storage.persist().catch(()=>{})}
async function write(c,id,v){const m=await load(c),val=copy(v);await tx('docs','readwrite',s=>s.put(val,key(c,id)));m.set(id,val);keepForever();fire(c)}
async function erase(c,id){const m=await load(c);await tx('docs','readwrite',s=>s.delete(key(c,id)));m.delete(id);fire(c)}
function watch(c,give,fail){(subs[c]=subs[c]||[]).push(give);load(c).then(give,e=>fail&&fail(e))}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10);
const docRef=(c,id)=>({id,set:v=>write(c,id,v),delete:()=>erase(c,id),onSnapshot:(f,fail)=>watch(c,()=>{const v=cols[c].get(id);f({id,exists:!!v,data:()=>v&&copy(v),metadata:{fromCache:false}})},fail)});
const db={collection:c=>({doc:id=>docRef(c,id||newId()),onSnapshot:(f,fail)=>watch(c,()=>f({docs:[...cols[c]].map(([id,v])=>({id,data:()=>copy(v)})),metadata:{fromCache:false}}),fail)}),
  doc:p=>{const i=p.indexOf('/');return docRef(p.slice(0,i),p.slice(i+1))}};

/* ---------- photos: kept as plain bytes; the service worker answers _blob/<id> from here ---------- */
const PHOTO=/^image\/(jpeg|png|webp|gif|heic|heif)$/;
const putPhoto=(id,type,buf)=>tx('blobs','readwrite',s=>s.put({type,buf},id));
const assets={async upload(b){const id='p'+newId(),type=PHOTO.test(b.type)?b.type:'image/jpeg';await putPhoto(id,type,await b.arrayBuffer());keepForever();return {id}},
  delete:id=>tx('blobs','readwrite',s=>s.delete(id))};
const toB64=(buf,type)=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=()=>rej(r.error);r.readAsDataURL(new Blob([buf],{type}))});
/* a backup made here carries the photos too, because no other copy of them exists */
async function withPhotos(text){const o=JSON.parse(text),ids=new Set();Object.values(o.data||{}).forEach(a=>a.forEach(d=>{if(!d)return;(Array.isArray(d.photos)?d.photos:[]).concat(d.photoId||[]).forEach(p=>typeof p==='string'&&p&&ids.add(p))}));
  const photos={};for(const id of ids){const p=await tx('blobs','readonly',s=>s.get(id));if(p)photos[id]={type:p.type,b64:await toB64(p.buf,p.type)}}
  if(Object.keys(photos).length)o.photos=photos;return JSON.stringify(o)}
window.SHELL.restorePhotos=async ph=>{if(!ph||typeof ph!=='object')return;for(const [id,p] of Object.entries(ph)){if(!/^[\w\-.~]{1,120}$/.test(id)||!p||!PHOTO.test(p.type)||typeof p.b64!=='string')continue;
  let bin;try{bin=atob(p.b64)}catch(e){continue}const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);await putPhoto(id,p.type,u.buffer)}};

/* ---------- saving files: the share sheet on iPhone, a normal download elsewhere ---------- */
const TYPES={json:'application/json',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ics:'text/calendar',png:'image/png',jpg:'image/jpeg'};
function viaLink(file){const u=URL.createObjectURL(file),a=document.createElement('a');a.href=u;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4)}
const shareFile=f=>navigator.share({files:[f]});
/* iPhone opens the share sheet only right after a tap; if making the file took too long, ask for one more tap */
function tapToShare(file){return new Promise((res,rej)=>{const d=box(`<h2>فایل آماده است</h2><p>دکمه را بزن و «Save to Files» یا هر جای امنی را که می‌خواهی انتخاب کن.</p><button class="sh-main" data-sh="ok">ذخیره یا فرستادن فایل</button><button class="sh-sub" data-sh="no">انصراف</button>`,a=>{if(a==='no'){d.remove();rej({code:'declined'})}
    else if(a==='ok')shareFile(file).then(()=>{d.remove();res()},e=>{if(e&&e.name==='AbortError'){d.remove();rej({code:'declined'})}else{viaLink(file);d.remove();res()}})})})}
const downloads={async save({filename,data}){if(/backup.*\.json$/.test(filename)&&typeof data==='string')data=await withPhotos(data);
  const type=TYPES[filename.split('.').pop()]||'application/octet-stream',file=new File([data],filename,{type});
  if(isIOS&&navigator.canShare&&navigator.canShare({files:[file]})){try{await shareFile(file);return}catch(e){if(e&&e.name==='AbortError')throw {code:'declined'};return tapToShare(file)}}
  viaLink(file)}};

/* ---------- voice: Persian is heard inside the phone (voice.js); English and Chinese use the browser's own recogniser where there is one ---------- */
function makeDictation(){const fa=window.SHELL.makeVoice&&window.SHELL.makeVoice(box),other=browserVoice();if(!fa||!other)return fa||null;let now=fa;const both=k=>f=>{const a=fa[k](f),b=other[k](f);return()=>{a();b()}};
  return {onPartial:both('onPartial'),onFinal:both('onFinal'),onState:both('onState'),active:()=>now.active(),stop:()=>now.stop(),start:o=>(now=o&&o.language==='fa'?fa:other).start(o)}}
function browserVoice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR||isIOS)return null;
  const h={p:[],f:[],s:[]},emit=(k,e)=>h[k].forEach(f=>f(e)),on=k=>f=>{h[k].push(f);return()=>{h[k]=h[k].filter(x=>x!==f)}};let rec=null,ended=[];
  const CODE={'not-allowed':'not_granted','service-not-allowed':'not_granted','language-not-supported':'unavailable',network:'upstream_error','audio-capture':'upstream_error'};
  return {onPartial:on('p'),onFinal:on('f'),onState:on('s'),active:()=>!!rec,
    stop:()=>rec?new Promise(r=>{ended.push(r);rec.stop()}):Promise.resolve(),
    start:o=>new Promise((res,rej)=>{if(rec)return res();const l=(o&&o.language)||navigator.language,r=new SR();let live=false,err='';
      r.lang={fa:'fa-IR',en:'en-US',zh:'zh-CN'}[l]||l;r.interimResults=true;r.continuous=false;r.maxAlternatives=1;
      r.onstart=()=>{live=true;emit('s',{state:'listening'});res()};
      r.onresult=e=>{let part='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)emit('f',{text:(/^\s/.test(t)?'':' ')+t});else part+=t}emit('p',{text:part})};
      r.onerror=e=>{err=CODE[e.error]||''};
      r.onend=()=>{rec=null;emit('p',{text:''});emit('s',{state:'idle',reason:err||'stopped'});if(!live)rej({code:err||'stopped'});else if(err==='upstream_error'&&window.toast)window.toast('سرویس تشخیص گفتار جواب نداد. اینترنت را ببین یا همین‌جا بنویس.');ended.splice(0).forEach(f=>f())};
      rec=r;emit('s',{state:'starting'});try{r.start()}catch(e){rec=null;emit('s',{state:'idle',reason:'upstream_error'});rej({code:'upstream_error'})}})}}
const caps={db,assets,downloads,dictation:makeDictation()};
/* ---------- when the phone's storage does not open ----------
   The app must never fall back to a second, temporary book: what was saved there vanished from view once the storage came back.
   So it is tried a few times, and until it opens nothing is accepted. */
async function openDb(){for(let n=0;;n++){try{await open();break}catch(e){if(n>2){stuck();return}await new Promise(r=>setTimeout(r,400*(n+1)))}}
  try{const n=await bringBack();if(n)said(n)}catch(e){}}
function whenBody(f){document.body?f():addEventListener('DOMContentLoaded',f)}
function stuck(){whenBody(()=>box('<h2>حافظهٔ گوشی باز نشد</h2><p>ثبت‌هایت پاک نشده‌اند، ولی الان دیده نمی‌شوند و چیز تازه‌ای هم ثبت نمی‌شود. اپ را کامل ببند و دوباره باز کن. اگر درست نشد، گوشی را یک بار خاموش و روشن کن.</p><button class="sh-main" data-sh="again">دوباره امتحان کن</button>',()=>location.reload()))}
function said(n){whenBody(()=>{const d=box(`<h2>${n.toLocaleString('fa-IR')} ثبت پیدا شد</h2><p>یک بار که حافظهٔ گوشی باز نشده بود، این‌ها جدا ذخیره شده بودند و در دفتر دیده نمی‌شدند. حالا به دفتر برگشتند. اگر آن‌ها را بعداً دوباره ثبت کرده‌ای، نسخهٔ تکراری را حذف کن.</p><button class="sh-main" data-sh="ok">باشد</button>`,()=>d.remove())})}
/* records an earlier version left in that temporary book are put into the real one, all or none; what is already there is not touched */
async function bringBack(){const L={khaneh:'homebook:',matab:'clinicbook:',varedat:'chinbook:'}[APP],C={khaneh:['entries','fixed','goals','debts'],matab:['entries','fixed','checks','claims','bills','stock','debts','lab'],varedat:['companies','shipments','sales','checks','expenses','agents','agentPays','payments']}[APP];
  const read=k=>{try{return JSON.parse(localStorage.getItem(L+k)||'null')}catch(e){return null}},found=[];
  for(const c of C){const a=read(c);if(Array.isArray(a))a.forEach(x=>{if(x&&typeof x==='object'&&typeof x.id==='string'&&x.id&&x.id!=='.'&&x.id!=='..'&&!x.id.includes('/')){const v={...x};delete v.id;found.push([key(c,x.id),v])}})}
  const set=read('settings'),keys=[...C,'settings'].filter(k=>{try{return localStorage.getItem(L+k)!==null}catch(e){return false}});if(!keys.length)return 0;
  const d=await open();let n=0;
  await new Promise((res,rej)=>{const t=d.transaction('docs','readwrite'),s=t.objectStore('docs');t.oncomplete=res;t.onerror=t.onabort=()=>rej(t.error);
    found.forEach(([k,v])=>{const q=s.get(k);q.onsuccess=()=>{if(q.result===undefined){n++;s.put(v,k)}}});
    if(set&&typeof set==='object'){const q=s.get('settings/main');q.onsuccess=()=>{const o=q.result;if(!o)return void s.put(set,'settings/main');const m={...o},arr=x=>Array.isArray(x)?x:[];let ch=false;
      const more=arr(set.spaces).filter(x=>x&&x.id&&!arr(o.spaces).some(y=>y&&y.id===x.id));if(more.length&&Array.isArray(o.spaces)){m.spaces=[...o.spaces,...more];ch=true}
      if(set.cats&&typeof set.cats==='object'){const oc=o.cats||{},c2={...oc};for(const k of ['out','in']){const add=arr(set.cats[k]).filter(x=>!arr(oc[k]).includes(x));if(add.length){c2[k]=[...arr(oc[k]),...add];ch=true}}m.cats=c2}
      if(ch)s.put(m,'settings/main')}}});
  /* the old copy is set aside, not thrown away */
  for(const k of keys)try{const v=localStorage.getItem(L+k);localStorage.removeItem(L+k);localStorage.setItem(DBN+':moved:'+k,v)}catch(e){}
  return n}
window.claude={use:async n=>{if(n==='db')await openDb();return caps[n]||null}};

/* ---------- install help, sending the app on, backup reminder ---------- */
function box(html,fn){const d=document.createElement('div');d.className='sh-veil';d.innerHTML=`<div class="sh-box" role="dialog" aria-modal="true" dir="rtl" lang="fa">${html}</div>`;
  d.addEventListener('click',e=>{const b=e.target.closest('[data-sh]');if(b)fn(b.dataset.sh,b)});document.body.append(d);return d}
const link=location.origin+location.pathname.replace(/index\.html$/,'');
async function copyLink(b){try{await navigator.clipboard.writeText(link);b.textContent='کپی شد'}catch(e){prompt('لینک را کپی کن:',link)}}
const SHARE_IC='<svg viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>',PLUS_IC='<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',DOTS='<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>';
/* links opened inside Telegram, Instagram and the like cannot be installed from there */
const inApp=isIOS?!/Safari\//.test(ua)||/Instagram|FBA[NV]|Telegram/.test(ua):/; wv\)|Instagram|FBA[NV]|Telegram/.test(ua);
let promptEv=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEv=e;const b=document.querySelector('[data-sh=install]');if(b)b.hidden=false});
function installHelp(){const li=(ic,t)=>`<li><i>${ic}</i><span>${t}</span></li>`,B=t=>`<b dir="ltr">${t}</b>`;
  const steps=inApp?li('۱',isIOS?`این صفحه داخل یک برنامهٔ دیگر باز شده. لینک را کپی کن و در ${B('Safari')} باز کن.`:`این صفحه داخل یک برنامهٔ دیگر باز شده. لینک را کپی کن و در ${B('Chrome')} باز کن.`)
    :isIOS?li(SHARE_IC,`دکمهٔ ${B('Share')} را بزن. اگر نمی‌بینی‌اش، اول سه‌نقطهٔ پایین صفحه را بزن.`)+li(PLUS_IC,`در فهرست پایین برو و ${B('Add to Home Screen')} (افزودن به صفحهٔ اصلی) را بزن. اگر نبود، اول ${B('View More')} را بزن.`)+li('✓',`گزینهٔ ${B('Open as Web App')} روشن بماند، بعد بالای صفحه ${B('Add')} را بزن. از این به بعد اپ را از روی آیکونش باز کن.`)
    :li(DOTS,`منوی سه‌نقطهٔ ${B('Chrome')} را باز کن.`)+li(PLUS_IC,`${B('Add to Home screen')} یا ${B('Install app')} را بزن.`)+li('✓','از این به بعد اپ را از روی آیکونش باز کن.');
  const d=box(`<img src="icon-192.png" width="72" height="72" alt=""><h2>«${window.SHELL.name}» را روی گوشی نصب کن</h2>
    <button class="sh-main" data-sh="install" hidden>نصب کن</button>${inApp?'<button class="sh-main" data-sh="copy">کپی لینک</button>':''}<ol>${steps}</ol>
    <p>حساب لازم ندارد و بدون اینترنت هم کار می‌کند. هر چه ثبت کنی فقط روی همین گوشی می‌ماند.</p>
    <button class="sh-sub" data-sh="skip">فعلاً فقط نگاه می‌کنم</button><small>${isIOS?'ثبت‌های این صفحه به اپ نصب‌شده منتقل نمی‌شوند؛ اول نصب کن، بعد ثبت کن.':''}</small>`,(a,b)=>{
    if(a==='skip'){try{sessionStorage.setItem(DBN+':skip','1')}catch(e){}d.remove()}
    else if(a==='copy')copyLink(b);
    else if(a==='install'&&promptEv){const p=promptEv;promptEv=null;b.hidden=true;p.prompt();p.userChoice.then(c=>{if(c.outcome==='accepted')d.remove()})}});
  if(promptEv)d.querySelector('[data-sh=install]').hidden=false}
function shareApp(){if(navigator.share)return navigator.share({title:window.SHELL.name,text:'«'+window.SHELL.name+'» را از این لینک روی گوشی‌ات نصب کن. دفتر هر کس جدا و فقط روی گوشی خودش است:',url:link}).catch(()=>{});
  const d=box(`<h2>فرستادن اپ برای دیگران</h2><p>این لینک را بفرست. هر کس دفتر جدای خودش را دارد و ثبت‌های تو را نمی‌بیند.</p><p dir="ltr"><b>${link.replace(/[<>&"]/g,'')}</b></p><button class="sh-main" data-sh="copy">کپی لینک</button><button class="sh-sub" data-sh="no">بستن</button>`,(a,b)=>a==='copy'?copyLink(b):d.remove())}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act=shareApp]');if(b)shareApp()});

/* the only copy is on this phone, so ask for a backup every two weeks */
const get=k=>{try{return localStorage.getItem(k)||''}catch(e){return ''}},put=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
async function nudge(){const old=document.getElementById('sh-nudge'),now=Date.now();let n=0;for(const c of Object.keys(cols))if(c!=='settings')n+=cols[c].size;
  if(!n){if(old)old.remove();return}
  let first=+get(DBN+':first');if(!first)put(DBN+':first',first=now);
  const last=Date.parse(get(window.SHELL.bk))||0,due=last?now-last>14*864e5:n>=10||now-first>3*864e5;
  if(!due||now<+get(DBN+':snooze')){if(old)old.remove();return}if(old)return;
  const el=document.createElement('div');el.id='sh-nudge';el.innerHTML='<span>این دفتر فقط روی همین گوشی است. یک پشتیبان بگیر و جای امنی نگه دار.</span><button type="button" class="btn sm primary" data-act="backup">پشتیبان بگیر</button><button type="button" class="btn sm" data-later>بعداً</button>';
  el.lang='fa';el.dir='rtl';el.querySelector('[data-later]').onclick=()=>{put(DBN+':snooze',now+3*864e5);el.remove()};document.getElementById('status').after(el)}
addEventListener('DOMContentLoaded',()=>{
  if((isIOS||isAndroid)&&!standalone()){let s='';try{s=sessionStorage.getItem(DBN+':skip')}catch(e){}if(!s)installHelp()}
  setTimeout(nudge,1500);setInterval(nudge,5000)});
if('serviceWorker' in navigator){addEventListener('load',()=>{navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})}).catch(()=>{})})}
})();
