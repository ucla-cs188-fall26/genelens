import test from 'node:test';
import assert from 'node:assert/strict';
import {localDependencyKey,localExecutionKey} from '../shared/automatic-analysis.js';
import {createPrimitiveExecutionKeyReader} from '../shared/primitive-execution-key-reader.js';

const fixture=()=>({owner:'owner',domain:'project',state:{sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'x',start:0,sourceManifest:{validated:true,geneticCode:1},sequenceRevision:{id:'r',segments:[{id:'s',offset:0,length:4,referenceStart:0}]},analysisReferenceSegments:[],analysisHalo:null},range:{start:0,end:2},transcript:null,transcripts:[],variantRequest:null,settings:{motifs:true,layers:{motifs:{paused:false,runNonce:0}}}});
function same(reader,input){const actual=reader.read(input);assert.equal(actual.dependencyKey,localDependencyKey(input));assert.equal(actual.executionKey,localExecutionKey(input));assert.equal(reader.readExecutionKey(input),actual.executionKey);return actual;}
test('dependency protocol retains independently specified literal field order and omission semantics',()=>{
 const input=fixture();input.variants=[];input.variantSample='sample';input.state.sourceManifest.transl_table=11;input.settings.paused=true;
 // Deliberately literal: neither the shared builder nor the candidate defines this oracle.
 assert.equal(localDependencyKey(input),'{"engine":"biolens-local-3","owner":"owner","domain":"project","sequence":"ACGT","reference":"ACGT","genome":"custom","chrom":"x","start":0,"sourceVersion":null,"geneticCodeMetadata":{"validated":true,"geneticCode":1,"transl_table":11},"segments":[{"id":"s","offset":0,"length":4,"referenceStart":0}],"draftMappingUnknown":false,"halo":null,"referenceSegments":[],"range":{"start":0,"end":2},"transcript":null,"transcripts":[],"variants":[],"variantSample":"sample","variantRequest":null,"settings":{"motifs":true}}');
});

test('range-only reads never re-encode unchanged full DNA strings and keep exact original keys',()=>{
 const reader=createPrimitiveExecutionKeyReader(),input=fixture();input.state.sequence='ACGT'.repeat(25000);input.state.reference='TGCA'.repeat(25000);
 same(reader,input);for(let index=0;index<20;index++){input.range={start:index,end:index+1};same(reader,input);}
 assert.deepEqual(reader.diagnostics(),{primitiveEncodings:{sequence:1,reference:1},retainedSlots:2});
 input.state.sequence='C'+input.state.sequence.slice(1);same(reader,input);assert.deepEqual(reader.diagnostics().primitiveEncodings,{sequence:2,reference:1});
 input.state.sequence='ACGT'.repeat(25000);same(reader,input);assert.equal(reader.diagnostics().primitiveEncodings.sequence,3,'Only the last value is retained, not an unbounded per-sequence map');
});
test('every dependency and in-place scientific object mutation stays byte-identical',()=>{
 const changes=[
  input=>input.owner='other',input=>input.domain='reference',
  ...Object.entries({sequence:'TGCA',reference:'AAAA',genome:'hg38',chrom:'chr1',start:8,sourceVersion:'v2',draftMappingUnknown:true}).map(([name,value])=>input=>input.state[name]=value),
  ...Object.entries({sourceVersion:'v3',version:'v4',release:'v5',validated:false,geneticCode:2,transl_table:11}).map(([name,value])=>input=>input.state.sourceManifest[name]=value),
  input=>input.state.sequenceRevision.segments[0].referenceStart=10,input=>input.state.analysisHalo={left:'A',right:'T'},input=>input.state.analysisReferenceSegments.push({start:4,end:5,sequence:'T'}),
  input=>input.range.end=3,input=>input.transcript={id:'t',version:'2'},input=>input.transcripts.push({id:'t'}),input=>input.variants=[{start:1,alt:'T'}],input=>input.variantSample='sample',input=>input.variantRequest={scope:{totalEnabledRecords:1}},input=>input.settings.profileThreshold=4,input=>input.settings.layers.motifs.paused=true,input=>input.settings.layers.motifs.runNonce=2,
 ];
 for(const change of changes){const input=fixture(),reader=createPrimitiveExecutionKeyReader(),before=same(reader,input);change(input);assert.notEqual(same(reader,input).executionKey,before.executionKey);}
});
test('arbitrary string escaping, omitted fields, nulls and own-property ordering retain JSON bytes',()=>{
 const reader=createPrimitiveExecutionKeyReader();
 for(const sequence of ['', '"\\\n\r\t\b\f\u0000','\ud800','\udfff','𝄞\u2028\u2029','</script>','ACGT'])for(const value of [undefined,null,[],{},-0,NaN,Infinity,{z:1,a:2},{a:2,z:1},{2:'two',1:'one',a:undefined}]){
  const input=fixture();input.state.sequence=sequence;input.state.reference=sequence;input.range=value;input.state.sequenceRevision.segments=value;input.settings.layers=value;same(reader,input);
 }
});
test('nested toJSON receives original field and array-index context; mutable objects are never cached',()=>{
 const input=fixture(),reader=createPrimitiveExecutionKeyReader();
 input.transcript={revision:1,toJSON(key){return {key,revision:this.revision};}};
 input.settings.layers={revision:1,toJSON(key){return {key,revision:this.revision};}};
 same(reader,input);input.transcript.revision++;input.settings.layers.revision++;same(reader,input);
 input.state.sequence={toJSON:key=>key};same(reader,input);assert.equal(reader.diagnostics().retainedSlots,1);
});
test('mutable profile versions, matrices, imported metadata and layer controls are always reserialized',()=>{
 const input=fixture(),reader=createPrimitiveExecutionKeyReader();input.settings.resolvedCollection={id:'profiles',version:'1',motifs:[{id:'m',version:'1',profile:[[1,2,3,4]]}]};
 let previous=same(reader,input).executionKey;
 for(const change of [()=>input.settings.resolvedCollection.version='2',()=>input.settings.resolvedCollection.motifs[0].version='2',()=>input.settings.resolvedCollection.motifs[0].profile[0][0]=4,()=>input.settings.importedCollection={id:'import',version:'v1'},()=>input.settings.layers.motifs.runNonce++]){change();const next=same(reader,input).executionKey;assert.notEqual(next,previous);previous=next;}
 assert.deepEqual(reader.diagnostics().primitiveEncodings,{sequence:1,reference:1});
});
test('invalid cyclic and BigInt dependencies still reject rather than produce a key',()=>{
 for(const invalid of [1n,(()=>{const value={};value.self=value;return value;})()]){const input=fixture(),reader=createPrimitiveExecutionKeyReader();input.range=invalid;assert.throws(()=>localExecutionKey(input));assert.throws(()=>reader.read(input));assert.throws(()=>reader.readExecutionKey(input));}
});

