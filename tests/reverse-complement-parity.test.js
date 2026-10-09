import test from 'node:test';
import assert from 'node:assert/strict';
import {reverseComplement,complement} from '../shared/model.js';
import * as productionCodec from '../shared/editor-draft-codec.js';
import {oldReverse,codecWith,fixtures,unicodeCases} from '../problems/v4/benchmark-reverse-complement.mjs';

test('reverse complement retains uppercase expansion, UTF16 reversal and all code units',()=>{
  for(const text of unicodeCases())assert.equal(reverseComplement(text),oldReverse(text));
  // Exhaust all individual UTF16 units, including lone surrogate halves.
  for(let code=0;code<65536;code++){
    const text=String.fromCharCode(code);
    assert.equal(reverseComplement(text),oldReverse(text),`code unit ${code}`);
  }
  assert.equal(reverseComplement('🧬'),'\uddec\ud83e');
  assert.equal(reverseComplement('ß'),'SS');
  assert.equal(reverseComplement('a!?'),'?!T');
  assert.equal(complement('acgtryswkmbdhvn'),'TGCAYRSWMKVHDBN');
  for(const value of [null,undefined,42,{},[]])assert.throws(()=>reverseComplement(value),TypeError);
});

test('production reverse keeps exact compact envelopes, checksums and legacy recovery both strands',async()=>{
  const {module:oracle}=await codecWith(oldReverse);
  for(const f of fixtures()){
    const options={strand:f.strand},before=structuredClone(f.draft);
    const expected=oracle.encodeEditorDraftSync(f.draft,options);
    assert.equal(productionCodec.encodeEditorDraftSync(f.draft,options),expected);
    for(const raw of [expected,JSON.stringify(f.draft)]){
      const actual=productionCodec.decodeEditorDraftSync(raw,options);
      assert.deepEqual(actual,oracle.decodeEditorDraftSync(raw,options));
      assert.equal(actual.status,'ready');assert.deepEqual(actual.draft,f.draft);
    }
    const corrupt=JSON.parse(expected);corrupt.integrity.digest='0'.repeat(64);
    assert.equal(productionCodec.decodeEditorDraftSync(JSON.stringify(corrupt),options).status,'invalid');
    assert.deepEqual(f.draft,before);
  }
});
