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
  function newSession(timer,now=Date.now()){
    return {id:timer.id,status:'running',deadline:now+timer.duration,remaining:timer.duration};
  }
  function toggle(session,total,now=Date.now()){
    if(session.status==='running'){
      const left=remaining(session,now);
      return {...session,status:left>0?'paused':'complete',remaining:left,deadline:null};
    }
    const left=session.status==='complete'?total:remaining(session,now);
    return {...session,status:'running',remaining:left,deadline:now+left};
  }
  function reset(session,total){return {...session,status:'paused',remaining:total,deadline:null};}
  function progress(left,total){return Math.max(0,Math.min(100,left/total*100));}
  const api={duration,split,remaining,newSession,toggle,reset,progress};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.TimerCore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
