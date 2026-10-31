import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {useWorkspaceField,useWorkspaceFieldReceipt} from '../src/use-workspace-field.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const memory=()=>({getItem:()=>null,setItem(){},removeItem(){}});

test('subscription rebind grace keeps exact receipts but dormant eviction and actor retirement remain effective',async()=>{
 const store=createWorkspaceFieldStore({storage:memory,maxBytes:32,requireActor:true});store.activateActor('A');
 const a=store.acquire('w','alphafold','a','A'.repeat(40)),offA=store.subscribe(a,()=>{}),ar=store.receipt(a),b=store.acquire('w','alphafold','b','B'.repeat(40)),offB=store.subscribe(b,()=>{});
 offA();const rebound=store.subscribe(a,()=>{});await Promise.resolve();assert.equal(store.receipt(a),ar);assert.equal(store.receiptCurrent(ar),true);
 rebound();offB();await Promise.resolve();assert.ok(store.diagnostics().entries<=1);assert.equal(store.receiptCurrent(ar),false);
 const replacement=store.acquire('w','alphafold','a','replacement'),replacementReceipt=store.receipt(replacement);assert.equal(store.value(a),'replacement');assert.equal(store.receipt(a),replacementReceipt);assert.equal(store.receiptCurrent(ar),false);
 const off=store.subscribe(replacement,()=>{});off();store.activateActor(null);assert.equal(store.value(replacement),undefined);assert.equal(store.receipt(replacement),null);store.activateActor('A');const next=store.acquire('w','alphafold','a','new incarnation');const beforeLate=store.value(next);store.set(replacement,'late old writer');await Promise.resolve();assert.equal(store.value(next),beforeLate);assert.equal(store.receiptCurrent(replacementReceipt),false);
});
test('read snapshots under pre-subscription cache pressure never resurrect entries or rotate receipts',()=>{
 const store=createWorkspaceFieldStore({storage:memory,maxBytes:32}),a=store.acquire('work','alphafold','a',{original:'A'.repeat(40)}),aReceipt=store.receipt(a),b=store.acquire('work','alphafold','b',{original:'B'.repeat(40)}),bReceipt=store.receipt(b),before=store.diagnostics();
 for(let i=0;i<10;i++){assert.equal(store.receipt(a),aReceipt);assert.equal(store.receipt(b),bReceipt);assert.equal(store.value(a),a.value);assert.equal(store.value(b),b.value);}
 assert.equal(store.diagnostics().entries,before.entries);assert.equal(store.receiptCurrent(aReceipt),false,'An evicted read snapshot must not revive writer authority');
});
test('actual field and receipt hooks mount stable oversized sibling observations at the original cache target',async()=>{
 const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT,previousStorage=globalThis.localStorage,previousConsole=console.error;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage=memory();const errors=[];console.error=(...args)=>{if(errors.length<12)errors.push(String(args[0]));};const actor=createVerifiedToolActor('field-pressure-actor');let root,output,commits=0;
 const a=Object.freeze({original:'A'.repeat(4100000)}),b=Object.freeze({original:'B'.repeat(4100000)});
 function Fields(){const [av,setA]=useWorkspaceField('field-pressure','alphafold','largeA',a),ar=useWorkspaceFieldReceipt('field-pressure','alphafold','largeA',a),[bv]=useWorkspaceField('field-pressure','alphafold','largeB',b),br=useWorkspaceFieldReceipt('field-pressure','alphafold','largeB',b);output={av,bv,ar,br,setA};useLayoutEffect(()=>{commits++;});return null;}
 try{assert.equal(workspaceFieldStore.diagnostics().maxBytes,8000000);const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Fields)));assert.ok(commits<10,'Original hooks must settle instead of repeated canonical acquisition');assert.equal(output.av,a);assert.equal(output.bv,b);const {ar,br}=output;await act(async()=>root.render(React.createElement(Fields)));assert.equal(output.ar,ar);assert.equal(output.br,br);await act(async()=>output.setA({original:'explicit edit'}));assert.equal(output.av.original,'explicit edit');assert.notEqual(output.ar,ar);assert.equal(output.br,br);assert.ok(workspaceFieldStore.diagnostics().listeners>0);assert.equal(errors.some(value=>/maximum update depth|getSnapshot should be cached/i.test(value)),false);
 }finally{if(root)await act(async()=>root.unmount());actor.retire();console.error=previousConsole;globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;}
});

