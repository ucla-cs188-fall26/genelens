import test from 'node:test';
import assert from 'node:assert/strict';
import * as display from '../shared/transcript-display.js';
import * as context from '../shared/transcript-context.js';
import {originalTranscriptDisplay as original,originalTranscriptContext} from './helpers/canonical-transcript-original.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const feature=(strand='+')=>({id:'TX',name:'SIMULATED transcript',start:10,end:80,strand,transcriptSource:{track:'genes',source:'SIMULATED',sourceVersion:'v1'},anchor:{assembly:'custom',contig:'chr',start:10,end:80,coordinateDomain:'reference',revision:'v1'},details:{unknown:'RETAIN',transcriptModel:{id:'TX',strand,status:'ready',exons:[{start:10,end:30},{start:50,end:80}],cdsStart:20,cdsEnd:70,cdsSegments:[{start:20,end:30,phase:1,sourceRecordId:'CDS1'},{start:50,end:67,phase:0,sourceRecordId:'CDS2'}],stopCodonSegments:[{start:67,end:70}],diagnostics:['Original diagnostic']}}});
function drain(work){const receipts=[];for(let i=0;i<1000000;i++){const next=work.next();if(next.done)return {result:next.value,receipts};receipts.push(next.value);}assert.fail('Finite fixture work bound');}

test('parts work preserves every original phase strand UTR stop id metadata and canonical wrapper field',()=>{
 for(const strand of ['+','-','.']){
  const value=feature(strand),gate={isCurrent:()=>true};value[AUTOMATIC_PRESENTATION_GATE]=gate;
  const actual=drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:1}));assert.deepEqual(actual.result,original.transcriptDisplaySegments(value));
  const wrapped=drain(context.transcriptContextPartsWork(value,{workQuantum:1}));assert.deepEqual(wrapped.result,originalTranscriptContext.transcriptContextParts(value));
  assert.equal(wrapped.result.every(part=>part[AUTOMATIC_PRESENTATION_GATE]===gate),true);
  assert.equal(wrapped.result.every(part=>part.details.sourceRecord===value.details),true);
  for(const phase of ['transcript-part-exons','transcript-part-coding','transcript-part-stops','transcript-part-cuts','transcript-part-find','transcript-part-output'])assert.ok(actual.receipts.some(row=>row.phase===phase),phase);
 }
});

test('parts work preserves mapped fragments reverse projections gaps sparse maps and declared unknown coding',()=>{
 for(const mutate of [value=>{value.mappedSegments=[{start:0,end:20,referenceStart:10,referenceEnd:30,orientation:'-'},{start:30,end:60,referenceStart:50,referenceEnd:80,orientation:'+'}];},value=>{value.details.transcriptModel.cdsStart=null;value.details.transcriptModel.cdsEnd=null;delete value.details.transcriptModel.cdsSegments;},value=>{value.details.transcriptModel.status='noncoding';value.details.transcriptModel.cdsSegments=[];value.details.transcriptModel.stopCodonSegments=[];},value=>{value.mappedSegments=new Array(3);value.mappedSegments[1]={start:0,end:20,referenceStart:10,referenceEnd:30};}]){
  const value=feature('-');mutate(value);assert.deepEqual(drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:1})).result,original.transcriptDisplaySegments(value));
 }
 const raw={id:'legacy',name:'legacy',start:10,end:30,strand:'-',details:{exonStarts:'10,20,',exonEnds:'15,30,',cdsStart:12,cdsEnd:25}};
 assert.deepEqual(drain(display.transcriptDisplaySegmentsWork(raw,{workQuantum:1})).result,original.transcriptDisplaySegments(raw));
});

test('parts retain all records beyond geometry128 and cancel inside a single large model',()=>{
 const value=feature();value.end=1500;value.details.transcriptModel.exons=Array.from({length:129},(_,index)=>({start:index*10,end:index*10+5}));value.details.transcriptModel.cdsSegments=[];value.details.transcriptModel.stopCodonSegments=[];
 assert.equal(drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:4})).result.length,129);
 assert.deepEqual(drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:4})).result,original.transcriptDisplaySegments(value));
 for(const phase of ['transcript-part-exons','transcript-part-sort','transcript-part-cuts','transcript-part-output']){
  let live=true,hit=false;const iterator=display.transcriptDisplaySegmentsWork(value,{workQuantum:1,isCurrent:()=>live});
  for(let i=0;i<100000;i++){const next=iterator.next();if(next.done)break;if(next.value.phase===phase){hit=true;break;}}
  assert.ok(hit,phase);live=false;assert.throws(()=>iterator.next(),{name:'AbortError'});
 }
});

test('parts sparse invalid intervals and malformed mapped records match original outputs or errors',()=>{
 for(const mutate of [value=>{value.details.transcriptModel.exons=new Array(2);value.details.transcriptModel.exons[1]={start:10,end:20};},value=>{value.details.transcriptModel.exons=[{start:1.5,end:5},{start:10,end:9},{start:10,end:20}];},value=>{value.mappedSegments=[undefined];}]){
  const value=feature();mutate(value);let expected,error;try{expected=original.transcriptDisplaySegments(value);}catch(caught){error=caught;}
  if(error)assert.throws(()=>drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:1})),caught=>caught.constructor===error.constructor&&caught.message===error.message);
  else assert.deepEqual(drain(display.transcriptDisplaySegmentsWork(value,{workQuantum:1})).result,expected);
 }
});
