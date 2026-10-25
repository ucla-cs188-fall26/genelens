import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceActivityCancellation} from '../src/use-workspace-activity-cancellation.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

async function mounted(run,{af3=false,strictMode=false}={}){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const verified=createVerifiedToolActor('a'),session={},work={id:'w',owner:'a',members:['a'],roles:{a:'owner'}};
 let canonical={work,actorId:'a',sessionToken:session,authPhase:'verified',historyIndex:null},current=true,requestImpl;
 const requests=[],refreshes=[],timers=new Set(),backend='a'.repeat(64);
 const job={id:'j',userId:'a',status:'running',backendKey:backend,remoteId:'remote',providerContract:{manifest:{cancellation:{supported:true}}}};
 let includeAF3=af3;
 const service=createWorkspaceJobService({schedule:fn=>{timers.add(fn);return fn;},unschedule:id=>timers.delete(id),request:async path=>path.endsWith('/models')?[{id:'m',workspaceId:'w',status:'training'}]:path.endsWith('/computation-policies')?{runs:[]}:path.endsWith('/jobs')&&includeAF3?[job]:[]});
 await service.refresh('w');
 let props={enabled:true,work,actorId:'a',sessionToken:session,scopeOwner:{},readOnly:false,mutationsAllowed:true,service,readCurrent:()=>canonical,isCurrent:()=>current,
  request:async(path,body,options)=>{requests.push({path,body});return requestImpl?requestImpl(path,body,options):path==='/alphafold/config'?{configured:true,providerIdentity:backend,cancellationSupported:true,legacyCancellationSupported:false,manifest:{cancellation:{supported:true}}}:{id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}};},refresh:async id=>refreshes.push(id)};
 let value,renderedAllowed,renderedMetadata;const rehearsal={setup:0,cleanup:0},canvas={width:20,height:20},root=createRoot(canvas);
 function Probe(){value=useWorkspaceActivityCancellation(props);renderedAllowed=value.canCancel({kind:'models',id:'m'});renderedMetadata=value.canReadCapabilities();useLayoutEffect(()=>{rehearsal.setup++;return()=>rehearsal.cleanup++;},[]);return null;}
 async function render(patch={}){props={...props,...patch};const child=React.createElement(Probe);await act(async()=>root.render(strictMode?React.createElement(React.StrictMode,null,child):child));}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await render();await run({get value(){return value;},get renderedAllowed(){return renderedAllowed;},get renderedMetadata(){return renderedMetadata;},render,requests,refreshes,verified,work,session,backend,rehearsal,revealAF3:async()=>{includeAF3=true;await act(async()=>service.refresh('w'));},setAF3Status:async status=>{job.status=status;includeAF3=status!==null;await act(async()=>service.refresh('w'));},setCanonical:value=>canonical=value,get canonical(){return canonical;},setCurrent:value=>current=value,setRequest:value=>requestImpl=value});}
 finally{await act(async()=>root.unmount());service.dispose();verified.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('public member DTO permits actual current model cancellation without authorizing a removed member',()=>mounted(async f=>{
 const work={...f.work,members:[{id:'a',name:'Actual public member'}]};f.setCanonical({...f.canonical,work});await f.render({work});
 assert.equal(f.renderedAllowed,true);assert.equal(f.requests.length,0);
 f.setCanonical({...f.canonical,work:{...work,members:[]}});assert.equal(f.value.canCancel({kind:'models',id:'m'}),false);
 await f.value.requestCancellation({kind:'models',id:'m'});assert.equal(f.requests.length,0);
 f.setCanonical({...f.canonical,work});await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));assert.equal(f.requests.length,1);
}));

