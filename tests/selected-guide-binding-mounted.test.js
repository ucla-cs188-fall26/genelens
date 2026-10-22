import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useCallback} from 'react';
import {createRoot} from '@react-three/fiber';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {discoverGuides} from '../server/optimization.js';
import {verifiedOptimizationSource} from '../shared/optimization-source.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {guidePreparationScope,guidesForPreparationTarget} from '../shared/analysis-binding.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

const sequence='A'.repeat(20)+'AGG'+'T'.repeat(24)+'CCT'+'T'.repeat(20)+'ACGT'.repeat(10);
const state={sequence,start:1000,chrom:'chrSynthetic',genome:'custom',source:'SIMULATED',sequenceRevision:{id:'synthetic-revision-A'}};
let fixtureSerial=0;

async function fixture(kind,body){
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,storage:globalThis.localStorage,fetch:globalThis.fetch};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const identity=`selected-guide-${kind}-${++fixtureSerial}`;
 const actor=createVerifiedToolActor(identity),requests=[],delayed=[];let current,root,hold=false,inputWrites=0;
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,'/api/guides','no solver/provider/document mutation is authorized');
  const input=JSON.parse(options.body);requests.push(input);
  const result=discoverGuides(input.sequence,input.offset,input.target,input.chrom);
  if(hold){hold=false;return new Promise(resolve=>delayed.push(()=>resolve({ok:true,json:async()=>result})));}
  return {ok:true,json:async()=>result};
 };
 function Consumer({selection,currentState=state}){
  const [input,setValue]=useState('{}');
  const setInput=useCallback(next=>{inputWrites++;setValue(next);},[]);
  const binding=useAnalysisBinding({workspaceId:identity,kind,state:currentState,selection,input,setInput});
  current={input:JSON.parse(input),text:input,binding};return null;
 }
 const render=async(selection,currentState=state)=>{await act(async()=>root.render(React.createElement(Consumer,{selection,currentState})));};
 try{
  root=createRoot({width:20,height:20});
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await body({render,requests,actor,identity,holdNext(){hold=true;},async release(){const release=delayed.shift();assert.ok(release);await act(async()=>release());},async unmount(){await act(async()=>root.unmount());root=null;},get inputWrites(){return inputWrites;},get current(){return current;}});
 }finally{
  if(root)await act(async()=>root.unmount());actor.retire();
  for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:previous.act,localStorage:previous.storage,fetch:previous.fetch})){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }
}

for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr'])test(`${kind}: selected target retains full-template guide scores and original positions`,async()=>{
 await fixture(kind,async f=>{
  const selection={start:2,end:18},target='chrSynthetic:1003-1018';await f.render(selection);
  assert.equal(f.current.input.targets[0].id,target);
  assert.equal(f.current.input.targets[0].coverage,kind==='population-crispr'?1:2);
  const all=discoverGuides(sequence,state.start,target,state.chrom);
  const expected=all.filter(guide=>guide.guideInterval.start<1018&&guide.guideInterval.end>1002);
  assert.ok(expected.length>0);assert.ok(all.length>expected.length,'fixture contains omitted outside-target guides');
  assert.deepEqual(f.current.input.candidates,expected,'no score, ID, PAM or genomic interval recomputation after target filtering');
  assert.equal(f.requests[0].sequence,sequence);assert.equal(f.requests[0].offset,1000);
  assert.match(f.current.binding.status,/whole.*template|template.*whole/i);
  assert.match(f.current.binding.status,/overlap/i);
  assert.equal(verifiedOptimizationSource(kind,f.current.input,state),true);
  if(kind==='population-crispr')assert.equal(f.current.input.populationGuideContext.sequence,sequence);
  const calls=f.requests.length;await f.render({start:50,end:68});
  assert.ok(f.requests.length>calls,'selection-only change recomputes target preparation');
  assert.equal(f.current.input.targets[0].id,'chrSynthetic:1051-1068');
  assert.ok(f.current.input.candidates.some(guide=>guide.strand==='-'),'actual negative-strand producer geometry remains usable');
 });
});

test('late selection, source and revision responses cannot replace newer preparation',async()=>{
 for(const change of ['selection','source','revision'])await fixture('crispr',async f=>{
  f.holdNext();await f.render({start:2,end:18});
  const next=change==='source'?{...state,source:'SIMULATED-B'}:change==='revision'?{...state,sequenceRevision:{id:'synthetic-revision-B'}}:state;
  await f.render(change==='selection'?{start:50,end:68}:{start:2,end:18},next);
  assert.equal(f.requests.length,2,`${change}-only change must reprepare`);
  const current=f.current.text,status=f.current.binding.status,writes=f.inputWrites;await f.release();
  assert.equal(f.current.text,current,change);assert.equal(f.current.binding.status,status,change);
  assert.equal(f.inputWrites,writes,'retired response must not invoke even an equal-value input setter');
 });
});

