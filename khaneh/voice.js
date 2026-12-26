/* Persian speech to text inside the phone. The sound is never sent anywhere: a free model (Vosk, Apache-2.0)
   is downloaded once, kept with the app, and runs in a worker. window.SHELL.voice comes from the build. */
window.SHELL.makeVoice=function(box){
"use strict";
if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.WebAssembly||!window.Worker||!window.caches)return null;
const M=window.SHELL.voice,CACHE='voice-'+M.v,OWN='voice-'+window.SHELL.id+'-'+M.v,URL0=M.dir,MB=Math.round(M.size/1e6),faN=n=>Number(n).toLocaleString('fa-IR');
const h={p:[],f:[],s:[]},emit=(k,e)=>h[k].forEach(f=>f(e)),on=k=>f=>{h[k].push(f);return()=>{h[k]=h[k].filter(x=>x!==f)}};
let bad=0,worker=null,ready=null,idle=0,have=null,ses=null;
/* the three apps share one copy; the copy an earlier version kept for this app alone is moved there, and removed only once the shared one is complete */
const find=async()=>{for(const n of [CACHE,OWN,CACHE]){if(!await caches.has(n))continue;const r=await (await caches.open(n)).match('model');if(r){const b=await r.blob();if(b.size===M.size)return b;await (await caches.open(n)).delete('model')}}return null};
async function share(){if(!await caches.has(OWN))return;const a=await caches.open(OWN),b=await caches.open(CACHE);
  if(!await b.match('model'))for(const q of await a.keys()){const r=await a.match(q);if(r&&!await b.match(q))await b.put(q,r)}
  const m=await a.match('model'),t=await b.match('model');if(m&&(!t||(await t.blob()).size!==M.size))return;await caches.delete(OWN)}
share().catch(()=>{}).then(find).then(b=>{have=!!b;return caches.keys()}).then(ks=>ks.filter(k=>k.startsWith('voice-'+window.SHELL.id+'-')&&k!==OWN).forEach(k=>caches.delete(k))).catch(()=>{if(have===null)have=false});

/* ---------- the one-time download, in parts so a cut line loses little ---------- */
async function fetchModel(progress,sig){const c=await caches.open(CACHE);let done=0;const parts=[];
  for(let i=0;i<M.parts.length;i++){const k='part'+i,want=M.parts[i];let r=await c.match(k),b=r&&await r.blob();
    for(let n=0;!b||b.size!==want;n++){if(sig.stop)throw new Error('stop');
      try{const q=await fetch(URL0+'p'+String(i).padStart(2,'0')+'.bin');if(!q.ok||!q.body)throw new Error('http');const rd=q.body.getReader(),a=[];let got=0;
        for(;;){const x=await rd.read();if(x.done)break;if(sig.stop){rd.cancel().catch(()=>{});throw new Error('stop')}a.push(x.value);got+=x.value.length;progress(done+got)}
        b=new Blob(a);if(b.size!==want)throw new Error('size');await c.put(k,new Response(b))}
      catch(e){b=null;if(sig.stop||e&&e.name==='QuotaExceededError'||n>=3)throw e;await new Promise(r=>setTimeout(r,1500*(n+1)))}}
    parts.push(b);done+=want;progress(done)}
  await c.put('model',new Response(new Blob(parts)));for(let i=0;i<M.parts.length;i++)await c.delete('part'+i);have=true;
  if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{})}
function offer(){const sig={};let busy=false;
  const d=box(`<h2>گوش دادن به فارسی را فعال کن</h2><p>یک بار فایلی حدود <b>${faN(MB)} مگابایت</b> دانلود می‌شود. بعد از آن اپ حرفت را داخل خود گوشی به متن تبدیل می‌کند؛ صدایت جایی فرستاده نمی‌شود و اینترنت هم لازم نیست.</p><div class="sh-bar" hidden><i></i></div><p class="sh-say" role="status"></p><button class="sh-main" data-sh="get">دانلود کن</button><button class="sh-sub" data-sh="no">فعلاً نه</button>`,async a=>{
    const bar=d.querySelector('.sh-bar'),say=d.querySelector('.sh-say'),main=d.querySelector('.sh-main');
    if(a==='no'){sig.stop=true;d.remove();return}
    if(a==='go'){d.remove();const b=document.querySelector('#micWrap [data-act=voice],#micWrap [data-act=mic]');if(b)b.click();return}
    if(busy)return;busy=true;main.disabled=true;main.hidden=true;bar.hidden=false;
    try{await fetchModel(n=>{bar.firstChild.style.width=(n/M.size*100).toFixed(1)+'%';say.textContent=faN(Math.round(n/1e6))+' از '+faN(MB)+' مگابایت. صفحه را باز نگه دار.'},sig);
      say.textContent='آماده است. دکمه را بزن و بگو، مثلاً «دویست و پنجاه هزار تومان ناهار».';main.textContent='شروع کن';main.dataset.sh='go';load().catch(()=>{})}
    catch(e){if(sig.stop)return;say.textContent=e&&e.name==='QuotaExceededError'?'حافظهٔ گوشی جا ندارد. کمی جا باز کن و دوباره بزن.':'دانلود قطع شد. اینترنت را ببین و دوباره بزن؛ از همان‌جا ادامه می‌دهد.';main.textContent='ادامهٔ دانلود'}
    busy=false;main.disabled=false;main.hidden=false})}

