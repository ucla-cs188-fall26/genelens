import test from 'node:test';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import * as actualJournal from '../src/recovery-journal.js';
import {setSyncPaused,isSyncPaused} from '../src/sync-pause.js';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-workspace-recovery.js',import.meta.url),'utf8');
const hook=source.replace(/^import .*;\r?\n/gm,'').replace(/\n  useEffect\(/,'\n const {window,navigator,recoveryJournal,isSyncPaused,api,createRecoveryRetryController}=environment;\n  useEffect(');
const moduleSource=`import {useEffect,useLayoutEffect,useRef} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};let environment;export function setup(value){environment=value;}${hook}`;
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

test('same-workspace recovery reads newest committed undo dispatcher without restarting retry budget',async()=>{
 const seen=[],oldDispatchers={undo:{name:'old-source'}},newDispatchers={undo:{name:'current-source'}};
 let oldReads=0,newReads=0;
 const f=await fixture({replay:async options=>{seen.push(options.dispatchers);return {status:'waiting-intent',reason:'Original target missing.'};}});
 try{
  await f.render({readUndoDispatchers:()=>{oldReads++;return oldDispatchers;}});const originalController=f.controllers[0];
  assert.equal(seen[0],oldDispatchers);
  await f.render({readUndoDispatchers:()=>{newReads++;return newDispatchers;}});
  assert.equal(f.controllers.length,1,'source/session reader changes must not replenish retry lifecycle');assert.equal(f.controllers[0],originalController);
  await act(async()=>f.listeners.get('online')());assert.equal(seen.at(-1),newDispatchers,'online activation must not use retired source slot');
  await act(async()=>originalController.config.run());assert.equal(seen.at(-1),newDispatchers,'explicit retry keeps the same controller but reads committed current dispatcher');assert.equal(oldReads,1);assert.equal(newReads,2);
 }finally{await f.close();}
});

test('actual recovery conflict inventory503 retains conflict result and explicit saved read never replays events',async()=>{
 let replays=0;const f=await fixture({replay:async()=>{replays++;return {status:'conflict'};}}),statuses=[],reads=[],generation={current:1};let available=false;
 const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:f.props.workRef,statusIdentity:f.props.statusIdentity,loadGeneration:generation,readAccept:()=>f.props.accept,setStatus:value=>statuses.push(value),request:async url=>{reads.push(url);if(!available)throw Object.assign(Error('Saved inventory unavailable'),{status:503});return {id:'A',revision:2};}});
 try{await f.render({readSavedWorkspace:reader.readSavedWorkspace,loadGeneration:generation});assert.equal(f.controllers[0].starts[0].status,'conflict');assert.equal(replays,1);assert.equal(f.errors.length,0);assert.equal(f.accepted.length,0);assert.equal(statuses.at(-1).status,'unavailable');assert.match(f.notices.at(-1),/original proposals remain saved locally/);assert.equal(f.counts.at(-1)[0],1);available=true;await reader.retrySavedWorkspace();assert.equal(replays,1);assert.equal(f.accepted.length,1);assert.deepEqual(reads,['/workspaces/A','/workspaces/A']);assert.equal(f.requests.length,0);
 }finally{await f.close();}
});

