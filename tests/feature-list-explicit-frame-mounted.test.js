import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const fixture=()=>({data:{tracks:[{id:'source',label:'SIMULATED source',kind:'custom',source:'SIMULATED',features:[{id:'original',name:'Original row',start:10,end:20,details:{unknown:'preserved'}}]}],overlays:{custom:false}},view:{center:15,span:50}});
const frameName=node=>typeof node.props['aria-label']==='string'&&node.props['aria-label'].startsWith('Frame Original row');

test('actual FeatureList ordinary inspect and explicit keyboard-accessible Frame use original callback options',async()=>{
 const f=fixture(),calls=[];await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all})=>{
  const inspect=all.find(node=>node.type==='button'&&chromeText(node).startsWith('Original row'));
  const frame=all.find(node=>node.type==='button'&&frameName(node));assert.ok(frame);
  await act(async()=>inspect.props.onClick({ctrlKey:false}));await act(async()=>frame.props.onClick({ctrlKey:false}));await act(async()=>inspect.props.onClick({ctrlKey:true}));
  assert.deepEqual(calls.map(row=>row[1]),[{zoom:false},{zoom:true},{zoom:true}]);assert.ok(calls.every(row=>row[0].details===f.data.tracks[0].features[0].details));assert.ok(all.some(node=>chromeText(node).includes('Layer hidden')));
 },{componentExport:'FeatureList'});
});

test('actual old Inspect and Frame callbacks retire after viewport/source ABA and unmount',async()=>{
 const f=fixture(),calls=[];let old;
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all,render})=>{
  old=all.filter(node=>node.type==='button'&&(chromeText(node).startsWith('Original row')||frameName(node))).map(node=>node.props.onClick);assert.equal(old.length,2);
  await render({view:{center:16,span:50}});await render({view:f.view});for(const click of old)await act(async()=>click({ctrlKey:false}));assert.equal(calls.length,0);
  const current=await render({data:{...f.data}});assert.ok(current.find(frameName));for(const click of old)await act(async()=>click({ctrlKey:false}));assert.equal(calls.length,0);
 },{componentExport:'FeatureList'});
 for(const click of old)click({ctrlKey:false});assert.equal(calls.length,0);
});

test('explicit Frame retains event-time scientific gate and delegates readonly/history policy to existing parent',async()=>{
 const f=fixture();let science=true,allowed=true;const accepted=[],attempts=[];
 f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]={isCurrent:()=>science,subscribe:()=>()=>{}};
 await mountedChrome('FeatureList',{...f,onSelect:(record,options)=>{attempts.push(options);if(!allowed)return false;accepted.push(record);}},async({all})=>{
  const frame=all.find(frameName);assert.ok(frame);allowed=false;await act(async()=>frame.props.onClick({}));assert.equal(attempts.length,1);assert.equal(accepted.length,0);
  allowed=true;await act(async()=>frame.props.onClick({}));assert.equal(accepted.length,1);science=false;await act(async()=>frame.props.onClick({}));assert.equal(attempts.length,2);
 },{componentExport:'FeatureList'});
});

for(const intent of ['filter','filter-ABA','page'])test('actual same-turn '+intent+' intent retires old Frame before React commit while no-op remains usable',async()=>{
 const f=fixture(),calls=[];f.data.tracks[0].features=Array.from({length:51},(_,index)=>({...f.data.tracks[0].features[0],id:'record-'+index}));
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all,render})=>{
  const frame=all.find(frameName),input=all.find(node=>node.type==='input');await act(async()=>{input.props.onChange({target:{value:''}});frame.props.onClick({});});assert.equal(calls.length,1,'semantic no-op cannot leave current Frame dead');calls.length=0;
  const nodes=await render({}),old=nodes.find(frameName),filter=nodes.find(node=>node.type==='input');
  await act(async()=>{if(intent==='page')nodes.find(node=>node.type==='button'&&chromeText(node)==='Next records').props.onClick();else{filter.props.onChange({target:{value:'Original'}});if(intent==='filter-ABA')filter.props.onChange({target:{value:''}});}old.props.onClick({});});assert.equal(calls.length,0,'precommit callback must not borrow new navigation intent');
  const current=await render({});await act(async()=>current.find(frameName).props.onClick({}));assert.equal(calls.length,1,'fresh current action remains usable after committed intent including ABA');
 },{componentExport:'FeatureList'});
});

test('duplicate and nameless Frame accessible names identify original coordinate track and occurrence',async()=>{
 const f=fixture();f.data.tracks[0].features=[...f.data.tracks[0].features,...f.data.tracks[0].features,{id:'unnamed',start:21,end:25}];
 await mountedChrome('FeatureList',{...f,onSelect:()=>{}},async({all})=>{const labels=all.filter(node=>node.type==='button'&&node.props['aria-label']?.startsWith('Frame ')).map(node=>node.props['aria-label']);assert.equal(labels.length,3);assert.equal(new Set(labels).size,3);assert.ok(labels.every(label=>label.includes('SIMULATED source')));assert.match(labels[0],/11.*20/);assert.match(labels[2],/22.*25/);},{componentExport:'FeatureList'});
});

test('scientific gate reentry into a meaningful filter intent cannot dispatch old Frame in the same event',async()=>{
 const f=fixture(),calls=[];let reenter=null;f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]={isCurrent(){const callback=reenter;reenter=null;callback?.();return true;},subscribe:()=>()=>{}};
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all,render})=>{
  const frame=all.find(frameName),input=all.find(node=>node.type==='input');reenter=()=>input.props.onChange({target:{value:'Original'}});await act(async()=>frame.props.onClick({}));assert.equal(calls.length,0);
  const current=await render({});await act(async()=>current.find(frameName).props.onClick({}));assert.equal(calls.length,1);
 },{componentExport:'FeatureList'});
});

test('actual Mac feature Control-click remains secondary while Command and visible Frame retain original callback',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{platform:'MacIntel'}});try{const f=fixture(),calls=[];await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all})=>{const inspect=all.find(node=>node.type==='button'&&chromeText(node).startsWith('Original row')),frame=all.find(node=>node.type==='button'&&frameName(node));await act(async()=>inspect.props.onClick({button:0,ctrlKey:true}));assert.equal(calls.length,0);await act(async()=>inspect.props.onClick({button:0,metaKey:true}));await act(async()=>frame.props.onClick());assert.deepEqual(calls.map(row=>row[1]),[{zoom:true},{zoom:true}]);assert.ok(calls.every(row=>row[0].details===f.data.tracks[0].features[0].details));},{componentExport:'FeatureList'});}finally{if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
});