/* ---------- the recogniser ---------- */
function drop(){clearTimeout(idle);if(worker)worker.terminate();worker=null;ready=null}
function load(){clearTimeout(idle);if(ready)return ready;return ready=(async()=>{const b=await find();if(!b){have=false;throw {code:'nomodel'}}
    const u=URL.createObjectURL(b);
    try{await new Promise((res,rej)=>{const t=setTimeout(()=>rej(new Error('slow')),90000);worker=new Worker('vosk.worker.js',{type:'module'});worker.onerror=e=>{clearTimeout(t);rej(new Error(e.message||'worker'))};
      worker.onmessage=({data:m})=>{if(!m)return;if(m.event==='load'){clearTimeout(t);bad=0;res()}else if(m.event==='error'&&!m.recognizerId){clearTimeout(t);rej({code:'broken'})}else if(ses)ses.heard(m)};
      worker.postMessage({action:'set',key:'logLevel',value:-1});worker.postMessage({action:'load',wasmUrl:new URL('vosk.wasm',location.href).href,modelUrl:u})})}
    finally{URL.revokeObjectURL(u)}})().catch(async e=>{drop();if(e&&e.code==='broken'&&++bad>1){bad=0;for(const n of [CACHE,OWN])if(await caches.has(n))await (await caches.open(n)).delete('model');have=false;throw {code:'nomodel'}}throw e})}
/* what the model writes, in the spelling the app reads amounts in */
const NUM='یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|بیست|سی|چهل|پنجاه|شصت|هفتاد|هشتاد|نود|صد|دویست|سیصد|چهارصد|پانصد|ششصد|هفتصد|هشتصد|نهصد|نیم',BIG='هزار|میلیون|میلیارد';
const ISNUM=new RegExp(`^(${NUM}|یه|یکصد)$|${BIG}`);
function tidy(t){return (' '+t+' ').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(new RegExp(`\\u200c?(${BIG})\\u200c?(?=تومان|تومن|\\s)`,'g'),' $1 ').replace(new RegExp(`(${NUM})\\u200c`,'g'),'$1 ').replace(/\sیه\s+(?=هزار|میلیون|میلیارد|تومن|تومان)/g,' یک ').replace(/\s+/g,' ').trim()}

