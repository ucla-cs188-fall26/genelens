import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAlphaFold3} from '../shared/alphafold.js';
const helper=()=>import('../shared/af3-partner-fields.js');
test('read model honors ordered automatic IDs, falsy original IDs and original chain types without normalization writes',async()=>{
 const {readAF3PartnerFields}=await helper(),raw='[{"type":"dna","sequence":"ac gt"},{"type":"rna","id":null,"sequence":"ac gu"},{"type":"protein","id":false,"sequence":"ac de"}]',view=readAF3PartnerFields(raw);
 assert.equal(view.ok,true);assert.deepEqual(view.rows.map(row=>row.effectiveId),['B','C','D']);assert.equal(view.rows[0].sequence,'ac gt');assert.equal(view.rows[1].id,null);assert.equal(view.rows[2].id,false);assert.deepEqual(view.rows.flatMap(row=>row.errors),[]);
});
test('patch changes only one intended scalar span preserving unknown nested fields and numeric spelling',async()=>{
 const {patchAF3PartnerField}=await helper(),raw=' [ {"type":"dna", "id":null, "sequence":"ACGT", "unknown":{"n":9007199254740993,"z":-0,"e":1e+02},"dup":1,"dup":2} ]\n';
 const changed=patchAF3PartnerField(raw,0,'sequence','>partner\nac gt');assert.equal(changed.ok,true);assert.equal(changed.text,raw.replace('"sequence":"ACGT"','"sequence":'+JSON.stringify('>partner\nac gt')));assert.ok(changed.text.includes('"id":null'));assert.deepEqual(buildAlphaFold3({sequence:'ACGT',partners:JSON.parse(changed.text)}).sequences[1],{dna:{id:'B',sequence:'ACGT'}});
});
test('explicit optional ID clearing removes only ID property; unrelated falsy ID is retained',async()=>{
 const {patchAF3PartnerField}=await helper();for(const raw of ['[{"id":"B","type":"dna","sequence":"ACGT"}]','[{"type":"dna","id":"B","sequence":"ACGT"}]','[{"type":"dna","sequence":"ACGT","id":"B"}]']){const next=patchAF3PartnerField(raw,0,'id','');assert.equal(next.ok,true);assert.equal(Object.hasOwn(JSON.parse(next.text)[0],'id'),false);assert.equal(buildAlphaFold3({sequence:'ACGT',partners:JSON.parse(next.text)}).sequences[1].dna.id,'B');}
});
test('add requires explicit legal type, preserves records and respects exactly25 partner bound',async()=>{
 const {addAF3Partner}=await helper();assert.equal(addAF3Partner('[]','').ok,false);const next=addAF3Partner('[{"type":"dna","sequence":"ACGT","unknown":9007199254740993}]','rna');assert.equal(next.ok,true);assert.ok(next.text.includes('"unknown":9007199254740993'));assert.deepEqual(JSON.parse(next.text)[1],{type:'rna',sequence:''});const full=JSON.stringify(Array.from({length:25},()=>({type:'dna',sequence:'ACGT'})));assert.equal(addAF3Partner(full,'dna').ok,false);
});
test('move/remove preserve entire raw original record tokens and existing ID order semantics',async()=>{
 const {moveAF3Partner,removeAF3Partner,readAF3PartnerFields}=await helper(),first='{"type":"dna","sequence":"ACGT","unknown":9007199254740993}',second='{"type":"rna","sequence":"ACGU","id":"B"}',raw='[ '+first+',\n '+second+' ]';
 const moved=moveAF3Partner(raw,0,1);assert.equal(moved.ok,true);assert.ok(moved.text.includes(first));assert.ok(moved.text.indexOf(second)<moved.text.indexOf(first));assert.equal(readAF3PartnerFields(moved.text).rows.some(row=>row.errors.length>0),true,'order-based automatic ID now collides with explicit B, never silently repaired');const removed=removeAF3Partner(moved.text,0);assert.equal(removed.ok,true);assert.equal(JSON.parse(removed.text).length,1);assert.ok(removed.text.includes(first));
});
test('incomplete schemas and duplicate recognized fields never get replaced or guessed',async()=>{
 const {readAF3PartnerFields,patchAF3PartnerField}=await helper();for(const raw of ['[','{}','[null]','["DNA"]'])assert.equal(readAF3PartnerFields(raw).ok,false);const raw='[{"type":"dna","type":"rna","sequence":"ACGU","unknown":9007199254740993}]';const next=patchAF3PartnerField(raw,0,'type','protein');assert.equal(next.ok,false);assert.equal(next.text,raw);assert.ok(readAF3PartnerFields('[{"sequence":"ACGT"}]').rows[0].errors.length>0);
});
