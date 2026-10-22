import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/use-workspace-jobs.js',import.meta.url),'utf8');
const hooks=source.slice(source.indexOf('export function useWorkspaceJobLifecycle'));
const {setup,useWorkspaceJobLifecycle,useWorkspaceJobs}=await import('data:text/javascript;base64,'+Buffer.from(`import {useEffect,useLayoutEffect,useSyncExternalStore} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {workspaceFieldStore} from ${JSON.stringify(new URL('../src/workspace-field-owner.js',import.meta.url).href)};let workspaceJobs;export function setup(value){workspaceJobs=value;}\n${hooks}`).toString('base64'));

test('actual current-workspace lifecycle discovers a later collaborator job from empty idle without reopening a panel',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const verified=createVerifiedToolActor('verified-A');
 const calls=[],timers=new Map(),scheduled=[];let next=0,later=false,current,root;
 const service=createWorkspaceJobService({canDiscover:userId=>workspaceFieldStore.actorAvailable(userId),request:async(url,body)=>{
  assert.equal(body,undefined,'monitor may only read existing identities');calls.push(url);
  if(url.endsWith('/alphafold/jobs'))return later?[{id:'collaborator-job',status:'running'}]:[];
  if(url.endsWith('/alphafold/jobs/collaborator-job'))return {id:'collaborator-job',status:'completed'};
  return url.endsWith('/computation-policies')?{runs:[]}:[];
 },schedule:(fn,wait)=>{const id=++next;timers.set(id,{fn,wait});scheduled.push({fn,wait});return id;},unschedule:id=>timers.delete(id)});
 setup(service);
 function Consumer({panel=true,userId='verified-A',workspaceId='current',replay=false}){
  useWorkspaceJobLifecycle(workspaceId,replay,userId);
  return panel?React.createElement(Panel):null;
 }
 function Panel(){current=useWorkspaceJobs('current');return null;}
 async function render(props={}){if(Object.hasOwn(props,'userId'))verified.activate(props.userId);await act(async()=>root.render(React.createElement(Consumer,props)));}
 async function tick(){const [id,timer]=timers.entries().next().value;timers.delete(id);await act(async()=>{timer.fn();await new Promise(resolve=>setImmediate(resolve));});return timer;}
 try{
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render();assert.equal(calls.length,4);assert.equal(current.jobs.length,0);
  assert.equal(timers.size,1,'empty current workspace retains one bounded discovery timer');
  assert.equal([...timers.values()][0].wait,60000);
  await render({panel:false});assert.equal(timers.size,1,'closing Activity is not Stop monitoring');
  later=true;await tick();assert.equal(service.snapshot('current').jobs[0].id,'collaborator-job');
  assert.equal(timers.size,1);assert.equal([...timers.values()][0].wait,10000,'existing active polling remains10s');
  await tick();assert.equal(service.snapshot('current').jobs[0].status,'completed');
  assert.equal([...timers.values()][0].wait,60000,'terminal current workspace resumes idle discovery');
  await act(async()=>service.stop('current'));assert.equal(timers.size,0);
  const before=calls.length;await render();assert.equal(calls.length,before,'reopening panel does not undo explicit stop');
  await act(async()=>service.resumeWorkspace('current'));assert.equal(timers.size,1);
  const retired=[...timers.values()][0].fn;await render({replay:true});assert.equal(timers.size,0);retired();assert.equal(calls.length,before+4);
  await render({replay:false});assert.equal(timers.size,1);
  const actorRetired=[...timers.values()][0].fn;await render({userId:null});const count=calls.length;actorRetired();assert.equal(calls.length,count);assert.equal(timers.size,0);
  later=false;await render({userId:'verified-B'});assert.equal(timers.size,1);
  await act(async()=>root.unmount());root=null;assert.equal(timers.size,0,'lifecycle owner unmount retires idle discovery');
  const last=scheduled.at(-1).fn;last();assert.equal(timers.size,0);
 }finally{
  if(root)await act(async()=>root.unmount());service.dispose();verified.retire();
  if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;
 }
});