test('App-lifetime hook preserves held original dispatch slot across modal close/reopen',()=>mounted(async f=>{
 let release;const held=new Promise(resolve=>release=resolve);f.setRequest(()=>held);
 assert.equal(f.value.canCancel({kind:'models',id:'m'}),true);let pending;
 await act(async()=>{pending=f.value.requestCancellation({kind:'models',id:'m'});});
 await f.render({enabled:false});await f.render({enabled:true});await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));
 assert.equal(f.requests.length,1);await act(async()=>{release({id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}});await pending;});
 assert.deepEqual(f.refreshes,[]);assert.equal(f.value.status.phase,'unconfirmed');assert.equal('providerStatus'in f.value.status,false,'retired ACK is not adopted; only original issued-uncertainty explanation survives');
 assert.equal(f.value.canCancel({kind:'models',id:'m'}),false);assert.ok(f.value.status?.message);
 await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));assert.equal(f.requests.length,1);
}));
test('actual canonical membership/role/session/history and null actor refuse before render',()=>mounted(async f=>{
 const cancel=f.value.requestCancellation;
 for(const work of [{...f.work,members:[]},{...f.work,owner:'other',roles:{a:'viewer'}}]){f.setCanonical({...f.canonical,work});assert.equal(f.value.canCancel({kind:'models',id:'m'}),false);await cancel({kind:'models',id:'m'});}
 f.setCanonical({...f.canonical,work:f.work,historyIndex:1});await cancel({kind:'models',id:'m'});
 f.setCanonical({...f.canonical,historyIndex:null,sessionToken:{}});await cancel({kind:'models',id:'m'});
 f.setCanonical({...f.canonical,sessionToken:f.session,authPhase:'unknown'});await cancel({kind:'models',id:'m'});
 f.setCanonical({...f.canonical,authPhase:'verified',actorId:'foreign'});await cancel({kind:'models',id:'m'});
 f.setCanonical({...f.canonical,actorId:'a'});f.setCurrent(false);await cancel({kind:'models',id:'m'});
 f.setCurrent(true);await act(async()=>f.verified.activate(null));await cancel({kind:'models',id:'m'});assert.equal(f.requests.length,0);
}));
test('AF3 metadata is explicit-open only and never required for models',()=>mounted(async f=>{
 assert.deepEqual(f.requests,[]);await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));assert.equal(f.requests.length,1);
 await f.render({readOnly:true});await f.render({readOnly:false});assert.equal(f.requests.length,1);
}));
test('held AF3 config retires on close/ABA and permission changes do not trigger another GET',()=>mounted(async f=>{
 assert.equal(f.requests.filter(item=>item.path==='/alphafold/config').length,1);
 await f.render({enabled:false});let release,signal;f.setRequest((path,body,options)=>{if(path!=='/alphafold/config')return Promise.resolve({});signal=options.signal;return new Promise(resolve=>release=resolve);});
 await f.render({enabled:true});await f.render({readOnly:true});await f.render({readOnly:false});
 assert.equal(signal.aborted,true);
 assert.equal(f.requests.filter(item=>item.path==='/alphafold/config').length,2);
 await act(async()=>{f.verified.activate(null);});await act(async()=>f.verified.activate('a'));
 await act(async()=>release({configured:true,providerIdentity:f.backend,cancellationSupported:true,legacyCancellationSupported:false,manifest:{cancellation:{supported:true}}}));
 assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),false);assert.equal(f.value.canCancel({kind:'models',id:'m'}),true);
},{af3:true}));
test('readonly explicit open does not fetch metadata and permission gain is not another opening',()=>mounted(async f=>{
 const before=f.requests.length;await f.render({enabled:false,readOnly:true});await f.render({enabled:true});assert.equal(f.requests.length,before);
 await f.render({readOnly:false});assert.equal(f.requests.length,before);
},{af3:true}));
test('config failure never authorizes AF3 or blocks current model cancellation',()=>mounted(async f=>{
 await f.render({enabled:false});f.setRequest(path=>{if(path==='/alphafold/config')throw Error('metadata offline');return {id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}};});
 await f.render({enabled:true});assert.equal(f.value.configStatus.status,'unavailable');assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),false);
 await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));assert.equal(f.requests.filter(item=>item.path.endsWith('/models/m/cancel')).length,1);
},{af3:true}));
test('actual host rehearsal prerequisite is observed; explicit unmount retires callbacks and fresh mount works',async t=>{
 let retired;
 await mounted(async f=>{
  assert.ok(f.rehearsal.setup>=1);
  if(f.rehearsal.setup>=2){assert.ok(f.rehearsal.cleanup>=1);t.diagnostic('Actual host performed StrictMode effect rehearsal.');}
  else{assert.equal(f.rehearsal.cleanup,0);t.diagnostic('Host did not replay effects: this case makes NO StrictMode rehearsal claim.');}
  retired=f.value.requestCancellation;assert.equal(f.value.canCancel({kind:'models',id:'m'}),true);
 },{strictMode:true});
 assert.deepEqual(await retired({kind:'models',id:'m'}),{issued:false,adopted:false});
 await mounted(async f=>{await act(async()=>f.value.requestCancellation({kind:'models',id:'m'}));assert.equal(f.requests.length,1);});
});
test('late monitor AF3 job requires explicit metadata action; repeated pending click shares one read',()=>mounted(async f=>{
 assert.equal(f.requests.length,0);await f.revealAF3();assert.equal(f.requests.length,0);assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),false);
 let release;f.setRequest(path=>path==='/alphafold/config'?new Promise(resolve=>release=resolve):null);
 let first,second;await act(async()=>{first=f.value.readCapabilities();second=f.value.readCapabilities();});
 assert.equal(f.requests.length,1);assert.equal(f.value.configStatus.status,'loading');
 await act(async()=>{release({configured:true,providerIdentity:f.backend,cancellationSupported:true,legacyCancellationSupported:false,manifest:{cancellation:{supported:true}}});await Promise.all([first,second]);});
 assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),true);assert.equal(f.requests.length,1);
}));
test('malformed metadata reread cannot reuse earlier valid capabilities; old explicit action stays retired',()=>mounted(async f=>{
 assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),true);
 const old=f.value.readCapabilities;
 for(const malformed of [{configured:true,providerIdentity:f.backend,cancellationSupported:true},{configured:true,providerIdentity:f.backend,cancellationSupported:true,legacyCancellationSupported:false,manifest:null}]){
  f.setRequest(()=>malformed);await act(async()=>f.value.readCapabilities());
  assert.equal(f.value.configStatus.status,'unavailable');assert.equal(f.value.canCancel({kind:'jobs',id:'j'}),false);assert.equal(f.value.canCancel({kind:'models',id:'m'}),true);
 }
 await f.render({enabled:false});await f.render({enabled:true});const count=f.requests.length;await act(async()=>old());assert.equal(f.requests.length,count);
},{af3:true}));
test('rendered consumer receives committed model capability on initial open/reopen/permission gain without unrelated reads',()=>mounted(async f=>{
 assert.equal(f.renderedAllowed,true);assert.deepEqual(f.requests,[]);
 await f.render({enabled:false});assert.equal(f.renderedAllowed,false);
 await f.render({enabled:true});assert.equal(f.renderedAllowed,true);
 await f.render({readOnly:true});assert.equal(f.renderedAllowed,false);
 await f.render({readOnly:false});assert.equal(f.renderedAllowed,true);assert.deepEqual(f.requests,[]);
}));

