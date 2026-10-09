import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,startTransition,Suspense} from 'react';
import {createRoot} from '@react-three/fiber';
import {retainExactSelectionState} from '../shared/selection-state.js';
import {createSelectionIntent as createSelectionIntentProof} from '../shared/selection-intent.js';

// Proof-only App-shaped state queue: actual installed React/Fiber renderer,
// not a mounted production editor or DOM event-order/latency certification.
async function fixture(run,guarded=false){
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),api={bodies:0,commits:0,context:{owner:'A',source:'custom:x',revision:'r1',sequence:'ACGT',history:null}},intent=createSelectionIntentProof();
 const plain=r=>({name:'Selected sequence',kind:'Selection',start:r.start,end:r.end});
 function AppLike(){
  api.bodies++;
  const [range,rawRange]=useState({start:0,end:1}),[selected,rawSelected]=useState(plain({start:0,end:1})),[text,rawText]=useState('A');
  const [setRange]=useState(()=>intent.wrap(rawRange)),[setSelected]=useState(()=>intent.wrap(rawSelected)),[setText]=useState(()=>intent.wrap(rawText));
  const [blocked,setBlocked]=useState(false);
  api.publish=r=>{const apply=()=>{setRange(previous=>retainExactSelectionState(previous,r));setText('ACGT'.slice(r.start,r.end));setSelected(previous=>retainExactSelectionState(previous,plain(r)));};return guarded?intent.submit(r,api.context,apply):apply();};
  api.setText=setText;
  api.external=(r,feature)=>{setRange(r);setSelected(feature);};api.setBlocked=setBlocked;
  useLayoutEffect(()=>{api.commits++;api.current={range,selected,text};});
  return React.createElement(Suspense,{fallback:null},React.createElement(Pending,{blocked}));
 }
 const never=new Promise(()=>{});function Pending({blocked}){if(blocked)throw never;return null;}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(AppLike)));await run(api,plain);}
 finally{await act(async()=>root.unmount());}
}
test('App-shaped duplicate selection after changed input causes an extra render attempt without commit',async()=>fixture(async api=>{
 await act(async()=>api.publish({start:1,end:1}));
 const before={bodies:api.bodies,commits:api.commits};
 await act(async()=>api.publish({start:1,end:1}));
 assert.equal(api.bodies-before.bodies,1);assert.equal(api.commits-before.commits,0);
}));
test('generation proof eliminates only repeated native submission with no intervening setter',async()=>fixture(async api=>{
 await act(async()=>api.publish({start:1,end:1}));const before={bodies:api.bodies,commits:api.commits};
 let submitted;await act(async()=>{submitted=api.publish({start:1,end:1});});
 assert.equal(submitted,false);assert.equal(api.bodies,before.bodies);assert.equal(api.commits,before.commits);
},true));
test('generation proof preserves queued, rich same-coordinate, text-only, and suspended external intent',async()=>fixture(async(api,plain)=>{
 const r={start:1,end:1};await act(async()=>api.publish(r));
 await act(async()=>{api.external({start:2,end:3},{name:'Gene',kind:'gene',start:2,end:3});assert.equal(api.publish(r),true);});
 assert.deepEqual(api.current.range,r);assert.deepEqual(api.current.selected,plain(r));
 await act(async()=>{api.external(r,{name:'Gene',kind:'gene',start:1,end:1});assert.equal(api.publish(r),true);});assert.deepEqual(api.current.selected,plain(r));
 await act(async()=>{api.setText(previous=>previous);assert.equal(api.publish(r),true);});
 await act(async()=>startTransition(()=>{api.external({start:2,end:3},{name:'Gene',kind:'gene',start:2,end:3});api.setBlocked(true);}));
 await act(async()=>assert.equal(api.publish(r),true));assert.deepEqual(api.current.selected,plain(r));
 await act(async()=>api.setBlocked(false));assert.deepEqual(api.current.selected,plain(r));assert.deepEqual(api.current.range,r);
},true));
test('generation proof invalidates exact source context and request shape, and preserves setter arguments/errors',()=>{
 const intent=createSelectionIntentProof();let calls=0;const request={start:1,end:1},context={owner:'A',revision:'r'};
 const setter=intent.wrap(value=>{calls++;return value;});const updater=value=>value;
 assert.equal(setter(updater),updater,'wrapper does not invoke functional updater');
 const apply=()=>{setter(request);setter('');setter({kind:'Selection'});};
 assert.equal(intent.submit(request,context,apply),true);assert.equal(intent.submit(request,context,apply),false);
 assert.equal(intent.submit(request,{...context,revision:'r2'},apply),true);
 assert.equal(intent.submit({...request,extra:undefined},{...context,revision:'r2'},apply),true);
 const error=Error('setter');const throwing=intent.wrap(()=>{throw error;});assert.throws(()=>intent.submit(request,context,()=>throwing(null)),e=>e===error);
 assert.equal(intent.submit(request,context,apply),true);assert.ok(calls>0);
});
test('production guard treats every source/mapping field and explicit undefined key as exact context',()=>{
 const context={owner:'A',user:'u',state:{},genome:'g',chrom:'c',start:0,sequence:'ACGT',revision:'r',sourceVersion:'v',strand:'+',historyIndex:null};
 for(const key of Reflect.ownKeys(context)){
  const intent=createSelectionIntentProof(),r={start:1,end:1};let calls=0;const apply=()=>calls++;
  assert.equal(intent.submit(r,context,apply),true);assert.equal(intent.submit({...r},{...context},apply),false);
  assert.equal(intent.submit(r,{...context,[key]:key==='state'?{}:'changed'},apply),true,key);assert.equal(calls,2);
 }
 const intent=createSelectionIntentProof();assert.equal(intent.submit({},context,()=>{}),true);
 assert.equal(intent.submit({},{...context,extra:undefined},()=>{}),true);
});
test('same-coordinate rich selection must still become a plain native selection',async()=>fixture(async(api,plain)=>{
 const r={start:1,end:1};await act(async()=>api.publish(r));
 await act(async()=>api.external(r,{name:'Gene',kind:'gene',start:1,end:1,source:'reference'}));
 await act(async()=>api.publish(r));assert.deepEqual(api.current.selected,plain(r));
}));
test('a committed-value-only skip is unsound when an external selection is queued before native input',async()=>fixture(async(api,plain)=>{
 const r={start:1,end:1};await act(async()=>api.publish(r));
 const old=api.current;
 await act(async()=>{api.external({start:2,end:3},{name:'Gene',kind:'gene',start:2,end:3});
  // Proposed skip based only on old committed coordinates would omit this call.
  assert.deepEqual(old.selected,plain(r));api.publish(r);
 });
 assert.deepEqual(api.current.range,r);assert.deepEqual(api.current.selected,plain(r));
}));
test('urgent native publication keeps ordering across a suspended external transition',async()=>fixture(async(api,plain)=>{
 const r={start:1,end:1};await act(async()=>api.publish(r));
 await act(async()=>startTransition(()=>{api.external({start:2,end:3},{name:'Gene',kind:'gene',start:2,end:3});api.setBlocked(true);}));
 await act(async()=>api.publish(r));
 assert.deepEqual(api.current.range,r);assert.deepEqual(api.current.selected,plain(r));
 await act(async()=>api.setBlocked(false));assert.deepEqual(api.current.range,r);assert.deepEqual(api.current.selected,plain(r));
}));
test('negative control: omitting the duplicate based on committed state loses queued native ordering',async()=>fixture(async(api,plain)=>{
 const r={start:1,end:1};await act(async()=>api.publish(r));const committed=api.current;
 await act(async()=>{api.external({start:2,end:3},{name:'Gene',kind:'gene',start:2,end:3});
  if(JSON.stringify(committed.selected)!==JSON.stringify(plain(r)))api.publish(r);
 });
 assert.deepEqual(api.current.range,{start:2,end:3});assert.equal(api.current.selected.kind,'gene');
 assert.notDeepEqual(api.current.selected,plain(r),'the apparent duplicate was required to preserve last-event ordering');
}));
