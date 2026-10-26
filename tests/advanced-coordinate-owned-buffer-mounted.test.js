import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {initialState,applyAction} from '../shared/model.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';

async function fixture(run){
 const {useAdvancedCoordinateDraft}=await import('../src/use-advanced-coordinate-draft.js');
 const {useAdvancedEditScope}=await import('../src/use-advanced-edit-scope.js');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('numeric-owner'),selectionIntent=createSelectionIntent(),owner={},session={},initial=initialState(),load={id:'load',type:'load',revision:1,payload:{genome:'custom',chrom:'local',start:0,sequence:'AACCGGTATA'}},work={id:'raw-coordinate-buffer',initial,state:applyAction(initial,load),revision:1,events:[load]};let actualActorId='numeric-owner',value,root,opening,notify=null,held=false,heldWrite=null,live=true,writes=[],intents=0,setRange;
 function Parent(){const [range,writeRange]=useState({start:1,end:5}),[open,writeOpen]=useState(true);setRange=selectionIntent.wrap(writeRange);opening=useAdvancedEditScope({owner,work,actorId:actualActorId,authSession:session,generation:1,historyIndex:null,selectionIntent,open,writeOpen,readCurrent:()=>({work,actorId:actualActorId,authSession:session,generation:1,historyIndex:null,verified:true,canRead:live})});value=useAdvancedCoordinateDraft({workspaceId:work.id,sourceKey:'source-A',actorId:actualActorId,range,length:10,selectionIntent,scope:opening.scope,sourceScope:opening.sourceScope,sourceIdentity:opening.sourceIdentity,onDraftIntent:()=>{intents++;notify?.();},onCommitRange:next=>{writes.push(next);if(held)heldWrite=()=>writeRange(next);else writeRange(next);}});return null;}
 const render=async()=>act(async()=>root.render(React.createElement(Parent)));
 try{root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get value(){return value;},get writes(){return writes;},get intents(){return intents;},render,actor,selectionIntent,setActorProp:value=>{actualActorId=value;},hold:()=>{held=true;},release:()=>{const callback=heldWrite;heldWrite=null;callback?.();},notify:fn=>{notify=fn;},writeRaw:raw=>workspaceFieldStore.set(workspaceFieldStore.acquire(work.id,'advanced-coordinate-ui:source-A','input',null),raw),external:next=>setRange(next),close:()=>opening.setOpen(false),reopen:()=>opening.setOpen(true),retire:()=>{live=false;}});}
 finally{if(root)await act(async()=>root.unmount());actor.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual parent buffer keeps partial text without range writes; valid explicit paired commit carries unrelated partial field',()=>fixture(async f=>{
 await act(async()=>f.value.change('start','-'));assert.equal(f.value.start,'-');assert.deepEqual(f.writes,[]);assert.equal(f.value.commit(),false);
 await act(async()=>{f.value.change('start','7');f.value.change('end','-');});
 await act(async()=>assert.equal(f.value.commit('insert'),true));assert.deepEqual(f.writes,[{start:7,end:7}]);assert.equal(f.value.end,'-','Insert preserves unused End raw text');
}));
test('same-turn dirty intent retires old review before React; neutral render and close do not discard raw buffer',()=>fixture(async f=>{
 const old=f.value.reviewScope;await act(async()=>{f.value.change('end','2e');assert.equal(old.isCurrent(old.owner),false);});assert.equal(f.value.end,'2e');await f.render();assert.equal(f.value.end,'2e');
 const callback=f.value.change;await act(async()=>{f.close();assert.equal(callback('start','9'),false);f.reopen();});assert.equal(f.value.end,'2e');assert.equal(callback('start','9'),false,'old opening never revives');
}));
test('external range ABA cannot adopt old raw draft, and actor revocation rejects literal buffer callbacks',()=>fixture(async f=>{
 await act(async()=>f.value.change('start','-'));const old=f.value.change,oldReview=f.value.reviewScope;
 await act(async()=>{f.external({start:2,end:6});f.external({start:1,end:5});assert.equal(f.value.commit(),false);});assert.equal(f.value.start,'1');assert.notEqual(f.value.reviewScope.owner,oldReview.owner,'fresh target intent must retire child review even with equal final numeric range');
 await act(async()=>f.actor.activate(null));assert.equal(old('start','8'),false);assert.deepEqual(f.writes,[]);
}));
test('reentrant raw notification cannot overwrite a newer field write or borrow returned actor authority',()=>fixture(async f=>{
 f.notify(()=>f.writeRaw({start:'4',end:'8'}));await act(async()=>assert.equal(f.value.change('start','-'),false));assert.equal(f.value.start,'4');assert.equal(f.value.end,'8');assert.deepEqual(f.writes,[]);
 f.notify(()=>{f.actor.activate(null);f.actor.activate('numeric-owner');});await act(async()=>assert.equal(f.value.change('end','2'),false));assert.deepEqual(f.writes,[]);
}));
test('retired actor props cannot seed raw coordinates into the newly verified actor namespace before parent replacement',()=>fixture(async f=>{
 await act(async()=>f.actor.activate('numeric-replacement'));
 const sentinel={unseeded:true},entry=workspaceFieldStore.acquire('raw-coordinate-buffer','advanced-coordinate-ui:source-A','input',sentinel);
 assert.deepEqual(workspaceFieldStore.value(entry),sentinel,'A props must never acquire/write B draft entry');assert.equal(f.value.change('start','9'),false);assert.deepEqual(f.writes,[]);
}));
test('absent actor props never use actorAvailable undefined wildcard to seed a verified account draft',()=>fixture(async f=>{
 await act(async()=>{f.setActorProp(undefined);f.actor.activate('numeric-no-prop');});
 const sentinel={unseeded:true},entry=workspaceFieldStore.acquire('raw-coordinate-buffer','advanced-coordinate-ui:source-A','input',sentinel);assert.deepEqual(workspaceFieldStore.value(entry),sentinel);assert.equal(f.value.change('start','9'),false);
}));
test('actual raw field store ABA retires old review even when final raw text is exactly restored before React',()=>fixture(async f=>{
 await act(async()=>{f.value.change('start','1');f.value.change('end','5');});const old=f.value.reviewScope;
 await act(async()=>{f.writeRaw({start:'3',end:'8'});f.writeRaw({start:'1',end:'5'});assert.equal(old.isCurrent(old.owner),false);});assert.notEqual(f.value.reviewScope.owner,old.owner);assert.equal(f.value.start,'1');assert.deepEqual(f.writes,[]);
}));
test('one explicit review waits for exact own range echo and invokes current preparation once without a second gesture',()=>fixture(async f=>{
 await act(async()=>{f.value.change('start','2');f.value.change('end','8');});f.hold();let ticket;await act(async()=>{ticket=f.value.requestReview('replace');});assert.ok(ticket);const prepared=[];
 assert.equal(f.value.consumeReview(ticket,mode=>prepared.push(mode)),false,'setter entry alone is not committed echo');assert.deepEqual(prepared,[]);
 await act(async()=>f.release());assert.equal(f.value.consumeReview(ticket,mode=>prepared.push(mode)),true);assert.deepEqual(prepared,['replace']);assert.equal(f.value.consumeReview(ticket,mode=>prepared.push(mode)),false);assert.deepEqual(f.writes,[{start:2,end:8}]);
}));
test('explicit Insert carries unused invalid End; external target ABA and IME intent retire held review before echo',()=>fixture(async f=>{
 await act(async()=>{f.value.change('start','7');f.value.change('end','-');});let ticket;await act(async()=>{ticket=f.value.requestReview('insert');});const prepared=[];assert.equal(f.value.consumeReview(ticket,mode=>prepared.push(mode)),true);assert.equal(f.value.end,'-');assert.deepEqual(prepared,['insert']);
 await act(async()=>f.value.change('start','6'));f.hold();await act(async()=>{ticket=f.value.requestReview('insert');});await act(async()=>{f.external({start:1,end:2});f.external({start:6,end:6});f.release();});assert.equal(f.value.consumeReview(ticket,()=>assert.fail('external ABA borrowed own echo')),false);
 await act(async()=>f.value.change('start','4'));await act(async()=>{ticket=f.value.requestReview('insert');f.value.retireReview();});await act(async()=>f.release());assert.equal(f.value.consumeReview(ticket,()=>assert.fail('IME retired request resumed')),false);
}));
test('consumed preparation cannot report an owned continuation after reentrant external target change',()=>fixture(async f=>{
 await act(async()=>{f.value.change('start','1');f.value.change('end','5');});let ticket;await act(async()=>{ticket=f.value.requestReview('replace');});let prepares=0;
 await act(async()=>assert.equal(f.value.consumeReview(ticket,()=>{prepares++;f.external({start:2,end:6});}),false));assert.equal(prepares,1);assert.equal(f.value.consumeReview(ticket,()=>assert.fail('consumed request repeated')),false);assert.deepEqual(f.writes,[],'preparation itself never queues a mutation');
}));
test('form input during held own numeric echo preserves raw text but never resumes the old preparation request',()=>fixture(async f=>{
 await act(async()=>{f.value.change('start','7');f.value.change('end','-');});f.hold();let ticket;await act(async()=>{ticket=f.value.requestReview('insert');});assert.ok(ticket);
 f.selectionIntent.wrapForm(()=>{})('GG');await f.render();assert.equal(f.value.start,'7');assert.equal(f.value.end,'-');await act(async()=>f.release());assert.equal(f.value.consumeReview(ticket,()=>assert.fail('changed replacement resumed old request')),false);assert.deepEqual(f.writes,[{start:7,end:7}]);
 let fresh;await act(async()=>{fresh=f.value.requestReview('insert');});const prepared=[];assert.equal(f.value.consumeReview(fresh,mode=>prepared.push(mode)),true);assert.deepEqual(prepared,['insert']);assert.deepEqual(f.writes,[{start:7,end:7}]);
}));