/* ---------- one recording ---------- */
const denied=()=>{const d=box(`<h2>میکروفون بسته است</h2><p>گوشی اجازهٔ میکروفون را به این اپ نداده. دوباره دکمهٔ میکروفون را بزن و <b dir="ltr">Allow</b> را انتخاب کن. اگر سؤالی نیامد، اپ را کامل ببند و دوباره باز کن.</p><button class="sh-main" data-sh="ok">باشد</button>`,()=>d.remove())};
async function record(){const s={id:'r'+Date.now(),q:[],live:false,sent:0,back:0,waiters:[],texts:0,started:Date.now()};ses=s;window.SHELL.unsure=false;
  const state=(state,reason)=>emit('s',reason?{state,reason}:{state});
  const hush=()=>{try{if(s.node)s.node.disconnect();if(s.src)s.src.disconnect()}catch(e){}if(s.stream)s.stream.getTracks().forEach(t=>t.stop());if(s.ac&&s.ac.state!=='closed')s.ac.close().catch(()=>{})};
  const end=reason=>{if(s.over)return;s.over=true;hush();clearInterval(s.tick);clearTimeout(s.guard);if(worker&&s.live)worker.postMessage({action:'remove',recognizerId:s.id});if(ses===s)ses=null;emit('p',{text:''});state('idle',reason);s.waiters.splice(0).forEach(f=>f());
    clearTimeout(idle);idle=setTimeout(()=>{if(!ses)drop()},120000)};
  s.end=end;state('starting');
  const send=f=>{s.sent++;worker.postMessage({action:'audioChunk',data:f,recognizerId:s.id,sampleRate:s.rate},[f.buffer])};
  const push=f=>{if(s.over||s.closing)return;s.total=(s.total||0)+f.length;let k=0;for(let i=0;i<f.length;i++){const a=Math.abs(f[i]);if(a>k)k=a;f[i]*=32768}s.peak=Math.max(s.peak||0,k);if(s.live)send(f);else s.q.push(f)};
  /* a number heard with little certainty is shown for checking, never saved unseen */
  const say=r=>{const w=r.result||[];let last=-1;w.forEach((x,i)=>{if(ISNUM.test(x.word))last=i});if(w.slice(0,last+1).some(x=>x.conf<.7))window.SHELL.unsure=true;
    /* "warning and five million": the word before was very likely a number too, misheard */
    if(w.some((x,i)=>i&&ISNUM.test(x.word)&&(w[i-1].word==='و'?!(i>1&&ISNUM.test(w[i-2].word)):new RegExp(`^(${BIG})`).test(x.word)&&!ISNUM.test(w[i-1].word)))||w[0]&&w[0].word==='و')window.SHELL.unsure=true;const t=tidy(r.text||'');if(t){s.texts++;s.last=Date.now();emit('f',{text:' '+t})}};
  s.heard=m=>{if(m.recognizerId!==s.id||s.over)return;if(m.event==='error'){return end('upstream_error')}
    s.back++;if(m.event==='result'&&m.result){say(m.result);/* every piece of sound gets one answer; the one after them is the last */if(s.asked&&s.back>s.sent)end('stopped')}
    else if(m.event==='partialresult'&&!s.closing){const t=tidy(m.result.partial||'');if(t){s.last=Date.now();emit('p',{text:t})}}};
  const finish=()=>{if(s.live){if(!s.asked){s.asked=true;worker.postMessage({action:'retrieveFinalResult',recognizerId:s.id})}}};
  const close=()=>{if(s.over||s.closing)return;s.closing=true;hush();emit('p',{text:s.live?'':'دارم به متن تبدیل می‌کنم…'});finish();s.guard=setTimeout(()=>end('upstream_error'),60000)};
  s.stop=()=>{if(s.over)return Promise.resolve();const w=new Promise(r=>s.waiters.push(r));if(!s.leaving){s.leaving=true;if(s.node&&s.node.port){s.flushed=close;s.node.port.postMessage('flush');setTimeout(close,300)}else close()}return w};
  const gone=()=>{if(!s.over&&!s.closing)return;end('stopped');hush();throw {code:'stopped'}};
  try{const AC=window.AudioContext||window.webkitAudioContext;s.ac=new AC();s.ac.resume().catch(()=>{});
    s.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,autoGainControl:true}});gone();
    s.rate=s.ac.sampleRate;s.src=s.ac.createMediaStreamSource(s.stream);
    try{await s.ac.audioWorklet.addModule('rec.js');gone();s.node=new AudioWorkletNode(s.ac,'rec',{numberOfOutputs:1,channelCount:1,channelCountMode:'explicit'});s.node.port.onmessage=e=>e.data==='end'?s.flushed&&s.flushed():push(e.data)}
    catch(e){if(e&&e.code==='stopped')throw e;s.node=s.ac.createScriptProcessor(4096,1,1);s.node.onaudioprocess=e=>push(new Float32Array(e.inputBuffer.getChannelData(0)))}
    s.src.connect(s.node);s.node.connect(s.ac.destination);if(s.ac.state!=='running')await s.ac.resume();if(s.over){hush();throw {code:'stopped'}}}
  catch(e){if(e&&e.code==='stopped')throw e;const no=e&&(e.name==='NotAllowedError'||e.name==='SecurityError');end(no?'dismissed':'upstream_error');if(no)denied();throw {code:no?'dismissed':'upstream_error'}}
  s.last=Date.now();state('listening');if(!worker||!s.live)emit('p',{text:''});
  /* nothing understood for a while, or far too long: stop by itself */
  s.tick=setInterval(()=>{if(s.closing)return;const quiet=Date.now()-s.last;if(s.live&&!s.texts&&!s.partial&&quiet>9000||Date.now()-s.started>90000){const none=!s.texts;s.stop().then(()=>{if(none&&!s.texts&&window.toast)window.toast(s.peak<.01?'صدایی از میکروفون نرسید. دوباره بزن و نزدیک‌تر بگو.':'چیزی نشنیدم. دوباره بزن و بگو.')})}},500);
  load().then(()=>{if(s.over)return;worker.postMessage({action:'create',recognizerId:s.id,sampleRate:s.rate});worker.postMessage({action:'set',key:'words',recognizerId:s.id,value:true});s.live=true;s.last=Date.now();s.q.splice(0).forEach(send);if(s.closing)finish()},
    e=>{end('upstream_error');if(e&&e.code==='nomodel')return offer();if(window.toast)window.toast('بخش شنیدن باز نشد. اپ را ببند و دوباره باز کن، یا بنویس.')})}
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(ses)ses.stop();else drop()}});
return {onPartial:on('p'),onFinal:on('f'),onState:on('s'),active:()=>!!ses,stop:()=>ses?ses.stop():Promise.resolve(),
  start:o=>{if(!o||o.language!=='fa')return Promise.reject({code:'unavailable'});if(ses)return Promise.resolve();
    if(have===false){offer();return Promise.reject({code:'dismissed'})}return record()}};
};
