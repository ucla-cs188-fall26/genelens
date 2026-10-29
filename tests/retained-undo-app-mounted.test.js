import {EventEmitter} from 'node:events';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useRetainedWorkspaceUndo} from '../src/use-retained-workspace-undo.js';
import * as recoveryJournal from '../src/recovery-journal.js';
import {api} from '../src/api.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
const recoverySource=await readFile(new URL('../src/UndoTargetRecovery.js',import.meta.url),'utf8');
const UndoTargetRecovery=Function('React','native',recoverySource.replace(/^import .*;$/m,'').replace('export default function','return function').replaceAll('React.createElement','native'))(React,(...args)=>globalThis.__undoEditorHost.create(...args));
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const child of Object.values(node))if(Array.isArray(child))child.forEach(walk);else if(child&&typeof child==='object')walk(child);}
walk(createRequire(import.meta.url)('@babel/parser').parse(source,{sourceType:'module',plugins:['jsx']}));
const declarations=['undoSourceEvent','undoLifetime','retainedUndo'].map(name=>{const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));assert.equal(matches.length,1);return source.slice(matches[0].start,matches[0].end);}).join('\n');

async function nativeUndoReply(work,body,user){
 const server=structuredClone(work),routes=[];installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>server,data:w=>w,save:async()=>{},broadcast(){}});
 const req={params:{id:work.id},auth:{userId:user.id,user:{...user,name:user.name||'User'}},headers:{'x-biolens-owned-action':'retained-undo-v1'},body},res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(code){this.statusCode=code;return this;}}));await routes.find(r=>r.path.endsWith('/undo')).handlers.at(-1)(req,res);return new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});
}
function bindNativeUndo(env){const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');env.governor=createEvidenceResourceGovernor(policy.aggregate);env.publicationOwner.bindGovernor(env.governor);}
function acceptNativeUndo(env,workspace){const token=env.publicationOwner.prepareAccept(workspace);assert.ok(token,'actual original native inverse response has its private admission');env.workRef.current=workspace;env.work=workspace;assert.equal(token.commit(),true);}

test('actual App adapter retains target, reconciles original ACK, and retires auth/source/ABA callbacks',async()=>{
 const names=['IS_REACT_ACT_ENVIRONMENT','localStorage','navigator','fetch'],previous=new Map(names.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const values=new Map(),requests=[],notices=[];let capture;
 const initial=initialState(),load={id:'load-A',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'source',start:0,sequence:'AACG',source:'SIMULATED'}};
 const loaded=applyAction(initial,load),edit={id:'target',userId:'actor',revision:2,type:'edit',payload:{start:0,end:1,sequence:'T',transactionId:'typing'},inverse:inverseAction(loaded,{type:'edit',payload:{start:0,end:1,sequence:'T'}})};
 const work={id:'work',owner:'actor',members:['actor'],roles:{actor:'owner'},initial,events:[load],revision:1,state:loaded};
 const env={useMemo,useRetainedWorkspaceUndo,api,recoveryJournal,work,user:{id:'actor'},authIdentity:{current:{phase:'verified',userId:'actor'}},loadGeneration:{current:1},historyIndex:null,readOnlyProject:false,workRef:{current:work},statusIdentity:{current:{userId:'actor'}},committedDraftAcceptance:{current:{historyIndex:null}},draftPending:true,canDispatchWorkspaceRecovery:()=>true,isSyncPaused:()=>false,setNotice:message=>notices.push(message),setRecoveryCount(){},accept:workspace=>acceptNativeUndo(env,workspace),capture:value=>{capture=value;},useLayoutEffect};
 for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:true,navigator:{onLine:true},localStorage:{get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},fetch:async(url,options)=>{const body=JSON.parse(options.body);requests.push({url,body});assert.equal(url,'/api/workspaces/work/undo');return nativeUndoReply(env.workRef.current,body,env.user);}}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 env.publicationOwner=createWorkspacePublicationController({authRef:env.authIdentity,statusRef:env.statusIdentity,workRef:env.workRef,loadRef:env.loadGeneration,policy:evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence});env.followingRef={current:null};bindNativeUndo(env);assert.equal(env.publicationOwner.readSupport(env.work),null,'original controlled transport fixture has no admitted native source');
 env.selectionIntent=createSelectionIntent();env.setRange=()=>{};env.updateView=()=>{};env.viewRef={current:{strand:'+'}};
 const View=Function('env',`return function View(){with(env){${declarations};useLayoutEffect(()=>capture(retainedUndo));return null;}}`)(env);
 const root=createRoot({width:20,height:20}),render=async()=>act(async()=>{root.render(React.createElement(React.StrictMode,null,React.createElement(View)));await new Promise(resolve=>setImmediate(resolve));});
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  capture.registerUndoTargetProvider(()=>({targetOperationIds:['target'],transactionId:'typing',baselineRevision:1,display:{strand:'-',selection:{start:0,end:1}}}),{});
  const globalCommands=createWorkspaceRevisionCommands({...env,bookmarkNameIntent:{current:0},retainedUndo:capture,isCurrentInteraction:()=>true});
  await act(async()=>{assert.equal(globalCommands.undo().status,'waiting-for-target');assert.equal(capture.request().count,2);await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(requests.length,0);assert.equal(recoveryJournal.list({workspaceId:'work',userId:'actor'}).length,1);assert.ok(notices.some(message=>/2 presses coalesced/.test(message)));
  env.work={...work,events:[load,edit],revision:2,state:applyAction(loaded,edit)};env.workRef.current=env.work;env.draftPending=false;await render();
  assert.equal(requests.length,1);assert.deepEqual(requests[0].body.payload.targetOperationIds,['target']);assert.equal(requests[0].body.payload.display.strand,'-');assert.equal(recoveryJournal.list({workspaceId:'work',userId:'actor'}).length,0);
  const old=capture.request;env.authIdentity.current={phase:'pending',userId:null};assert.equal(old().status,'unavailable');await render();env.authIdentity.current={phase:'verified',userId:'actor'};await render();assert.equal(old().status,'unavailable','verified ABA must not revive old controller');
  const beforeSource=capture.request;env.work={...env.work,events:[...env.work.events,{...load,id:'load-B',revision:3}],revision:3};env.workRef.current=env.work;assert.equal(beforeSource().status,'unavailable','synchronous canonical load retires old source even before React commit');await render();assert.equal(beforeSource().status,'unavailable');
  await act(async()=>root.unmount());assert.equal(capture.request().status,'unavailable');assert.equal(requests.length,1);
  for(const name of ['WorkspaceSequenceLens','WorkspaceSequenceDock']){const element=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name===name);assert.ok(element.attributes.some(attribute=>attribute.name?.name==='registerUndoTargetProvider'&&source.slice(attribute.value.expression.start,attribute.value.expression.end)==='retainedUndo.registerUndoTargetProvider'));}
  assert.match(source,/readUndoDispatchers:\(\)=>retainedUndo\.readDispatchers\(\)/);
  const revisionFactory=nodes.find(node=>node.type==='CallExpression'&&node.callee.name==='createWorkspaceRevisionCommands'&&node.arguments[0]?.type==='ObjectExpression');assert.ok(revisionFactory.arguments[0].properties.some(property=>property.key.name==='retainedUndo'));
  const recoverySurface=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='UndoTargetRecovery');assert.ok(recoverySurface.attributes.some(attribute=>attribute.name?.name==='recovery'&&source.slice(attribute.value.expression.start,attribute.value.expression.end)==='retainedUndo.targetRecovery'));
  const viewFactory=nodes.find(node=>node.type==='CallExpression'&&node.callee.name==='createWorkspaceViewCommands');const strandIntent=viewFactory.arguments[0].properties.find(property=>property.key.name==='onStrandIntent');assert.equal(source.slice(strandIntent.value.start,strandIntent.value.end),'()=>selectionIntent.invalidate()');
 }finally{try{await act(async()=>root.unmount());}catch{}env.publicationOwner.retire();env.governor.dispose();for(const [key,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});

for(const [strand,selectionMode] of ['+','-'].flatMap(strand=>['current','new-selection','new-strand','new-strand-aba','retire-source','retire-history','retire-actor','retire-workspace','unmount'].map(mode=>[strand,mode])))test(`${strand}: actual App block and actual editor retain pending undo until held original response becomes canonical${selectionMode==='current'?'':` (${selectionMode})`}`,async()=>{
 const savedFetch=globalThis.fetch,savedNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const calls=[],notices=[],issued=[],restoredTargets=[];let release,releaseInverse;const held=new Promise(resolve=>{release=resolve;}),heldInverse=new Promise(resolve=>{releaseInverse=resolve;});let env;
 const View=Function('env',`return function View({Editor,editorProps}){with(env){${declarations};return React.createElement(React.Fragment,null,React.createElement(Editor,{...editorProps,acknowledgedRevision:work.revision,acknowledgedEvents:work.events,state:work.state,onEdit:submitOriginal,onUndo:()=>retainedUndo.request(false),onRedo:()=>retainedUndo.request(true),undoStatus:retainedUndo.status,registerUndoTargetProvider:retainedUndo.registerUndoTargetProvider}),React.createElement(UndoTargetRecovery,{recovery:retainedUndo.targetRecovery}));}}`);
 let Bound;
 const wrap=(Editor,editorProps)=>{
  // The editor's strand-labelled fixture key is also the server workspace ID.
  editorProps={...editorProps,recoveryKey:editorProps.recoveryKey.replace('+','plus')};
  if(!env){
   const initial=initialState(),load={id:'load',type:'load',userId:editorProps.userId,revision:1,payload:{genome:editorProps.state.genome,chrom:editorProps.state.chrom,start:editorProps.state.start,sequence:editorProps.state.sequence,source:editorProps.state.source}},work={id:editorProps.recoveryKey,owner:editorProps.userId,members:[editorProps.userId],roles:{[editorProps.userId]:'owner'},initial,state:editorProps.state,events:[load],revision:1};
   env={React,useMemo,useRetainedWorkspaceUndo,api,recoveryJournal,work,user:{id:editorProps.userId},authIdentity:{current:{phase:'verified',userId:editorProps.userId}},loadGeneration:{current:1},historyIndex:null,readOnlyProject:false,workRef:{current:work},statusIdentity:{current:{userId:editorProps.userId}},committedDraftAcceptance:{current:{historyIndex:null}},draftPending:true,canDispatchWorkspaceRecovery:()=>true,isSyncPaused:()=>false,setNotice:message=>notices.push(message),setRecoveryCount(){},accept:workspace=>acceptNativeUndo(env,workspace),submitOriginal:async(payload,options)=>{issued.push({payload,options});await held;const current=env.work,event={id:options.operationId,userId:editorProps.userId,type:'edit',payload,revision:current.revision+1,inverse:inverseAction(current.state,{type:'edit',payload})};env.work={...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision};env.workRef.current=env.work;env.draftPending=false;return event;}};
   env.setRange=selection=>restoredTargets.push(structuredClone(selection));
   env.publicationOwner=createWorkspacePublicationController({authRef:env.authIdentity,statusRef:env.statusIdentity,workRef:env.workRef,loadRef:env.loadGeneration,policy:evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence});env.followingRef={current:null};bindNativeUndo(env);assert.equal(env.publicationOwner.readSupport(env.work),null,'original held editor transport has no admitted native source');
   env.selectionIntent=createSelectionIntent();
   env.viewRef={current:{strand}};env.UndoTargetRecovery=UndoTargetRecovery;
   env.updateView=patch=>{env.restoredView={...env.restoredView,...patch};};
   Bound=View(env);
  }
  return React.createElement(React.StrictMode,null,React.createElement(Bound,{Editor,editorProps}));
 };
 Object.defineProperty(globalThis,'navigator',{configurable:true,writable:true,value:{onLine:true}});
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({url,body});assert.match(url,/\/undo$/);
  const original=env.work.events.find(event=>event.id===body.payload.targetOperationIds.at(-1));
  assert.ok(original?.inverse,'the fixture must acknowledge the actual original inverse');
  const response=await nativeUndoReply(env.work,body,env.user);
  await heldInverse;return response;
 };
 try{await mountedUndoEditor(strand,async f=>{
  try{
   f.input().setSelectionRange(f.nativeDisplayOffset(0),f.nativeDisplayOffset(1));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(issued.length,1);await act(async()=>{f.input().props.onKeyDown(f.event({key:'z',metaKey:true}));await new Promise(resolve=>setImmediate(resolve));});
   assert.equal(calls.length,0);assert.match(f.summary(),/undo requested.*waiting/i);assert.equal(recoveryJournal.list({workspaceId:env.work.id,userId:env.user.id}).length,1);
   release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));await f.render({});
   assert.equal(calls.length,1);
   if(selectionMode!=='current'&&selectionMode!=='new-strand')env.selectionIntent.wrap(()=>{})({start:300,end:301});
   if(selectionMode==='new-strand')env.viewRef.current.strand=strand==='+'?'-':'+';
   if(selectionMode==='new-strand-aba'){env.selectionIntent.invalidate();env.viewRef.current.strand=strand==='+'?'-':'+';env.selectionIntent.invalidate();env.viewRef.current.strand=strand;}
   releaseInverse();await act(async()=>new Promise(resolve=>setImmediate(resolve)));await f.render({});
   assert.equal(calls.length,1);assert.deepEqual(calls[0].body.payload.targetOperationIds,[issued[0].options.operationId]);assert.equal(calls[0].body.payload.transactionId,issued[0].payload.transactionId);assert.equal(calls[0].body.payload.display.strand,strand);assert.equal(issued.length,1,'undo never manufactures another editor edit');assert.equal(recoveryJournal.list({workspaceId:env.work.id,userId:env.user.id}).length,0);
   assert.equal(env.work.state.sequence,f.dna,'the acknowledged original inverse restores the actual sequence');
   assert.doesNotMatch(f.summary(),/Undo requested.*waiting for original edit acknowledgment/i,'editor must not keep announcing waiting after exact inverse acknowledgment');
   const restoreButton=()=>[...f.nodes].find(node=>node.tagName==='BUTTON'&&node.props.children==='Restore undo target');
   if(selectionMode!=='current'){
    assert.deepEqual(restoredTargets,[],'newer local selection/strand intent wins over late inverse ACK');
    assert.ok(restoreButton(),'actual reachable restore button must be mounted');assert.equal(restoreButton().props.type,'button');
    const literalRestore=restoreButton().props.onClick;
    if(selectionMode==='retire-source')env.workRef.current={...env.work,events:[...env.work.events,{id:'replacement',type:'load',revision:env.work.revision+1}]};
    if(selectionMode==='retire-history')env.committedDraftAcceptance.current={historyIndex:1};
    if(selectionMode==='retire-actor')env.authIdentity.current={phase:'pending',userId:null};
    if(selectionMode==='retire-workspace')env.workRef.current={...env.work,id:'another-workspace'};
    if(selectionMode==='unmount')await f.unmount();
    if(selectionMode.startsWith('retire-')||selectionMode==='unmount'){
     let restored;await act(async()=>{restored=literalRestore();});assert.equal(restored,false,'literal old native button cannot restore a retired presentation owner');
     assert.deepEqual(restoredTargets,[]);assert.equal(calls.length,1,'canonical inverse remains acknowledged without another POST');return;
    }
    await act(async()=>restoreButton().props.onClick());
   }
   assert.deepEqual(restoredTargets,[calls[0].body.payload.display.selection],'EDIT10 must publish the first captured working target after the real inverse ACK');
   assert.equal(env.restoredView.strand,strand);assert.equal(restoreButton(),undefined);
  }finally{release();releaseInverse();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
 },{wrap});}finally{env?.publicationOwner?.retire();env?.governor?.dispose();globalThis.fetch=savedFetch;if(savedNavigator)Object.defineProperty(globalThis,'navigator',savedNavigator);else delete globalThis.navigator;}
});
