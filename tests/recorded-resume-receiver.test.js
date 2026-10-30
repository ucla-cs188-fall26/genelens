import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedResumeFixture,zero} from './helpers/owned-resume-fixture.js';
import {prepareOwnedResumeRecovery} from '../src/owned-recorded-display-state.js';
import {prepareOwnedResumePresentation} from '../src/owned-resume-presentation.js';
import {createRecordedAppDisplayReceiver,isOwnedRecordedAppDisplayReceipt} from '../src/recorded-app-display-receiver.js';
const options=f=>({scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve()});
test('actual resume family preholds both metadata consumers before commit without becoming biological display authority',()=>ownedResumeFixture(async f=>{
 let root,family,receipt,app,scene;const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
 try{root=await prepareOwnedResumeRecovery(f.work,options(f));family=await prepareOwnedResumePresentation(root.value,options(f));receipt=await receiver.acquireResumePresentation(family,{scope:f.scope});assert.equal(isOwnedRecordedAppDisplayReceipt(receipt,family.value,f.scope),true);assert.equal(receipt.publish(),false);assert.equal(receiver.isFamilyCurrent(receipt),false);assert.equal(family.commit(),true);assert.equal(receipt.publish(),true);assert.equal(receiver.read(receipt),null);assert.equal(receiver.capture(receipt,'app'),null);app=receiver.captureFamily(receipt,'app');scene=receiver.captureFamily(receipt,'scene');assert.equal(app.saved,root.saved);assert.equal(app.state,null);family.completePublication();root.completePublication();await f.append();assert.equal(app.isCurrent(),true);assert.equal(receiver.isFamilyCurrent(receipt),true);assert.equal(scene.saved.selected.unknown.whole[0],'KEEP');
 f.authRef.current={phase:'guest',userId:null};f.owner.retire();f.governor.dispose();assert.equal(app.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);app.release();assert.equal(app.saved,null);app=null;assert.ok(f.governor.diagnostics().used.retainedBytes>0);scene.release();scene=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{app?.release();scene?.release();receipt?.abandon();receiver.retire();family?.release();root?.release();}
}));
test('resume receiver refuses DTO, wrong scope and display-origin substitution',()=>ownedResumeFixture(async f=>{
 let root,family;const receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});try{root=await prepareOwnedResumeRecovery(f.work,options(f));family=await prepareOwnedResumePresentation(root.value,options(f));await assert.rejects(receiver.acquireResumePresentation({value:{}},{scope:f.scope}),{name:'AbortError'});await assert.rejects(receiver.acquireResumePresentation(family,{scope:{...f.scope}}),{name:'AbortError'});await assert.rejects(receiver.acquireRecordedDisplay(family,{scope:f.scope}),{name:'AbortError'});}finally{receiver.retire();family?.release();root?.release();}
}));

test('actual App and Canvas metadata consumers acknowledge view-only recovery independently',()=>ownedResumeFixture(async f=>{
 const React=await import('react'),{createRoot,extend}=await import('@react-three/fiber'),{Group}=await import('three'),{useRecordedResumeConsumer}=await import('../src/use-recorded-app-display-receiver.js');extend({Group});const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let root,family,receipt;const mounted=[],receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});function Consumer({kind}){useRecordedResumeConsumer(receiver,receipt,kind);return React.createElement('group');}
 try{root=await prepareOwnedResumeRecovery(f.work,options(f));family=await prepareOwnedResumePresentation(root.value,options(f));receipt=await receiver.acquireResumePresentation(family,{scope:f.scope});family.commit();receipt.publish();family.completePublication();root.completePublication();f.authRef.current={phase:'guest',userId:null};f.owner.retire();f.governor.dispose();
 for(const kind of ['app','scene']){const canvas={width:10,height:10},renderRoot=createRoot(canvas);mounted.push(renderRoot);await renderRoot.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await React.act(async()=>renderRoot.render(React.createElement(Consumer,{kind})));if(kind==='app')assert.ok(f.governor.diagnostics().used.retainedBytes>0,'App empty commit cannot acknowledge Canvas metadata');}
 assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{for(const renderRoot of mounted)await React.act(async()=>renderRoot.unmount());receipt?.abandon();receiver.retire();family?.release();root?.release();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));
