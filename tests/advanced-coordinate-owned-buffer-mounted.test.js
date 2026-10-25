import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

async function fixture(run){
 const {useAdvancedCoordinateDraft}=await import('../src/use-advanced-coordinate-draft.js');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('numeric-owner'),selectionIntent=createSelectionIntent(),sourceOwner={},targetOwner={};let value,root,open=true,live=true,writes=[],intents=0,setRange;
 const sourceScope={owner:sourceOwner,isCurrent:owner=>owner===sourceOwner&&live&&open};
 function Parent(){const [range,writeRange]=useState({start:1,end:5});setRange=selectionIntent.wrap(writeRange);value=useAdvancedCoordinateDraft({workspaceId:'raw-coordinate-buffer',sourceKey:'source-A',actorId:'numeric-owner',range,length:10,selectionIntent,scope:{owner:targetOwner,isCurrent:owner=>owner===targetOwner&&live&&open},sourceScope,onDraftIntent:()=>{intents++;},onCommitRange:next=>{writes.push(next);writeRange(next);}});return null;}
 const render=async()=>act(async()=>root.render(React.createElement(Parent)));
 try{root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get value(){return value;},get writes(){return writes;},get intents(){return intents;},render,actor,selectionIntent,external:next=>setRange(next),close:()=>{open=false;},reopen:()=>{open=true;},retire:()=>{live=false;}});}
 finally{if(root)await act(async()=>root.unmount());actor.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual parent buffer keeps partial text without range writes; valid explicit paired commit carries unrelated partial field',()=>fixture(async f=>{
 await act(async()=>f.value.change('start','-'));assert.equal(f.value.start,'-');assert.deepEqual(f.writes,[]);assert.equal(f.value.commit(),false);
 await act(async()=>{f.value.change('start','7');f.value.change('end','-');});
 await act(async()=>assert.equal(f.value.commit('insert'),true));assert.deepEqual(f.writes,[{start:7,end:7}]);assert.equal(f.value.end,'-','Insert preserves unused End raw text');
}));
test('same-turn dirty intent retires old review before React; neutral render and close do not discard raw buffer',()=>fixture(async f=>{
 const old=f.value.reviewScope;await act(async()=>{f.value.change('end','2e');assert.equal(old.isCurrent(old.owner),false);});assert.equal(f.value.end,'2e');await f.render();assert.equal(f.value.end,'2e');
 const callback=f.value.change;f.close();assert.equal(callback('start','9'),false);f.reopen();await f.render();assert.equal(f.value.end,'2e');
}));
test('external range ABA cannot adopt old raw draft, and actor revocation rejects literal buffer callbacks',()=>fixture(async f=>{
 await act(async()=>f.value.change('start','-'));const old=f.value.change;
 await act(async()=>{f.external({start:2,end:6});f.external({start:1,end:5});assert.equal(f.value.commit(),false);});assert.equal(f.value.start,'1');
 await act(async()=>f.actor.activate(null));assert.equal(old('start','8'),false);assert.deepEqual(f.writes,[]);
}));
