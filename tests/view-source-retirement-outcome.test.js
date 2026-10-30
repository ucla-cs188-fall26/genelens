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
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function deferred(){let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};}
function response(value){const body=JSON.stringify(value);return new Response(body,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}});}

for(const scenario of [{name:'exact committed head',committed:true},{name:'wire-normalized unknown fields',committed:true,normalized:true},{name:'outcome still unknown',committed:false},{name:'same ID but different full payload',committed:true,mismatch:true},{name:'same ID but another actor',committed:true,wrongActor:true},{name:'generic abort despite matching saved event',committed:true,generic:true},{name:'external abort despite matching saved event',committed:true,external:true},{name:'external abort during original ACK body read',committed:true,externalBody:true},{name:'same-actor session replacement after refresh',committed:true,retire:'session'},{name:'history replacement after refresh',committed:true,retire:'history'},{name:'workspace replacement after refresh',committed:true,retire:'workspace'}])test('original VIEW source retirement '+scenario.name+' retains outcome truth',async()=>{
 const {committed}=scenario,isExternal=scenario.external||scenario.externalBody,confirmed=committed&&!scenario.mismatch&&!scenario.generic&&!scenario.wrongActor&&!isExternal&&!scenario.retire;let history=null;
 const priorFetch=globalThis.fetch,priorStorage=globalThis.localStorage,storage=new Map(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusIdentity={current:{userId:'u'}},loadGeneration={current:0};
 const load={id:'load',type:'load',revision:1,userId:'u',payload:{genome:'custom',chrom:'SIMULATED-view-race',start:0,sequence:'AACCGGTT',tracks:[{id:'late',kind:'custom',features:[]}]}};
 let server={id:'A',owner:'u',members:[{id:'u'}],roles:{u:'owner'},initial:initialState(),state:applyAction(initialState(),load),events:[load],revision:1},issued=null,aborted=null,pending=0,transport,reader;
 const workRef={current:server},faults=[],reads=[],dispatched=deferred(),refreshed=deferred(),bodyStarted=deferred(),view={center:6,span:12,camera:{position:[0,1,20],target:[0,0,0]},...(scenario.normalized?{unknownUndefined:undefined,unknownNonfinite:Infinity}:{})},external=new AbortController();
 const controller=createWorkspacePublicationController({authRef,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()});
 const input={user:{id:'u'},historyIndex:null,readCommittedHistory:()=>history,browsingReference:false,workRef,statusIdentity,loadGeneration,workingTargets:{current:new Map()},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:true},viewRef:{current:view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null},publicationOwner:isExternal?{...controller,readViewAction:(workspace,request,options)=>controller.readViewAction(workspace,request,{...options,signal:external.signal}).catch(error=>{aborted=error;throw error;})}:controller,fail:message=>faults.push(message),readSavedWorkspace:async options=>{const result=await reader.readSavedWorkspace(options);reads.push(result.status);if(scenario.retire==='session'){authRef.current={phase:'verified',userId:'u'};controller.retireSession();}else if(scenario.retire==='history')history=0;else if(scenario.retire==='workspace')workRef.current={...workRef.current,id:'B'};refreshed.resolve();return result;}};
 for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setModal'])input[key]=()=>{};
 input.setPendingActions=update=>{pending=typeof update==='function'?update(pending):update;};
 const append=event=>{server={...server,state:applyAction(server.state,event),events:[...server.events,event],revision:event.revision};};
 try{
  globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
  globalThis.fetch=(url,options)=>{
   if(options.method==='GET')return Promise.resolve(response(server));
   assert.equal(issued,null,'one exact original VIEW POST; no hidden retry');issued={url,request:JSON.parse(options.body),signal:options.signal};assert.equal(issued.request.type,'view');assert.ok(options.headers['X-BioLens-Owned-Action']);
   if(committed)append({id:issued.request.id,type:'view',payload:scenario.mismatch?{...issued.request.payload,extra:'Different original field'}:issued.request.payload,userId:scenario.wrongActor?'peer':'u',revision:server.revision+1,time:123});
   dispatched.resolve();if(scenario.externalBody){const event=server.events.find(event=>event.id===issued.request.id),body=JSON.stringify({event,revision:event.revision});return Promise.resolve(new Response(new ReadableStream({pull(){bodyStarted.resolve();return new Promise(()=>{});},cancel(){}},{highWaterMark:0}),{headers:{[ACTION_ACK_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}}));}return new Promise((resolve,reject)=>{const abort=()=>{aborted=scenario.generic?new DOMException('SIMULATED unrelated generic abort','AbortError'):options.signal.reason;reject(aborted);};options.signal.addEventListener('abort',abort,{once:true});if(options.signal.aborted)abort();});
  };
  controller.bindGovernor(governor);transport=createWorkspaceTransport(input);const native=await controller.read('/workspaces/A',{isCurrent:()=>true});transport.accept(native);assert.ok(controller.readSupport(native));input.viewDirty.current=true;input.viewRef.current=view;
  reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef,statusIdentity,authIdentity:authRef,loadGeneration,readAccept:()=>transport.accept,setStatus(){},publicationOwner:controller});
  const operation=transport.action('view',view,false,null,'exact-view-operation'),observed=operation.then(value=>({value}),error=>({error}));await dispatched.promise;
  if(scenario.externalBody)await bodyStarted.promise;if(isExternal)external.abort();append({id:'metadata',type:'track',payload:{id:'late',pinned:true},userId:'u',revision:server.revision+1,time:124});
  const next=await controller.read('/workspaces/A',{isCurrent:()=>true});transport.accept(next);
  const outcome=await observed;await refreshed.promise;
  assert.equal(issued.request.id,'exact-view-operation');assert.equal(aborted?.name,'AbortError');assert.equal(isWorkspaceSourceRetirement(aborted),!scenario.generic&&!isExternal,'only genuine parent retirement propagates its existing private brand');if(!confirmed)assert.equal(outcome.error,aborted,'unconfirmed/generic failure is forwarded unchanged');
  assert.deepEqual(reads,['available']);assert.equal(pending,0);assert.equal(workRef.current.state.sequence,'AACCGGTT');
  const exact=workRef.current.events.find(event=>event.id===issued.request.id);
  if(confirmed){assert.equal(outcome.error,undefined);assert.equal(exact.type,'view');assert.equal(exact.userId,'u');assert.deepEqual(exact.payload,issued.request.payload);assert.equal(input.viewDirty.current,!!scenario.normalized,'confirmation never forcibly clears local fields absent from the stored view');if(scenario.normalized){assert.equal(issued.request.payload.unknownNonfinite,null);assert.equal(Object.hasOwn(issued.request.payload,'unknownUndefined'),false);}assert.deepEqual(faults,[],'exact confirmed VIEW must not leave a raw default-abort error toast');}
  else{if(!committed){assert.equal(exact,undefined);assert.equal(input.viewDirty.current,true,'issued-but-unconfirmed VIEW remains unsaved');}if(scenario.retire)assert.deepEqual(faults,[],'old owner cannot publish failure into a successor context after awaiting refresh');else assert.ok(faults.length>0,'unconfirmed or unrelated generic failure is not silently discarded');}
 }finally{controller.retire();assert.deepEqual(governor.diagnostics().used,zero);governor.dispose();globalThis.fetch=priorFetch;if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
});
