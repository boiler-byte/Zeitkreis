(function(root){
  'use strict';
  function duration(parts){
    const d=Number(parts.days),h=Number(parts.hours),m=Number(parts.minutes),s=Number(parts.seconds);
    if(![d,h,m,s].every(Number.isInteger)||d<0||d>9999||h<0||h>23||m<0||m>59||s<0||s>59)return 0;
    return (((d*24+h)*60+m)*60+s)*1000;
  }
  function split(ms,round=Math.ceil){
    const total=Math.max(0,round(ms/1000));
    return {days:Math.floor(total/86400),hours:Math.floor(total/3600)%24,minutes:Math.floor(total/60)%60,seconds:total%60};
  }
  function remaining(session,now=Date.now()){
    return Math.max(0,session.status==='running'?session.deadline-now:session.remaining);
  }
  // Elapsed time is owned by each saved timer, not by the open view.
  function totalDuration(timer){
    return Math.max(0,timer.duration+(Number(timer.added)||0));
  }
  function timerRemaining(timer){
    return Math.max(0,totalDuration(timer)-Math.max(0,Number(timer.elapsed)||0));
  }
  function markStarted(timer,now=Date.now()){
    if(!timer.startedAt)timer.startedAt=new Date(now).toISOString();
    timer.lastUsedAt=now;
    return timer.startedAt;
  }
  function byLastUse(a,b){
    const value=t=>Number.isFinite(t.lastUsedAt)?t.lastUsedAt:-Infinity;
    if(value(a)===value(b))return 0;
    return value(b)>value(a)?1:-1;
  }
  function resetTimer(timer){
    timer.elapsed=0;timer.added=0;timer.startedAt=null;
    return timer;
  }
  function newSession(timer,now=Date.now(),run=true){
    const left=timerRemaining(timer);
    const status=left<=0?'complete':run?'running':'paused';
    return {id:timer.id,status,deadline:status==='running'?now+left:null,remaining:left,lastStartedAt:status==='running'?now:null,signalIndex:0};
  }
  function elapsedAt(timer,session,now=Date.now()){
    // Preserve spent time even when a timer's configured duration was shortened.
    const total=totalDuration(timer);
    return Math.max(0,Number(timer.elapsed)||0,total-Math.min(total,remaining(session,now)));
  }
  function addMinute(timer,session,now=Date.now()){
    // Extend only this run; retain the configured duration for explicit reset.
    const total=totalDuration(timer);
    const left=Math.min(total,remaining(session,now));
    timer.elapsed=elapsedAt(timer,session,now);
    timer.added=Math.max(total,timer.elapsed)+60000-timer.duration;
    const updatedLeft=left+60000;
    const running=session.status==='running'&&left>0;
    return {...session,status:running?'running':'paused',remaining:updatedLeft,deadline:running?now+updatedLeft:null};
  }
  function subtractMinute(timer,session,now=Date.now()){
    // Shorten the current run, clamped to the remaining time. No elapsed time is lost.
    const total=totalDuration(timer),left=Math.min(total,remaining(session,now));
    timer.elapsed=elapsedAt(timer,session,now);
    const reduction=Math.min(60000,left);
    const updatedLeft=left-reduction;
    timer.added=total-reduction-timer.duration;
    const status=updatedLeft<=0?'complete':session.status==='running'?'running':'paused';
    return {...session,status,remaining:updatedLeft,deadline:status==='running'?now+updatedLeft:null};
  }
  function toggle(session,total,now=Date.now()){
    const left=Math.min(total,remaining(session,now));
    if(left<=0||session.status==='complete')return {...session,status:'complete',remaining:0,deadline:null};
    if(session.status==='running')return {...session,status:'paused',remaining:left,deadline:null};
    return {...session,status:'running',remaining:left,deadline:now+left,lastStartedAt:now,signalIndex:0};
  }
  function reset(session,total){return {...session,status:'paused',remaining:total,deadline:null,lastStartedAt:null,signalIndex:0};}
  function validInterval(value){
    return Number.isInteger(value)&&value>=0&&value<=300&&value%5===0;
  }
  function dueSignalIndex(session,interval,now=Date.now()){
    // The timer's latest Play action is the anchor; no scheduling from earlier runs.
    if(!validInterval(interval)||interval===0||session.status!=='running'||!Number.isFinite(session.lastStartedAt)||now>=session.deadline)return 0;
    return Math.max(0,Math.floor((now-session.lastStartedAt)/(interval*1000)));
  }
  function progress(left,total){return total>0?Math.max(0,Math.min(100,left/total*100)):0;}
  const api={duration,split,remaining,totalDuration,timerRemaining,markStarted,byLastUse,resetTimer,newSession,elapsedAt,addMinute,subtractMinute,toggle,reset,validInterval,dueSignalIndex,progress};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.TimerCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
