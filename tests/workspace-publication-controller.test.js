import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},tick=async()=>{for(let n=0;n<50;n++)await Promise.resolve();};
const workspace=(id='A')=>({id,revision:2,members:[{id:'u'}],state:{sequence:'ACGT',tracks:[]},events:[]});
function response(value){const text=JSON.stringify(value);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});}
function fixture(){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0};
 const controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()});
 const accept=value=>{const token=controller.prepareAccept(value);assert.ok(token);if(workRef.current?.id!==value.id)loadRef.current++;workRef.current=value;assert.equal(token.commit(),true);};
 return {controller,governor,authRef,statusRef,workRef,loadRef,accept,cleanup(){controller.retire();governor.dispose();}};
}

test('recorded inspection scope admits exact native and PRIVATE working bodies without promoting clones or private source authority',async()=>{
 const f=fixture(),previous=globalThis.fetch;try{f.controller.bindGovernor(f.governor);const raw={...workspace('A'),owner:'u',roles:{u:'owner'},initial:{sequence:'ACGT',tracks:[]},events:[{id:'one',revision:1,type:'view',payload:{}},{id:'two',revision:2,type:'view',payload:{}}]};globalThis.fetch=async()=>response(raw);const native=await f.controller.read('/workspaces/A',{isCurrent:()=>true});f.accept(native);
  const nativeSupport=f.controller.readRunInspectionSupport(native);assert.equal(nativeSupport.origin,'native-history');assert.equal(nativeSupport.scope,f.controller.readSupport(native).scope);assert.equal(f.controller.readRunInspectionSupport({...native}),null);
  const request={revision:2,format:'bed',text:'fixture\t1\t2'},next={...raw,revision:3,events:[...raw.events,{id:'import',revision:3,type:'batch',userId:'u',payload:{actions:[]}}]};globalThis.fetch=async()=>{f.workRef.current={...native};return response({workspace:next});};
  const ack=await f.controller.readDocumentTrackImport(native,request,{isCurrent:()=>true}),accept=f.controller.prepareCanonicalAccept(ack.workspace);assert.ok(accept);f.workRef.current=ack.workspace;assert.equal(accept.commit(),true);assert.equal(f.controller.readSupport(ack.workspace),null);
  const support=f.controller.readRunInspectionSupport(ack.workspace);assert.equal(support.origin,'private-working-history');assert.equal(support.scope.actorId,'u');assert.equal(support.scope,nativeSupport.scope);assert.equal(f.controller.readSupport(ack.workspace),null);
  assert.equal(f.controller.readRunInspectionSupport(structuredClone(ack.workspace)),null);f.authRef.current={phase:'verified',userId:'u'};assert.equal(f.controller.readRunInspectionSupport(ack.workspace),null);
 }finally{globalThis.fetch=previous;f.cleanup();assert.deepEqual(f.governor.diagnostics().used,zero);}
});

