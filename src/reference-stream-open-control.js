import {referenceStreamPublicationReceiver} from './reference-stream-presentation-receiver.js';
const controls=new WeakMap();
const abort=()=>new DOMException('Reference action retired.','AbortError');
async function runOpen(handlers,args){
 let actor=handlers.statusIdentity.current?.userId,workspaceId=handlers.workRef.current?.id,auth=handlers.authIdentity.current,generation=handlers.loadGeneration.current;
 const current=()=>handlers.statusIdentity.current?.userId===actor&&handlers.workRef.current?.id===workspaceId&&handlers.authIdentity.current===auth&&handlers.loadGeneration.current===generation;
 try{handlers.stopFollowing();const pending=handlers.loadRegion(...args);generation=handlers.loadGeneration.current;await pending;if(current()){handlers.setStream(null);handlers.publishStreamReceipt(null);}return true;}
 catch(error){if(current())handlers.fail(error.message);return false;}
 finally{handlers=null;args=null;actor=null;workspaceId=null;auth=null;}
}
// Exact original P source loan, not a callback/body DTO source registrar. One
// active invocation keeps this admitted source until its local aliases clear.
export async function prepareReferenceStreamOpenControl(source,{signal}={}){
 const cell=source?.cell,receiver=referenceStreamPublicationReceiver(cell);if(!receiver||receiver!==source.receiver)throw abort();
 const pending=receiver.prepareChild(cell,Symbol('reference Open action'),{signal});source=null;
 let loan=await pending;
 try{
  if(signal?.aborted||!loan.isCurrent())throw abort();
  const record={loan,target:null,active:true,busy:false,references:1};loan=null;
  const drop=()=>{if(--record.references)return;record.target=null;const held=record.loan;record.loan=null;held.release();};
  const control=Object.freeze({invoke(){
   let target=record.target;if(!record.active||record.busy||!target?.enabled||!Number.isFinite(target.span)||target.span<=0||!record.loan?.isCurrent())return false;
   let region=record.loan.value;if(!region)return false;
   let args=[region.genome,region.chrom,region.start,region.end,target.span];region=null;record.references++;record.busy=true;
   return(async()=>{try{return await runOpen(target.handlers,args);}finally{args=null;target=null;record.busy=false;drop();}})();
  }});
  controls.set(control,{record,drop});return control;
 }finally{loan?.release();}
}
export function updateReferenceStreamOpenControl(control,target){const state=controls.get(control);if(!state?.record.active)return false;state.record.target=target;return true;}
export function retireReferenceStreamOpenControl(control){const state=controls.get(control);if(!state?.record.active)return;state.record.active=false;state.record.target=null;state.drop();}
export function createReferenceStreamOpenGate(control){const state=controls.get(control);if(!state?.record.active)return null;let current=control;control=null;return Object.freeze({invoke:()=>current?.invoke()??false,retire(){current=null;}});}
export const unavailableReferenceStreamAction=()=>false;