test('explicit destination read retry uses existing pause authority before mounted recovery can send its preexisting journal; Resume remains explicit',async()=>{
 const priorStorage=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};const identity={workspaceId:'B',userId:'u'},state=applyAction(initialState(),{id:'load-B',type:'load',payload:{genome:'custom',chrom:'B',start:0,sequence:'ACGT'}}),original={id:'B',owner:'u',roles:{u:'owner'},members:['u'],conflicts:[],initial:state,state,events:[],revision:0},event={id:'retained-B-edit',revision:1,type:'edit',payload:{start:1,end:2,sequence:'T'},userId:'u',time:1},ack={...original,state:applyAction(state,event),events:[event],revision:1};let f;
 try{actualJournal.enqueue({...identity,id:event.id,revision:0,type:event.type,payload:event.payload});const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),begin=app.indexOf('  function pauseReadRetryRecovery('),end=app.indexOf('  const {retireAuthWorkspace,',begin),notices=[];assert.ok(begin>=0&&end>begin);const pause=Function('statusIdentity','setSyncPaused','setNotice',`${app.slice(begin,end)};return pauseReadRetryRecovery;`)({current:{userId:'u'}},setSyncPaused,value=>notices.push(value));pause(identity);assert.equal(isSyncPaused(identity),true);assert.match(notices[0],/Resume syncing/);f=await fixture({api:async()=>({workspace:ack,event})});f.environment.isSyncPaused=isSyncPaused;f.environment.recoveryJournal=actualJournal;await f.render({workspaceId:'B',workRef:{current:original},statusIdentity:{current:identity},syncPaused:true});assert.equal(f.requests.length,0);assert.equal(actualJournal.list(identity).length,1);setSyncPaused(identity,false);await f.render({syncPaused:false});assert.equal(f.requests.length,1);assert.equal(f.requests[0][0],'/workspaces/B/events');assert.equal(f.requests[0][1].id,event.id);assert.deepEqual(actualJournal.list(identity),[]);
 }finally{if(f)await f.close();setSyncPaused(identity,false);if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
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

test('production effect recovery uses exact native original request and keeps paused in-flight acknowledgment durable',async()=>{const acknowledgment=deferred(),seen=[],body={workspaceId:'A',userId:'u',id:'original-effect-recovery',revision:0,type:'edit',payload:{start:0,end:1,sequence:'T'}},f=await fixture({replay:async args=>{let response;try{response=await args.send(body);assert.equal(seen.length,1,'funded original full body survives through receipt consumption');return {status:'saved'};}finally{args.releaseResponse(response);}}});try{const owner={readRecoveryOperation:(...args)=>{seen.push(args);return acknowledgment.promise;},releaseDocumentResponse:value=>seen.push(['release',value])},loadGeneration={current:1};await f.render({publicationOwner:owner,loadGeneration});assert.equal(seen.length,1);assert.equal(f.requests.length,0);assert.equal(seen[0][0],f.props.workRef.current);assert.deepEqual(seen[0][1],{id:body.id,revision:0,type:'edit',payload:body.payload});assert.equal(seen[0][2].canPublish(),true);f.paused=true;await f.render({syncPaused:true});assert.equal(seen[0][2].isCurrent(),true);assert.equal(seen[0][2].canPublish(),false);const workspace={id:'A',revision:2};await act(async()=>{acknowledgment.resolve({workspace});await acknowledgment.promise;for(let i=0;i<30;i++)await Promise.resolve();});assert.deepEqual(f.accepted,[workspace]);assert.deepEqual(seen[1],['release',workspace]);assert.equal(f.requests.length,0);}finally{acknowledgment.resolve({workspace:{id:'A',revision:2}});await f.close();}});

test('actual paused effect consumes original native ACK before releasing its full scientific response',async()=>{
 const originalFetch=globalThis.fetch,priorStorage=globalThis.localStorage,values=new Map(),f=await fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef:f.props.statusIdentity,workRef:f.props.workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),initial=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'local',start:0,sequence:'ACGT'.repeat(20),source:'SIMULATED',tracks:[{id:'native',features:Array.from({length:5001},(_,i)=>({id:'r'+i,start:0,end:4,unknown:{hash:'ORIGINAL_'+i}}))}]}}),saved={id:'A',owner:'u',members:['u'],roles:{u:'owner'},initial,state:structuredClone(initial),events:[],revision:0},body={workspaceId:'A',userId:'u',id:'original-effect-native',type:'edit',revision:0,payload:{start:1,end:2,sequence:'TT'}},routes=[],headers=deferred(),gate=deferred(),requests=[],released=[];
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};controller.bindGovernor(governor);const owner={readRecoveryOperation:(...args)=>controller.readRecoveryOperation(...args),releaseDocumentResponse:workspace=>{assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}),[],'original receipt already consumed');released.push(workspace);controller.releaseDocumentResponse(workspace);}};
 try{f.props.workRef.current=structuredClone(saved);f.environment.recoveryJournal=actualJournal;actualJournal.enqueue(body);installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>saved,data:w=>w,save:async()=>{},broadcast(){}});globalThis.fetch=async(url,options)=>{requests.push({url,options});assert.equal(url,'/api/workspaces/A/events');assert.deepEqual(JSON.parse(options.body),{id:body.id,type:body.type,revision:0,payload:body.payload});assert.equal(options.headers['X-BioLens-Owned-Source'],'current-action-v1');const req={params:{id:'A'},auth:{userId:'u',user:{id:'u',name:'User'}},headers:{'x-biolens-owned-source':options.headers['X-BioLens-Owned-Source'],'x-biolens-owned-action':options.headers['X-BioLens-Owned-Action']},body:JSON.parse(options.body)},res=serializedWorkspaceResponse({statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;this.wireBody=JSON.stringify(value);return this;}});await routes.find(row=>row.path.endsWith('/events')).handlers.at(-1)(req,res);headers.resolve();await gate.promise;return new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});};const accepted=[];await f.render({publicationOwner:owner,loadGeneration:loadRef,accept:workspace=>{const token=controller.prepareAccept(workspace)??controller.prepareCanonicalAccept(workspace);assert.ok(token);f.props.workRef.current=workspace;assert.equal(token.commit(),true);accepted.push(workspace);}});await headers.promise;assert.equal(saved.events.length,1);assert.equal(controller.hasPendingSourceAction(body.id,'u','edit'),true);f.paused=true;await f.render({syncPaused:true});await act(async()=>{gate.resolve();for(let i=0;i<2000;i++)await Promise.resolve();});assert.equal(accepted.length,1);assert.equal(released.length,1);assert.equal(accepted[0],released[0]);assert.equal(accepted[0].state.tracks[0].features[5000].unknown.hash,'ORIGINAL_5000');assert.equal(controller.readSupport(accepted[0]),null,'obsolete effect does not publish source authority');assert.equal(requests.length,1);assert.equal(f.requests.length,0);assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}),[]);assert.ok(governor.diagnostics().used.retainedBytes>0);f.props.workRef.current=null;controller.forgetCurrent(accepted[0]);assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
 }finally{gate.resolve();await f.close();controller.retire();governor.dispose();globalThis.fetch=originalFetch;if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
});

