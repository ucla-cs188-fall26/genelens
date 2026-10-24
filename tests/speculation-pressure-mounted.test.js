import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';

class Target{
 constructor(){this.listeners=new Map();this.adds=0;this.removes=0;}
 addEventListener(type,fn){let rows=this.listeners.get(type);if(!rows)this.listeners.set(type,rows=new Set());rows.add(fn);this.adds++;}
 removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);this.removes++;}
 emit(type,values={}){const event={type,preventDefault(){throw Error('Observer must not prevent default');},stopPropagation(){throw Error('Observer must not stop propagation');},...values};for(const fn of [...this.listeners.get(type)||[]])fn(event);}
 count(){return [...this.listeners.values()].reduce((n,rows)=>n+rows.size,0);}
}
function node(tag='DIV',parentElement=null,attributes={}){const value={tagName:tag,parentElement,isConnected:true,isContentEditable:false,getAttribute:name=>attributes[name]??null};value.contains=other=>{for(let current=other;current;current=current.parentElement)if(current===value)return true;return false;};return value;}

import {createActionStatus} from '../shared/action-status.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(run){
 const saved={window:globalThis.window,document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT},window=new Target(),document=new Target();document.visibilityState='visible';document.hasFocus=()=>true;document.activeElement=null;
 const owner=node(),rootRef={current:owner},capacity={...zero,readers:2},governor=createEvidenceResourceGovernor({capacity,foregroundReserve:zero,structureReserve:zero}),ledger=createGovernedEvidenceResourceLedger({governor,actorId:'A',sessionToken:{},isCurrent:()=>true,capacity,foregroundReserve:zero,structureReserve:zero}),actionStatus=createActionStatus();
 let props={busy:false,navigationPending:false,draftPending:false,foregroundDemand:governor.foregroundDemand,structureDemand:governor.structureDemand,actionStatus},root,value;
 globalThis.window=window;globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const {useTutorialInteractionBarriers}=await import('../src/use-tutorial-interaction-barriers.js'),{useSpeculationPressure}=await import('../src/use-speculation-pressure.js');
  function CommitRead({channel,onRead}){useLayoutEffect(()=>{onRead(channel);});return null;}
  function CommitSubscribe({channel,observer}){useLayoutEffect(()=>channel.subscribe(()=>observer(channel.getSnapshot())),[channel,observer]);return null;}
  function Probe(){const barriers=useTutorialInteractionBarriers({rootRef:props.rootRef??rootRef});value={barriers,pressure:useSpeculationPressure({...props,interactionBarriers:barriers})};return React.createElement(React.Fragment,null,props.beforeNotify?React.createElement(CommitRead,{channel:value.pressure,onRead:props.beforeNotify}):null,props.childObserver?React.createElement(CommitSubscribe,{channel:value.pressure,observer:props.childObserver}):null);}
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe)));};await render({});
  await run({window,document,owner,rootRef,node,ledger,governor,actionStatus,act,render,get value(){return value;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{try{if(root)await act(async()=>root.unmount());ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);assert.equal(window.count(),0);assert.equal(document.count(),0);}finally{for(const [key,prior]of Object.entries(saved)){const name=key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(prior===undefined)delete globalThis[name];else globalThis[name]=prior;}}}
}
test('owned physical event publishes pressure synchronously through existing observer without another DOM listener system',()=>fixture(async f=>{
 const channel=f.value.pressure,states=[];channel.subscribe(()=>states.push(channel.getSnapshot().blocked));assert.equal(channel.getSnapshot().blocked,false);const adds=f.window.adds;
 await f.act(async()=>{f.window.emit('pointerdown',{target:f.owner,pointerId:1,buttons:1});assert.equal(channel.getSnapshot().blocked,true);assert.equal(states.at(-1),true);});assert.equal(f.value.barriers.gestureActive,true);
 await f.act(async()=>{f.window.emit('pointerup',{target:f.owner,pointerId:1,buttons:0});assert.equal(channel.getSnapshot().blocked,false);});assert.equal(f.value.pressure,channel);assert.equal(f.window.adds,adds);
}));
test('actual pending action and foreground child demand independently deny, while passive recovery inventory does not',()=>fixture(async f=>{
 const channel=f.value.pressure,states=[];channel.subscribe(()=>states.push(channel.getSnapshot().blocked));f.actionStatus.setRecovery(3,null);assert.equal(channel.getSnapshot().blocked,false);f.actionStatus.setPending(1);assert.equal(channel.getSnapshot().blocked,true);const ticket=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,readers:1}});
 try{await ticket.ready;f.actionStatus.setPending(0);assert.equal(channel.getSnapshot().blocked,true);}finally{ticket.release();ticket.finish();}
 assert.equal(channel.getSnapshot().blocked,false);assert.deepEqual(states,[false,true,false]);
}));
test('committed busy navigation and draft flags deny only and preserve channel identity',()=>fixture(async f=>{
 const channel=f.value.pressure;await f.render({busy:'Saving'});assert.equal(channel.getSnapshot().blocked,true);await f.render({busy:false,navigationPending:true});assert.equal(channel.getSnapshot().blocked,true);await f.render({navigationPending:false,draftPending:true});assert.equal(channel.getSnapshot().blocked,true);await f.render({draftPending:false});assert.equal(channel.getSnapshot().blocked,false);assert.equal(f.value.pressure,channel);assert.deepEqual(Object.keys(channel.getSnapshot()),['blocked','epoch']);assert.ok(Object.isFrozen(channel));
}));
test('composition and editable ownership retain original tutorial flags and failclosed unmount retires listeners',()=>fixture(async f=>{
 const channel=f.value.pressure,input=f.node('TEXTAREA',f.owner);await f.act(async()=>{f.window.emit('compositionstart',{target:input});assert.equal(channel.getSnapshot().blocked,true);});assert.equal(f.value.barriers.composing,true);await f.act(async()=>f.window.emit('compositionend',{target:input}));assert.equal(channel.getSnapshot().blocked,false);const states=[];channel.subscribe(()=>states.push(channel.getSnapshot().blocked));await f.unmount();assert.equal(channel.getSnapshot().blocked,true);assert.equal(states.at(-1),true);assert.equal(f.value.barriers.readCurrent().inputActive,true);
}));
test('snapshot observers can unsubscribe resubscribe throw or reject without changing physical input or action counters',()=>fixture(async f=>{
 const channel=f.value.pressure;let calls=0,late=0,off;const listener=()=>{calls++;if(calls===2){off();off=channel.subscribe(listener);channel.subscribe(()=>late++);}};off=channel.subscribe(listener);channel.subscribe(()=>{throw Error('observer');});channel.subscribe(()=>Promise.reject(Error('observer rejection')));
 f.actionStatus.setPending(1);assert.equal(calls,3);assert.equal(late,1);assert.equal(f.actionStatus.getSnapshot().pending,1);f.actionStatus.setPending(0);assert.equal(channel.getSnapshot().blocked,false);await Promise.resolve();off();
}));
test('source replacement retires old channel without borrowing new action status or notifications',()=>fixture(async f=>{
 const old=f.value.pressure,oldStatus=f.actionStatus,next=createActionStatus();await f.render({actionStatus:next});assert.notEqual(f.value.pressure,old);assert.equal(old.getSnapshot().blocked,true);assert.equal(f.value.pressure.getSnapshot().blocked,false);oldStatus.setPending(1);assert.equal(f.value.pressure.getSnapshot().blocked,false);next.setPending(1);assert.equal(f.value.pressure.getSnapshot().blocked,true);next.setPending(0);assert.equal(f.value.pressure.getSnapshot().blocked,false);
}));

