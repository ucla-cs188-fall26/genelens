import {canonicalInput} from '../shared/analysis-run.js';
import {prepareUndo,replay} from '../shared/model.js';
import {prepareRetainedUndo,sameUndoRequest,undoSource,UNDO_INTENT_SCHEMA} from '../shared/retained-undo.js';
import {captureUndoTarget,inspectUndoPrerequisites,resolveUndoTarget} from './retained-undo-target.js';

/** One committed actor/workspace lifetime. The existing recovery journal is the
 * only retained request store; the provider is evidence, never a second queue. */
export function createRetainedUndoController({readCanonical,journal,sendUndo,sendOperation,releaseResponse,accept=()=>{},onState=()=>{},captureSelectionIntent=()=>null,isSelectionIntentCurrent=()=>false,restoreTarget=()=>{},onTargetState=()=>{},makeId=()=>crypto.randomUUID()}){
 const origin=readCanonical();let disposed=false,provider=null;
 const presses=new Map();
 const selectionTokens=new Map();let recovery=null;
 function releaseCompletedPresses(value){const live=new Set(journal.list(value).map(entry=>entry.request.id));for(const id of presses.keys())if(!live.has(id))presses.delete(id);for(const id of selectionTokens.keys())if(!live.has(id))selectionTokens.delete(id);}
 function current(){
  const value=readCanonical();
  return !disposed&&origin&&value&&value.owner===origin.owner&&value.workspaceId===origin.workspaceId&&value.userId===origin.userId&&value.isLive===true&&value.canEdit===true?value:null;
 }
 function publish(value){if(current())onState(value);return value;}
 function registerUndoTargetProvider(read,owner){
  if(!current()||typeof read!=='function')return()=>{};
  const record={read,owner};provider=record;return()=>{if(provider===record)provider=null;};
 }
 function request(redo=false){
  const value=current();if(!value)return {status:'unavailable',message:'Return to the original editable live workspace.'};
  try{
   releaseCompletedPresses(value);
   const editorEvidence=provider?.read({closeTransaction:!redo});
   let evidence=!redo&&editorEvidence?.targetOperationIds?editorEvidence:null;
   if(!evidence){
    if(value.hasPendingDraft||journal.list(value).some(entry=>entry.request.type==='edit'))throw Error('The original pending edit target must be recovered before undo can be captured.');
    const operation=prepareUndo(value.events,value.userId,{redo,initialState:value.initial});
    const targets=redo?[operation.redoOf]:operation.undoGroup||[operation.undoOf];
    const first=value.events.find(event=>event.id===targets[0]);
    if(!first)throw Error('Original undo target is unavailable.');
    const display=editorEvidence?.display||value.editorTarget;
    evidence={targetOperationIds:targets,transactionId:redo?null:(first.payload?.transactionId??null),baselineRevision:first.revision-1,display:display||{strand:value.state?.view?.strand||'+',selection:{start:0,end:0}},...(display?{journal:{baseRevision:value.revision,baseSequence:value.state.sequence,source:value.state,operations:[]}}:{})};
   }
   if(!current())return {status:'unavailable'};
   const prefix=Array.from(value.events.slice(0,evidence.baselineRevision));
   if(prefix.length!==evidence.baselineRevision||prefix.some((event,index)=>!event||!event.id||event.revision!==index+1))throw Error('Original acknowledged prefix requires recovery.');
   const source=undoSource(replay(value.initial,prefix,evidence.baselineRevision));
   const target=evidence.journal?captureUndoTarget({workspace:{...value,id:value.workspaceId},userId:value.userId,journal:evidence.journal,display:evidence.display}):null;
   if(evidence.journal?.operations.length&&target?.status!=='available')throw Error(target?.reason||'Original pending prerequisites require recovery.');
   const payload={schema:UNDO_INTENT_SCHEMA,mode:redo?'redo':'undo',targetOperationIds:evidence.targetOperationIds,transactionId:evidence.transactionId??null,baselineRevision:evidence.baselineRevision,source,display:{...evidence.display,...(target?{target}:{})}};
   const targetIdentity=intent=>({schema:intent.schema,mode:intent.mode,targetOperationIds:intent.targetOperationIds,transactionId:intent.transactionId,baselineRevision:intent.baselineRevision,source:intent.source});
   const existing=journal.list(value).find(entry=>entry.request.type===payload.mode&&canonicalInput(targetIdentity(entry.request.payload))===canonicalInput(targetIdentity(payload)));
   const retained=existing||journal.enqueue({workspaceId:value.workspaceId,userId:value.userId,id:makeId(),revision:evidence.baselineRevision,type:payload.mode,payload});
   if(!existing)selectionTokens.set(retained.request.id,{token:captureSelectionIntent(),editorOwner:editorEvidence?.editorOwner});
   const count=(presses.get(retained.request.id)||0)+1;presses.set(retained.request.id,count);
   return publish({status:'waiting-for-target',id:retained.request.id,count,message:`Undo requested${count>1?` (${count} presses coalesced)`:''}; waiting for original edit acknowledgment and reconciliation.`});
  }catch(error){return publish({status:'recovery-required',message:error.message});}
 }
 function publishTarget(captured,inverse,requestId){
  const value=current();if(!value)return;
  if(!captured){onTargetState({status:'unavailable',reason:'The original undo target evidence was not retained.'});return;}
  // Keep only bounded capture evidence and the inverse event, never its full
  // workspace response. A newer acknowledged target supersedes this candidate.
  const candidate={};recovery=candidate;
  const resolve=()=>{
   const live=current();if(!live||recovery!==candidate)return {status:'unavailable',reason:'The original undo target owner retired.'};
   const workspace={...live,id:live.workspaceId};
   return resolveUndoTarget(captured,workspace,live.userId,inverse);
  };
  const apply=()=>{
   const resolved=resolve();if(resolved.status!=='available'){onTargetState(resolved);return false;}
   restoreTarget({range:resolved.range,strand:resolved.strand});
   onTargetState(null);recovery=null;return true;
  };
  candidate.refresh=()=>{const resolved=resolve();if(resolved.status!=='available')onTargetState(resolved);};
  const resolved=resolve();
  if(resolved.status!=='available'){onTargetState(resolved);return;}
  const capturedIntent=selectionTokens.get(requestId);
  const editorCurrent=!capturedIntent?.editorOwner||provider?.read({ownerOnly:true})?.editorOwner===capturedIntent.editorOwner;
  if(capturedIntent?.token&&editorCurrent&&isSelectionIntentCurrent(capturedIntent.token)){apply();return;}
  onTargetState({status:'available',reason:'Undo was acknowledged. Your newer selection was preserved; restore the original undo target explicitly.',restore:apply});
 }
 function dispatcher(mode){return {
  admitDependency(request){
   const value=current();if(!value||value.canDispatch===false)return {status:'waiting',reason:'Original prerequisite owner is unavailable or paused.'};
   const proof=inspectUndoPrerequisites(request.payload.display.target,{...value,id:value.workspaceId},value.userId);
   return proof.status==='ready'?{status:'ready',operation:proof.nextOperation}:{status:'waiting',reason:proof.reason};
  },
  admit(request){
   const value=current();if(!value)return {status:'waiting',reason:'Original workspace owner is unavailable.'};
   if(value.canDispatch===false)return {status:'waiting',reason:'Undo is retained while synchronization is paused or offline.'};
   try{prepareRetainedUndo({...value,id:value.workspaceId}, {id:request.id,revision:request.revision,redo:mode==='redo',payload:request.payload},value.userId);return {status:'ready'};}
   catch(error){return {status:'waiting',reason:error.message};}
  },
  async dispatch(request){
   const value=current();if(!value)throw Error('Original workspace owner retired before undo dispatch.');
   if(value.canDispatch===false)throw Error('Undo is retained while synchronization is paused or offline.');
   const body={id:request.id,revision:request.revision,redo:mode==='redo',payload:request.payload};
   prepareRetainedUndo({...value,id:value.workspaceId},body,value.userId);
   const result=await sendUndo(body);
   if(result?.event?.id!==body.id||!sameUndoRequest(result.event,body,value.userId))throw Error('Original conditional inverse acknowledgment is unconfirmed.');
   if(current()){await accept(result);publishTarget(request.payload.display.target,result.event,request.id);}
   return result;
  }
 };}
 async function reconcile(){
  const value=current();if(!value)return {status:'paused'};
  recovery?.refresh();
  if(value.canDispatch===false)return {status:'paused'};
  const hadIntent=journal.list(value).some(entry=>entry.request.type==='undo'||entry.request.type==='redo');
  const result=await journal.replay({releaseResponse,workspaceId:value.workspaceId,userId:value.userId,shouldContinue:()=>{const live=current();return !!live&&live.canDispatch!==false;},dispatchers:{undo:dispatcher('undo'),redo:dispatcher('redo')},send:async request=>{
   if(!current())throw Error('Original workspace owner retired.');
   const response=await sendOperation(request);if(current())await accept(response);return response;
  }});
  releaseCompletedPresses(value);
  const count=result.entry?(presses.get(result.entry.request.id)||1):undefined;
  return publish({...result,...(count?{count}:{}),message:result.status==='waiting-intent'?`Undo requested${count>1?` (${count} presses coalesced)`:''}; waiting for reconciliation. ${result.reason||''}`:result.status==='saved'?(hadIntent?'Undo and retained operations acknowledged.':undefined):'Original requests remain retained until reconciliation.'});
 }
 return {request,reconcile,registerUndoTargetProvider,dispatchers:{undo:dispatcher('undo'),redo:dispatcher('redo')},dispose(){disposed=true;provider=null;recovery=null;presses.clear();selectionTokens.clear();}};
}
