import {prepareOwnedAutomaticJasparAppCache,prepareOwnedAutomaticJasparConsumer} from './owned-automatic-jaspar-catalog.js';
import {claimOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';
import {readOwnedWorkspaceActorControlGovernor} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
const ports=new WeakMap(),freeze=Object.freeze,abort=()=>new DOMException('App JASPAR port retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(promise,signal){return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});if(signal.aborted)stop();});}
// This cell is separate from the scoped constructor frame. Only a weak App
// budget identity survives; no Native body, scope or family is an App cache key.
function appPort(pin,budget){
 const controller=new AbortController(),value=freeze({});let cache=null,flight=null,flightFamily=null,calls=0,live=true;
 const clear=()=>{if(live||flight||calls||!pin)return;const physical=pin;pin=null;budget=null;physical.release();};
 const current=()=>live&&!controller.signal.aborted;
 const record={async prepare(options){
  calls++;
  try{
   while(!cache){
    if(!current()||options.signal?.aborted||!options.family?.isCurrent()||budget?.deref()!==readOwnedWorkspaceActorControlGovernor(options.scope,options.workspaceId))throw abort();
    if(!flight){
     const actualFamily=options.family;flightFamily=new WeakRef(actualFamily);
     // Layout/request cancellation does not cancel the App's public parse. The
     // genuine scoped family and App teardown still cancel its real producer.
     flight=prepareOwnedAutomaticJasparAppCache({family:actualFamily,scope:options.scope,workspaceId:options.workspaceId,signal:controller.signal}).then(result=>{if(!current()){result.release();throw abort();}cache=result;return result;});
    }
    const pending=flight,sameFamily=flightFamily?.deref()===options.family;
    try{await wait(pending,options.signal||controller.signal);}
    catch(error){if(sameFamily||!current()||options.signal?.aborted)throw error;}
    finally{if(flight===pending){
     // A canceled consumer does not ACK a still-running decoder. Only the
     // actual producer settlement clears the single cold-load slot.
     pending.then(()=>{if(flight===pending){flight=null;flightFamily=null;clear();}},()=>{if(flight===pending){flight=null;flightFamily=null;clear();}});
    }}
    if(!cache&&flight===pending)await pending.catch(()=>{});
   }
   if(!current()||options.signal?.aborted)throw abort();
   return await prepareOwnedAutomaticJasparConsumer(cache.value,options);
  }finally{options=null;calls--;clear();}
 }};
 ports.set(value,record);
 return freeze({value,origin:'APP-PINNED-JASPAR-PORT',sourceQualified:false,isCurrent:current,release(){if(!live)return;live=false;controller.abort();const body=cache;cache=null;body?.release();clear();}});
}
export async function prepareOwnedAutomaticJasparPort({family,scope,workspaceId,signal}={}){
 let claim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId),ticket=null,pin=null,transferred=false;
 const controller=new AbortController(),stop=()=>controller.abort(),signals=[claim.signal,family.retirementSignal,signal];family=null;claim.setCleanup(stop);
 try{
  for(const source of signals){source?.addEventListener('abort',stop,{once:true});if(source?.aborted)stop();}
  await claim.waitForAdmission();if(controller.signal.aborted||!claim.isCurrent())throw abort();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:128});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);
  const budget=readOwnedWorkspaceActorControlGovernor(scope,workspaceId);if(!budget||controller.signal.aborted||!claim.isCurrent())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const port=appPort(pin,new WeakRef(budget));pin=null;claim.complete();transferred=true;return port;
 }finally{for(const source of signals)source?.removeEventListener('abort',stop);signals.length=0;scope=null;workspaceId=null;signal=null;family=null;if(!transferred){claim.cancel();claim.release();pin?.release();}finish(ticket);ticket=null;claim=null;}
}
export async function prepareOwnedAutomaticJasparFromPort(value,options){const record=ports.get(value);value=null;if(!record)throw abort();return record.prepare(options);}