test('actual child layout can synchronously read committed scalar denial before parent layout notification',()=>fixture(async f=>{
 const channel=f.value.pressure,notified=[],reads=[];channel.subscribe(()=>notified.push(channel.getSnapshot().blocked));await f.render({busy:true,beforeNotify:value=>reads.push({blocked:value.getSnapshot().blocked,lastNotification:notified.at(-1)})});assert.ok(reads.some(value=>value.blocked&&value.lastNotification===false),'committed ref denial is readable before parent layout publish');assert.deepEqual(notified,[false,true]);assert.equal(f.value.pressure,channel);
}));

test('actual barrier subscription snapshot isolates direct resubscribe throw and rejection without duplicating physical observation',()=>fixture(async f=>{
 const subscribe=f.value.barriers.subscribe;let calls=0,added=0,off;const observer=()=>{calls++;if(calls===2){off();off=subscribe(observer);subscribe(()=>added++);}};off=subscribe(observer);subscribe(()=>{throw Error('barrier observer');});subscribe(()=>Promise.reject(Error('barrier rejection')));const adds=f.window.adds;
 await f.act(async()=>{f.window.emit('pointerdown',{target:f.owner,pointerId:9,buttons:1});assert.equal(calls,3);assert.equal(added,1);assert.equal(f.value.barriers.readCurrent().gestureActive,true);});assert.equal(f.window.adds,adds);await f.render({});assert.equal(f.value.barriers.subscribe,subscribe);await f.act(async()=>f.window.emit('pointerup',{target:f.owner,pointerId:9,buttons:0}));assert.equal(f.value.pressure.getSnapshot().blocked,false);await Promise.resolve();off();
}));

