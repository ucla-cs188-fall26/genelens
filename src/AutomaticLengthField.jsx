import React,{useId,useMemo} from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
// Local text preparation only: the existing owner retains scientific settings.
export default function AutomaticLengthField({settingId,label,value,min,max,draftOwner,context,isCurrent,onCommit}){
 const fallback=useMemo(()=>({}),[]),owner=draftOwner??fallback,id=useId(),fieldLabel=/\bbases$/.test(label)?label:label+' (bases)';
 const current=()=>{try{return !isCurrent||isCurrent()===true;}catch{return false;}};
 const draft=useOwnedNumericDraft({value,owner,context,min,max,integer:true,label:fieldLabel,operation:'Length change',onCommit:next=>{if(current())onCommit(next);}});
 return <label>{label} <SettingsControl id={settingId}><input type="text" inputMode="numeric" aria-label={fieldLabel} value={draft.raw} aria-invalid={!draft.valid||undefined} aria-describedby={id} onChange={event=>{if(current())draft.onChange(event);}} onKeyDown={event=>{if(current())draft.onKeyDown(event);}}/></SettingsControl><small id={id} role={!draft.valid?'status':undefined}>{draft.error||draft.guidance||min+' to '+max+' whole bases. Enter applies; Escape restores.'}{draft.dirty&&<> Current candidates use the committed length until Enter applies a valid draft.</>}</small></label>;
}
