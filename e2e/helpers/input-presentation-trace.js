// Supplemental browser diagnostic, never a substitute for the original Event
// Timing observer. Chromium cc/metrics/event_latency_tracing_recorder.cc emits
// kGenerated -> presentation OR teardown under the same EventLatency name.
// https://raw.githubusercontent.com/chromium/chromium/main/cc/metrics/event_latency_tracing_recorder.cc
// https://github.com/google/perfetto/blob/main/src/trace_processor/perfetto_sql/stdlib/chrome/event_latency.sql
// JSON numbers cannot represent Chromium signed64-bit flow IDs. Tokenize JSON
// strings first so text contents are untouched; retain unsafe integer lexemes.
export function parsePresentationTrace(text){
 return JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,token=>token[0]!=='"'&&/^-?\d+$/.test(token)&&!Number.isSafeInteger(Number(token))?JSON.stringify(token):token));
}
export const presentationStages=new Set(['SubmitCompositorFrameToPresentationCompositorFrame','SubmitUpdateDisplayTreeToPresentationCompositorFrame']);
export async function markPresentationClock(page,label){
 return page.evaluate(label=>{const now=performance.now(),name='biolens-input-presentation-clock:'+label;performance.mark(name,{startTime:now});return {name,now,timeOrigin:performance.timeOrigin};},label);
}
function slices(events){
 const result=[],stacks=new Map();let malformed=0;
 for(const event of events){
  if(!Number.isFinite(event.ts))continue;
  if(event.ph==='X'){if(Number.isFinite(event.dur)&&event.dur>=0)result.push({...event,track:JSON.stringify([event.pid,event.tid]),end:event.ts+event.dur});continue;}
  if(!['B','E','b','e'].includes(event.ph))continue;
  const async=event.ph===event.ph.toLowerCase();
  const key=JSON.stringify(async?[event.pid,event.cat,event.id2??event.id]:[event.pid,event.tid]);
  const stack=stacks.get(key)??[];stacks.set(key,stack);
  if(event.ph==='B'||event.ph==='b')stack.push(event);
  else {const start=stack.pop();if(!start||event.ts<start.ts){malformed++;continue;}result.push({...start,track:key,end:event.ts});}
 }
 return {result,malformed,open:[...stacks.values()].reduce((sum,stack)=>sum+stack.length,0)};
}
export function summarizeInputPresentation({trace,metadata,clocks,observation}){
 const unavailable=reason=>({complete:false,p95:null,rows:[],reason,targetCertification:false});
 if(!metadata?.complete||metadata.truncated||metadata.dataLossOccurred||!metadata.eof||!trace?.traceEvents)return unavailable('incomplete-trace');
 if(clocks?.length!==2||clocks[0].timeOrigin!==clocks[1].timeOrigin)return unavailable('invalid-clock-pair');
 const offsets=[];
 for(const clock of clocks){const matches=trace.traceEvents.filter(row=>row.name===clock.name&&Number.isFinite(row.ts));if(matches.length!==1)return unavailable('ambiguous-clock-marker');offsets.push(matches[0].ts-clock.now*1000);}
 if(Math.abs(offsets[0]-offsets[1])>100)return unavailable('clock-alignment-drift');
 if(observation?.dropped||observation?.operations?.length!==12)return unavailable('incomplete-trusted-inputs');
 const parsed=slices(trace.traceEvents);
 if(parsed.malformed||parsed.open)return unavailable('unpaired-trace-slices');
 const latency=parsed.result.filter(row=>row.name==='EventLatency'&&row.args?.event_latency?.event_type==='KEY_PRESSED');
 const used=new Set(),rows=[];
 for(const operation of observation.operations){
  const keys=operation.events.filter(row=>row.name==='keydown'&&row.trusted);
  if(keys.length!==1||keys[0].at<clocks[0].now||keys[0].at>clocks[1].now){rows.push({id:operation.id,duration:null,status:'ambiguous-trusted-key'});continue;}
  const generated=keys[0].at*1000+offsets[0];
  const matches=latency.filter(row=>Math.abs(row.ts-generated)<=1000);
  if(matches.length!==1||used.has(matches[0])){rows.push({id:operation.id,duration:null,status:'missing-or-ambiguous-key-flow'});continue;}
  const event=matches[0];used.add(event);
  const flowId=event.args.event_latency.event_latency_id;
  if(flowId===undefined||latency.filter(row=>row.args.event_latency.event_latency_id===flowId).length!==1){rows.push({id:operation.id,duration:null,status:'missing-or-ambiguous-flow-id'});continue;}
  // A termination-only EventLatency is NOT a presentation. Descendants must
  // belong to this exact recorded virtual track and be inside its interval.
  const endpoints=parsed.result.filter(row=>presentationStages.has(row.name)&&row.track===event.track&&row.ts>=event.ts&&row.end<=event.end);
  if(endpoints.length!==1||endpoints[0].end!==event.end){rows.push({id:operation.id,duration:null,status:'missing-or-ambiguous-presentation'});continue;}
  rows.push({id:operation.id,status:'browser-presentation-observed',duration:(event.end-generated)/1000,eventLatencyId:event.args.event_latency.event_latency_id??null,generatedTraceUs:event.ts,presentationTraceUs:event.end,trustedTimestamp:keys[0].at});
 }
 const complete=rows.length===12&&rows.every(row=>Number.isFinite(row.duration)&&row.duration>=0);
 return {complete,rows,p95:complete?rows.map(row=>row.duration).sort((a,b)=>a-b)[11]:null,clockOffsetsUs:offsets,clockEvidence:clocks,targetCertification:false,qualification:'Instrumented Chromium generated-key to compositor presentation, not physical photons or private application stage duration. Only twelve unique trusted-key matches with explicit presentation descendants qualify. Original Event Timing and all original assertions remain independent and unchanged. Missing/termination-only/ambiguous records are UNKNOWN, never zero.'};
}
