import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const fixture=()=>({data:{tracks:[{id:'source',label:'SIMULATED source',kind:'custom',source:'SIMULATED',features:[{id:'original',name:'Original row',start:10,end:20,details:{unknown:'preserved'}}]}],overlays:{custom:false}},view:{center:15,span:50}});

test('actual FeatureList ordinary inspect and explicit keyboard-accessible Frame use original callback options',async()=>{
 const f=fixture(),calls=[];await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all})=>{
  const inspect=all.find(node=>node.type==='button'&&chromeText(node).startsWith('Original row'));
  const frame=all.find(node=>node.type==='button'&&node.props['aria-label']==='Frame Original row');assert.ok(frame);
  await act(async()=>inspect.props.onClick({ctrlKey:false}));await act(async()=>frame.props.onClick({ctrlKey:false}));await act(async()=>inspect.props.onClick({ctrlKey:true}));
  assert.deepEqual(calls.map(row=>row[1]),[{zoom:false},{zoom:true},{zoom:true}]);assert.ok(calls.every(row=>row[0].details===f.data.tracks[0].features[0].details));assert.ok(all.some(node=>chromeText(node).includes('Layer hidden')));
 },{componentExport:'FeatureList'});
});

test('actual old Inspect and Frame callbacks retire after viewport/source ABA and unmount',async()=>{
 const f=fixture(),calls=[];let old;
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all,render})=>{
  old=all.filter(node=>node.type==='button'&&(chromeText(node).startsWith('Original row')||node.props['aria-label']==='Frame Original row')).map(node=>node.props.onClick);assert.equal(old.length,2);
  await render({view:{center:16,span:50}});await render({view:f.view});for(const click of old)await act(async()=>click({ctrlKey:false}));assert.equal(calls.length,0);
  const current=await render({data:{...f.data}});assert.ok(current.find(node=>node.props['aria-label']==='Frame Original row'));for(const click of old)await act(async()=>click({ctrlKey:false}));assert.equal(calls.length,0);
 },{componentExport:'FeatureList'});
 for(const click of old)click({ctrlKey:false});assert.equal(calls.length,0);
});

test('explicit Frame retains event-time scientific gate and delegates readonly/history policy to existing parent',async()=>{
 const f=fixture();let science=true,allowed=true;const accepted=[],attempts=[];
 f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]={isCurrent:()=>science,subscribe:()=>()=>{}};
 await mountedChrome('FeatureList',{...f,onSelect:(record,options)=>{attempts.push(options);if(!allowed)return false;accepted.push(record);}},async({all})=>{
  const frame=all.find(node=>node.props['aria-label']==='Frame Original row');assert.ok(frame);allowed=false;await act(async()=>frame.props.onClick({}));assert.equal(attempts.length,1);assert.equal(accepted.length,0);
  allowed=true;await act(async()=>frame.props.onClick({}));assert.equal(accepted.length,1);science=false;await act(async()=>frame.props.onClick({}));assert.equal(attempts.length,2);
 },{componentExport:'FeatureList'});
});
