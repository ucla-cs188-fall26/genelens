import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,useEffect,Suspense,startTransition} from 'react';
import {createRoot} from '@react-three/fiber';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticPublisher as baselinePublisher} from './fixtures/automatic-publisher-before-clear-dedup.js';
const context={owner:'w',genome:'custom',chrom:'x',start:0,sequence:'AAAA',revision:'r',domain:'project',historyIndex:null};
const result={owner:'w',source:{...context},motifs:{hits:[]}};
const draft={...context,sequence:'TAAA',revision:'draft'};

async function mounted(factory,suspend){
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let pub,edit,shown,body=0,commits=0,blocked=suspend,release;
 const promise=new Promise(resolve=>release=resolve),current={...context},canvas={width:10,height:10},root=createRoot(canvas);
 function Child({value,edited}){if(value&&blocked)throw promise;useLayoutEffect(()=>{shown=value;});useEffect(()=>{if(edited)pub.publish(null,'pending');},[edited]);return null;}
 function App(){body++;const [value,setPresentation]=useState(null),[edited,setEdited]=useState(false);const [publisher]=useState(()=>factory({setPresentation,transition:startTransition,readContext:()=>current}));pub=publisher;
  useLayoutEffect(()=>{commits++;Object.assign(current,edited?draft:context);pub.reconcileContext();});
  edit=()=>{pub.invalidateDraft(draft);setEdited(true);};
  return React.createElement(Suspense,{fallback:null},React.createElement(Child,{value,edited}));
 }
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(App)));await act(async()=>pub.publish(result,'ready'));
  const before={body,commits};await act(async()=>edit());
  const delta={body:body-before.body,commits:commits-before.commits};
  assert.equal(shown,null);assert.equal(pub.getLatest('w'),null,'child pending publication still updates latest');
  blocked=false;await act(async()=>release());assert.equal(shown,null,'suspended old ready cannot return');
  const next={...result,source:{...draft}};await act(async()=>pub.publish(next,'ready'));assert.equal(shown,next,'nonnull after clear is not suppressed');
  return delta;
 }finally{await act(async()=>root.unmount());}
}
test('production literal-clear dedup reduces App-like bodies against retained baseline, including Suspense',async()=>{
 for(const suspended of [false,true]){
  const before=await mounted(baselinePublisher,suspended),after=await mounted(createAutomaticPublisher,suspended);
  assert.equal(after.commits,before.commits);assert.ok(after.body<before.body,JSON.stringify({suspended,before,after}));
  console.log(JSON.stringify({clearDedup:suspended?'suspended':'ready',before,after}));
 }
});

test('delayed scheduler, rejected ready and conditional reconcile preserve original semantics',()=>{
 for(const factory of [baselinePublisher,createAutomaticPublisher]){
  let current={...context},shown=null;const callbacks=[];
  const pub=factory({readContext:()=>current,transition:fn=>callbacks.push(fn),setPresentation:update=>{shown=typeof update==='function'?update(shown):update;}});
  pub.publish(result,'ready');pub.invalidateDraft(draft);callbacks.shift()();assert.equal(shown,null);
  current={...draft};const next={...result,source:{...draft}};pub.publish(next,'ready');
  pub.invalidateDraft({...draft,sequence:'GGGG',revision:'d2'});callbacks.shift()();assert.equal(shown,null,'accepted ready resets clear guard before delayed scheduler');
  assert.equal(pub.getLatest('w'),next);assert.equal(pub.getActive('w'),next,'invalidate keeps historical/committed context semantics');
  pub.publish({...next,owner:'foreign'},'ready');pub.publish(null,'pending');assert.equal(pub.getLatest('w'),null);assert.equal(shown,null);
 }
 // A conditional reconcile isn't proof of a literal clear: compatible prior
 // presentation must survive even while latest references a different source.
 let current={...context},shown=result,calls=0;const queue=[];
 const pub=createAutomaticPublisher({readContext:()=>current,transition:fn=>queue.push(fn),setPresentation:fn=>{calls++;shown=typeof fn==='function'?fn(shown):fn;}});
 pub.publish(result,'ready');current={...draft};const compatible={...result,source:{...draft}};shown=compatible;
 pub.reconcileContext();assert.equal(shown,compatible);assert.equal(calls,1);
 pub.publish(null,'pending');assert.equal(shown,null);assert.equal(calls,2,'conditional updater must not suppress required null');
 queue.shift()();assert.equal(shown,null);
});

test('rejected ready leaves literal-clear proof intact; accepted ready resets it before scheduler',()=>{
 let calls=0;const scheduled=[];
 const pub=createAutomaticPublisher({readContext:()=>context,setPresentation:()=>calls++,transition:fn=>scheduled.push(fn)});
 pub.invalidateDraft(draft);assert.equal(calls,1);
 pub.publish({...result,owner:'foreign'},'ready');pub.publish(null,'pending');assert.equal(calls,1);assert.equal(scheduled.length,0);
 pub.publish(result,'ready');assert.equal(scheduled.length,1);
 pub.invalidateDraft(draft);assert.equal(calls,2,'accepted but not yet scheduled presentation requires a fresh literal clear');
 assert.equal(pub.getLatest('w'),result);
});
