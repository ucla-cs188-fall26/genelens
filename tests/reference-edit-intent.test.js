import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {referenceEditIntent,referenceEditNotice} from '../shared/reference-edit-intent.js';

const canvas={tagName:'CANVAS'};
const press=(key,extra={})=>({key,target:canvas,currentTarget:canvas,...extra});
const browsing={browsingReference:true,canOpen:true};

test('a DNA key over a browsed reference region is read as wanting to edit it',()=>{
 for(const key of ['a','c','g','t','A','C','G','T','n','u']){
  const intent=referenceEditIntent(press(key),browsing);
  assert.equal(intent.kind,'insert',key);
  assert.equal(intent.key,key.toUpperCase());
 }
 assert.equal(referenceEditIntent(press('Delete'),browsing).kind,'remove');
 assert.equal(referenceEditIntent(press('Backspace'),browsing).kind,'remove');
});

test('keys that are not an edit never open anything',()=>{
 for(const key of ['x','1','Enter','ArrowLeft',' ','Escape','Shift','F5','.'])
  assert.equal(referenceEditIntent(press(key),browsing),null,key);
});

test('nothing opens unless a reference region is being browsed and can be opened',()=>{
 assert.equal(referenceEditIntent(press('A'),{browsingReference:false,canOpen:true}),null);
 assert.equal(referenceEditIntent(press('A'),{browsingReference:true,canOpen:false}),null);
 assert.equal(referenceEditIntent(press('A'),{}),null);
 assert.equal(referenceEditIntent(null,browsing),null);
});

test('shortcuts, composition and already-handled keys are not edit intent',()=>{
 assert.equal(referenceEditIntent(press('a',{ctrlKey:true}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{metaKey:true}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{altKey:true}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{defaultPrevented:true}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{isComposing:true}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{keyCode:229}),browsing),null);
 assert.equal(referenceEditIntent(press('a',{nativeEvent:{isComposing:true}}),browsing),null);
});

test('typing into a form control is never taken as editing the genome',()=>{
 for(const tagName of ['INPUT','TEXTAREA','SELECT'])
  assert.equal(referenceEditIntent({key:'a',target:{tagName},currentTarget:canvas},browsing),null,tagName);
 assert.ok(referenceEditIntent({key:'a',target:canvas,currentTarget:canvas},browsing));
});

test('the notice says what happened and that the keystroke was not applied',()=>{
 const insert=referenceEditNotice(referenceEditIntent(press('g'),browsing));
 assert.match(insert,/Opening this region/);
 assert.match(insert,/"G" was not inserted/);
 assert.match(insert,/select the bases/i);
 assert.match(referenceEditNotice(referenceEditIntent(press('Delete'),browsing)),/select the bases you want to remove/i);
 assert.equal(referenceEditNotice(null),null);
});

test('the scene key handler opens before the ordinary typing path, and only there',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.ok(app.includes('function openReferenceForEditIntent(event){'));
 assert.ok(app.indexOf('if(openReferenceForEditIntent(event))return;')<app.indexOf('if(!sceneOwnsTypingEvent(event)'),'the intent must be read before typing is refused');
 for(const guard of ['canOpenStream','!navigationPreview','!busy','historyIndex===null','!readOnlyProject'])
  assert.ok(app.includes(guard),guard+' must still gate opening');
 assert.ok(app.includes('openStream();'),'opening reuses the existing explicit open path');
});
