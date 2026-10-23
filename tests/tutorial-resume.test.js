import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {normalizeTutorialProfile,readTutorialProfile,tutorialStorageKey} from '../shared/adaptive-tutorial.js';

const memory=()=>{const data=new Map();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node)===name);
test('progress allowlist preserves legacy profile shape and rejects foreign step IDs',()=>{
 const legacy=normalizeTutorialProfile({goals:['edit']});assert.equal('progress'in legacy,false);
 const profile=normalizeTutorialProfile({goals:['edit'],progress:{stepId:'edit-1',completedStepIds:['edit-0','research-0','edit-0'],sequence:'PRIVATE'}});
 assert.deepEqual(profile.progress,{stepId:'edit-1',completedStepIds:['edit-0']});
 assert.equal('progress'in normalizeTutorialProfile({goals:['edit'],progress:{stepId:'foreign'}}),false);
});
test('actual guide persists stable reading position and resumes without applying setup',async()=>{
 const storage=memory();let applies=0;
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',storage,initialProfile:{level:'advanced',goals:['edit']},onApply:()=>applies++},{},async f=>{
  await f.act(async()=>button(f,'Preview setup').props.onClick());await f.act(async()=>button(f,'Read guide without applying setup').props.onClick());
  await f.act(async()=>button(f,'Next step').props.onClick());
  assert.equal(readTutorialProfile(storage,'a').profile.progress.stepId,'edit-1');
 });
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',storage,onApply:()=>applies++},{},async f=>{
  assert.ok(button(f,'Resume guide'));await f.act(async()=>button(f,'Resume guide').props.onClick());
  assert.match(text(f.state.tree),/Edit and inspect/);assert.equal(applies,0);
  await f.act(async()=>button(f,'Replay guide').props.onClick());assert.match(text(f.state.tree),/Resolve the editing target/);assert.equal(applies,0);
 });
 assert.equal(storage.getItem(tutorialStorageKey('b')),null);
});
test('retired actor callbacks and held setup completion cannot write a replacement actor profile',async()=>{
 const storage=memory();let release;const held=new Promise(resolve=>release=resolve);
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',storage,initialProfile:{goals:['edit']},onApply:()=>held},{},async f=>{
  await f.act(async()=>button(f,'Preview setup').props.onClick());
  const skip=button(f,'Skip tutorial').props.onClick;let applying;
  await f.act(async()=>{applying=button(f,'Apply setup and start guide').props.onClick();});
  await f.render({userId:'b'});await f.render({userId:'a'});
  await f.act(async()=>{skip();release();await applying;});
  assert.equal(storage.getItem(tutorialStorageKey('a')),null);assert.equal(storage.getItem(tutorialStorageKey('b')),null);
 });
});
test('skipped/completed states survive reopening and replay is deliberate reading only',async()=>{
 const storage=memory();let applies=0;
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',storage,initialProfile:{level:'advanced',goals:['pretrained']},onApply:()=>applies++},{},async f=>{
  await f.act(async()=>button(f,'Preview setup').props.onClick());await f.act(async()=>button(f,'Read guide without applying setup').props.onClick());
  while(button(f,'Next step'))await f.act(async()=>button(f,'Next step').props.onClick());
  await f.act(async()=>button(f,'Finish guide').props.onClick());assert.equal(readTutorialProfile(storage,'a').profile.status,'completed');
 });
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',storage,onApply:()=>applies++},{},async f=>{
  assert.match(text(f.state.tree).replace(/\s+/g,' '),/Saved reading state: completed/);
  await f.act(async()=>button(f,'Resume guide').props.onClick());assert.equal(readTutorialProfile(storage,'a').profile.status,'completed');
  await f.act(async()=>button(f,'Skip tutorial').props.onClick());assert.equal(readTutorialProfile(storage,'a').profile.status,'skipped');assert.equal(applies,0);
 });
});
test('literal retired Preview and Change choices cannot change replacement phase',async()=>{
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'a',initialProfile:{goals:['edit']}},{},async f=>{
  const preview=button(f,'Preview setup').props.onClick;
  await f.act(async()=>preview());const change=button(f,'Change choices').props.onClick;
  await f.render({userId:'b'});await f.render({userId:'a'});
  await f.act(async()=>preview());assert.ok(button(f,'Preview setup'));assert.equal(button(f,'Change choices'),undefined);
  await f.act(async()=>button(f,'Preview setup').props.onClick());
  await f.act(async()=>change());assert.ok(button(f,'Change choices'));assert.equal(button(f,'Preview setup'),undefined);
 });
});
