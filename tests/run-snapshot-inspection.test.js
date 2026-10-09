import test from 'node:test';
import assert from 'node:assert/strict';
import {createRunSnapshotInspection} from '../shared/run-snapshot-inspection.js';
const record=()=>({manifest:{id:'run-old',workspaceId:'work',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGTT',pattern:'CC'},source:{assembly:'custom',contig:'old',start0:100,end0:108,sequence:'AACCGGTT',revision:'old-revision',coordinateDomain:'project',release:'saved-release'}},result:{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]}});
const target=()=>({runId:'run-old',assembly:'custom',contig:'old',coordinateDomain:'project',revision:'old-revision',start0:102,end0:104});
test('old unmapped project snapshot renders validated original geometry without reference identity',()=>{
 const input=record(),before=structuredClone(input),value=createRunSnapshotInspection(input,target(),'work');
 assert.equal(value.status,'available');assert.deepEqual(input,before);assert.equal(value.state.reference,'');assert.deepEqual(value.state.analyses,[]);assert.deepEqual(value.state.sequenceRevision.segments,[]);assert.equal(value.state.sourceVersion,'saved-release');assert.equal(value.data.tracks[0].features[0].start,102);assert.deepEqual(value.selectedRange,{start:2,end:4});assert.equal(value.view.center,103);
});
test('snapshot rejects mismatched ownership, coordinates and malformed retained source',()=>{
 assert.equal(createRunSnapshotInspection(record(),target(),'other').status,'unavailable');
 for(const patch of [{runId:'other'},{revision:'current'},{assembly:'hg38'},{start0:99},{end0:109},{start0:103,end0:102}])assert.equal(createRunSnapshotInspection(record(),{...target(),...patch},'work').status,'unavailable');
 for(const patch of [{sequence:null},{sequence:'A?CCGGTT'},{end0:109},{coordinateDomain:'unknown'},{start0:-1}]){const input=record();Object.assign(input.manifest.source,patch);assert.equal(createRunSnapshotInspection(input,target(),'work').status,'unavailable');}
});
test('snapshot preserves unknown legacy revision and typed boundary without guessing a mapping',()=>{
 const input=record();input.manifest.source.revision=null;
 const value=createRunSnapshotInspection(input,{...target(),revision:null,start0:108,end0:108,kind:'boundary'},'work');
 assert.equal(value.status,'available');assert.equal(value.identity.revision,null);assert.deepEqual(value.selectedRange,{start:8,end:8});
 assert.equal(createRunSnapshotInspection(input,{...target(),revision:null,start0:108,end0:108},'work').status,'unavailable');
});
test('invalid recorded sequence geometry is not projected',()=>{
 const input=record();input.result.hits[0].sequence='AA';const value=createRunSnapshotInspection(input,target(),'work');assert.equal(value.status,'unavailable');
});
test('original primer sites and amplicon retain exact original geometry after unrelated current edits',()=>{
 const input=record();input.manifest.module='primer';input.result={selected:[{id:'pair',start:0,end:8,forward:'AA',reverse:'AA'}]};
 const value=createRunSnapshotInspection(input,{...target(),start0:100,end0:108},'work');assert.equal(value.status,'available');assert.deepEqual(value.data.tracks[0].features.map(feature=>[feature.kind,feature.start,feature.end,feature.strand]),[['Amplicon',100,108,'.'],['Primer binding site',100,102,'+'],['Primer binding site',106,108,'-']]);
 input.result.selected[0].forward='TT';assert.equal(createRunSnapshotInspection(input,target(),'work').status,'unavailable');
});
test('guide snapshot rejects unvalidated raw complexes and exposes only sequence-validated sites',()=>{
 const input=record();input.manifest.module='crispr';input.result={selected:[{id:'guide',chrom:'old',strand:'+',sequence:'AACC',pam:'GG',guideInterval:{start:100,end:104},pamInterval:{start:104,end:106}}]};
 const value=createRunSnapshotInspection(input,{...target(),start0:100,end0:104},'work');assert.equal(value.data.tracks[0].features.length,2);assert.deepEqual(value.state.analyses,[]);
 input.result.selected[0].sequence='TTTT';const rejected=createRunSnapshotInspection(input,target(),'work');assert.equal(rejected.status,'unavailable');
});
test('manual input from other DNA cannot borrow the recorded context for result navigation',()=>{
 const input=record();input.manifest.inputs.sequence='TTCCAAAA';assert.equal(createRunSnapshotInspection(input,target(),'work').status,'unavailable');
 const valid=record();assert.equal(createRunSnapshotInspection(valid,{...target(),start0:104,end0:106},'work').status,'unavailable');
});
