import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {isWorkspaceSourceRetirement} from '../src/owned-workspace-publication.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {initialState,applyAction} from '../shared/model.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function deferred(){let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};}
function response(value){const body=JSON.stringify(value);return new Response(body,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});}

for(const committed of [true,false])test('original VIEW source retirement '+(committed?'after exact committed head':'with outcome still unknown')+' retains outcome truth',async()=>{
 const priorFetch=globalThis.fetch,priorStorage=globalThis.localStorage,storage=new Map(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusIdentity={current:{userId:'u'}},loadGeneration={current:0};
 const load={id:'load',type:'load',revision:1,userId:'u',payload:{genome:'custom',chrom:'SIMULATED-view-race',start:0,sequence:'AACCGGTT',tracks:[{id:'late',kind:'custom',features:[]}]}};
 let server={id:'A',owner:'u',members:[{id:'u'}],roles:{u:'owner'},initial:initialState(),state:applyAction(initialState(),load),events:[load],revision:1},issued=null,aborted=null,pending=0,transport,reader;
 const workRef={current:server},faults=[],reads=[],dispatched=deferred(),refreshed=deferred(),view={center:6,span:12,camera:{position:[0,1,20],target:[0,0,0]}};
 const controller=createWorkspacePublicationController({authRef,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()});
 const input={user:{id:'u'},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,workRef,statusIdentity,loadGeneration,workingTargets:{current:new Map()},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:true},viewRef:{current:view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null},publicationOwner:controller,fail:message=>faults.push(message),readSavedWorkspace:async options=>{const result=await reader.readSavedWorkspace(options);reads.push(result.status);refreshed.resolve();return result;}};
 for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setModal'])input[key]=()=>{};
 input.setPendingActions=update=>{pending=typeof update==='function'?update(pending):update;};
 const append=event=>{server={...server,state:applyAction(server.state,event),events:[...server.events,event],revision:event.revision};};
 try{
  globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
  globalThis.fetch=(url,options)=>{
   if(options.method==='GET')return Promise.resolve(response(server));
   assert.equal(issued,null,'one exact original VIEW POST; no hidden retry');issued={url,request:JSON.parse(options.body),signal:options.signal};assert.equal(issued.request.type,'view');assert.ok(options.headers['X-BioLens-Owned-Action']);
   if(committed)append({id:issued.request.id,type:'view',payload:issued.request.payload,userId:'u',revision:server.revision+1,time:123});
   dispatched.resolve();return new Promise((resolve,reject)=>{const abort=()=>{aborted=options.signal.reason;reject(aborted);};options.signal.addEventListener('abort',abort,{once:true});if(options.signal.aborted)abort();});
  };
  controller.bindGovernor(governor);transport=createWorkspaceTransport(input);const native=await controller.read('/workspaces/A',{isCurrent:()=>true});transport.accept(native);assert.ok(controller.readSupport(native));input.viewDirty.current=true;input.viewRef.current=view;
  reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef,statusIdentity,authIdentity:authRef,loadGeneration,readAccept:()=>transport.accept,setStatus(){},publicationOwner:controller});
  const operation=transport.action('view',view,false,null,'exact-view-operation'),observed=operation.then(value=>({value}),error=>({error}));await dispatched.promise;
  append({id:'metadata',type:'track',payload:{id:'late',pinned:true},userId:'u',revision:server.revision+1,time:124});
  const next=await controller.read('/workspaces/A',{isCurrent:()=>true});transport.accept(next);
  const outcome=await observed;await refreshed.promise;
  assert.equal(issued.request.id,'exact-view-operation');assert.equal(aborted?.name,'AbortError');assert.equal(outcome.error,aborted,'original API transport signal reason is forwarded unchanged');assert.equal(isWorkspaceSourceRetirement(aborted),false,'native fetch cancellation is not the existing private source-retirement error brand');
  assert.deepEqual(reads,['available']);assert.equal(pending,0);assert.equal(workRef.current.state.sequence,'AACCGGTT');
  const exact=workRef.current.events.find(event=>event.id===issued.request.id);
  if(committed){assert.equal(exact.type,'view');assert.equal(exact.userId,'u');assert.deepEqual(exact.payload,issued.request.payload);assert.equal(input.viewDirty.current,false,'actual native refresh proves this exact local view saved');assert.deepEqual(faults,[],'exact confirmed VIEW must not leave a raw default-abort error toast');}
  else{assert.equal(exact,undefined);assert.equal(input.viewDirty.current,true,'issued-but-unconfirmed VIEW remains unsaved');assert.ok(faults.length>0,'genuine unresolved transport failure is not silently discarded');}
 }finally{controller.retire();assert.deepEqual(governor.diagnostics().used,zero);governor.dispose();globalThis.fetch=priorFetch;if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
});
