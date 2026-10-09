import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun,analysisCurrency,inputHash,genomicRunTarget,restoreComputationManifest} from '../shared/analysis-run.js';
test('run captures immutable inputs and refuses stale genomic attachment',async()=>{
 const state={genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',sequenceRevision:{id:'r1'}},input={pattern:'AC',sequence:'ACGT',seed:3};
 const run=await createAnalysisRun({module:'motif',input,state});input.pattern='TT';
 assert.equal(run.inputs.pattern,'AC');assert.equal(run.inputHash.length,64);assert.equal(run.randomSeed,3);
 assert.equal(analysisCurrency(run,state),'current');assert.equal(analysisCurrency(run,{...state,sequence:'ATGT'}),'stale');
 assert.equal(analysisCurrency(run,{...state,genome:'mm39'}),'incompatible');assert.equal(analysisCurrency(run,state,input),'stale');
 assert.equal(genomicRunTarget(run,99,101),null);assert.equal(genomicRunTarget(run,100,102).runId,run.id);
 assert.equal(finishAnalysisRun(run).status,'completed');assert.equal(run.status,'running');
 assert.equal(await inputHash({a:1,b:2}),await inputHash({b:2,a:1}));
});
test('nonspatial scenario results do not invent genomic anchors',async()=>{
 const run=await createAnalysisRun({module:'rare',input:{seed:4},scope:'scenario',valueKind:'simulated'});
 assert.equal(run.source,null);assert.equal(genomicRunTarget(run,0,10),null);assert.equal(analysisCurrency(run,{}),'current');
 assert.equal(analysisCurrency(run,{}, {seed:5}),'stale');
});
test('restored policy output needs an actual pinned sequence before genomic attachment',async()=>{
 const record={id:'saved-run',workspaceId:'w',action:'optimization',input:{kind:'motif',input:{pattern:'AC',sequence:'ACGT'}},context:{source:{genome:'hg38',chrom:'chr1',start:0}},status:'completed',createdAt:1,updatedAt:2,output:{matches:[]}};
 const unanchored=await restoreComputationManifest(record);
 assert.equal(unanchored.scope,'scenario');assert.equal(unanchored.source,null);
 const pinned=await restoreComputationManifest({...record,context:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',sequenceRevision:{id:'r1'}}});
 assert.equal(pinned.scope,'sequence');assert.equal(pinned.source.revision,'r1');
 assert.equal(analysisCurrency(pinned,{genome:'hg38',chrom:'chr1',start:0,sequence:'AGGT',sequenceRevision:{id:'r2'}}),'stale');
});
