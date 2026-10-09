import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedGuideComplexes,withoutDisplayedGuideSites} from '../shared/guide-presentation.js';

test('guide dedup preserves specialized cap, overflow, unmodified 2D tracks and inspected-run identity',()=>{
  const selected=Array.from({length:15},(_,i)=>({id:`g${i}`,chrom:'chr',strand:'+',position:i*30,sequence:'A'.repeat(20)}));
  const state={chrom:'chr',overlays:{},analyses:[{manifest:{id:'old',module:'crispr',scope:'sequence'},result:{selected}},{manifest:{id:'inspected',module:'crispr',scope:'sequence'},result:{selected}}]};
  const {displayed,total}=displayedGuideComplexes(state,0,1000);
  assert.equal(total,15);assert.equal(displayed.length,12);assert.equal(displayed[0].runId,'inspected');
  const track={runId:'inspected',presentation:'guide-binding-sites',features:selected.flatMap(g=>[{sourceRecordId:g.id,kind:'guide'},{sourceRecordId:g.id,kind:'pam'}])};
  assert.equal(withoutDisplayedGuideSites(track,displayed).length,6);
  assert.equal(track.features.length,30);
  assert.equal(withoutDisplayedGuideSites({...track,runId:'old'},displayed).length,30);
  assert.equal(displayedGuideComplexes({...state,overlays:{crispr:false}},0,1000).displayed.length,0);
  assert.equal(displayedGuideComplexes({...state,overlays:{'result:inspected':false}},0,1000).displayed.length,0);
  assert.equal(withoutDisplayedGuideSites(track,[]).length,30);
});

test('only the four registered sequence guide adapters render position-only schematic complexes',()=>{
  const selected=[{id:'g',position:10,sequence:'A'.repeat(20),strand:'+'}],state={chrom:'chr',overlays:{}};
  for(const module of ['crispr','minimal-guides','multiplex-crispr','population-crispr']){
    const record={manifest:{id:module,module,scope:'sequence'},result:{selected}},before=structuredClone(record);
    const result=displayedGuideComplexes({...state,analyses:[record]},0,100);
    assert.equal(result.displayed.length,1);assert.equal(result.displayed[0].geometry.pam,null);
    assert.equal(result.displayed[0].geometry.mapping,'position-only; PAM geometry unknown');assert.deepEqual(record,before);
    assert.equal(displayedGuideComplexes({...state,analyses:[{...record,manifest:{...record.manifest,scope:'scenario'}}]},0,100).total,0);
  }
  for(const module of ['ancestry','metabolic','rare','nanopore','unknown-tool'])for(const scope of ['scenario','sequence']){
    const record={manifest:{id:module,module,scope},result:{selected}},before=structuredClone(record);
    assert.equal(displayedGuideComplexes({...state,analyses:[record]},0,100).total,0);assert.deepEqual(record,before);
  }
});