test('real child layout subscription before parent channel connection receives readiness and subsequent pending action',()=>fixture(async f=>{
 const next=createActionStatus(),observed=[];await f.render({actionStatus:next,childObserver:value=>observed.push(value.blocked)});assert.deepEqual(observed,[true,false],'child initially failclosed, then parent connection notification');next.setPending(1);assert.equal(observed.at(-1),true);next.setPending(0);assert.equal(observed.at(-1),false);
}));

test('actual root-ref object replacement preserves existing stable subscription and synchronous physical notification',()=>fixture(async f=>{
 const channel=f.value.pressure,subscribe=f.value.barriers.subscribe,read=f.value.barriers.readCurrent,states=[];const off=channel.subscribe(()=>states.push(channel.getSnapshot().blocked));await f.render({rootRef:{current:f.owner}});assert.equal(f.value.pressure,channel);assert.equal(f.value.barriers.subscribe,subscribe);assert.equal(f.value.barriers.readCurrent,read);const before=states.length;
 await f.act(async()=>{f.window.emit('pointerdown',{target:f.owner,pointerId:31,buttons:1});assert.equal(states.length,before+1,'existing subscriber receives event before a React rerender');assert.equal(states.at(-1),true);});await f.act(async()=>f.window.emit('pointerup',{target:f.owner,pointerId:31,buttons:0}));assert.equal(states.at(-1),false);off();
}));

test('actual queued selected structure demand synchronously denies speculation before admission and clears only after exact release',()=>fixture(async f=>{
 const channel=f.value.pressure,states=[];channel.subscribe(()=>states.push(channel.getSnapshot().blocked));assert.equal(channel.getSnapshot().blocked,false);
 const blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,readers:2}});await blocker.ready;
 const selected=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'structure',reservation:{...zero,readers:1}});selected.ready.catch(()=>{});
 try{assert.equal(selected.snapshot().status,'waiting');assert.equal(f.governor.structureDemand.getSnapshot().blocked,true);assert.equal(channel.getSnapshot().blocked,true);assert.equal(states.at(-1),true);assert.equal(f.governor.foregroundDemand.getSnapshot().blocked,false);selected.release();assert.equal(channel.getSnapshot().blocked,false);assert.equal(states.at(-1),false);}finally{selected.release();blocker.release();blocker.finish();}
}));

test('selected channel replacement retires old composition and late old demand cannot block its successor',()=>fixture(async f=>{
 const prior=f.value.pressure,next=createEvidenceResourceGovernor({capacity:{...zero,readers:2},foregroundReserve:zero,structureReserve:zero}),nextLedger=createGovernedEvidenceResourceLedger({governor:next,actorId:'next',sessionToken:{},isCurrent:()=>true,capacity:{...zero,readers:2},foregroundReserve:zero,structureReserve:zero});let oldTicket,nextTicket;
 try{
  await f.render({structureDemand:next.structureDemand});assert.notEqual(f.value.pressure,prior);assert.equal(prior.getSnapshot().blocked,true);assert.equal(f.value.pressure.getSnapshot().blocked,false);
  oldTicket=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'structure',reservation:{...zero,readers:1}});await oldTicket.ready;assert.equal(f.value.pressure.getSnapshot().blocked,false);
  nextTicket=nextLedger.request({key:nextLedger.allocateResourceKey(),subscriber:{},priority:'structure',reservation:{...zero,readers:1}});await nextTicket.ready;assert.equal(f.value.pressure.getSnapshot().blocked,true);nextTicket.release();nextTicket.finish();assert.equal(f.value.pressure.getSnapshot().blocked,false);
 }finally{oldTicket?.release();oldTicket?.finish();nextTicket?.release();nextTicket?.finish();nextLedger.dispose();next.dispose();assert.deepEqual(next.diagnostics().used,zero);}
}));

test('selected synchronous notification tolerates observer reentry and optional absence retains original foreground denial',()=>fixture(async f=>{
 const channel=f.value.pressure;let calls=0,off;const listener=()=>{calls++;if(calls===2){off();off=channel.subscribe(listener);}};off=channel.subscribe(listener);channel.subscribe(()=>{throw Error('Selected observer failure');});channel.subscribe(()=>Promise.reject(Error('Selected observer rejection')));
 const selected=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'structure',reservation:{...zero,readers:1}});
 try{await selected.ready;assert.equal(channel.getSnapshot().blocked,true);assert.equal(calls,3);selected.release();selected.finish();assert.equal(channel.getSnapshot().blocked,false);await f.render({structureDemand:undefined});assert.equal(f.value.pressure.getSnapshot().blocked,false);f.actionStatus.setPending(1);assert.equal(f.value.pressure.getSnapshot().blocked,true);f.actionStatus.setPending(0);assert.equal(f.value.pressure.getSnapshot().blocked,false);await Promise.resolve();}finally{off();selected.release();selected.finish();}
}));

