import React from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {GENETIC_CODES} from '../shared/local-orfs.js';
export default function OrfConfiguration({value,onChange}) {
  const config={geneticCode:1,startPolicy:'ATG',circular:false,partialPolicy:'include',strands:['+','-'],frames:[1,2,3],...value};
  const update=patch=>onChange({...config,...patch});
  return <fieldset><legend>ORF interpretation</legend>
    <label>Genetic code (chosen default)<SettingsControl id="settings.orfs.code"><select value={config.geneticCode} onChange={event=>update({geneticCode:Number(event.target.value)})}>{GENETIC_CODES.map(table=><option key={table.id} value={table.id}>{table.name}{table.contextDependent.length?' · context required':''}</option>)}</select></SettingsControl></label>
    <label>Initiation policy<SettingsControl id="settings.orfs.initiation"><select value={config.startPolicy} onChange={event=>update({startPolicy:event.target.value})}><option value="ATG">ATG only</option><option value="table">NCBI table initiators</option></select></SettingsControl></label>
    <label>Strands<SettingsControl id="settings.orfs.strands"><select value={config.strands.join(',')} onChange={event=>update({strands:event.target.value.split(',')})}><option value="+,-">Both</option><option value="+">Forward</option><option value="-">Reverse</option></select></SettingsControl></label>
    <label>Reading frames<SettingsControl id="settings.orfs.frames"><select value={config.frames.join(',')} onChange={event=>update({frames:event.target.value.split(',').map(Number)})}><option value="1,2,3">All three</option>{[1,2,3].map(frame=><option key={frame} value={frame}>{frame}</option>)}</select></SettingsControl></label>
    <label><SettingsControl id="settings.orfs.circular"><input type="checkbox" checked={config.circular} onChange={event=>update({circular:event.target.checked})}/></SettingsControl> Interpret supplied template as circular (explicit choice)</label>
    <label>Partial candidates<SettingsControl id="settings.orfs.partial"><select value={config.partialPolicy} onChange={event=>update({partialPolicy:event.target.value})}><option value="include">Include uncertain/truncated ends</option><option value="complete-only">Observed stop required</option></select></SettingsControl></label>
    <small>Candidate ORFs are not annotated genes. Circular candidates retain separate origin-crossing segments. Context-dependent genetic codes remain unresolved without termination context.</small>
  </fieldset>;
}
