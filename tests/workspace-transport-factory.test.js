import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createActionStatus} from '../shared/action-status.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import * as actualRecoveryJournal from '../src/recovery-journal.js';
import {undoSource} from '../shared/retained-undo.js';
import {createRetainedUndoController} from '../src/retained-undo-controller.js';
import {inverseAction} from '../shared/model.js';
import {api as actualApi} from '../src/api.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {useWorkspaceSocket} from '../src/use-workspace-session-lifecycle.js';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
const source=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import * as recoveryJournal from './recovery-journal.js';",'').replace("import {isSyncPaused} from './sync-pause.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  function accept(w) {','  const {api,recoveryJournal,isSyncPaused}=environment;\n  function accept(w) {');
const {createWorkspaceTransport,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
function fixture({gate=Promise.resolve(),api:customApi}={}){
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGTACGTACGT',tracks:[]}}),work={id:'A',owner:'owner',roles:{u:'editor'},initial:state,state,revision:0,events:[]},events=[],requests=[],retained=[],removed=[];
 let range={start:2,end:4},draft=null;
 const refs={workRef:{current:work},statusIdentity:{current:{workspaceId:'A',userId:'u'}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:gate},recoveryRetry:{current:null}},status=createActionStatus(()=>refs.statusIdentity.current);
 const environment={isSyncPaused:()=>false,recoveryJournal:{acknowledgeResolutions:()=>false,list:()=>retained,enqueue:request=>{retained.push(request);return {request};},remove:request=>removed.push(request),update:(...args)=>events.push(['journal-update',...args])},api:async(url,request)=>{requests.push({url,request});if(customApi)return customApi(url,request,refs);const current=refs.workRef.current,event={...request,userId:'u',revision:current.revision+1,time:1},next={...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision};return {workspace:next,event};}};
 // Ordinary factory fixtures model no reserved intent. The reservation control
 // below replaces this entire journal adapter with the actual implementation.
 environment.recoveryJournal.admitDirectRequest=()=>({status:'ready'});
 setup(environment);const input={user:{id:'u'},historyIndex:null,browsingReference:false,...refs,setPendingActions:status.setPending,setRecoveryCount:status.setRecovery,fail:message=>events.push(['error',message])};for(const name of ['invalidateModalOwner','setLensOpen','setSelected','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setView','setPresentation','setModal'])input[name]=(...args)=>events.push([name,...args]);input.setRange=value=>{range=typeof value==='function'?value(range):value;events.push(['setRange',range]);};input.setLocalDraft=value=>{draft=typeof value==='function'?value(draft):value;events.push(['setLocalDraft',draft]);};input.setWork=value=>{assert.equal(refs.workRef.current,value,'canonical workRef publishes before React workspace');events.push(['setWork',value]);};
 return {input,refs,status,events,requests,retained,removed,environment,get range(){return range;},get draft(){return draft;},set draft(value){draft=value;},create:patch=>createWorkspaceTransport({...input,...patch})};
}

test('actual saved read and transport commit the funded destination once after exact work/load publication',async()=>{
 const f=fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),original=globalThis.fetch,authRef={current:{phase:'verified',userId:'u'}},statuses=[];
 f.refs.workRef.current.members=[{id:'u'}];
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef:f.refs.statusIdentity,workRef:f.refs.workRef,loadRef:f.refs.loadGeneration,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),transport=f.create({publicationOwner:owner});
 try{
  const raw={...f.refs.workRef.current,id:'B'},text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
  const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:f.refs.workRef,statusIdentity:f.refs.statusIdentity,authIdentity:authRef,loadGeneration:f.refs.loadGeneration,readAccept:()=>transport.accept,setStatus:value=>statuses.push(value),publicationOwner:owner,request:(path,cap)=>actualApi(path,undefined,{workspacePublication:cap})});
  const result=await reader.readSavedWorkspace({workspaceId:'B',ownerWorkspaceId:'A',userId:'u',generation:0,reason:'workspace-choice',apply:transport.accept});
  assert.equal(result.status,'available');assert.equal(f.refs.workRef.current,result.workspace);assert.equal(f.refs.loadGeneration.current,1);assert.deepEqual(result.workspace,JSON.parse(text));assert.ok(readOwnedWorkspacePublication(result.workspace,scope));assert.equal(f.events.filter(([name])=>name==='setWork').length,1);assert.equal(statuses.at(-1),null);
  transport.accept(result.workspace,{readOnlyRefresh:true});assert.ok(readOwnedWorkspacePublication(result.workspace,scope),'same literal committed source remains owned');
  transport.accept({...result.workspace},{readOnlyRefresh:true});assert.equal(readOwnedWorkspacePublication(result.workspace,scope),null,'uncertified replacement cannot borrow original source certificate');assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
 }finally{owner.retire();governor.dispose();globalThis.fetch=original;}
});

