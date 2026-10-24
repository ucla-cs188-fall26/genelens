// Optional local boundary observation, never authority or a payload channel.
export const referenceTimingNow=()=>performance.now();
const events=new Set(['request-queued','request-admitted','network-start','network-end',
  'decode-start','decode-end','cache-lookup-start','cache-lookup-end','cache-hit','cache-miss','cache-unavailable']);
export function observeReferenceTiming(observer,event){
  if(typeof observer!=='function'||!events.has(event))return;
  try{Promise.resolve(observer(event)).catch(()=>{});}catch{/* Diagnostics cannot fail acquisition. */}
}
