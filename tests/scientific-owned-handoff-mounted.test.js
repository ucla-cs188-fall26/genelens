import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {ScientificDestinationProvider,useScientificDestinationContext} from '../src/scientific-destination-context.js';

async function fixture(run){
 const before=globalThis.IS_REACT_ACT_ENVIRONMENT,priorDocument=globalThis.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const listeners=new Map();globalThis.document={activeElement:null,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);}};
 const initialOwner={};let context,owner=initialOwner,request=null,open=true,root;
 function Probe(){const value=useScientificDestinationContext();useLayoutEffect(()=>{context=value;});return null;}
 try{
  const canvas={width:10,height:10};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async()=>act(async()=>root.render(React.createElement(ScientificDestinationProvider,{owner,request,open,panel:'alphafold'},React.createElement(Probe))));
  await render();
  await run({listeners,initialOwner,get context(){return context;},act,render,external:async value=>{request=value;await render();},replace:async value=>{owner=value;await render();},close:async()=>{open=false;await render();},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;if(before===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=before;}
}

test('owned provider handoff requires a current caller predicate and same-panel task; readiness remains nonconsuming',()=>fixture(async f=>{
 assert.equal(typeof f.context.requestOwned,'function','provider has no owned task handoff API');
 assert.equal(f.context.requestOwned('protein.similarity',{}),false);
 assert.equal(f.context.requestOwned('protein.similarity',{isCurrent:()=>false}),false);
 assert.equal(f.context.requestOwned('protein.similarity',{isCurrent:()=>{throw Error('retired');}}),false);
 assert.equal(f.context.requestOwned('models.train',{isCurrent:()=>true}),false);
 await f.act(async()=>assert.equal(f.context.requestOwned('protein.similarity',{isCurrent:()=>true}),true));
 const current=f.context,target={isConnected:true,calls:0,focus(){this.calls++;}};
 assert.equal(current.controller.pending(current.scope,'protein.similarity'),true);
 assert.equal(f.listeners.size,3);
 assert.equal(current.controller.focus(current.scope,'protein.similarity',target,null,{ready:false}),false);
 assert.equal(target.calls,0);assert.equal(current.controller.focus(current.scope,'protein.similarity',target,null),true);assert.equal(target.calls,1);
 assert.equal(f.listeners.size,0,'successful focus retires owned document listeners');
}));

test('old provider contexts cannot replace a newer external command or return through owner ABA/unmount',()=>fixture(async f=>{
 assert.equal(typeof f.context.requestOwned,'function','provider has no owned task handoff API');
 const first=f.context,ownerB={};
 await f.act(async()=>first.requestOwned('protein.similarity',{isCurrent:()=>true}));
 await f.external({id:'protein.predict',token:{},isCurrent:()=>true});
 assert.equal(first.requestOwned('protein.existing',{isCurrent:()=>true}),false);
 const external=f.context;assert.equal(external.controller.pending(external.scope,'protein.predict'),true);
 await f.replace(ownerB);assert.equal(external.requestOwned('protein.existing',{isCurrent:()=>true}),false);
 await f.replace(f.initialOwner);assert.equal(first.requestOwned('protein.existing',{isCurrent:()=>true}),false,'old context does not revive after owner ABA');
 await f.close();assert.equal(f.context.requestOwned('protein.existing',{isCurrent:()=>true}),false);
 const retired=f.context;await f.unmount();assert.equal(retired.requestOwned('protein.similarity',{isCurrent:()=>true}),false);
 assert.equal(f.listeners.size,0);
}));

test('reentrant duplicate handoff is rejected and external replacement supersedes an unready internal token',()=>fixture(async f=>{
 const original=f.context;let nested;
 await f.act(async()=>assert.equal(original.requestOwned('protein.similarity',{isCurrent:()=>{nested=original.requestOwned('protein.predict',{isCurrent:()=>true});return true;}}),true));
 assert.equal(nested,false);assert.equal(original.requestOwned('protein.predict',{isCurrent:()=>true}),false);
 const internal=f.context,target={isConnected:true,calls:0,focus(){this.calls++;}};
 assert.equal(internal.controller.focus(internal.scope,'protein.similarity',target,null,{ready:false}),false);
 await f.external({id:'protein.predict',token:{},isCurrent:()=>true});
 assert.equal(internal.controller.focus(internal.scope,'protein.similarity',target,null),false);
 assert.equal(target.calls,0);assert.equal(f.listeners.size,3,'only replacement listeners remain');
 assert.equal(f.context.controller.focus(f.context.scope,'protein.predict',target,null),true);
 assert.equal(target.calls,1);assert.equal(f.listeners.size,0);
}));
