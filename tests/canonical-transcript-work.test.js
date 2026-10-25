import test from 'node:test';
import assert from 'node:assert/strict';
import * as context from '../shared/transcript-context.js';
import {originalTranscriptContext as original} from './helpers/canonical-transcript-original.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const gene=(id,start=1,end=5,extra={})=>({id,name:id,start,end,strand:'+',details:{exonStarts:`${start},`,exonEnds:`${end},`,unknown:'RETAIN'},...extra});
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const next=work.next();if(next.done)return {result:next.value,receipts};receipts.push(next.value);}assert.fail('Finite fixture checkpoint bound');}
const work=(tracks,options={min:0,max:100},scheduling={workQuantum:1})=>drain(context.transcriptContextModelsWork(tracks,options,scheduling));

test('canonical work preserves full features plus overflow provenance boundaries and original order without nearest sorting',()=>{
 const gate={isCurrent:()=>true},features=[gene('FAR',80,90),gene('NEAR',1,4),gene('SUMMARY',1,4,{geometry:'summary'})],overflow=[gene('OVERFLOW',2,3,{recordStart:20,recordEnd:30})];
 const tracks=[{id:'genes',kind:'genes',source:'SIMULATED',sourceVersion:'v1',[AUTOMATIC_PRESENTATION_GATE]:gate,features,overflow}],options={min:0,max:100},actual=work(tracks,options);
 assert.deepEqual(actual.result,original.transcriptContextModels(tracks,options));assert.deepEqual(actual.result.map(row=>row.id),['FAR','NEAR','OVERFLOW']);
 assert.equal(actual.result[2].start,20);assert.equal(actual.result[2].end,30);assert.equal(actual.result[0][AUTOMATIC_PRESENTATION_GATE],gate);
 assert.equal(actual.result[0].details,features[0].details);assert.equal(actual.result[2].transcriptSource.sourceVersion,'v1');
 for(const phase of ['canonical-track','canonical-record','canonical-collect','canonical-span'])assert.ok(actual.receipts.some(row=>row.phase===phase),phase);
});

test('canonical source and viewport work preserve overview filters source fragments and every occurrence',()=>{
 const first=gene('first',1,5),second=gene('second',20,30),overview={sourceVersion:'OV',track:{id:'overview',source:'SIMULATED'},genes:[first]},tracks=[{id:'source',kind:'genes',features:[second],overflow:[gene('part',2,4,{sourceRecordId:'second',mappedSegments:[{start:2,end:4,referenceStart:20,referenceEnd:22}]})]}];
 for(const options of [{min:0,max:100,overview},{min:0,max:10,overview},{min:0,max:100,overview,overlays:{genes:false}},{min:0,max:100,overview,overlays:{overview:false}},{min:0,max:100,overview,overlays:{source:false}}]){
  assert.deepEqual(work(tracks,options).result,original.transcriptContextModels(tracks,options));
  const collected=drain(context.collectTranscriptContextModelsWork(tracks,options,{workQuantum:1})).result;
  assert.deepEqual(drain(context.projectTranscriptContextModelsWork(collected,options,{workQuantum:1})).result,original.transcriptContextModels(tracks,options));
 }
});

test('canonical malformed and sparse original errors remain exact rather than silently losing records',()=>{
 for(const tracks of [[{id:'s',kind:'genes',features:new Array(1)}],new Array(1),[{id:'s',kind:'genes',features:[null]}]]){
  let expected;try{original.transcriptContextModels(tracks,{min:0,max:100});}catch(error){expected=error;}
  assert.ok(expected);assert.throws(()=>work(tracks),error=>error.constructor===expected.constructor&&error.message===expected.message);
 }
 assert.deepEqual(work([]).result,[]);assert.deepEqual(work([{id:'s',kind:'genes',features:[gene('a')]}],{}).result,original.transcriptContextModels([{id:'s',kind:'genes',features:[gene('a')]}],{}));
});

test('canonical large source retains full total beyond geometry count and cancels inside record span and nested merge phases',()=>{
 const records=Array.from({length:257},(_,index)=>gene('G'+index,index,index+1)),tracks=[{id:'s',kind:'genes',features:records}],options={min:0,max:1000};
 assert.deepEqual(work(tracks,options).result,original.transcriptContextModels(tracks,options));assert.equal(work(tracks,options).result.length,257);
 for(const phase of ['canonical-record','canonical-collect','gene-merge-record','canonical-span']){
  let live=true,hit=false;const iterator=context.transcriptContextModelsWork(tracks,options,{workQuantum:1,isCurrent:()=>live});
  for(let i=0;i<100000;i++){const next=iterator.next();if(next.done)break;if(next.value.phase===phase){hit=true;break;}}
  assert.ok(hit,phase);live=false;assert.throws(()=>iterator.next(),{name:'AbortError'});
 }
});