for(const [actionType,lostReply,obsoleteGeneration=false,selectionKind]of [['view',false],['view',true],['selection',false],['selection',true],['view',true,true],...['interval','boundary','interval-set'].flatMap(kind=>[["selection",false,false,kind],["selection",true,false,kind]])])test(`actual native ${actionType.toUpperCase()}${selectionKind?' '+selectionKind:''} transport, controller and mounted socket ${lostReply?'reconcile a lost HTTP reply through owned GET without duplicate POST':'retain owned source despite a socket echo arriving before HTTP ACK'}${obsoleteGeneration?' with obsolete source generation':''}`,async()=>{
 const f=fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),keys=['fetch','WebSocket','location','IS_REACT_ACT_ENVIRONMENT'],saved=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),authRef={current:{phase:'verified',userId:'u'}},controller=createWorkspacePublicationController({authRef,statusRef:f.refs.statusIdentity,workRef:f.refs.workRef,loadRef:f.refs.loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),root=createRoot({width:20,height:20}),sockets=[],requests=[],statuses=[];let transport,reader,server={...f.refs.workRef.current,members:['u']};
 class Socket{constructor(url){this.url=url;sockets.push(this);}close(){}message(value){this.onmessage?.({data:JSON.stringify(value)});}}
 const nativeResponse=(value,header)=>{const text=JSON.stringify(value);return new Response(text,{headers:{[header]:JSON.stringify(workspaceJSONShape(text))}});};
 try{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true,WebSocket:Socket,location:{protocol:'https:',host:'example.test'},fetch:async(url,options)=>{requests.push({url,method:options.method});assert.equal(governor.diagnostics().used.readers,1);if(options.method==='GET')return nativeResponse(server,WORKSPACE_SHAPE_HEADER);const request=JSON.parse(options.body),parent=f.refs.workRef.current;assert.equal(controller.hasPendingSourceAction(request.id,'u',request.type),true);assert.equal(controller.hasPendingSourceAction(request.id,'peer',request.type),false);const event={id:request.id,type:request.type,payload:request.payload,userId:'u',revision:server.revision+1,time:123};event.inverse=inverseAction(server.state,event);server={...server,state:applyAction(server.state,event),events:[...server.events,event],revision:event.revision,updatedAt:event.time};sockets[0].message({type:'event',event,revision:event.revision});assert.equal(f.refs.workRef.current,parent,'actual own echo must not replace the privately owned parent before its native ACK');assert.ok(controller.readSupport(parent));if(obsoleteGeneration){f.refs.loadGeneration.current++;assert.equal(controller.hasPendingSourceAction(request.id,'u',request.type),false);}if(lostReply)throw Error('Lost VIEW HTTP reply');return nativeResponse({event,revision:event.revision},ACTION_ACK_SHAPE_HEADER);}});
  controller.bindGovernor(governor);transport=f.create({publicationOwner:controller,readSavedWorkspace:options=>reader.readSavedWorkspace(options)});const parent=await controller.read('/workspaces/A',{isCurrent:()=>true});transport.accept(parent);reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:f.refs.workRef,statusIdentity:f.refs.statusIdentity,authIdentity:authRef,loadGeneration:f.refs.loadGeneration,readAccept:()=>transport.accept,setStatus:value=>statuses.push(value),publicationOwner:controller});
  function Probe(){useWorkspaceSocket({work:parent,user:{id:'u'},socket:{current:null},workRef:f.refs.workRef,statusIdentity:f.refs.statusIdentity,followingRef:{current:null},viewRef:f.refs.viewRef,accept:transport.accept,setOnline(){},setPeers(){},setWork:()=>assert.fail('no membership packet'),setLocalBrowse(){},setView(){},fail:message=>assert.fail(message),readSavedWorkspace:reader.readSavedWorkspace,loadGeneration:f.refs.loadGeneration,publicationOwner:controller});return null;}
  await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));const selectionPayload=selectionKind?{kind:selectionKind,start:2,end:4,boundary:2,intervals:[{start:2,end:4},{start:6,end:8}],name:'Original anchored source'}:{start:2,end:4,name:'Original native gene'};const operation=transport.action(actionType,actionType==='view'?{sceneLevel:'genome',center:6,span:12}:selectionPayload,false,null,'native-view');if(lostReply){await assert.rejects(operation,/Lost VIEW HTTP reply/);for(let n=0;n<300;n++)await Promise.resolve();if(!obsoleteGeneration)assert.equal(statuses.at(-1),null);}else await operation;
  const current=f.refs.workRef.current;if(obsoleteGeneration){assert.equal(current,parent);assert.equal(current.revision,0);assert.equal(statuses.length,0);assert.equal(controller.readSupport(current),null);}else{if(actionType==='view')assert.equal(current.state.view.sceneLevel,'genome');else if(selectionKind)assert.deepEqual(current.state.selection,applyAction(parent.state,{id:'expected-selection',type:'selection',payload:selectionPayload}).selection);else assert.deepEqual(current.state.selection,{start:2,end:4,name:'Original native gene'});assert.equal(current.revision,1);assert.deepEqual(current.state.tracks,parent.state.tracks);assert.equal(current.state.sequence,parent.state.sequence);assert.ok(controller.readSupport(current),'actual transported head keeps its own source certificate');if(actionType==='selection'&&!lostReply){await transport.action('view',{sceneLevel:'genome',center:6,span:12},false,null,'after-selection');assert.equal(f.refs.workRef.current.revision,2);assert.equal(f.refs.workRef.current.state.view.sceneLevel,'genome');assert.equal(f.refs.workRef.current.state.selection,current.state.selection);assert.ok(controller.readSupport(f.refs.workRef.current));}}assert.equal(controller.hasPendingSourceAction('native-view','u',actionType),false);assert.equal(requests.filter(request=>request.method==='POST').length,actionType==='selection'&&!lostReply?2:1);assert.equal(requests.filter(request=>request.method==='GET').length,lostReply&&!obsoleteGeneration?2:1);assert.equal(f.requests.length,0,'native path must not call the injected legacy API adapter');
 }finally{await act(async()=>root.unmount());controller.retire();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});governor.dispose();for(const [key,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
});

