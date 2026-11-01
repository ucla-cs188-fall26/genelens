import {prepareReferenceMolecularControl} from './reference-molecular-control.js';
import {prepareReferenceStreamReceiverControl,referenceStreamReceiverMatches} from '../shared/reference-sequence-store.js';
import {prepareReferenceStreamPresentation,readReferenceStreamPresentation,readReferenceStreamPresentationRoot} from '../shared/reference-stream-presentation.js';
import {createClearableDirectStateQueue} from './clearable-direct-state-queue.js';
const publications=new WeakMap(),canvasLoans=new WeakMap();
function canvasLoan(held,cell,onRelease=null,transferable=true,claim=null){const state={held,cell,onRelease,transferable,claim,active:true},output=Object.freeze({get retirementSignal(){return state.active?state.held?.retirementSignal??null:null;},prepareRenderControl(options){return state.active?state.held.prepareRenderControl(options):Promise.reject(retired());},get value(){return state.active?state.held?.value??null:null;},isCurrent:()=>state.active&&state.held?.isCurrent()===true,release(){if(!state.active)return;state.active=false;const own=state.held;state.held=null;const done=state.onRelease;state.onRelease=null;own?.release();done?.();}});canvasLoans.set(output,state);return output;}
export function transferReferenceCanvasLease(lease,cell,owner){const state=canvasLoans.get(lease);if(!state?.active||!state.transferable||state.cell!==cell||state.claim!==null&&state.claim!==owner)return null;state.active=false;const held=state.held,done=state.onRelease;state.held=null;state.onRelease=null;return canvasLoan(held,cell,done,false,state.claim);}
export function claimReferenceCanvasLease(lease,cell,owner){const state=canvasLoans.get(lease);if(!state?.active||!state.transferable||state.cell!==cell||!(typeof owner==='symbol'||owner&&typeof owner==='object'))return false;if(state.claim!==null)return state.claim===owner;state.claim=owner;return true;}
export const hasReferenceCanvasLease=(lease,cell)=>{const state=canvasLoans.get(lease);return !!state?.active&&state.cell===cell;};
export const referenceStreamPublicationReceiver=cell=>publications.get(cell)?.receiver??null;
export const isReferenceStreamPublication=(cell,root)=>{const entry=publications.get(cell);return !!entry&&entry.descriptor===readReferenceStreamPresentationRoot(root)&&entry.isCurrent();};
export const abandonReferenceStreamPublication=(cell,root)=>{const entry=publications.get(cell);return entry?.descriptor===readReferenceStreamPresentationRoot(root)?entry.abandon():false;};
const retired=()=>new DOMException('Reference stream receiver retired.','AbortError');

