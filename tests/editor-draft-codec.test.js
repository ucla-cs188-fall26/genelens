import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeEditorDraft,decodeEditorDraft,EDITOR_DRAFT_LIMITS,prepareEditorDraftBody,finishEditorDraftBody,encodeEditorDraftSync,decodeEditorDraftSync,createEditorDraftEncoder} from '../shared/editor-draft-codec.js';
import {inputHash,canonicalInput} from '../shared/analysis-run.js';
import {createHash} from 'node:crypto';
import {recoverAcknowledgedDraft} from '../shared/editor-draft-recovery.js';
import {reverseComplement} from '../shared/model.js';

function fixture(base='ACGTACGT',strand='+'){
  let sequence=base;const operations=[];
  for(const [id,payload] of [['sub',{start:0,end:1,sequence:'T',transactionId:'txn',strand}],['insert',{start:2,end:2,sequence:'AA',strand}],['delete',{start:4,end:5,sequence:'',strand}]]){
    const expectedSequence=sequence;sequence=sequence.slice(0,payload.start)+payload.sequence+sequence.slice(payload.end);
    operations.push({id,payload,expectedSequence,nextSequence:sequence});
  }
  const show=value=>strand==='-'?reverseComplement(value):value;
  return {sequence:show(sequence),parentSequence:show(base),time:12,message:'retain me',journal:{baseSequence:base,baseRevision:4,source:{genome:'custom',chrom:'x',start:0},operations}};
}

// Compatibility checks, NOT performance measurements or locale prewarming.
// The same suite can be run by root in fresh locale-specific processes.
function originalSyncEnvelope(draft,strand){
 const body=prepareEditorDraftBody(draft,{strand}),canonical=canonicalInput(body),digest=createHash('sha256').update(new TextEncoder().encode(canonical)).digest('hex');
 return {body,digest,raw:`${canonical.slice(0,-1)},"integrity":${JSON.stringify({algorithm:'SHA-256',digest})}}`};
}
test('actual synchronous v2 draft bytes match original canonicalInput across Unicode numeric and equivalent-key metadata',()=>{
 const keys=['z','a','Z','A','é','e\u0301','e','E','10','2','01','_a','-a','a b','a_b','😀','中','ß','ss','İ','i','ı','ch','h','constructor','__proto__','toJSON'];
 for(const strand of ['+','-'])for(let rotation=0;rotation<keys.length;rotation++){
  const draft=fixture(undefined,strand),metadata=Object.create(rotation%2?null:Object.prototype);
  for(const [index,key] of [...keys.slice(rotation),...keys.slice(0,rotation)].entries())Object.defineProperty(metadata,key,{enumerable:true,value:{z:index,a:[null,true,-0,{'é':1,'e\u0301':2}]}});
  draft.metadata=metadata;draft.journal.source={...draft.journal.source,genome:'genome-İ',chrom:'chrom-é',sourceVersion:'declared-v1'};
  const expected=originalSyncEnvelope(draft,strand),encoded=encodeEditorDraftSync(draft,{strand});assert.equal(encoded,expected.raw,`${strand}/${rotation}`);assert.equal(JSON.parse(encoded).schema,'biolens-editor-draft/2');assert.equal(JSON.parse(encoded).integrity.digest,expected.digest);assert.deepEqual(decodeEditorDraftSync(encoded,{strand}).draft,JSON.parse(JSON.stringify(draft)));
 }
});
test('long DNA and maximum operation-chain public encoders retain exact original v2 bytes checkpoints and digest',async()=>{
 for(const strand of ['+','-'])for(const [length,count] of [[100000,1],[32,1000]]){
  const base='ACGT'.repeat(Math.ceil(length/4)).slice(0,length),operations=[];let current=base;
  for(let index=0;index<count;index++){const before=current,replacement=current[0]==='A'?'C':'A',payload={start:0,end:1,sequence:replacement,strand,transactionId:'same-transaction'};current=replacement+current.slice(1);operations.push({id:'operation-'+index,payload,expectedSequence:before,nextSequence:current});}
  const show=value=>strand==='-'?reverseComplement(value):value,draft={sequence:show(current),parentSequence:show(operations[Math.floor((count-1)/2)].nextSequence),metadata:{'2':'two','10':'ten',text:'quotes " braces {} Unicode 💡'},journal:{baseSequence:base,baseRevision:5,source:{genome:'custom',chrom:'x',start:100},operations}};
  const expected=originalSyncEnvelope(draft,strand),encoder=createEditorDraftEncoder();for(const encoded of [encodeEditorDraftSync(draft,{strand}),encoder.encode(draft,{strand}),encoder.encode(draft,{strand})]){assert.equal(encoded,expected.raw);assert.equal(JSON.parse(encoded).integrity.digest,await inputHash(expected.body));assert.deepEqual(decodeEditorDraftSync(encoded,{strand}).draft,draft);}
  assert.deepEqual(JSON.parse(await encodeEditorDraft(draft,{strand})),JSON.parse(expected.raw));
 }
});
test('synchronous encoding preserves corruption strand source and bounded-data validation',()=>{
 const draft=fixture(),encoded=encodeEditorDraftSync(draft),corrupted=JSON.parse(encoded);corrupted.journal.source.chrom='foreign';const raw=JSON.stringify(corrupted),decoded=decodeEditorDraftSync(raw);assert.equal(decoded.status,'invalid');assert.equal(decoded.raw,raw);assert.match(decoded.reason,/checksum/);assert.equal(decodeEditorDraftSync(encoded,{strand:'-'}).status,'invalid');
 const accessor=fixture();let invoked=false;accessor.metadata={};Object.defineProperty(accessor.metadata,'bad',{enumerable:true,get(){invoked=true;return 'not-data';}});assert.throws(()=>encodeEditorDraftSync(accessor),/accessor/);assert.equal(invoked,false);
 const invalid=fixture();invalid.journal.operations[0].expectedSequence='WRONG';assert.throws(()=>encodeEditorDraftSync(invalid),/checkpoint/);const cyclic=fixture();cyclic.metadata={};cyclic.metadata.self=cyclic.metadata;assert.throws(()=>encodeEditorDraftSync(cyclic),/acyclic/);
});

