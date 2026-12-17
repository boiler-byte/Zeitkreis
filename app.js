'use strict';
const Core=window.TimerCore;
const $=id=>document.getElementById(id);
const KEY='zeitkreis.state.v1';
const DEFAULT_COLOR='#c5ef85';
const TONES={chime:'Klangschale',digital:'Digital',bell:'Glocke',silent:'Lautlos'};
const COLORS=['#c5ef85','#81d9ff','#c4a4ff','#ffad89','#ff8daf'];
const MAX_DURATION=Core.duration({days:9999,hours:23,minutes:59,seconds:59});
let storageError=false, toastTimeout, currentEdit=null, currentDelete=null;
let wakeLock=null, wakePending=false, wakeFailure=false, installPrompt=null, audioContext=null, alarmNodes=[], alarmTimer=null;
let state=load();
function normalize(input){
  if(!input||!Array.isArray(input.timers))return {timers:[],active:null};
  const timers=input.timers.filter(t=>t&&typeof t.id==='string'&&typeof t.label==='string'&&Number.isInteger(t.duration)&&t.duration>=1000&&t.duration<=MAX_DURATION)
    .map(t=>({...t,color:/^#[0-9a-f]{6}$/i.test(t.color)?t.color:DEFAULT_COLOR,tone:Object.hasOwn(TONES,t.tone)?t.tone:'chime',elapsed:Number.isFinite(t.elapsed)?Math.max(0,t.elapsed):0}));
  let active=input.active;
  const timer=active&&timers.find(t=>t.id===active.id);
  if(!timer||!['running','paused','complete'].includes(active.status)||!Number.isFinite(active.remaining)||(active.status==='running'&&!Number.isFinite(active.deadline)))active=null;
  else {
    active={...active,remaining:Math.max(0,Math.min(timer.duration,active.remaining))};
    // Migrate the active v1 timer; preserve the saved timestamp during reload.
    if(active.status!=='running')timer.elapsed=Core.elapsedAt(timer,active);
  }
  return {timers,active};
}
function load(){
  try{return normalize(JSON.parse(localStorage.getItem(KEY)));}catch(e){storageError=true;return {timers:[],active:null};}
}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){if(!storageError){storageError=true;toast('Speicher nicht verfügbar. Änderungen bleiben nur in dieser Sitzung.');}}
}
function toast(message){
  $('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimeout);
  toastTimeout=setTimeout(()=>$('toast').hidden=true,3600);
}
function getTimer(id){return state.timers.find(t=>t.id===id);}
function activeTimer(){return state.active&&getTimer(state.active.id);}
function uuid(){return globalThis.crypto?.randomUUID?.()??'timer-'+Date.now()+'-'+Math.random().toString(36).slice(2);}
function pad(n){return String(n).padStart(2,'0');}
function display(ms){
  const {days,hours,minutes,seconds}=Core.split(ms);
  const hhmmss=pad(hours)+':'+pad(minutes)+':'+pad(seconds);
  return days?days+' T · '+hhmmss:hhmmss;
}
function formDuration(form){return Core.duration(Object.fromEntries(new FormData(form).entries()));}
function fillDuration(form,ms){const parts=Core.split(ms,Math.floor);for(const [k,v] of Object.entries(parts))form.elements[k].value=v;}
function contrast(hex){
  const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return values[0]*.2126+values[1]*.7152+values[2]*.0722>.179?'#111615':'#ffffff';
}
function iconButton(className,label,icon){
  const b=document.createElement('button');b.type='button';b.className=className;b.setAttribute('aria-label',label);b.title=label;
  const span=document.createElement('span');span.className=icon;span.setAttribute('aria-hidden','true');b.append(span);return b;
}
function renderList(){
  const list=$('timerList');list.replaceChildren();$('count').textContent=state.timers.length+' Timer';$('empty').hidden=state.timers.length>0;
  for(const timer of state.timers){
    const card=document.createElement('article');card.className='timer-card';card.style.setProperty('--timer-color',timer.color);
    const stripe=document.createElement('div');stripe.className='timer-stripe';stripe.setAttribute('aria-hidden','true');
    const left=Core.timerRemaining(timer);
    const info=document.createElement('button');info.type='button';info.className='timer-info';
    info.setAttribute('aria-label',timer.label+' öffnen, '+display(left)+' verbleibend');
    card.addEventListener('click',e=>{if(!e.target.closest('.timer-controls'))openTimer(timer.id,false);});
    const name=document.createElement('span');name.className='timer-name';name.textContent=timer.label;
    const value=document.createElement('span');value.className='timer-value';value.textContent=display(left);
    const meta=document.createElement('span');meta.className='timer-meta';
    meta.textContent=(left===0?'Abgelaufen · ':timer.elapsed>0?'Pausiert · ':'')+(timer.elapsed>0?'von '+display(timer.duration)+' · ':'')+TONES[timer.tone];
    info.append(name,value,meta);
    const controls=document.createElement('div');controls.className='timer-controls';
    const edit=iconButton('icon-button','Bearbeiten: '+timer.label,'edit-icon');edit.addEventListener('click',()=>editTimer(timer.id));
    const del=iconButton('icon-button','Löschen: '+timer.label,'trash-icon');del.addEventListener('click',()=>deleteTimer(timer.id));
    const start=iconButton('start-button',(left===0?'Öffnen':timer.elapsed>0?'Fortsetzen':'Starten')+': '+timer.label,'play-icon');
    start.style.color=contrast(timer.color);start.addEventListener('click',()=>openTimer(timer.id,true));
    controls.append(edit,del,start);card.append(stripe,info,controls);list.append(card);
  }
}
function nextLabel(){
  let n=1;while(state.timers.some(t=>t.label==='Timer '+n))n++;
  return 'Timer '+n;
}
const createForm=$('createForm');
function updatePresets(){const ms=formDuration(createForm);document.querySelectorAll('.chip').forEach(b=>{const on=Number(b.dataset.duration)*1000===ms;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});}
createForm.addEventListener('input',()=>{updatePresets();$('createError').textContent='';});
document.querySelectorAll('[data-duration]').forEach(b=>b.addEventListener('click',()=>{fillDuration(createForm,Number(b.dataset.duration)*1000);updatePresets();$('createError').textContent='';}));
createForm.addEventListener('submit',e=>{
  e.preventDefault();const duration=formDuration(createForm);
  if(!duration){$('createError').textContent='Bitte eine Dauer von mindestens einer Sekunde eingeben.';return;}
  const timer={id:uuid(),label:nextLabel(),duration,elapsed:0,color:COLORS[state.timers.length%COLORS.length],tone:'chime'};
  state.timers.push(timer);save();renderList();toast(timer.label+' erstellt');
});
const editForm=$('editForm');
function updateColors(){const color=editForm.elements.color.value.toLowerCase();document.querySelectorAll('.swatch').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===color)));}
function editTimer(id){
  const timer=getTimer(id);if(!timer)return;
  currentEdit=id;editForm.elements.label.value=timer.label;fillDuration(editForm,timer.duration);editForm.elements.color.value=timer.color;editForm.elements.tone.value=timer.tone;$('previewTone').disabled=timer.tone==='silent';$('editError').textContent='';updateColors();$('editDialog').showModal();
}
document.querySelectorAll('.swatch').forEach(b=>b.addEventListener('click',()=>{editForm.elements.color.value=b.dataset.color;updateColors();}));
editForm.elements.color.addEventListener('input',updateColors);
editForm.addEventListener('input',()=>$('editError').textContent='');
editForm.elements.tone.addEventListener('change',()=>{$('previewTone').disabled=editForm.elements.tone.value==='silent';});
editForm.addEventListener('submit',e=>{
  e.preventDefault();const timer=getTimer(currentEdit);if(!timer||state.active){$('editDialog').close();return;}
  const duration=formDuration(editForm),label=editForm.elements.label.value.trim();
  if(!label||!duration){$('editError').textContent='Bitte ein Label und eine Dauer von mindestens einer Sekunde angeben.';return;}
  Object.assign(timer,{duration,label,color:editForm.elements.color.value,tone:editForm.elements.tone.value});
  save();renderList();$('editDialog').close();toast('Änderungen gespeichert');
});
$('editDialog').addEventListener('close',()=>{stopAlarm();currentEdit=null;});
$('editDialog').addEventListener('cancel',()=>stopAlarm());
$('previewTone').addEventListener('click',async()=>{if(editForm.elements.tone.value==='silent')return;await unlockAudio();playSignal(editForm.elements.tone.value,false);});
function deleteTimer(id){
  const timer=getTimer(id);if(!timer)return;currentDelete=id;$('deleteText').textContent='„'+timer.label+'“ wird dauerhaft entfernt.';$('deleteDialog').showModal();
}
$('confirmDelete').addEventListener('click',()=>{
  if(state.active?.id===currentDelete)endSession();
  state.timers=state.timers.filter(t=>t.id!==currentDelete);save();renderList();$('deleteDialog').close();toast('Timer gelöscht');currentDelete=null;
});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
async function unlockAudio(){
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;
  try{audioContext??=new Audio();if(audioContext.state!=='running')await audioContext.resume();return audioContext.state==='running';}catch{return false;}
}
function playSignal(tone,alarm=true){
  stopAlarm();if(tone==='silent')return;
  if(!audioContext||audioContext.state!=='running'){if(alarm)toast('Signalton konnte nicht abgespielt werden.');return;}
  const patterns={
    chime:{notes:[[659,0,.7],[880,.18,.7],[988,.36,.95]],type:'sine',length:1.75},
    digital:{notes:[[880,0,.16],[880,.23,.16],[880,.46,.16],[1175,.72,.24]],type:'square',length:1.25},
    bell:{notes:[[784,0,1.1],[1568,0,.7],[784,.65,1.1],[1568,.65,.7]],type:'sine',length:2}
  };
  const pattern=patterns[tone]||patterns.chime;
  const cycles=alarm?3:1;
  for(let i=0;i<cycles;i++)for(const [freq,offset,length] of pattern.notes){
    const osc=audioContext.createOscillator(),gain=audioContext.createGain(),start=audioContext.currentTime+.035+offset+i*pattern.length;
    osc.type=pattern.type;osc.frequency.value=freq;gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(pattern.type==='square'?.035:.105,start+.025);
    gain.gain.exponentialRampToValueAtTime(.0001,start+length);
    osc.connect(gain);gain.connect(audioContext.destination);osc.start(start);osc.stop(start+length+.03);alarmNodes.push(osc);
  }
  if(alarm){$('muteAlarm').hidden=false;alarmTimer=setTimeout(()=>{$('muteAlarm').hidden=true;alarmNodes=[];},cycles*pattern.length*1000+300);}
}
function stopAlarm(){
  clearTimeout(alarmTimer);for(const oscillator of alarmNodes){try{oscillator.stop();}catch{}}
  alarmNodes=[];$('muteAlarm').hidden=true;
}
function updateWakeBadge(){
  const badge=$('wakeBadge');badge.classList.toggle('on',!!wakeLock&&!wakeLock.released);
  $('wakeText').textContent=state.active?.status!=='running'?'Wake Lock inaktiv':wakeLock&&!wakeLock.released?'Bildschirm bleibt an':!('wakeLock'in navigator)?'Wake Lock nicht unterstützt':wakeFailure?'Wake Lock nicht verfügbar':'Wake Lock wird aktiviert';
}
async function requestWake(){
  if(!state.active||state.active.status!=='running'||document.visibilityState!=='visible'||wakePending||wakeLock&&!wakeLock.released){updateWakeBadge();return;}
  if(!('wakeLock'in navigator)){updateWakeBadge();return;}
  wakePending=true;wakeFailure=false;updateWakeBadge();
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(state.active?.status!=='running'||document.visibilityState!=='visible'){await lock.release();return;}
    wakeLock=lock;lock.addEventListener('release',()=>{if(wakeLock===lock){wakeLock=null;wakeFailure=true;updateWakeBadge();}});
  }catch{wakeFailure=true;}finally{wakePending=false;updateWakeBadge();}
}
function releaseWake(){
  const lock=wakeLock;wakeLock=null;wakeFailure=false;if(lock&&!lock.released)lock.release().catch(()=>{});updateWakeBadge();
}
function openTimer(id,run=false){
  if(state.active){syncView();toast('Es ist bereits ein Timer geöffnet.');return;}
  const timer=getTimer(id);if(!timer)return;
  state.active=Core.newSession(timer,Date.now(),run);
  if(state.active.status==='running')unlockAudio();
  save();syncView();
}
function persistElapsed(){
  const timer=activeTimer();
  if(timer)timer.elapsed=Core.elapsedAt(timer,state.active);
}
function endSession(){
  // Returning to the list pauses and releases the active timer, never resets it.
  persistElapsed();stopAlarm();state.active=null;save();releaseWake();syncView();renderList();document.title='Zeitkreis – Timer';
}
function completeTimer(timer){
  if(!state.active||state.active.status!=='running')return;
  state.active={...state.active,status:'complete',remaining:0,deadline:null};
  persistElapsed();save();releaseWake();if(timer.tone!=='silent')playSignal(timer.tone);
}
function syncView(){
  const timer=activeTimer();
  if(!timer){
    $('overview').hidden=false;$('focus').hidden=true;document.body.classList.remove('no-scroll');lastSecond=null;lastStatus=null;lastDeadline=null;releaseWake();document.title='Zeitkreis – Timer';return;
  }
  $('overview').hidden=true;$('focus').hidden=false;document.body.classList.add('no-scroll');$('focus').style.setProperty('--timer-color',timer.color);$('toggleTimer').style.color=contrast(timer.color);$('focusLabel').textContent=timer.label;
  if($('editDialog').open)$('editDialog').close();
  if($('deleteDialog').open)$('deleteDialog').close();
  tick();if(state.active?.status==='running')requestWake();else releaseWake();
}
function formatEnd(deadline){
  const date=new Date(deadline),today=new Date();
  const day=date.toDateString()===today.toDateString();
  return 'Endet '+(day?'um ':'am '+new Intl.DateTimeFormat('de-DE',{day:'numeric',month:'short',year:'numeric'}).format(date)+' um ')+new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(date);
}
let lastStatus=null,lastSecond=null,lastDeadline=null;
function tick(){
  const timer=activeTimer();if(!timer)return;
  let left=Math.min(timer.duration,Core.remaining(state.active));
  if(state.active.status==='running'&&left<=0){completeTimer(timer);left=0;}
  const status=state.active.status;
  $('ring').style.setProperty('--progress',Core.progress(left,timer.duration)+'%');
  const second=Math.ceil(left/1000);
  if(lastSecond!==second||lastStatus!==status||$('countdown').dataset.timer!==timer.id){
    lastSecond=second;$('countdown').dataset.timer=timer.id;
    const {days,hours,minutes,seconds}=Core.split(left);$('daysDisplay').hidden=days===0;$('daysDisplay').textContent=days+(days===1?' Tag':' Tage');
    $('countdown').textContent=pad(hours)+':'+pad(minutes)+':'+pad(seconds);
    $('countdown').setAttribute('aria-label','Verbleibend: '+days+' Tage, '+hours+' Stunden, '+minutes+' Minuten, '+seconds+' Sekunden');
    document.title=display(left)+' · '+timer.label;
  }
  if(lastStatus!==status||lastDeadline!==state.active.deadline||$('focusStatus').dataset.timer!==timer.id){
    lastStatus=status;lastDeadline=state.active.deadline;$('focusStatus').dataset.timer=timer.id;
    $('focus').classList.toggle('completed',status==='complete');
    $('focusStatus').textContent=status==='running'?'Läuft':status==='paused'?'Pausiert':'Zeit abgelaufen';
    $('timeCaption').textContent=status==='complete'?'FERTIG':'VERBLEIBEND';
    const btn=$('toggleTimer');btn.disabled=status==='complete';if(status==='running'){btn.innerHTML='<span class="pause-icon" aria-hidden="true"></span>';btn.setAttribute('aria-label','Pausieren');btn.title='Pausieren';}
    else if(status==='paused'){btn.innerHTML='<span class="play-icon" aria-hidden="true"></span>';btn.setAttribute('aria-label','Fortsetzen');btn.title='Fortsetzen';}
    else{btn.innerHTML='<span class="play-icon" aria-hidden="true"></span>';btn.setAttribute('aria-label','Zurücksetzen erforderlich');btn.title='Zum erneuten Starten zuerst zurücksetzen';}
    $('finishTime').textContent=status==='running'?formatEnd(state.active.deadline):status==='paused'?'Timer ist pausiert':'Zum erneuten Starten zurücksetzen';
    updateWakeBadge();
  }
}
$('toggleTimer').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;
  tick();if(state.active.status==='complete')return;
  unlockAudio();stopAlarm();
  const next=Core.toggle(state.active,timer.duration);
  if(next.status==='complete'&&state.active.status==='running'){completeTimer(timer);tick();return;}
  state.active=next;persistElapsed();save();tick();
  if(state.active.status==='running'){requestWake();}else releaseWake();
});
$('resetTimer').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;stopAlarm();timer.elapsed=0;state.active=Core.reset(state.active,timer.duration);save();releaseWake();tick();
});
$('exitFocus').addEventListener('click',endSession);
$('muteAlarm').addEventListener('click',stopAlarm);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){tick();requestWake();}else releaseWake();});
window.addEventListener('pageshow',()=>{tick();requestWake();});
window.addEventListener('storage',e=>{
  if(e.key!==KEY)return;
  const previous=state.active;
  state=load();if(!state.active||state.active.status!=='complete'||previous?.id!==state.active.id)stopAlarm();
  renderList();syncView();
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install').hidden=true;toast('Zeitkreis installiert');});
$('install').addEventListener('click',async()=>{
  if(installPrompt){const prompt=installPrompt;installPrompt=null;try{await prompt.prompt();await prompt.userChoice;}catch{$('installDialog').showModal();}}
  else $('installDialog').showModal();
});
if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('install').hidden=true;
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('Offline-Modus nicht verfügbar',e)));
renderList();updatePresets();syncView();setInterval(tick,100);
if(storageError)toast('Lokaler Speicher ist nicht verfügbar.');
