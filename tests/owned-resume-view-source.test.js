import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedResumeFixture,zero} from './helpers/owned-resume-fixture.js';
import {prepareOwnedResumeRecovery} from '../src/owned-recorded-display-state.js';
import {prepareOwnedResumePresentation} from '../src/owned-resume-presentation.js';
import {prepareOwnedWorkspaceViewBase,prepareOwnedResumePresentationView,prepareOwnedResumeViewMerge,readOwnedResumeViewSource} from '../src/owned-resume-view-source.js';
const options=f=>({scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});
async function family(f){const root=await prepareOwnedResumeRecovery(f.work,options(f));try{return await prepareOwnedResumePresentation(root.value,options(f));}finally{root.completePublication();root.release();}}

test('actual native view and full recovered view compose the original shallow merge with unknown descendants',()=>ownedResumeFixture(async f=>{
 let base,purpose,restored,merged,child;try{
  const saved={...f.saved,view:{...f.saved.view,unknown:{replace:['SAVED',null]},deep:{whole:['X'.repeat(5001),{preserved:true}]}}};f.storage.set('biolens:resume:u:A',JSON.stringify(saved));
  base=await prepareOwnedWorkspaceViewBase(f.work,options(f));assert.equal(base.view,f.work.state.view);assert.equal(base.sourceQualified,false);assert.equal(readOwnedResumeViewSource({...base.value},f.scope),null);assert.equal(readOwnedResumeViewSource(base.value,{...f.scope}),null);
  purpose=await family(f);restored=await prepareOwnedResumePresentationView(purpose.value,options(f));merged=await prepareOwnedResumeViewMerge(base.value,restored.value,options(f));assert.equal(merged.isPrepared(),true);assert.equal(merged.isCurrent(),false);assert.equal(merged.completePublication(),false);assert.equal(restored.completePublication(),false);assert.deepEqual(merged.view,{...base.view,...restored.view});assert.equal(merged.view.nativeUnknown,base.view.nativeUnknown);assert.equal(merged.view.deep,restored.view.deep);assert.equal(merged.view.unknown,restored.view.unknown);assert.equal(merged.view.nativeArray,base.view.nativeArray);assert.equal(purpose.commit(),true);assert.equal(merged.isCurrent(),true);
  child=await readOwnedResumeViewSource(merged.value,f.scope).acquire();assert.equal(merged.completePublication(),true);assert.equal(base.completePublication(),true);assert.equal(restored.completePublication(),true);assert.equal(purpose.completePublication(),true);await f.append();assert.equal(child.isCurrent(),true,'accepted metadata has its own actor/workspace lifetime, not current native authority');assert.ok(child.view.deep);child.release();assert.equal(child.view,null);child=null;
 }finally{child?.release();merged?.release();restored?.release();purpose?.release();base?.release();}
},{viewExtra:{nativeUnknown:{whole:['NATIVE',null]},nativeArray:[1,2,2],unknown:{replaced:true}}}));

test('actual PRIVATE-current body after generation advance supplies view metadata without native promotion',()=>ownedResumeFixture(async f=>{
 let base;try{f.loadRef.current++;base=await prepareOwnedWorkspaceViewBase(f.work,options(f));assert.equal(base.view,f.work.state.view);assert.equal(base.isCurrent(),true);assert.equal(base.sourceQualified,false);assert.equal(base.origin,'PRIVATE-VIEW-METADATA');}finally{base?.release();}
}));
test('actor retirement revokes view use while separate consumers retain physical aliases until cleanup',()=>ownedResumeFixture(async f=>{
 let base,a,b;try{base=await prepareOwnedWorkspaceViewBase(f.work,options(f));const reader=readOwnedResumeViewSource(base.value,f.scope);a=await reader.acquire();b=await reader.acquire();base.completePublication();f.authRef.current={phase:'guest',userId:null};f.owner.retire();f.governor.dispose();assert.equal(a.isCurrent(),false);assert.ok(a.view);assert.equal(readOwnedResumeViewSource(base.value,f.scope),null);a.release();a=null;assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.ok(b.view);b.release();b=null;assert.deepEqual(f.governor.diagnostics().used,zero);}finally{a?.release();b?.release();base?.release();}
}));
test('queued current-view capture cancels on actual native head retirement without releasing unrelated capacity',()=>ownedResumeFixture(async f=>{
 const staged=await f.stageAppend(),capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used,blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;let pending,timer;try{pending=prepareOwnedWorkspaceViewBase(f.work,options(f));pending.catch(()=>{});assert.ok(f.scope.ledger.diagnostics().waiting>0);staged.commit();await Promise.race([assert.rejects(pending,{name:'AbortError'}),new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('View capture waited for unrelated capacity')),250);})]);assert.equal(blocker.snapshot().status,'admitted');}finally{clearTimeout(timer);blocker.release();blocker.finish();await pending?.then(x=>x.release(),()=>{});}
}));
test('foreign scope and raw caller view DTO cannot become view merge authority',()=>ownedResumeFixture(async f=>{
 let base;try{base=await prepareOwnedWorkspaceViewBase(f.work,options(f));await assert.rejects(prepareOwnedWorkspaceViewBase({...f.work},options(f)),{name:'UnpreparableInputError'});await assert.rejects(prepareOwnedResumePresentationView({view:f.saved.view},options(f)),{name:'UnpreparableInputError'});await assert.rejects(prepareOwnedResumeViewMerge(base.value,{view:f.saved.view},options(f)),{name:'UnpreparableInputError'});assert.equal(readOwnedResumeViewSource(base.value,{...f.scope,actorId:'other'}),null);}finally{base?.release();}
}));


