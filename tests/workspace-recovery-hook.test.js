import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import * as actualJournal from '../src/recovery-journal.js';
import {initialState,applyAction} from '../shared/model.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-workspace-recovery.js',import.meta.url),'utf8');
const hook=source.replace(/^import .*;\r?\n/gm,'').replace(/\n  useEffect\(/,'\n const {window,navigator,recoveryJournal,isSyncPaused,api,createRecoveryRetryController}=environment;\n  useEffect(');
const moduleSource=`import {useEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};let environment;export function setup(value){environment=value;}${hook}`;
const {setup,useWorkspaceRecovery}=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function fixture(options={}){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),listeners=new Map(),controllers=[],counts=[],statuses=[],notices=[],errors=[],accepted=[],requests=[];
 let replay=options.replay||(async()=>({status:'saved'})),paused=false;
 const environment={window:{addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);}},navigator:{onLine:true},isSyncPaused:()=>paused,
 recoveryJournal:{list:()=>[{}],replay:args=>replay(args)},api:async(...args)=>{requests.push(args);return options.api?options.api(...args):args[1]===undefined?{id:'A',revision:2}:{workspace:{id:'A',revision:2}};},
 createRecoveryRetryController:config=>{let state={status:'idle'};const controller={config,stops:0,starts:[],disposed:false,state:()=>state,stop(){this.stops++;},start(result){this.starts.push(result);state={status:'waiting'};config.onState(state);},dispose(){this.disposed=true;}};controllers.push(controller);return controller;}};
 let props={workspaceId:'A',userId:'u',isLive:true,readOnlyProject:false,syncPaused:false,workRef:{current:{id:'A',revision:1}},statusIdentity:{current:{workspaceId:'A',userId:'u'}},recoveryRetry:{current:null},accept:value=>accepted.push(value),setRecoveryCount:(...args)=>counts.push(args),setRecoveryRetryStatus:value=>statuses.push(value),setNotice:value=>notices.push(value),fail:value=>errors.push(value)};
 setup(environment);function Harness(input){useWorkspaceRecovery(input);return null;}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 return {environment,listeners,controllers,counts,statuses,notices,errors,accepted,requests,get props(){return props;},set replay(value){replay=value;},set paused(value){paused=value;},async render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};
}

test('production hook keeps render capture and one lifecycle until exact scalar dependencies change',async()=>{
 const f=await fixture();try{await f.render();const first=f.controllers[0],oldAccepted=f.props.accept;assert.equal(first.starts.length,1);assert.equal(f.listeners.size,2);
 await f.render({accept:()=>assert.fail('fresh render callback must not replace effect capture')});assert.equal(f.controllers.length,1);
 f.replay=async args=>{await args.send({workspaceId:'A',id:'stable',revision:1,type:'edit',payload:{sequence:'T'}});return {status:'saved'};};await act(async()=>f.listeners.get('online')());assert.equal(f.accepted.length,1);assert.notEqual(f.props.accept,oldAccepted);
 f.replay=async()=>({status:'saved'});for(const patch of [{syncPaused:true},{isLive:false},{readOnlyProject:true},{workspaceId:'B'},{userId:'v'}]){const prior=f.controllers.at(-1),count=f.controllers.length;await f.render(patch);assert.equal(prior.disposed,true);assert.equal(f.controllers.length,count+1);assert.equal(f.listeners.size,2);}
 }finally{await f.close();assert.equal(f.listeners.size,0);assert.equal(f.props.recoveryRetry.current,null);assert.ok(f.controllers.every(c=>c.disposed));}
});

test('production hook gates future sends using captured policy and live owner/network/pause refs',async()=>{
 const f=await fixture();let runs=0;f.replay=async()=>{runs++;return {status:'saved'};};try{await f.render();assert.equal(runs,1);
 for(const block of [()=>{f.environment.navigator.onLine=false;},()=>{f.paused=true;},()=>{f.props.workRef.current={id:'B',revision:1};},()=>{f.props.statusIdentity.current={userId:'v'};}]){f.environment.navigator.onLine=true;f.paused=false;f.props.workRef.current={id:'A',revision:1};f.props.statusIdentity.current={userId:'u'};block();await act(async()=>f.listeners.get('online')());assert.equal(runs,1);}
 await f.render({isLive:false});assert.equal(runs,1);await f.render({isLive:true,readOnlyProject:true});assert.equal(runs,1);
 }finally{await f.close();}
});

