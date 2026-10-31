import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceResume} from '../src/use-workspace-resume.js';
test('actual original 250ms resume writer cannot overwrite a claimed document handoff target',async()=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,oldStorage=globalThis.localStorage,originalTimer=globalThis.setTimeout,originalClear=globalThis.clearTimeout,values=new Map(),timers=[];let root;const control={current:null};globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};globalThis.setTimeout=(callback,delay,...args)=>delay===250?(timers.push(callback),{owned:true}):originalTimer(callback,delay,...args);globalThis.clearTimeout=timer=>{if(!timer?.owned)originalClear(timer);};
 const work={id:'old-work',revision:3,state:{sequence:'ACGT',genome:'custom',chrom:'original',start:0}},options={reloadWriterRef:control,userId:'u',work,historyIndex:null,view:{},range:null,selected:null,localBrowse:null,unresolvedResume:null,resumedWorkspace:{current:{userId:'u',workspaceId:'old-work'}},viewRef:{current:{}},setView(){},setRange(){},setSelected(){},setLocalBrowse(){},setUnresolvedResume(){},setNotice:assert.fail};
 function Probe(){useWorkspaceResume(options);return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));assert.equal(timers.length,1);const restore=control.current();values.set('biolens:resume:u',JSON.stringify({workspaceId:'new-work'}));timers[0]();assert.deepEqual(JSON.parse(values.get('biolens:resume:u')),{workspaceId:'new-work'});assert.equal(values.has('biolens:resume:u:old-work'),false);restore();timers[0]();assert.deepEqual(JSON.parse(values.get('biolens:resume:u')),{workspaceId:'old-work'},'Failed handoff restores the exact original writer');
 }finally{if(root)await act(async()=>root.unmount());globalThis.setTimeout=originalTimer;globalThis.clearTimeout=originalClear;globalThis.localStorage=oldStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