test('actual workspace replacement rejects prior pose lineage rather than composing foreign old view under successor',()=>ownedResumeFixture(async f=>{
 let base,purpose,restored,next;try{base=await prepareOwnedWorkspaceViewBase(f.work,options(f));purpose=await family(f);assert.equal(purpose.commit(),true);restored=await prepareOwnedResumePresentationView(purpose.value,options(f));const workB=await f.openWorkspace('B');next=await prepareOwnedWorkspaceViewBase(workB,options(f));assert.equal(next.workspaceId,'B');assert.equal(base.isCurrent(),false);assert.equal(restored.isCurrent(),false);assert.equal(readOwnedResumeViewSource(base.value,f.scope),null);await assert.rejects(prepareOwnedResumeViewMerge(next.value,restored.value,options(f)),{name:'UnpreparableInputError'});assert.equal(next.view,workB.state.view);}finally{next?.release();restored?.release();purpose?.release();base?.release();}
}));


test('caller cancellation refunds queued view capture without consuming unrelated grant',()=>ownedResumeFixture(async f=>{
 const capacity=f.scope.ledger.diagnostics().capacity,used=f.scope.ledger.diagnostics().used,blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:capacity.transientBytes-used.transientBytes,retainedBytes:0,rowSlots:0,keySlots:0}});await blocker.ready;const controller=new AbortController(),pending=prepareOwnedWorkspaceViewBase(f.work,{...options(f),signal:controller.signal});pending.catch(()=>{});try{assert.ok(f.scope.ledger.diagnostics().waiting>0);controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(blocker.snapshot().status,'admitted');}finally{blocker.release();blocker.finish();await pending.then(x=>x.release(),()=>{});}assert.deepEqual(f.scope.ledger.diagnostics().used,used);
}));
test('unrecognized source proxies cannot enumerate metadata or borrow source membership',()=>ownedResumeFixture(async f=>{
 let traps=0;const value=new Proxy({},{get(){traps++;throw Error('caller metadata read');},ownKeys(){traps++;throw Error('caller metadata enumeration');}});await assert.rejects(prepareOwnedWorkspaceViewBase(value,options(f)),{name:'UnpreparableInputError'});await assert.rejects(prepareOwnedResumePresentationView(value,options(f)),{name:'UnpreparableInputError'});assert.equal(readOwnedResumeViewSource(value,f.scope),null);assert.equal(traps,0);
}));


test('original string spread semantics retain every character key under whole-string bounds',()=>ownedResumeFixture(async f=>{
 let base,purpose,restored,merged;try{base=await prepareOwnedWorkspaceViewBase(f.work,options(f));purpose=await family(f);restored=await prepareOwnedResumePresentationView(purpose.value,options(f));merged=await prepareOwnedResumeViewMerge(base.value,restored.value,options(f));assert.deepEqual(merged.view,{...f.work.state.view,...restored.view});assert.equal(merged.view[5000],'Z');assert.equal(Object.keys(merged.view).filter(key=>/^\d+$/.test(key)).length,5001);}finally{merged?.release();restored?.release();purpose?.release();base?.release();}
},{viewValue:'Z'.repeat(5001)}));


test('actual Viewer membership can capture personal view metadata without mutation permission',()=>ownedResumeFixture(async f=>{
 let base,purpose,restored,merged;try{assert.equal(f.work.roles.u,'viewer');base=await prepareOwnedWorkspaceViewBase(f.work,options(f));purpose=await family(f);restored=await prepareOwnedResumePresentationView(purpose.value,options(f));merged=await prepareOwnedResumeViewMerge(base.value,restored.value,options(f));assert.equal(purpose.commit(),true);assert.equal(merged.isCurrent(),true);assert.equal(merged.view.center,f.saved.view.center);assert.equal(merged.sourceQualified,false);assert.equal(f.work.events.length,0);}finally{merged?.release();restored?.release();purpose?.release();base?.release();}
},{viewer:true}));
