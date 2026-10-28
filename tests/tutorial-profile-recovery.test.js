import test from 'node:test';
import assert from 'node:assert/strict';
import {readTutorialProfile,saveTutorialProfile,tutorialRecoveryText,replaceTutorialProfile,tutorialStorageKey,normalizeTutorialProfile} from '../shared/adaptive-tutorial.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
const memory=raw=>{const key=tutorialStorageKey('actor'),data=new Map([[key,raw]]);return {key,data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
for(const raw of ['{\r\n bad original\n', '{ "version": 99, "opaque": 900719925474099312345 }', '{"version":1,"level":"future","goals":["edit"]}', '{"version":1,"goals":["edit"],"foreign":{"number":900719925474099312345}}', '{"version":1,"goals":["future"]}', '{"version":1,"goals":["edit"],"progress":{"stepId":"future-0","completedStepIds":[]}}'])test('unsupported original is exact and ordinary save cannot replace '+raw.slice(0,35),()=>{
 const storage=memory(raw),restored=readTutorialProfile(storage,'actor');assert.equal(restored.profile,null);assert.equal(tutorialRecoveryText(restored.recovery),raw);
 assert.equal(saveTutorialProfile(storage,'actor',{goals:['pretrained']}).saved,false);assert.equal(storage.getItem(storage.key),raw);
 assert.equal(replaceTutorialProfile(storage,'foreign',{},restored.recovery).saved,false);assert.equal(replaceTutorialProfile({...storage},'actor',{},restored.recovery).saved,false);assert.equal(replaceTutorialProfile(storage,'actor',{},{}).saved,false);assert.equal(storage.getItem(storage.key),raw);
 assert.equal(replaceTutorialProfile(storage,'actor',{goals:['pretrained']},restored.recovery).saved,true);assert.deepEqual(JSON.parse(storage.getItem(storage.key)),normalizeTutorialProfile({goals:['pretrained']}));assert.equal(tutorialRecoveryText(restored.recovery),null);
 assert.equal(replaceTutorialProfile(storage,'actor',{},restored.recovery).saved,false);
});
test('changed original and denied replacement keep exact storage and require review of the current record',()=>{
 const storage=memory('{original'),receipt=readTutorialProfile(storage,'actor').recovery;storage.setItem(storage.key,'{new original');const result=replaceTutorialProfile(storage,'actor',{},receipt);assert.equal(result.saved,false);assert.equal(storage.getItem(storage.key),'{new original');assert.equal(tutorialRecoveryText(result.recovery),'{new original');
 const target={getItem:()=>'{quota original',setItem(){throw Error('quota');}},quota=readTutorialProfile(target,'actor').recovery;assert.equal(replaceTutorialProfile(target,'actor',{},quota).saved,false);assert.equal(tutorialRecoveryText(quota),'{quota original');
});
for(const raw of ['{"version":99,"version":1,"goals":["edit"]}','{"version":1,"goals":["future"],"goals":["edit"]}','{"version":99,"\\u0076ersion":1}', '{"version":1,"goals":["edit"],"progress":{"stepId":"future-0","stepId":"edit-0","completedStepIds":[]}}','{"version":1,"goals":["edit"],"progress":{"stepId":"edit-0","completedStepIds":["future-0"],"completedStepIds":[]}}'])test('duplicate known JSON members cannot hide an earlier unsupported original '+raw.slice(0,45),()=>{
 const storage=memory(raw),read=readTutorialProfile(storage,'actor');assert.equal(read.profile,null);assert.equal(tutorialRecoveryText(read.recovery),raw);assert.equal(saveTutorialProfile(storage,'actor',{}).saved,false);assert.equal(storage.getItem(storage.key),raw);
});
test('current actual goal deselection clears retired reading progress and saves a supported version-one profile',async()=>{
 const storage=memory(null);saveTutorialProfile(storage,'actor',{level:'advanced',goals:['edit','pretrained'],progress:{stepId:'edit-1',completedStepIds:['edit-0']}});
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'actor',storage},{},async f=>{
  const button=label=>f.find(node=>node.type==='button'&&text(node).trim()===label),goal=f.find(node=>node.type==='label'&&text(node).trim()==='Edit DNA and inspect consequences');
  await f.act(async()=>goal.children.find(node=>node.type==='input').props.onChange({target:{checked:false}}));await f.act(async()=>button('Preview setup').props.onClick());await f.act(async()=>button('Read guide without applying setup').props.onClick());
  const stored=readTutorialProfile(storage,'actor');assert.equal(stored.error,null);assert.equal(stored.recovery,undefined);assert.deepEqual(stored.profile.goals,['pretrained']);assert.equal(stored.profile.progress.stepId,'pretrained-0');assert.deepEqual(stored.profile.progress.completedStepIds,[]);
 });
});
test('actual guide retains corrupt original through session reading/reset and replaces only reviewed current choices, with exact download',async()=>{
 const raw='{\r\n ORIGINAL 900719925474099312345',storage=memory(raw),downloads=[];
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'actor',storage},{download:(...args)=>downloads.push(args)},async f=>{
  const button=label=>f.find(node=>node.type==='button'&&text(node).trim()===label);
  assert.equal(f.find(node=>node.type==='textarea').props.value,raw);assert.equal(button('Replace saved tutorial preferences').props.disabled,true);
  await f.act(async()=>button('Download original tutorial preferences').props.onClick());assert.equal(downloads[0][1],raw);
  await f.act(async()=>button('Reset tutorial choices').props.onClick());assert.equal(storage.getItem(storage.key),raw);
  const goal=f.find(node=>node.type==='label'&&text(node).trim()==='Use pretrained chat without training');await f.act(async()=>goal.children.find(node=>node.type==='input').props.onChange({target:{checked:true}}));
  await f.act(async()=>button('Preview setup').props.onClick());await f.act(async()=>button('Read guide without applying setup').props.onClick());assert.equal(storage.getItem(storage.key),raw);
  const review=f.find(node=>node.type==='label'&&text(node).includes('I reviewed the original')).children.find(node=>node.type==='input');await f.act(async()=>review.props.onChange({target:{checked:true}}));
  const held=button('Replace saved tutorial preferences').props.onClick;await f.act(async()=>held());assert.deepEqual(readTutorialProfile(storage,'actor').profile.goals,['pretrained']);assert.equal(f.find(node=>node.type==='textarea'),undefined);
  const saved=storage.getItem(storage.key);await f.act(async()=>held());assert.equal(storage.getItem(storage.key),saved);
 });
});
test('actual current-original review refreshes after external replacement and actor ABA rejects retained review/download callbacks',async()=>{
 const storage=memory('{first'),downloads=[];
 await mountedProviderUI('AdaptiveTutorial.jsx',{userId:'actor',storage},{download:(...args)=>downloads.push(args)},async f=>{
  const button=label=>f.find(node=>node.type==='button'&&text(node).trim()===label),review=()=>f.find(node=>node.type==='label'&&text(node).includes('I reviewed the original')).children.find(node=>node.type==='input');
  await f.act(async()=>review().props.onChange({target:{checked:true}}));storage.setItem(storage.key,'{second');await f.act(async()=>button('Replace saved tutorial preferences').props.onClick());
  assert.equal(storage.getItem(storage.key),'{second');assert.equal(f.find(node=>node.type==='textarea').props.value,'{second');assert.equal(button('Replace saved tutorial preferences').props.disabled,true);
  await f.act(async()=>review().props.onChange({target:{checked:true}}));const held=button('Replace saved tutorial preferences').props.onClick,download=button('Download original tutorial preferences').props.onClick;
  await f.render({userId:'foreign'});await f.render({userId:'actor'});await f.act(async()=>{held();download();});assert.equal(storage.getItem(storage.key),'{second');assert.deepEqual(downloads,[]);
 });
});
