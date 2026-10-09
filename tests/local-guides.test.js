import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guideCandidates,GUIDE_CONFIGURATIONS} from '../shared/local-guides.js';
const reverse=sequence=>[...sequence].reverse().map(base=>({A:'T',T:'A',G:'C',C:'G'})[base]).join('');

test('SpCas9 default retains exact oriented guide and PAM intervals',()=>{
  const result=guideCandidates('A'.repeat(20)+'AGG');
  assert.equal(result.total,1);assert.deepEqual(result.candidates[0].guide,{start:0,end:20});
  assert.deepEqual(result.candidates[0].pamInterval,{start:20,end:23});
});
test('5-prime PAM maps both strands without hardcoded Cas9 offsets',()=>{
  const sequence='TTTA'+'C'.repeat(20),config=GUIDE_CONFIGURATIONS[1];
  for(const [text,strand] of [[sequence,'+'],[reverse(sequence),'-']]){
    const result=guideCandidates(text,config),candidate=result.candidates.find(item=>item.strand===strand);
    assert.ok(candidate);assert.equal(candidate.sequence,'C'.repeat(20));assert.equal(candidate.pam,'TTTA');
    assert.deepEqual(candidate.guide,strand==='+'?{start:4,end:24}:{start:0,end:20});
    assert.deepEqual(candidate.pamInterval,strand==='+'?{start:0,end:4}:{start:20,end:24});
  }
});
test('custom PAM supports IUPAC degeneracy and rejects unknown observed bases',()=>{
  assert.equal(guideCandidates('A'.repeat(15)+'AGT',{pam:'RGT',length:15,label:'custom'}).total,1);
  const result=guideCandidates('A'.repeat(15)+'NGT',{pam:'NGT',length:15});
  assert.equal(result.total,0);assert.ok(result.coverage.skipped>0);
});
test('output cap retains exhaustive count and explicit incompleteness',()=>{
  const result=guideCandidates('G'.repeat(60),{cap:2});
  assert.equal(result.candidates.length,2);assert.equal(result.total,38);assert.equal(result.capped,true);
  assert.equal(result.enumerationComplete,true);assert.equal(result.complete,false);
});
test('target restricts guide overlap without requiring PAM inside selection',()=>{
  const sequence='A'.repeat(20)+'AGG';
  assert.equal(guideCandidates(sequence,{target:{start:0,end:1}}).total,1);
  assert.equal(guideCandidates(sequence,{target:{start:20,end:23}}).total,0);
});
test('invalid configurations fail rather than falling back to prior PAM',()=>{
  for(const options of [{pam:''},{pam:'ZGG'},{length:0},{length:20.5},{cap:0},{pamSide:'left'},{target:{start:5,end:2}}])assert.throws(()=>guideCandidates('A'.repeat(40),options));
});
