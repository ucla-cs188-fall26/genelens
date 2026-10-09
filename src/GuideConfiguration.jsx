import React from 'react';
import { GUIDE_CONFIGURATIONS } from '../shared/local-guides.js';

export default function GuideConfiguration({value,onChange}) {
  const config=value||GUIDE_CONFIGURATIONS[0];
  const update=patch=>onChange({...config,...patch,id:'custom',label:'User-configured nuclease'});
  return <fieldset><legend>Nuclease and PAM configuration</legend>
    <label>Nuclease preset <select value={config.id||'custom'} onChange={event=>{const selected=GUIDE_CONFIGURATIONS.find(item=>item.id===event.target.value);onChange(selected||{...config,id:'custom',label:'User-configured nuclease'});}}>
      {GUIDE_CONFIGURATIONS.map(item=><option key={item.id} value={item.id}>{item.label} · {item.pam} · {item.length} bases</option>)}<option value="custom">Custom local geometry</option>
    </select></label>
    <label>PAM pattern <input value={config.pam} maxLength={12} onChange={event=>update({pam:event.target.value.toUpperCase()})}/></label>
    <label>PAM position <select value={config.pamSide} onChange={event=>update({pamSide:event.target.value})}><option value="3prime">3′ of guide</option><option value="5prime">5′ of guide</option></select></label>
    <label>Guide length <input type="number" min="15" max="35" value={config.length} onChange={event=>update({length:event.target.value===''?'':Number(event.target.value)})}/></label>
    <small>Both strands. Selected targets restrict guide overlap; available flanks provide PAM context. Custom settings describe geometry, not validated nuclease activity. Changing settings immediately makes previous candidates pending.</small>
    {config.id!=='custom'&&config.source&&<a href={config.source} target="_blank" rel="noreferrer">Preset source</a>}
  </fieldset>;
}
