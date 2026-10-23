import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,Suspense} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {ownedFixture,zeroResource} from './helpers/evidence-owned-fixture.js';
extend(THREE);
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
async function rootFixture(){
 const hadFlag=Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),oldFlag=globalThis.IS_REACT_ACT_ENVIRONMENT;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const oldError=console.error,insertionWarnings=[];
 console.error=(...args)=>{if(String(args[0]).includes('useInsertionEffect must not schedule updates'))insertionWarnings.push(String(args[0]));Reflect.apply(oldError,console,args);};
 const restore=()=>{console.error=oldError;if(hadFlag)globalThis.IS_REACT_ACT_ENVIRONMENT=oldFlag;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;};
 const canvas={width:100,height:100},root=createRoot(canvas);
 let closed=false;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});}
 catch(error){try{await act(async()=>root.unmount());}finally{restore();}throw error;}
 return {render:component=>act(async()=>root.render(component)),close:async()=>{if(closed)return;closed=true;try{await act(async()=>root.unmount());}finally{restore();}assert.deepEqual(insertionWarnings,[],'insertion lifecycle must never schedule React updates');}};
}
async function library(){return {...await import('../src/evidence-publication-store.js'),...await import('../src/use-evidence-publication-snapshot.js')};}
test('real React suspended render keeps old committed plus pending charged; queued producer cannot build another snapshot',async()=>{
 const {createEvidencePublicationStore,useEvidencePublicationSnapshot}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:Object.freeze({id:'initial',tracks:Object.freeze([])})});
 const root=await rootFixture(),gate=deferred(),borrowed=[],commits=[];let blocked=true,builtThird=false;
 function Read(){const snapshot=useEvidencePublicationSnapshot(store);borrowed.push(snapshot);React.useLayoutEffect(()=>{commits.push(snapshot.id);},[snapshot]);if(snapshot.id==='pending'&&blocked)throw gate.promise;return React.createElement('group',{name:snapshot.id});}
 try{
  await root.render(React.createElement(Suspense,{fallback:null},React.createElement(Read)));
  const first=await store.acquirePublication();let firstReceipt;await act(async()=>{firstReceipt=first.publish(f.fund('committed'));});await firstReceipt.committed;
  const second=await store.acquirePublication();let secondReceipt;await act(async()=>{secondReceipt=second.publish(f.fund('pending'));});
  assert.ok(borrowed.some(s=>s.id==='pending'));assert.equal(commits.includes('pending'),false);
  assert.equal(f.ledger.diagnostics().used.retainedBytes,200);
  const controller=new AbortController();const queued=store.acquirePublication({signal:controller.signal}).then(permit=>{builtThird=true;return permit;});
  await Promise.resolve();assert.equal(builtThird,false);assert.equal(store.diagnostics().waitingPublishers,1);
  controller.abort();await assert.rejects(queued,{name:'AbortError'});assert.equal(builtThird,false);
  blocked=false;await act(async()=>gate.resolve());await secondReceipt.committed;
  assert.equal(commits.at(-1),'pending');assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
  assert.equal(borrowed.find(s=>s.id==='committed').id,'committed','retired JS borrow remains readable; it is NOT claimed collected');
 }finally{try{await root.close();}finally{store.dispose();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);}}
});
test('real React abandoned pending render and Stop retain logical data until unmount; no render-time retain or GC refund authority',async()=>{
 const {createEvidencePublicationStore,useEvidencePublicationSnapshot}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:Object.freeze({id:'initial',tracks:Object.freeze([])})});
 const root=await rootFixture(),gate=deferred(),reads=[];
 function Read(){const snapshot=useEvidencePublicationSnapshot(store);reads.push(snapshot);if(snapshot.id==='held')throw gate.promise;return React.createElement('group');}
 try{
  await root.render(React.createElement(Suspense,{fallback:null},React.createElement(Read)));
  const permit=await store.acquirePublication();let receipt;await act(async()=>{receipt=permit.publish(f.fund('held'));});
  receipt.committed.catch(()=>{});assert.ok(reads.some(s=>s.id==='held'));assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
  // Stop cancels upstream producers, NOT this loaded pending publication pin.
  const controller=new AbortController();controller.abort();await assert.rejects(store.acquirePublication({signal:controller.signal}),{name:'AbortError'});
  assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
  await root.close();store.dispose();await assert.rejects(receipt.committed,{name:'AbortError'});
  assert.deepEqual(f.ledger.diagnostics().used,zeroResource);assert.equal(reads.find(s=>s.id==='held').id,'held');
  assert.throws(()=>store.acquirePublication());
 }finally{try{await root.close();}finally{store.dispose();gate.resolve();}}
});

test('controlled React StrictMode wrapper preserves publication authority and restores global act flag (no replay claim)',async()=>{
 const {createEvidencePublicationStore,useEvidencePublicationSnapshot}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:Object.freeze({id:'initial',tracks:Object.freeze([])})});
 const hadFlag=Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),oldFlag=globalThis.IS_REACT_ACT_ENVIRONMENT,root=await rootFixture(),seen=[];
 function Read(){const snapshot=useEvidencePublicationSnapshot(store);React.useLayoutEffect(()=>{seen.push(snapshot.id);},[snapshot]);return React.createElement('group');}
 try{
  await root.render(React.createElement(React.StrictMode,null,React.createElement(Read)));
  // This R3F root does not enable root StrictEffects replay. Explicit captured
  // disconnect/reconnect is tested in the store contract; do not claim replay.
  assert.ok(seen.includes('initial'),'actual mounted initial layout reached');
  const permit=await store.acquirePublication();let receipt;await act(async()=>{receipt=permit.publish(f.fund('strict'));});await receipt.committed;
  assert.equal(seen.at(-1),'strict');assert.equal(store.diagnostics().disposed,false);assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
 }finally{try{await root.close();}finally{store.dispose();}}
 assert.equal(Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),hadFlag);assert.equal(globalThis.IS_REACT_ACT_ENVIRONMENT,oldFlag);assert.deepEqual(f.ledger.diagnostics().used,zeroResource);
});
