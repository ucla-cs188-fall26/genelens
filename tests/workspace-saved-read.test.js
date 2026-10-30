import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createSavedWorkspaceReader,useWorkspaceSavedRead} from '../src/use-workspace-saved-read.js';
const require=createRequire(import.meta.url),deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function fixture(){const calls=[],state={sequence:'ACGT'},work={id:'A',revision:1,state},draft={sequence:'TCGT'},selection={start:1,end:3},owner={current:{alive:true}},workRef={current:work},statusIdentity={current:{userId:'u'}},loadGeneration={current:4};let history=null,request=async()=>{throw Object.assign(Error('Saved view unavailable'),{status:503});};const options={owner,workRef,statusIdentity,loadGeneration,readHistory:()=>history,readAccept:()=>value=>{calls.push(['accept',value]);workRef.current=value;},setStatus:value=>calls.push(['status',value]),request:async(...args)=>{calls.push(['GET',...args]);return request(...args);}};return {calls,options,workRef,statusIdentity,loadGeneration,owner,work,draft,selection,set history(value){history=value;},set request(value){request=value;},create:()=>createSavedWorkspaceReader(options),input:{workspaceId:'A',userId:'u',generation:4}};}

test('saved read 503 preserves document draft selection and one explicit same-target GET retry accepts saved head',async()=>{
 const f=fixture(),reader=f.create();assert.equal((await reader.readSavedWorkspace(f.input)).status,'unavailable');assert.equal(f.workRef.current,f.work);assert.equal(f.draft.sequence,'TCGT');assert.deepEqual(f.selection,{start:1,end:3});const saved={...f.work,revision:2};f.request=async()=>saved;assert.equal((await reader.retrySavedWorkspace()).status,'available');assert.deepEqual(f.calls.filter(c=>c[0]==='GET'),[['GET','/workspaces/A'],['GET','/workspaces/A']]);assert.equal(f.workRef.current,saved);assert.equal(f.owner.current.issue,null);assert.equal(f.calls.at(-1)[1],null);
});
test('saved read guards current actor workspace navigation replay and request identity before publication',async()=>{
 for(const change of ['actor','workspace','navigation','replay','unmount']){const f=fixture(),gate=deferred();f.request=()=>gate.promise;const pending=f.create().readSavedWorkspace(f.input);if(change==='actor')f.statusIdentity.current.userId='other';if(change==='workspace')f.workRef.current={id:'B'};if(change==='navigation')f.loadGeneration.current++;if(change==='replay')f.history=2;if(change==='unmount')f.owner.current.alive=false;gate.resolve({...f.work,revision:2});assert.equal((await pending).status,'obsolete');assert.equal(f.calls.some(c=>c[0]==='accept'),false,change);}
 const f=fixture(),old=deferred();f.request=()=>old.promise;const reader=f.create(),first=reader.readSavedWorkspace(f.input);f.request=async()=>({...f.work,revision:3});await reader.readSavedWorkspace(f.input);old.reject(Error('Old read failed'));assert.equal((await first).status,'obsolete');assert.equal(f.workRef.current.revision,3);assert.equal(f.owner.current.issue,null);
});
test('current failures retain exact status and wrong target never adopts; socket-only predicate retires old callback',async()=>{
 const f=fixture();f.request=async()=>{throw Object.assign(Error('Permission denied'),{status:401});};await f.create().readSavedWorkspace(f.input);assert.equal(f.calls.at(-1)[1].httpStatus,401);f.request=async()=>({id:'wrong',revision:2});await f.create().readSavedWorkspace(f.input);assert.match(f.calls.at(-1)[1].message,/does not match/);assert.equal(f.workRef.current,f.work);
 const gate=deferred();let connected=true;f.request=()=>gate.promise;const pending=f.create().readSavedWorkspace({...f.input,isCurrent:()=>connected});connected=false;gate.reject(Error('old socket'));assert.equal((await pending).status,'obsolete');assert.equal(f.owner.current.issue,null);
});

test('a generic AbortError with the source message is still retryable after a newer head',async()=>{
 const f=fixture(),gate=deferred(),reader=f.create(),error=new DOMException('Workspace source publication retired.','AbortError');
 f.request=()=>gate.promise;const pending=reader.readSavedWorkspace({...f.input,reason:'socket-sync'});f.workRef.current={...f.work,revision:2};gate.reject(error);
 const outcome=await pending;assert.equal(outcome.status,'unavailable');assert.equal(outcome.error,error);assert.equal(f.calls.at(-1)[1].status,'unavailable');assert.ok(f.owner.current.issue);
 const latest={...f.work,revision:3};f.request=async()=>latest;assert.equal((await reader.retrySavedWorkspace()).status,'available');assert.equal(f.workRef.current,latest);assert.equal(f.calls.filter(call=>call[0]==='GET').length,2);
});