test('compact draft roundtrips exact IDs, payloads, checkpoints and display orientation',async()=>{
  for(const strand of ['+','-']){
    const draft=fixture(undefined,strand),before=structuredClone(draft);
    const raw=await encodeEditorDraft(draft,{strand}),decoded=await decodeEditorDraft(raw,{strand});
    assert.equal(decoded.status,'ready');assert.deepEqual(decoded.draft,draft);assert.deepEqual(draft,before);
    const compact=JSON.parse(raw);assert.ok(compact.integrity.digest.match(/^[a-f0-9]{64}$/));
    assert.equal(compact.journal.operations[0].expectedSequence,undefined);
    assert.equal(compact.metadata.sequence,undefined);
  }
});

test('parent checkpoint and foreign parent literal remain representation, never acknowledgment',async()=>{
  const draft=fixture();draft.parentSequence=draft.journal.operations[0].nextSequence;
  for(const parent of [draft.parentSequence,'CCCC']){
    draft.parentSequence=parent;const decoded=await decodeEditorDraft(await encodeEditorDraft(draft));
    assert.deepEqual(decoded.draft,draft);
    assert.equal(recoverAcknowledgedDraft({journal:decoded.draft.journal,authoritative:draft.journal.operations[0].nextSequence,events:[],currentSource:draft.journal.source}).status,'conflict');
  }
  const restored=(await decodeEditorDraft(await encodeEditorDraft(draft))).draft;
  const first=draft.journal.operations[0],event={id:first.id,type:'edit',revision:5,payload:first.payload};
  const request={journal:restored.journal,authoritative:first.nextSequence,events:[event],currentSource:draft.journal.source};
  assert.deepEqual(recoverAcknowledgedDraft(request).remaining.map(operation=>operation.id),['insert','delete']);
  assert.equal(recoverAcknowledgedDraft({...request,events:[{...event,id:'remote'}]}).status,'conflict');
  assert.equal(recoverAcknowledgedDraft({...request,currentSource:{...draft.journal.source,chrom:'elsewhere'}}).status,'conflict');
});

