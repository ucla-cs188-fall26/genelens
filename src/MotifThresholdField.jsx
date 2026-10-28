import React,{useId,useMemo} from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
export default function MotifThresholdField({value,draftOwner,context,isCurrent,onCommit}){
 const fallback=useMemo(()=>({}),[]),owner=draftOwner??fallback,id=useId();
 const current=()=>{try{return !isCurrent||isCurrent()===true;}catch{return false;}};
 const draft=useOwnedNumericDraft({value:value??'',owner,context,min:-1000,max:1000,allowEmpty:true,commitChangedOnce:true,label:'Global profile log2-odds threshold',operation:'Threshold change',onCommit:next=>{if(current())onCommit(next);}});
 return <label>Global profile log2-odds threshold <SettingsControl id="settings.motifs.threshold"><input aria-label="Global profile log2-odds threshold" type="text" inputMode="decimal" placeholder="Use collection thresholds" value={draft.raw} aria-invalid={!draft.valid||undefined} aria-describedby={id} onChange={event=>{if(current())draft.onChange(event);}} onKeyDown={event=>{if(current())draft.onKeyDown(event);}}/></SettingsControl><small id={id} role={!draft.valid?'status':undefined}>{draft.error||draft.guidance||'Log2 odds from -1000 to 1000; blank uses the declared threshold of each profile. Enter applies; Escape restores.'}{draft.dirty&&<> Scoring uses the committed threshold until Enter applies the draft.</>}</small></label>;
}
