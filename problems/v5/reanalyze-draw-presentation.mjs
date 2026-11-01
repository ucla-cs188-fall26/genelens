// Offline diagnostic only. Usage: node problems/v5/reanalyze-draw-presentation.mjs REPORT OUTPUT
// Refuses oversized raw streams. Original browser assertions are not modified.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {parsePresentationTrace} from '../../e2e/helpers/input-presentation-trace.js';
const [reportPath,outputPath]=process.argv.slice(2);
if(!reportPath||!outputPath)throw Error('Expected report and output paths');
if(fs.statSync(reportPath).size>96*1024*1024)throw Error('Report exceeds offline96MiB input bound');
const report=JSON.parse(fs.readFileSync(reportPath,'utf8')),layouts=[];
function one(rows,label,counts){counts[label]=rows.length;return rows.length===1?rows[0]:null;}
function pairedSlices(events){
 const stacks=new Map(),slices=[];let unmatched=0;
 for(const event of events){
  if(event.ph==='X'&&Number.isFinite(event.ts)&&Number.isFinite(event.dur)&&event.dur>=0)slices.push({...event,end:event.ts+event.dur});
  if(!['b','e'].includes(event.ph))continue;
  const track=JSON.stringify([event.pid,event.cat,event.id2??event.id]),stack=stacks.get(track)??[];stacks.set(track,stack);
  if(event.ph==='b')stack.push(event);
  else{const start=stack.pop();if(!start||event.ts<start.ts||(event.name&&event.name!==start.name)){unmatched++;continue;}slices.push({...start,end:event.ts,track});}
 }
 return {slices,unmatched,open:[...stacks.values()].reduce((sum,stack)=>sum+stack.length,0)};
}
function analyze(attachments){
 const get=name=>{const rows=attachments.filter(row=>row.name===name);if(rows.length!==1)throw Error('Missing/ambiguous attachment '+name);return rows[0];};
 const decode=name=>JSON.parse(Buffer.from(get(name).body,'base64').toString('utf8'));
 const raw=Buffer.from(get('browser-timeline-trace').body,'base64');
 if(raw.length>20*1024*1024)throw Error('Raw trace exceeds original20MiB bound');
 const metadata=decode('browser-timeline-capture-metadata'),original=decode('actual-http-navigation-budget-observations');
 const base={layout:original.layout,traceBytes:raw.length,traceSha256:crypto.createHash('sha256').update(raw).digest('hex'),metadata};
 if(!metadata.complete||!metadata.eof||metadata.truncated||metadata.dataLossOccurred||metadata.captureError){layouts.push({...base,complete:false,reason:'incomplete-trace'});return;}
 const events=parsePresentationTrace(raw.toString('utf8')).traceEvents;
 if(!Array.isArray(events))throw Error('Trace has no event array');
 const clocks=events.filter(row=>row.name?.startsWith('biolens-input-presentation-clock:')).map(row=>({name:row.name,traceUs:row.ts,browserMs:row.args?.data?.startTime,navigationId:row.args?.data?.navigationId}));
 const before=clocks.filter(row=>row.name.endsWith(':before')),after=clocks.filter(row=>row.name.endsWith(':after'));
 if(before.length!==1||after.length!==1||before[0].navigationId!==after[0].navigationId||!clocks.every(row=>Number.isFinite(row.browserMs)&&Number.isFinite(row.traceUs))){layouts.push({...base,complete:false,reason:'ambiguous-clock',clocks});return;}
 const offsets=[before[0],after[0]].map(row=>row.traceUs-row.browserMs*1000);
 if(Math.abs(offsets[0]-offsets[1])>100){layouts.push({...base,complete:false,reason:'clock-drift',clocks,offsets});return;}
 const paired=pairedSlices(events),rows=[];
 for(const operation of original.inputObservation.operations){
  const counts={},row={id:operation.id,counts,status:'missing-or-ambiguous-token-chain'};rows.push(row);
  const key=one(operation.events.filter(event=>event.name==='keydown'&&event.trusted),'trustedKeys',counts);
  const marker=one(events.filter(event=>event.name==='biolens-navigation:scene-after-render'&&event.args?.data?.startTime>=operation.begin&&event.args.data.startTime<=operation.end),'drawMarkers',counts);
  if(!key||!marker)continue;
  row.keyBrowserMs=key.at;row.drawMarkBrowserMs=marker.args.data.startTime;
  const main=one(events.filter(event=>event.name==='ProxyMain::BeginMainFrame'&&event.pid===marker.pid&&event.tid===marker.tid&&event.ts<=marker.ts&&event.ts+event.dur>=marker.ts),'containingMainFrames',counts);
  if(!main)continue;row.mainFrameId=main.args?.main_frame_pipeline?.main_frame_id;if(!row.mainFrameId)continue;
  const draw=one(events.filter(event=>event.args?.main_frame_pipeline?.main_frame_id===row.mainFrameId&&event.args.main_frame_pipeline.step==='DRAW'),'mainFrameDraws',counts);
  if(!draw)continue;row.drawIntervalUs=[draw.ts,draw.ts+draw.dur];row.lastBeginFrameId=draw.args.main_frame_pipeline.last_begin_frame_id_during_first_draw;
  const submit=one(events.filter(event=>event.args?.chrome_graphics_pipeline?.step==='STEP_SUBMIT_COMPOSITOR_FRAME'&&event.pid===draw.pid&&event.tid===draw.tid&&event.ts>=draw.ts&&event.ts+event.dur<=draw.ts+draw.dur),'nestedSubmissions',counts);
  if(!submit)continue;row.surfaceFrameTraceId=submit.args.chrome_graphics_pipeline.surface_frame_trace_id;
  const aggregate=one(events.filter(event=>event.args?.chrome_graphics_pipeline?.step==='STEP_SURFACE_AGGREGATION'&&event.args.chrome_graphics_pipeline.aggregated_surface_frame_trace_ids?.includes(row.surfaceFrameTraceId)),'exactSurfaceAggregations',counts);
  if(!aggregate)continue;row.displayTraceId=aggregate.args.chrome_graphics_pipeline.display_trace_id;
  const associated=paired.slices.filter(event=>event.name==='PipelineReporter'&&event.args?.frame_reporter?.surface_frame_trace_id===row.surfaceFrameTraceId);
  row.associatedReporters=associated.map(event=>({state:event.args.frame_reporter.state,displayTraceId:event.args.frame_reporter.display_trace_id,reporterEndUs:event.end}));
  const reporter=one(associated.filter(event=>event.args.frame_reporter.display_trace_id===row.displayTraceId),'exactDisplayReporters',counts);
  if(!reporter)continue;row.reporter=reporter.args.frame_reporter;
  row.frameSequenceMatches=reporter.args.frame_reporter.frame_source===row.lastBeginFrameId?.source_id&&reporter.args.frame_reporter.frame_sequence===row.lastBeginFrameId?.sequence_number;
  if(!row.frameSequenceMatches||!['STATE_PRESENTED_ALL','STATE_PRESENTED_PARTIAL'].includes(row.reporter.state))continue;
  const endpoint=one(paired.slices.filter(event=>event.name==='SubmitCompositorFrameToPresentationCompositorFrame'&&event.track===reporter.track&&event.ts>=reporter.ts&&event.end<=reporter.end),'presentationEndpoints',counts);
  if(!endpoint)continue;row.presentationTraceUs=endpoint.end;
  row.keyToMatchedFramePresentationMs=(endpoint.end-offsets[0])/1000-key.at;
  row.keyToDrawMarkMs=row.drawMarkBrowserMs-key.at;
  row.drawMarkToPresentationMs=(endpoint.end-offsets[0])/1000-row.drawMarkBrowserMs;
  if(row.keyToMatchedFramePresentationMs>=0)row.status='exact-native-frame-association';
 }
 const complete=rows.length===12&&original.inputObservation.dropped===0&&rows.every(row=>row.status==='exact-native-frame-association');
 layouts.push({...base,complete,clockEvidence:clocks,offsets,unrelatedPairingWarnings:{unmatched:paired.unmatched,open:paired.open},rows,instrumentedAssociatedFrameP95:complete?rows.map(row=>row.keyToMatchedFramePresentationMs).sort((a,b)=>a-b)[11]:null});
}
function walk(value){if(!value||typeof value!=='object')return;if(value.attachments?.some(row=>row.name==='browser-timeline-trace'))analyze(value.attachments);for(const child of Object.values(value))if(typeof child==='object')walk(child);}
walk(report);
const result={reportPath,qualification:'Diagnostic same-byte structural native frame association, not a new acceptance oracle, pixel equivalence certification or uninstrumented baseline. PARTIAL labels preserved. Global unrelated async boundaries do not become invented gates; relevant reporter/endpoints must pair. Missing exact links remain UNKNOWN.',layouts};
fs.writeFileSync(outputPath,JSON.stringify(result,null,2));
for(const layout of layouts)console.log(layout.layout,layout.complete,layout.instrumentedAssociatedFrameP95??null);
