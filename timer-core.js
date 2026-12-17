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
  function timerRemaining(timer){
    return Math.max(0,timer.duration-Math.max(0,Number(timer.elapsed)||0));
  }
  function newSession(timer,now=Date.now(),run=true){
    const left=timerRemaining(timer);
    const status=left<=0?'complete':run?'running':'paused';
    return {id:timer.id,status,deadline:status==='running'?now+left:null,remaining:left};
  }
  function elapsedAt(timer,session,now=Date.now()){
    // Preserve spent time even when a timer's configured duration was shortened.
    return Math.max(0,Number(timer.elapsed)||0,timer.duration-Math.min(timer.duration,remaining(session,now)));
  }
  function toggle(session,total,now=Date.now()){
    const left=Math.min(total,remaining(session,now));
    if(left<=0||session.status==='complete')return {...session,status:'complete',remaining:0,deadline:null};
    if(session.status==='running')return {...session,status:'paused',remaining:left,deadline:null};
    return {...session,status:'running',remaining:left,deadline:now+left};
  }
  function reset(session,total){return {...session,status:'paused',remaining:total,deadline:null};}
  function progress(left,total){return Math.max(0,Math.min(100,left/total*100));}
  const api={duration,split,remaining,timerRemaining,newSession,elapsedAt,toggle,reset,progress};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.TimerCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
