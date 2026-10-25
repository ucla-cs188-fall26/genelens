import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';

function fixture(){
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'local',start:1000,source:'SIMULATED',sequence:'AACCGGTTAACC'}},workRef={current:{id:'A',owner:'actor',initial,state:applyAction(initial,load),events:[load],revision:1}},selectionIntent=createSelectionIntent(),exactSelectionScope={},issued=[],feedback=[],drafts=[],failures=[];
 const canonical=event=>{const current=workRef.current,next={...event,revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,next),revision:next.revision,events:[...current.events,next]};return next;};
 const commands=(options={})=>createWorkspaceDraftCommands({state:workRef.current.state,work:workRef.current,user:{id:'actor'},workRef,range:{start:2,end:5},editSequence:'TT',strand:'+',selectionIntent,exactSelectionScope,recoveryRetry:{current:null},readEditEvidence:()=>workRef.current,onEditFeedback:value=>feedback.push(value),onEditorDraft:value=>drafts.push(value),setNotice:()=>{},fail:reason=>failures.push(reason),action:async(type,payload,historical,navigation,id)=>{issued.push({type,payload,id});return canonical({id,userId:'actor',type,payload});},...options});
 return {workRef,selectionIntent,exactSelectionScope,issued,feedback,drafts,failures,canonical,commands};
}

for(const mode of ['replace','insert','delete'])test(`${mode}: preparation has no operation/draft publication and confirmation uses the exact immutable original payload`,async()=>{
 const f=fixture(),commands=f.commands({editSequence:'t t\n'}),original=f.workRef.current.state.sequence;const prepared=commands.prepareAdvancedEdit(mode,{isReviewCurrent:()=>true});
 assert.equal(prepared.prepared,true);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);assert.deepEqual(f.drafts,[]);assert.equal(f.workRef.current.state.sequence,original);assert.ok(Object.isFrozen(prepared.preview.payload));assert.throws(()=>{prepared.preview.payload.sequence='BAD';});
 const result=await commands.applyPreparedEdit(prepared.receipt);assert.equal(result.issued,true);assert.equal(f.issued.length,1);assert.deepEqual(f.issued[0].payload,{start:2,end:mode==='insert'?2:5,sequence:mode==='delete'?'':'tt'});assert.equal(f.workRef.current.state.sequence,original.slice(0,2)+prepared.preview.inserted+original.slice(mode==='insert'?2:5));
});

test('private receipt survives neutral factory recreation without accepting a clone or foreign caller',async()=>{
 const f=fixture(),prepared=f.commands().prepareAdvancedEdit('replace',{isReviewCurrent:()=>true});f.canonical({id:'view',userId:'actor',type:'view',payload:{center:1006,span:72}});const latest=f.commands();
 await latest.applyPreparedEdit({...prepared.receipt});await latest.applyPreparedEdit(JSON.parse(JSON.stringify(prepared.receipt)));await f.commands({user:{id:'other'}}).applyPreparedEdit(prepared.receipt);assert.deepEqual(f.issued,[]);
 const result=await latest.applyPreparedEdit(prepared.receipt);assert.equal(result.issued,true);assert.deepEqual(f.issued[0].payload,{start:2,end:5,sequence:'TT'});
});

test('review must actually remain current at confirmation, including before its first UI commit',async()=>{
 const f=fixture();let committed=false;const current=phase=>phase==='prepare'||committed,commands=f.commands(),prepared=commands.prepareAdvancedEdit('replace',{isReviewCurrent:current});assert.equal(prepared.prepared,true);
 const denied=await commands.applyPreparedEdit(prepared.receipt);assert.equal(denied.issued,false);assert.deepEqual(f.issued,[]);committed=true;await commands.applyPreparedEdit(prepared.receipt);assert.deepEqual(f.issued,[],'retired receipt does not revive when a boolean returns');
 const fresh=commands.prepareAdvancedEdit('replace',{isReviewCurrent:current});await commands.applyPreparedEdit(fresh.receipt);assert.equal(f.issued.length,1);
});

