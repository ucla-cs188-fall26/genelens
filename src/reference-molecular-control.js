import {createSequenceBaseLookup} from '../shared/sequence-navigation.js';
import {guideReferenceMatch} from '../shared/guide-geometry.js';
import {hasReferenceCanvasLease} from './reference-stream-presentation-receiver.js';
function currentGate(reference){return()=>{const own=reference.deref();if(!own?.active)return false;if(own.loan?.isCurrent()===true)return true;own.release();return false;};}
const retired=()=>new DOMException('Reference rendering retired.','AbortError');

// Takes ownership of one already captured, genuine Canvas incarnation. The
// original lookup and guide matcher execute privately under that same loan.
export async function prepareReferenceMolecularControl(loan,cell,{actorId,signal}={}){
 if(!hasReferenceCanvasLease(loan,cell)||!loan.isCurrent())throw retired();
 let grant,state,stop;
 try{
  let header=loan.value;
  if(!header)throw retired();
  const genome=header.genome,chrom=header.chrom;header=null;
  grant=await loan.prepareRenderControl({actorId,genome,chrom,signal});
  if(signal?.aborted||!loan.isCurrent())throw retired();
  state={loan,grant,active:true,calls:0,lookup:null};loan=null;grant=null;
  const weak=new WeakRef(state);
  const finish=()=>{
   if(state.active||state.calls)return;
   state.lookup=null;const held=state.loan,pin=state.grant;state.loan=null;state.grant=null;
   if(stop)held?.retirementSignal?.removeEventListener('abort',stop);
   stop=null;pin?.release();held?.release();
  };
  const release=()=>{state.active=false;finish();};
  state.release=release;
  const current=currentGate(weak);
  stop=release;state.loan.retirementSignal?.addEventListener('abort',stop,{once:true});
  if(!current())throw retired();
  let source=state.loan.value;
  state.lookup=createSequenceBaseLookup({genome,chrom,start:0,sequence:'',browsingReference:true},source,{actorId});source=null;
  const invoke=callback=>{
   if(!current())return null;
   state.calls++;
   try{return callback();}finally{state.calls--;finish();}
  };
  return Object.freeze({isCurrent:current,release,
   readBase(coordinate){return invoke(()=>{
    const result=state.lookup(coordinate);
    // This object is newly returned by the ORIGINAL lookup. Replace only its
    // closure-bearing currentness fence with a weak, absorbing capability.
    if(Object.hasOwn(result,'isCurrent'))result.isCurrent=current;
    return result;
   });},
   matchGuide(guide,geometry){return invoke(()=>guideReferenceMatch(guide,geometry,state.loan.value));},
  });
 }catch(error){if(state){state.active=false;state.lookup=null;const held=state.loan,pin=state.grant;state.loan=null;state.grant=null;if(stop)held?.retirementSignal?.removeEventListener('abort',stop);stop=null;pin?.release();held?.release();}throw error;}
 finally{grant?.release();loan?.release();}
}
