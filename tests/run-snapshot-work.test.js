import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createAnalysisRun,finishAnalysisRun,genomicRunTarget} from '../shared/analysis-run.js';
import {createRunSnapshotInspectionWork} from '../shared/run-snapshot-inspection.js';
import {createProjectionWorkScope,drainProjectionWork} from '../shared/projection-work.js';
import {resultLayersWork} from '../shared/result-layers.js';

async function record(module,result){const state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'fixture',start:100,sequence:'A'.repeat(96),source:'SIMULATED',tracks:[]}}),manifest=finishAnalysisRun(await createAnalysisRun({module,input:{sequence:state.sequence,pattern:'AA'},state,workspaceId:'A'}),'completed',{output:result});return {manifest,result};}
test('shared original snapshot iterator yields across result construction and flattening with one work counter',async()=>{
 const original=await record('motif',{pattern:'AA',hits:Array.from({length:5000},(_,index)=>({start:2,end:4,strand:'+',sequence:'AA',original:index}))}),target=genomicRunTarget(original.manifest,102,104),work=createRunSnapshotInspectionWork(original,target,'A',createProjectionWorkScope({workQuantum:2048}));let previous=0,next;const phases=new Set();
 for(;;){next=work.next();if(next.done)break;assert.ok(next.value.work-previous<=2048);previous=next.value.work;phases.add(next.value.phase);}
 assert.equal(next.value.status,'available');assert.equal(next.value.data.tracks[0].features.length,5000);assert.equal(next.value.data.tracks[0].features[0].original,0);assert.equal(next.value.data.tracks[0].features.at(-1).original,4999);assert.ok(phases.has('result-motif-hit'));assert.ok(phases.has('snapshot-flatten'));
 let current=true;const cancelled=createRunSnapshotInspectionWork(original,target,'A',{workQuantum:4,isCurrent:()=>current});assert.equal(cancelled.next().done,false);current=false;assert.throws(()=>cancelled.next(),{name:'AbortError'});
});
test('cooperative original guide pairing preserves strict identity and repeated-filter duplicate semantics',async()=>{
 const guide=id=>({id,chrom:'fixture',strand:'+',sequence:'A'.repeat(20),pam:'AAA',guideInterval:{start:110,end:130},pamInterval:{start:130,end:133}});
 for(const [selected,available] of [[[guide('one')],true],[[guide('duplicate'),guide('duplicate')],false],[[guide(undefined)],false],[[guide(NaN)],false],[[guide({original:'object-identity'})],true]]){
  const original=await record('crispr',{selected}),target=genomicRunTarget(original.manifest,110,133),output=drainProjectionWork(createRunSnapshotInspectionWork(original,target,'A',{workQuantum:1}));assert.equal(output.status,available?'available':'unavailable');if(available){assert.equal(output.data.tracks[0].features.length,2);assert.equal(output.data.tracks[0].features[0].sourceRecordId,selected[0].id);}
 }
});
test('declared source selection yields inside original repeated unique-ID filter without deduplication',async()=>{
 const state={genome:'custom',chrom:'fixture',start:100,sequence:'A'.repeat(96),reference:'A'.repeat(96)},anchor={assembly:'custom',contig:'fixture',start0:102,end0:104,coordinateDomain:'reference'},genes=Array.from({length:5000},(_,index)=>({id:'g'+index,anchor})),manifest=finishAnalysisRun(await createAnalysisRun({module:'knockout',input:{genes},scope:'scenario'}));
 const work=resultLayersWork({manifest,result:{selected:['g4999','g4999']}},state,{workQuantum:2048});assert.equal(work.next().value.phase,'result-source-anchor-candidate');const output=drainProjectionWork(work);assert.equal(output[0].features.length,2);assert.equal(output[0].features[0].details,manifest.inputs.genes[4999]);assert.equal(output[0].features[1].details,manifest.inputs.genes[4999]);
 const ambiguous={...manifest,inputs:{genes:[{id:'duplicate',anchor},{gene:'duplicate',anchor}]}};assert.deepEqual(drainProjectionWork(resultLayersWork({manifest:ambiguous,result:{selected:['duplicate']}},state,{workQuantum:1})),[]);
});
