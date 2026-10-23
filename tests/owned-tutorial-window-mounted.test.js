import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedTutorialMounted} from './helpers/owned-tutorial-window-mounted.js';
test('explicit owned open attaches actual guide child and focuses literal button once without setup',()=>ownedTutorialMounted(async f=>{
 assert.equal(f.value.visible,false);assert.equal(f.focuses.length,0);await f.act(async()=>f.value.open());assert.ok(f.find('H2','Make BioLens fit your task'),'actual AdaptiveTutorial child mounted');const button=f.find('BUTTON','Minimize tutorial');assert.ok(button?.isConnected);assert.ok(f.doc.activeElement===button);assert.deepEqual(f.focuses[0].options,{preventScroll:true});await f.render({});assert.equal(f.focuses.length,1);
}));
test('close before commit never focuses late guide and explicit reopen is a new current intent',()=>ownedTutorialMounted(async f=>{
 await f.act(async()=>{const token=f.value.open();f.value.close(token);});assert.equal(f.value.visible,false);assert.equal(f.focuses.length,0);await f.act(async()=>f.value.open());assert.equal(f.focuses.length,1);await f.act(async()=>f.value.close());assert.equal(f.value.visible,false);assert.equal(f.focuses.length,1);
}));
test('account owner ABA retires old open/close/toggle and does not auto-reopen',()=>ownedTutorialMounted(async f=>{
 const owner={};await f.render({owner});const old=f.value;await f.act(async()=>old.open());await f.render({owner:{}});assert.equal(f.value.visible,false);await f.render({owner});await f.act(async()=>{old.open();old.close();old.toggle();});assert.equal(f.value.visible,false);await f.act(async()=>f.value.open());const count=f.focuses.length;await f.act(async()=>old.close());assert.equal(f.value.visible,true);assert.equal(f.focuses.length,count);
}));
test('new modal suppresses focus without delayed focus when it closes; fresh explicit open may focus',()=>ownedTutorialMounted(async f=>{
 await f.render({modalOpen:true});await f.act(async()=>f.value.open());assert.equal(f.focuses.length,0);const external={isConnected:true};f.doc.activeElement=external;await f.render({modalOpen:false});assert.equal(f.focuses.length,0);assert.ok(f.doc.activeElement===external);await f.act(async()=>f.value.open());assert.equal(f.focuses.length,1);
}));
test('minimize preserves real guide subtree and never creates new focus intent',()=>ownedTutorialMounted(async f=>{
 await f.act(async()=>f.value.open());const heading=f.find('H2','Make BioLens fit your task'),count=f.focuses.length;await f.act(async()=>f.value.toggle());assert.equal(f.value.collapsed,true);assert.ok(f.find('H2','Make BioLens fit your task')===heading);assert.equal(f.focuses.length,count);await f.act(async()=>f.value.toggle());assert.equal(f.value.collapsed,false);assert.equal(f.focuses.length,count);
}));
test('current guard revocation rejects retained opener and unmount retires all literal callbacks',()=>ownedTutorialMounted(async f=>{
 let current=true;await f.render({isCurrent:()=>current});const old=f.value;current=false;await f.act(async()=>old.open());assert.equal(f.value.visible,false);current=true;await f.act(async()=>f.value.open());const count=f.focuses.length;await f.unmount();old.open();old.close();old.toggle();assert.equal(f.focuses.length,count);
}));
test('StrictMode actual guide refs focus once per current explicit open, not effect rehearsal',()=>ownedTutorialMounted(async f=>{
 await f.act(async()=>f.value.open());assert.ok(f.find('H2','Make BioLens fit your task'));assert.equal(f.focuses.length,1);await f.render({});assert.equal(f.focuses.length,1);
},{strict:true}));
test('literal prior close and toggle cannot affect a same-owner reopened guide',()=>ownedTutorialMounted(async f=>{
 await f.act(async()=>f.value.open());const old=f.value;await f.act(async()=>f.value.close());await f.act(async()=>f.value.open());const count=f.focuses.length;await f.act(async()=>{old.close();old.toggle();});assert.equal(f.value.visible,true);assert.equal(f.value.collapsed,false);assert.equal(f.focuses.length,count);
}));
test('revoked guard before mount consumes focus intent rather than stealing focus on later recovery',()=>ownedTutorialMounted(async f=>{
 let current=true;await f.render({isCurrent:()=>current});await f.act(async()=>{f.value.open();current=false;});assert.equal(f.focuses.length,0);const external={isConnected:true};f.doc.activeElement=external;current=true;await f.render({});assert.equal(f.focuses.length,0);assert.ok(f.doc.activeElement===external);await f.act(async()=>f.value.open());assert.equal(f.focuses.length,1);
}));
