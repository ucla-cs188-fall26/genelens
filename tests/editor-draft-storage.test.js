import test from 'node:test';import assert from 'node:assert/strict';
import {createEditorDraftStorage,editorLifetimeIdentity,editorOperationCurrent,editorRetentionAllowsSubmission} from '../shared/editor-draft-storage.js';
import {decodeEditorDraftSync,encodeEditorDraftSync,EDITOR_DRAFT_SCHEMA} from '../shared/editor-draft-codec.js';
const source={genome:'custom',chrom:'x',start:0};
function draft(id='op',base='AAAA',replacement='T'){const sequence=replacement+base.slice(1),payload={start:0,end:1,sequence:replacement,transactionId:'typing'};return {sequence,parentSequence:base,time:1,journal:{source,baseSequence:base,baseRevision:1,operations:[{id,payload,expectedSequence:base,nextSequence:sequence}]}};}
function storage(){const data=new Map(),writes=[];return {data,writes,getItem:key=>data.get(key)??null,setItem(key,value){writes.push(value);data.set(key,value);},removeItem:key=>data.delete(key)};}
test('one compact synchronous write precedes dispatch; roundtrip retains operation IDs',()=>{
 const backend=storage(),controller=createEditorDraftStorage({storage:backend,key:'w',source});controller.retain(draft());assert.equal(backend.writes.length,1);assert.equal(JSON.parse(backend.writes[0]).schema,EDITOR_DRAFT_SCHEMA);assert.equal('sequence' in JSON.parse(backend.writes[0]),false);let dispatched=false;const dispatch=()=>{assert.equal(decodeEditorDraftSync(backend.getItem('w')).draft.journal.operations[0].id,'op');dispatched=true;};dispatch();assert.equal(dispatched,true);assert.equal(controller.clear(),true);assert.equal(backend.getItem('w'),null);
});
test('quota failure preserves old raw and exact current draft for explicit export',()=>{
 const backend=storage(),old=JSON.stringify(draft('old'));backend.data.set('w',old);const controller=createEditorDraftStorage({storage:backend,key:'w',source});backend.setItem=()=>{throw Error('quota');};const next=draft('new','AAAA','G'),status=controller.retain(next);assert.equal(status.memoryOnly,true);assert.equal(status.draft,next);assert.equal(status.raw,old);assert.equal(backend.getItem('w'),old);assert.match(status.message,/memory-only/);
});
test('compact bounds retain exportable memory draft without legacy fallback or silent reset',()=>{
 const backend=storage(),controller=createEditorDraftStorage({storage:backend,key:'w',source}),value=draft();value.journal.operations=Array.from({length:1001},(_,index)=>({...value.journal.operations[0],id:String(index)}));const status=controller.retain(value);assert.equal(status.draft,value);assert.equal(status.memoryOnly,true);assert.equal(backend.writes.length,0);assert.equal(backend.getItem('w'),null);
});
test('corrupt and foreign raw never replaces DNA or gets overwritten; discard is explicit',()=>{
 for(const [raw,currentSource] of [['{broken',source],[JSON.stringify({schema:'future'}),source],[encodeEditorDraftSync(draft()),{...source,chrom:'other'}]]){const backend=storage();backend.data.set('w',raw);const controller=createEditorDraftStorage({storage:backend,key:'w',source:currentSource});assert.equal(controller.status().blocked,true);assert.equal(controller.status().draft,null);controller.retain(draft('new'));assert.equal(backend.getItem('w'),raw);assert.equal(controller.clear(),false);assert.equal(controller.discard(),true);assert.equal(backend.getItem('w'),null);}
});
test('old owner acknowledgment or late setter cannot clear or overwrite newer snapshot',()=>{
 const backend=storage(),a=createEditorDraftStorage({storage:backend,key:'w',source});a.retain(draft('a'));const b=createEditorDraftStorage({storage:backend,key:'w',source});b.retain(draft('b'));const newer=backend.getItem('w');assert.equal(a.clear(),false);const status=a.retain(draft('late'));assert.equal(status.blocked,true);assert.equal(status.memoryOnly,true);assert.equal(backend.getItem('w'),newer);assert.equal(b.clear(),true);
});
test('storage access denial is an explicit blocked recovery state, not render exception',()=>{
 const controller=createEditorDraftStorage({storage:()=>{throw Error('denied');},key:'w'});assert.equal(controller.status().blocked,true);assert.match(controller.status().message,/cannot be read/);assert.equal(controller.discard(),false);
});
test('first queued acknowledgment cannot clear a later write in the same owner controller',()=>{
 const backend=storage(),controller=createEditorDraftStorage({storage:backend,key:'w',source}),first=controller.retain(draft('first')),second=controller.retain(draft('second')),latest=backend.getItem('w');assert.notEqual(first.version,second.version);assert.equal(controller.clear(first.version),false);assert.equal(backend.getItem('w'),latest);assert.equal(controller.clear(second.version),true);
});
test('same-locus workspace switch invalidates old completion even before passive epoch cleanup',()=>{
 const a=editorLifetimeIdentity('workspace-a','custom:x:0:+'),b=editorLifetimeIdentity('workspace-b','custom:x:0:+');assert.equal(editorOperationCurrent(a,1,a,1),true);assert.equal(editorOperationCurrent(a,1,b,1),false);assert.equal(editorOperationCurrent(a,1,a,2),false);
 const backend=storage(),old=createEditorDraftStorage({storage:backend,key:a,source}),current=createEditorDraftStorage({storage:backend,key:b,source});old.retain(draft('old'));current.retain(draft('new'));const newer=backend.getItem(b);old.clear();assert.equal(backend.getItem(b),newer);
});
test('submission gate distinguishes explicit quota memory-only mode from changed-owner blocking',()=>{
 const backend=storage(),controller=createEditorDraftStorage({storage:backend,key:'w',source});backend.setItem=()=>{throw Error('quota');};assert.equal(editorRetentionAllowsSubmission(controller.retain(draft())),true);backend.data.set('w','foreign raw');const blocked=controller.retain(draft('next'));assert.equal(editorRetentionAllowsSubmission(blocked),false);assert.equal(blocked.draft.journal.operations[0].id,'next');assert.equal(backend.getItem('w'),'foreign raw');assert.equal(editorRetentionAllowsSubmission(null),false);
});
