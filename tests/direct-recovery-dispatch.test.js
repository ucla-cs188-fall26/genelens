import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import * as journal from '../src/recovery-journal.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';

const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
test('actual direct transport and recovery join a held second original operation without a third POST',async()=>{
 const previous={fetch:globalThis.fetch,localStorage:globalThis.localStorage,window:globalThis.window};
 const values=new Map();globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 globalThis.window=new EventTarget();
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'held',start:0,sequence:'ACGT',source:'SIMULATED'}});
 const original={id:'work-held',owner:'actor-held',roles:{'actor-held':'owner'},initial:state,state,revision:0,events:[]};
 const refs={workRef:{current:original},statusIdentity:{current:{workspaceId:original.id,userId:original.owner}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null}};
 const first=deferred(),second=deferred(),firstStarted=deferred(),secondStarted=deferred(),writes=[],errors=[];
 let replay,firstAction,secondAction;
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);writes.push(body);
  if(body.id==='first'){firstStarted.resolve();await first.promise;}else{secondStarted.resolve();await second.promise;}
  const current=refs.workRef.current,existing=current.events.find(event=>event.id===body.id);
  const event=existing||{id:body.id,type:body.type,payload:body.payload,userId:original.owner,revision:current.revision+1,time:current.revision+1};
  if(!existing)event.inverse=inverseAction(current.state,event);
  const workspace=existing?current:{...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision};
  return {ok:true,json:async()=>({workspace,event,revision:workspace.revision})};
 };
 const input={user:{id:original.owner},historyIndex:null,browsingReference:false,...refs,fail:message=>errors.push(message)};
 for(const name of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal'])input[name]=()=>{};
 const transport=createWorkspaceTransport(input);
 try{
  firstAction=transport.action('edit',{start:0,end:0,sequence:'TT'},false,null,'first');await firstStarted.promise;
  first.resolve();await firstAction;
  secondAction=transport.action('edit',{start:0,end:2,sequence:'GA'},false,null,'second');await secondStarted.promise;
  assert.equal(writes.length,2);assert.equal(journal.list({workspaceId:original.id,userId:original.owner}).length,1);
  replay=journal.replay({workspaceId:original.id,userId:original.owner,send:async request=>{
   const response=await globalThis.fetch('/recovery',{body:JSON.stringify({id:request.id,revision:request.revision,type:request.type,payload:request.payload})});return response.json();
  }});
  // Drain dispatch reaches its sender synchronously before its first await.
  await Promise.resolve();assert.equal(writes.length,2,'a pending original direct dispatch must be joined, not replayed concurrently');
  second.resolve();await secondAction;assert.equal((await replay).status,'saved');
  assert.deepEqual(writes.map(body=>[body.id,body.revision,body.compact]),[['first',0,true],['second',1,true]]);
  assert.equal(refs.workRef.current.state.sequence,'GAACGT');assert.equal(refs.workRef.current.events.length,2);
  assert.deepEqual(journal.list({workspaceId:original.id,userId:original.owner}),[]);assert.deepEqual(errors,[]);
 }finally{
  first.resolve();second.resolve();await Promise.allSettled([firstAction,secondAction,replay].filter(Boolean));
  for(const [name,value] of Object.entries(previous)){if(value===undefined)delete globalThis[name];else globalThis[name]=value;}
 }
});
