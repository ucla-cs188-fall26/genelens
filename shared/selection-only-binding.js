const independent=['motifs','orfs','transcripts'];
const fields={motifs:['motifs'],orfs:['orfs'],transcripts:['transcript','isoforms','consequences','variantConsequences']};
const sameFields=(a,b,omit=[])=>!!a&&!!b&&Object.keys(a).filter(key=>!omit.includes(key)).length===Object.keys(b).filter(key=>!omit.includes(key)).length&&Object.keys(a).every(key=>omit.includes(key)||Object.hasOwn(b,key)&&Object.is(a[key],b[key]));
// Coverage is a small projected envelope recreated with input. Never serialize
// DNA or traverse scientific payloads to establish selection-only eligibility.
function sameCoverage(a,b,budget={left:128}){
  if(Object.is(a,b))return true;
  if(--budget.left<0||!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&sameCoverage(a[key],b[key],budget));
}
export function selectionOnlyInputs(previous,current){
  return !!previous&&!!current&&!Object.is(previous.range,current.range)
    &&sameFields(previous,current,['range','state','coverage'])
    &&sameFields(previous.state,current.state)
    &&sameCoverage(previous.coverage,current.coverage);
}
/** Partial presentation only. Complete binding remains the existing oracle. */
export function bindSelectionOnlyResult(completed,input,refreshNonce=0){
  if(completed?.refreshNonce!==refreshNonce||completed?.error||!completed?.result||!selectionOnlyInputs(completed.dispatchedInput,input)||input.settings?.paused||input.settings?.catalogPending)return null;
  const original=completed.result;
  const retained=independent.filter(layer=>original.layerStates?.[layer]?.status==='ready'&&!original.layerStates[layer].paused&&!input.settings?.layers?.[layer]?.paused);
  if(!retained.length)return null;
  const result={engine:original.engine,owner:original.owner,source:original.source,summary:original.summary,
    presentation:{status:'partial-pending',reason:'Selection changed; unchanged layers retained while selection-dependent results refresh.',selection:{status:'pending',range:input.range?{...input.range}:null}},layerStates:{},...(original.frozenLayers?{frozenLayers:original.frozenLayers}:{})};
  for(const [layer,state] of Object.entries(original.layerStates||{})){
    const rangeSensitive=layer==='guides'||layer==='primers';
    result.layerStates[layer]=retained.includes(layer)||state.status==='disabled'||!rangeSensitive&&(state.paused||state.status==='failed')?state:{...state,status:state.paused?'paused-stale':'pending',dependencyKey:null,previousDependencyKey:state.dependencyKey,previousStatus:state.status,requestedRange:input.range?{...input.range}:null,reason:'Selection changed; requested dependency key not computed for partial presentation.'};
  }
  if(original.frozenLayers&&(original.frozenLayers.guides||original.frozenLayers.primers))result.frozenLayers={...original.frozenLayers,...Object.fromEntries(['guides','primers'].filter(layer=>original.frozenLayers[layer]).map(layer=>[layer,{...original.frozenLayers[layer],status:'stale',previousStatus:original.frozenLayers[layer].status}]))};
  for(const layer of retained)for(const field of fields[layer])if(original[field]!==undefined)result[field]=original[field];
  return result;
}
