import React,{useState,useRef,useLayoutEffect} from 'react';
import {numericSketchPayload} from '../shared/numeric-sketch.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {sameSketchBaseline,sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {locusSketchAnnotationPayload} from '../shared/sketch-annotation-payload.js';
import {useSketchPreparation} from './use-sketch-preparation.js';
import {createNeverIssuedFailure} from '../shared/never-issued-operation.js';
import * as recoveryJournal from './recovery-journal.js';

export default function NumericSketchTools({state,view,range,strand,shape,color,readOnly,workspaceId,userId,historyIndex=null,onCreate,onError,readSubmissionEvidence,submissionVersion,onOpenRecovery}){
 const [saving,setSaving]=useState(false),[message,setMessage]=useState(''),[,refreshPending]=useState(0);
 const blocked=readOnly||state.browsingReference;
 const owner=useRef(null),mounted=useRef(false),pending=useRef(null),inputGeneration=useRef(0);
 const context=[workspaceId,userId,historyIndex,blocked,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),range.start,range.end,strand,shape,color];
 if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
 const token=owner.current,owns=()=>mounted.current&&owner.current===token;
 const {recovery,parsed,storageStatus,verified,evidenceError}=useSketchPreparation({workspaceId,userId,kind:'numeric-points',isCurrent:owns,ownershipToken:token,readSubmissionEvidence,submissionVersion});
 const draft=parsed.record?.draft,text=draft?.text??'-1, 0; 1, 0',submissions=parsed.record?.submissions??[];
 const baseline={genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevisionId:state.sequenceRevision?.id||'initial',sourceVersion:declaredSourceVersion(state),range:{start:range.start,end:range.end},strand,shape,color};
 const target=value=>value?{...value,shape:undefined,color:undefined}:null;
 const mismatch=!!draft&&!sameSketchBaseline(target(draft.baseline),target(baseline));
 const submitted=!!draft&&sameSketchBaseline(draft.baseline,baseline)&&submissions.some(item=>item.draftId===draft.draftId&&item.generation===draft.generation);
 const capability={readOnly:!!blocked,isLive:historyIndex===null};
 const recipe=[workspaceId,userId,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),range.start,range.end,strand,shape,color,text,inputGeneration.current];
 const samePendingRecipe=()=>pending.current?.recipe.every((value,index)=>Object.is(value,recipe[index]))===true;
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useLayoutEffect(()=>{setSaving(false);setMessage('');},[token]);
 const currentDraftMatches=()=>{const current=recovery?.read().record?.draft;return current?.draftId===draft?.draftId&&current?.generation===draft?.generation;};
 const create=async event=>{event.preventDefault();if(!owns()||!verified||blocked||mismatch||submitted||parsed.status==='unknown'||!currentDraftMatches()||pending.current?.owner===token||samePendingRecipe())return;const request={owner:token,input:inputGeneration.current,recipe};pending.current=request;let issuedId;try{
  const detail={point:[0,0,0]};document.querySelector('.scene canvas')?.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));
  const payload=numericSketchPayload({state,view,range,strand,shape,color,text,camera:detail.snapshot});
  const prepared=draft?{...draft,...(!sameSketchBaseline(draft.baseline,baseline)?{generation:draft.generation+1,baseline}:{} )}:{draftId:crypto.randomUUID(),generation:0,text,baseline};
  const update=recovery.setDraft(prepared,capability);if(!['updated','unchanged'].includes(update.status))throw Error(update.message||'Preparation could not be retained.');
  const operationId=crypto.randomUUID(),claim=recovery.claimSubmission({operationId,draftId:prepared.draftId,generation:prepared.generation,payloadDigest:sketchPayloadDigest(locusSketchAnnotationPayload(payload,strand))},capability);
  if(!claim.canIssue)throw Error(claim.message||'Use the original request recovery controls.');
  issuedId=operationId;if(!owns())throw createNeverIssuedFailure('The sketch context changed before issue.',{ticket:claim.issueTicket,identity:{operationId,userId,workspaceId,type:'annotation'},readJournalEntries:()=>recoveryJournal.list({workspaceId,userId})});setSaving(true);const event=await onCreate(payload,{operationId,issueTicket:claim.issueTicket});const acknowledged=recovery.observeAck({workspaceId,event});if(owns()&&inputGeneration.current===request.input)setMessage(acknowledged?'Sketch created':'Sketch save unconfirmed; use original request recovery controls.');
 }catch(error){if(issuedId)recovery.observeFailure(issuedId,error);if(owns()&&inputGeneration.current===request.input){setMessage(error.message);onError?.(error.message);}}finally{if(pending.current===request){pending.current=null;if(mounted.current)refreshPending(value=>value+1);}if(owns())setSaving(false);}};
 return <details><summary>Create sketch without dragging</summary><form aria-label="Numeric locus sketch" onSubmit={create}>
  <label>Points <textarea aria-label="Locus sketch points" rows={3} value={text} readOnly={blocked||saving||!verified||parsed.status==='unknown'} onChange={event=>{if(!owns()||blocked||!verified||parsed.status==='unknown'||!currentDraftMatches()||pending.current?.owner===token)return;inputGeneration.current++;const next=draft?{...draft,text:event.target.value,generation:draft.generation+1}:{draftId:crypto.randomUUID(),generation:0,text:event.target.value,baseline};const result=recovery.setDraft(next,capability);setMessage(result.status==='updated'?'':result.message);}}/></label>
  <small>Local scene x,y pairs separated by semicolons or new lines. Points stay on the current camera-facing plane at the selected working interval. Rectangle, ellipse and arrow use the first and last points.</small>
  {draft&&<small>Prepared for {draft.baseline.genome} {draft.baseline.chrom} · working bases {draft.baseline.range.start+1}–{draft.baseline.range.end} · revision {draft.baseline.sequenceRevisionId}</small>}
  {mismatch&&<p role="status">The working source or selected target changed. Your point text is retained for review. <button type="button" disabled={blocked} onClick={()=>{if(owns()&&currentDraftMatches())recovery.rebindDraft(baseline,capability);}}>Use these points at the current target</button></p>}
  <button type="submit" disabled={blocked||saving||samePendingRecipe()||submitted||mismatch||!verified||parsed.status==='unknown'}>{saving?'Creating sketch…':'Create locus sketch'}</button>{state.browsingReference&&<small role="status">Open this reference region as a working construct before creating a locus sketch.</small>}{message&&<small role="status">{message}</small>}
  {draft&&<button type="button" disabled={blocked||saving} onClick={()=>{if(owns()&&currentDraftMatches())recovery.discardDraft(capability);}}>Discard prepared points</button>}
  {parsed.status==='unknown'&&<div><p>Unrecognized sketch preparation retained. Copy it before deliberate discard. Submitted requests may still complete.</p><textarea aria-label="Unrecognized numeric sketch preparation" readOnly value={JSON.stringify(parsed.raw)}/><button type="button" disabled={blocked} onClick={()=>{if(owns())recovery.discardUnknown(parsed.raw,capability);}}>Discard unrecognized numeric preparation</button></div>}
  {submissions.length>0&&<div role="status">Sketch save unconfirmed or retained locally. Use Resume syncing or review the original requests; do not submit the same preparation again.{submissions.map(item=><small key={item.operationId}>{item.operationId} · {item.status}{item.error?' · '+item.error:''}</small>)}<button type="button" onClick={onOpenRecovery}>Review original sketch requests</button></div>}
  <small role="status">{evidenceError||storageStatus.message}</small>
 </form></details>;
}
