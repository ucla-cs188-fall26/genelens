import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorDraftEncoder,encodeEditorDraftSync,decodeEditorDraftSync,EDITOR_DRAFT_LIMITS} from '../shared/editor-draft-codec.js';
import {createEditorDraftStorage} from '../shared/editor-draft-storage.js';
import {reverseComplement} from '../shared/model.js';
const source={genome:'custom',chrom:'construct',start:900000};
function make(base='ACGT',strand='+'){
 return {sequence:strand==='-'?reverseComplement(base):base,parentSequence:strand==='-'?reverseComplement(base):base,time:1,journal:{source:{...source},baseSequence:base,baseRevision:7,operations:[]}};
}
function append(draft,replacement='T',start=0,end=1){
 const before=draft.journal.operations.at(-1)?.nextSequence??draft.journal.baseSequence,after=before.slice(0,start)+replacement+before.slice(end);
 draft.journal.operations.push({id:'op-'+draft.journal.operations.length,payload:{start,end,sequence:replacement,transactionId:'typing'},expectedSequence:before,nextSequence:after});draft.sequence=after;return draft;
}
function sameError(encoder,draft,options={}){
 let reference;try{encodeEditorDraftSync(draft,options);}catch(error){reference=error;}
 assert.ok(reference,'invalid reference input must fail');assert.throws(()=>encoder.encode(draft,options),error=>error.constructor===reference.constructor&&error.message===reference.message);
}
test('append prefix reuse preserves exact bytes, original IDs and caller mutability',()=>{
 const counts=[],encoder=createEditorDraftEncoder({onValidation:value=>counts.push(value)}),draft=append(make());
 for(let index=0;index<8;index++){
  if(index)append(draft,index%2?'A':'T');
  const encoded=encoder.encode(draft);assert.equal(encoded,encodeEditorDraftSync(draft));
  assert.deepEqual(counts.at(-1),{reused:index,rebuilt:1});
  assert.equal(decodeEditorDraftSync(encoded).draft.journal.operations.at(-1).id,'op-'+index);
  assert.equal(Object.isFrozen(draft),false);assert.equal(Object.isFrozen(draft.journal.operations.at(-1)),false);
 }
 encoder.encode(draft);assert.deepEqual(counts.at(-1),{reused:8,rebuilt:0});
 // Equal-value replacement objects are legitimate; identity is not authority.
 draft.journal=structuredClone(draft.journal);assert.equal(encoder.encode(draft),encodeEditorDraftSync(draft));assert.deepEqual(counts.at(-1),{reused:8,rebuilt:0});
});
test('reverse display, repeated checkpoints and earliest parent remain identical',()=>{
 const encoder=createEditorDraftEncoder(),draft=make('ACGT');append(draft,'T');encoder.encode(draft);append(draft,'A');
 const forward=encoder.encode(draft);assert.equal(forward,encodeEditorDraftSync(draft));assert.deepEqual(JSON.parse(forward).parent,{checkpoint:0});
 const reverse=structuredClone(draft);reverse.sequence=reverseComplement(draft.sequence);reverse.parentSequence=reverseComplement(draft.parentSequence);
 assert.equal(encoder.encode(reverse,{strand:'-'}),encodeEditorDraftSync(reverse,{strand:'-'}));
 reverse.parentSequence='GGGG';assert.deepEqual(JSON.parse(encoder.encode(reverse,{strand:'-'})).parent,{literal:'GGGG'});
});
test('changed prefix, reorder, shrink, source ABA and explicit reset fully revalidate',()=>{
 const counts=[],encoder=createEditorDraftEncoder({onValidation:value=>counts.push(value)}),draft=append(append(make(),'T'),'G');encoder.encode(draft);
 const bad=structuredClone(draft);bad.journal.operations[0].payload.sequence='C';sameError(encoder,bad);
 const reordered=structuredClone(draft);reordered.journal.operations.reverse();sameError(encoder,reordered);
 const small=append(make());assert.equal(encoder.encode(small),encodeEditorDraftSync(small));assert.deepEqual(counts.at(-1),{reused:0,rebuilt:1});
 const other=structuredClone(small);other.journal.source.chrom='B';encoder.encode(other);encoder.encode(small);assert.deepEqual(counts.at(-1),{reused:0,rebuilt:1});
 other.journal.baseRevision++;encoder.encode(other);assert.deepEqual(counts.at(-1),{reused:0,rebuilt:1});other.journal.source.sourceVersion='v2';encoder.encode(other);assert.deepEqual(counts.at(-1),{reused:0,rebuilt:1});encoder.reset();encoder.encode(other);assert.deepEqual(counts.at(-1),{reused:0,rebuilt:1});
});
test('metadata is freshly validated and encoded; failed suffix never advances prefix',()=>{
 const counts=[],encoder=createEditorDraftEncoder({onValidation:value=>counts.push(value)}),draft=append(make());encoder.encode(draft);append(draft,'G');
 draft.extra={};draft.extra.self=draft.extra;sameError(encoder,draft);delete draft.extra;
 const getter={};Object.defineProperty(getter,'bad',{enumerable:true,get(){return 'not JSON data';}});draft.extra=getter;sameError(encoder,draft);delete draft.extra;
 draft.extra='\u0000'.repeat(350000);sameError(encoder,draft);delete draft.extra; // encoded JSON cap, after preparation
 const encoded=encoder.encode(draft);assert.equal(encoded,encodeEditorDraftSync(draft));assert.deepEqual(counts.at(-1),{reused:1,rebuilt:1});
 draft.extra={fresh:'metadata'};assert.equal(encoder.encode(draft),encodeEditorDraftSync(draft));assert.equal(JSON.parse(encoder.encode(draft)).metadata.extra.fresh,'metadata');
});
test('descriptor/get disagreement and mutable payload cannot bypass checkpoint validation',()=>{
 const encoder=createEditorDraftEncoder(),draft=append(make());encoder.encode(draft);const original=draft.journal.operations[0];
 draft.journal.operations[0]=new Proxy(original,{get(target,key,receiver){if(key==='payload')return {...target.payload,sequence:'C'};return Reflect.get(target,key,receiver);}});
 sameError(encoder,draft);
 draft.journal.operations[0]=original;original.payload.sequence='G';sameError(encoder,draft);
 original.payload.sequence='T';const dynamic={...original};Object.defineProperty(dynamic,'expectedSequence',{enumerable:true,get(){return 'wrong';}});draft.journal.operations[0]=dynamic;sameError(encoder,draft);
 draft.journal.operations[0]=original;assert.equal(encoder.encode(draft),encodeEditorDraftSync(draft));
});
test('all original workload caps still apply to reused prefixes',()=>{
 const encoder=createEditorDraftEncoder(),draft=append(make());encoder.encode(draft);
 for(const mutate of [d=>{d.sequence='!';},d=>{d.journal.operations[0].id='';},d=>{d.journal.source.start=-1;},d=>{d.extra='x'.repeat(EDITOR_DRAFT_LIMITS.serializedCharacters+1);},d=>{d.journal.operations=Array.from({length:1001},()=>d.journal.operations[0]);}]){const value=structuredClone(draft);mutate(value);sameError(encoder,value);}
 // Logical reconstructed-character limit must not be discounted by reuse.
 const large=make('A'.repeat(100000));for(let index=0;index<199;index++)append(large,'A');
 encoder.encode(large);append(large,'A');sameError(encoder,large);
});
test('validation diagnostics cannot change byte output or mask failure',()=>{
 const draft=append(make()),encoder=createEditorDraftEncoder({onValidation(){throw Error('diagnostic');}});assert.equal(encoder.encode(draft),encodeEditorDraftSync(draft));draft.sequence='!';sameError(encoder,draft);
});
test('storage retains exact unacknowledged chain through quota failure and reload',()=>{
 const values=new Map();let deny=false;
 const backend={getItem:key=>values.get(key)??null,setItem(key,value){if(deny)throw Error('quota');values.set(key,value);},removeItem:key=>values.delete(key)};
 const storage=createEditorDraftStorage({storage:backend,key:'owner-A',source}),draft=append(make());storage.retain(draft);const first=values.get('owner-A');
 append(draft,'G');deny=true;const failed=storage.retain(draft);assert.equal(failed.memoryOnly,true);assert.equal(failed.draft,draft);assert.equal(values.get('owner-A'),first);
 deny=false;storage.retain(draft);const encoded=values.get('owner-A');assert.equal(encoded,encodeEditorDraftSync(draft));
 const reloaded=createEditorDraftStorage({storage:backend,key:'owner-A',source});assert.deepEqual(reloaded.status().draft.journal.operations.map(op=>op.id),['op-0','op-1']);
 const restored=reloaded.status().draft;append(restored,'C');reloaded.retain(restored);assert.equal(values.get('owner-A'),encodeEditorDraftSync(restored));
 const latest=values.get('owner-A');assert.equal(storage.clear(),false);assert.equal(storage.retain(draft).blocked,true);assert.equal(values.get('owner-A'),latest);assert.equal(reloaded.discard(),true);
});
