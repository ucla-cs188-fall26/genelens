import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {useTranscriptContextReport} from '../src/use-transcript-context-report.js';
import {useTranscriptAuthority} from '../src/use-transcript-authority.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

// Actual production ownership hooks in one mounted React parent/child tree.
// External classification is a declared input here, not native layout proof.
const external={external:true,models:3,displayedModels:2,parts:387,geometryParts:256};
async function mount(Component,initial,run){
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:80,height:80},root=createRoot(canvas);let props=initial;
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Component,props)));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:80,height:80,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render});}
 finally{await act(async()=>root.unmount());if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
}
function reportTree(observation){
 function Child({channel,publisherKey,value,preparation}){const token=useMemo(()=>({}),[publisherKey]);useLayoutEffect(()=>{observation.publishers.push({token,channel});channel.claim(token);return()=>channel.release(token);},[channel,token]);useLayoutEffect(()=>{channel.publish(token,value,preparation);},[channel,token,value,preparation]);return null;}
 return function Parent({scope='A',publisherKey='first',value=external,preparation,strict=false}){const result=useTranscriptContextReport([scope]);observation.current=result;useLayoutEffect(()=>{observation.commits++;});const child=React.createElement(Child,{channel:result.channel,publisherKey,value,preparation});return strict?React.createElement(React.StrictMode,null,child):child;};
}
test('child initial layout claim and report reach actual parent on the first committed mount',async()=>{
 const seen={publishers:[],commits:0},Parent=reportTree(seen);await mount(Parent,{},async()=>{const {owner,...counts}=seen.current.report;assert.ok(owner);assert.deepEqual(counts,{models:3,displayedModels:2,parts:387,geometryParts:256});});
});
test('old publisher release cannot erase a newer same-owner report and equal reports do not commit-loop',async()=>{
 const seen={publishers:[],commits:0},Parent=reportTree(seen);await mount(Parent,{},async f=>{const old=seen.publishers.at(-1);const next={...external,models:4,parts:516};await f.render({publisherKey:'second',value:next});const active=seen.publishers.at(-1),count=seen.commits;await act(async()=>old.channel.release(old.token));assert.equal(seen.current.report.models,4);await act(async()=>active.channel.publish(active.token,{...next}));assert.equal(seen.commits,count);});
});
test('actor source replay and ABA owner changes reject retired claim publish and release',async()=>{
 const seen={publishers:[],commits:0},Parent=reportTree(seen);await mount(Parent,{},async f=>{const retired=seen.publishers.at(-1);for(const scope of ['other-actor','other-source','replay','A']){await f.render({scope});const current=seen.current.report;await act(async()=>{retired.channel.claim(retired.token);retired.channel.publish(retired.token,{...external,models:99});retired.channel.release(retired.token);});assert.equal(seen.current.report,current);assert.equal(seen.current.report.models,3);}});
});
test('strict child layout replay retains the current report and explicit empty-model clear has no action',async()=>{
 const seen={publishers:[],commits:0},Parent=reportTree(seen);await mount(Parent,{strict:true},async f=>{assert.equal(seen.current.report.models,3);await f.render({value:null});assert.equal(seen.current.report,null);const current=seen.publishers.at(-1);for(const invalid of [{...external,geometryParts:257},{...external,parts:1},{...external,models:NaN},{...external,external:false}])await act(async()=>current.channel.publish(current.token,invalid));assert.equal(seen.current.report,null);});
});

