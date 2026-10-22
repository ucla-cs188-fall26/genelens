import test from 'node:test';import assert from 'node:assert/strict';
import React,{act} from 'react';import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-workspace-recovery.js',import.meta.url),'utf8');
// Execute the production hook with only its transport/browser leaves replaced.
const hook=source.replace(/^import .*;\r?\n/gm,'').replace(/\n  useEffect\(/,'\n  const {window,navigator,recoveryJournal,isSyncPaused,api}=environment;\n  const createRecoveryRetryController=options=>actualController({...options,setTimer:environment.setTimer,clearTimer:environment.clearTimer});\n  useEffect(');
const moduleSource=`import React,{useEffect,useLayoutEffect,useRef} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {createRecoveryRetryController as actualController} from ${JSON.stringify(new URL('../shared/recovery-retry-controller.js',import.meta.url).href)};
let environment;export function setup(value){environment=value;}
${hook}
export function Harness(props){const {work,user,online,syncPause,historyIndex,readOnlyProject}=props;
 const {setRecoveryCount,setRecoveryRetryStatus,accept,fail}=environment;
 const workRef=useRef(work),statusIdentity=useRef({userId:user.id}),recoveryRetry=useRef(null);workRef.current=work;environment.current=recoveryRetry;
 useWorkspaceRecovery({workspaceId:work?.id,userId:user?.id,isLive:historyIndex===null,readOnlyProject,syncPaused:syncPause.paused,workRef,statusIdentity,recoveryRetry,accept,setRecoveryCount,setRecoveryRetryStatus,setNotice:()=>{},fail});
 return null;}`;
const {Harness,setup}=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
test('actual App recovery effect preserves exhausted budget through collaboration socket close/reopen',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas),timers=new Map(),listeners=new Map();let nextTimer=0,runs=0,state;
 const environment={window:{addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}},navigator:{onLine:true},
 recoveryJournal:{list:()=>[{}],replay:async()=>{runs++;return {status:'pending',retryable:true};}},setRecoveryCount(){},setRecoveryRetryStatus:value=>state=value,isSyncPaused:()=>false,api:()=>assert.fail('unexpected API'),accept:()=>assert.fail('unexpected accept'),fail:message=>assert.fail(message),
 setTimer:(fn,delay)=>{timers.set(++nextTimer,{fn,delay});return nextTimer;},clearTimer:id=>timers.delete(id)};
 setup(environment);let props={work:{id:'workspace'},user:{id:'actor'},online:true,syncPause:{paused:false},historyIndex:null,readOnlyProject:false};
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement(Harness,props));});};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  assert.equal(runs,1);const controller=environment.current.current.controller;
  for(const delay of [1000,2000,4000]){const [id,timer]=timers.entries().next().value;assert.equal(timer.delay,delay);timers.delete(id);await act(async()=>timer.fn());}
  assert.equal(state.status,'exhausted');assert.equal(runs,4);
  for(let i=0;i<4;i++){await render({online:false});await render({online:true});}
  assert.strictEqual(environment.current.current.controller,controller);assert.equal(state.status,'exhausted');assert.equal(runs,4);assert.equal(timers.size,0);
  await act(async()=>listeners.get('online')());assert.equal(runs,5);assert.equal(state.status,'waiting');assert.equal(state.attempt,0,'real network reconnect deliberately starts a fresh episode');
 }finally{await act(async()=>root.unmount());assert.equal(timers.size,0);assert.equal(listeners.size,0);if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
