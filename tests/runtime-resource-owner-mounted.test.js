import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
async function fixture(run,{strict=false,policyName='desktop-wire-logical-v1',workspaceRefs,preparationSupport=false}={}){
 const {useRuntimeResourceOwner}=await import('../src/use-runtime-resource-owner.js');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas);let current,authority,live=true;const renders=[];
 const next=id=>({actorId:id,sessionToken:{},isCurrent:()=>live});
 authority=next('actor-A');
 function Probe(){current=useRuntimeResourceOwner({authority,policyName,workspaceRefs,preparationSupport});renders.push(current);return null;}
 const render=async value=>{authority=value;const probe=React.createElement(Probe);await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,probe):probe));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render(authority);await run({get current(){return current;},get authority(){return authority;},renders,render,next,revoke:()=>{live=false;},act});}
 finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('mounted StrictMode auth-session publication shares the original parent and survives only work-bound child replacement',async()=>{
 const originalFetch=globalThis.fetch,workspaceRefs={authRef:{current:{phase:'verified',userId:'actor-A'}},statusRef:{current:{userId:'actor-A'}},workRef:{current:null},loadRef:{current:0}};
 const raw={id:'A',revision:2,members:[{id:'actor-A'}],state:{sequence:'ACGT',tracks:[]},events:[]},text=JSON.stringify(raw);
 globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
 try{await fixture(async f=>{
  const first=f.current,publication=first.workspace;assert.ok(publication);const value=await publication.read('/workspaces/A',{isCurrent:()=>true}),token=publication.prepareAccept(value);assert.ok(token);workspaceRefs.loadRef.current++;workspaceRefs.workRef.current=value;assert.equal(token.commit(),true);assert.ok(publication.readSupport(value));
  await f.render(f.next('actor-A'));assert.equal(f.current.workspace,publication);assert.equal(f.current.governor,first.governor);assert.equal(first.isCurrent(),false);assert.ok(publication.readSupport(value),'current physical source is independent of old work-bound child authority');
  workspaceRefs.authRef.current={phase:'unknown',userId:null};workspaceRefs.statusRef.current={userId:null};publication.retireSession();assert.equal(publication.readSupport(value),null);assert.deepEqual(first.governor.diagnostics().used,zero);
 },{strict:true,policyName:'desktop-wire-logical-v2-selected',workspaceRefs});}
 finally{globalThis.fetch=originalFetch;}
});
test('resource owner begins explicitly pending and commits exact E/P ledgers without render allocation',()=>fixture(async f=>{
 assert.equal(f.renders[0].status,'waiting');assert.equal(f.renders[0].evidence,null);assert.equal(f.renders[0].reference,null);assert.equal(f.renders[0].governor,null);
 assert.equal(f.current.status,'ready');assert.ok(f.current.evidence.ledger);assert.ok(f.current.reference.ledger);assert.equal(f.current.isCurrent(),true);
 const active=f.current;await f.render(f.next(null));assert.equal(f.current.status,'waiting');assert.equal(f.current.evidence,null);assert.equal(active.isCurrent(),false);
}));

test('explicit native construction support uses the same committed E capacity and no ambient source grant',()=>fixture(async f=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');assert.equal(f.current.evidence.preparationSupport,true);assert.deepEqual(f.current.evidence.ledger.diagnostics().capacity,policy.evidence.capacity);assert.deepEqual(f.current.governor.diagnostics().used,zero);const old=f.current;await f.render(f.next('actor-B'));assert.equal(old.isCurrent(),false);assert.equal(f.current.evidence.preparationSupport,true);assert.notEqual(f.current.evidence.ledger,old.evidence.ledger);assert.equal(f.current.governor,old.governor);assert.deepEqual(f.current.governor.diagnostics().used,zero);
},{policyName:'desktop-wire-logical-v2-selected',preparationSupport:true}));
test('replacement authority shares parent charge until captured old native cleanup, including ABA',()=>fixture(async f=>{
 const old=f.current,held=[];let pending;
 try{
  for(const [ledger,readers]of [[old.evidence.ledger,2],[old.reference.ledger,3]]){const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,readers}});held.push(ticket);await ticket.ready;}
  assert.equal(old.governor.diagnostics().used.readers,5);await f.render(f.next('actor-B'));assert.equal(f.current.status,'ready');assert.equal(f.current.governor,old.governor);assert.equal(old.isCurrent(),false);
  const ledger=f.current.reference.ledger;pending=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,readers:1}});let started=false;pending.ready.then(()=>started=true,()=>{});await flush();assert.equal(started,false);assert.equal(pending.snapshot().status,'waiting');
  held[1].finish();await pending.ready;assert.equal(started,true);assert.equal(old.governor.diagnostics().used.readers,3);
  const replacement=f.current;await f.render(f.next('actor-A'));assert.equal(replacement.isCurrent(),false);assert.equal(old.isCurrent(),false);assert.notEqual(f.current.reference.ledger,old.reference.ledger);
 }finally{pending?.release();pending?.finish();for(const ticket of held){ticket.release();ticket.finish();}assert.deepEqual(old.governor.diagnostics().used,zero);}
}));
test('synchronous authority revocation retires current capability without waiting for a render',()=>fixture(async f=>{
 const current=f.current,ledger=current.reference.ledger,scope={actorId:f.authority.actorId,sessionToken:f.authority.sessionToken};assert.equal(ledger.owns(scope),true);
 const key=ledger.allocateResourceKey();f.revoke();assert.equal(current.isCurrent(),false);assert.equal(ledger.owns(scope),false);
 assert.throws(()=>ledger.request({key,subscriber:{},priority:'foreground',reservation:{...zero,readers:1}}),{name:'AbortError'});
}));

