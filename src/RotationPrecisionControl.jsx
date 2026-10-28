import React,{useId,useMemo} from 'react';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';

/** Local camera presentation only; reuse the original rotation delegate. */
export default function RotationPrecisionControl({rotation,owner,isCurrent,onChange}){
 const fallback=useMemo(()=>({}),[]),scope=owner??fallback,id=useId();
 const current=()=>{try{return !isCurrent||isCurrent()===true;}catch{return false;}};
 const draft=useOwnedNumericDraft({value:rotation??'',owner:scope,context:scope,min:-3.14,max:3.14,label:'Rotation in radians',operation:'Rotation',onCommit:value=>{if(current())onChange?.({target:{value:String(value)}});}});
 return <details className="rotation-precision" style={{minWidth:0,maxWidth:'100%'}}>
  <summary title="Enter a precise rotation angle in radians" style={{minHeight:44,minWidth:44,boxSizing:'border-box',padding:'10px 4px'}}>Precision</summary>
  <label>Rotation (radians){' '}
  <input aria-label="Rotation in radians" type="text" inputMode="decimal" value={draft.raw} aria-invalid={!draft.valid||undefined} aria-describedby={id}
   style={{width:'8ch',minHeight:44,maxWidth:'100%',boxSizing:'border-box'}}
   onChange={event=>{if(current())draft.onChange(event);}} onKeyDown={event=>{if(current())draft.onKeyDown(event);}}/>
  <small id={id} role={!draft.valid?'status':undefined} style={{display:'block'}}>{draft.error||draft.guidance||'−3.14 to 3.14 rad. Enter applies; Escape restores.'}</small>
  </label>
 </details>;
}
