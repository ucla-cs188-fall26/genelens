import {useOptimizerPendingSection} from './optimizer-pending-edits.js';
import React,{useId,useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {editGuideTargetMembership} from '../shared/guide-target-membership.js';
import {readGuideDatasetFields,patchGuideDatasetField} from '../shared/guide-dataset-fields.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {useOwnedNumericKeys} from './use-owned-numeric-keys.js';
const pageSize=20;
export default function GuideDatasetFields({fragmentBuffer,input,kind,userId,owner,sourceContext,inputScope,readOnly=false,onChange,presentationReceipt,presentationContext,isPresentationCurrent}){
 const descriptionId=useId();
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const {workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,userId,owner,sourceKey,workingSequence,inputScope?.owner,readOnly,presentationContext]),committed=useRef(null),delegate=useRef(null);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const value={owner:lifetime,onChange};delegate.current=value;return()=>{if(delegate.current===value)delegate.current=null;};},[lifetime,onChange]);
 const targets=useMemo(()=>readGuideDatasetFields(input,kind,'targets'),[input,kind]),candidates=useMemo(()=>readGuideDatasetFields(input,kind,'candidates'),[input,kind]);
 const draftScope=useMemo(()=>({}),[epoch,kind,userId,owner,sourceKey,workingSequence,readOnly,presentationContext]);
 const [localStored,setLocalStored]=useState(null),stored=fragmentBuffer?fragmentBuffer.read('GuideDatasetFields'):localStored,setStored=value=>fragmentBuffer?fragmentBuffer.write('GuideDatasetFields',value):setLocalStored(value),carried=stored?.scope===draftScope&&presentationReceipt?.context===presentationContext&&presentationReceipt?.owner===owner&&presentationReceipt?.input===input&&presentationReceipt?.token===stored?.token,local=stored&&(fragmentBuffer||stored.owner===lifetime||carried)?stored:{owner:lifetime,indices:{targets:0,candidates:0},drafts:{},error:null};
 const available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 function current(){const {workingSequence:sequence,...now}=sourceContext??{};return committed.current===lifetime&&!readOnly&&available&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&sequence===workingSequence&&JSON.stringify(now)===sourceKey&&typeof inputScope?.isCurrent==='function'&&inputScope.isCurrent()===true&&(presentationContext===undefined||isPresentationCurrent?.(presentationContext)===true)&&committed.current===lifetime;}
 const numericKeys=useOwnedNumericKeys(current,local);
 const pendingRoot=useRef(null),pendingFields=Object.entries(local.drafts).filter(([token,raw])=>{try{const[key,index,field]=JSON.parse(token),data=key==='targets'?targets:candidates,row=data.rows?.[index];return raw!==String(row&&typeof row==='object'&&typeof row[field]==='number'?row[field]:'');}catch{return false;}});
 useOptimizerPendingSection({order:20,count:pendingFields.length,current,rootRef:pendingRoot,findTarget:root=>root.querySelector(':scope > summary')});
 function select(key,index,total){if(!current()||!Number.isSafeInteger(index)||index<0||index>=total)return;setStored({...local,indices:{...local.indices,[key]:index},error:null});}
 function change(key,index,field,raw){if(!current())return;setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},drafts:{...local.drafts,[JSON.stringify([key,index,field])]:raw},error:null});}
 function update(key,index,field){
  if(!current())return;const token=JSON.stringify([key,index,field]);if(!Object.hasOwn(local.drafts,token))return;
  const result=patchGuideDatasetField(input,kind,key,index,field,local.drafts[token]);if(!current())return;
  if(!result.ok){setStored({...local,error:result.error});return;}
  if(result.text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken||local.token});else if(result.text===input){const drafts={...local.drafts};delete drafts[token];setStored({...local,drafts,error:null});}
 }
 function membership(){
  const targetIndex=local.indices.targets??0,candidateIndex=local.indices.candidates??0,target=targets.rows[targetIndex],candidate=candidates.rows[candidateIndex],targetId=typeof target==='string'?target:target?.id,candidateId=candidate?.id,ready=targets.ok&&candidates.ok&&typeof targetId==='string'&&!!targetId&&typeof candidateId==='string'&&!!candidateId,links=Array.isArray(candidate?.targets)?candidate.targets:[],count=ready?links.filter(value=>value===targetId).length:0;
  function updateLink(operation){if(!current())return;const result=editGuideTargetMembership(input,kind,operation,{candidateIndex,targetIndex});if(!current())return;if(!result.ok){setStored({...local,error:result.error});return;}if(result.text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken||local.token});}
  return <fieldset disabled={readOnly||!available}><legend>Supplied candidate target coverage links</legend><p>Uses the original target and candidate rows selected above. A link is a supplied optimization coverage assertion, not demonstrated alignment, cleavage, genome-wide specificity or biological efficacy. Editing retains original geometry and scores under the existing manual-input ownership policy.</p><p>Selected target: {typeof targetId==='string'?targetId:'unrecognized original identity'}. Selected candidate: {typeof candidateId==='string'?candidateId:'unrecognized original identity'}.</p><p>{!ready?'Choose original structured rows above; no target or candidate is invented.':count>1?'Multiple original selected links are ambiguous; review Advanced JSON.':count===1?'The original candidate is linked to this target.':'The original candidate is not linked to this target.'}</p>{kind==='population-crispr'&&<p>Original cohort compatibility readiness and explicit review remain authoritative. Target links do not create or revalidate compatibility data.</p>}<button type="button" disabled={!ready} onClick={()=>updateLink('link')}>Link selected candidate to selected target</button><button type="button" disabled={!ready} onClick={()=>updateLink('unlink')}>Unlink selected candidate from selected target</button></fieldset>;
 }
 function section(key,data){
  const index=local.indices[key],row=data.rows[index],id=key==='targets'&&typeof row==='string'?row:row?.id,start=Math.floor(index/pageSize)*pageSize,stop=Math.min(data.rows.length,start+pageSize),fields=key==='targets'?['coverage']:kind==='minimal-guides'?['offTarget']:['efficiency','offTarget'];
  return <fieldset disabled={readOnly||!available}><legend>{key==='targets'?'Target coverage':'Supplied candidate scores'}</legend>
   {!data.ok?<p role="status">{data.error} Original JSON remains available.</p>:!data.rows.length?<p>No {key} supplied. Use the existing source binding or enter the complete dataset in Advanced JSON.</p>:<>
    <p>{data.rows.length} original {key}; rows {start+1}–{stop} shown. Every row remains available through these controls and complete JSON exports.</p>
    <label>{key==='targets'?'Target row':'Candidate row'}<select data-guide-dataset={key} value={String(index)} onChange={event=>select(key,Number(event.target.value),data.rows.length)}>{data.rows.slice(start,stop).map((value,offset)=><option key={start+offset} value={String(start+offset)}>Row {start+offset+1}: {typeof value==='string'?value:typeof value?.id==='string'?value.id:'unrecognized identity'}</option>)}</select></label>
    <div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>select(key,Math.max(0,start-pageSize),data.rows.length)}>Previous {key} page</button><button type="button" disabled={stop>=data.rows.length} onClick={()=>select(key,stop,data.rows.length)}>Next {key} page</button></div>
    <p>Selected original row {index+1}: {typeof id==='string'?id:'unrecognized identity'}. Identity and target links are unchanged by these controls.</p>
    {fields.map(field=>{const token=JSON.stringify([key,index,field]),value=local.drafts[token]??(row&&typeof row==='object'&&typeof row[field]==='number'?String(row[field]):'');return <label key={field}>{field==='coverage'?'Required guides for this target':field==='efficiency'?'Supplied efficiency score':'Supplied off-target score'}
     <input type="text" inputMode="decimal" aria-label={field==='coverage'?'Required guides for this target':field==='efficiency'?'Supplied efficiency score':'Supplied off-target score'} aria-describedby={descriptionId+'-'+key+'-'+field} data-guide-row-field={key+':'+field} value={value} onChange={event=>change(key,index,field,event.target.value)} onKeyDown={event=>numericKeys(event,{hasDraft:Object.hasOwn(local.drafts,token),onCommit:()=>update(key,index,field),onRestore:()=>{const drafts={...local.drafts};delete drafts[token];setStored({...local,drafts,error:null});}})}/>
     <small id={descriptionId+'-'+key+'-'+field}>{field==='coverage'?`Omitted object coverage uses 1; string targets use top-level coverage (${data.coverage==null?'omitted or null: 1':typeof data.coverage==='number'?data.coverage:'not numeric; review Advanced JSON'}). Updating a string target makes its own coverage explicit.`:field==='efficiency'?kind==='population-crispr'?'Cohort compatibility requires explicit finite efficiency. These are supplied or local heuristic scores, not validated measurements.':'Omitted scoring efficiency uses 1. These are supplied or local heuristic scores, not validated measurements.':'Omitted off-target score uses 0. Local scores do not establish genome-wide specificity.'}</small>
     <button type="button" disabled={!Object.hasOwn(local.drafts,token)} onClick={()=>update(key,index,field)}>Update {key==='targets'?'target coverage':field==='efficiency'?'candidate efficiency':'candidate off-target score'}</button>
    </label>;})}
   </>}
  </fieldset>;
 }
 return <details ref={pendingRoot} className="guide-dataset-fields"><summary>Guide targets and candidate scores</summary>
  <p>Updates change only the explicit original row field. They never run optimization or change DNA. All other input fields, cohort evidence, coordinates and target memberships are retained. Uniqueness and supplied score accuracy still require independent evidence.</p>
  {section('targets',targets)}{section('candidates',candidates)}{membership()}{local.error&&<p role="alert">{local.error} No input was changed.</p>}
 </details>;
}