test('verified initial read waits for the committed shared parent and preserves its candidate through actual accept',async()=>{
 const f=fixture(),original=globalThis.fetch;let fetches=0;
 try{
  globalThis.fetch=async()=>{fetches++;return response(workspace());};const pending=f.controller.read('/workspaces/A',{isCurrent:()=>true});await tick();assert.equal(fetches,0);
  f.controller.bindGovernor(f.governor);const value=await pending;assert.equal(fetches,1);assert.equal(f.controller.hasCandidate(value),true);assert.equal(f.controller.readSupport(value),null);
  f.accept(value);assert.equal(f.controller.hasCandidate(value),false);assert.ok(f.controller.readSupport(value));assert.equal(f.governor.diagnostics().used.readers,0);
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('pending/unknown auth cannot start a native read or borrow another same-actor session',async()=>{
 const f=fixture(),original=globalThis.fetch;let fetches=0;
 try{
  f.controller.bindGovernor(f.governor);globalThis.fetch=async()=>{fetches++;return response(workspace());};
  for(const phase of ['pending','unknown']){f.authRef.current={phase,userId:'u'};await assert.rejects(f.controller.read('/workspaces/A',{isCurrent:()=>true}),{name:'AbortError'});}assert.equal(fetches,0);
  f.authRef.current={phase:'verified',userId:'u'};const value=await f.controller.read('/workspaces/A',{isCurrent:()=>true});f.accept(value);assert.ok(f.controller.readSupport(value));
  f.authRef.current={phase:'verified',userId:'u'};assert.equal(f.controller.readSupport(value),null);f.controller.retireSession();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('one auth-session source owner survives destination changes while each source keeps exact work/load membership fences',async()=>{
 const f=fixture(),original=globalThis.fetch;
 try{
  f.controller.bindGovernor(f.governor);globalThis.fetch=async url=>response(workspace(url.split('/').at(-1)));
  const a=await f.controller.read('/workspaces/A',{isCurrent:()=>true});f.accept(a);const support=f.controller.readSupport(a),lease=await support.descriptor.acquire();
  try{const b=await f.controller.read('/workspaces/B',{isCurrent:()=>true});f.accept(b);assert.equal(f.controller.readSupport(a),null);assert.equal(lease.isCurrent(),false);assert.ok(f.controller.readSupport(b));assert.equal(f.controller.readSupport(b).scope.ledger,support.scope.ledger,'same verified auth session uses the same independently scoped physical source ledger');}
  finally{lease.release();}
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('discarding only the original authenticated read scope never discards another staged candidate',async()=>{
 const f=fixture(),original=globalThis.fetch,first=()=>true,second=()=>true;
 try{
  f.controller.bindGovernor(f.governor);globalThis.fetch=async url=>response(workspace(url.split('/').at(-1)));
  const a=await f.controller.read('/workspaces/A',{isCurrent:first}),b=await f.controller.read('/workspaces/B',{isCurrent:second});f.controller.discardReads(first);assert.equal(f.controller.hasCandidate(a),false);assert.equal(f.controller.hasCandidate(b),true);assert.equal(f.controller.prepareAccept(a),null);f.accept(b);assert.ok(f.controller.readSupport(b));
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('cleanup before a shared parent arrives rejects old waiters and remount cannot revive them',async()=>{
 const f=fixture(),original=globalThis.fetch;let fetches=0;
 try{
  globalThis.fetch=async()=>{fetches++;return response(workspace());};const old=f.controller.read('/workspaces/A',{isCurrent:()=>true}),rejected=assert.rejects(old,{name:'AbortError'});await tick();f.controller.retire();f.controller.bindGovernor(f.governor);await rejected;assert.equal(fetches,0);
  const value=await f.controller.read('/workspaces/A',{isCurrent:()=>true});f.accept(value);assert.ok(f.controller.readSupport(value));assert.equal(fetches,1);
 }finally{f.cleanup();globalThis.fetch=original;}
});

test('a revoked original read scope fails closed before publication and cannot certify arbitrary ACK/socket objects',async()=>{
 const f=fixture(),original=globalThis.fetch;let current=true,release;const gate=new Promise(resolve=>release=resolve);
 try{
  f.controller.bindGovernor(f.governor);globalThis.fetch=async()=>{await gate;return response(workspace());};const pending=f.controller.read('/workspaces/A',{isCurrent:()=>current}),rejected=assert.rejects(pending,{name:'AbortError'});await tick();current=false;release();await rejected;assert.equal(f.controller.hasCandidate(workspace()),false);assert.equal(f.controller.prepareAccept(workspace()),null);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{release();f.cleanup();globalThis.fetch=original;}
});

test('ordinary native source cleanup never reads inherited journal response retention control',async()=>{const f=fixture(),original=globalThis.fetch,descriptor=Object.getOwnPropertyDescriptor(Object.prototype,'retainUntilConsumed');let calls=0;try{globalThis.fetch=async()=>response(workspace());f.controller.bindGovernor(f.governor);const value=await f.controller.read('/workspaces/A',{isCurrent:()=>true});Object.defineProperty(Object.prototype,'retainUntilConsumed',{configurable:true,get(){calls++;return true;}});f.accept(value);assert.equal(calls,0,'ordinary private cap cannot inherit journal retention authority');}finally{if(descriptor)Object.defineProperty(Object.prototype,'retainUntilConsumed',descriptor);else delete Object.prototype.retainUntilConsumed;f.cleanup();globalThis.fetch=original;}});
