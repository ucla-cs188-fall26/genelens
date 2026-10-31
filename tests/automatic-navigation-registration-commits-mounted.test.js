import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useActualHook} from './helpers/actual-automatic-input-hook.js';
import {useNavigationLayerRegistration} from '../src/use-navigation-layer-registration.js';
// Actual exported Automatic hook body and original registration, not a reader DTO.
// Paused/no-layer settings execute no science; only diagnostic publication measured.
async function fixture(run){
 const old={Worker:globalThis.Worker,window:globalThis.window,act:globalThis.IS_REACT_ACT_ENVIRONMENT};let current=true,sourceCurrent=true,parentCommits=0,analysis,registration;
 const taskOwner={},planOwner={},isCurrent=()=>current,isSourceCurrent=()=>sourceCurrent;let props={state:{genome:'custom',chrom:'construct',start:0,sequence:'ACGT',reference:'ACGT',sourceVersion:'v1'},owner:'workspace',taskOwner,settings:{motifs:false,orfs:false,guides:false,primers:false,paused:true,suppressTranscriptLayer:true},isSourceCurrent,navigationPlanOwner:planOwner};
 function Child({input,publish}){analysis=useActualHook(input);React.useLayoutEffect(()=>publish(analysis.navigationLayers),[analysis.navigationLayers,publish]);return null;}
 function Parent({input}){registration=useNavigationLayerRegistration({owner:input.taskOwner,isCurrent});React.useLayoutEffect(()=>{parentCommits++;});return React.createElement(Child,{input,publish:registration.publish});}
 const canvas={width:10,height:10},root=createRoot(canvas);let closed=false;
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Parent,{input:props})));};
 try{globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window={};globalThis.Worker=class{constructor(){throw Error('Paused metadata case must not construct Worker');}};await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({get commits(){return parentCommits;},get value(){return analysis;},get reader(){return registration.reader;},get props(){return props;},render,setSourceCurrent(value){sourceCurrent=value;},retire(){current=false;},async close(){await act(async()=>root.unmount());closed=true;}});
 }finally{if(!closed)await act(async()=>root.unmount());for(const [key,value]of Object.entries({Worker:old.Worker,window:old.window,IS_REACT_ACT_ENVIRONMENT:old.act})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
test('actual empty Automatic metadata stays scoped without redundant registration commits or weakened source guards',()=>fixture(async f=>{
 const before=f.commits,old=f.reader,first=old.read();assert.deepEqual(first,{known:true,complete:true,empty:true,layers:[]});
 await f.render({state:{...f.props.state,start:1}});assert.equal(f.commits-before,1,'source-independent zero-layer plan needs only original caller commit');assert.equal(old.isCurrent(),true);assert.equal(f.reader,old);assert.deepEqual(f.reader.read(),first);assert.equal(f.value.status,'paused');
 f.setSourceCurrent(false);assert.equal(f.reader.isCurrent(),false,'original raw source guard remains immediate');assert.equal(f.reader.read(),null);f.setSourceCurrent(true);assert.deepEqual(f.reader.read(),first);
 const active=f.reader;await f.render({enabled:false});assert.equal(active.isCurrent(),false);assert.deepEqual(f.reader.read(),{known:false,complete:false,empty:false,layers:[]});await f.render({enabled:true});assert.deepEqual(f.reader.read(),first);const emptyBeforeLayer=f.reader,emptySettings=f.props.settings;await f.render({settings:{...emptySettings,motifs:true}});assert.equal(emptyBeforeLayer.isCurrent(),false);assert.equal(f.reader.read().empty,false);assert.equal(f.reader.read().layers[0].id,'motifs');await f.render({settings:emptySettings});assert.equal(emptyBeforeLayer.isCurrent(),false,'empty->nonempty->empty cannot revive old captured reader');assert.deepEqual(f.reader.read(),first);const beforePlan=f.reader;await f.render({navigationPlanOwner:{}});assert.equal(beforePlan.isCurrent(),false,'settings/selection plan changes retire scope');
 const previousOwner=f.reader;await f.render({taskOwner:{}});assert.equal(previousOwner.isCurrent(),false);assert.deepEqual(f.reader.read(),first);
 f.retire();assert.equal(f.reader.isCurrent(),false);assert.equal(f.reader.read(),null);
}));