test('manual target ownership and unmounted preparation remain retired',async()=>{
 await fixture('crispr',async f=>{
  await f.render({start:2,end:18});
  const supplied={...f.current.input,targets:[{id:'manual-target',coverage:4}]};
  await act(async()=>f.current.binding.edit(JSON.stringify(supplied)));
  const original=f.current.text,calls=f.requests.length;await f.render({start:50,end:68});
  assert.equal(f.current.text,original);assert.equal(f.requests.length,calls);
  assert.match(f.current.binding.status,/pinned/i);
 });
 await fixture('crispr',async f=>{
  f.holdNext();await f.render({start:2,end:18});await f.unmount();
  const writes=f.inputWrites;await f.release();assert.equal(f.inputWrites,writes);
 });
});

test('late actor response is rejected even when same component and source survive A-B-A',async()=>{
 await fixture('crispr',async f=>{
  f.holdNext();await f.render({start:2,end:18});
  await act(async()=>f.actor.activate('selected-guide-other-actor'));
  await f.render({start:50,end:68});
  const current=f.current.text;await f.release();assert.equal(f.current.text,current);
  await act(async()=>f.actor.activate(f.identity));
  assert.equal(f.current.input.targets[0].id,'chrSynthetic:1051-1068');
 });
});

test('manual/imported target data remains pinned across selected-range changes',async()=>{
 await fixture('crispr',async f=>{
  await f.render({start:2,end:18});
  const supplied={targets:[{id:'deliberate-external-target',coverage:3}],candidates:[{id:'external-guide',targets:['deliberate-external-target']}]};
  await act(async()=>f.current.binding.edit(JSON.stringify(supplied),true));
  const original=f.current.text,calls=f.requests.length;await f.render({start:50,end:68});
  assert.equal(f.current.text,original);assert.equal(f.requests.length,calls);
  assert.match(f.current.binding.status,/pinned/i);
 });
});

test('no-selection and invalid-selection scopes explicitly retain existing whole-construct strategy',async()=>{
 await fixture('crispr',async f=>{
  await f.render(undefined);assert.match(f.current.binding.status,/whole/i);
  const expected=discoverGuides(sequence,1000,`chrSynthetic:1001-${1000+sequence.length}`,'chrSynthetic');
  assert.deepEqual(f.current.input.candidates,expected);
  await f.render({start:-1,end:10});
  assert.match(f.current.binding.status,/invalid|outside/i);
  assert.match(f.current.binding.status,/whole/i);
  assert.deepEqual(f.current.input.candidates,expected);
 });
});

test('target filtering is half-open guide overlap, never PAM-only or guessed position',()=>{
 const target=guidePreparationScope(state,{start:20,end:23});
 const records=[
  {id:'pam-only',guideInterval:{start:1000,end:1020},pamInterval:{start:1020,end:1023}},
  {id:'left-overlap',guideInterval:{start:1019,end:1021},strand:'-'},
  {id:'right-touch',guideInterval:{start:1023,end:1043}},
  {id:'unknown-geometry',position:1021},
  {id:'invalid-geometry',guideInterval:{start:1022,end:1021}}
 ];
 assert.deepEqual(guidesForPreparationTarget(records,target),[records[1]]);
 assert.deepEqual(records.map(record=>record.id),['pam-only','left-overlap','right-touch','unknown-geometry','invalid-geometry']);
});

test('verified actor retirement blocks new preparation and old completion until explicit B activation',async()=>{
 await fixture('crispr',async f=>{
  f.holdNext();await f.render({start:2,end:18});
  assert.equal(f.requests.length,1);
  await act(async()=>f.actor.activate(null));
  assert.equal(f.requests.length,1,'null actor is not authority to start a new guide request');
  const writes=f.inputWrites;await f.release();
  assert.equal(f.inputWrites,writes,'retired A completion cannot write while unverified');
  await act(async()=>f.actor.activate('verified-explicit-B'));
  assert.equal(f.requests.length,2,'verified B deliberately re-enables current preparation');
  assert.equal(f.current.input.targets[0].id,'chrSynthetic:1003-1018');
 });
});

test('strict actor availability distinguishes null from epoch and generic compatibility remains permissive',()=>{
 const strict=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:()=>null,setItem(){}})});
 assert.equal(strict.actorAvailable(),false);strict.activateActor('A');assert.equal(strict.actorAvailable(),true);
 strict.activateActor(null);assert.equal(strict.actorAvailable(),false);strict.activateActor('A');assert.equal(strict.actorAvailable(),true);
 const generic=createWorkspaceFieldStore({storage:()=>({getItem:()=>null,setItem(){}})});
 assert.equal(generic.actorAvailable(),true);assert.throws(()=>generic.activateActor(null),/actor-scoped/);assert.equal(generic.actorAvailable(),true);
});
