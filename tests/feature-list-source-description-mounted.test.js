import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

const fixture=()=>({view:{center:15,span:100},data:{overlays:{A:false,B:true},tracks:[
 {id:'A',label:'Same source name',source:'https://example.invalid/source-A/full',kind:'custom',features:[{id:'duplicate',name:'Twin',start:10,end:20,value:0,details:{original:'A'}}]},
 {id:'B',label:'Same source name',source:'https://example.invalid/source-B/full',kind:'custom',features:[{id:'duplicate',name:'Twin',start:10,end:20,value:0,details:{original:'B'}}]},
]}});
function descriptions(all,button){
 const ids=String(button.props['aria-describedby']||'').trim().split(/\s+/).filter(Boolean);
 assert.ok(ids.length>0,'actual button needs associated visible row context');
 assert.equal(new Set(ids).size,ids.length,'ARIA IDREF list cannot repeat a target');
 return ids.map(id=>{const targets=all.filter(node=>node.props.id===id);assert.equal(targets.length,1,'each ARIA IDREF resolves exactly once');assert.notEqual(targets[0].props.hidden,true);return chromeText(targets[0]);});
}
const inspectButtons=all=>all.filter(node=>node.type==='button'&&!node.props['aria-label']&&/Twin|custom/.test(chromeText(node)));

test('ordinary duplicate evidence buttons retain names and exact dispatch while describing distinct source and visibility',async()=>{
 const f=fixture(),calls=[];await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all})=>{
  const inspect=inspectButtons(all);assert.equal(inspect.length,2);assert.equal(chromeText(inspect[0]),chromeText(inspect[1]),'existing ordinary names remain unchanged');
  const context=inspect.map(button=>descriptions(all,button).join(' '));assert.ok(context[0].includes(f.data.tracks[0].source));assert.ok(context[1].includes(f.data.tracks[1].source));assert.ok(context[0].includes('Layer hidden'));assert.ok(context[1].includes('Layer shown'));assert.notEqual(context[0],context[1]);
  const frames=all.filter(node=>node.type==='button'&&node.props['aria-label']?.startsWith('Frame Twin'));assert.equal(frames.length,2);assert.deepEqual(frames.map(button=>descriptions(all,button).join(' ')),context);
  await act(async()=>inspect[0].props.onClick({ctrlKey:false}));await act(async()=>inspect[1].props.onClick({ctrlKey:true}));assert.deepEqual(calls.map(call=>call[1]),[{zoom:false},{zoom:true}]);assert.ok(calls[0][0].details===f.data.tracks[0].features[0].details);assert.ok(calls[1][0].details===f.data.tracks[1].features[0].details);assert.equal(calls[0][0].value,0);
 },{componentExport:'FeatureList'});
});

test('nameless disabled automatic records link source context AND original stale reason for Inspect and Frame',async()=>{
 const f=fixture();f.data.tracks[0].features=[{id:'nameless',start:10,end:20}];f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]={isCurrent:()=>false,subscribe:()=>()=>{}};const calls=[];
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all})=>{
  const inspect=inspectButtons(all).find(node=>chromeText(node).startsWith('custom')),frame=all.find(node=>node.type==='button'&&node.props['aria-label']?.startsWith('Frame custom'));
  for(const button of [inspect,frame]){assert.ok(button);assert.equal(button.props.disabled,true);const context=descriptions(all,button);assert.equal(context.length,2);assert.ok(context.some(value=>value.includes(f.data.tracks[0].source)&&value.includes('Layer hidden')));assert.ok(context.some(value=>value.includes('no longer current')&&value.includes('Selection is unavailable')));await act(async()=>button.props.onClick({ctrlKey:true}));}
  assert.deepEqual(calls,[]);
 },{componentExport:'FeatureList'});
});

test('multiple actual lists have unique context/reason IDs and every button IDREF resolves locally',async()=>{
 const f=fixture();f.data.tracks[0][AUTOMATIC_PRESENTATION_GATE]={isCurrent:()=>false,subscribe:()=>()=>{}};await mountedChrome('FeatureList',{...f,onSelect(){}},async({all})=>{const inspect=inspectButtons(all);assert.equal(inspect.length,4);const ids=all.map(node=>node.props.id).filter(Boolean);assert.equal(new Set(ids).size,ids.length);for(const button of inspect)assert.equal(descriptions(all,button).length,button.props.disabled?2:1);},{componentExport:'FeatureList',wrap:(Component,props)=>React.createElement(React.Fragment,null,React.createElement(Component,props),React.createElement(Component,props))});
});

test('current page and unavailable visibility retain exact resolving row descriptions without asserting layer state',async()=>{
 const f=fixture();delete f.data.overlays;f.data.tracks=f.data.tracks.slice(0,1);f.data.tracks[0].features=Array.from({length:51},(_,index)=>({id:'record-'+index,name:'Twin',start:10,end:20,details:{ordinal:index}}));const calls=[];
 await mountedChrome('FeatureList',{...f,onSelect:(...args)=>calls.push(args)},async({all,render})=>{
  for(const button of inspectButtons(all))assert.ok(descriptions(all,button)[0].includes('Layer visibility unavailable'));
  await act(async()=>all.find(node=>node.type==='button'&&chromeText(node)==='Next records').props.onClick());const next=await render({}),inspect=inspectButtons(next);assert.equal(inspect.length,1);const context=descriptions(next,inspect[0]);assert.equal(context.length,1);assert.ok(context[0].includes(f.data.tracks[0].source));assert.ok(context[0].includes('Layer visibility unavailable'));
  await act(async()=>inspect[0].props.onClick({ctrlKey:false}));assert.equal(calls.length,1);assert.ok(calls[0][0].details===f.data.tracks[0].features[50].details);assert.deepEqual(calls[0][1],{zoom:false});
 },{componentExport:'FeatureList'});
});
