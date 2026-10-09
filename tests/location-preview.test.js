import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locationPreview} from '../shared/location-preview.js';
const chromosomes=[{name:'chr11',size:10000}];
test('local preview preserves inclusive displayed coordinates without navigating',()=>{
  assert.deepEqual(locationPreview('chr11:1,001-1,010',chromosomes).map(({chrom,start,end})=>({chrom,start,end})),[{chrom:'chr11',start:1000,end:1010}]);
  assert.equal(locationPreview('CHR11',chromosomes)[0].end,10000);
  assert.deepEqual(locationPreview('chr11:0-10',chromosomes),[]);
  assert.deepEqual(locationPreview('chr11:1-10001',chromosomes),[]);
  assert.equal(locationPreview('TP53',chromosomes),null);
  assert.equal(locationPreview('chrUnknown:1-20',chromosomes),null);
});
