import {readOwnedEvidencePreparationInput} from './use-owned-evidence-tracks.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {assertTranscriptCoercionEnvironment,TRANSCRIPT_CONTROLLER_FRAMES,countTranscriptCatalogueWork,estimateTranscriptCatalogue,parseTranscriptCatalogueWork} from '../shared/transcript-catalogue-work.js';
import {createEvidencePayloadOwnership,isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

const abort=()=>new DOMException('Transcript catalogue preparation retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();}
function wait(value,signal){
 const observed=Promise.resolve(value);
 if(signal.aborted){observed.catch(()=>{});return Promise.reject(abort());}
 return new Promise((resolve,reject)=>{
  let settled=false;
  const done=(value,error)=>{if(settled)return;settled=true;signal.removeEventListener('abort',stop);if(error)reject(error);else resolve(value);};
  const stop=()=>{if(signal.aborted)done(null,abort());};
  signal.addEventListener('abort',stop,{once:true});observed.then(value=>done(value,null),error=>done(null,error));
 });
}
async function run(work,{signal,schedule,isCurrent}){
 try{
  while(true){if(signal.aborted||!isCurrent())throw abort();const next=work.next();if(signal.aborted||!isCurrent())throw abort();if(next.done)return next.value;await wait(schedule(next.value),signal);}
 }finally{work.return();}
}
/** Additive endpoint only. App/AA and legacy catalogue reader do not call it. */
export async function prepareOwnedTranscriptCatalogue(features,{scope:providedScope,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 assertTranscriptCoercionEnvironment();
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native catalogue cancellation signal required.');
 if(typeof isCurrent!=='function'||typeof schedule!=='function')throw TypeError('Catalogue scope and scheduler functions required.');
 const priority='evidence',scope=Object.freeze({ledger:providedScope?.ledger,actorId:providedScope?.actorId,sessionToken:providedScope?.sessionToken});
 const descriptor=readOwnedEvidencePreparationInput(features,scope);
 if(!descriptor)throw Object.assign(new Error('Owned original evidence support is unavailable.'),{name:'ResourceLimitError'});
 let support,controlTicket,controlPin,derivedTicket,derivedPin,ownership,output,transferred=false;
 const controller=new AbortController(),stop=()=>{if(signal?.aborted||support?.retirementSignal.aborted)controller.abort();};
 signal?.addEventListener('abort',stop);if(signal?.aborted)stop();
 const current=()=>{
  assertTranscriptCoercionEnvironment();
  if(controller.signal.aborted||!support?.isCurrent())return false;
  let ready=false;try{ready=isCurrent()===true;}catch{}
  assertTranscriptCoercionEnvironment();
  const sourceReady=support.isCurrent();assertTranscriptCoercionEnvironment();
  return ready&&!controller.signal.aborted&&sourceReady;
 };
 try{
  support=await descriptor.acquire({signal:controller.signal});
  support.retirementSignal.addEventListener('abort',stop);if(support.retirementSignal.aborted)stop();
  if(!current())throw abort();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:TRANSCRIPT_CONTROLLER_FRAMES});
  controlTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority,reservation:envelope.reservation});
  await wait(controlTicket.ready,controller.signal);if(!current())throw abort();
  controlPin=controlTicket.retain({token:Object.freeze({}),cost:envelope.retainedCost});finish(controlTicket);controlTicket=null;
  // Full captured source/ledger qualification brackets every work slice in run.
  // Inner scalar steps read only this operation's native cancellation flag.
  const options={workQuantum,isCurrent:()=>!controller.signal.aborted};
  const counts=await run(countTranscriptCatalogueWork(features,options),{signal:controller.signal,schedule,isCurrent:current});
  const estimate=estimateTranscriptCatalogue(counts);
  derivedTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority,reservation:estimate.reservation});
  await wait(derivedTicket.ready,controller.signal);if(!current())throw abort();
  const models=await run(parseTranscriptCatalogueWork(features,options),{signal:controller.signal,schedule,isCurrent:current});
  if(!current())throw abort();
  output=Object.freeze({models,counts});
  derivedPin=derivedTicket.retain({token:output,cost:estimate.retainedCost});
  ownership=createEvidencePayloadOwnership({...scope,pin:derivedPin});derivedPin=null;finish(derivedTicket);derivedTicket=null;
  controlPin.release();controlPin=null;
  let released=false;
  const heldSupport=support,heldOwnership=ownership;
  const result=Object.freeze({models,counts,isCurrent(){
   try{assertTranscriptCoercionEnvironment();}catch{return false;}
   if(released||signal?.aborted||!heldSupport.isCurrent()||!isEvidencePayloadOwnership(heldOwnership,scope))return false;
   let ready=false;try{ready=isCurrent()===true;}catch{}
   const owned=heldSupport.isCurrent()&&isEvidencePayloadOwnership(heldOwnership,scope);
   try{assertTranscriptCoercionEnvironment();}catch{return false;}
   return ready&&!released&&!signal?.aborted&&owned;
  },release(){if(released)return;released=true;heldOwnership.release();heldSupport.release();}});
  if(!result.isCurrent()){result.release();throw abort();}
  transferred=true;return result;
 }finally{
  signal?.removeEventListener('abort',stop);support?.retirementSignal.removeEventListener('abort',stop);
  controlPin?.release();derivedPin?.release();finish(controlTicket);finish(derivedTicket);
  if(!transferred){ownership?.release();support?.release();}
 }
}
