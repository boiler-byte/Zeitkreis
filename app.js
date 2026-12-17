'use strict';
const Core=window.TimerCore;
const $=id=>document.getElementById(id);
const KEY='zeitkreis.state.v1';
const DEFAULT_COLOR='#c5ef85';
const TONES={chime:'Klangschale',digital:'Digital',bell:'Glocke',silent:'Lautlos'};
const COLORS=['#c5ef85','#81d9ff','#c4a4ff','#ffad89','#ff8daf'];
const START_FORMAT=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'});
const MAX_DURATION=Core.duration({days:9999,hours:23,minutes:59,seconds:59});
let storageError=false, toastTimeout, currentEdit=null, currentDelete=null, currentReset=null;
let wakeLock=null, wakePending=false, wakeFailure=false, installPrompt=null, audioContext=null, alarmNodes=[], alarmTimer=null, gongNodes=[];
let state=load();
function normalize(input){
  if(!input||!Array.isArray(input.timers))return {timers:[],active:null};
  const timers=input.timers.filter(t=>t&&typeof t.id==='string'&&typeof t.label==='string'&&Number.isInteger(t.duration)&&t.duration>=1000&&t.duration<=MAX_DURATION)
    .map(t=>({...t,color:/^#[0-9a-f]{6}$/i.test(t.color)?t.color:DEFAULT_COLOR,tone:Object.hasOwn(TONES,t.tone)?t.tone:'chime',elapsed:Number.isFinite(t.elapsed)?Math.max(0,t.elapsed):0,added:Number.isFinite(t.added)?Math.max(-t.duration,t.added):0,startedAt:typeof t.startedAt==='string'&&Number.isFinite(Date.parse(t.startedAt))?t.startedAt:null,signalInterval:Core.validInterval(t.signalInterval)?t.signalInterval:0,lastUsedAt:Number.isFinite(t.lastUsedAt)?t.lastUsedAt:Number.isFinite(Date.parse(t.startedAt))?Date.parse(t.startedAt):null}));
  let active=input.active;
  const timer=active&&timers.find(t=>t.id===active.id);
  if(!timer||!['running','paused','complete'].includes(active.status)||!Number.isFinite(active.remaining)||(active.status==='running'&&!Number.isFinite(active.deadline)))active=null;
  else {
    active={...active,remaining:Math.max(0,Math.min(Core.totalDuration(timer),active.remaining))};
    // Keep the latest start anchor across reloads. Older versions had no interval.
    if(Number.isFinite(active.lastStartedAt))timer.lastUsedAt=Math.max(timer.lastUsedAt??-Infinity,active.lastStartedAt);
    active.lastStartedAt=Number.isFinite(active.lastStartedAt)?active.lastStartedAt:active.status==='running'?Date.now():null;
    active.signalIndex=Number.isInteger(active.signalIndex)&&active.signalIndex>=0?active.signalIndex:0;
    // Recover elapsed time from the deadline after reloading, including v1/v2 data.
    timer.elapsed=Core.elapsedAt(timer,active);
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
function display(ms,round=Math.ceil){
  const {days,hours,minutes,seconds}=Core.split(ms,round);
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
  for(const timer of [...state.timers].sort(Core.byLastUse)){
    const card=document.createElement('article');card.className='timer-card';card.style.setProperty('--timer-color',timer.color);
    const stripe=document.createElement('div');stripe.className='timer-stripe';stripe.setAttribute('aria-hidden','true');
    const left=Core.timerRemaining(timer);
    const info=document.createElement('button');info.type='button';info.className='timer-info';
    info.setAttribute('aria-label',timer.label+' öffnen, '+display(left)+' verbleibend');
    card.addEventListener('click',e=>{if(!e.target.closest('.timer-controls'))openTimer(timer.id,false);});
    const name=document.createElement('span');name.className='timer-name';name.textContent=timer.label;
    const value=document.createElement('span');value.className='timer-value';value.textContent=display(left);
    const meta=document.createElement('span');meta.className='timer-meta';
    meta.textContent=(left===0?'Abgelaufen · ':timer.elapsed>0?'Pausiert · ':'')+(timer.elapsed>0||timer.added!==0?'von '+display(Core.totalDuration(timer))+' · ':'')+TONES[timer.tone]+(timer.signalInterval?' · Gong alle '+timer.signalInterval+' s':'');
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
  const timer={id:uuid(),label:nextLabel(),duration,elapsed:0,added:0,startedAt:null,lastUsedAt:null,signalInterval:0,color:COLORS[state.timers.length%COLORS.length],tone:'chime'};
  state.timers.push(timer);save();renderList();toast(timer.label+' erstellt');
});
const editForm=$('editForm');
function updateColors(){const color=editForm.elements.color.value.toLowerCase();document.querySelectorAll('.swatch').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===color)));}
function editTimer(id){
  const timer=getTimer(id);if(!timer)return;
  currentEdit=id;editForm.elements.label.value=timer.label;fillDuration(editForm,timer.duration);editForm.elements.color.value=timer.color;editForm.elements.tone.value=timer.tone;editForm.elements.signalInterval.value=timer.signalInterval;$('previewTone').disabled=timer.tone==='silent';$('editError').textContent='';updateColors();$('editDialog').showModal();
}
document.querySelectorAll('.swatch').forEach(b=>b.addEventListener('click',()=>{editForm.elements.color.value=b.dataset.color;updateColors();}));
editForm.elements.color.addEventListener('input',updateColors);
editForm.addEventListener('input',()=>$('editError').textContent='');
editForm.elements.tone.addEventListener('change',()=>{$('previewTone').disabled=editForm.elements.tone.value==='silent';});
function saveEditedTimer(asCopy){
  if(!editForm.reportValidity())return;
  const timer=getTimer(currentEdit);if(!timer||state.active){$('editDialog').close();return;}
  const duration=formDuration(editForm),label=editForm.elements.label.value.trim();
  if(!label||!duration){$('editError').textContent='Bitte ein Label und eine Dauer von mindestens einer Sekunde angeben.';return;}
  const signalInterval=Number(editForm.elements.signalInterval.value);
  if(!Core.validInterval(signalInterval)||editForm.elements.signalInterval.value===''){$('editError').textContent='Bitte 0 bis 300 Sekunden in 5er-Schritten eingeben.';return;}
  const settings={duration,label,color:editForm.elements.color.value,tone:editForm.elements.tone.value,signalInterval};
  if(asCopy){
    const copy=Core.resetTimer({id:uuid(),lastUsedAt:null,...settings});
    state.timers.push(copy);
  }else {Object.assign(timer,settings);timer.added=Math.max(-timer.duration,timer.added);}
  save();renderList();$('editDialog').close();toast(asCopy?'Neuer Timer erstellt':'Änderungen gespeichert');
}
editForm.addEventListener('submit',e=>{e.preventDefault();saveEditedTimer(false);});
$('createCopy').addEventListener('click',()=>saveEditedTimer(true));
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
function stopGong(){
  for(const node of gongNodes){try{node.stop();}catch{}}
  gongNodes=[];
}
function playGong(){
  if(!audioContext||audioContext.state!=='running')return false;
  stopGong();
  try{
    const start=audioContext.currentTime+.02;
    // Single struck gong, with an inharmonic metallic overtone tail.
    for(const [freq,level,decay] of [[196,.16,1.9],[298,.065,1.45],[427,.043,1.1],[623,.022,.7]]){
      const osc=audioContext.createOscillator(),gain=audioContext.createGain();
      osc.type='sine';osc.frequency.value=freq;
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(level,start+.035);
      gain.gain.exponentialRampToValueAtTime(.0001,start+decay);
      osc.connect(gain);gain.connect(audioContext.destination);
      osc.start(start);osc.stop(start+decay+.02);gongNodes.push(osc);
    }
    return true;
  }catch{stopGong();return false;}
}
function checkInterval(timer,now){
  const session=state.active;
  const index=Core.dueSignalIndex(session,timer.signalInterval,now);
  if(index<=session.signalIndex)return;
  // Wall-clock indexing prevents missed/duplicate beats and avoids a burst
  // of old gongs after background throttling. Do not shift the rhythm.
  session.signalIndex=index;
  // A tab with no unlocked audio must not consume another tab's audible gong.
  if(playGong()){persistElapsed();save();}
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
  const now=Date.now();
  state.active=Core.newSession(timer,now,run);
  if(state.active.status==='running'){Core.markStarted(timer,now);unlockAudio();}
  save();syncView();
}
function persistElapsed(){
  const timer=activeTimer();
  if(timer)timer.elapsed=Core.elapsedAt(timer,state.active);
}
function endSession(){
  // Returning to the list pauses and releases the active timer, never resets it.
  persistElapsed();stopAlarm();stopGong();state.active=null;save();releaseWake();syncView();renderList();document.title='Zeitkreis – Timer';
}
function completeTimer(timer){
  if(!state.active||state.active.status!=='running')return;
  stopGong();state.active={...state.active,status:'complete',remaining:0,deadline:null};
  persistElapsed();save();releaseWake();if(timer.tone!=='silent')playSignal(timer.tone);
}
function syncView(){
  const timer=activeTimer();
  if($('resetDialog').open&&(!timer||currentReset!==timer.id))$('resetDialog').close();
  if(!timer){
    $('overview').hidden=false;$('focus').hidden=true;document.body.classList.remove('no-scroll');lastSecond=null;lastStatus=null;lastDeadline=null;releaseWake();document.title='Zeitkreis – Timer';return;
  }
  $('overview').hidden=true;$('focus').hidden=false;document.body.classList.add('no-scroll');$('focus').style.setProperty('--timer-color',timer.color);$('focus').style.setProperty('--timer-ink',contrast(timer.color));$('focusLabel').textContent=timer.label;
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
  const total=Core.totalDuration(timer);
  const now=Date.now();
  let left=Math.min(total,Core.remaining(state.active,now));
  if(state.active.status==='running'&&left<=0){completeTimer(timer);left=0;}
  const status=state.active.status;
  $('subtractMinute').disabled=left<=0;
  if(status==='running')checkInterval(timer,now);
  $('ring').style.setProperty('--progress',Core.progress(left,total)+'%');
  const elapsedText=display(Core.elapsedAt(timer,state.active),Math.floor);
  if($('elapsedDisplay').textContent!==elapsedText)$('elapsedDisplay').textContent=elapsedText;
  const startText=timer.startedAt?START_FORMAT.format(new Date(timer.startedAt)):timer.elapsed>0||state.active.status==='running'?'Nicht erfasst':'Noch nicht gestartet';
  if($('startDisplay').textContent!==startText)$('startDisplay').textContent=startText;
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
    const btn=$('ring'),glyph=$('toggleIcon');
    btn.disabled=status==='complete';
    glyph.innerHTML=status==='running'?'<span class="pause-icon"></span>':'<span class="play-icon"></span>';
    const action=status==='running'?'Pausieren':status==='paused'?'Starten oder fortsetzen':'Zeit abgelaufen. Zurücksetzen oder eine Minute hinzufügen.';
    btn.setAttribute('aria-label',action);btn.title=action;
    $('finishTime').textContent=status==='running'?formatEnd(state.active.deadline):status==='paused'?'Timer ist pausiert':'Zurücksetzen oder +1 Minute hinzufügen';
    updateWakeBadge();
  }
}
$('ring').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;
  tick();if(state.active.status==='complete')return;
  unlockAudio();stopAlarm();stopGong();
  const now=Date.now();
  const next=Core.toggle(state.active,Core.totalDuration(timer),now);
  if(next.status==='complete'&&state.active.status==='running'){completeTimer(timer);tick();return;}
  state.active=next;if(next.status==='running')Core.markStarted(timer,now);persistElapsed();save();tick();
  if(state.active.status==='running'){requestWake();}else releaseWake();
});
$('resetTimer').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;
  currentReset=timer.id;$('resetDialog').showModal();
});
$('confirmReset').addEventListener('click',()=>{
  const timer=activeTimer();
  if(!timer||timer.id!==currentReset){$('resetDialog').close();return;}
  stopAlarm();stopGong();Core.resetTimer(timer);
  state.active=Core.reset(state.active,timer.duration);save();releaseWake();tick();$('resetDialog').close();
});
$('resetDialog').addEventListener('close',()=>{currentReset=null;});
$('subtractMinute').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;
  tick();if(state.active.status==='complete')return;
  const wasRunning=state.active.status==='running';
  const next=Core.subtractMinute(timer,state.active);
  if(wasRunning&&next.status==='complete'){completeTimer(timer);tick();return;}
  state.active=next;save();tick();
  if(state.active.status!=='running')releaseWake();
});
$('addMinute').addEventListener('click',()=>{
  const timer=activeTimer();if(!timer)return;
  tick();stopAlarm();
  state.active=Core.addMinute(timer,state.active);
  save();tick();if(state.active.status==='running')requestWake();else releaseWake();
});
$('exitFocus').addEventListener('click',endSession);
$('muteAlarm').addEventListener('click',stopAlarm);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){tick();requestWake();}else {if(state.active){persistElapsed();save();}releaseWake();}});
window.addEventListener('pageshow',()=>{tick();requestWake();});
window.addEventListener('storage',e=>{
  if(e.key!==KEY)return;
  const previous=state.active;
  state=load();if(!state.active||state.active.status!=='complete'||previous?.id!==state.active.id)stopAlarm();
  if(!state.active||state.active.status!=='running'||previous?.id!==state.active.id||previous?.lastStartedAt!==state.active.lastStartedAt)stopGong();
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