test('actual transport and journal retain later input behind undo without sending it; original target still issues',async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 try{
  const f=fixture();f.environment.recoveryJournal=actualRecoveryJournal;const transport=f.create(),identity={workspaceId:'A',userId:'u'};
  const intent={...identity,id:'intent',revision:0,type:'undo',payload:{schema:'biolens-undo-intent/1',mode:'undo',targetOperationIds:['original-target'],transactionId:'typing',baselineRevision:0,source:undoSource(f.refs.workRef.current.state),display:{strand:'+',selection:{start:0,end:1}}}};
  actualRecoveryJournal.enqueue(intent);
  await assert.rejects(transport.action('edit',{start:1,end:2,sequence:'T',transactionId:'later'},false,null,'later-input'),error=>error.waitingUndo===true);
  assert.equal(f.requests.length,0);assert.deepEqual(actualRecoveryJournal.list(identity).map(entry=>entry.request.id),['intent','later-input']);
  await transport.action('edit',{start:0,end:1,sequence:'G',transactionId:'typing'},false,null,'original-target');
  assert.deepEqual(f.requests.map(value=>value.request.id),['original-target']);assert.deepEqual(actualRecoveryJournal.list(identity).map(entry=>entry.request.id),['intent','later-input']);assert.equal(f.status.getSnapshot().pending,0);
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

test('actual controller reservation admits earlier pending typing group before final target even before either journals',async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 let controller;
 try{
  const gate=deferred(),f=fixture({gate:gate.promise,api:async(_url,request,refs)=>{const current=refs.workRef.current,event={...request,userId:'u',revision:current.revision+1};event.inverse=inverseAction(current.state,event);return {event,workspace:{...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision}};}});f.environment.recoveryJournal=actualRecoveryJournal;
  const transport=f.create(),owner={},base=f.refs.workRef.current,operations=[];let draft=base.state;
  for(const [id,payload]of [['earlier-group',{start:0,end:1,sequence:'T',transactionId:'first'}],['final-target',{start:2,end:3,sequence:'A',transactionId:'last'}]]){const expectedSequence=draft.sequence;draft=applyAction(draft,{id,type:'edit',payload});operations.push({id,payload,expectedSequence,nextSequence:draft.sequence});}
  const pending=operations.map(operation=>transport.action('edit',operation.payload,false,null,operation.id));
  const acknowledged=[];
  controller=createRetainedUndoController({readCanonical:()=>({...f.refs.workRef.current,workspaceId:'A',userId:'u',owner,isLive:true,canEdit:true}),journal:actualRecoveryJournal,makeId:()=> 'inverse',accept:result=>transport.accept(result.workspace),sendOperation:async request=>{const response=await f.environment.api('/workspaces/A/events',request);transport.accept(response.workspace);return response;},sendUndo:async body=>{const current=f.refs.workRef.current,original=current.events.at(-1),event={...original.inverse,id:body.id,userId:'u',revision:current.revision+1,undoOf:original.id,retainedUndo:{schema:'biolens-undo-intent/1',request:{revision:body.revision,redo:body.redo,payload:body.payload}}};acknowledged.push(body.id);return {event,workspace:{...current,events:[...current.events,event],revision:event.revision,state:applyAction(current.state,event)}};}});
  controller.registerUndoTargetProvider(()=>({targetOperationIds:['final-target'],transactionId:'last',baselineRevision:0,display:{strand:'+',selection:{start:4,end:5}},journal:{baseRevision:0,baseSequence:base.state.sequence,source:base.state,operations}}),{});
  assert.equal(controller.request().status,'waiting-for-target');assert.deepEqual(actualRecoveryJournal.list({workspaceId:'A',userId:'u'}).map(entry=>entry.request.id),['inverse']);
  const prerequisite={workspaceId:'A',userId:'u',id:operations[0].id,type:'edit',payload:operations[0].payload};
  assert.equal(actualRecoveryJournal.admitDirectRequest({...prerequisite,payload:{...prerequisite.payload,sequence:'G'}},{workspace:f.refs.workRef.current}).status,'waiting-intent','same ID cannot authorize altered raw input');
  actualRecoveryJournal.enqueue({workspaceId:'A',userId:'u',id:'final-target',revision:0,type:'edit',payload:operations[1].payload,compact:true});
  assert.equal((await controller.reconcile()).status,'waiting-intent','later target entry cannot skip absent earlier prerequisite');assert.equal(f.requests.length,0);
  const later=transport.action('edit',{start:5,end:6,sequence:'C',transactionId:'unrelated'},false,null,'later-input');
  gate.resolve();const settled=await Promise.allSettled([...pending,later]);
  assert.deepEqual(settled.slice(0,2).map(result=>result.status),['fulfilled','fulfilled'],'captured earlier group must not deadlock behind its own final-group inverse');
  assert.equal(settled[2].status,'rejected');assert.equal(settled[2].reason.waitingUndo,true);assert.deepEqual(f.requests.map(value=>value.request.id),['earlier-group','final-target']);
  const result=await controller.reconcile();assert.equal(result.status,'saved',result.reason);assert.deepEqual(acknowledged,['inverse']);assert.deepEqual(f.requests.map(value=>value.request.id),['earlier-group','final-target','later-input']);
 }finally{controller?.dispose();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

test('real factory is inert and fresh render closures share queue while preserving captured payload and parent revision',async()=>{
 const gate=deferred(),f=fixture({gate:gate.promise}),first=f.create(),second=f.create();assert.notEqual(first.action,second.action);assert.notEqual(first.accept,second.accept);assert.equal(f.requests.length,0);assert.equal(f.status.getSnapshot().pending,0);const payload={start:0,end:1,sequence:'T'},a=first.action('edit',payload),b=second.action('edit',{start:2,end:3,sequence:'G'});payload.sequence='C';assert.equal(f.status.getSnapshot().pending,2);assert.equal(f.refs.submittedActions.current.pending,2);gate.resolve();await Promise.all([a,b]);assert.deepEqual(f.requests.map(r=>r.request.revision),[0,0]);assert.equal(f.requests[0].request.payload.sequence,'T');assert.equal(f.refs.workRef.current.revision,2);assert.equal(f.status.getSnapshot().pending,0);assert.equal(f.refs.submittedActions.current.pending,0);assert.equal(f.removed.length,2);
});

test('actual successful compact gap ACK survives unavailable saved read and explicit retry never resends durable operation',async()=>{
 let durable;const f=fixture({api:async(_url,request)=>{durable={...request,userId:'u',revision:2,time:2};return {event:durable,revision:2};}}),statuses=[],reads=[],owner={current:{alive:true}};let transport,available=false;
 const reader=createSavedWorkspaceReader({owner,...f.refs,readAccept:()=>value=>transport.accept(value,{readOnlyRefresh:true}),setStatus:value=>statuses.push(value),request:async url=>{reads.push(url);if(!available)throw Object.assign(Error('Saved head unavailable'),{status:503});const before=f.refs.workRef.current,view={id:'preceding',type:'view',payload:{center:6},revision:1,userId:'u',time:1};return {...before,state:applyAction(applyAction(before.state,view),durable),events:[view,durable],revision:2};}});
 let failures=0;f.refs.recoveryRetry.current={workspaceId:'A',userId:'u',controller:{notifyFailure(){failures++;}}};transport=f.create({readSavedWorkspace:reader.readSavedWorkspace});f.draft={owner:'A',sequence:'typed-local'};const original=f.refs.workRef.current,range=f.range,event=await transport.action('annotation',{start:1,end:3,label:'Saved'});
 assert.equal(event,durable);assert.equal(f.removed.length,1);assert.equal(f.requests.length,1);assert.equal(failures,0);assert.equal(f.refs.workRef.current,original);assert.equal(f.range,range);assert.equal(f.draft.sequence,'typed-local');assert.equal(statuses.at(-1).status,'unavailable');available=true;await reader.retrySavedWorkspace();assert.deepEqual(reads,['/workspaces/A','/workspaces/A']);assert.equal(f.requests.length,1);assert.equal(f.refs.workRef.current.revision,2);assert.equal(f.removed.length,1);
});

test('actual POST409 missing workspace remains conflict journal failure rather than a saved-read retry',async()=>{
 const f=fixture({api:async()=>{throw Object.assign(Error('Review current conflict'),{status:409});}});let reads=0;await assert.rejects(f.create({readSavedWorkspace:async()=>{reads++;}}).action('annotation',{start:1,end:2,label:'Retain'}),/Review current conflict/);assert.equal(reads,0);assert.equal(f.removed.length,0);assert.equal(f.retained.length,1);assert.equal(f.events.find(c=>c[0]==='journal-update')[2].status,'conflict');
});

test('read-only accepted saved head retires durable resolutions without emitting an online save-replay signal',()=>{
 const prior=globalThis.window,f=fixture(),signals=[];globalThis.window={dispatchEvent:event=>signals.push(event.type)};f.environment.recoveryJournal.acknowledgeResolutions=()=>true;
 try{const transport=f.create();transport.accept({...f.refs.workRef.current},{readOnlyRefresh:true});assert.deepEqual(signals,[]);transport.accept({...f.refs.workRef.current});assert.deepEqual(signals,['online'],'ordinary existing ACK wake behavior is preserved');}finally{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;}
});

test('real factory queues gesture before edit on same queue and retains exact source registration cleanup',async()=>{
 const f=fixture();f.refs.gestureSamples.current=[{center:2,span:72}];const transport=f.create();await transport.action('edit',{start:0,end:1,sequence:'T'});assert.deepEqual(f.requests.map(r=>r.request.type),['view','edit']);assert.deepEqual(f.requests[0].request.payload.samples,[{center:2,span:72}]);assert.deepEqual(f.refs.gestureSamples.current,[]);assert.equal(f.refs.submittedActions.current.pending,0);assert.equal(f.status.getSnapshot().pending,0);
});

test('real factory guards captured actor/workspace/generations before dispatch and finally releases every registration',async()=>{
 for(const mode of ['actor','workspace','generation']){const gate=deferred(),f=fixture({gate:gate.promise}),transport=f.create(),pending=transport.action('edit',{start:0,end:1,sequence:'T'},false,0);const handled=mode==='generation'?pending:assert.rejects(pending,/Account switched|Workspace switched/);if(mode==='actor')f.refs.statusIdentity.current.userId='other';else if(mode==='workspace')f.refs.workRef.current={...f.refs.workRef.current,id:'B'};else f.refs.loadGeneration.current++;gate.resolve();await handled;assert.equal(f.requests.length,0);assert.equal(f.retained.length,0);assert.equal(f.status.getSnapshot().pending,0);assert.equal(f.refs.submittedActions.current.pending,0);}
});

test('real factory removes durable issued journal ACK without adopting UI under a switched actor',async()=>{
 const response=deferred(),f=fixture({api:()=>response.promise}),transport=f.create(),pending=transport.action('edit',{start:0,end:1,sequence:'T'});for(let tick=0;tick<10&&!f.requests.length;tick++)await Promise.resolve();assert.equal(f.requests.length,1);f.refs.statusIdentity.current.userId='other';response.resolve({workspace:{...f.refs.workRef.current,revision:1},event:{id:'issued'}});await pending;assert.equal(f.removed.length,1);assert.equal(f.events.some(e=>e[0]==='setWork'),false);assert.equal(f.status.getSnapshot().pending,0);
});

test('real factory queued role downgrade preserves local viewer handling with no private transport',async()=>{
 const gate=deferred(),f=fixture({gate:gate.promise}),transport=f.create(),pending=transport.action('view',{center:8,span:42});f.refs.workRef.current.roles.u='viewer';gate.resolve();await pending;assert.equal(f.requests.length,0);assert.equal(f.retained.length,0);assert.equal(f.refs.viewRef.current.center,8);assert.equal(f.events.some(e=>e[0]==='setView'),true);assert.equal(f.status.getSnapshot().pending,0);assert.equal(f.refs.submittedActions.current.pending,0);
});

test('real factory reconciles contiguous compact ACK and fetches gaps without bypassing ownership checks',async()=>{
 for(const gap of [false,true]){const f=fixture({api:async(url,request,refs)=>request?{revision:gap?3:1,event:{...request,userId:'u',revision:gap?3:1,time:1}}:{...refs.workRef.current,revision:3}}),transport=f.create();await transport.action('view',{center:8});assert.equal(f.refs.workRef.current.revision,gap?3:1);assert.equal(f.requests.length,gap?2:1);if(!gap)assert.equal(f.refs.workRef.current.state.view.center,8);else assert.equal(f.requests[1].url,'/workspaces/A');assert.equal(f.status.getSnapshot().pending,0);}
 const refreshed=deferred(),f=fixture({api:async(url,request)=>request?{revision:3,event:{revision:3}}:refreshed.promise}),transport=f.create(),pending=transport.action('view',{center:8});for(let tick=0;tick<20&&f.requests.length<2;tick++)await Promise.resolve();assert.equal(f.requests.length,2);f.refs.statusIdentity.current.userId='other';refreshed.resolve({...f.refs.workRef.current,revision:3});await pending;assert.equal(f.refs.workRef.current.revision,0);assert.equal(f.status.getSnapshot().pending,0);
});

test('real accept maps remote edits, acknowledges exact draft and preserves dirty local camera',()=>{
 const f=fixture(),transport=f.create(),before=f.refs.workRef.current,event={id:'remote',type:'edit',payload:{start:0,end:0,sequence:'AAA'},userId:'other',revision:1},next={...before,state:applyAction(before.state,event),events:[event],revision:1};f.draft={owner:'A',operationId:'remote',sequence:'retained until matching event'};f.refs.viewDirty.current=true;f.refs.viewRef.current={center:999,span:42};transport.accept(next);assert.deepEqual(f.range,{start:5,end:7});assert.equal(f.draft,null);assert.equal(f.refs.workRef.current,next);assert.equal(f.refs.viewRef.current.center,999);assert.equal(f.events.some(e=>e[0]==='setView'),false);
});

test('real accept workspace adoption invalidates modal intent and resets navigation before publication',()=>{
 const f=fixture(),transport=f.create();f.refs.navigationPreviewRef.current={generation:0};f.refs.gestureSamples.current=[{}];const next={...f.refs.workRef.current,id:'B'};transport.accept(next);assert.equal(f.refs.loadGeneration.current,1);assert.equal(f.refs.navigationPreviewRef.current,null);assert.deepEqual(f.refs.gestureSamples.current,[]);const invalidation=f.events.findIndex(e=>e[0]==='invalidateModalOwner'),publication=f.events.findIndex(e=>e[0]==='setWork');assert.ok(invalidation>=0&&invalidation<publication);assert.deepEqual(f.events[invalidation],['invalidateModalOwner','u','B']);assert.equal(f.refs.workRef.current,next);
});

test('App constructs transport after derived source before recovery with canonical refs and no memo/effect replacement',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),call=app.indexOf('  const {accept,action}=createWorkspaceTransport(');assert.ok(call>app.indexOf('  const state = useMemo('));assert.ok(call<app.indexOf('  useWorkspaceRecovery('));assert.match(app,/browsingReference:state.browsingReference,workRef,statusIdentity,workingTargets,loadGeneration/);assert.doesNotMatch(app,/function (accept|action)\(/);assert.doesNotMatch(source,/useMemo|useCallback|useRef|useEffect|useState/);assert.match(source,/function accept\(w\)/);assert.match(source,/function action\(type, payload/);
});
