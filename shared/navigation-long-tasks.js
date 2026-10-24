import {referenceTimingNow} from './reference-timing-observer.js';

// Bounded local aggregate only: never retain task names, attribution, URLs,
// sequence, IDs or entry objects. This is a session window, not app attribution.
export function observeNavigationLongTasks({isCurrent,Observer=globalThis.PerformanceObserver,now=referenceTimingNow,onTask=null}={}){
 let observer,active=true,accepting=false,status='unavailable',count=0,totalDurationMs=0,maxDurationMs=0,discardedEntries=0;
 const current=()=>{try{return active&&isCurrent?.()===true;}catch{return false;}};
 const unavailable=()=>Object.freeze({status:'unavailable',count:null});
 let started;
 try{
  if(!current()||typeof Observer!=='function'||!Observer.supportedEntryTypes?.includes('longtask'))throw Error();
  started=now();if(!Number.isFinite(started)||started<0)throw Error();
  observer=new Observer(list=>{
   if(!accepting||!current())return;
   try{
    const entries=list.getEntries();let added=0,total=0,maximum=0,dropped=Math.max(0,entries.length-256);
    for(let index=0;index<Math.min(entries.length,256);index++){
     const entry=entries[index],type=entry.entryType,start=entry.startTime,duration=entry.duration;
     if(type!=='longtask'||!Number.isFinite(start)||start<started||!Number.isFinite(duration)||duration<50){dropped++;continue;}
     added++;total+=duration;maximum=Math.max(maximum,duration);
     if(current()&&typeof onTask==='function')onTask(start,duration);
    }
    if(!current())return;
    if(!Number.isSafeInteger(count+added)||!Number.isFinite(totalDurationMs+total)||!Number.isSafeInteger(discardedEntries+dropped))throw Error();
    count+=added;totalDurationMs+=total;maxDurationMs=Math.max(maxDurationMs,maximum);discardedEntries+=dropped;
   }catch{status='unavailable';try{observer?.disconnect();}catch{}}
  });
  status='observing';accepting=true;observer.observe({type:'longtask',buffered:false});
 }catch{status='unavailable';try{observer?.disconnect();}catch{}}
 return Object.freeze({windowStart:status==='observing'?started:null,snapshot:()=>current()&&status==='observing'?Object.freeze({status,count,totalDurationMs,maxDurationMs,discardedEntries,countsAreLowerBounds:true,scope:'Browser session observation window; no per-navigation or app-origin attribution'}):unavailable(),
  dispose(){active=false;try{observer?.disconnect();}catch{}}});
}
