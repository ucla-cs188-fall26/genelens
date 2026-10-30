import {readNativeComputationRun} from './owned-computation-run-source.js';
import {readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {createDownloadLinkConsumer} from './download-link-consumer.js';

const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded archive exceeds accounting capacity.'),{name:'ResourceLimitError'});return value;};
const abort=()=>new DOMException('Recorded archive export retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// Export the FULL original native snapshot. Restoring a manifest/session would
// discard job identity, context, status history and unknown archival fields.
export async function prepareOwnedRecoveredRunDownload({workspaceId,runId,action,scope,isCurrent,signal}={}){
 if(!['optimization','research','generation'].includes(action)||typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original recorded archive export owner required.');
 let authority=readOwnedNavigationActorPurpose(scope,workspaceId);
 if(!authority)throw Object.assign(Error('Recorded archive export is unavailable.'),{name:'UnpreparableInputError'});
 let source=null,ticket=null,pin=null,text=null,blob=null,url=null,name=null,transferred=false;
 const current=()=>authority?.isCurrent()===true&&isCurrent?.()===true&&!signal?.aborted;
 const cleanup=()=>{
  // A failed native revoke retains the full source and its funding for retry.
  if(url)URL.revokeObjectURL(url);url=null;blob=null;text=null;name=null;isCurrent=null;
  source?.release();source=null;authority?.release();authority=null;pin?.release();pin=null;
 };
 try{
  signal=signal?AbortSignal.any([signal,authority.retirementSignal]):authority.retirementSignal;
  source=await readNativeComputationRun({workspaceId,runId,scope,signal,isCurrent:current});
  if(source.snapshot.action!==action||action==='generation'&&source.snapshot.provider!=='local-generation')throw Object.assign(Error('Recorded archive action does not match the selected run.'),{name:'UnpreparableInputError'});
  const shape=source.counts;
  const units=integer(6*shape.stringUnits+6*shape.totalOwnKeyUnits+64*shape.totalOwnKeys+128*(shape.objects+shape.arrays)+2*(shape.maxDepth+8)*shape.totalOwnKeys+2*runId.length+4096);
  const retainedBytes=integer(8*units+8192);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(12*units+8192),retainedBytes,rowSlots:128,keySlots:64}});
  await wait(ticket.ready,signal);if(!current()||!source.isCurrent())throw abort();
  pin=ticket.retainPhysical({token:Object.freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:64,keySlots:0}});
  name='biolens-run-'+runId+'.json';text=JSON.stringify(source.snapshot,null,2);blob=new Blob([text],{type:'application/json'});
  if(!current()||!source.isCurrent())throw abort();url=URL.createObjectURL(blob);
  let released=false;
  const packet=Object.freeze({get url(){return released?null:url;},isCurrent:()=>!released&&current()&&source.isCurrent(),release(){if(released)return;cleanup();released=true;}});
  const consumer=createDownloadLinkConsumer(packet,name);transferred=true;return consumer;
 }finally{if(!transferred)cleanup();finish(ticket);ticket=null;}
}