test('encoding rejects inconsistent checkpoints or displayed text instead of discarding evidence',async()=>{
  for(const mutate of [d=>d.sequence='BAD',d=>d.journal.operations[0].nextSequence='BAD',d=>d.journal.operations[1].expectedSequence='BAD',d=>d.journal.operations[1].id=d.journal.operations[0].id]){
    const draft=fixture();mutate(draft);await assert.rejects(encodeEditorDraft(draft));
  }
});

test('legacy, unsupported and corrupt persisted values are retained without storage writes',async()=>{
  const draft=fixture(),legacy=JSON.stringify(draft);assert.deepEqual((await decodeEditorDraft(legacy)).draft,draft);
  const simple={sequence:'TTT',parentSequence:'AAA',time:1};assert.deepEqual((await decodeEditorDraft(JSON.stringify(simple))).draft,simple);
  const encoded=await encodeEditorDraft(draft),bad=JSON.parse(encoded);bad.journal.operations[0].payload.sequence='G';
  for(const raw of ['{bad',JSON.stringify({schema:'future'}),JSON.stringify(bad)]){
    const decoded=await decodeEditorDraft(raw);assert.notEqual(decoded.status,'ready');assert.equal(decoded.raw,raw);assert.equal(decoded.draft,undefined);
  }
  assert.equal((await decodeEditorDraft(encoded,{strand:'-'})).status,'invalid');
});

test('100kb compact payload size omits repeated full checkpoints without changing reconstructed data',async()=>{
  const draft=fixture('ACGT'.repeat(24999));
  const raw=await encodeEditorDraft(draft);assert.ok(raw.length<JSON.stringify(draft).length*.2);
  assert.ok(raw.length<103000);assert.deepEqual((await decodeEditorDraft(raw)).draft,draft);
});

test('bounded codec rejects invalid source, symbols and oversized intermediate growth even with a recomputed checksum',async()=>{
  for(const mutate of [d=>d.journal.source=null,d=>d.journal.source.start=-1,d=>d.journal.source.chrom='',d=>d.journal.source.genome='x'.repeat(257),d=>d.journal.baseSequence='Z',d=>d.journal.operations[0].payload.sequence='X']){
    const draft=fixture();mutate(draft);await assert.rejects(encodeEditorDraft(draft));
  }
  for(const mutate of [body=>body.journal.source.start=Infinity,body=>body.journal.operations[0].payload.sequence='A'.repeat(100001),body=>body.journal.operations=Array(EDITOR_DRAFT_LIMITS.operations+1).fill(body.journal.operations[0])]){
    const {integrity,...body}=JSON.parse(await encodeEditorDraft(fixture()));mutate(body);
    const raw=JSON.stringify({...body,integrity:{algorithm:'SHA-256',digest:await inputHash(body)}});
    const decoded=await decodeEditorDraft(raw);assert.equal(decoded.status,'invalid');assert.equal(decoded.raw,raw);
  }
  const raw=' '.repeat(EDITOR_DRAFT_LIMITS.serializedCharacters+1);assert.equal((await decodeEditorDraft(raw)).raw,raw);
});
test('synchronous wrappers preserve exact canonical checksum and async wire data',async()=>{
 for(const strand of ['+','-']){const draft=fixture(undefined,strand);draft.metadata={z:'nested',a:[true,null,0]};const body=prepareEditorDraftBody(draft,{strand}),encoded=encodeEditorDraftSync(draft,{strand});assert.equal(JSON.parse(encoded).integrity.digest,await inputHash(body));assert.deepEqual(JSON.parse(encoded),JSON.parse(await encodeEditorDraft(draft,{strand})));assert.deepEqual(decodeEditorDraftSync(encoded,{strand}),await decodeEditorDraft(encoded,{strand}));}
});

