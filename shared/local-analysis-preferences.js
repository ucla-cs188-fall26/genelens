const layers=['motifs','orfs','guides','primers','transcripts'];
// Preferences are durable; manual execution commands are not.
export function persistentAnalysisSettings(settings){
  return {...settings,layers:Object.fromEntries(layers.filter(id=>settings.layers?.[id]).map(id=>[id,{paused:!!settings.layers[id].paused}]))};
}
export function requestAnalysisLayer(previous,owner,id){
  if(!layers.includes(id))throw new Error('Unknown automatic analysis layer.');
  const nonces=previous.owner===owner?previous.nonces:{};
  return {owner,nonces:{...nonces,[id]:(nonces[id]||0)+1}};
}
export function executionLayerControls(settings,requests,owner){
  return Object.fromEntries(layers.map(id=>[id,{paused:!!settings.layers?.[id]?.paused,runNonce:requests.owner===owner?requests.nonces[id]||0:0}]));
}
