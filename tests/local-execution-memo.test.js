import test from 'node:test';
import assert from 'node:assert/strict';
import {localExecutionDependencies} from '../shared/local-execution-memo.js';
import {localExecutionKey} from '../shared/automatic-analysis.js';

function fixture(){return {owner:'a',domain:'project',state:{sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'x',start:0,sourceManifest:{validated:true,geneticCode:1},sequenceRevision:{id:'draft',segments:[{start:0,length:4,referenceStart:0}]},analysisReferenceSegments:[],analysisHalo:null},range:{start:0,end:2},transcript:null,transcripts:[],variantRequest:null,settings:{motifs:true,layers:{motifs:{paused:false,runNonce:0}}}};}
// Same Object.is comparison as React dependency arrays, with an exact-key oracle.
function harness(){let previous,key,calls=0;return {read(input){const next=localExecutionDependencies(input);if(!previous||next.some((value,i)=>!Object.is(value,previous[i]))){key=localExecutionKey(input);previous=next;calls++;}assert.equal(key,localExecutionKey(input));return key;},get calls(){return calls;}};}
function retainEqualBranches(before,after){
  if(JSON.stringify(before)===JSON.stringify(after))return before;
  if(after&&typeof after==='object')for(const key of Object.keys(after))after[key]=retainEqualBranches(before?.[key],after[key]);
  return after;
}
test('presentation, coverage and acknowledgement reuse exact scientific key without stale input ownership',()=>{
  const input=fixture(),memo=harness(),key=memo.read(input);
  for(let i=0;i<20;i++)assert.equal(memo.read({...input,state:{...input.state,view:{center:i},annotations:[i]},coverage:{start:i,scope:'changed presentation provenance'}}),key);
  assert.equal(memo.calls,1);
  const acknowledged={...input,state:{...input.state,sequenceRevision:{...input.state.sequenceRevision,id:'ack'}}};
  assert.equal(memo.read(acknowledged),key);assert.equal(memo.calls,1);assert.equal(acknowledged.state.sequenceRevision.id,'ack');
});
test('every exact key dependency invalidates synchronously against uncached oracle',()=>{
  const mutations=[
    input=>input.owner='b',input=>input.domain='reference',
    ...Object.entries({sequence:'TGCA',reference:'AAAA',genome:'hg38',chrom:'chr1',start:10,sourceVersion:'release2',draftMappingUnknown:true}).map(([key,value])=>input=>input.state[key]=value),
    ...Object.entries({sourceVersion:'v2',version:'v3',release:'v4',validated:false,geneticCode:2,transl_table:11}).map(([key,value])=>input=>input.state.sourceManifest[key]=value),
    input=>input.state.sequenceRevision.segments=[{start:0,length:4,referenceStart:10}],
    input=>input.state.analysisHalo={left:'A',right:'T',partial:true},
    input=>input.state.analysisReferenceSegments=[{start:4,end:5,sequence:'A'}],
    input=>input.range={start:1,end:3},input=>input.transcript={id:'t',version:'2'},input=>input.transcripts=[{id:'other',geneticCode:2}],
    input=>input.variants=[{start:1,alt:'A'}],input=>input.variantSample='sample',input=>input.variantRequest={scope:{totalEnabledRecords:1}},
    input=>input.settings={...input.settings,profileThreshold:4},
    input=>input.settings={...input.settings,layers:{motifs:{paused:true,runNonce:0}}},
    input=>input.settings={...input.settings,layers:{motifs:{paused:false,runNonce:1}}},
  ];
  for(const mutate of mutations){const input=fixture(),memo=harness(),before=memo.read(input),changed=structuredClone(input);mutate(changed);assert.notEqual(memo.read(retainEqualBranches(input,changed)),before);assert.equal(memo.calls,2);}
});
test('immutable settings replacement may recompute but global pause does not alter exact key',()=>{
  const input=fixture(),memo=harness(),before=memo.read(input);assert.equal(memo.read({...input,settings:{...input.settings,paused:true}}),before);assert.equal(memo.calls,2);
});

test('serialized mapping token preserves undefined/null and all JSON field/order distinctions',()=>{
 const input=fixture();
 const variants=[undefined,null,[],[{id:'a',offset:0,length:4,referenceStart:null}],[{id:'a',offset:0,length:4}],[{id:'b',offset:0,length:4}],[{id:'a',length:4,offset:0}]];
 const keys=[];
 for(const segments of variants){const changed={...input,state:{...input.state,sequenceRevision:{id:'x',segments}}};const token=JSON.stringify(segments);const deps=localExecutionDependencies(changed,token);assert.equal(deps[14],token);keys.push(localExecutionKey(changed));}
 assert.equal(new Set(keys).size,variants.length);
 const absent=localExecutionDependencies(input),explicit=localExecutionDependencies({...input,state:{...input.state,draftMappingUnknown:false}});assert.deepEqual(absent,explicit);
});