test('execution-only and complete reads share the same bounded primitive slots without changing legacy API',()=>{
 const input=fixture(),only=createPrimitiveExecutionKeyReader(),both=createPrimitiveExecutionKeyReader();
 for(const change of [()=>{},()=>input.range.end++,()=>input.state.sequence='TGCA',()=>input.state.reference=null,()=>input.state.reference='ACGT',()=>input.settings.layers.motifs.runNonce++]){
  change();assert.equal(only.readExecutionKey(input),localExecutionKey(input));
  const legacy=both.read(input);assert.deepEqual(Object.keys(legacy),['dependencyKey','executionKey']);
  assert.equal(legacy.dependencyKey,localDependencyKey(input));assert.equal(legacy.executionKey,only.readExecutionKey(input));
  assert.deepEqual(only.diagnostics(),both.diagnostics());
 }
});
test('non-string sources clear both last-value slots and returning strings are encoded again',()=>{
 const input=fixture(),reader=createPrimitiveExecutionKeyReader();same(reader,input);
 input.state.sequence=null;input.state.reference=undefined;same(reader,input);assert.equal(reader.diagnostics().retainedSlots,0);
 input.state.sequence={text:'ACGT'};input.state.reference=['A','C'];same(reader,input);assert.equal(reader.diagnostics().retainedSlots,0);
 input.state.sequence.text='TGCA';input.state.reference.push('G');same(reader,input);
 input.state.sequence='ACGT';input.state.reference='ACGT';same(reader,input);assert.deepEqual(reader.diagnostics(),{primitiveEncodings:{sequence:2,reference:2},retainedSlots:2});
});
test('prototype-wide JSON hooks use the unchanged oracle and are cleaned up synchronously',{concurrency:false},()=>{
 const input=fixture(),reader=createPrimitiveExecutionKeyReader();same(reader,input);
 for(const prototype of [Object.prototype,Array.prototype]){
  const original=Object.getOwnPropertyDescriptor(prototype,'toJSON');
  try{
   Object.defineProperty(prototype,'toJSON',{configurable:true,value:function(key){if(this.engine)return {prototypeHook:key,owner:this.owner};if(Array.isArray(this)&&key==='')return {arrayHook:true,length:this.length};return this;}});
   same(reader,input);assert.deepEqual(reader.diagnostics().primitiveEncodings,{sequence:1,reference:1});
  }finally{if(original)Object.defineProperty(prototype,'toJSON',original);else delete prototype.toJSON;}
 }
 same(reader,input);
});
