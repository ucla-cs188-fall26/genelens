import {readFile,writeFile} from 'node:fs/promises';
import {weightCpuSamples,operationCpuWindows,chronologicalCpuSamples} from './cpu-sample-windows.mjs';
// Read-only bounded attribution; outputs JSON to stdout. No midpoint clock guess.
const root=JSON.parse(await readFile(process.argv[2],'utf8')),attachments=[];
function walk(x){if(!x||typeof x!=='object')return;if(Array.isArray(x.attachments))attachments.push(...x.attachments);for(const [key,value]of Object.entries(x))if(key!=='attachments'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);}
walk(root);
function attachment(name){const item=attachments.find(a=>a.name===name);if(!item?.body)throw Error('Missing inline attachment '+name);return JSON.parse(Buffer.from(item.body,'base64').toString());}
const profile=attachment('main-thread-cpu-profile'),metric=attachment('event-timing-observations'),anchor=metric.cpuInstrumentation.clockAnchor;
// Assume a constant monotonic-clock offset over this short capture; intersect
// independent start and stop brackets. Empty intersection invalidates analysis.
let offsetLow=Math.max(profile.startTime/1000-anchor.browserAfterStartMs,profile.endTime/1000-anchor.browserAfterStopMs);
let offsetHigh=Math.min(profile.startTime/1000-anchor.browserBeforeStartMs,profile.endTime/1000-anchor.browserBeforeStopMs);
if(offsetLow>offsetHigh)throw Error('Clock brackets do not overlap; cannot attribute.');
const cdpOffsetMs=[offsetLow,offsetHigh],nodes=new Map(profile.nodes.map(n=>[n.id,n.callFrame])),parents=new Map();
for(const node of profile.nodes)for(const child of node.children||[])parents.set(child,node.id);
const normalized=chronologicalCpuSamples(profile),rawSamples=normalized.samples;
if(normalized.quality.outsideProfileBounds.length)throw Error('CPU timestamps outside capture bounds: '+JSON.stringify(normalized.quality.outsideProfileBounds));
const markerDiagnostics=[];
for(const marker of anchor.markers||[]){
  const ids=new Set(profile.nodes.filter(node=>node.callFrame.functionName===marker.functionName).map(node=>node.id));
  const marked=rawSamples.filter(sample=>{let id=sample.id;while(id!==undefined){if(ids.has(id))return true;id=parents.get(id);}return false;});
  // Stack ancestors count even when the top sample is performance.now/holdMarker.
  // One configured sampling interval is additional conservative padding, not a
  // promise that sampling is periodic or that clock drift is impossible.
  const paddingMs=(metric.cpuInstrumentation.samplingIntervalUs||1000)/1000;
  const range=marked.length?[Math.max(...marked.map(s=>s.timestamp))-marker.browserAfterMs-paddingMs,Math.min(...marked.map(s=>s.timestamp))-marker.browserBeforeMs+paddingMs]:null;
  const nextLow=range?Math.max(offsetLow,range[0]):offsetLow,nextHigh=range?Math.min(offsetHigh,range[1]):offsetHigh;
  const accepted=!!range&&nextLow<=nextHigh;
  markerDiagnostics.push({...marker,samples:marked.length,offsetMs:range,paddingMs,accepted,reason:!range?'No named marker stack samples; CDP fallback retained':!accepted?'Inconsistent marker; existing bracket retained':'Intersected with existing bracket'});
  if(accepted){offsetLow=nextLow;offsetHigh=nextHigh;}
}
const markerConflict=markerDiagnostics.some(marker=>marker.samples>0&&!marker.accepted);
if(markerConflict){[offsetLow,offsetHigh]=cdpOffsetMs;for(const marker of markerDiagnostics)marker.used=false;}
else for(const marker of markerDiagnostics)marker.used=marker.accepted;
const samples=rawSamples.map(sample=>({...sample,browserLow:sample.timestamp-offsetHigh,browserHigh:sample.timestamp-offsetLow}));
const groups=[];
for(const layout of ['Studio','Immersive'])for(const kind of ['keyboard-substitution','dock-toggle']){
  const operations=metric.operations.filter(o=>o.layout===layout&&o.kind===kind&&o.entries.length===1);
  // Lower/upper windows include Event Timing's documented 8ms quantization.
  const windows=operations.map(o=>({start:o.entries[0].startTime,endLow:o.entries[0].startTime+Math.max(0,o.duration-4),endHigh:o.entries[0].startTime+o.duration+4}));
  const weights=weightCpuSamples(samples,nodes,windows);
  groups.push({layout,kind,operations:operations.length,...weights,frames:weights.frames.slice(0,16)});
}
const perOperation=process.argv.includes('--per-operation')?metric.operations.filter(operation=>operation.entries?.length===1).map(operation=>({id:operation.id,layout:operation.layout,kind:operation.kind,durationMs:operation.duration,entry:operation.entries[0],phases:operationCpuWindows(operation).map(window=>({...window,...weightCpuSamples(samples,nodes,[window])}))})):undefined;
const result={cdpOffsetMs,markerDiagnostics,clockOffsetMs:[offsetLow,offsetHigh],clockUncertaintyMs:offsetHigh-offsetLow,sampleQuality:normalized.quality,groups,...(perOperation?{perOperation}:{}),limitations:'Diagnostic sampling only, not exact execution time. Weights are chronological preceding timestamp differences after stable sorting sample-ID/timestamp pairs. Raw signed deltas and all IDs are preserved in the source profile. Certain/possible refer to clock/quantization membership, not statistical confidence or rigorous function-time bounds. Constant clock offset assumed; start/stop brackets intersected, optional sampled named markers narrow only consistent bounds. Marker sampling can be absent; no exact alignment claim. Event windows exclude unrelated later work; asynchronous worker CPU omitted. Automation/browser/idle frames retained. Post-native-event processing may include default action, subsequent input handlers, rendering and other tasks; it is not exclusively React work. Instrumented run cannot certify latency.'};
const outputIndex=process.argv.indexOf('--output');
if(outputIndex>=0){if(!process.argv[outputIndex+1])throw Error('Missing output path');await writeFile(process.argv[outputIndex+1],JSON.stringify(result,null,2));console.log(JSON.stringify({output:process.argv[outputIndex+1],clockUncertaintyMs:result.clockUncertaintyMs,markers:markerDiagnostics.map(marker=>({phase:marker.phase,samples:marker.samples,used:marker.used})),operations:perOperation?.length}));}
else console.log(JSON.stringify(result,null,2));