test('explicit selected policy mounted owner forwards both child structure reserves without changing App default',()=>fixture(async f=>{
 assert.equal(f.renders[0].evidence,null);assert.equal(f.renders[0].reference,null);assert.equal(f.current.status,'ready');const owner=f.current,tickets=[];
 try{for(const part of [owner.evidence,owner.reference]){assert.ok(part.structureReserve);const reservation=part.readerPolicy?.reservation??part.nativeReservation;for(let n=0;n<2;n++){const ticket=part.ledger.request({key:part.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation});tickets.push(ticket);await ticket.ready;}}for(const part of [owner.evidence,owner.reference]){const reservation=part.readerPolicy?.reservation??part.nativeReservation,selected=part.ledger.request({key:part.ledger.allocateResourceKey(),subscriber:{},priority:'structure',reservation});tickets.push(selected);await selected.ready;}assert.equal(owner.governor.diagnostics().used.readers,6);assert.equal(owner.governor.structureDemand.getSnapshot().blocked,true);assert.equal(owner.governor.foregroundDemand.getSnapshot().blocked,false);}
 finally{for(const ticket of tickets){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();}assert.deepEqual(owner.governor.diagnostics().used,zero);}
},{policyName:'desktop-wire-logical-v2-selected'}));
test('mutating the supplied authority cannot redefine a captured actor capability',()=>fixture(async f=>{
 const current=f.current,scope={actorId:f.authority.actorId,sessionToken:f.authority.sessionToken};
 assert.equal(current.reference.ledger.owns(scope),true);f.authority.actorId='actor-B';
 assert.equal(current.isCurrent(),false);assert.equal(current.reference.ledger.owns(scope),false);
}));
test('StrictMode wrapper preserves usable committed children and one shared current parent',()=>fixture(async f=>{
 const first=f.current;assert.equal(first.status,'ready');
 const ledger=first.reference.ledger,ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,readers:1}});
 try{await ticket.ready;assert.equal(first.governor.diagnostics().used.readers,1);await f.render(f.next('actor-B'));assert.equal(f.current.status,'ready');assert.equal(f.current.governor,first.governor);assert.equal(first.isCurrent(),false);assert.equal(first.governor.diagnostics().used.readers,1);}
 finally{ticket.release();ticket.finish();assert.deepEqual(first.governor.diagnostics().used,zero);}
},{strict:true}));
test('abandoned suspended authority render cannot revoke the committed resource owner',async()=>{
 const {useRuntimeResourceOwner}=await import('../src/use-runtime-resource-owner.js'),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas),never=new Promise(()=>{}),attempts=[];
 const a={actorId:'actor-A',sessionToken:{},isCurrent:()=>true},b={actorId:'actor-B',sessionToken:{},isCurrent:()=>true};let committed;
 function Probe({authority,suspend}){const owner=useRuntimeResourceOwner({authority,policyName:'desktop-wire-logical-v1'});attempts.push(owner);React.useLayoutEffect(()=>{committed=owner;});if(suspend)throw never;return null;}
 const view=(authority,suspend=false)=>React.createElement(React.Suspense,{fallback:null},React.createElement(Probe,{authority,suspend}));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(view(a)));const original=committed;assert.equal(original.status,'ready');
  const before=attempts.length;await act(async()=>React.startTransition(()=>root.render(view(b,true))));
  assert.ok(attempts.length>before,'candidate authority actually rendered');assert.equal(attempts.at(-1).evidence,null);
  assert.equal(original.isCurrent(),true);assert.equal(committed,original);
  await act(async()=>root.render(view(a)));assert.equal(committed.status,'ready');assert.equal(committed.governor,original.governor);assert.equal(committed.reference.ledger,original.reference.ledger);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

