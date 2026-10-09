import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnnotationProvenance,normalizeAnnotationProvenance} from '../shared/annotation-provenance.js';
import {initialState,applyAction,replay} from '../shared/model.js';

test('saved motif annotation keeps bounded source hash and collection lineage through replay',async()=>{
  const source={genome:'custom',chrom:'sequence',start:0,domain:'project',revision:'load',sequence:'GAATTC'};
  const provenance=await createAnnotationProvenance({engine:'biolens-local-1',collection:'restriction-v1',version:'1',motifId:'EcoRI',type:'iupac-exact',strand:'±',background:{A:.3,C:.2,G:.2,T:.3},thresholdPolicy:'Global profile log2-odds threshold 1',source});
  assert.match(provenance.source.sequenceHash,/^[a-f0-9]{64}$/);assert.equal(provenance.source.sequenceLength,6);assert.equal(provenance.source.sequence,undefined);
  const events=[{id:'load',type:'load',payload:{...source,source:'Custom'}},{id:'a',type:'annotation',payload:{start:0,end:6,label:'EcoRI',provenance}}];
  const state=replay(initialState(),events);assert.deepEqual(state.annotations[0].provenance,provenance);
  assert.equal(state.annotations[0].provenance.background.A,.3);assert.match(state.annotations[0].provenance.thresholdPolicy,/threshold 1/);
  const edited=applyAction(state,{id:'edit',type:'edit',payload:{start:1,end:2,sequence:'T'}});assert.deepEqual(edited.annotations[0].provenance,provenance);
});
test('provenance strips full sequence and unknown metadata and rejects malformed hashes',async()=>{
  const source={genome:'custom',chrom:'large',start:0,sequence:'A'.repeat(100000),untrustedBlob:'B'.repeat(100000)};
  const value=await createAnnotationProvenance({engine:'test',source,untrusted:source.sequence});
  assert.ok(JSON.stringify(value).length<500);assert.equal(value.source.untrustedBlob,undefined);assert.equal(value.untrusted,undefined);
  assert.throws(()=>normalizeAnnotationProvenance({source:{sequenceHash:'not-a-hash'}}),/SHA-256/);
  assert.throws(()=>normalizeAnnotationProvenance({engine:'A'.repeat(201)}),/200/);
});
