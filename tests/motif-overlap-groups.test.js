import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMotifOverlaps} from '../shared/motif-overlap-groups.js';
test('connected overlaps group transitively; adjacent half-open intervals remain separate',()=>{
  const hits=[{id:'C',name:'profile-C',start:8,end:12},{id:'D',name:'profile-D',start:12,end:14},{id:'A',name:'profile-A',start:0,end:5},{id:'B',name:'profile-B',start:4,end:9}],before=structuredClone(hits),groups=groupMotifOverlaps(hits);
  assert.deepEqual(groups.map(group=>[group.start,group.end,group.profileIds]),[[0,12,['profile-A','profile-B','profile-C']],[12,14,['profile-D']]]);assert.deepEqual(hits,before);assert.equal(groups.flatMap(group=>group.hits).length,hits.length);assert.equal(groups[0].hits[0],hits[2]);
});
test('same-profile and dual-strand predictions retain exact raw scores, versions and identities',()=>{
  const a={id:'p:0',name:'p',profileVersion:'3',start:0,end:6,strand:'±',strandScores:[{strand:'+',score:5},{strand:'-',score:4}],pValue:.01,adjustedPValue:.1},b={id:'p:1',name:'p',profileVersion:'3',start:1,end:7,strand:'+',score:3},groups=groupMotifOverlaps([b,a]);
  assert.equal(groups.length,1);assert.equal(groups[0].hits.length,2);assert.deepEqual(groups[0].profileIds,['p']);assert.equal(groups[0].hits[0],a);assert.equal(groups[0].hits[1],b);assert.equal(groupMotifOverlaps([]).length,0);
});
