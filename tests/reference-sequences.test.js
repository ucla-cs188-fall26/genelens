import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceSequenceCatalog, filterReferenceSequences, referenceSequenceCategory} from '../shared/reference-sequences.js';

test('reference discovery retains alternate, unplaced, unlocalized and unfamiliar scaffold names', () => {
  const input = {chr1:1000, chr6_GL000250v2_alt:500, chrUn_KI270442v1:300, chr1_KI270706v1_random:400, scaffold_42:200};
  const catalog = referenceSequenceCatalog(input);
  assert.equal(catalog.length, 5);
  for (const [name, size] of Object.entries(input)) assert.equal(catalog.find(item => item.name === name).size, size);
  for (const [category, name] of [['alternate','chr6_GL000250v2_alt'],['unplaced','chrUn_KI270442v1'],['unlocalized','chr1_KI270706v1_random'],['other','scaffold_42']]) {
    assert.deepEqual(filterReferenceSequences(catalog, '', category).map(item => item.name), [name]);
  }
  assert.equal(filterReferenceSequences(catalog,'gl000250V2')[0].name,'chr6_GL000250v2_alt');
  assert.equal(filterReferenceSequences(catalog,'missing').length,0);
});

test('unknown naming conventions are not presented as authoritative primary chromosomes', () => {
  assert.equal(referenceSequenceCategory('NC_000001.11'),'other');
  assert.equal(referenceSequenceCategory('chrX'),'chromosome');
  assert.equal(referenceSequenceCategory('chrM'),'chromosome');
  assert.deepEqual(referenceSequenceCatalog({bad:-1,zero:0,fraction:2.5,unknown:NaN,chr1:10}).map(item=>item.name),['chr1']);
  assert.equal(filterReferenceSequences([{name:'chrUn_test',size:2}], '', 'unplaced').length,1);
});
