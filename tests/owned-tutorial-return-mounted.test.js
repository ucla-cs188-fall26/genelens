import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedTutorialMounted} from './helpers/owned-tutorial-window-mounted.js';
const fixture=run=>ownedTutorialMounted(run,{withRoot:true});
test('intentional guide close returns once to exact current connected scoped invoker',()=>fixture(async f=>{
 const invoker=f.find('BUTTON','Fixture invoker');invoker.focus();await f.act(async()=>f.value.open());assert.ok(f.find('H2','Make BioLens fit your task'));await f.act(async()=>f.value.close());await f.flush();assert.ok(f.doc.activeElement===invoker);assert.deepEqual(f.focuses.at(-1).options,{preventScroll:true});
}));
test('disconnected guide invoker uses only existing helper explicit scoped fallback',()=>fixture(async f=>{
 const invoker=f.find('BUTTON','Fixture invoker');invoker.focus();await f.act(async()=>f.value.open());invoker.isConnected=false;await f.act(async()=>f.value.close());await f.flush();assert.ok(f.doc.activeElement===f.find('BUTTON','Fixture scoped fallback'));
}));
test('guide close does not steal unrelated current focus',()=>fixture(async f=>{
 f.find('BUTTON','Fixture invoker').focus();await f.act(async()=>f.value.open());const other=f.find('BUTTON','Fixture scoped fallback');other.focus();const count=f.focuses.length;await f.act(async()=>f.value.close());await f.flush();assert.ok(f.doc.activeElement===other);assert.equal(f.focuses.length,count);
}));
test('owner replacement retires held guide return before it can focus old invoker',()=>fixture(async f=>{
 f.find('BUTTON','Fixture invoker').focus();await f.act(async()=>f.value.open());await f.act(async()=>f.value.close());await f.render({owner:{}});const external={isConnected:true};f.doc.activeElement=external;const count=f.focuses.length;await f.flush();assert.ok(f.doc.activeElement===external);assert.equal(f.focuses.length,count);
}));
test('reopened guide invalidates prior queued return and remains focused',()=>fixture(async f=>{
 f.find('BUTTON','Fixture invoker').focus();await f.act(async()=>f.value.open());await f.act(async()=>f.value.close());await f.act(async()=>f.value.open());const target=f.doc.activeElement,count=f.focuses.length;await f.flush();assert.ok(f.doc.activeElement===target);assert.equal(f.focuses.length,count);
}));
test('modal overlap and missing visible scoped fallback never invent return destination',()=>fixture(async f=>{
 f.find('BUTTON','Fixture invoker').focus();await f.act(async()=>f.value.open());await f.render({modalOpen:true});const external={isConnected:true};f.doc.activeElement=external;const count=f.focuses.length;await f.act(async()=>f.value.close());await f.flush();assert.ok(f.doc.activeElement===external);assert.equal(f.focuses.length,count);
}));