test('pending selection, same-value local intent ABA and source restore ABA deny old prepared receipts',async()=>{
 for(const kind of ['pending','local','source']){
  const f=fixture(),commands=f.commands(),prepared=commands.prepareAdvancedEdit('replace',{isReviewCurrent:()=>true}),original=structuredClone(f.workRef.current.state);
  if(kind==='pending')f.selectionIntent.beginSelection(f.exactSelectionScope,'interval-set','pending');
  if(kind==='local'){const set=f.selectionIntent.wrap(()=>{});set('changed');set('original');}
  if(kind==='source'){f.canonical({id:'edit-other',userId:'actor',type:'edit',payload:{start:0,end:1,sequence:'C'}});f.canonical({id:'restore',userId:'actor',type:'restore',payload:{state:original}});}
  const result=await f.commands().applyPreparedEdit(prepared.receipt);assert.equal(result.issued,false,kind);assert.deepEqual(f.issued,[],kind);
 }
});

test('one confirmation flight retains original ACK after target intent changes, without duplicate UUID/requests',async()=>{
 const f=fixture();let release,receipt,reentrant=false;const held=new Promise(resolve=>{release=resolve;}),commands=f.commands({onEditFeedback:value=>{f.feedback.push(value);if(receipt&&!reentrant){reentrant=true;commands.applyPreparedEdit(receipt);}},action:async(type,payload,historical,navigation,id)=>{f.issued.push({type,payload,id});await held;return f.canonical({id,userId:'actor',type,payload});}}),prepared=commands.prepareAdvancedEdit('replace',{isReviewCurrent:()=>true});receipt=prepared.receipt;
 const first=commands.applyPreparedEdit(receipt),second=commands.applyPreparedEdit(receipt);assert.ok(first===second,'held confirmation must reuse the exact same flight');assert.equal(f.issued.length,1);f.selectionIntent.invalidate();release();const result=await first;assert.equal(result.issued,true);assert.equal(f.issued.length,1);assert.equal(f.feedback.at(-1).persistence.state,'saved');await commands.applyPreparedEdit(receipt);assert.equal(f.issued.length,1);
});

test('reentrant caller predicate cannot widen current source/target authority',async()=>{
 const f=fixture();let retire=false;const current=phase=>{if(phase==='confirm'&&retire)f.selectionIntent.beginSelection(f.exactSelectionScope,'contiguous','replacement');return true;},commands=f.commands(),prepared=commands.prepareAdvancedEdit('replace',{isReviewCurrent:current});retire=true;
 const result=await commands.applyPreparedEdit(prepared.receipt);assert.equal(result.issued,false);assert.deepEqual(f.issued,[]);assert.deepEqual(f.drafts,[]);
});

test('preparation and refused uncommitted confirmation allocate no operation UUID',async()=>{
 const cryptoObject=globalThis.crypto,descriptor=Object.getOwnPropertyDescriptor(cryptoObject,'randomUUID'),original=cryptoObject.randomUUID;let allocated=0;
 Object.defineProperty(cryptoObject,'randomUUID',{configurable:true,writable:true,value:()=>{allocated++;return original.call(cryptoObject);}});
 try{
  const f=fixture(),commands=f.commands(),prepared=commands.prepareAdvancedEdit('replace',{isReviewCurrent:phase=>phase==='prepare'});assert.equal(prepared.prepared,true);assert.equal(allocated,0);await commands.applyPreparedEdit(prepared.receipt);assert.equal(allocated,0);assert.deepEqual(f.issued,[]);
  const fresh=commands.prepareAdvancedEdit('replace',{isReviewCurrent:()=>true});assert.equal(allocated,0);await commands.applyPreparedEdit(fresh.receipt);assert.equal(allocated,1);assert.equal(f.issued.length,1);
 }finally{if(descriptor)Object.defineProperty(cryptoObject,'randomUUID',descriptor);else delete cryptoObject.randomUUID;}
});
