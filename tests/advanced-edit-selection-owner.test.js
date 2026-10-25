import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState} from '../shared/model.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {createSelectionIntent} from '../shared/selection-intent.js';

function fixture(){
 const initial=initialState(),load={id:'load-A',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),original={id:'A',owner:'actor',roles:{actor:'owner'},initial,state,revision:1,events:[load]},workRef={current:original},issued=[],notices=[],failures=[];
 function canonical(event){const current=workRef.current,next={...event,revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};return next;}
 const action=async(type,payload,allowHistorical,navigationGeneration,operationId)=>{issued.push({type,payload});return canonical({id:operationId,userId:'actor',type,payload});};
 assert.equal(state.start,1000);assert.equal(state.sequence.length,12);
 const intent=createSelectionIntent(),scope={};
 const commands=(options={})=>createWorkspaceDraftCommands({state:workRef.current.state,work:workRef.current,user:{id:'actor'},workRef,recoveryRetry:{current:null},range:{start:0,end:1},editSequence:'T',strand:'+',readEditEvidence:identity=>identity.workspaceId==='A'&&identity.userId==='actor'?workRef.current:null,action,setNotice:message=>notices.push(message),fail:message=>failures.push(message),...options});
 const disjoint=()=>canonical({id:'disjoint-A',userId:'actor',type:'selection',payload:{kind:'interval-set',intervals:[{start:2,end:4},{start:7,end:9}],strand:'+',name:'Explicit disjoint target'}});
 return {workRef,issued,notices,failures,commands,disjoint,canonical,intent,scope,scoped:options=>commands({selectionIntent:intent,exactSelectionScope:scope,...options})};
}

test('current contiguous advanced producer retains its original exact edit payload and canonical effect',async()=>{
 const f=fixture();await f.commands().applyEdit('replace');assert.deepEqual(f.issued,[{type:'edit',payload:{start:0,end:1,sequence:'T'}}]);assert.equal(f.workRef.current.state.sequence,'TACCGGTTAACC');assert.deepEqual(f.failures,[]);
});
test('fresh advanced producer refuses a canonical disjoint target with the existing explanation',async()=>{
 const f=fixture();f.disjoint();await f.commands().applyEdit('replace');assert.deepEqual(f.issued,[]);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');assert.deepEqual(f.failures,['Choose one contiguous interval before editing DNA.']);
});
test('retained advanced Apply cannot edit an old contiguous range after a canonical disjoint target',async()=>{
 const f=fixture(),old=f.commands();f.disjoint();assert.equal(f.workRef.current.state.selection.kind,'interval-set');assert.equal(f.workRef.current.revision,2);
 await old.applyEdit('replace');assert.deepEqual({issued:f.issued,DNA:f.workRef.current.state.sequence},{issued:[],DNA:'AACCGGTTAACC'},'original advanced callback must recheck the actual selected target before issue');
});

test('pending and unconfirmed shared selections deny both retained and rerendered advanced callbacks',async()=>{
 for(const phase of ['pending','unconfirmed']){
  const f=fixture(),old=f.scoped(),ticket=f.intent.beginSelection(f.scope,'interval-set','selection-pending');assert.ok(ticket);if(phase==='unconfirmed')f.intent.settleSelection(ticket,'unconfirmed');
  await old.applyEdit('replace');await f.scoped().applyEdit('replace');assert.deepEqual(f.issued,[],phase);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');assert.equal(f.failures.length,2);
 }
});
test('local preview intent retires old advanced target without preventing an explicit fresh target',async()=>{
 const f=fixture(),old=f.scoped();let range={start:0,end:1};f.intent.wrap(next=>{range=next;})({start:2,end:4});
 await old.applyEdit('replace');assert.deepEqual(f.issued,[]);await f.scoped({range}).applyEdit('replace');assert.deepEqual(f.issued,[{type:'edit',payload:{start:2,end:4,sequence:'T'}}]);
});
test('source event ABA cannot revive a retained advanced target; a neutral view ACK remains current',async()=>{
 const f=fixture(),old=f.scoped(),original=structuredClone(f.workRef.current.state);
 f.canonical({id:'other-edit',userId:'actor',type:'edit',payload:{start:0,end:1,sequence:'C'}});f.canonical({id:'restore-original',userId:'actor',type:'restore',payload:{state:original}});assert.equal(f.workRef.current.state.sequence,original.sequence);
 await old.applyEdit('replace');assert.deepEqual(f.issued,[],'matching returned DNA is not original source authority');await f.scoped().applyEdit('replace');assert.equal(f.issued.length,1);
 const neutral=fixture(),current=neutral.scoped();neutral.canonical({id:'view-ack',userId:'actor',type:'view',payload:{center:1006,span:72}});await current.applyEdit('replace');assert.deepEqual(neutral.issued,[{type:'edit',payload:{start:0,end:1,sequence:'T'}}]);
});
test('reentrant evidence or feedback callbacks cannot grant a changed advanced target',async()=>{
 for(const boundary of ['evidence','feedback']){
  const f=fixture();let draftCalls=0,changed=false;
  const change=()=>{if(!changed){changed=true;f.intent.beginSelection(f.scope,'contiguous','reentrant-selection');}};
  const commands=f.scoped({readEditEvidence:()=>{if(boundary==='evidence')change();return f.workRef.current;},onEditFeedback:()=>{if(boundary==='feedback')change();},onEditorDraft:()=>draftCalls++});
  await commands.applyEdit('replace');assert.deepEqual(f.issued,[],boundary);assert.equal(draftCalls,0,boundary);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');
 }
});
test('partially connected target metadata fails closed rather than adopting a fresh capture',async()=>{
 const f=fixture();await f.commands({selectionIntent:f.intent}).applyEdit('replace');await f.commands({exactSelectionScope:f.scope}).applyEdit('replace');assert.deepEqual(f.issued,[]);assert.equal(f.failures.length,2);
});

test('actual existing evidence reader is rechecked after callback retirement before publishing a draft or issuing',async()=>{
 const f=fixture();let editable=true,drafts=0;
 const commands=f.scoped({readEditEvidence:()=>editable?f.workRef.current:null,onEditFeedback:()=>{editable=false;},onEditorDraft:()=>drafts++});
 await commands.applyEdit('replace');assert.deepEqual(f.issued,[]);assert.equal(drafts,0);assert.equal(f.workRef.current.state.sequence,'AACCGGTTAACC');
});
test('generic explicit editDNA targets retain their original independent pending-selection contract',async()=>{
 const f=fixture(),commands=f.scoped(),sequence=f.workRef.current.state.sequence;f.intent.beginSelection(f.scope,'contiguous','selection-pending');
 await commands.editDNA({start:4,end:5,sequence:'A'},{expectedSequence:sequence,operationId:'explicit-task'});assert.deepEqual(f.issued,[{type:'edit',payload:{start:4,end:5,sequence:'A'}}]);
});
