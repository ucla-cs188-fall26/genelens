import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranscriptCatalogReader,selectTranscriptCatalog} from '../shared/transcript-catalog.js';
import {transcriptModel} from '../shared/automatic-analysis.js';
import {overlappingTranscripts} from '../shared/transcript-selection.js';
const model=(id,sourceVersion='v1',chrom='chr1')=>({schema:'biolens-transcript-model/1',id,version:'1',sourceVersion,genome:'hg38',chrom,strand:'+',start:10,end:90,exons:[{start:10,end:90}],cdsStart:10,cdsEnd:88,geneticCode:1});
const scope={genome:'hg38',chrom:'chr1',start:0,end:100};

test('caret selection changes never reparse an unchanged catalog; a new evidence snapshot invalidates it',()=>{
  let calls=0;
  const read=createTranscriptCatalogReader(feature=>{calls++;return transcriptModel(feature);});
  const tracks=[{id:'genes',features:[model('a'),model('b'),{name:'non-transcript'}]}];
  const first=read(tracks);assert.equal(calls,3);
  for(let i=0;i<20;i++){
    const selected=transcriptModel({name:'Selected sequence',start:i,end:i});
    assert.deepEqual(selectTranscriptCatalog(read(tracks),selected,scope),first);
  }
  assert.equal(calls,3);
  const refreshed=structuredClone(tracks);refreshed[0].features[0].sourceVersion='v2';
  const updated=read(refreshed);assert.equal(calls,6);assert.equal(updated[0].sourceVersion,'v2');
  assert.notEqual(updated,first);assert.equal(read(refreshed),updated);
  assert.deepEqual(read([]),[]);assert.equal(read(tracks)[0].sourceVersion,'v1');assert.equal(calls,9);
});

test('split catalog parsing matches original source/version/isoform precedence and scope selection',()=>{
  const a=model('same','v1'),otherRelease=model('same','v2'),otherChrom=model('same','v1','chr2');
  const tracks=[{id:'one',features:[a,otherRelease]},{id:'two',features:[otherChrom,{name:'signal',value:1}]}];
  const read=createTranscriptCatalogReader(transcriptModel),catalog=read(tracks);
  for(const selected of [null,{...a,name:'selected duplicate'},model('selected-only'),{name:'caret',start:20,end:20}])for(const interval of [scope,{...scope,start:200,end:300},{...scope,chrom:'chr2'}]){
    const expected=overlappingTranscripts([selected,...tracks.flatMap(t=>t.features)].map(transcriptModel).filter(Boolean),interval);
    assert.deepEqual(selectTranscriptCatalog(catalog,transcriptModel(selected),interval),expected);
  }
  const selected=selectTranscriptCatalog(catalog,{...a,name:'selected duplicate'},scope);
  assert.equal(selected.length,2);assert.equal(selected[0],a);assert.equal(selected[1],otherRelease);
});
test('legacy genePred selection is parsed from original evidence and preserved as the same model',()=>{
  const feature={name:'NM_example',genome:'hg38',chrom:'chr1',strand:'-',exonStarts:'10,50,',exonEnds:'30,90,',cdsStart:12,cdsEnd:88};
  const selected=transcriptModel(feature);
  assert.equal(selected.format,'genePred');
  const output=selectTranscriptCatalog([],selected,scope);
  assert.equal(output[0],selected);assert.deepEqual(output[0].exons,[{start:10,end:30},{start:50,end:90}]);
});
