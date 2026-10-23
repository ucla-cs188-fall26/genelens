import test from 'node:test';
import assert from 'node:assert/strict';
import * as current from '../shared/transcript-primers.js';
import * as original from './helpers/transcript-primers-original.js';
import {reviseSequence} from '../shared/coordinate-model.js';
const fixture=(strand='+')=>({state:{sequence:'ACGT'.repeat(40),reference:'ACGT'.repeat(40),genome:'custom',chrom:'x',start:100},transcript:{id:'tx',genome:'custom',chrom:'x',strand,cdsStart:107,cdsEnd:246,cdsSegments:[{start:107,end:150,phase:0},{start:190,end:246,phase:2}],exons:[{start:100,end:160},{start:190,end:260}]},target:{start:45,end:95}});
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite work fixture bound exceeded');}
const check=(api,...args)=>assert.deepEqual(drain(current[api+'Work'](...args,{workQuantum:7})).result,original[api](...args));
test('literal current original helper positive is independent and covers both-strand junction primer output before new APIs',()=>{
 for(const strand of ['+','-']){const f=fixture(strand);assert.deepEqual(current.assembleTranscriptTemplate(f.state,f.transcript),original.assembleTranscriptTemplate(f.state,f.transcript));const expected=original.transcriptPrimerCandidates(f.state,f.transcript,f.target,{length:15,cap:3});assert.equal(expected.status,'ready');assert.equal(expected.capped,true);assert.ok(expected.candidates.some(row=>row.amplicon.junctions.length));assert.deepEqual(current.transcriptPrimerCandidates(f.state,f.transcript,f.target,{length:15,cap:3}),expected);}
});
test('assembly and interval work preserve full UTR/exon mapping, both strands, indels, external flanks and invalid/unresolved refusals',()=>{
 assert.equal(typeof current.assembleTranscriptTemplateWork,'function');assert.equal(typeof current.transcriptIntervalMappingWork,'function');
 for(const strand of ['+','-']){
  const f=fixture(strand),edit={start:30,end:33,sequence:'TTTTT'},changed={...f.state,sequence:f.state.sequence.slice(0,30)+edit.sequence+f.state.sequence.slice(33),sequenceRevision:reviseSequence(f.state,edit,'edit')};
  const cropped={...f.state,start:110,sequence:f.state.sequence.slice(10,150),reference:f.state.reference.slice(10,150),analysisReferenceSegments:[{genome:'custom',chrom:'x',start:100,end:110,sequence:f.state.sequence.slice(0,10)},{genome:'custom',chrom:'x',start:250,end:260,sequence:f.state.sequence.slice(150)}]};
  for(const state of [f.state,changed,cropped]){const snapshot=structuredClone({state,transcript:f.transcript});check('assembleTranscriptTemplate',state,f.transcript);const template=original.assembleTranscriptTemplate(state,f.transcript);for(const [start,end]of [[0,1],[55,65],[0,template.sequence.length]])check('transcriptIntervalMapping',template,start,end);assert.deepEqual({state,transcript:f.transcript},snapshot);}
  for(const [state,transcript]of [[{...f.state,draftMappingUnknown:true},f.transcript],[f.state,{...f.transcript,exonCompleteness:'coding-segments-only'}],[f.state,{...f.transcript,chrom:'other'}],[{...cropped,analysisReferenceSegments:[]},f.transcript],[f.state,{...f.transcript,exons:[{start:100,end:150},{start:140,end:170}]}]])check('assembleTranscriptTemplate',state,transcript);
 }
});
test('primer work exact pair order/total/cap/ambiguity and target/refusal semantics match original',()=>{
 assert.equal(typeof current.transcriptPrimerCandidatesWork,'function');
 for(const strand of ['+','-']){const f=fixture(strand);for(const sequence of [f.state.sequence,'N'+f.state.sequence.slice(1), 'N'.repeat(160)])for(const options of [{length:15,flank:25,cap:1},{length:20,flank:45,cap:9},{length:35,flank:100,cap:100}]){const state={...f.state,sequence};const actual=drain(current.transcriptPrimerCandidatesWork(state,f.transcript,f.target,options,{workQuantum:11}));assert.deepEqual(actual.result,original.transcriptPrimerCandidates(state,f.transcript,f.target,options));assert.deepEqual(current.transcriptPrimerCandidates(state,f.transcript,f.target,options),actual.result);assert.ok(actual.receipts.every(row=>row.units>0&&row.units<=11));}
 for(const [target,options]of [[null,{}],[{start:70,end:80},{length:15}],[f.target,{length:14}],[f.target,{cap:0}],[f.target,{flank:1001}]])assert.deepEqual(drain(current.transcriptPrimerCandidatesWork(f.state,f.transcript,target,options,{workQuantum:7})).result,original.transcriptPrimerCandidates(f.state,f.transcript,target,options));}
});
test('held mapping/target/pair/amplicon boundaries cancel with no further work or partial result and no input mutation',()=>{
 assert.equal(typeof current.transcriptPrimerCandidatesWork,'function');
 for(const phase of ['template-map','template-left','template-right','template-external','template-local','template-combine','template-orient','template-junction','template-sequence','primer-target','primer-pair','primer-mapping']){
  const f=fixture('-'),snapshot=structuredClone(f);let live=true,calls=0;const work=current.transcriptPrimerCandidatesWork(f.state,f.transcript,f.target,{length:15,cap:2},{workQuantum:1,isCurrent:()=>{calls++;return live;}});let held=false;
  for(let i=0;i<100000;i++){const step=work.next();assert.equal(step.done,false);if(step.value.phase===phase){held=true;break;}}assert.equal(held,true,phase);live=false;assert.throws(()=>work.next(),{name:'AbortError'});const stopped=calls;assert.equal(work.next().done,true);assert.equal(calls,stopped);assert.deepEqual(f,snapshot);
 }
 const f=fixture(),work=current.transcriptPrimerCandidatesWork(f.state,f.transcript,f.target,{length:15},{workQuantum:1});assert.equal(work.next().done,false);assert.deepEqual(work.return(),{value:undefined,done:true});
});
test('original template limits and bounded external lookup cancellation remain exact without changing error/refusal boundaries',()=>{
 const f=fixture();for(const transcript of [{...f.transcript,exons:[{start:100,end:100101}]},{...f.transcript,exons:Array.from({length:1001},(_,i)=>({start:100+i*2,end:101+i*2}))},{...f.transcript,exons:[]}])check('assembleTranscriptTemplate',f.state,transcript);
 const template=original.assembleTranscriptTemplate(f.state,f.transcript);let expected;try{original.transcriptIntervalMapping(template,0,1000);}catch(error){expected=error.message;}assert.throws(()=>drain(current.transcriptIntervalMappingWork(template,0,1000,{workQuantum:7})),error=>error.message===expected);
 const large={...f.state,start:0,sequence:'N'.repeat(100000),reference:'N'.repeat(100000)},model={...f.transcript,exons:[{start:0,end:100000}]};const actual=drain(current.assembleTranscriptTemplateWork(large,model,{workQuantum:2048}));assert.deepEqual(actual.result,original.assembleTranscriptTemplate(large,model));assert.ok(actual.receipts.every(row=>row.units>0&&row.units<=2048));
 let live=true;const cropped={...f.state,start:110,sequence:f.state.sequence.slice(10),reference:f.state.reference.slice(10),analysisReferenceSegments:[{genome:'other',chrom:'x',start:100,end:110,sequence:'N'.repeat(10)},{genome:'custom',chrom:'x',start:100,end:110,sequence:f.state.sequence.slice(0,10)}]},work=current.assembleTranscriptTemplateWork(cropped,f.transcript,{workQuantum:1,isCurrent:()=>live});let count=0;for(;;){const step=work.next();assert.equal(step.done,false);if(step.value.phase==='template-external'&&++count===2)break;}live=false;assert.throws(()=>work.next(),{name:'AbortError'});
});
test('seeded edits and source identities remain literal differential, sync ignores work-only options',()=>{
 assert.equal(typeof current.transcriptPrimerCandidatesWork,'function');let seed=20;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let trial=0;trial<24;trial++){const f=fixture(trial%2?'-':'+'),start=15+random(30),edit={start,end:start+random(4),sequence:'ACGTN'.slice(0,1+random(5))},state={...f.state,sequence:f.state.sequence.slice(0,start)+edit.sequence+f.state.sequence.slice(edit.end),sequenceRevision:reviseSequence(f.state,edit,'edit-'+trial)},options={length:15+random(4),flank:25+random(15),cap:1+random(4)};assert.deepEqual(drain(current.transcriptPrimerCandidatesWork(state,f.transcript,f.target,options,{workQuantum:1+random(17)})).result,original.transcriptPrimerCandidates(state,f.transcript,f.target,options));}
 const f=fixture();for(const workQuantum of [0,-1,NaN,1.5])assert.throws(()=>drain(current.transcriptPrimerCandidatesWork(f.state,f.transcript,f.target,{}, {workQuantum})),/positive safe integer/);assert.deepEqual(current.transcriptPrimerCandidates(f.state,f.transcript,f.target,{length:15,workQuantum:0}),original.transcriptPrimerCandidates(f.state,f.transcript,f.target,{length:15}));
});
