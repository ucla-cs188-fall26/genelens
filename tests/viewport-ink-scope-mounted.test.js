import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {useViewportInkScope} from '../src/use-viewport-ink-scope.js';

async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'ink',start:1000,sequence:'A'.repeat(100)}});
 state=applyAction(state,{id:'original',userId:'reader',type:'freeformAnnotation',payload:{label:'Recorded mark',color:'#aabbcc',points:[[0,0],[1,1]],anchor:{genome:'custom',chrom:'ink',sceneLevel:'sequence',center:1050,span:96}}});
 let work={id:'ink-work',initial:state,state,revision:0,events:[]},allowed=true,scope,props={owner:{},work,historyIndex:null,annotations:state.freeformAnnotations},root;
 function View(){scope=useViewportInkScope({readWork:()=>work,isCurrent:()=>allowed,...props});return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));};
 const append=(type,payload)=>{const event={id:'event-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};};
 const capture=()=>({records:props.annotations,record:props.annotations[0],index:0});
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,append,capture,get scope(){return scope;},get work(){return work;},replace:value=>{work=value;},allow:value=>{allowed=value;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual canonical view ACK clones preserve inspection; ink remove and re-add retire before React',()=>fixture(async f=>{
 const original=f.scope,occurrence=f.capture();assert.equal(original.isCurrent(occurrence),true);
 f.append('view',{center:1051});f.replace(structuredClone(f.work));assert.notEqual(f.work.state.freeformAnnotations,occurrence.records);assert.equal(original.isCurrent(occurrence),true);
 await f.render({work:f.work,annotations:f.work.state.freeformAnnotations});assert.equal(f.scope,original);
 f.append('removeFreeformAnnotation',{id:'original'});f.append('freeformAnnotation',{label:'Recorded mark',color:'#aabbcc',points:[[0,0],[1,1]],anchor:{genome:'custom',chrom:'ink',sceneLevel:'sequence',center:1050,span:96}});
 assert.equal(original.isCurrent(occurrence),false);await f.render({work:f.work,annotations:f.work.state.freeformAnnotations});assert.notEqual(f.scope,original);assert.equal(f.scope.isCurrent(f.capture()),true);
}));

test('unknown snapshot replacement, malformed prefixes and source ABA cannot authorize old ink',()=>fixture(async f=>{
 let scope=f.scope,occurrence=f.capture(),valid=f.work;
 f.replace({...valid,state:{...valid.state,freeformAnnotations:structuredClone(valid.state.freeformAnnotations)}});assert.equal(scope.isCurrent(occurrence),false);
 await f.render({work:f.work,annotations:f.work.state.freeformAnnotations});assert.equal(scope.isCurrent(occurrence),false);scope=f.scope;occurrence=f.capture();
 f.append('edit',{start:0,end:1,sequence:'T'});f.append('edit',{start:0,end:1,sequence:'A'});assert.equal(scope.isCurrent(occurrence),false);
 await f.render({work:f.work,annotations:f.work.state.freeformAnnotations});scope=f.scope;occurrence=f.capture();valid=f.work;f.replace({...valid,events:[]});assert.equal(scope.isCurrent(occurrence),false);
}));

test('history reads use captured historical occurrence and owner, not a live replacement',()=>fixture(async f=>{
 const records=f.work.state.freeformAnnotations;await f.render({historyIndex:0});const history=f.scope,occurrence=f.capture();assert.equal(history.isCurrent(occurrence),true);
 f.append('view',{span:72});await f.render({work:f.work,annotations:records});assert.equal(f.scope,history);assert.equal(history.isCurrent(occurrence),true);
 await f.render({owner:{}});assert.equal(history.isCurrent(occurrence),false);f.allow(false);assert.equal(f.scope.isCurrent(occurrence),false);
}));

test('scope rechecks authority, canonical pointer and unmount after callbacks',()=>fixture(async f=>{
 const first=f.scope,occurrence=f.capture();let calls=0;
 await f.render({isCurrent:()=>{if(++calls===2)f.append('view',{center:1052});return true;}});
 assert.equal(first.isCurrent(occurrence),false,'final authority callback cannot silently replace the checked canonical snapshot');
 await f.render({work:f.work,isCurrent:()=>true});const active=f.scope;assert.equal(active.isCurrent(occurrence),true);await f.unmount();assert.equal(active.isCurrent(occurrence),false);
}));
