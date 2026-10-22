import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/use-workspace-jobs.js',import.meta.url),'utf8');
const hooks=source.slice(source.indexOf('export function useWorkspaceJobLifecycle'));
const moduleSource=`import {useEffect,useLayoutEffect,useSyncExternalStore} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {workspaceFieldStore} from ${JSON.stringify(new URL('../src/workspace-field-owner.js',import.meta.url).href)};let workspaceJobs;export function setup(value){workspaceJobs=value;}\n${hooks}`;
const {setup,useWorkspaceJobLifecycle,useWorkspaceJobs}=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));

test('mounted actor A to B to A retires held reads and resubscribes same-workspace status',{timeout:4000},async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const verified=createVerifiedToolActor('A');
 let release;const held=new Promise(resolve=>{release=resolve});let actor='A',hold=true;const requests=[],timers=new Set(),seen=[];
 const service=createWorkspaceJobService({canDiscover:userId=>workspaceFieldStore.actorAvailable(userId),request:async(url,body)=>{assert.equal(body,undefined);const owner=actor;requests.push({owner,url});if(hold)await held;return url.endsWith('/computation-policies')?{runs:[]}:url.endsWith('/jobs')?[{id:owner,status:'running'}]:[];},schedule:fn=>{timers.add(fn);return fn;},unschedule:fn=>timers.delete(fn)});setup(service);
 const canvas={width:20,height:20},root=createRoot(canvas);let pending;
 function Probe({userId,workspaceId='same',replay=false}){useWorkspaceJobLifecycle(workspaceId,replay,userId);const value=useWorkspaceJobs(workspaceId);seen.push(value);return null}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{
  await act(async()=>root.render(React.createElement(Probe,{userId:'A'})));pending=service.ensure('same');
  actor='B';hold=false;verified.activate('B');await act(async()=>root.render(React.createElement(Probe,{userId:'B'})));
  assert.equal(seen.at(-1).jobs[0].id,'B');
  actor='A';verified.activate('A');await act(async()=>root.render(React.createElement(Probe,{userId:'A'})));
  const fresh=seen.at(-1);assert.equal(fresh.jobs[0].id,'A');const count=seen.length;
  await act(async()=>{release();await pending});assert.equal(seen.length,count);assert.equal(seen.at(-1),fresh);
  await act(async()=>service.stop('same'));assert.equal(seen.at(-1).monitoringPaused,true);
  const before=requests.length;await act(async()=>root.render(React.createElement(Probe,{userId:'A',replay:true})));await act(async()=>root.render(React.createElement(Probe,{userId:'A',replay:false})));assert.equal(requests.length,before);assert.equal(seen.at(-1).monitoringPaused,true);
 }finally{release();if(pending)await pending;await act(async()=>root.unmount());service.dispose();verified.retire();if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous}
});

test('production App supplies actual account identity and binding precedes passive monitoring',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.ok(app.includes('useWorkspaceJobLifecycle(work?.id,historyIndex!==null,user?.id)'));
 assert.ok(source.includes('useLayoutEffect(()=>{workspaceJobs.bindActor(available?userId:null,actorEpoch);},[userId,available,actorEpoch])'));
 assert.ok(source.includes('workspaceFieldStore.actorAvailable(userId)'));
 assert.ok(source.indexOf('useLayoutEffect(()=>')<source.indexOf('  useEffect(() =>'));
});
