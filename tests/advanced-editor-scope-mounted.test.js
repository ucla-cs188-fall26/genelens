import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction,replay} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

async function fixture(run){
 const {useAdvancedEditScope}=await import('../src/use-advanced-edit-scope.js');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const verified=createVerifiedToolActor('actor'),initial=initialState(),load={id:'load',type:'load',userId:'actor',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence:'AACCGGTT'}},head={id:'workspace',initial,state:applyAction(initial,load),revision:1,events:[load]},selectionIntent=createSelectionIntent(),session={},baseOwner={};
 let work=head,historyIndex=null,documentState=null,value,props={},readHook=null,root;const writes=[];
 const read=()=>{readHook?.();return {work,documentState:documentState??work.state,actorId:props.actorId??'actor',authSession:props.authSession??session,generation:3,historyIndex,verified:true,canRead:props.canRead!==false};};
 function Parent(){const [open,writeOpen]=useState(true);value=useAdvancedEditScope({owner:baseOwner,work,documentState:documentState??work.state,actorId:'actor',authSession:session,generation:3,historyIndex,selectionIntent,open,writeOpen:next=>{writes.push(next);writeOpen(next);},readCurrent:read,...props});return null;}
 async function render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Parent)));}
 function canonical(event){const next={...event,revision:work.revision+1};work={...work,state:applyAction(work.state,next),events:[...work.events,next],revision:next.revision};}
 try{root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get value(){return value;},render,writes,selectionIntent,canonical,get work(){return work;},get original(){return head;},setHistory:index=>{historyIndex=index;documentState=replay(work.initial,work.events,index);},verified,session,setReadHook:callback=>readHook=callback});}
 finally{if(root)await act(async()=>root.unmount());verified.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual parent opening/source scope preserves original current review through neutral view ACK',()=>fixture(async f=>{
 const old=f.value.scope,sourceIdentity=f.value.sourceIdentity;assert.ok(sourceIdentity);assert.equal(old.isCurrent(old.owner),true);f.canonical({id:'view',type:'view',payload:{center:1004,span:72}});await f.render();assert.equal(f.value.scope.owner,old.owner);assert.equal(f.value.sourceIdentity,sourceIdentity);assert.equal(old.isCurrent(old.owner),true);
}));
test('presentation owner replacement retires READ callbacks without changing raw physical source identity',()=>fixture(async f=>{
 const physical=f.value.sourceIdentity,read=f.value.sourceScope,review=f.value.scope;await f.render({owner:{}});assert.equal(f.value.sourceIdentity,physical);assert.equal(read.isCurrent(read.owner),false);assert.equal(review.isCurrent(review.owner),false);assert.equal(f.value.sourceScope.isCurrent(f.value.sourceScope.owner),true);
}));
test('actual parent setOpen invalidates close/open and functional toggle ABA before React even with final same boolean',()=>fixture(async f=>{
 let old=f.value.scope;await act(async()=>{f.value.setOpen(false);f.value.setOpen(true);assert.equal(old.isCurrent(old.owner),false);});assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);assert.notEqual(f.value.scope.owner,old.owner);
 old=f.value.scope;await act(async()=>{f.value.setOpen(value=>!value);f.value.setOpen(value=>!value);assert.equal(old.isCurrent(old.owner),false);});assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);assert.equal(f.writes.length,4);assert.equal(typeof f.writes[2],'function');
}));
test('actual selection target ABA and source restore ABA cannot revive old scope; fresh committed source works',()=>fixture(async f=>{
 let old=f.value.scope;const setter=f.selectionIntent.wrap(()=>{});setter({start:1,end:2});setter({start:2,end:5});assert.equal(old.isCurrent(old.owner),false);await f.render();assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);assert.notEqual(f.value.scope.owner,old.owner);
 old=f.value.scope;f.canonical({id:'edit',type:'edit',payload:{start:0,end:1,sequence:'T'}});f.canonical({id:'restore',type:'restore',payload:{state:f.original.state}});assert.equal(f.work.state.sequence,f.original.state.sequence);assert.equal(old.isCurrent(old.owner),false);await f.render();assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);assert.notEqual(f.value.scope.owner,old.owner);
}));
test('actual strict actor revocation and parent reentrant task retirement refuse without borrowing a newer grant',()=>fixture(async f=>{
 const old=f.value.scope;await act(async()=>f.verified.activate(null));assert.equal(old.isCurrent(old.owner),false);await act(async()=>f.verified.activate('actor'));assert.equal(old.isCurrent(old.owner),false);assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);
 const current=f.value.scope;let once=true;f.setReadHook(()=>{if(once){once=false;f.value.retire();}});assert.equal(current.isCurrent(current.owner),false);await f.render();assert.notEqual(f.value.scope.owner,current.owner);
}));
test('historical readonly local scope verifies selected prefix rather than incorrectly requiring current head DNA',()=>fixture(async f=>{
 f.canonical({id:'new-edit',type:'edit',payload:{start:0,end:1,sequence:'T'}});f.setHistory(1);await f.render();assert.equal(f.value.scope.isCurrent(f.value.scope.owner),true);const old=f.value.scope;f.canonical({id:'later-view',type:'view',payload:{center:1004}});await f.render();assert.equal(f.value.scope.owner,old.owner);assert.equal(old.isCurrent(old.owner),true);
}));
test('parent read refusal and unmount retire literal scope without scientific mutation',async()=>{
 let old;await fixture(async f=>{old=f.value.scope;await f.render({canRead:false});assert.equal(old.isCurrent(old.owner),false);assert.equal(f.writes.length,0);});assert.equal(old.isCurrent(old.owner),false);
});

test('separate source READ scope survives a target-only write but never source or opening retirement',()=>fixture(async f=>{
 const source=f.value.sourceScope,target=f.value.scope,sourceIdentity=f.value.sourceIdentity;assert.ok(source);assert.equal(source.isCurrent(source.owner),true);
 f.selectionIntent.wrap(()=>{})({start:3,end:5});assert.equal(target.isCurrent(target.owner),false);assert.equal(source.isCurrent(source.owner),true,'READ source is not an old target permission');await f.render();assert.equal(f.value.sourceScope.owner,source.owner);
 await act(async()=>f.value.retire());assert.equal(source.isCurrent(source.owner),false);assert.equal(f.value.sourceScope.isCurrent(f.value.sourceScope.owner),true);assert.equal(f.value.sourceIdentity,sourceIdentity,'opening retirement does not erase raw source buffer identity');
 const next=f.value.sourceScope;f.canonical({id:'source-edit',type:'edit',payload:{start:0,end:1,sequence:'T'}});assert.equal(next.isCurrent(next.owner),false);await f.render();assert.equal(f.value.sourceScope.isCurrent(f.value.sourceScope.owner),true);assert.equal(next.isCurrent(next.owner),false);assert.notEqual(f.value.sourceIdentity,sourceIdentity);
}));