test('same actor in a replacement auth session cannot adopt the old saved-read result',async()=>{
 const f=fixture(),gate=deferred(),authIdentity={current:{phase:'verified',userId:'u'}};f.options.authIdentity=authIdentity;f.request=()=>gate.promise;
 const reader=f.create(),pending=reader.readSavedWorkspace(f.input);authIdentity.current={phase:'verified',userId:'u'};gate.resolve({...f.work,revision:2});
 assert.equal((await pending).status,'obsolete');assert.equal(f.workRef.current,f.work);assert.equal(f.calls.some(call=>call[0]==='accept'),false);assert.equal(f.calls.at(-1)[1],null);assert.equal(f.owner.current.issue,null);
});
test('retry is same-turn singleflight and explicit destination does not overwrite original until valid read',async()=>{
 const f=fixture(),reader=f.create();await reader.readSavedWorkspace({...f.input,workspaceId:'B',ownerWorkspaceId:'A',apply:value=>{f.workRef.current=value;}});const gate=deferred();f.request=()=>gate.promise;const first=reader.retrySavedWorkspace();assert.equal((await reader.retrySavedWorkspace()).status,'reading');assert.equal(f.workRef.current,f.work);gate.resolve({id:'B',revision:1});await first;assert.equal(f.workRef.current.id,'B');assert.equal(f.calls.filter(c=>c[0]==='GET').length,2);
});

test('pending or failed explicit destination owns status ahead of old-workspace ACK socket and recovery background reads',async()=>{
 for(const reason of ['ack-gap','socket-gap','conflict-inventory'])for(const failed of [false,true]){const f=fixture(),gate=deferred();f.request=()=>gate.promise;const reader=f.create(),choice=reader.readSavedWorkspace({...f.input,workspaceId:'B',ownerWorkspaceId:'A',reason:'workspace-choice',apply:value=>{f.workRef.current=value;}});if(failed){gate.reject(Object.assign(Error('B unavailable'),{status:503}));await choice;}const status=f.calls.at(-1);assert.equal((await reader.readSavedWorkspace({...f.input,reason})).status,'obsolete');assert.equal(f.calls.at(-1),status);assert.equal(f.calls.filter(c=>c[0]==='GET').length,1);if(failed){f.request=async()=>({id:'B',revision:2});await reader.retrySavedWorkspace();}else{gate.resolve({id:'B',revision:2});await choice;}assert.equal(f.workRef.current.id,'B');assert.ok(f.calls.filter(c=>c[0]==='GET').every(c=>c[1]==='/workspaces/B'));}
});
test('mounted saved-read hook and real status presentation settle503, preserve connected field proxy and GET-only retry',async()=>{
 const raw=await readFile(new URL('../src/SavedWorkspaceReadStatus.jsx',import.meta.url),'utf8'),{code}=await transform(raw.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from 'react-dom'",`from ${JSON.stringify(pathToFileURL(require.resolve('react-dom')).href)}`).replace("'./use-viewport-feedback-placement.js'",JSON.stringify(new URL('../src/use-viewport-feedback-placement.js',import.meta.url).href)),{loader:'jsx',format:'esm'}),{default:Status}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const prior=globalThis.fetch,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=fixture(),requests=[];let ok=false,live,identity,historyIndex=null;globalThis.fetch=async(url,options)=>{requests.push([url,options.method]);return {ok,status:ok?200:503,json:async()=>ok?{...f.work,revision:2}:{error:'Saved view unavailable'}};};const root=createRoot({width:20,height:20});function Harness(){const [field]=React.useState(()=>({text:'typed',focus:{}}));identity=field;live=useWorkspaceSavedRead({...f.options,workspaceId:'A',userId:'u',historyIndex});return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));const original=identity;await act(async()=>live.readSavedWorkspace(f.input));assert.equal(live.savedReadStatus.status,'unavailable');const tree=Status({status:live.savedReadStatus,onRetry:live.retrySavedWorkspace}),button=tree.props.children[1];assert.equal(button.props.disabled,false);assert.equal(tree.props.children[0].props.role,'alert');ok=true;await act(async()=>button.props.onClick());assert.equal(live.savedReadStatus,null);assert.equal(identity,original);assert.equal(identity.text,'typed');assert.deepEqual(requests,[['/api/workspaces/A','GET'],['/api/workspaces/A','GET']]);
  ok=false;await act(async()=>live.readSavedWorkspace(f.input));assert.equal(live.savedReadStatus.status,'unavailable');historyIndex=2;await act(async()=>root.render(React.createElement(Harness)));assert.equal(live.savedReadStatus,null,'history change retires stale retry status without another request');assert.equal(identity,original);
 }finally{await act(async()=>root.unmount());globalThis.fetch=prior;globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
