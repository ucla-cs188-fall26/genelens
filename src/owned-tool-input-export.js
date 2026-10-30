import {workspaceFieldStore} from './workspace-field-owner.js';
import {readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
const freeze=Object.freeze;
const abort=()=>new DOMException('Original tool input export retired.','AbortError');
const unavailable=()=>Object.assign(Error('Exact live tool input receipt required.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Raw input export exceeds accounting capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// PRIVATE exact live field, including invalid JSON. This is a read/export
// purpose, available to native viewers too; it grants no run/write authority.
// No caller text/entry/Blob/URL, default field or result session can enter.
export async function prepareOwnedEditableToolInputExport({workspaceId,panel,kind,receipt,scope,isCurrent,signal}={}){
 if(typeof workspaceId!=='string'||!['optimization','research'].includes(panel)||typeof kind!=='string'||!kind||typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Actual live tool input owner required.');
 // Permission/abort/entry observers are fixed request scaffolding, as in
 // native source admission. They carry no copied raw string before a grant;
 // the control reservation funds their metadata once admitted. This is not a
 // whole-heap pre-grant claim. Genuine actor authority precedes field reads.
 let owner=readOwnedNavigationActorPurpose(scope,workspaceId);if(!owner)throw unavailable();if(signal?.aborted){owner.release();throw abort();}
 let capture=null,unsubscribe=null,control=null,ticket=null,metadata=null,pin=null,text=null,name=null,blob=null,url=null,transferred=false;
 const controller=new AbortController(),stop=()=>{controller.abort();const held=capture;capture=null;unsubscribe?.();unsubscribe=null;held?.release();};signal?.addEventListener('abort',stop,{once:true});owner.retirementSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||owner.retirementSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=owner?.isCurrent()===true&&capture?.isCurrent()===true&&isCurrent?.()===true&&owner.isCurrent()&&capture.isCurrent();}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{
  // Revocation must precede alias clearing/refund. A failed native revoke keeps
  // every debit and alias and allows the actual consumer to retry release().
  if(url)URL.revokeObjectURL(url);url=null;blob=null;text=null;name=null;isCurrent=null;receipt=null;
  unsubscribe?.();unsubscribe=null;capture?.release();capture=null;
  signal?.removeEventListener('abort',stop);const heldOwner=owner;owner=null;heldOwner?.retirementSignal.removeEventListener('abort',stop);heldOwner?.release();
  const heldPin=pin,heldMetadata=metadata;pin=null;metadata=null;heldPin?.release();heldMetadata?.release();workspaceId=null;panel=null;kind=null;scope=null;signal=null;
 };
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:integer(workspaceId.length+panel.length+kind.length),aliasCount:8});control=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  capture=workspaceFieldStore.inspectEditableToolInput(workspaceId,panel,kind,receipt);receipt=null;if(!capture||capture.actorId!==scope.actorId)throw unavailable();unsubscribe=capture.subscribe(()=>{current();});
  await wait(control.ready,controller.signal);check();
  const N=capture.text.length,F=integer(kind.length+(panel==='optimization'?8:0)+11),origin=globalThis.location?.origin,U=integer((typeof origin==='string'?origin.length:9)+128),units=integer(N+F+U),retainedBytes=integer(8*units+8192),transientBytes=integer(12*units+8192);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes,retainedBytes,rowSlots:128,keySlots:64}});await wait(ticket.ready,controller.signal);check();
  // Same original filename and application/json Blob; no parse, stringify,
  // migration, normalization or persistence of the raw editable input.
  metadata=control.retainPhysical({token:freeze({}),cost:envelope.retainedCost});pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:64,keySlots:0}});
  text=capture.text;name=(panel==='optimization'?'biolens-':'')+kind+'-input.json';blob=new Blob([text],{type:'application/json'});check();url=URL.createObjectURL(blob);
  let released=false,releasing=false;const output=freeze({origin:'PRIVATE-LIVE-TOOL-INPUT',sourceQualified:false,get text(){return released?null:text;},get name(){return released?null:name;},get blob(){return released?null:blob;},get url(){return released?null:url;},retirementSignal:controller.signal,isCurrent:()=>!released&&current(),release(){if(released||releasing)return;releasing=true;stop();try{cleanup();released=true;}finally{releasing=false;}}});transferred=true;return output;
 }finally{if(!transferred){stop();cleanup();}finish(ticket);finish(control);ticket=null;control=null;}
}
