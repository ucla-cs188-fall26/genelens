import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceFragments,visibleEvidenceFragments} from '../src/scene-targets.js';

test('viewport-first evidence expansion matches full expansion across dense and fragmented inputs',()=>{
  const features=Array.from({length:2400},(_,i)=>({id:`f${i}`,start:i*10,end:i*10+8,value:i%3===0?0:i,source:{sample:'original'},...(i%3?{mappedSegments:[{start:i*10+1,end:i*10+3},{start:i*10+5,end:i*10+7}]}:{})}));
  features.push({start:1,end:100,mappedSegments:[]},{start:2,end:80,mappedSegments:[{start:undefined},{end:null},{value:0}]});
  const original=structuredClone(features);
  for(let i=0;i<80;i++){
    const min=i*301.3-10,max=min+(i%9)*73;
    const expected=features.flatMap(evidenceFragments).filter(f=>f.end>min&&f.start<max);
    assert.deepEqual(visibleEvidenceFragments(features,min,max),expected);
  }
  assert.deepEqual(features,original);
});
test('invisible fragments do not copy metadata; visible fragments preserve source bounds, order and numeric zero',()=>{
  let metadataReads=0;
  const feature={id:'record',start:0,end:100,mappedSegments:[{start:0,end:10},{start:40,end:50},{start:90,end:100}],get metadata(){metadataReads++;return 'original';},value:0};
  const visible=visibleEvidenceFragments([feature],40,50);
  assert.equal(metadataReads,1);assert.equal(visible.length,1);
  assert.deepEqual([visible[0].start,visible[0].end,visible[0].recordStart,visible[0].recordEnd,visible[0].value],[40,50,0,100,0]);
  const plain={start:40,end:50,value:0};assert.equal(visibleEvidenceFragments([plain],40,50)[0],plain);
  assert.deepEqual(visibleEvidenceFragments([feature],10,40),[]);
});
