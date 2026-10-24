import test from 'node:test';
import assert from 'node:assert/strict';
import {readRareResearchInputFields,patchRareResearchConfigField} from '../shared/rare-research-input-fields.js';

test('rare config patch preserves exact unrelated nested and top-level source bytes',()=>{
 const raw='{ "vendor":900719925474099312345, "config" : { "capacity" : 120, "opaque": {"x":1,"x":2}, "seed":42 }, "policy":"greedy" }';
 const next=patchRareResearchConfigField(raw,'capacity','120.5');assert.equal(next.ok,true);
 assert.equal(next.text,raw.replace('"capacity" : 120','"capacity" : 120.5'));
 assert.equal(JSON.parse(next.text).config.capacity,120.5);
});
test('rare omissions remain omissions and explicit edit adds only the requested field',()=>{
 const raw=' {"policy":"greedy","vendor": [1,2]} ';
 const read=readRareResearchInputFields(raw);assert.equal(read.ok,true);assert.ok(read.fields.every(f=>!f.provided));
 const changed=patchRareResearchConfigField(raw,'months','12');assert.equal(changed.ok,true);
 assert.deepEqual(JSON.parse(changed.text),{policy:'greedy',vendor:[1,2],config:{months:12}});
 assert.ok(changed.text.includes('"vendor": [1,2]'));
});
test('ambiguous relevant paths and invalid numeric drafts refuse without normalizing source',()=>{
 for(const raw of ['{"config":{"capacity":1,"capacity":2}}','{"config":{},"config":{}}','{"config":null}','{"config":[]}','{"config":']){
  const result=patchRareResearchConfigField(raw,'capacity','3');assert.equal(result.ok,false);assert.equal(result.text,raw);
 }
 for(const [key,value]of [['capacity','-1'],['capacity','1e-'],['capacity','Infinity'],['months','1.5'],['months','61'],['cases','0']]){
  const raw='{"config":{}}',result=patchRareResearchConfigField(raw,key,value);assert.equal(result.ok,false);assert.equal(result.text,raw);
 }
 assert.equal(patchRareResearchConfigField('{"config":{}}','capacity','0.125').ok,true);
});
test('advanced non-scalar seed remains untouched and never causes example materialization',()=>{
 const raw='{"config":{"seed":null,"capacity":120},"policy":"greedy"}';
 assert.equal(readRareResearchInputFields(raw).ok,true);
 const changed=patchRareResearchConfigField(raw,'capacity','10.5');assert.equal(changed.text,raw.replace('120','10.5'));
});
