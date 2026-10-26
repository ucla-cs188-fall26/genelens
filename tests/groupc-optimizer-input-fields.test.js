import test from 'node:test';import assert from 'node:assert/strict';import {examples} from '../shared/examples.js';import {readOptimizerInputFields,patchOptimizerInputField} from '../shared/optimizer-input-fields.js';
const cases=[['sequencing','budget','9000',{}],['variant-panel','snps','3',{index:0,field:'cost'}],['regulatory','steps','4',{}],['motif','pattern','ATGN',{}]];
for(const [kind,key,value,options]of cases)test(`${kind} explicit original preparation edit retains data and unknown exact bytes`,()=>{
 const raw=JSON.stringify(examples[kind]).slice(0,-1)+',"unknown":9007199254740993,"duplicate":1,"duplicate":2}',result=patchOptimizerInputField(raw,kind,key,value,options);assert.equal(result.ok,true,result.error);assert.ok(result.text.includes('"unknown":9007199254740993,"duplicate":1,"duplicate":2'));assert.equal(readOptimizerInputFields('{}',kind).ok,true);
 if(kind==='variant-panel'){assert.deepEqual(JSON.parse(result.text).snps[0].genotypes,examples[kind].snps[0].genotypes);assert.deepEqual(JSON.parse(result.text).samples,examples[kind].samples);}
});
test('sequencing sample bounds quality ranges and depth constraints fail without replacing originals',()=>{
 const raw=JSON.stringify(examples.sequencing);for(const [key,value]of [['qualityScale','0'],['budget','-1'],['minSamples','9'],['maxSamples','-1']]){const result=patchOptimizerInputField(raw,'sequencing',key,value);assert.equal(result.ok,false,key);assert.equal(result.text,raw);}
 assert.equal(patchOptimizerInputField(raw,'sequencing','individuals','1.1',{index:0,field:'existingQuality'}).ok,false);assert.equal(patchOptimizerInputField(raw,'sequencing','depths','0',{index:0,field:'depth'}).ok,false);
 const result=patchOptimizerInputField(raw,'sequencing','depths','2',{index:0,field:'costMultiplier'});assert.equal(result.ok,true);assert.equal(JSON.parse(result.text).depths[0].costMultiplier,2);assert.deepEqual(JSON.parse(result.text).individuals,examples.sequencing.individuals);
});
test('regulatory nodes and weights keep exact graph identities targets and source metadata',()=>{
 const raw='{"steps":3,"nodes":[{"id":"a","threshold":1,"initial":0,"cost":1,"meta":9007199254740993}],"edges":[{"from":"a","to":"a","weight":1}],"target":{"a":1}}';
 const result=patchOptimizerInputField(raw,'regulatory','nodes',false,{index:0,field:'intervenable'});assert.equal(result.ok,true);assert.equal(JSON.parse(result.text).nodes[0].intervenable,false);assert.deepEqual(JSON.parse(result.text).target,{a:1});assert.ok(result.text.includes('9007199254740993'));
 assert.equal(patchOptimizerInputField(raw,'regulatory','edges','0.5',{index:0,field:'weight'}).ok,false);assert.equal(patchOptimizerInputField(raw,'regulatory','nodes','2',{index:0,field:'initial'}).ok,false);assert.equal(patchOptimizerInputField('{"edges":[{"from":"a","from":"b","to":"a","weight":1}]}','regulatory','edges','2',{index:0,field:'weight'}).ok,false);
 const target=patchOptimizerInputField(raw,'regulatory','target','0',{index:0,field:'$value'});assert.equal(target.ok,true);assert.equal(target.text,raw.replace('"target":{"a":1}','"target":{"a":0}'));assert.equal(patchOptimizerInputField(raw.replace('"target":{"a":1}','"target":{"a":1,"a":0}'),'regulatory','target','1',{index:0,field:'$value'}).ok,false);
});
test('motif fields accept only explicit IUPAC and never edit current workspace or infer profile significance',()=>{
 const raw='{"sequence":"ATG","pattern":"ATG","source":{"unknown":9007199254740993}}';const result=patchOptimizerInputField(raw,'motif','pattern','atgn');assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"pattern":"ATG"','"pattern":"atgn"'));assert.equal(patchOptimizerInputField(raw,'motif','pattern','[').ok,false);assert.equal(patchOptimizerInputField(raw,'motif','pattern','A'.repeat(51)).ok,false);assert.equal(patchOptimizerInputField(raw,'motif','sequence','ACT-').ok,false);
});
test('ancestry and classifier genotype frequencies and identity are not editable through generic preparation',()=>{
 for(const kind of ['ancestry','ancestry-classifier']){const raw=JSON.stringify(examples[kind]),result=patchOptimizerInputField(raw,kind,'sample','guessed');assert.equal(result.ok,false);assert.equal(result.text,raw);}
});
