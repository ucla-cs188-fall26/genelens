import {EVIDENCE_LANES_PER_PAGE} from '../shared/evidence-lane-pages.js';
import {sceneSignalObservationCurrent,readSceneSignalObservation,retireSceneSignalObservation,releaseSceneSignalObservation,acknowledgeSceneSignalObservation,sceneSignalObservationReleased,sceneSignalObservationGate,sceneSignalObservationSourceIdentity,sceneSignalObservationBounds,retainSceneSignalObservation,sceneSignalObservationSuccessorIdentity} from './scene-signal-observation.js';
const outputs=new WeakMap(),tokens=new WeakMap();
export const signalObservationOwner=output=>outputs.get(output)?.token??null;
export const signalObservationVisualGate=output=>{const record=outputs.get(output);return record?.gate??sceneSignalObservationGate(record?.scope?.snapshot);};
/** Only committed visible lanes request optional observation work. This manager
 * owns no scientific source authority: the native constructor independently
 * checks the original producer receipt and retains its actual native parent. */
export function createSignalObservationManager({prepare,changed,root}={}){
 // One fallback handle per admitted visible lane, within its existing control
 // envelope; rapid source commits transfer that same handle instead of keeping
 // a history. Numeric rows remain in the original paid observation, never here.
 const scopes=new Set(),visibleScopes=new Set(),snapshots=new Set(),fallbacks=new Map();let disposed=false,visible=0;
 function releaseFallback(s){const token=s.fallback;if(!token)return;s.fallback=null;const count=fallbacks.get(token)-1;if(count)fallbacks.set(token,count);else fallbacks.delete(token);const hold=s.fallbackHold;s.fallbackHold=null;hold?.release();}
 function cancel(s){const p=s.pending;s.pending=null;if(p)s.captured=null;p?.abort();}
 function prune(s){for(const token of s.snapshots)if(sceneSignalObservationReleased(token)){s.snapshots.delete(token);snapshots.delete(token);}}
 function retire(s){if(!s?.active)return;s.active=false;cancel(s);releaseFallback(s);for(const token of s.snapshots)if(!fallbacks.has(token))retireSceneSignalObservation(token);s.track=null;s.scaleTrack=null;s.identity=null;s.output=null;s.captured=null;}
 function capture(s){
  if(disposed||!s.active||!s.visible||s.pending||typeof prepare!=='function')return;
  prune(s);if(s.snapshots.size>=2)return; // One observed role plus one candidate, including delayed DOM consumers.
  let output=s.output?.deref();if(!output||output===s.captured?.deref())return;
  const controller=new AbortController();s.pending=controller;s.captured=new WeakRef(output);
  // prepare clears its original output alias before its first admission await.
  let pending;try{pending=prepare(s.track,output,{limit:s.limit,signal:controller.signal,presentation:true});}catch{if(s.pending===controller)s.pending=null;output=null;return;}
  output=null;
  Promise.resolve(pending).then(token=>{
   const exactPending=s.pending===controller;if(exactPending)s.pending=null;
   if(!token){if(exactPending&&!s.snapshot)s.captured=null;return;}
   if(disposed||!s.active||controller.signal.aborted){retireSceneSignalObservation(token);releaseSceneSignalObservation(token);return;}
   snapshots.add(token);s.snapshots.add(token);
   const old=s.snapshot;s.snapshot=token;s.identity=sceneSignalObservationSourceIdentity(token);
   if(old)releaseSceneSignalObservation(old);
   changed?.();
  },()=>{if(s.pending===controller)s.pending=null;});
 }
 const sourceIdentity=track=>{try{return prepare?.sourceIdentity?.(track)??null;}catch{return null;}};
 // Only an already observed original loan can bridge to the exact successor
 // named by its producer. This never supplies a scientific projection gate.
 const observedToken=s=>s?.snapshot&&sceneSignalObservationCurrent(s.snapshot)?s.snapshot:s?.fallback&&sceneSignalObservationCurrent(s.fallback)?s.fallback:null;
 const fitsLimit=(s,entry)=>s.limit===entry.limit||Number.isSafeInteger(entry.limit)&&entry.limit>0&&observedToken(s)&&sceneSignalObservationBounds(observedToken(s)).rowCount<=entry.limit;
 const sameShape=(s,entry)=>fitsLimit(s,entry)&&s.maximumProvided===entry.maximumProvided&&Object.is(s.maximumValue,entry.maximumValue)&&s.scaleTrack===s.track&&entry.scaleTrack===entry.track&&s.track.kind===entry.track.kind&&s.track.type===entry.track.type&&s.track.scaleLock===entry.track.scaleLock&&s.track.sharedScale===entry.track.sharedScale&&s.track.units===entry.track.units&&s.track.metadata?.units===entry.track.metadata?.units;
 const successor=(s,identity)=>identity!==null&&observedToken(s)&&sceneSignalObservationSuccessorIdentity(observedToken(s))===identity;
 const matches=(s,entry)=>s?.active&&fitsLimit(s,entry)&&s.maximumProvided===entry.maximumProvided&&Object.is(s.maximumValue,entry.maximumValue)&&(s.track===entry.track&&s.scaleTrack===entry.scaleTrack||s.identity!==null&&(s.identity===sourceIdentity(entry.track)||successor(s,sourceIdentity(entry.track)))&&sameShape(s,entry));
 // A committed candidate may hold the observed predecessor before the child
 // moves its visible demand to that candidate. Another publication can arrive
 // in between; it must find this same paid role rather than erase it.
 const find=entry=>{const identity=sourceIdentity(entry.track);if(identity===null)return null;for(const s of scopes)if(s.active&&(s.visible||s.fallback)&&(s.identity===identity||successor(s,identity))&&sameShape(s,entry))return s;return null;};
 return {
  find,matches,
  sourceCurrent(s,track){return typeof prepare?.sourceIdentity!=='function'||!s||s.identity===null||s.identity===sourceIdentity(track);},
  obtain(entry,prior){
   prior=prior??find(entry);
   if(prior&&prior.active&&prior.track===entry.track&&prior.limit===entry.limit&&prior.scaleTrack===entry.scaleTrack&&prior.maximumProvided===entry.maximumProvided&&Object.is(prior.maximumValue,entry.maximumValue))return prior;
   const equivalent=prior?.active&&prior.identity!==null&&prior.identity===sourceIdentity(entry.track)&&sameShape(prior,entry);if(equivalent){if(prior.limit!==entry.limit){cancel(prior);prior.limit=entry.limit;prior.output=null;prior.captured=null;}prior.track=entry.track;prior.scaleTrack=entry.scaleTrack;return prior;}
   const identity=sourceIdentity(entry.track),fallback=prior?.active&&sameShape(prior,entry)&&successor(prior,identity)?observedToken(prior):null;
   const fallbackHold=fallback?retainSceneSignalObservation(fallback):null;
   if(fallbackHold)fallbacks.set(fallback,(fallbacks.get(fallback)||0)+1);
   retire(prior);
   const s={active:true,identity,track:entry.track,limit:entry.limit,scaleTrack:entry.scaleTrack,maximumProvided:entry.maximumProvided,maximumValue:entry.maximumValue,visible:0,output:null,captured:null,pending:null,snapshot:null,fallback:fallbackHold?fallback:null,fallbackHold,snapshots:new Set(),token:Object.freeze({})};
   scopes.add(s);tokens.set(s.token,{manager:this,scope:s});return s;
  },
  ready(s,output){if(!s?.active||s.track.status==='waiting'&&s.track.features?.length===0)return;s.output=new WeakRef(output);outputs.set(output,{token:s.token,scope:s,gate:null});capture(s);},
  cancelPending(){for(const s of scopes)cancel(s);},
  retire,
  request(token){const data=tokens.get(token),s=data?.scope;if(disposed||data?.manager!==this||!s?.active||!s.visible&&visible>=EVIDENCE_LANES_PER_PAGE)return()=>{};if(s.visible++===0){visible++;visibleScopes.add(s);}capture(s);let released=false;return()=>{if(released)return;released=true;if(--s.visible===0){visible--;visibleScopes.delete(s);cancel(s);s.captured=null;/* Actual child removal is an ACK, not source revocation. */if(s.snapshot){releaseSceneSignalObservation(s.snapshot);s.snapshot=null;}}};},
  acknowledgeOwner(token){const d=tokens.get(token);if(d?.manager!==this)return;for(const value of d.scope.snapshots){if(!fallbacks.has(value))acknowledgeSceneSignalObservation(value,root);if(sceneSignalObservationReleased(value)){d.scope.snapshots.delete(value);snapshots.delete(value);}}},
  observed(s,min,max){
   if(!s?.active||!s.visible&&!s.fallback)return null;
   const token=observedToken(s);if(!token)return null;
   const value=readSceneSignalObservation(token,root,min,max);if(!value)return null;
   const output={...s.track,...value,overflow:[],truncated:0,visibleCount:value.features.length};
   outputs.set(output,{token:s.token,gate:value.visualGate});return {output,token};
  },
  // The hook calls this after the actual scene commit. Stop retaining the old
  // role only after a genuine successor observation is accepted and that
  // committed render no longer uses the old numeric snapshot. Ready viewport
  // rows alone may still lack their independently admitted source descriptor.
  acknowledge(used=[]){const keep=new Set(used);for(const s of scopes)if(s.fallback&&s.snapshot&&sceneSignalObservationCurrent(s.snapshot)&&!keep.has(s.fallback))releaseFallback(s);for(const token of snapshots){if(!keep.has(token))acknowledgeSceneSignalObservation(token,root);if(sceneSignalObservationReleased(token))snapshots.delete(token);}for(const s of scopes)prune(s);for(const s of scopes)if(!s.active){if(s.snapshot){releaseSceneSignalObservation(s.snapshot);s.snapshot=null;}scopes.delete(s);}},
  dispose(){if(disposed)return;disposed=true;for(const s of scopes){retire(s);if(s.snapshot)releaseSceneSignalObservation(s.snapshot);}scopes.clear();visibleScopes.clear();/* Actual child ref detach acknowledges numeric aliases after parent cleanup. */}
 };
}