test('AF3 metadata read availability is pure current-owner relevance, never another GET or mutation',()=>mounted(async f=>{
 assert.equal(typeof f.value.canReadCapabilities,'function');assert.equal(f.value.canReadCapabilities(),false);assert.equal(f.requests.length,0);
 await f.revealAF3();assert.equal(f.value.canReadCapabilities(),true);assert.equal(f.requests.length,0);const old=f.value.canReadCapabilities;
 await f.render({readOnly:true});assert.equal(f.value.canReadCapabilities(),false);assert.equal(old(),false);await f.render({readOnly:false});assert.equal(f.value.canReadCapabilities(),true);assert.equal(f.requests.length,0);
 f.setCurrent(false);assert.equal(f.value.canReadCapabilities(),false);assert.equal(f.requests.length,0);
}));
test('terminal/absent AF3 records and scope ABA revoke metadata reads without requests',()=>mounted(async f=>{
 await f.revealAF3();assert.equal(f.value.canReadCapabilities(),true);const oldCan=f.value.canReadCapabilities,oldRead=f.value.readCapabilities;
 await f.setAF3Status('complete');assert.equal(f.value.canReadCapabilities(),false);await act(async()=>f.value.readCapabilities());assert.equal(f.requests.length,0);
 await f.setAF3Status(null);assert.equal(f.value.canReadCapabilities(),false);assert.equal(f.requests.length,0);
 await f.setAF3Status('running');assert.equal(f.value.canReadCapabilities(),true);const scope={};await f.render({scopeOwner:scope});await f.render({scopeOwner:{}});await f.render({scopeOwner:scope});assert.equal(oldCan(),false);await act(async()=>oldRead());assert.equal(f.requests.length,0);assert.equal(f.value.canReadCapabilities(),true);
}));

test('rendered AF3 metadata affordance follows late and terminal monitor snapshots without unrelated renders',()=>mounted(async f=>{
 assert.equal(f.renderedMetadata,false);
 await f.revealAF3();assert.equal(f.value.canReadCapabilities(),true);assert.equal(f.renderedMetadata,true,'late eligible monitor arrival must enable the rendered metadata action');
 await f.setAF3Status('complete');assert.equal(f.value.canReadCapabilities(),false);assert.equal(f.renderedMetadata,false,'terminal monitor state must revoke the rendered metadata action');
 assert.deepEqual(f.requests,[],'monitor rendering must not read metadata');
}));
