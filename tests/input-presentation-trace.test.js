import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeInputPresentation,parsePresentationTrace} from '../e2e/helpers/input-presentation-trace.js';
function fixture(){
 const clocks=[{name:'before',now:0,timeOrigin:123},{name:'after',now:2000,timeOrigin:123}];
 const traceEvents=clocks.map(row=>({name:row.name,ts:1000000+row.now*1000,ph:'I'}));
 const operations=[];
 for(let i=0;i<12;i++){
  const at=10+i*100,ts=1000000+at*1000;
  operations.push({id:i,events:[{name:'keydown',trusted:true,at}]});
  traceEvents.push({name:'EventLatency',ph:'X',pid:1,tid:i,ts,dur:12000,args:{event_latency:{event_type:'KEY_PRESSED',event_latency_id:i}}});
  traceEvents.push({name:'SubmitCompositorFrameToPresentationCompositorFrame',ph:'X',pid:1,tid:i,ts:ts+8000,dur:4000});
 }
 return {trace:{traceEvents},metadata:{complete:true,eof:true,truncated:false,dataLossOccurred:false},clocks,observation:{operations,dropped:0}};
}
test('twelve exact browser presentation endpoints are independent of censored Event Timing',()=>{
 const data=fixture(),result=summarizeInputPresentation(data);assert.equal(result.complete,true);assert.equal(result.p95,12);assert.equal(result.rows.length,12);assert.equal(result.targetCertification,false);
});
test('teardown, missing key, ambiguous key and unrelated track never become zero or subset p95',()=>{
 for(const mutate of [
  data=>data.trace.traceEvents.splice(3,1),
  data=>data.trace.traceEvents.splice(2,2),
  data=>data.trace.traceEvents.push({...data.trace.traceEvents[2]}),
  data=>data.trace.traceEvents[3].tid=99,
  data=>data.trace.traceEvents[3].name='RendererMainFinishedToTermination',
 ]){const data=fixture();mutate(data);const result=summarizeInputPresentation(data);assert.equal(result.complete,false);assert.equal(result.p95,null);assert.ok(result.rows.some(row=>row.duration===null));}
});
test('incomplete stream, drift, ambiguous alignment and unpaired slices fail closed',()=>{
 for(const mutate of [data=>data.metadata.complete=false,data=>data.metadata.eof=false,data=>data.metadata.dataLossOccurred=true,data=>data.clocks[1].now+=1,data=>data.trace.traceEvents.push({...data.trace.traceEvents[0]}),data=>data.trace.traceEvents.push({ph:'B',pid:2,tid:3,name:'open',ts:2})]){
  const data=fixture();mutate(data);const result=summarizeInputPresentation(data);assert.equal(result.complete,false);assert.equal(result.p95,null);
 }
});
test('complete begin/end virtual tracks retain same endpoint rule',()=>{
 const data=fixture();data.trace.traceEvents=data.trace.traceEvents.flatMap(row=>row.ph==='X'?[{...row,ph:'B'},{ph:'E',pid:row.pid,tid:row.tid,ts:row.ts+row.dur}]:[row]).sort((a,b)=>a.ts-b.ts);
 const result=summarizeInputPresentation(data);assert.equal(result.complete,true);assert.equal(result.p95,12);
});

test('raw Chromium signed64 flow IDs stay distinct, without rewriting string payloads',()=>{
 const raw='{"a":-2136465338487600277,"b":-2136465338487600276,"text":"id -2136465338487600277","small":12}';const parsed=parsePresentationTrace(raw);assert.notEqual(parsed.a,parsed.b);assert.equal(parsed.a,'-2136465338487600277');assert.equal(parsed.text,'id -2136465338487600277');assert.equal(parsed.small,12);
});

test('actual signed64 adjacent-flow pattern must not invent ambiguous native IDs',()=>{
 const data=fixture();for(let i=0;i<12;i++)data.trace.traceEvents[2+i*2].args.event_latency.event_latency_id='RAW'+i;
 const raw=JSON.stringify(data.trace).replace(/"RAW(\d+)"/g,(_m,i)=>String(-2136465338487600277n+BigInt(i)));
 data.trace=JSON.parse(raw);assert.equal(summarizeInputPresentation(data).complete,false);
 data.trace=parsePresentationTrace(raw);assert.equal(summarizeInputPresentation(data).complete,true);assert.equal(summarizeInputPresentation(data).p95,12);
});
