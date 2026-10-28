import React from 'react';
import AutomaticLengthField from './AutomaticLengthField.jsx';
import {SettingsControl} from './settings-destination-context.js';
import { GUIDE_CONFIGURATIONS } from '../shared/local-guides.js';

export default function GuideConfiguration({value,onChange,draftOwner,isDraftCurrent}) {
  const config=value||GUIDE_CONFIGURATIONS[0];
  const update=patch=>onChange({...config,...patch,id:'custom',label:'User-configured nuclease'});
  return <fieldset><legend>Nuclease and PAM configuration</legend>
    <label>Nuclease preset <SettingsControl id="settings.guides.nuclease"><select value={config.id||'custom'} onChange={event=>{const selected=GUIDE_CONFIGURATIONS.find(item=>item.id===event.target.value);onChange(selected||{...config,id:'custom',label:'User-configured nuclease'});}}>
      {GUIDE_CONFIGURATIONS.map(item=><option key={item.id} value={item.id}>{item.label} · {item.pam} · {item.length} bases</option>)}<option value="custom">Custom local geometry</option>
    </select></SettingsControl></label>
    <label>PAM pattern <SettingsControl id="settings.guides.pam"><input value={config.pam} maxLength={12} onChange={event=>update({pam:event.target.value.toUpperCase()})}/></SettingsControl></label>
    <label>PAM position <SettingsControl id="settings.guides.pam-side"><select value={config.pamSide} onChange={event=>update({pamSide:event.target.value})}><option value="3prime">3′ of guide</option><option value="5prime">5′ of guide</option></select></SettingsControl></label>
    <AutomaticLengthField settingId="settings.guides.length" label="Guide length" value={config.length} min={15} max={35} draftOwner={draftOwner} context={config} isCurrent={isDraftCurrent} onCommit={length=>update({length})}/>
    <small>Both strands. Selected targets restrict guide overlap; available flanks provide PAM context. Custom settings describe geometry, not validated nuclease activity. Committed setting changes immediately make previous candidates pending.</small>
    {config.id!=='custom'&&config.source&&<a href={config.source} target="_blank" rel="noreferrer">Preset source</a>}
  </fieldset>;
}