test('production hook accepts issued ACK after pause but not under a different live actor',async()=>{
 for(const changeActor of [false,true]){const response=deferred(),f=await fixture({api:()=>response.promise,replay:async args=>{await args.send({workspaceId:'A',id:'original',revision:1,type:'edit',payload:{sequence:'G'}});return {status:'saved'};}});try{await f.render();assert.equal(f.requests.length,1);f.paused=true;if(changeActor)f.props.statusIdentity.current={userId:'v'};await act(async()=>response.resolve({workspace:{id:'A',revision:2}}));assert.equal(f.accepted.length,changeActor?0:1);assert.deepEqual(f.requests[0],['/workspaces/A/events',{id:'original',revision:1,type:'edit',payload:{sequence:'G'}}]);}finally{await f.close();}}
});

test('production hook cleanup suppresses late retry/status/conflict work and preserves newer ref ownership',async()=>{
 const pending=deferred(),f=await fixture({replay:()=>pending.promise});await f.render();const old=f.controllers[0],newOwner={controller:{name:'new'}};f.props.recoveryRetry.current=newOwner;await f.close();const statuses=f.statuses.length;await act(async()=>pending.resolve({status:'conflict'}));old.config.onState({status:'exhausted'});assert.equal(f.statuses.length,statuses);assert.equal(old.starts.length,0);assert.deepEqual(f.requests,[]);assert.deepEqual(f.notices,[]);assert.equal(f.props.recoveryRetry.current,newOwner);
});

test('production hook retains second drain, conflict refresh, error return and absent-identity count semantics',async()=>{
 const f=await fixture();let runs=0;f.replay=async()=>++runs===1?{status:'paused'}:{status:'conflict'};try{await f.render();assert.equal(runs,2);assert.equal(f.accepted.length,1);assert.equal(f.notices.length,1);assert.equal(f.controllers[0].starts[0].status,'conflict');f.replay=async()=>{throw Error('retained failure');};await act(async()=>f.listeners.get('online')());assert.deepEqual(f.errors,['retained failure']);assert.deepEqual(f.controllers[0].starts.at(-1),{status:'pending',retryable:false,error:'retained failure'});await f.render({workspaceId:null});assert.equal(f.listeners.size,0);assert.deepEqual(f.counts.at(-1),[0,f.props.statusIdentity.current]);}finally{await f.close();}
});

test('retired actor before effect cleanup cannot publish replay failure or dispatch conflict refresh',async()=>{
 for(const kind of ['error','conflict']){const pending=deferred(),f=await fixture({replay:()=>pending.promise});try{await f.render();f.props.statusIdentity.current={workspaceId:null,userId:null};f.props.workRef.current=null;await act(async()=>kind==='error'?pending.reject(Error('Old actor failure')):pending.resolve({status:'conflict'}));assert.deepEqual(f.errors,[]);assert.deepEqual(f.requests,[]);assert.deepEqual(f.accepted,[]);assert.deepEqual(f.notices,[]);}finally{await f.close();}}
});

test('conflict inventory refresh cannot accept or notify after actor/workspace changes, even before cleanup',async()=>{
 for(const change of ['actor','workspace','reject']){const response=deferred(),f=await fixture({replay:async()=>({status:'conflict'}),api:()=>response.promise});try{await f.render();assert.deepEqual(f.requests,[['/workspaces/A']]);if(change==='workspace')f.props.workRef.current={id:'B',revision:1};else f.props.statusIdentity.current={workspaceId:'A',userId:'v'};await act(async()=>change==='reject'?response.reject(Error('Old refresh failure')):response.resolve({id:'A',revision:8}));assert.deepEqual(f.accepted,[]);assert.deepEqual(f.notices,[]);assert.deepEqual(f.errors,[]);}finally{await f.close();}}
});

test('paused owner does not dispatch new conflict inventory request or discard original proposals',async()=>{
 const pending=deferred(),f=await fixture({replay:()=>pending.promise});try{await f.render();f.paused=true;await act(async()=>pending.resolve({status:'conflict'}));assert.deepEqual(f.requests,[]);assert.deepEqual(f.accepted,[]);assert.deepEqual(f.notices,[]);assert.equal(f.counts.at(-1)[0],1);}finally{await f.close();}
});

