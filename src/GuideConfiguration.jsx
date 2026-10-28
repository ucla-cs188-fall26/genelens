import React,{useId,useMemo} from 'react';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import {SettingsControl} from './settings-destination-context.js';
import { GUIDE_CONFIGURATIONS } from '../shared/local-guides.js';

export default function GuideConfiguration({value,onChange,draftOwner,isDraftCurrent}) {
  const config=value||GUIDE_CONFIGURATIONS[0];
  const update=patch=>onChange({...config,...patch,id:'custom',label:'User-configured nuclease'});
  const fallback=useMemo(()=>({}),[]),owner=draftOwner??fallback,validationId=useId();
  const current=()=>{try{return !isDraftCurrent||isDraftCurrent()===true;}catch{return false;}};
  const length=useOwnedNumericDraft({value:config.length,owner,context:config,min:15,max:35,integer:true,label:'Guide length (bases)',operation:'New guide length',onCommit:next=>{if(current())update({length:next});}});
  return <fieldset><legend>Nuclease and PAM configuration</legend>
    <label>Nuclease preset <SettingsControl id="settings.guides.nuclease"><select value={config.id||'custom'} onChange={event=>{const selected=GUIDE_CONFIGURATIONS.find(item=>item.id===event.target.value);onChange(selected||{...config,id:'custom',label:'User-configured nuclease'});}}>
      {GUIDE_CONFIGURATIONS.map(item=><option key={item.id} value={item.id}>{item.label} · {item.pam} · {item.length} bases</option>)}<option value="custom">Custom local geometry</option>
    </select></SettingsControl></label>
    <label>PAM pattern <SettingsControl id="settings.guides.pam"><input value={config.pam} maxLength={12} onChange={event=>update({pam:event.target.value.toUpperCase()})}/></SettingsControl></label>
    <label>PAM position <SettingsControl id="settings.guides.pam-side"><select value={config.pamSide} onChange={event=>update({pamSide:event.target.value})}><option value="3prime">3′ of guide</option><option value="5prime">5′ of guide</option></select></SettingsControl></label>
    <label>Guide length <SettingsControl id="settings.guides.length"><input type="text" inputMode="numeric" aria-label="Guide length (bases)" value={length.raw} aria-invalid={!length.valid||undefined} aria-describedby={validationId} onChange={event=>{if(current())length.onChange(event);}} onKeyDown={event=>{if(current())length.onKeyDown(event);}}/></SettingsControl></label>
    <small id={validationId} role={!length.valid?"status":undefined}>{length.error||length.guidance||'15 to 35 whole bases. Enter applies; Escape restores.'}{length.dirty&&<> Current candidates use the committed length until Enter applies a valid draft.</>}</small>
    <small>Both strands. Selected targets restrict guide overlap; available flanks provide PAM context. Custom settings describe geometry, not validated nuclease activity. Committed setting changes immediately make previous candidates pending.</small>
    {config.id!=='custom'&&config.source&&<a href={config.source} target="_blank" rel="noreferrer">Preset source</a>}
  </fieldset>;
}
