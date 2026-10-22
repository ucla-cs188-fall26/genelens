import {canonicalInput} from './analysis-run.js';
import {replay,prepareUndo} from './model.js';
import {declaredSourceVersion} from './local-layer-state.js';
import {JOURNAL_LIMITS} from './recovery-journal-limits.js';

export const UNDO_INTENT_SCHEMA='biolens-undo-intent/1';
export const UNDO_TARGET_LIMIT=1000;
const id=value=>typeof value==='string'&&value.length>0&&value.length<=128;
const refuse=message=>{throw Object.assign(Error(message),{status:409});};
export function undoSource(state){return {genome:state.genome,chrom:state.chrom,start:state.start,source:state.source??null,sourceVersion:declaredSourceVersion(state)};}
export function validateUndoIntent(body){
 const intent=body?.payload;
 const only=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key));
 if(!only(body,['id','revision','redo','payload'])||!only(intent,['schema','mode','targetOperationIds','transactionId','baselineRevision','source','display']))refuse('Retained undo contains unsupported request fields.');
 if(!id(body?.id)||body.id.length>80||typeof body.redo!=='boolean'||!Number.isSafeInteger(body.revision)||body.revision<0||intent?.schema!==UNDO_INTENT_SCHEMA||intent.mode!==(body.redo?'redo':'undo')||intent.baselineRevision!==body.revision)refuse('Retained undo request identity is invalid.');
 const ids=intent.targetOperationIds;
 if(!Array.isArray(ids)||!ids.length||ids.length>UNDO_TARGET_LIMIT||!ids.every(id)||new Set(ids).size!==ids.length)refuse('Retained undo target must contain bounded unique original operation IDs.');
 if(intent.transactionId!==null&&intent.transactionId!==undefined&&!id(intent.transactionId))refuse('Retained undo typing group is invalid.');
 if(!only(intent.source,['genome','chrom','start','source','sourceVersion'])||typeof intent.source.genome!=='string'||typeof intent.source.chrom!=='string'||!Number.isSafeInteger(intent.source.start)||intent.source.start<0||!only(intent.display,['strand','selection','target'])||!['+','-'].includes(intent.display.strand)||!only(intent.display.selection,['start','end'])||!Number.isSafeInteger(intent.display.selection.start)||!Number.isSafeInteger(intent.display.selection.end)||intent.display.selection.start<0||intent.display.selection.end<intent.display.selection.start)refuse('Retained undo source or orientation is unavailable.');
 try{const text=JSON.stringify(body,(_,value)=>{if(value===undefined||typeof value==='number'&&!Number.isFinite(value)||['function','symbol','bigint'].includes(typeof value))throw Error();return value;});if(new TextEncoder().encode(text).length>JOURNAL_LIMITS.bytes)throw Error();}catch{refuse('Retained undo metadata requires bounded finite JSON data.');}
 return intent;
}
export function sameUndoRequest(event,body,actor){
 const actual=body.redo?[event.redoOf]:event.undoGroup||[event.undoOf];
 const modeMatches=body.redo?!event.undoOf&&!event.undoGroup:!event.redoOf&&event.undoOf===body.payload.targetOperationIds.at(-1);
 return modeMatches&&canonicalInput(actual)===canonicalInput(body.payload.targetOperationIds)&&event.userId===actor&&event.retainedUndo?.schema===UNDO_INTENT_SCHEMA&&canonicalInput(event.retainedUndo.request)===canonicalInput({revision:body.revision,redo:body.redo,payload:body.payload});
}
export function prepareRetainedUndo(workspace,body,actor){
 const intent=validateUndoIntent(body),events=workspace.events;
 if(!workspace.initial||!Array.isArray(events)||body.revision>events.length)refuse('Original acknowledged undo baseline is missing; use recovery.');
 const prefix=events.slice(0,body.revision);
 if(Array.from(prefix).some((event,index)=>!event||!id(event.id)||event.revision!==index+1))refuse('Original acknowledged undo prefix is incomplete; use recovery.');
 let original;try{original=replay(workspace.initial,prefix,body.revision);}catch{refuse('Original acknowledged undo baseline cannot be reconstructed.');}
 if(canonicalInput(undoSource(original))!==canonicalInput(intent.source))refuse('Retained undo source does not match its original acknowledged baseline.');
 let previousRevision=body.revision;
 for(const targetId of intent.targetOperationIds){
  const event=events.find(item=>item.id===targetId);
  if(!event||event.userId!==actor||!Number.isSafeInteger(event.revision)||event.revision<=previousRevision||!event.inverse)refuse('Original undo target is missing, foreign or not in chronological order.');
  if(intent.mode==='undo'&&(event.payload?.transactionId??null)!==(intent.transactionId??null))refuse('Retained undo typing group no longer matches its original operations.');
  previousRevision=event.revision;
 }
 const operation=prepareUndo(events,actor,{redo:body.redo,initialState:workspace.initial});
 const actual=body.redo?[operation.redoOf]:operation.undoGroup||[operation.undoOf];
 if(canonicalInput(actual)!==canonicalInput(intent.targetOperationIds))refuse('The currently eligible transaction differs from the retained undo target; review recovery.');
 return operation;
}