test('actual held recovery effect sender cannot retarget original A request after current workspace changes to B',async()=>{
 const previousFetch=globalThis.fetch,previousStorage=globalThis.localStorage,values=new Map(),originalRequest={workspaceId:'A',userId:'u',id:'retained-A-endpoint',revision:0,type:'edit',payload:{start:0,end:1,sequence:'T'}},f=await fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef:f.props.statusIdentity,workRef:f.props.workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),posts=[];let captured;
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 try{actualJournal.enqueue(originalRequest);f.environment.recoveryJournal.list=options=>actualJournal.list(options);f.replay=async options=>{captured=options;return {status:'saved'};};controller.bindGovernor(governor);await f.render({publicationOwner:controller,loadGeneration:loadRef});assert.equal(typeof captured.send,'function');const original=actualJournal.list({workspaceId:'A',userId:'u'}).map(entry=>entry.request);f.props.workRef.current={id:'B',owner:'u',members:['u'],roles:{u:'owner'},initial:initialState(),state:initialState(),events:[],revision:0};loadRef.current++;globalThis.fetch=async(url,options)=>{posts.push({url,body:JSON.parse(options.body)});const text=JSON.stringify({error:'Wrong workspace endpoint reached.'});return new Response(text,{status:409,headers:{'x-biolens-action-ack-shape':JSON.stringify((await import('../server/workspace-json-publication.js')).workspaceJSONShape(text))}});};await assert.rejects(captured.send(originalRequest),{name:'AbortError'});assert.equal(posts.length,0);assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}).map(entry=>entry.request),original);assert.equal(f.props.workRef.current.id,'B');assert.deepEqual(f.accepted,[]);
 }finally{await f.close();controller.retire();governor.dispose();globalThis.fetch=previousFetch;if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;}
});

test('actual already-issued A recovery ACK completes after navigation to B without B writes or stale source publication',async()=>{
 const previousFetch=globalThis.fetch,previousStorage=globalThis.localStorage,values=new Map(),f=await fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef:f.props.statusIdentity,workRef:f.props.workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),initial=applyAction(initialState(),{id:'original-A-source',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'ACGT',source:'SIMULATED'}}),saved={id:'A',owner:'u',members:['u'],roles:{u:'owner'},initial,state:structuredClone(initial),events:[],revision:0},originalRequest={workspaceId:'A',userId:'u',id:'already-issued-A',revision:0,type:'edit',payload:{start:0,end:1,sequence:'T'}},routes=[],ready=deferred(),gate=deferred(),posts=[];globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 try{f.props.workRef.current=structuredClone(saved);f.environment.recoveryJournal=actualJournal;actualJournal.enqueue(originalRequest);controller.bindGovernor(governor);installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>saved,data:w=>w,save:async()=>{},broadcast(){}});globalThis.fetch=async(url,options)=>{posts.push({url,body:JSON.parse(options.body)});assert.equal(url,'/api/workspaces/A/events');assert.deepEqual(JSON.parse(options.body),{id:originalRequest.id,revision:0,type:'edit',payload:originalRequest.payload});const req={params:{id:'A'},auth:{userId:'u',user:{id:'u',name:'User'}},headers:{'x-biolens-owned-source':options.headers['X-BioLens-Owned-Source'],'x-biolens-owned-action':options.headers['X-BioLens-Owned-Action']},body:JSON.parse(options.body)},res=serializedWorkspaceResponse({statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;this.wireBody=JSON.stringify(value);return this;}});await routes.find(row=>row.path.endsWith('/events')).handlers.at(-1)(req,res);ready.resolve();await gate.promise;assert.equal(options.signal.aborted,false,'navigation cannot retire issued actor/request funding');return new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});};await f.render({publicationOwner:controller,loadGeneration:loadRef});await ready.promise;assert.equal(saved.events.length,1);const workspaceB={id:'B',owner:'u',members:['u'],roles:{u:'owner'},initial:initialState(),state:initialState(),events:[],revision:0};f.props.workRef.current=workspaceB;f.props.statusIdentity.current={workspaceId:'B',userId:'u'};loadRef.current++;await f.render({workspaceId:'B'});controller.reconcilePendingActions();await act(async()=>{gate.resolve();for(let i=0;i<500;i++)await Promise.resolve();});assert.equal(posts.length,1);assert.equal(posts[0].url,'/api/workspaces/A/events');assert.equal(f.props.workRef.current,workspaceB);assert.deepEqual(workspaceB.events,[]);assert.deepEqual(f.accepted,[]);assert.deepEqual(actualJournal.list({workspaceId:'A',userId:'u'}),[],'valid original A ACK still consumed after navigation');assert.deepEqual(actualJournal.list({workspaceId:'B',userId:'u'}),[]);assert.equal(controller.readSupport(workspaceB),null);assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
 }finally{gate.resolve();await f.close();controller.retire();governor.dispose();globalThis.fetch=previousFetch;if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;}
});
