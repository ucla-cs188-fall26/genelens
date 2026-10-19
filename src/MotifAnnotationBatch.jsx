import React,{useRef,useLayoutEffect,useMemo,useState,useEffect} from 'react';
import {useWorkspaceField,useToolDraftStatus,readWorkspaceToolField,readWorkspaceToolDraftStatus} from './use-workspace-field.js';
import {MOTIF_BATCH_PANEL,motifBatchPlan,readMotifPreparation,sameMotifBatch} from '../shared/motif-annotation-preparation.js';
import {sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {analysisCurrency} from '../shared/analysis-run.js';
import {motifMatchesWorkspace} from './annotation-provenance.js';
import {createMotifAnnotationBatch} from './motif-annotation-batch.js';

export default function MotifAnnotationBatch({workspaceId,userId,toolScope,run,input,result,source,inputText,currentInput,blocked,onAnnotate,readContext,readEvidence,onOpenRecovery}){
 const identity={workspaceId,userId},owner=JSON.stringify([userId,workspaceId]),[raw,setRaw]=useWorkspaceField(owner,MOTIF_BATCH_PANEL,'input',null),storage=useToolDraftStatus(owner),[message,setMessage]=useState(''),[running,setRunning]=useState(false);
 const mounted=useRef(false),lifetime=useRef(null),latest=useRef(null);
 const payloads=useMemo(()=>(result?.hits||[]).slice(0,100).map(hit=>({...hit,kind:'highlight',label:`Motif ${result.pattern} (${hit.strand})`,color:'#d2a5fa',runId:run?.id})),[result,run?.id]);
 const context=readContext?.(),sourceKey=context?.sourceKey;
 const renderKey=JSON.stringify([workspaceId,userId,run?.id,run?.inputHash,sketchPayloadDigest(payloads),currentInput,blocked,sourceKey,context?.generation,context?.historyIndex]);
 const token=useMemo(()=>({key:renderKey,session:context?.session}),[renderKey,context?.session]);
 const expected=context?{workspaceId,userId,generation:context.generation,historyIndex:context.historyIndex,sourceKey,session:context.session}:null;
 useLayoutEffect(()=>{latest.current={blocked,run,input,source,currentInput};lifetime.current=token;return()=>{if(lifetime.current===token)lifetime.current=null;};},[token,blocked,run,input,source,currentInput]);
 const owns=()=>{const value=readContext?.(expected),current=latest.current;return mounted.current&&lifetime.current===token&&!current.blocked&&!!expected&&value?.workspaceId===workspaceId&&value?.userId===userId&&value.generation===expected.generation&&value.historyIndex===null&&value.canAnnotate===true&&value.currentIntent===true&&value.sourceKey===expected.sourceKey&&readWorkspaceToolField(workspaceId,toolScope,'kind',null)==='motif'&&readWorkspaceToolField(workspaceId,toolScope+':tool:motif','input',null)===inputText&&readWorkspaceToolField(workspaceId,toolScope+':tool:motif','runManifest',null)===run&&readWorkspaceToolField(workspaceId,toolScope+':tool:motif','result',null)===result&&analysisCurrency(run,value.state,current.currentInput)==='current'&&motifMatchesWorkspace(input,source,value.state);};
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useLayoutEffect(()=>{setMessage(previous=>previous?'Context changed. Further annotations stopped; already issued requests may still complete. Review original requests before continuing.':'');setRunning(false);},[token]);
 const controller=useMemo(()=>createMotifAnnotationBatch({identity,read:()=>readWorkspaceToolField(owner,MOTIF_BATCH_PANEL,'input',null),update:setRaw,storageStatus:()=>readWorkspaceToolDraftStatus(owner),isCurrent:owns,readEvidence:()=>readEvidence?.(identity),submit:(payload,options)=>onAnnotate(payload,{...options,expectedOwner:expected,propagateError:true}),onStatus:setMessage}),[owner,setRaw,token,sourceKey,onAnnotate,readEvidence,readContext]);
 const parsed=readMotifPreparation(raw,identity),plan=useMemo(()=>{try{return sourceKey&&payloads.length?motifBatchPlan(run,sourceKey,payloads):null;}catch{return null;}},[run,sourceKey,payloads]);
 const batch=parsed.record?.batches.findLast(item=>plan&&sameMotifBatch(item,plan));
 useEffect(()=>{if(!batch)return;try{controller.reconcile(batch.id);}catch(error){if(owns())setMessage(error.message);}},[controller,raw,context?.revision]);
 const originalCount=batch?.items.filter(item=>['submitted','unconfirmed'].includes(item.phase)).length||0,done=batch?.items.filter(item=>item.phase==='acknowledged').length||0;
 async function start(){if(!owns()||running||!plan)return;setRunning(true);try{const selected=controller.prepare(plan);if(selected)await controller.run(selected.id,payloads);}catch(error){if(owns())setMessage(error.message);}finally{if(owns())setRunning(false);}}
 return <section aria-label="Motif annotation preparation">
  <p>{payloads.length} original matches selected from this recorded run{result.hits.length>100?`; ${result.hits.length-100} additional matches are not in this batch`:''}. Prepared IDs are not issued requests.</p>
  <button disabled={blocked||running||!plan||parsed.status==='unknown'||originalCount>0||!!batch&&done===batch.items.length} onClick={start}>{running?'Saving original matches…':batch?'Continue prepared matches':'Annotate matches (up to 100)'}</button>
  {batch&&done===batch.items.length&&<button disabled={blocked||running||!plan} onClick={()=>{if(!owns())return;try{controller.prepare(motifBatchPlan(run,sourceKey,payloads),{newBatch:true});setMessage('New deliberate batch prepared. Continue only if another copy is intended.');}catch(error){if(owns())setMessage(error.message);}}}>Prepare another deliberate copy of these matches</button>}
  {batch&&<p role="status">{done} acknowledged / {batch.items.length} original matches; {batch.items.filter(item=>item.phase==='prepared').length} prepared, {originalCount} unconfirmed. {done===batch.items.length?'Batch complete.':''}</p>}
  {message&&<p role="status">{message}</p>}<small role="status">{storage.message}</small>
  {!!parsed.record?.batches.some(item=>item.items.some(value=>['submitted','unconfirmed'].includes(value.phase)))&&<><p>Already issued requests may complete. Use original request recovery, not a fresh replacement.</p><button type="button" onClick={onOpenRecovery} disabled={!onOpenRecovery}>Review original motif annotation requests</button></>}
  {parsed.status==='unknown'&&<><p>Unrecognized motif preparation retained. Copy before explicit local discard. Submitted requests are not cancelled and may still complete.</p><textarea aria-label="Unrecognized motif annotation preparation" readOnly value={JSON.stringify(parsed.raw)}/><button disabled={blocked} onClick={()=>{controller.discardUnknown(parsed.raw);}}>Discard unrecognized local motif preparation</button></>}
  {parsed.status==='known'&&<details><summary>Copy motif preparation references</summary><textarea aria-label="Motif annotation preparation references" readOnly value={JSON.stringify(parsed.record)}/>{parsed.record.batches.filter(value=>value.items.every(item=>item.phase==='acknowledged')).map(value=><button key={value.id} disabled={blocked||running} aria-label={'Remove completed motif preparation '+value.id} onClick={()=>{try{controller.removeCompleted(value.id);}catch(error){if(owns())setMessage(error.message);}}}>Remove completed preparation for run {value.runId}</button>)}<p>Completed preparation removal requires canonical acknowledgments and never removes saved annotations, events or journal requests. Unresolved references are not evicted to free capacity.</p></details>}
 </section>;
}
