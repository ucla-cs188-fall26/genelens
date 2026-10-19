import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,replay} from '../shared/model.js';

const record=(id,extra={})=>({id,start:102,end:108,name:id,provenance:{source:'SIMULATED evidence',sourceVersion:'v1'},...extra});
const load=tracks=>({id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'A'.repeat(20),source:'SIMULATED',tracks}});
const unequal={id:'replace',type:'edit',payload:{start:4,end:6,sequence:'TTT'}};

test('foreign nonimport source track survives unequal working edit byte-for-byte while current source maps',()=>{
 const tracks=[{id:'foreign',assembly:'hg19',contig:'chr1',mappingStatus:'original',source:'SIMULATED',features:[record('foreign')]},{id:'current',assembly:'hg38',contig:'chr1',features:[record('current')]}];
 const seed=load(tracks),before=applyAction(initialState(),seed),original=structuredClone(before),after=applyAction(before,unequal);
 assert.deepEqual(before,original,'Applying edit does not mutate original source state');assert.equal(after.sequence,'AAAATTT'+'A'.repeat(14));
 assert.deepEqual(after.tracks[0],original.tracks[0]);assert.equal(after.tracks[0],before.tracks[0]);
 const mapped=after.tracks[1].features[0];assert.equal(mapped.start,102);assert.equal(mapped.end,109);assert.deepEqual(mapped.mappedSegments.map(piece=>[piece.start,piece.end]),[[102,104],[107,109]]);assert.deepEqual(mapped.provenance,tracks[1].features[0].provenance);
 assert.deepEqual(replay(initialState(),[seed,unequal]),after);
});

test('mixed-source track maps each compatible record without marking foreign records or entire track mapped',()=>{
 const features=[record('legacy'),record('local',{genome:'hg38',chrom:'chr1'}),record('foreign',{genome:'hg19',chrom:'chr1'}),record('contig',{chrom:'chr2'}),record('null',{assembly:null}),record('unresolved',{scope:{coordinatePolicy:'unresolved'}}),record('unknown',{domain:'unknown'})];
 const seed=load([{id:'mixed',mappingStatus:'source-evidence-mapped-to-draft',status:'ready',sourceVersion:'v1',features}]),before=applyAction(initialState(),seed),after=applyAction(before,{id:'insert',type:'edit',payload:{start:0,end:0,sequence:'GG'}});
 assert.equal(after.tracks[0].mappingStatus,undefined);
 assert.equal(after.tracks[0].status,'ready');assert.equal(after.tracks[0].sourceVersion,'v1');
 for(const index of [0,1]){assert.equal(after.tracks[0].features[index].start,104);assert.equal(after.tracks[0].features[index].end,110);}
 for(let index=2;index<features.length;index++)assert.deepEqual(after.tracks[0].features[index],features[index]);
});

test('contradictory track anchor transcript and variant declarations cannot acquire working mappings',()=>{
 const tracks=[
  {id:'track-conflict',assembly:'hg19',features:[record('a',{assembly:'hg38'})]},
  {id:'scope-conflict',assembly:'hg38',scope:{assembly:'hg19'},features:[record('b')]},
  {id:'anchor',features:[record('c',{anchor:{assembly:'hg19',contig:'chr1',start0:102,end0:108}})]},
  {id:'transcript',features:[record('d',{details:{transcriptModel:{genome:'hg38',chrom:'chr2'}}})]},
  {id:'variant',features:[record('e',{details:{variantRecords:[{genome:'hg19',chrom:'chr1'}]}})]},
 ];
 const before=applyAction(initialState(),load(tracks)),after=applyAction(before,unequal);assert.deepEqual(after.tracks,tracks);
});

test('legacy current context keeps mapping across edits and imported source remains exempt',()=>{
 const tracks=[{id:'legacy',features:[record('local')]},{id:'imported',source:'User import',assembly:'hg38',features:[record('raw',{anchor:{assembly:'hg38',contig:'chr1',start0:102,end0:108}})]}];
 const before=applyAction(initialState(),load(tracks)),insert={id:'insert',type:'edit',payload:{start:0,end:0,sequence:'GG'}},once=applyAction(before,insert),twice=applyAction(once,{...insert,id:'insert2'});
 assert.equal(twice.tracks[0].features[0].referenceStart,102);assert.equal(twice.tracks[0].features[0].start,106);assert.equal(twice.tracks[0].features[0].end,112);assert.deepEqual(twice.tracks[1],tracks[1]);
});
