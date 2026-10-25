import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useStagedTranscriptParts} from '../src/use-staged-transcript-parts.js';
import {useTranscriptAuthority} from '../src/use-transcript-authority.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';
const model=(id,count=2)=>({id,name:id,start:0,end:count*10+5,strand:'-',transcriptSource:{track:'genes',source:'SIMULATED',sourceVersion:'v1'},details:{transcriptModel:{id,status:'noncoding',strand:'-',exons:Array.from({length:count},(_,index)=>({start:index*10,end:index*10+5})),cdsSegments:[],stopCodonSegments:[]}}});
async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:80,height:80}),scheduler=sceneScheduler(),models=[model('selected'),model('other',129)],calls=[];let value,authority,props={scope:{},sourceOwner:{},models,sourceModels:models,displayed:[models[0]],min:0,max:10000,isCurrent:()=>true,canInspect:()=>true};
 function Probe(input){value=useStagedTranscriptParts({...input,scheduler,workQuantum:1});authority=useTranscriptAuthority({models:input.models,scope:input.scope,canInspect:input.canInspect,onSelect:(...args)=>calls.push(args),preparation:value});return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe,props)));};
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:80,height:80,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,scheduler,calls,models,get value(){return value;},get authority(){return authority;},get props(){return props;},close:async()=>act(async()=>root.render(null))});}
 finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual staged hook and authority expose independently ready selected parts without constructing unprepared action data',()=>fixture(async f=>{
 assert.equal(f.value.counts,null);assert.equal(f.authority.part({id:'missing'}),false);
 let reached=false;for(let i=0;i<100000&&f.scheduler.size;i++){await act(async()=>f.scheduler.step());if(f.value.sections[0].status==='ready'&&f.value.counts===null){reached=true;break;}}
 assert.ok(reached);const part=f.value.sections[0].parts[0],selectedAuthority=f.authority;f.authority.part(part,{zoom:true});assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],part);assert.deepEqual(f.calls[0][1],{zoom:true});
 await f.scheduler.drain();assert.equal(f.value.counts.parts,131);assert.equal(f.value.status,'ready');assert.equal(f.authority,selectedAuthority,'unrelated count completion must not retire a begun current chooser interaction');
}));

test('actual mounted old prepared handlers cannot borrow A to B to A source or view ownership',()=>fixture(async f=>{
 await f.scheduler.drain();const retired=f.authority,oldRead=f.value,part=f.value.sections[0].parts[0],originalScope=f.props.scope;
 await f.render({scope:{},min:1});retired.part(part);assert.equal(f.calls.length,0);await f.render({scope:originalScope,min:0});await f.scheduler.drain();retired.part(part);assert.equal(f.calls.length,0);assert.equal(oldRead.currentPart(part),null);
 f.authority.part(f.value.sections[0].parts[0]);assert.equal(f.calls.length,1);
 await f.render({scope:{},sourceOwner:{}});assert.equal(f.value.counts,null);await f.close();assert.equal(f.scheduler.size,0);assert.equal(f.value.currentPart(part),null);
}));

test('actual mounted permission and synchronous source revocation deny retained part dispatch without new requests',()=>fixture(async f=>{
 await f.scheduler.drain();const part=f.value.sections[0].parts[0];await f.render({canInspect:()=>false});assert.equal(f.authority.part(part),false);assert.equal(f.calls.length,0);
 await f.render({canInspect:()=>true});let live=true;await f.render({isCurrent:()=>live});const original=f.authority;live=false;assert.equal(original.part(part),false);assert.equal(f.calls.length,0);
}));

test('equivalent current callback rerender preserves prepared identity and uses the latest committed revocation guard',()=>fixture(async f=>{
 await f.scheduler.drain();const ready=f.value,part=ready.sections[0].parts[0];await f.render({isCurrent:()=>true});assert.equal(f.value,ready);assert.equal(f.scheduler.size,0);f.authority.part(part);assert.equal(f.calls.length,1);
 await f.render({isCurrent:()=>false});assert.equal(f.value,ready);assert.equal(f.authority.part(part),false);assert.equal(f.calls.length,1);
}));
