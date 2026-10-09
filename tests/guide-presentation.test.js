import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedGuideComplexes,withoutDisplayedGuideSites} from '../shared/guide-presentation.js';

test('guide dedup preserves specialized cap, overflow, unmodified 2D tracks and inspected-run identity',()=>{
  const selected=Array.from({length:15},(_,i)=>({id:`g${i}`,chrom:'chr',strand:'+',position:i*30,sequence:'A'.repeat(20)}));
  const state={chrom:'chr',overlays:{},analyses:[{manifest:{id:'old'},result:{selected}},{manifest:{id:'inspected'},result:{selected}}]};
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
