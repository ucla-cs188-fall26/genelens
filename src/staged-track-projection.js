import {isSignalTrack,signalMaximumWork,projectSignalWork,projectIntervalsWork} from './track-projection.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';
import {projectionWorkControl} from '../shared/projection-work.js';

export const trackProjectionScheduler=Object.freeze({schedule:callback=>setTimeout(callback,0),cancel:handle=>clearTimeout(handle)});

function* projection(tracks,min,max,options){
 const control=projectionWorkControl(options),result=new Map(),maxima=new Map();
 // Original consumer computed all full-track maxima before any visible filters.
 for(const track of tracks){
  control.check();yield control.flush('track-maximum-start');control.check();
  maxima.set(track.id,yield* signalMaximumWork(track.features,track,options));
 }
 for(const track of tracks){
  control.check();yield control.flush('track-start');control.check();
  const maximum=maxima.get(track.id);let visible=[];
  // Match the original ordinary Array.filter: skip holes and preserve occurrences.
  // Producers publish replacement snapshots; do not freeze or clone their records.
  if(Array.isArray(track.features)&&Object.getPrototypeOf(track.features)===Array.prototype&&!Object.hasOwn(track.features,'filter')){
   for(let index=0,length=track.features.length;index<length;index++){
    const checkpoint=control.step('track-visible-filter');if(checkpoint){yield checkpoint;control.check();}
    if(index in track.features&&evidenceOverlaps(track.features[index],min,max,track.viewportCoverage?.sourceEnd))visible.push(track.features[index]);
   }
  }else{
   // Preserve unusual custom filter semantics; arbitrary callbacks remain atomic.
   yield control.flush('track-before-custom-filter');control.check();
   visible=track.features.filter(feature=>evidenceOverlaps(feature,min,max,track.viewportCoverage?.sourceEnd));
   yield control.flush('track-after-custom-filter');control.check();
  }
  const signal=isSignalTrack(track),projected=signal?
   yield* projectSignalWork(visible,min,max,140,options):
   yield* projectIntervalsWork(visible,min,max,140,{sourceEnd:track.viewportCoverage?.sourceEnd},options);
  const overflow=Math.max(0,projected.length-300);
  result.set(track.id,{signal,visible,displayed:overflow?projected.slice(0,300):projected,overflow,maximum});
 }
 control.check();return result;
}

/** One owned continuation, no partial publication or cross-owner cache. */
export function startTrackProjection({tracks,min,max,isCurrent,scheduler=trackProjectionScheduler,workQuantum=2048,onResult,onError}){
 if(typeof isCurrent!=='function'||typeof scheduler?.schedule!=='function'||typeof scheduler?.cancel!=='function')throw TypeError('Owned projection scheduler required.');
 projectionWorkControl({workQuantum,isCurrent});
 let active=true,pending=null,work;
 const current=()=>{try{return active&&isCurrent()===true;}catch{return false;}};
 function cancel(){if(!active)return;active=false;if(pending!==null){scheduler.cancel(pending);pending=null;}work?.return();}
 function fail(error){cancel();try{onError?.(error);}catch{}}
 function step(){
  pending=null;if(!current()){cancel();return;}
  try{const next=work.next();if(!current()){cancel();return;}if(next.done){active=false;try{onResult?.(next.value);}catch{}return;}enqueue();}
  catch(error){fail(error);}
 }
 function enqueue(){
  if(!current()){cancel();return;}
  let scheduling=true,synchronous=false;
  try{pending=scheduler.schedule(()=>{if(scheduling){synchronous=true;return;}step();});scheduling=false;
   if(synchronous)fail(TypeError('Projection scheduler must defer continuations.'));
  }catch(error){scheduling=false;fail(error);}
 }
 work=projection(tracks,min,max,{workQuantum,isCurrent:current});enqueue();
 return Object.freeze({cancel});
}
