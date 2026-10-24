import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
const module=await import('../src/use-original-records-scope.js').catch(error=>{if(error.code==='ERR_MODULE_NOT_FOUND')return {};throw error;});
test('current owned original-record inspection has an actual lifetime hook',()=>assert.equal(typeof module.useOriginalRecordsScope,'function'));
async function mounted(run){
 const track={id:'source',type:'bigWig',source:'SIMULATED',sourceVersion:'v1',features:[],scaleLock:[-2,4]};
 const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',sequence:'ACGT'.repeat(10),source:'SIMULATED',tracks:[track]}});
 const records=[{id:'foreign',source:'unknown',start:1,end:2}],selected={id:'summary',details:{aggregation:{originalFeatures:records}}},intent=createSelectionIntent();
 let work={id:'work',state,initial:state,events:[],revision:0},history=null,currentSelected=selected,outer=true,props={owner:{},work,historyIndex:null,selected,selectionIntent:intent},scope,root;
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function View(){scope=module.useOriginalRecordsScope({...props,readWork:()=>work,readHistory:()=>history,readSelected:()=>currentSelected,isCurrent:()=>outer});return null;}
 const render=async(patch={})=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));};
 const append=(type,payload)=>{const event={id:'event-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};return work;};
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get scope(){return scope;},get work(){return work;},get props(){return props;},selected,records,intent,track,render,append,replace:value=>{work=value;},select:value=>{currentSelected=value;},history:value=>{history=value;},outer:value=>{outer=value;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});}finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
const scoped=(name,run)=>test(name,{skip:typeof module.useOriginalRecordsScope!=='function'},()=>mounted(run));
scoped('unknown recorded provenance is inspectable only for literal selected and retained originals',async f=>{
 Object.defineProperty(f.records,'toJSON',{get(){throw Error('must not serialize originals');}});assert.equal(f.scope.isCurrent(f.selected,f.records),true);assert.equal(f.scope.isCurrent({...f.selected},f.records),false);assert.equal(f.scope.isCurrent(f.selected,f.records.slice()),false);
});
scoped('selection setter ABA revokes before React commit and old scopes never revive',async f=>{
 const old=f.scope,set=f.intent.wrap(value=>f.select(value));set({id:'other'});set(f.selected);assert.equal(old.isCurrent(f.selected,f.records),false);await f.render();assert.notEqual(f.scope.owner,old.owner);assert.equal(f.scope.isCurrent(f.selected,f.records),true);assert.equal(old.isCurrent(f.selected,f.records),false);
});
scoped('view and real same-source scale ACK reorder preserve scope identity',async f=>{
 const old=f.scope;f.append('view',{center:20,span:12});f.append('track',{...f.track,scaleLock:[-4,8],features:[{id:'new'}]});assert.equal(old.isCurrent(f.selected,f.records),true);await f.render({work:f.work});assert.equal(f.scope.owner,old.owner);assert.equal(f.scope.isCurrent(f.selected,f.records),true);
});
scoped('semantic source ABA and malformed prefixes revoke before render',async f=>{
 const old=f.scope;f.append('track',{...f.track,sourceVersion:'v2'});f.append('track',f.track);assert.equal(old.isCurrent(f.selected,f.records),false);await f.render({work:f.work});assert.notEqual(f.scope.owner,old.owner);assert.equal(f.scope.isCurrent(f.selected,f.records),true);const next=f.scope;f.replace({...f.work,events:[]});assert.equal(next.isCurrent(f.selected,f.records),false);
});
scoped('history/outer owner/unmount deny captured actions; harmless latest reader refresh preserves scope',async f=>{
 let old=f.scope;await f.render({isCurrent:()=>true});assert.equal(f.scope.owner,old.owner);f.outer(false);assert.equal(old.isCurrent(f.selected,f.records),false);await f.render({owner:{}});f.outer(true);assert.equal(old.isCurrent(f.selected,f.records),false);old=f.scope;f.history(0);assert.equal(old.isCurrent(f.selected,f.records),false);await f.render({historyIndex:0});old=f.scope;await f.unmount();assert.equal(old.isCurrent(f.selected,f.records),false);
});
scoped('external reader reentrant selection ABA cannot certify admission',async f=>{
 const set=f.intent.wrap(value=>f.select(value));await f.render({readSelected:()=>{set({id:'other'});set(f.selected);return f.selected;}});assert.equal(f.scope.isCurrent(f.selected,f.records),false);
});
