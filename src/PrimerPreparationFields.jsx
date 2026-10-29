import {useOwnedNumericKeys} from './use-owned-numeric-keys.js';
import {useOptimizerPendingSection,optimizerDraftMatches} from './optimizer-pending-edits.js';
import React,{useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {readPrimerInputFields,patchPrimerInputField} from '../shared/primer-input-fields.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

// This form edits explicit fields only. Its parent retains the original JSON
// and applies the existing binding/manual-import ownership policy.
export default function PrimerPreparationFields({fragmentBuffer,input,kind,owner,sourceContext,readOnly=false,onChange,presentationReceipt,presentationContext,isPresentationCurrent}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,owner,sourceKey,readOnly,presentationContext]);
 const {ownership:_sourceOwnership,...sourceIdentity}=sourceContext||{};
 const sourceIdentityKey=JSON.stringify(sourceIdentity);
 const draftScope=useMemo(()=>({}),[epoch,kind,owner,sourceIdentityKey,readOnly,presentationContext]);
 const committed=useRef(null),delegate=useRef(null),[localDrafts,setLocalDrafts]=useState(null),drafts=fragmentBuffer?fragmentBuffer.read('PrimerPreparationFields'):localDrafts,setDrafts=value=>fragmentBuffer?fragmentBuffer.write('PrimerPreparationFields',value):setLocalDrafts(value);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const entry={owner:lifetime,onChange};delegate.current=entry;return()=>{if(delegate.current===entry)delegate.current=null;};},[lifetime,onChange]);
 const current=()=>committed.current===lifetime&&!readOnly&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===epoch&&JSON.stringify(sourceContext??null)===sourceKey&&(presentationContext===undefined||isPresentationCurrent?.(presentationContext)===true);

 const carried=drafts?.scope===draftScope&&presentationReceipt?.context===presentationContext&&presentationReceipt?.owner===owner&&presentationReceipt?.input===input&&presentationReceipt?.token===drafts?.token;
 const visibleDraft=drafts&&(fragmentBuffer||drafts.owner===lifetime||carried)?drafts:null;
 const numericKeys=useOwnedNumericKeys(current,visibleDraft?.values??null);
 const model=readPrimerInputFields(input,kind),local=visibleDraft?.values||{};
 const pendingRoot=useRef(null),pendingFields=model.ok?model.fields.filter(field=>Object.hasOwn(local,field.key)&&!optimizerDraftMatches(local[field.key].raw,field.provided?field.value:undefined)):[];
 useOptimizerPendingSection({order:30,count:pendingFields.length,current,rootRef:pendingRoot,findTarget:root=>[...root.querySelectorAll('[data-primer-field]')].find(node=>node.getAttribute('data-primer-field')===pendingFields[0]?.key)});
 const target=sourceContext?.selection;
 const validTarget=Number.isSafeInteger(target?.start)&&Number.isSafeInteger(target?.end)&&target.start>=0&&target.end>target.start&&typeof sourceContext?.workingSequence==='string'&&target.end<=sourceContext.workingSequence.length;
 function change(field,raw){
  if(!current())return;
  const result=patchPrimerInputField(input,kind,field.key,field.key==='requireAll'?(raw==='true'?true:raw==='false'?false:raw):raw);
  const token=fragmentBuffer?.editToken||visibleDraft?.token||{};
  setDrafts({owner:lifetime,scope:draftScope,token,values:{...local,[field.key]:{raw,error:result.ok?null:result.error}}});
  if(result.ok&&result.text!==input&&current()&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,{primerEditToken:token});
 }
 return <fieldset ref={pendingRoot} tabIndex={-1} className="primer-preparation-fields" disabled={readOnly||!workspaceFieldStore.actorAvailable()}>
  <legend>Structured primer preparation</legend>
  <p>Explicit fields edit the Advanced JSON input. Omitted values stay omitted; defaults below are hints, not applied settings. Search template, target scope, and supplied candidates remain controlled by the existing input binding.</p>
  {sourceContext&&<p>Current workspace context (not certification of supplied inputs): {sourceContext.genome??'unspecified assembly'} / {sourceContext.chrom??'unspecified contig'} · working revision {sourceContext.sequenceRevision??'unspecified'} · display strand {sourceContext.strand??'unspecified'}. {typeof sourceContext.workingSequence==='string'?`Full working search template: ${sourceContext.workingSequence.length} bp. `:''}{validTarget?`Current local working target [${target.start}, ${target.end}); binding status above determines applicability.`:'No exact current target declared; supplied/manual fields are not replaced by this form.'}</p>}
  {!model.ok?<p role="alert">{model.error} Repair Advanced JSON to use structured fields; the original draft is unchanged.</p>:<>
   <p>Candidate preparation parameters and solver constraints are distinct. No field runs optimization or applies DNA.</p>
   {model.fields.map(field=>{
    const entry=local[field.key],value=entry?entry.raw:field.provided&&field.value!==null&&['number','boolean'].includes(typeof field.value)?String(field.value):'';
    const error=entry?.error??field.error;
    return <label key={field.key}>{field.label} ({field.unit}) · {field.usage==='solver'?'solver constraints':field.usage==='preparation'?'candidate preparation':'candidate preparation and solver filter'}
     {field.key==='requireAll'?<select data-primer-field={field.key} aria-label={field.label} value={value} disabled={readOnly||!workspaceFieldStore.actorAvailable()} onChange={event=>change(field,event.target.value)}><option value="">Omitted (Advanced JSON controls omission)</option><option value="true">Required</option><option value="false">Not required</option></select>:<input type="text" inputMode="decimal" data-primer-field={field.key} aria-label={field.label} value={value} disabled={readOnly||!workspaceFieldStore.actorAvailable()} onChange={event=>change(field,event.target.value)} onKeyDown={event=>numericKeys(event,{enabled:event.key==='Escape',hasDraft:Object.hasOwn(local,field.key),onCommit:()=>{},onRestore:()=>{const values={...local};delete values[field.key];setDrafts(Object.keys(values).length?{...visibleDraft,values}:null);}})}/>}
     <small>{field.defaultHint}</small>{error&&<span role="alert">{error}</span>}
    </label>;
   })}
  </>}
 </fieldset>;
}