test('actual hook/journal with full workspace ACKs block replay/preview and synthetic role barrier before passive cleanup',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('  function canDispatchWorkspaceRecovery('),end=app.indexOf('  useWorkspaceRecovery(',start);assert.ok(start>=0&&end>start);assert.match(app,/canDispatch:canDispatchWorkspaceRecovery/);
 for(const change of ['replay','role','preview']){
  const priorStorage=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let secondAcknowledgment;const first=deferred(),f=await fixture({api:(_url,payload)=>payload.id==='original-1'?first.promise:Promise.resolve({workspace:secondAcknowledgment})});
  const committedDraftAcceptance={current:{historyIndex:null}},navigationPreviewRef={current:null};
  const env={workRef:f.props.workRef,statusIdentity:f.props.statusIdentity,committedDraftAcceptance,navigationPreviewRef};
  const capability=Function('env',`with(env){${app.slice(start,end)};return canDispatchWorkspaceRecovery;}`)(env);
  f.environment.recoveryJournal=actualJournal;
  const one={workspaceId:'A',userId:'u',id:'original-1',revision:1,type:'edit',payload:{start:0,end:1,sequence:'T'}},two={workspaceId:'A',userId:'u',id:'original-2',revision:2,type:'edit',payload:{start:1,end:2,sequence:'G'}};
  const load={id:'load-original',revision:1,userId:'u',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'ACGT',source:'SIMULATED'}},base={id:'A',owner:'u',roles:{},members:['u'],conflicts:[],revision:1,events:[load],state:applyAction(initialState(),load)},firstEvent={...one,revision:2},secondEvent={...two,revision:3},firstAcknowledgment={...base,revision:2,events:[load,firstEvent],state:applyAction(base.state,firstEvent)};
  secondAcknowledgment={...base,revision:3,events:[load,firstEvent,secondEvent],state:applyAction(firstAcknowledgment.state,secondEvent)};
  f.props.workRef.current=structuredClone(base);
  // Faithful same-workspace acceptance updates canonical workRef, just as App
  // accept does. It does not reset the independent committed replay/preview refs.
  f.props.accept=value=>{f.accepted.push(value);f.props.workRef.current=structuredClone(value);};
  try{
   actualJournal.enqueue(one);actualJournal.enqueue(two);await f.render({canDispatch:capability});assert.equal(f.requests.length,1);
   // Change only canonical refs; deliberately do NOT rerender/clean up the old
   // effect. This is the layout/intent boundary before passive cleanup.
   if(change==='replay')committedDraftAcceptance.current.historyIndex=1;
   if(change==='role'){
    // Synthetic predicate barrier, NOT a claimed backend role-downgrade flow:
    // no live downgrade API was found. Both canonical document and full ACK
    // consistently carry the synthetic role, so accept cannot erase this guard.
    f.props.workRef.current.owner='other';f.props.workRef.current.roles={u:'viewer'};firstAcknowledgment.owner='other';firstAcknowledgment.roles={u:'viewer'};
   }
   if(change==='preview')navigationPreviewRef.current={workspaceId:'A'};
   await act(async()=>first.resolve({workspace:firstAcknowledgment}));
   assert.deepEqual(f.props.workRef.current,firstAcknowledgment);assert.equal(f.props.workRef.current.state.sequence,'TCGT');
   if(change==='replay')assert.equal(committedDraftAcceptance.current.historyIndex,1);if(change==='preview')assert.equal(navigationPreviewRef.current.workspaceId,'A');
   assert.equal(f.requests.length,1);assert.equal(f.accepted.length,1,'Already issued same-owner ACK remains authoritative');assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}).map(entry=>entry.request),[two]);assert.equal(f.controllers[0].starts.at(-1).status,'paused');
   committedDraftAcceptance.current.historyIndex=null;f.props.workRef.current.owner='u';f.props.workRef.current.roles={};navigationPreviewRef.current={workspaceId:'unrelated'};assert.equal(capability(),true,'Unowned stale preview does not block current project');
   await act(async()=>f.listeners.get('online')());assert.equal(f.requests.length,2);assert.deepEqual(f.requests[1],['/workspaces/A/events',{id:two.id,revision:two.revision,type:two.type,payload:two.payload}]);assert.equal(f.accepted.length,2);assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}),[]);
  }finally{await f.close();if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
 }
});
