import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resumePresentationPolicy} from '../shared/session-resume.js';
const saved={revision:1,genome:'hg38',chrom:'chr1'};
const work=events=>({state:{genome:'hg38',chrom:'chr1'},events});
test('acknowledged local navigation supersedes a debounced older resume snapshot',()=>{
  assert.deepEqual(resumePresentationPolicy(saved,work([{revision:2,type:'browse',userId:'me'}]),'me'),{browse:false,view:false});
  assert.deepEqual(resumePresentationPolicy(saved,work([{revision:2,type:'view',userId:'me'}]),'me'),{browse:true,view:false});
});
test('remote presentation and unrelated annotations do not take over private resume location',()=>{
  assert.deepEqual(resumePresentationPolicy(saved,work([{revision:2,type:'browse',userId:'other'},{revision:3,type:'annotation',userId:'me'}]),'me'),{browse:true,view:true});
  assert.deepEqual(resumePresentationPolicy(saved,work([{revision:2,type:'load',userId:'other'}]),'me'),{browse:false,view:false});
});
