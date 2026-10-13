import test from 'node:test';
import assert from 'node:assert/strict';
import {importProfileCollection,scanMotifs} from '../shared/automatic-analysis.js';

const valid=()=>({id:'user-profiles',version:'release-1',taxon:'vertebrates',label:'Declared collection',source:'Declared source',motifs:[{id:'P1',version:'v1',name:'Named profile',sourceUrl:'https://example.invalid/P1',pfm:{A:[9],C:[0],G:[0],T:[0]},threshold:1}]});
test('profile import rejects structured, empty and nonscalar version/taxon metadata before it reaches rendering',()=>{
  for(const invalid of [{},[],['version'],null,'','   ',true,false,NaN,Infinity]){
    for(const field of ['version','taxon'])assert.throws(()=>importProfileCollection({...valid(),[field]:invalid}),/scalar version and taxon/);
    const input=valid();input.motifs[0].version=invalid;assert.throws(()=>importProfileCollection(input),/scalar version/);
  }
  for(const invalid of ['', '   ', [], {}, 123])assert.throws(()=>importProfileCollection({...valid(),id:invalid}),/nonempty id/);
  for(const invalid of [null,[],{id:'P1',version:'1'}]){const input=valid();input.motifs[0]=invalid;if(invalid?.id)input.motifs[0].id=['P1'];assert.throws(()=>importProfileCollection(input),/string identifier/);}
});
test('provided display/source metadata must be nonempty strings; omissions retain documented defaults',()=>{
  for(const field of ['label','source'])for(const invalid of [{},[],null,'','  ',42,true])assert.throws(()=>importProfileCollection({...valid(),[field]:invalid}),/nonempty string/);
  for(const field of ['name','label','source','sourceUrl'])for(const invalid of [{},[],null,'','  ',42,true]){const input=valid();input.motifs[0][field]=invalid;assert.throws(()=>importProfileCollection(input),/nonempty string/);}
  const input=valid();delete input.label;delete input.source;delete input.motifs[0].name;delete input.motifs[0].sourceUrl;const collection=importProfileCollection(input);assert.equal(collection.label,input.id);assert.equal(collection.source,'User supplied profile collection');
});
test('finite numeric versions and taxonomy identifiers remain supported and produce renderable string metadata',()=>{
  const input=valid();input.version=2026;input.taxon=9606;input.motifs[0].version=3;const before=structuredClone(input),collection=importProfileCollection(input);
  assert.equal(collection.version,'2026');assert.equal(collection.taxon,'9606');assert.equal(collection.motifs[0].version,'3');assert.deepEqual(input,before);
  const scan=scanMotifs('A',{motifs:collection.motifs});assert.equal(scan.hits[0].profileVersion,'3');assert.equal(scan.hits[0].label,'Named profile');assert.equal(scan.hits[0].source,'https://example.invalid/P1');assert.equal(scan.hits[0].score,Math.log2(.925/.25));
});
test('duplicate profile IDs are rejected during import instead of failing a later worker scan',()=>{
  const input=valid();input.motifs.push({...input.motifs[0],version:'different-version'});assert.throws(()=>importProfileCollection(input),/identifiers must be distinct/);
  input.motifs[1].id='P2';assert.deepEqual(importProfileCollection(input).motifs.map(motif=>motif.id),['P1','P2']);
});
