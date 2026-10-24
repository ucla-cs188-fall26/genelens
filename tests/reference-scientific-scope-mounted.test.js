import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {useReferenceScientificScope} from '../src/use-reference-scientific-scope.js';

async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state=applyAction(initialState(),{type:'load',payload:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),source:'UCSC'}});
 let work={id:'work',initial:state,state,revision:0,events:[]},current=true,scope,props={owner:{},work,historyIndex:null},root;
 function View(){scope=useReferenceScientificScope({readWork:()=>work,isCurrent:()=>current,...props});return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));};
 const append=(type,payload)=>{const event={id:'receipt-'+(work.revision+1),type,payload};work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};};
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,append,get scope(){return scope;},get work(){return work;},replace:value=>{work=value;},retire:()=>{current=false;},revive:()=>{current=true;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('canonical scope preserves neutral view and scale receipts but revokes edit before React and through ABA',()=>fixture(async f=>{
 const first=f.scope;assert.equal(first.isCurrent(),true);f.append('view',{center:32});const track={id:'source',source:'UCSC',assembly:'hg38',catalogId:'signal',type:'bigWig',features:[]};f.append('track',track);await f.render({work:f.work});const admitted=f.scope;assert.notEqual(admitted,first);f.append('view',{span:24});f.append('track',{...track,features:[{start:20,end:21}],scaleLock:[-1,1]});assert.equal(admitted.isCurrent(),true);await f.render({work:f.work});assert.equal(f.scope,admitted);
 f.append('edit',{start:0,end:1,sequence:'A'});f.append('edit',{start:0,end:1,sequence:'N'});assert.equal(admitted.isCurrent(),false);await f.render({work:f.work});assert.equal(admitted.isCurrent(),false);assert.equal(f.scope.isCurrent(),true);
}));
test('session owner, malformed prefix, reentrant reader and unmount never revive a captured scope',()=>fixture(async f=>{
 const first=f.scope;f.retire();assert.equal(first.isCurrent(),false);await f.render({owner:{}});f.revive();assert.equal(first.isCurrent(),false);assert.equal(f.scope.isCurrent(),true);
 f.append('view',{center:30});const valid=f.work;f.replace({...valid,events:[]});assert.equal(f.scope.isCurrent(),false);f.replace(valid);await f.render({work:valid});const next=f.scope;await f.render({readWork:()=>{f.retire();return valid;}});assert.equal(f.scope.isCurrent(),false);assert.equal(next.isCurrent(),false);await f.unmount();assert.equal(next.isCurrent(),false);
}));
