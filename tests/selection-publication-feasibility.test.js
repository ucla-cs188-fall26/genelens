import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,startTransition,Suspense} from 'react';
import {createRoot} from '@react-three/fiber';
import {retainExactSelectionState} from '../shared/selection-state.js';

// Proof-only App-shaped state queue: actual installed React/Fiber renderer,
// not a mounted production editor or DOM event-order/latency certification.
async function fixture(run){
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),api={bodies:0,commits:0};
 const plain=r=>({name:'Selected sequence',kind:'Selection',start:r.start,end:r.end});
 function AppLike(){
  api.bodies++;
  const [range,setRange]=useState({start:0,end:1}),[selected,setSelected]=useState(plain({start:0,end:1})),[text,setText]=useState('A');
  const [blocked,setBlocked]=useState(false);
  api.publish=r=>{setRange(previous=>retainExactSelectionState(previous,r));setText('ACGT'.slice(r.start,r.end));setSelected(previous=>retainExactSelectionState(previous,plain(r)));};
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