// Control admission precedes the queue/WeakMap/closure construction. React stores
// only queue cells; raw App and Canvas aliases have distinct preheld source ports.
export async function prepareReferenceStreamReceiver(coverage,{signal}={}){
 const pending=prepareReferenceStreamReceiverControl(coverage,{signal});coverage=null;
 return createReceiver(await pending);
}
export async function prepareReferenceStreamRootReceiver(root,{signal}={}){
 const descriptor=readReferenceStreamPresentationRoot(root);if(!descriptor)throw retired();if(!descriptor.readPreparedRoot()){if(descriptor.hasRoot())root.abandon();throw retired();}
 try{const control=await descriptor.prepareControl({signal});if(signal?.aborted||!descriptor.readPreparedRoot()){control.release();throw retired();}return createReceiver(control);}
 catch(error){root.abandon();throw error;}
}
function createReceiver(control){
 try{
  const queue=createClearableDirectStateQueue(),entries=new WeakMap(),cellEntries=new WeakMap(),appPorts=new Set(),molecularConsumers=new Set(),state={control,references:1};control=null;
  let closed=false,generation=0,pendingIntent=null,currentCell=null,releasedListener=null;
  const drop=()=>{if(--state.references)return;const held=state.control;state.control=null;const notify=releasedListener?.deref();releasedListener=null;try{notify?.();}finally{held.release();}};
  function installRoot(root,metadataOnly=false){
   const descriptor=readReferenceStreamPresentationRoot(root);
   if(closed||!state.control?.isCurrent()||!descriptor?.readPreparedRoot()||!descriptor.matchesControl(state.control))throw retired();
   let app=metadataOnly?descriptor.captureMetadata(Symbol('reference metadata')):descriptor.capture('app',Symbol('reference App'));if(!app)throw retired();
   const token=Object.freeze({}),entry={app,root,descriptor,metadataOnly,frame:null,exposed:false,canvas:new Map(),molecular:null};entries.set(token,entry);app=null;state.references++;appPorts.add(entry);
   entry.releaseApp=()=>{if(!entry.app)return;if(entry.molecular&&!entry.molecular.claimed){entry.molecular.record.control.release();entry.molecular=null;}const held=entry.app;entry.root=null;entry.app=null;appPorts.delete(entry);held.release();drop();};
   const cell=queue.enqueue(token,()=>{entry.app?.retireBody?.();if(!entry.exposed)entry.releaseApp();if(!entry.frame)entry.descriptor.acknowledgeUnused('scene');});
   cellEntries.set(cell,entry);currentCell=cell;
   publications.set(cell,{receiver,descriptor,isCurrent:()=>!closed&&queue.isLatest(cell)&&entry.app?.isCurrent()===true,abandon(){if(entry.exposed||entry.frame)return false;return queue.discard(cell);}});
   root.completePublication();return cell;
  }
  const receiver=Object.freeze({queue,
   metadataPortCount:()=>appPorts.size,
   onReleased(listener){if(!state.references||releasedListener||typeof listener!=='function')return false;releasedListener=new WeakRef(listener);return true;},
   discardCurrent(){const cell=currentCell;if(!cell||!queue.isLatest(cell))return false;currentCell=null;return queue.discard(cell);},
   acceptsRoot:root=>!closed&&state.control?.isCurrent()===true&&readReferenceStreamPresentationRoot(root)?.matchesControl(state.control)===true,
   readApp(cell){const entry=entries.get(queue.read(cell));if(entry?.metadataOnly||!entry?.app?.isCurrent())return null;entry.exposed=true;return entry.app.value;},
   readMetadata(cell){const entry=entries.get(queue.read(cell));if(!entry?.metadataOnly||!entry.app?.isCurrent())return null;entry.exposed=true;return entry.app.value;},
   // A constructor-minted identity, never a region DTO/READ certificate. Its
   // backing is already captured above; clear this alias BEFORE the App ACK.
   readRoot(cell){const entry=cellEntries.get(cell);return !closed&&queue.isLatest(cell)&&entry?.app?.isCurrent()&&entry.descriptor.isCurrent()?entry.root:null;},
   retainCurrentForPending(cell,coverage){const entry=cellEntries.get(cell);return !closed&&queue.isLatest(cell)&&entry?.app?.isCurrent()===true&&entry.descriptor.matchesPendingCoverage(coverage);},
   requestBody(cell){const entry=cellEntries.get(cell);return !closed&&queue.isLatest(cell)&&entry?.metadataOnly&&entry.app?.isCurrent()===true?entry.descriptor.requestBody():false;},
   acknowledgeUnusedScene(cell){const entry=cellEntries.get(cell);if(closed||!queue.isLatest(cell)||!entry?.metadataOnly||entry.frame||entry.canvas.size)return false;return entry.descriptor.acknowledgeUnused('scene');},
   prepareChild(cell,owner,{signal}={}){const entry=cellEntries.get(cell);if(closed||!entry||typeof owner!=='symbol')return Promise.reject(retired());return entry.descriptor.prepareCapture('child',owner,{signal});},
   preparePreview(cell,owner,{signal}={}){const entry=cellEntries.get(cell);if(closed||!entry||typeof owner!=='symbol')return Promise.reject(retired());return entry.descriptor.prepareCapture('preview',owner,{signal});},
   retirementSignal(cell){return cellEntries.get(cell)?.descriptor.retirementSignal??null;},
   async prepareFrame(cell,owner,{signal}={}){
    const entry=cellEntries.get(cell);if(closed||!entry||typeof owner!=='symbol')throw retired();
    const previous=entry.canvas.get(owner);if(previous)return previous.promise;
    const capture={promise:null};entry.canvas.set(owner,capture);state.references++;
    const pending=entry.descriptor.prepareCapture('scene',owner,{signal});
    capture.promise=pending.then(held=>canvasLoan(held,cell,()=>{if(entry.canvas.get(owner)===capture)entry.canvas.delete(owner);drop();}),error=>{if(entry.canvas.get(owner)===capture)entry.canvas.delete(owner);drop();throw error;});
    return capture.promise;
   },
   // One named actual Canvas demand slot; incoming data/control remain separately admitted.
   requestMolecularControl(owner){if(closed||typeof owner!=='symbol'||molecularConsumers.size>=1)return()=>{};molecularConsumers.add(owner);return()=>{molecularConsumers.delete(owner);queueMicrotask(()=>{if(!molecularConsumers.size)for(const entry of appPorts)if(entry.molecular&&!entry.molecular.claimed){entry.molecular.record.control.release();entry.molecular=null;}})};},
   wantsMolecularControl:()=>!closed&&molecularConsumers.size>0,
   readPreparedMolecularControl(cell,actorId){const entry=cellEntries.get(cell),ready=entry?.molecular;return !closed&&ready?.record.actorId===actorId&&ready.record.control.isCurrent()?ready.record:null;},
   claimPreparedMolecularControl(cell,actorId){const entry=cellEntries.get(cell),ready=entry?.molecular;if(closed||!ready||ready.claimed||ready.record.actorId!==actorId||!ready.record.control.isCurrent())return null;ready.claimed=true;ready.releasePending=null;return ready.record;},
   releasePreparedMolecularControl(cell,record){const entry=cellEntries.get(cell),ready=entry?.molecular;if(!ready||ready.record!==record||!ready.claimed)return;ready.claimed=false;const stamp=Object.freeze({});ready.releasePending=stamp;queueMicrotask(()=>{if(ready.releasePending!==stamp||ready.claimed)return;ready.releasePending=null;if(entry.molecular===ready)entry.molecular=null;record.control.release();});},
   async prepareMolecularControl(cell,{actorId,signal}={}){
    const entry=cellEntries.get(cell);if(closed||!entry||typeof actorId!=='string'||!actorId||entry.molecular)throw retired();
    let loan,prepared;
    try{loan=await receiver.prepareFrame(cell,Symbol('incoming molecular Canvas'),{signal});const pending=prepareReferenceMolecularControl(loan,cell,{actorId,signal});loan=null;prepared=await pending;if(closed||signal?.aborted||!queue.isLatest(cell)||!entry.app?.isCurrent())throw retired();if(!molecularConsumers.size)return;entry.molecular={claimed:false,record:Object.freeze({cell,receiver,actorId,control:prepared})};prepared=null;}
    finally{loan?.release();prepared?.release();}
   },
   prepareRoot(root,{signal}={}){
    const descriptor=readReferenceStreamPresentationRoot(root);if(!descriptor||!descriptor.hasRoot())return Promise.reject(retired());
    pendingIntent?.abort();generation++;
    try{if(signal?.aborted)throw retired();return Promise.resolve(installRoot(root));}
    catch(error){root.abandon();return Promise.reject(error);}
   },
   prepareMetadataRoot(root,{signal}={}){
    const descriptor=readReferenceStreamPresentationRoot(root);if(!descriptor||!descriptor.hasRoot())return Promise.reject(retired());
    pendingIntent?.abort();generation++;
    try{if(signal?.aborted)throw retired();return Promise.resolve(installRoot(root,true));}
    catch(error){root.abandon();return Promise.reject(error);}
   },
   async prepare(value,{signal}={}){
    if(closed||!state.control?.isCurrent()||!referenceStreamReceiverMatches(state.control,value))throw retired();
    pendingIntent?.abort();const controller=new AbortController();pendingIntent=controller;const signalStop=()=>controller.abort();signal?.addEventListener('abort',signalStop,{once:true});if(signal?.aborted)controller.abort();
    const intent=++generation,pending=prepareReferenceStreamPresentation(value,{signal:controller.signal});value=null;let root,app;
    try{
     root=await pending;
     if(closed||intent!==generation||signal?.aborted||!state.control?.isCurrent())throw retired();
     const cell=installRoot(root);root=null;return cell;
    }finally{signal?.removeEventListener('abort',signalStop);if(pendingIntent===controller)pendingIntent=null;value=null;app?.release();root?.abandon();}
   },
   read(cell){const entry=entries.get(queue.read(cell));if(!entry?.frame||!entry.app?.isCurrent())return null;entry.exposed=true;return entry.app.value;},
   captureFrame(cell,owner){
    if(closed||typeof owner!=='symbol')return null;
    const entry=entries.get(queue.read(cell));if(!entry)return null;
    if(entry.frame)return entry.frame.owner===owner?entry.frame.output:null;
    const lease=entry.descriptor.capture('scene',owner);if(!lease)return null;
    const frame={owner,output:null};state.references++;let held=lease;
    frame.output=Object.freeze({get value(){return held?.value??null;},isCurrent:()=>held?.isCurrent()===true,release(){if(!held)return;const own=held;held=null;own.release();drop();}});entry.frame=frame;return frame.output;
   },
   commit:cell=>queue.commit(cell),
   acknowledgeAppReplacement(cell){const entry=cellEntries.get(cell);if(!entry?.exposed||!entry.app||queue.isLatest(cell))return false;entry.releaseApp();return true;},
   cancelPending(){generation++;pendingIntent?.abort();},
   acknowledgeAppUnmount(){if(!closed)return false;for(const entry of [...appPorts])entry.releaseApp();return true;},
   close(){if(closed)return;closed=true;generation++;pendingIntent?.abort();try{queue.close();}finally{drop();}},
  });
  return receiver;
 }finally{control?.release();}
}
