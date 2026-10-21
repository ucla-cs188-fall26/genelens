// Offline browser-clock association only. Never sums or clips subtree durations.
// NOT capture admission: the caller must separately verify observed Event Timing
// entries/status, device, ACK protocol, build/source/dependency pins and cleanup.
const ids=new Set(['App','AutomaticAnalysis','Editor.dock','Editor.lens','EvidenceStatus','GenomeScene.DOM']);
const finite=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join('|')===[...keys].sort().join('|');
const reject=message=>{throw new Error(message);};

export function attributeReactRenderWindows(snapshot,observation){
  const snapshotKeys=['schema','buildMode','diagnosticOnly','acceptanceEligible','limit','dropped','invalid','complete','canvasInternals','durations','records'];
  if(!exact(snapshot,snapshotKeys)||snapshot.schema!=='biolens-react-render-profile/1'||snapshot.buildMode!=='react-render-profile-v1'||snapshot.diagnosticOnly!==true||snapshot.acceptanceEligible!==false||snapshot.limit!==2048||snapshot.dropped!==0||snapshot.invalid!==0||snapshot.complete!==true||snapshot.canvasInternals!=='unmeasured'||snapshot.durations!=='inclusive-overlapping-render-only'||!Array.isArray(snapshot.records)||snapshot.records.length>2048)reject('Incomplete or wrong-mode profiler snapshot');
  if(observation?.instrumented!==true||observation.reactRenderInstrumentation?.enabled!==true||observation.reactRenderInstrumentation?.targetCertification!==false||observation.scientific!==0||!['errors','unexpected','protocolFailures'].every(key=>Array.isArray(observation[key])&&observation[key].length===0))reject('Not a complete diagnostic-only workload');
  if(![100000,400,2000,5].every((value,index)=>observation.scope?.[['bases','genes','signals','profiles'][index]]===value))reject('Original rich workload scope required');
  const operations=observation.operations;
  if(!Array.isArray(operations)||operations.length!==40)reject('Exactly forty original operations required');
  const expected=['Studio','Immersive'].flatMap(layout=>['key','click'].flatMap(kind=>Array.from({length:10},(_,index)=>({id:`${layout}-${kind}-${index}`,layout,kind:kind==='key'?'keyboard-substitution':'dock-toggle',event:kind==='key'?'keydown':'click'}))));
  operations.forEach((op,index)=>{
    const want=expected[index],event=op?.events?.[0];
    if(op?.id!==want.id||op.layout!==want.layout||op.kind!==want.kind||op.visibleVerified!==true||!Array.isArray(op.events)||op.events.length!==1||event?.name!==want.event||event.trusted!==true||![op.began,event.startTime,op.verifiedAt].every(finite)||op.began>event.startTime||event.startTime>op.verifiedAt||(index>0&&operations[index-1].verifiedAt>=op.began))reject('Invalid, reordered, overlapping or incomplete operation windows');
  });
  const rows=snapshot.records.map((record,index)=>{
    if(!exact(record,['id','phase','actualDuration','baseDuration','startTime','commitTime'])||!ids.has(record.id)||!['mount','update','nested-update'].includes(record.phase)||![record.actualDuration,record.baseDuration,record.startTime,record.commitTime].every(finite)||record.startTime>record.commitTime)reject('Invalid numeric render record');
    const candidates=operations.filter(op=>record.startTime<=op.verifiedAt&&record.commitTime>=op.began);
    // Exact edge contacts remain ambiguous; do not invent precision or split a
    // yielded render's actualDuration proportionally across wall-clock windows.
    const contained=candidates.length===1&&record.startTime>candidates[0].began&&record.commitTime<candidates[0].verifiedAt?candidates[0]:null;
    const nativeRelation=contained?(record.commitTime<contained.events[0].startTime?'before-native-event':record.startTime>contained.events[0].startTime?'after-native-event':'spans-or-touches-native-event'):null;
    return {index:index+1,...record,classification:contained?'within-operation-window':candidates.length?'overlap-or-boundary':'outside-operation-windows',operationId:contained?.id??null,candidateOperationIds:candidates.map(op=>op.id),nativeRelation};
  });
  for(const id of ['App','Editor.dock'])for(const phase of ['mount','update'])if(!rows.some(row=>row.id===id&&(phase==='update'?['update','nested-update'].includes(row.phase):row.phase==='mount')))reject('Missing applicable mounted/update boundary');
  return {schema:'biolens-react-render-window-association/1',diagnosticOnly:true,acceptanceEligible:false,operationCount:40,recordCount:rows.length,canvasInternals:'unmeasured',limitations:'Browser-clock window membership, not causation or exclusive CPU. Inclusive nested render durations overlap; never summed, clipped or subtracted from Event Timing. commitTime is a timestamp, not host mutation/layout/paint duration. Boundary contacts and cross-window renders remain ambiguous; startup and background rows are retained.',rows};
}
