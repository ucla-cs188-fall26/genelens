import React,{useId,useMemo} from 'react';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';

// Presentation only: the existing slider delegate owns navigation/persistence.
export default function SliderPrecisionControl({value,min,max,label,units,owner,isCurrent,onChange}){
 const fallback=useMemo(()=>({}),[]),id=useId();
 const current=()=>{try{return !isCurrent||isCurrent()===true;}catch{return false;}};
 const draft=useOwnedNumericDraft({value,owner:owner??fallback,context:owner??fallback,min,max,integer:true,label,operation:label,onCommit:next=>{if(current())onChange?.({target:{value:String(next)}});}});
 return <details className="slider-precision"><summary style={{minHeight:44,minWidth:44,padding:'10px 4px',boxSizing:'border-box'}}>Precision</summary><label>{label} <input aria-label={label} type="text" inputMode="numeric" value={draft.raw} aria-invalid={!draft.valid||undefined} aria-describedby={id} style={{width:'9ch',minHeight:44,maxWidth:'100%'}} onChange={event=>{if(current())draft.onChange(event);}} onKeyDown={event=>{if(current())draft.onKeyDown(event);}}/></label><small id={id} role={!draft.valid?'status':undefined}>{draft.error||draft.guidance||`${min} to ${max} ${units}. Enter applies; Escape restores.`}</small></details>;
}
