/** Correlate by main-thread time, not the harness's shorter operation lifetime.
 * Render spans are component-body observations, not exclusive CPU attribution.
 * Worker records are located by mainReceive; their compute clock is separate.
 */
export function interactionPhaseWindow(records,start,end){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)throw Error('Invalid interaction window');
  return records.flatMap(record=>{
    const at=record.type==='render'?record.start:record.type==='worker'?record.mainReceive:record.time;
    const stop=record.type==='render'?record.end:at;
    if(!Number.isFinite(at)||!Number.isFinite(stop)||stop<at)throw Error('Invalid phase record time');
    // Closed endpoints retain zero-duration render observations at a boundary.
    if(stop<start||at>end)return [];
    return [{...record,afterNativeEventMs:at-start,endAfterNativeEventMs:stop-start,
      overlapsNativeWindow:true}];
  });
}
