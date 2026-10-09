import test from 'node:test';
import assert from 'node:assert/strict';
import {searchSuggestionSource} from '../shared/search-suggestion-source.js';
import {locationPreview} from '../shared/location-preview.js';

test('suggestions identify provider and track without inferring missing source', () => {
  assert.equal(searchSuggestionSource({source:'UCSC',track:'ncbiRefSeqCurated'}),'UCSC · ncbiRefSeqCurated');
  assert.equal(searchSuggestionSource({source:'UCSC',track:'UCSC'}),'UCSC');
  assert.equal(searchSuggestionSource({track:'knownGene'}),'knownGene');
  assert.equal(searchSuggestionSource({name:'BRCA1',description:'RefSeq-like name'}),'Source unspecified');
  assert.equal(searchSuggestionSource({source:' ',track:null}),'Source unspecified');
  assert.equal(searchSuggestionSource(locationPreview('chr1:1-10',[{name:'chr1',size:100}])[0]),'Local coordinate preview');
});
