import test from 'node:test';
import assert from 'node:assert/strict';
import { guideGeometry,guideReferenceMatch } from '../shared/guide-geometry.js';
import { discoverGuides } from '../server/optimization.js';
import { reverseComplement } from '../shared/model.js';

const sequence='ACGTCAGTCAGTACGTCAGTAGG';
test('guide discovery publishes absolute oriented binding/PAM intervals on both strands',()=>{
  const plus=discoverGuides(sequence,100,'target','chr1').find(guide=>guide.strand==='+');
  assert.deepEqual(plus.guideInterval,{start:100,end:120});assert.deepEqual(plus.pamInterval,{start:120,end:123});
  const minus=discoverGuides(reverseComplement(sequence),100,'target','chr1').find(guide=>guide.strand==='-');
  assert.deepEqual(minus.guideInterval,{start:103,end:123});assert.deepEqual(minus.pamInterval,{start:100,end:103});assert.equal(minus.position,100);
  const geometry=guideGeometry(minus);assert.deepEqual(geometry.site,{start:100,end:123});assert.equal((geometry.guide.start+geometry.guide.end)/2,113);
  assert.equal(guideReferenceMatch(minus,geometry,{start:100,sequence:reverseComplement(sequence)}).status,'matched');
  assert.equal(guideReferenceMatch(plus,guideGeometry(plus),{start:100,sequence}).status,'matched');
});
test('position-only imports retain declared strand without fabricated PAM or nuclease',()=>{
  const imported={id:'imported',position:40,sequence:'ACGT',strand:'-'};
  const geometry=guideGeometry(imported);assert.deepEqual(geometry.guide,{start:40,end:44});assert.equal(geometry.pam,null);assert.equal(geometry.nuclease,null);assert.equal(geometry.site.end,44);
  assert.equal(guideReferenceMatch(imported,geometry,{start:40,sequence:'ACGT'}).status,'guide-only');
  assert.equal(guideGeometry({...imported,strand:undefined}),null);
});
test('declared intervals validate length and reference coverage without false PAM success',()=>{
  const guide=discoverGuides(sequence,100)[0],geometry=guideGeometry(guide);
  assert.equal(guideGeometry({...guide,guideInterval:{start:100,end:119}}),null);
  assert.equal(guideReferenceMatch(guide,geometry,{start:101,sequence:sequence.slice(1)}).status,'unavailable');
  assert.equal(guideReferenceMatch(guide,geometry,{start:100,sequence:sequence.slice(0,-1)+'A'}).status,'mismatch');
  assert.equal(discoverGuides('R'+sequence.slice(1)).some(item=>item.strand==='+'),false);
});
