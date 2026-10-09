import test from 'node:test';
import assert from 'node:assert/strict';
import {reverseComplement} from '../shared/model.js';
import {canonicalEditorEditSequences} from '../shared/editor-strand-snapshot.js';

test('forward editing preserves strings without invoking reverse conversion',()=>{
  const result=canonicalEditorEditSequences({expected:'ACGTRYN',next:'ACGTRYNN',authoritative:'ACGTRYN',displayedAuthoritative:'ACGTRYN',reverse:false},()=>{throw new Error('Unexpected conversion');});assert.deepEqual(result,{expected:'ACGTRYN',next:'ACGTRYNN'});
});
test('reverse edits reuse acknowledged canonical DNA and convert the next draft once',()=>{
  const authoritative='ACGTRYSWKMBDHVN',expected=reverseComplement(authoritative),next=expected.slice(0,3)+'A'+expected.slice(3);let conversions=0;
  const result=canonicalEditorEditSequences({expected,next,authoritative,displayedAuthoritative:expected,reverse:true},value=>{conversions++;return reverseComplement(value);});
  assert.equal(result.expected,authoritative);assert.equal(result.next,reverseComplement(next));assert.equal(conversions,1);
});
test('unacknowledged reverse drafts capture their own expected sequence rather than latest authoritative DNA',()=>{
  const authoritative='ACGTRYN',displayedAuthoritative=reverseComplement(authoritative),expected=displayedAuthoritative+'T',next=expected.slice(1);let conversions=0;
  const result=canonicalEditorEditSequences({expected,next,authoritative,displayedAuthoritative,reverse:true},value=>{conversions++;return reverseComplement(value);});
  assert.deepEqual(result,{expected:reverseComplement(expected),next:reverseComplement(next)});assert.equal(conversions,2);
  const later=canonicalEditorEditSequences({expected:next,next:next+'N',authoritative:'TTTT',displayedAuthoritative:'AAAA',reverse:true});assert.notEqual(later.expected,result.expected);assert.equal(result.expected,reverseComplement(expected));
});
