import {originalRecordCoordinatePresentation} from '../shared/original-record-coordinate-presentation.js';
import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {download} from './api.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import {serializeRetainedOriginalRecords} from '../shared/original-records-export.js';
export const ORIGINAL_RECORD_PAGE_SIZE=100;
const label=value=>typeof value==='string'&&value.trim()?value:typeof value==='number'&&Number.isFinite(value)?String(value):'Unavailable';

/** Read-only window over the EXACT retained occurrence array, never a second
 * scientific catalog. Scope is supplied by the actual inspection owner. */
export default function ObservedOriginalRecords({selection,records,declaredCount,scope,onExportError}){
 const token=useMemo(()=>({}),[scope?.owner,selection,records]),committed=useRef(null),length=records.length;
 const [state,setState]=useState(null),[admission,setAdmission]=useState(null),value=state?.token===token?state:null;
 useInsertionEffect(()=>{const current={token,selection,records,length,scope,page};committed.current=current;return()=>{if(committed.current===current)committed.current=null;};});
 const currentToken=()=>committed.current?.token===token&&committed.current.records===records&&committed.current.selection===selection&&committed.current.length===length&&records.length===length&&committed.current.page===page;
 const current=()=>{try{const entry=committed.current,owner=entry?.scope?.owner;if(!currentToken()||owner===null||!['object','function'].includes(typeof owner))return false;const allowed=entry.scope.isCurrent(selection,records)===true;return allowed&&committed.current===entry&&currentToken();}catch{return false;}};
 const pages=Math.max(1,Math.ceil(length/ORIGINAL_RECORD_PAGE_SIZE)),page=Math.min(value?.page??0,pages-1),allowed=admission?.token===token&&admission.allowed;
 useLayoutEffect(()=>{const allowed=current();setAdmission(previous=>previous?.token===token&&previous.allowed===allowed?previous:{token,allowed});if(value&&(value.page??0)!==page)setState(previous=>previous?.token===token?{...previous,page}:previous);});
 function change(patch){if(!current()){if(currentToken())setState(previous=>({...((previous?.token===token)?previous:null),token,message:'This inspection is unavailable in the current account, document or source context.'}));return false;}setState(previous=>({...((previous?.token===token)?previous:null),token,page,...patch}));return true;}
 const pageDraft=useOwnedNumericDraft({value:page+1,owner:token,context:token,min:1,max:pages,integer:true,label:'Original records page',operation:'Original record paging',commitValidOnChange:true,onCommit:next=>{if(current())change({page:next-1,record:null});}});
 const count=Number.isSafeInteger(declaredCount)&&declaredCount>=0?declaredCount:null;
 async function exportRecords(){
  if(!current())return;
  try{const text=serializeRetainedOriginalRecords(selection,records);if(current())download('biolens-retained-original-records.json',text,'application/json');}
  catch(error){if(current()){change({message:error.message});onExportError?.(error.message);}}
 }
 function inspect(index){if(!current())return;try{change({record:index,recordText:JSON.stringify(records[index],null,2)??'Original value unavailable',message:null});}catch(error){change({record:null,message:`Original metadata could not be displayed: ${error.message}`});}}
 if(!allowed)return <section aria-label="Original observed records"><p>Summary observed-record count: {count??'Unavailable'}. Retained original occurrences: {length}.</p><p role="status">Original-record controls require a current inspection context. Unknown source provenance does not establish biological absence or scientific eligibility.</p></section>;
 return <section aria-label="Original observed records">
  <p>Summary observed-record count: {count??'Unavailable'}. Retained original occurrences: {length}. {count===null||count!==length?'Completeness is unavailable; the declared count and attached originals are separate evidence.':'These are retained observations, not proof of biological completeness.'}</p>
  <details open={value?.open===true} onToggle={event=>change({open:event.currentTarget.open})}><summary>Original observed records ({length})</summary>
   {value?.open&&<>
    <p role="status">{length?`Original occurrences ${page*ORIGINAL_RECORD_PAGE_SIZE+1}–${Math.min(length,(page+1)*ORIGINAL_RECORD_PAGE_SIZE)} of ${length}. Original order and repeated occurrences are retained.`:'No original rows are attached to this summary. This does not establish biological absence.'}</p>
    <div role="group" aria-label="Original records pages">
     <button disabled={page===0} onClick={()=>change({page:0,record:null})}>First original records</button><button disabled={page===0} onClick={()=>change({page:page-1,record:null})}>Previous original records</button>
     <label>Original records page <input aria-label="Original records page" type="text" inputMode="numeric" value={pageDraft.raw} aria-invalid={!pageDraft.valid||undefined} aria-describedby="original-record-page-help" onChange={event=>{if(current())pageDraft.onChange(event);}} onKeyDown={event=>{if(current())pageDraft.onKeyDown(event);}}/></label>
     <button disabled={page>=pages-1} onClick={()=>change({page:page+1,record:null})}>Next original records</button><button disabled={page>=pages-1} onClick={()=>change({page:pages-1,record:null})}>Last original records</button>
    </div>
    <small id="original-record-page-help" role={!pageDraft.valid?'status':undefined}>{pageDraft.error||pageDraft.guidance||`1 to ${pages} pages. Valid changes apply immediately; Escape restores incomplete text.`}</small>
    <ol start={page*ORIGINAL_RECORD_PAGE_SIZE+1}>{Array.from({length:Math.min(ORIGINAL_RECORD_PAGE_SIZE,Math.max(0,length-page*ORIGINAL_RECORD_PAGE_SIZE))},(_,offset)=>{const index=page*ORIGINAL_RECORD_PAGE_SIZE+offset,record=records[index],coordinates=originalRecordCoordinatePresentation(record);return <li key={index} data-original-record-ordinal={index+1}><span>{label(record?.name??record?.id)} · ID {label(record?.id)} · {coordinates.label} · source {label(record?.source)} · version {label(record?.sourceVersion)}</span><details><summary>Original coordinate values</summary><p>{coordinates.native}</p></details><button onClick={()=>inspect(index)}>Inspect original occurrence {index+1}</button></li>;})}</ol>
    {Number.isSafeInteger(value.record)&&value.record>=0&&value.record<length&&<section aria-label={`Original occurrence ${value.record+1}`}><p>Original occurrence {value.record+1}. Supplied JSON metadata, not inferred working-DNA coordinates or scientific validation.</p><pre tabIndex={0} style={{maxHeight:240,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value.recordText}</pre></section>}
    <button onClick={exportRecords}>Export retained original records (JSON)</button>
   </>}
  </details>
  {value?.message&&<p role="status">{value.message}</p>}
 </section>;
}
