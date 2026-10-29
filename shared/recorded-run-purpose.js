// Lifecycle only: this helper grants no source identity, admission, artifact
// registration or scientific permission. Typed producers still prove origins
// and fund their own data/control allocations before publication.
export function createRecordedRunPurpose({ownerSignal,isOwnerCurrent,isCandidateCurrent}={}){
 if(!(ownerSignal instanceof AbortSignal)||typeof isOwnerCurrent!=='function'||typeof isCandidateCurrent!=='function')throw TypeError('Exact recorded owner signal and synchronous candidate/owner predicates required.');
 const controller=new AbortController();let phase='pending',consumers=0,cleanupBacking=null;
 const abort=()=>new DOMException('Recorded run purpose retired.','AbortError');
 function detach(){ownerSignal.removeEventListener('abort',retire);}
 function finish(){
  if(consumers!==0||cleanupBacking===null)return;
  const cleanup=cleanupBacking;cleanupBacking=null;phase='released';detach();controller.abort(abort());
  // State is final BEFORE user cleanup: reentrant/late releases cannot refund a
  // successor or run this captured backing cleanup twice, even if it throws.
  cleanup();
 }
 function retire(){
  if(phase==='released'||phase==='retired')return false;
  phase='retired';detach();controller.abort(abort());return true;
 }
 function isCurrent(){
  const expected=phase;if(expected!=='pending'&&expected!=='committed')return false;
  let owner=false;try{owner=isOwnerCurrent()===true;}catch{}
  if(!owner||ownerSignal.aborted){retire();return false;}
  if(phase!==expected||controller.signal.aborted)return false;
  if(expected==='pending'){
   let candidate=false;try{candidate=isCandidateCurrent()===true;}catch{}
   if(!candidate){retire();return false;}
  }
  // Predicates may synchronously retire/reenter. Never resurrect that purpose.
  return phase===expected&&!controller.signal.aborted&&!ownerSignal.aborted;
 }
 function holder(){
  consumers++;let released=false;
  return Object.freeze({isCurrent:()=>!released&&isCurrent(),release(){
   if(released)return;released=true;
   // This is a cleanup ACK, never an instruction to start asynchronous cleanup.
   // The caller first clears its aliases and completes child/renderer/download
   // cleanup. Failure or a pending cleanup promise must keep this hold alive.
   consumers--;finish();
  }});
 }
 ownerSignal.addEventListener('abort',retire,{once:true});if(ownerSignal.aborted)retire();
 return Object.freeze({
  get phase(){return phase;},get consumers(){return consumers;},signal:controller.signal,isCurrent,retire,
  cancelPending(){return phase==='pending'?retire():false;},
  // No UI writes or transfer callbacks execute here. The actual publisher must
  // validate its exact store/selection receipt and atomically publish separately.
  // Failure returns null WITHOUT accepting cleanup ownership; its candidate
  // remains the caller's responsibility. Success creates the first consumer in
  // the same synchronous transition, detaching only transient request intent.
  commit(cleanup){
   if(typeof cleanup!=='function'||arguments.length!==1)throw TypeError('One captured backing cleanup required; consumer release is a cleanup acknowledgement.');
   if(phase!=='pending'||!isCurrent()||phase!=='pending')return null;
   cleanupBacking=cleanup;phase='committed';return holder();
  },
  retain(){
   if(arguments.length!==0)throw TypeError('Consumer release acknowledges completed cleanup; no cleanup callback is accepted.');
   if(phase!=='committed'||!isCurrent()||phase!=='committed')return null;
   return holder();
  }
 });
}
