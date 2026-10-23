import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedTutorialMounted} from './helpers/owned-tutorial-window-mounted.js';
import {tutorialAppBridgeSource} from './helpers/tutorial-app-bridge-source.js';
const fixture=run=>ownedTutorialMounted(run,{appBridge:true});
test('actual App supplies its workspace root to the guide owned-return controller',async()=>{
 const actual=await tutorialAppBridgeSource();assert.match(actual.body,/useOwnedTutorialWindow\(\{[^;]*rootRef:workspaceRoot/);
});
test('actual App hook declarations/opener/guide props focus current real guide and preserve close/reopen tokens',()=>fixture(async f=>{
 assert.equal(f.value.visible,false);assert.equal(f.focuses.length,0);await f.act(async()=>f.value.open());assert.ok(f.find('H2','Make BioLens fit your task'),'actual AdaptiveTutorial reached');assert.ok(f.doc.activeElement===f.find('BUTTON','Minimize tutorial'));const prior=f.value;await f.act(async()=>prior.close());assert.equal(f.value.visible,false);await f.act(async()=>f.value.open());const count=f.focuses.length;await f.act(async()=>{prior.close();prior.toggle();});assert.equal(f.value.visible,true);assert.equal(f.value.collapsed,false);assert.equal(f.focuses.length,count);
}));
test('actual App auth/workspace/generation guard rejects old opener before render and account ABA does not reopen',()=>fixture(async f=>{
 const old=f.value,session=f.bridge.authIdentity.current,user=f.bridge.user;f.bridge.authIdentity.current={phase:'verified'};await f.act(async()=>old.open());assert.equal(f.focuses.length,0);await f.render({});assert.equal(f.value.visible,false);f.bridge.authIdentity.current=session;await f.render({});await f.act(async()=>old.open());assert.equal(f.value.visible,false);
 await f.act(async()=>f.value.open());const count=f.focuses.length;f.bridge.user={id:'SIMULATED-b'};f.bridge.statusIdentity.current={userId:'SIMULATED-b'};await f.render({});assert.equal(f.value.visible,false);f.bridge.user=user;f.bridge.statusIdentity.current={userId:user.id};await f.render({});await f.act(async()=>old.open());assert.equal(f.value.visible,false);assert.equal(f.focuses.length,count);
 const fresh=f.value;f.bridge.loadGeneration.current++;await f.act(async()=>fresh.open());assert.equal(f.value.visible,false);await f.render({});const work={id:'SIMULATED-other-work'};f.bridge.workRef.current=work;f.bridge.work=work;await f.render({});await f.act(async()=>fresh.open());assert.equal(f.value.visible,false);
}));
test('actual App modal overlap is inert and cannot turn into delayed guide focus after closing',()=>fixture(async f=>{
 f.bridge.modal='SIMULATED-dialog';await f.render({});await f.act(async()=>f.value.open());assert.equal(f.focuses.length,0);const aside=f.nodes.find(n=>n.tagName==='ASIDE');assert.equal(aside.props.inert,true);assert.equal(aside.props['aria-hidden'],true);const external={isConnected:true};f.doc.activeElement=external;f.bridge.modal=null;await f.render({});assert.equal(f.focuses.length,0);assert.ok(f.doc.activeElement===external);await f.act(async()=>f.value.open());assert.equal(f.focuses.length,1);
}));