test('typed pending and unavailable reports preserve unknown totals and exact captured preparation without replacing successor publication',async()=>{
 const pending={external:true,schema:'biolens-transcript-preparation/1',state:'pending',models:3,displayedModels:2,parts:null,geometryParts:null},preparation={currentModel:()=>null,currentPart:()=>null,isCurrent:()=>true},seen={publishers:[],commits:0},Parent=reportTree(seen);
 await mount(Parent,{value:pending,preparation},async f=>{
  assert.equal(seen.current.report.parts,null);assert.equal(seen.current.report.state,'pending');assert.equal(seen.current.report.preparation,preparation);
  const retired=seen.publishers.at(-1);await f.render({publisherKey:'second',value:external});assert.equal(seen.current.report.parts,387);
  await act(async()=>retired.channel.publish(retired.token,pending,preparation));assert.equal(seen.current.report.parts,387);
  await f.render({value:{...pending,state:'unavailable'}});assert.equal(seen.current.report.state,'unavailable');assert.equal(seen.current.report.parts,null);
 });
});

test('pending typed protocol refuses malformed counts state and retired complete preparation while preserving legacy complete rules',async()=>{
 const pending={external:true,schema:'biolens-transcript-preparation/1',state:'pending',models:3,displayedModels:2,parts:null,geometryParts:null},seen={publishers:[],commits:0},Parent=reportTree(seen);
 await mount(Parent,{},async()=>{
  const active=seen.publishers.at(-1),before=seen.current.report;
  for(const value of [{...pending,parts:0},{...pending,geometryParts:0},{...pending,state:'complete'},{...pending,displayedModels:4},{...pending,schema:'unknown'},{...pending,models:NaN}])await act(async()=>active.channel.publish(active.token,value));
  assert.equal(seen.current.report,before);
  await act(async()=>active.channel.publish(active.token,{...external,models:4,parts:516},{currentModel:()=>null,currentPart:()=>null,isCurrent:()=>false}));assert.equal(seen.current.report,before);
 });
});

function models(version='one',gate){return transcriptContextModels([{id:'source',kind:'genes',source:'SIMULATED',sourceVersion:version,[AUTOMATIC_PRESENTATION_GATE]:gate,features:[{id:'gene',name:'Same name',start:10,end:530,strand:'-',details:{transcriptModel:{id:'TX-A',status:'noncoding',strand:'-',exons:Array.from({length:129},(_,i)=>({start:10+i*4,end:12+i*4}))}}}]}],{min:0,max:600});}
test('actual selection authority rejects retired model and part handlers across source and owner ABA',async()=>{
 const calls=[],seen={};function Owner({records,scope='A'}){seen.current=useTranscriptAuthority({models:records,scope,canInspect:()=>true,onSelect:(...args)=>calls.push(args)});return null;}
 const first=models();await mount(Owner,{records:first},async f=>{const old=seen.current,last=transcriptContextParts(first[0])[128];await act(async()=>{old.model(first[0]);old.part(last,{zoom:true});});assert.equal(calls.length,2);assert.equal(calls[1][0].id,last.id);assert.equal(calls[1][0].strand,'-');assert.deepEqual(calls.map(call=>call[1]),[{zoom:false},{zoom:true}]);await f.render({records:models('two'),scope:'B'});await act(async()=>{old.model(first[0]);old.part(last);});assert.equal(calls.length,2);await f.render({records:first,scope:'A'});await act(async()=>old.part(last));assert.equal(calls.length,2);await act(async()=>seen.current.part(last));assert.equal(calls.length,3);});
});
test('current permission and automatic gate revocation block already captured handlers without rerender',async()=>{
 let allowed=true,current=true;const gate={isCurrent:()=>current,subscribe:()=>()=>{}},records=models('one',gate),calls=[],seen={};function Owner(){seen.current=useTranscriptAuthority({models:records,scope:'A',canInspect:()=>allowed,onSelect:record=>calls.push(record)});return null;}
 let retired;await mount(Owner,{},async()=>{const authority=seen.current,part=transcriptContextParts(records[0])[128];await act(async()=>authority.part(part));assert.equal(calls.length,1);allowed=false;await act(async()=>authority.part(part));assert.equal(calls.length,1);allowed=true;current=false;await act(async()=>authority.model(records[0]));assert.equal(calls.length,1);retired=()=>authority.part(part);});current=true;retired();assert.equal(calls.length,1,'unmount retires even otherwise-current source and permission');
});
