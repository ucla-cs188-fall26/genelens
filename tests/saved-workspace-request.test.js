import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {createSavedWorkspaceRequest,SAVED_WORKSPACE_READ_TIMEOUT} from '../src/saved-workspace-request.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {createWorkspaceAuthTransitions} from '../src/workspace-auth-transitions.js';

function clock(){const pending=new Map();let serial=0;return {pending,setTimer(fn,ms){assert.equal(ms,20000);pending.set(++serial,fn);return serial;},clearTimer(id){pending.delete(id);}};}
async function until(predicate){for(let i=0;i<30&&!predicate();i++)await Promise.resolve();assert.ok(predicate());}

test('original saved-read deadline includes publication admission and prevents a late grant from starting fetch',async()=>{
 const timer=clock();let resolve,signal,requests=0;
 const read=createSavedWorkspaceRequest({...timer,preparePublication:input=>{signal=input;return new Promise(yes=>resolve=yes);},request:async()=>{requests++;return {id:'A'};}});
 const pending=read('/workspaces/A');await until(()=>resolve);assert.equal(signal.aborted,false);timer.pending.values().next().value();
 await assert.rejects(pending,{name:'SavedWorkspaceReadTimeout'});assert.equal(signal.aborted,true);resolve({});await Promise.resolve();await Promise.resolve();assert.equal(requests,0);assert.equal(timer.pending.size,0);
});
test('actual established saved-read caller settles a stalled read and rejects its late result',async()=>{
 const timer=clock(),work={id:'A',revision:1},workRef={current:work},statuses=[];let resolve,accepted=0;
 const read=createSavedWorkspaceRequest({...timer,request:()=>new Promise(yes=>{resolve=yes;})});
 const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef,statusIdentity:{current:{userId:'u'}},loadGeneration:{current:1},readAccept:()=>()=>accepted++,setStatus:value=>statuses.push(value),request:read});
 const pending=reader.readSavedWorkspace({workspaceId:'A',userId:'u',generation:1});await until(()=>resolve);
 timer.pending.values().next().value();assert.equal((await pending).status,'unavailable');assert.equal(statuses.at(-1).status,'unavailable');assert.equal(workRef.current,work);
 resolve({id:'A',revision:2});await Promise.resolve();assert.equal(accepted,0);assert.equal(timer.pending.size,0);
});
test('actual authenticated target read times out without changing verified identity and explicit retry reads only pinned target',async()=>{
 const timer=clock(),work={id:'A',revision:1},actor={id:'u'},calls=[],generation={current:1};let resolve,ready=false;
 const read=createSavedWorkspaceRequest({...timer,request:async(path,body)=>{calls.push(['GET',path,body]);if(ready)return {...work,revision:2};return new Promise(yes=>{resolve=yes;});}});
 const context={handle:{},generation:1,session:{},allowFocus:true,continuity:{actor:'u',workspace:work}};
 const env={authController:{current:{isCurrent:()=>true}},authFlight:{current:context},authIdentity:{current:{phase:'verified',userId:'u',user:actor}},statusIdentity:{current:{userId:'u'}},loadGeneration:generation,workRef:{current:work},isCurrentModalSession:()=>true,captureModalSession:()=>({}),fetchWorkspaceList:async()=>{calls.push(['list']);return [{id:'A'}];},readWorkspace:read,accept:value=>{env.workRef.current=value;calls.push(['accept']);},setAuthDocumentError:value=>calls.push(['error',value]),setBusy:value=>calls.push(['busy',value]),setHistoryIndex(){},pauseReadRetryRecovery(){assert.fail('Existing document retry should not pause a different owner');}};
 const handlers=createWorkspaceAuthTransitions(env),pending=handlers.loadAuthenticatedWorkspace(actor,context);
 await until(()=>resolve);timer.pending.values().next().value();await pending;
 assert.equal(env.authIdentity.current.phase,'verified');assert.equal(env.workRef.current,work);assert.equal(context.readTargetId,'A');assert.deepEqual(calls.at(-1),['busy','']);assert.ok(calls.some(c=>c[0]==='error'&&/unconfirmed/.test(c[1])));
 resolve({...work,revision:9});await Promise.resolve();assert.equal(calls.some(c=>c[0]==='accept'),false);
 ready=true;await handlers.retryWorkspaceLoading();assert.equal(env.workRef.current.revision,2);assert.equal(calls.filter(c=>c[0]==='list').length,1);assert.deepEqual(calls.filter(c=>c[0]==='GET'),[['GET','/workspaces/A',undefined],['GET','/workspaces/A',undefined]]);assert.equal(timer.pending.size,0);
});
test('saved workspace deadline settles an unresponsive GET, aborts its own request and never retries',async()=>{
 const timer=clock(),calls=[];let signal,resolve;
 const read=createSavedWorkspaceRequest({...timer,request:(...args)=>{calls.push(args);signal=args[2].signal;return new Promise(yes=>{resolve=yes;});}});
 const result=read('/workspaces/A');await Promise.resolve();assert.equal(calls.length,1);assert.equal(calls[0][1],undefined);assert.equal(signal.aborted,false);
 timer.pending.values().next().value();await assert.rejects(result,error=>error.name==='SavedWorkspaceReadTimeout'&&/retained/.test(error.message));
 assert.equal(signal.aborted,true);assert.equal(timer.pending.size,0);resolve({id:'A'});await Promise.resolve();assert.equal(calls.length,1);
});
test('saved workspace successful and failed reads clear timers without aborting or changing error identity',async()=>{
 const timer=clock();let signal,retained;
 const read=createSavedWorkspaceRequest({...timer,request:async(_url,body,options)=>{assert.equal(body,undefined);signal=options.signal;retained=timer.pending.values().next().value;return {id:'A'};}});
 assert.deepEqual(await read('/workspaces/A'),{id:'A'});assert.equal(timer.pending.size,0);retained();assert.equal(signal.aborted,false);
 const error=Object.assign(Error('Permission denied'),{status:401});
 const failed=createSavedWorkspaceRequest({...timer,request:async()=>{throw error;}});
 await assert.rejects(failed('/workspaces/A'),value=>value===error);assert.equal(timer.pending.size,0);
});
test('saved-read transport is GET-only and optional API signal preserves ordinary request shapes',async()=>{
 const original=globalThis.fetch,calls=[];globalThis.fetch=async(url,options)=>{calls.push([url,options]);return {ok:true,json:async()=>({id:'A'})};};
 try{
  await api('/health');assert.equal(Object.hasOwn(calls[0][1],'signal'),false);
  const timer=clock(),read=createSavedWorkspaceRequest(timer);await read('/workspaces/A');assert.equal(calls[1][0],'/api/workspaces/A');assert.equal(calls[1][1].method,'GET');assert.equal(calls[1][1].body,undefined);assert.ok(calls[1][1].signal instanceof AbortSignal);assert.equal(timer.pending.size,0);
  for(const path of ['/workspaces/A/events','/auth/me','/workspaces/A?copy=1','/workspaces/..','/workspaces/%2e%2e','/workspaces/A%2fB','/workspaces/A\\B'])await assert.rejects(read(path),/detail path/);
  assert.equal(calls.length,2);
  assert.equal(SAVED_WORKSPACE_READ_TIMEOUT,20000);assert.throws(()=>createSavedWorkspaceRequest({timeoutMs:20001}),/deadline/);
 }finally{globalThis.fetch=original;}
});
