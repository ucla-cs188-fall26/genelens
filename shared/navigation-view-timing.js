import {createNavigationTimingRecorder} from './navigation-timing.js';
import {observeNavigationLongTasks} from './navigation-long-tasks.js';
import {referenceTimingNow} from './reference-timing-observer.js';
const level=view=>view?.sceneLevel==='genome'?'genome':view?.sceneLevel==='chromosome'||view?.span>=5e6?'chromosome':'sequence';
/** Exact accepted view objects, never a coordinate-equality or global latest callback. */
export function createNavigationViewTiming({isCurrent,now,onRecord,source='unavailable'}={}){
 if(typeof isCurrent!=='function')throw TypeError('Current navigation lifetime required.');
 const recorder=createNavigationTimingRecorder({...(now?{now}:{}),...(onRecord?{onRecord}:{})}),owner=recorder.activate(),views=new WeakMap();let disposed=false,latest=null,longTasks=null;
 const current=()=>{try{return !disposed&&isCurrent()===true;}catch{return false;}};
 function recordView(view,previous){
  if(!current()||!view||typeof view!=='object'||!Number.isFinite(view.span)||view.span<=0)return null;
  if(latest){latest.retired=true;recorder.retire(latest.handle,'obsolete');}
  const handle=recorder.begin(owner,{lodFrom:level(previous),lodTo:level(view),intervalSize:Math.ceil(view.span),source});
  if(!handle)return null;
  const entry={handle,retired:false},active=()=>current()&&latest===entry&&!entry.retired;
  latest=entry;const observers=recorder.referenceObservers(handle);
  const capability=Object.freeze({isCurrent:active,reference:observers,
   isBaseReady:()=>active()&&recorder.readiness(handle),
   mark:stage=>active()&&recorder.mark(handle,stage),
   markEnabledLayers:value=>active()&&recorder.markEnabledLayers(handle,value),
   finalize:()=>active()&&recorder.finalize(handle),
   obsoleteCompletion:()=>recorder.obsoleteCompletion(handle)});
  views.set(view,capability);return capability;
 }
 return Object.freeze({recordView,capture:view=>current()&&view&&typeof view==='object'&&views.get(view)?.isCurrent()?views.get(view):null,
  observeLongTasks(){longTasks?.dispose();let overlap=null;const captured=observeNavigationLongTasks({isCurrent:current,onTask:(...args)=>{if(current())overlap?.onTask(...args);}});
   if(captured.snapshot().status==='observing')overlap=recorder.longTaskObserver(owner,{clock:referenceTimingNow,startedAt:captured.windowStart});
   const scoped={snapshot:captured.snapshot,dispose(){overlap?.dispose();captured.dispose();}};longTasks=scoped;return()=>scoped.dispose();},
  snapshot:()=>current()?Object.freeze({...recorder.snapshot(owner),...(longTasks?{longTasks:longTasks.snapshot()}:{})}):Object.freeze({status:'unavailable'}),
  dispose(){if(disposed)return;disposed=true;if(latest)latest.retired=true;longTasks?.dispose();recorder.dispose();}});
}
