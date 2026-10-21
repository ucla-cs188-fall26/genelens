// Offline association, NOT capture admission or causal/performance acceptance.
// Caller separately verifies original native observations, runtime/build pins,
// durable ACK protocol, source identity and owned cleanup.
const labels=new Set(['BasePairs.matrix-bounds','BasePairs.bond-colors','BasePairs.glyphs','WebGLRenderer.render']);
const finite=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join('|')===[...keys].sort().join('|');
const scope='Synchronous invocation/body elapsed; gl.render includes driver CPU, not GPU completion, reconciler, DOM layout, paint or exclusive CPU';
export function associateSceneCallWindows(snapshot,observation){
  const reject=message=>{throw Error(message);};
  if(!exact(snapshot,['schema','buildMode','diagnosticOnly','acceptanceEligible','limit','dropped','invalid','pending','complete','scope','records'])||snapshot.schema!=='biolens-scene-call-profile/1'||snapshot.buildMode!=='scene-call-profile-v1'||snapshot.diagnosticOnly!==true||snapshot.acceptanceEligible!==false||snapshot.limit!==2048||snapshot.dropped!==0||snapshot.invalid!==0||snapshot.pending!==0||snapshot.complete!==true||snapshot.scope!==scope||!Array.isArray(snapshot.records)||snapshot.records.length<4||snapshot.records.length>2048)reject('Incomplete or wrong-mode scene snapshot');
  if(observation?.instrumented!==true||observation.sceneCallInstrumentation?.enabled!==true||observation.sceneCallInstrumentation?.targetCertification!==false||observation.scientific!==0||!['errors','unexpected','protocolFailures'].every(key=>Array.isArray(observation[key])&&observation[key].length===0))reject('Diagnostic-only original workload required');
  if(![100000,400,2000,5].every((value,index)=>observation.scope?.[['bases','genes','signals','profiles'][index]]===value))reject('Original rich workload scope required');
  const operations=observation.operations;
  if(!Array.isArray(operations)||operations.length!==40)reject('Exactly forty original operations required');
  const expected=['Studio','Immersive'].flatMap(layout=>['key','click'].flatMap(kind=>Array.from({length:10},(_,index)=>({id:`${layout}-${kind}-${index}`,layout,kind:kind==='key'?'keyboard-substitution':'dock-toggle',event:kind==='key'?'keydown':'click'}))));
  operations.forEach((op,index)=>{
    const want=expected[index],event=op?.events?.[0];
    if(op?.id!==want.id||op.layout!==want.layout||op.kind!==want.kind||op.visibleVerified!==true||!Array.isArray(op.events)||op.events.length!==1||event?.name!==want.event||event.trusted!==true||![op.began,event.startTime,op.verifiedAt].every(finite)||op.began>event.startTime||event.startTime>op.verifiedAt||(index>0&&operations[index-1].verifiedAt>=op.began))reject('Invalid or reordered operation windows');
  });
  const rows=snapshot.records.map((record,index)=>{
    if(!exact(record,['label','startTime','endTime'])||!labels.has(record.label)||![record.startTime,record.endTime].every(finite)||record.startTime>record.endTime)reject('Malformed scene interval');
    const candidates=operations.filter(op=>record.startTime<=op.verifiedAt&&record.endTime>=op.began);
    const contained=candidates.length===1&&record.startTime>candidates[0].began&&record.endTime<candidates[0].verifiedAt?candidates[0]:null;
    return {index:index+1,...record,classification:contained?'within-operation-window':candidates.length?'overlap-or-boundary':'outside-operation-windows',operationId:contained?.id??null,candidateOperationIds:candidates.map(op=>op.id),nativeRelation:contained?(record.endTime<contained.events[0].startTime?'before-native-event':record.startTime>contained.events[0].startTime?'after-native-event':'spans-or-touches-native-event'):null};
  });
  for(const label of labels)if(!rows.some(row=>row.label===label))reject('Missing actual scene callback label');
  return {schema:'biolens-scene-call-window-association/1',diagnosticOnly:true,acceptanceEligible:false,operationCount:40,recordCount:rows.length,limitations:'Browser-clock membership only, not causation. Synchronous intervals may overlap; no summing, clipping, subtraction, exclusive CPU, total reconciliation, paint or GPU completion. Boundary contacts and crossing spans are ambiguous. Startup/background and completion order retained.',rows};
}
