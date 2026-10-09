// Presets are source selections, never a claim about biology inferred from a name.
export const evidencePresets = [
  {id:'core',label:'Core genome context',requiresSample:false},
  {id:'regulation',label:'Regulatory evidence',requiresSample:true},
  {id:'methylation',label:'Measured methylation',requiresSample:true},
];
export function resolveEvidencePreset(catalog, {preset='core',sample=null,pinned=[]}={}) {
  const definition=evidencePresets.find(item=>item.id===preset);
  if(!definition)throw new Error('Unknown evidence preset.');
  const kept=pinned.map(id=>catalog.find(track=>track.id===id)).filter(Boolean);
  if(definition.requiresSample&&!sample)return {tracks:kept,status:'unresolved',reason:'Choose an explicit sample or tissue; no assay is inferred from the locus.'};
  const candidates=catalog.filter(track=>track.compatibility?.state==='available');
  const selected=preset==='core'?
    ['ncbiRefSeqCurated','phastCons100way'].map(id=>candidates.find(track=>track.id===id)).filter(Boolean):
    candidates.filter(track=>track.sample===sample&&track.measurementFamily===preset&&track.measurementRole==='measured');
  const tracks=[...new Map([...selected,...kept].map(track=>[track.id,track])).values()];
  return {tracks,status:selected.length?'resolved':'unavailable',reason:selected.length?null:'No registered source with matching explicit measurement and sample metadata is available. Select a source manually; names do not establish assay semantics.'};
}
