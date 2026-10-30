import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {browsingState} from '../shared/browsing.js';
import {ownedResumeFixture} from './helpers/owned-resume-fixture.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareOwnedCanonicalRecordedDisplayState} from '../src/owned-recorded-display-state.js';
import {createRecordedAppDisplayReceiver} from '../src/recorded-app-display-receiver.js';
import {createRecordedAppReceiverOwner} from '../src/recorded-app-receiver-owner.js';
const options=f=>({scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});
test('actual Main actor owner accepts genuine new workspace before React handoff while each old display retains its own cleanup',()=>ownedResumeFixture(async f=>{
 const metadata=createRecordedAppReceiverOwner({actorId:'u',session:f.authRef.current,authRef:f.authRef,statusRef:f.statusRef}),receiver=createRecordedAppDisplayReceiver({isCurrent:metadata.isCurrent});let a,b,receiptA,receiptB,oldApp,oldScene,newApp,newScene,cap;const previous=globalThis.fetch;
 try{a=await prepareOwnedCanonicalRecordedDisplayState(f.work,options(f));receiptA=await receiver.acquireRecordedDisplay(a,{scope:f.scope});receiptA.publish();oldApp=receiver.capture(receiptA,'app');oldScene=receiver.capture(receiptA,'scene');a.release();a=null;
 const raw={...f.work,id:'B'},text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await f.owner.beginRead({workspaceId:'B',isCurrent:()=>true});const work=await api('/workspaces/B',undefined,{workspacePublication:cap}),adopt=f.owner.prepareAccept(work);f.loadRef.current++;f.workRef.current=work;assert.equal(adopt.commit(),true);f.owner.finishRead(cap);cap=null;
 assert.equal(metadata.isCurrent(),true,'actor registry survives genuine CREATE/LOAD workspace handoff');assert.equal(oldApp.isCurrent(),false);assert.ok(oldScene.state,'retired old Canvas alias remains funded until its own ACK');
 b=await prepareOwnedCanonicalRecordedDisplayState(work,options(f));receiptB=await receiver.acquireRecordedDisplay(b,{scope:f.scope});assert.equal(receiptB.publish(),true);newApp=receiver.capture(receiptB,'app');newScene=receiver.capture(receiptB,'scene');assert.equal(newApp.state,b.state);assert.deepEqual(newApp.state,browsingState(work.state));oldApp.release();oldApp=null;oldScene.release();oldScene=null;assert.ok(newScene.isCurrent());
 }finally{if(cap)f.owner.finishRead(cap);for(const held of [oldApp,oldScene,newApp,newScene])held?.release();receiptA?.abandon();receiptB?.abandon();receiver.retire();a?.release();b?.release();globalThis.fetch=previous;}
}));
test('Main receiver actor guard is absorbing across session and actor ABA',()=>{
 const session={phase:'verified',userId:'u'},authRef={current:session},statusRef={current:{userId:'u'}},owner=createRecordedAppReceiverOwner({actorId:'u',session,authRef,statusRef});assert.equal(owner.isCurrent(),true);authRef.current={phase:'verified',userId:'v'};assert.equal(owner.isCurrent(),false);authRef.current=session;assert.equal(owner.isCurrent(),false);assert.equal(createRecordedAppReceiverOwner({actorId:'u',session,authRef,statusRef}).isCurrent(),true);
});

