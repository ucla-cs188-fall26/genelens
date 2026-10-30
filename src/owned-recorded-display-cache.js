import {isOwnedRecordedInspectionPublisher} from './owned-recorded-inspection-publisher.js';
import {readOwnedCanonicalWorkspaceStateSource,readOwnedWorkspaceHistorySource,readOwnedPrivateWorkspaceHistorySource} from './owned-workspace-publication.js';
import {prepareOwnedCanonicalRecordedDisplayState,prepareOwnedPrivateCurrentRecordedDisplayState,prepareOwnedHistoricalRecordedDisplayState,prepareOwnedCurrentNavigationDisplayState,readOwnedRecordedDisplayState} from './owned-recorded-display-state.js';
import {prepareOwnedHistoricalWorkspace,prepareOwnedPrivateHistoricalWorkspace,prepareOwnedPrivateCurrentHistoricalWorkspace} from './owned-historical-workspace.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
const freeze=Object.freeze;
const retiredReads=new WeakMap();
// A data-free failure receipt from this authentic cache, not source authority.
export function isOwnedRecordedDisplayReadRetirement(error,scope){return !!scope&&retiredReads.get(error)===scope;}
const abort=()=>new DOMException('Recorded display pose owner retired.','AbortError');
const unavailable=()=>Object.assign(Error('The current display has no admitted original source.'),{name:'UnpreparableInputError'});
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// One committed pose and one latest pending pose. Callers supply selectors, not
// replay/state DTO authority. Only the original typed producers below mint data.
export async function prepareOwnedRecordedDisplayCache({publisher,readFrame,signal}){
 if(!isOwnedRecordedInspectionPublisher(publisher)||typeof readFrame!=='function'||!(signal instanceof AbortSignal))throw TypeError('Actual publisher, App frame reader and owner cancellation required.');
 const scope=publisher.scope,controller=new AbortController();let ticket,pin,current=null,pending=null,released=false,transferred=false;
 const stop=()=>{controller.abort();ticket?.release();current?.controller.abort();pending?.controller.abort();};
 const sourceSignal=publisher.retirementSignal;signal.addEventListener('abort',stop,{once:true});sourceSignal.addEventListener('abort',stop,{once:true});if(signal.aborted||sourceSignal.aborted)stop();
 const owned=()=>!released&&!controller.signal.aborted&&publisher?.isCurrent()===true;
 function drop(entry){if(!entry)return;entry.closed=true;entry.controller.abort();entry.value=null;for(let index=entry.roots.length-1;index>=0;index--)entry.roots[index].release();entry.roots.length=0;}
 function frame(){if(!owned())throw abort();const value=readFrame();if(!value||typeof value.key!=='symbol')throw unavailable();return value;}
 async function build(entry){
  let selected=frame();const check=()=>owned()&&!entry.closed&&!entry.controller.signal.aborted&&readFrame()?.key===entry.key;
  const options={scope,signal:entry.controller.signal,isCurrent:check};
  try{
   let root;
   if((selected.historyIndex===null||selected.historyIndex===undefined)&&(selected.hasNavigationPreview||selected.navigationDisplay||selected.resumeDisplay)){
    const value=selected.navigationDisplay??selected.resumeDisplay,source=readOwnedRecordedDisplayState(value,scope);if(!source)throw unavailable();
    const held=await source.acquire({signal:entry.controller.signal});entry.roots.push(held);entry.value=value;
   }else{
    if(!publisher.ownsWorkspaceSource(selected.workspace))throw unavailable();
    if(selected.historyIndex!==null&&selected.historyIndex!==undefined){
     const prepare=readOwnedWorkspaceHistorySource(selected.workspace,scope)?prepareOwnedHistoricalWorkspace:readOwnedPrivateWorkspaceHistorySource(selected.workspace,scope)?prepareOwnedPrivateHistoricalWorkspace:prepareOwnedPrivateCurrentHistoricalWorkspace;
     const history=await prepare(selected.workspace,selected.historyIndex,options);entry.roots.push(history);
     root=await prepareOwnedHistoricalRecordedDisplayState(history.state,selected.workspace,selected.historyIndex,options);
    }else if(selected.hasLocalBrowse){
     if(!selected.recordedLocation)throw unavailable();
     root=await prepareOwnedCurrentNavigationDisplayState(selected.workspace,selected.recordedLocation,options);
    }else root=await(readOwnedCanonicalWorkspaceStateSource(selected.workspace,scope)?prepareOwnedCanonicalRecordedDisplayState:prepareOwnedPrivateCurrentRecordedDisplayState)(selected.workspace,options);
    entry.roots.push(root);entry.value=root.value;
   }
   selected=null;if(!check()||!readOwnedRecordedDisplayState(entry.value,scope))throw abort();entry.ready=true;return entry.value;
  }catch(error){selected=null;drop(entry);if(pending===entry)pending=null;throw error;}
 }
 function begin(){
  const selected=frame();if(current?.key===selected.key&&current.ready&&!current.closed&&readOwnedRecordedDisplayState(current.value,scope))return current;
  if(pending?.key===selected.key&&!pending.closed)return pending;
  const previous=pending,entry={key:selected.key,controller:new AbortController(),roots:[],value:null,ready:false,closed:false,promise:null};pending=entry;drop(previous);
  const stopEntry=()=>entry.controller.abort();controller.signal.addEventListener('abort',stopEntry,{once:true});entry.promise=build(entry).finally(()=>controller.signal.removeEventListener('abort',stopEntry));entry.promise.catch(()=>{});return entry;
 }
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:publisher.workspaceId.length,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);if(!owned())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  const result=freeze({async read({signal:waiterSignal,isCurrent=()=>true}={}){
   if(waiterSignal!==undefined&&!(waiterSignal instanceof AbortSignal)||typeof isCurrent!=='function')throw TypeError('Exact display waiter required.');
   const entry=begin();
   try{
    const value=await wait(entry.promise??Promise.resolve(entry.value),waiterSignal?AbortSignal.any([waiterSignal,controller.signal]):controller.signal);
    if(!owned()||!isCurrent()||frame().key!==entry.key||entry.closed||!readOwnedRecordedDisplayState(value,scope))throw abort();return value;
   }catch(error){
    let changed=false;try{changed=error?.name==='AbortError'&&owned()&&!waiterSignal?.aborted&&isCurrent()===true&&frame().key!==entry.key;}catch{}
    if(changed){const retired=abort();retiredReads.set(retired,scope);throw retired;}throw error;
   }
  },acknowledge(key){if(!owned()||frame().key!==key||pending?.key!==key||!pending.ready||pending.closed)return false;const previous=current;current=pending;pending=null;drop(previous);return true;},release(){if(released)return;released=true;stop();signal.removeEventListener('abort',stop);sourceSignal.removeEventListener('abort',stop);drop(pending);drop(current);pending=null;current=null;readFrame=null;publisher=null;pin.release();pin=null;}});transferred=true;return result;
 }finally{finish(ticket);ticket=null;if(!transferred){stop();signal.removeEventListener('abort',stop);sourceSignal.removeEventListener('abort',stop);pin?.release();}}
}