test('old wire ordering and single-serialization ordering decode identically; corruption still fails',async()=>{
 for(const strand of ['+','-']){
  const draft=fixture(undefined,strand);draft.metadata={z:'braces } { and quote " and slash \\ and unicode 💡',a:[0,-0,true,null],nested:{'10':'ten','2':'two'}};
  draft.parentSequence='CCCC'; // preserves literal parent independently of acknowledgment
  const body=prepareEditorDraftBody(draft,{strand}),digest=await inputHash(body);
  const original=finishEditorDraftBody(body,digest),optimized=encodeEditorDraftSync(draft,{strand});
  assert.notEqual(original,optimized);assert.deepEqual(JSON.parse(original),JSON.parse(optimized));
  const expected=JSON.parse(JSON.stringify(draft));
  for(const raw of [original,optimized]){
   assert.deepEqual(decodeEditorDraftSync(raw,{strand}).draft,expected);
   const corrupted=JSON.parse(raw);corrupted.metadata.metadata.z+='tampered';
   const changed=JSON.stringify(corrupted),decoded=decodeEditorDraftSync(changed,{strand});
   assert.equal(decoded.status,'invalid');assert.match(decoded.reason,/checksum/);assert.equal(decoded.raw,changed);
  }
 }
 assert.throws(()=>finishEditorDraftBody({},'invalid'),/digest/);
 assert.equal(finishEditorDraftBody({z:1,a:2},'a'.repeat(64)),JSON.stringify({z:1,a:2,integrity:{algorithm:'SHA-256',digest:'a'.repeat(64)}}));
});

test('synchronous encoding serializes the large canonical body only once',()=>{
 const draft=fixture('ACGT'.repeat(24999)),original=JSON.stringify;
 let largeSerializations=0,encoded;
 try{
  JSON.stringify=function(...args){const raw=original.apply(this,args);if(raw?.length>10000)largeSerializations++;return raw;};
  encoded=encodeEditorDraftSync(draft);
 }finally{JSON.stringify=original;}
 assert.equal(largeSerializations,1);
 assert.deepEqual(decodeEditorDraftSync(encoded).draft,draft);
});
test('preparation captures compact metadata independently without using structuredClone',()=>{
 const draft=fixture(),original=globalThis.structuredClone;draft.custom={nested:{label:'old'}};
 let body;try{globalThis.structuredClone=()=>{throw new Error('Full clone prohibited');};body=prepareEditorDraftBody(draft);}finally{globalThis.structuredClone=original;}
 draft.custom.nested.label='new';draft.journal.operations[0].payload.sequence='A';assert.equal(body.metadata.custom.nested.label,'old');assert.equal(body.journal.operations[0].payload.sequence,'T');assert.equal('expectedSequence' in body.journal.operations[0],false);
});
test('deep, cyclic and oversized metadata fail boundedly and persisted raw is retained',()=>{
 const draft=fixture();let nested={};for(let i=0;i<100;i++)nested={nested};draft.nested=nested;assert.throws(()=>prepareEditorDraftBody(draft),/structural/);
 draft.nested={};draft.nested.self=draft.nested;assert.throws(()=>prepareEditorDraftBody(draft),/acyclic/);
 draft.nested='x'.repeat(EDITOR_DRAFT_LIMITS.serializedCharacters);assert.throws(()=>prepareEditorDraftBody(draft),/character/);
 const raw='['.repeat(100)+'0'+']'.repeat(100),decoded=decodeEditorDraftSync(raw);assert.equal(decoded.status,'invalid');assert.equal(decoded.raw,raw);assert.match(decoded.reason,/nesting/);
 const legacy=fixture();legacy.nested=nested;const legacyRaw=JSON.stringify(legacy);assert.equal(decodeEditorDraftSync(legacyRaw).raw,legacyRaw);
});