for(const phase of ['metadata','body'])test('actual mounted owner retires obsolete native LOAD '+phase+' grant wait without reviving the old source',async()=>{
 const originalFetch=globalThis.fetch,workspaceRefs={authRef:{current:{phase:'verified',userId:'actor-A'}},statusRef:{current:{userId:'actor-A'}},workRef:{current:null},loadRef:{current:0}},initial=initialState(),state=applyAction(initial,{id:'old',type:'load',payload:{genome:'custom',chrom:'old',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[]}}),raw={id:'A',owner:'actor-A',members:['actor-A'],roles:{'actor-A':'owner'},revision:0,initial,state,events:[]};let headersSeen,releaseHeaders,postCount=0,response;const headersReady=new Promise(resolve=>headersSeen=resolve),headersHold=new Promise(resolve=>releaseHeaders=resolve);
 globalThis.fetch=async(url,options)=>{if(options.method==='GET'){const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});}postCount++;const body=JSON.parse(options.body),event={...body,userId:'actor-A',revision:1,time:1};event.inverse=inverseAction(raw.state,event);const workspace={...raw,state:applyAction(raw.state,event),events:[event],revision:1},text=JSON.stringify({event,workspace});response=new Response(text,{headers:{[ACTION_ACK_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});headersSeen();await headersHold;return response;};
 try{await fixture(async f=>{const publication=f.current.workspace,parent=await publication.read('/workspaces/A',{isCurrent:()=>true}),token=publication.prepareAccept(parent);workspaceRefs.loadRef.current++;workspaceRefs.workRef.current=parent;assert.equal(token.commit(),true);const support=publication.readSupport(parent),ledger=support.scope.ledger,baseline=f.current.governor.diagnostics().used;workspaceRefs.loadRef.current++;assert.equal(publication.readSupport(parent),null);let pending,blocker,current=true;
  const block=async()=>{const status=ledger.diagnostics();blocker=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-status.used.retainedBytes}});await blocker.ready;};
  try{if(phase==='metadata')await block();pending=publication.readWorkspaceAction(parent,{id:'actual-load',revision:0,type:'load',compact:true,payload:{genome:'custom',chrom:'new',start:1000,sequence:'TGCA',source:'SIMULATED',tracks:[]}},{isCurrent:()=>current});let settled=false;pending.then(()=>settled=true,()=>settled=true);const rejected=assert.rejects(pending,{name:'AbortError'});if(phase==='body'){await headersReady;await block();releaseHeaders();}await flush();assert.equal(ledger.diagnostics().waiting,1);assert.equal(postCount,phase==='body'?1:0);if(response)assert.equal(response.bodyUsed,false);await f.render(f.authority);await flush();assert.equal(settled,false,'an unrelated committed render preserves the same actual pending LOAD');assert.equal(ledger.diagnostics().waiting,1);current=false;workspaceRefs.loadRef.current++;await f.render(f.authority);await flush();assert.equal(settled,true,'committed obsolete generation retires its pending native LOAD without a grant');await rejected;blocker.release();blocker.finish();blocker=null;assert.equal(ledger.diagnostics().waiting,0);assert.equal(workspaceRefs.workRef.current,parent);assert.equal(publication.readSupport(parent),null);assert.deepEqual(f.current.governor.diagnostics().used,{...baseline,retainedBytes:baseline.retainedBytes-new TextEncoder().encode(JSON.stringify(parent)).length,rowSlots:baseline.rowSlots-16},'only optional raw bytes are evicted; pending source allocations are refunded and no old certificate returns');}
  finally{current=false;releaseHeaders();publication.reconcilePendingActions();blocker?.release();blocker?.finish();await pending?.catch(()=>{});publication.retireSession();assert.deepEqual(f.current.governor.diagnostics().used,zero);}
 },{policyName:'desktop-wire-logical-v2-selected',workspaceRefs});}finally{releaseHeaders();globalThis.fetch=originalFetch;}
});
