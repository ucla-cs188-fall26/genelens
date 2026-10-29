import test from 'node:test';
import {EventEmitter} from 'node:events';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import assert from 'node:assert/strict';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {initialState} from '../shared/model.js';
import {installWorkspaceCollectionRoutes,installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {readOwnedWorkspaceTrack} from '../src/owned-workspace-publication.js';

test('actual birth route emits native full-body census after durable save',async()=>{
 const routes=[],saved={id:'native-id',members:['u']};let release;const barrier=new Promise(resolve=>release=resolve);
 installWorkspaceCollectionRoutes({get(){},post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},newWorkspace:()=>saved,data:w=>w,save:()=>barrier});
 const res=serializedWorkspaceResponse({status(){return this;},json(value){this.wireBody=JSON.stringify(value);return this;}}),pending=routes.find(r=>r.path==='/api/workspaces').handlers.at(-1)({auth:{user:{}},body:{name:'New'},headers:{'x-biolens-owned-source':'birth-v1'}},res);
 assert.equal(res.wireBody,undefined);release();await pending;assert.ok(res.headers.get('x-biolens-workspace-shape'),'actual original birth response requires its exact body census');
});

for(const kind of ['create','join'])test('original '+kind+' POST funds unknown native identity before body and publishes full source',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:1},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve(),workQuantum:31}),original=globalThis.fetch,routes=[];
 const state=initialState();state.tracks=[{id:'native',features:Array.from({length:5001},(_,i)=>({id:'f'+i,unknown:{hash:'FULL_'+i}}))}];
 const saved={id:'server-generated-id',owner:kind==='create'?'u':'owner',members:kind==='create'?['u']:['owner'],roles:kind==='create'?{u:'owner'}:{owner:'owner'},invite:'secret',inviteRole:'viewer',initial:structuredClone(state),state,events:[],revision:0,unknown:{hash:'ENTIRE_NATIVE_WORKSPACE'}};
 let releaseSave,saving,requests=0,response;const savingStarted=new Promise(resolve=>saving=resolve),saveBarrier=new Promise(resolve=>releaseSave=resolve);
 installWorkspaceCollectionRoutes({get(){},post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},limited(){},newWorkspace:()=>saved,data:w=>w,save:async()=>{saving();await saveBarrier;},getDatabase:()=>({workspaces:{[saved.id]:saved},users:{owner:{id:'owner'},u:{id:'u'}}}),publicUser:u=>u,broadcast(){},durableReads:{}});
 controller.bindGovernor(governor);
 try{
  globalThis.fetch=async(url,options)=>{requests++;assert.equal(governor.diagnostics().used.readers,1);assert.equal(options.headers['X-BioLens-Owned-Source'],'birth-v1');const route=routes.find(r=>'/api'+(kind==='create'?'/workspaces':'/join')===r.path);assert.equal(url,route.path);const req={auth:{userId:'u',user:{id:'u'}},body:JSON.parse(options.body),headers:{'x-biolens-owned-source':options.headers['X-BioLens-Owned-Source']}},res=serializedWorkspaceResponse({statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.wireBody=JSON.stringify(value);return this;}});await route.handlers.at(-1)(req,res);response=new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});return response;};
  const request=kind==='create'?{name:'New'}:{invite:'secret'},pending=controller.readBirth(kind,request,{isCurrent:()=>true});await savingStarted;assert.equal(response,undefined,'save barrier precedes original native response');releaseSave();const born=await pending;
  assert.equal(requests,1);assert.equal(born.id,saved.id);assert.equal(born.state.tracks[0].features.length,5001);assert.equal(born.state.tracks[0].features[5000].unknown.hash,'FULL_5000');assert.equal(born.unknown.hash,'ENTIRE_NATIVE_WORKSPACE');assert.equal(Object.isFrozen(born.state.tracks[0].features[5000].unknown),true);
  const token=controller.prepareAccept(born);assert.ok(token);assert.equal(controller.prepareAccept(structuredClone(born)),null);workRef.current=born;++loadRef.current;assert.equal(token.commit(),true);const support=controller.readSupport(born);assert.ok(support);assert.ok(readOwnedWorkspaceTrack(born.state.tracks[0],born,support.scope));assert.equal(born.roles.u,kind==='create'?'owner':'viewer');
 }finally{releaseSave();globalThis.fetch=original;controller.retire();}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});

for(const mode of ['pressure','retired','wrong-actor','wrong-owner','bad-id'])test('native birth '+mode+' respects admission and original actor authority',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),original=globalThis.fetch;
 const state=initialState(),born={id:mode==='bad-id'?'../untrusted':'native',owner:mode==='wrong-owner'?'other':'u',members:[mode==='wrong-actor'?'other':'u'],roles:{u:'owner'},initial:state,state,events:[],revision:0};
 const text=JSON.stringify(born),response=new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});let headersSeen,releaseHeaders,blocker,sibling;const seen=new Promise(resolve=>headersSeen=resolve),hold=new Promise(resolve=>releaseHeaders=resolve);controller.bindGovernor(governor);
 try{
  globalThis.fetch=async()=>{headersSeen();await hold;return response;};const pending=controller.readBirth('create',{name:'New'},{isCurrent:()=>true});await seen;
  if(mode==='pressure'||mode==='retired'){
   const aggregate=governor.diagnostics();sibling=createGovernedEvidenceResourceLedger({governor,actorId:'other',sessionToken:{},isCurrent:()=>true,capacity:policy.aggregate.capacity,foregroundReserve:policy.aggregate.foregroundReserve});blocker=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:aggregate.capacity.retainedBytes-aggregate.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;
  }
  releaseHeaders();
  if(blocker){let settled=false;pending.then(()=>settled=true,()=>settled=true);for(let i=0;i<80;i++)await Promise.resolve();assert.equal(settled,false);assert.equal(response.bodyUsed,false,'native body is untouched before full unknown-id allocation');if(mode==='retired'){++loadRef.current;controller.reconcilePendingActions();await assert.rejects(pending,{name:'AbortError'});}else{blocker.release();blocker.finish();blocker=null;assert.equal((await pending).id,'native');}}
  else await assert.rejects(pending,{name:'UnpreparableInputError'});
  assert.equal(workRef.current,null);
 }finally{releaseHeaders();blocker?.release();blocker?.finish();sibling?.dispose();globalThis.fetch=original;controller.retire();}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});

for(const mode of ['focus','logout'])test('durable birth pending grant '+mode+' separates original response funding from publication',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),original=globalThis.fetch,sibling=createGovernedEvidenceResourceLedger({governor,actorId:'other',sessionToken:{},isCurrent:()=>true,capacity:policy.aggregate.capacity,foregroundReserve:policy.aggregate.foregroundReserve});controller.bindGovernor(governor);
 const state=initialState(),text=JSON.stringify({id:'native',owner:'u',members:['u'],roles:{u:'owner'},state,initial:state,events:[],revision:0}),response=new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});let seen,release,blocker,publish=true;const headers=new Promise(resolve=>seen=resolve),hold=new Promise(resolve=>release=resolve),funding=controller.captureDocumentFunding();
 try{
  globalThis.fetch=async()=>{seen();await hold;return response;};const pending=controller.readDocumentBirth({name:'New'},{isCurrent:funding,canPublish:()=>publish});await headers;const aggregate=governor.diagnostics();blocker=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:aggregate.capacity.retainedBytes-aggregate.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;release();for(let i=0;i<80;i++)await Promise.resolve();assert.equal(response.bodyUsed,false);
  publish=false;++loadRef.current;if(mode==='logout')authRef.current={phase:'pending',userId:null};controller.reconcilePendingActions();
  if(mode==='logout')await assert.rejects(pending,{name:'AbortError'});
  blocker.release();blocker.finish();blocker=null;
  if(mode==='focus'){const born=await pending;assert.equal(born.id,'native');assert.equal(controller.hasCandidate(born),false);assert.equal(controller.prepareAccept(born),null);assert.ok(governor.diagnostics().used.retainedBytes>0);await assert.rejects(controller.readWorkspaceAction(born,{id:'uncommitted-edit',revision:0,type:'edit',compact:true,payload:{start:0,end:0,sequence:'A'}},{isCurrent:()=>true}),{name:'UnpreparableInputError'});controller.discardReads(funding);assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});}
 }finally{release();blocker?.release();blocker?.finish();sibling.dispose();controller.retire();globalThis.fetch=original;}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});

test('actual durable document LOAD original full reply supplies census after original save',async()=>{
 const state=initialState(),saved={id:'native',owner:'u',members:['u'],roles:{u:'owner'},initial:state,state:structuredClone(state),events:[],revision:0},routes=[],writes=[];
 installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>saved,data:w=>w,save:async()=>writes.push('save'),broadcast:()=>writes.push('broadcast')});
 const req={params:{id:'native'},auth:{userId:'u',user:{id:'u',name:'User',color:'#123456'}},headers:{'x-biolens-owned-source':'document-v1'},body:{id:'original-load',revision:0,type:'load',payload:{genome:'custom',chrom:'native',start:0,sequence:'ACGT'}}},res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.wireBody=JSON.stringify(value);this.body=value;return this;}}));
 await routes.find(r=>r.path.endsWith('/events')).handlers.at(-1)(req,res);assert.deepEqual(writes,['save','broadcast']);assert.ok(res.headers.get('x-biolens-action-ack-shape'),'original durable full ACK allocation needs its actual census');assert.equal(res.body.workspace.state.sequence,'ACGT');assert.equal(res.body.event.id,'original-load');
});

for(const mode of ['focus','logout'])test('original durable child '+mode+' under full native response pressure preserves saved event and rejects stale source',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),original=globalThis.fetch,sibling=createGovernedEvidenceResourceLedger({governor,actorId:'other',sessionToken:{},isCurrent:()=>true,capacity:policy.aggregate.capacity,foregroundReserve:policy.aggregate.foregroundReserve}),routes=[];controller.bindGovernor(governor);
 const state=initialState(),saved={id:'native',owner:'u',members:['u'],roles:{u:'owner'},initial:state,state:structuredClone(state),events:[],revision:0};installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>saved,data:w=>w,save:async()=>{},broadcast(){}});
 let seen,release,response,blocker,publish=true,posts=0;const headers=new Promise(resolve=>seen=resolve),hold=new Promise(resolve=>release=resolve),funding=controller.captureDocumentFunding();
 try{
  globalThis.fetch=async(url,options)=>{posts++;if(url==='/api/workspaces'){const text=JSON.stringify(saved);return new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});}const req={params:{id:'native'},auth:{userId:'u',user:{id:'u',name:'User'}},headers:{'x-biolens-owned-source':'document-v1'},body:JSON.parse(options.body)},res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(code){this.statusCode=code;return this;}}));await routes.find(r=>r.path.endsWith('/events')).handlers.at(-1)(req,res);response=new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});seen();await hold;return response;};
  const born=await controller.readDocumentBirth({name:'New'},{isCurrent:funding,canPublish:()=>publish}),request={id:'actual-child-load',revision:0,type:'load',payload:{genome:'custom',chrom:'native',start:0,sequence:'ACGT'}};
  await assert.rejects(controller.readDocumentAction(structuredClone(born),request,{isCurrent:funding}),{name:'UnpreparableInputError'});assert.equal(posts,1);
  const pending=controller.readDocumentAction(born,request,{isCurrent:funding});await headers;assert.equal(saved.events.length,1);const aggregate=governor.diagnostics();blocker=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:aggregate.capacity.retainedBytes-aggregate.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;release();for(let i=0;i<80;i++)await Promise.resolve();assert.equal(response.bodyUsed,false);
  publish=false;++loadRef.current;if(mode==='logout')authRef.current={phase:'pending',userId:null};controller.reconcilePendingActions();if(mode==='logout')await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();blocker=null;
  if(mode==='focus'){const ack=await pending;assert.equal(ack.workspace.state.sequence,'ACGT');assert.equal(ack.event.id,request.id);assert.equal(controller.hasCandidate(ack.workspace),false);assert.equal(controller.prepareAccept(ack.workspace),null);await assert.rejects(controller.readWorkspaceAction(ack.workspace,{id:'unowned-edit',revision:1,type:'edit',compact:true,payload:{start:0,end:1,sequence:'T'}},{isCurrent:()=>true}),{name:'UnpreparableInputError'});}
  assert.equal(saved.events.length,1);assert.equal(posts,2);controller.discardReads(funding);assert.equal(workRef.current,null);
 }finally{release();blocker?.release();blocker?.finish();sibling.dispose();controller.retire();globalThis.fetch=original;}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});

test('actual original COPY new identity full response supplies census after save',async()=>{
 const state={...initialState(),versionBookmarks:[{id:'saved-bookmark'}]},source={id:'source',revision:7,state},routes=[];let saved=false;
 installWorkspaceImportRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>source,save:async()=>{saved=true;},newWorkspace:(user,name)=>({id:'native-copy',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state:{...initialState(),name},events:[],revision:0}),data:w=>w});
 const req={params:{id:'source'},auth:{userId:'u',user:{id:'u'}},headers:{'x-biolens-owned-source':'copy-v1'},body:{}},res=serializedWorkspaceResponse({status(){return this;},json(value){this.wireBody=JSON.stringify(value);this.body=value;return this;}});await routes.find(r=>r.path.endsWith('/copy')).handlers.at(-1)(req,res);assert.equal(saved,true);assert.ok(res.headers.get('x-biolens-workspace-shape'),'original COPY response needs its native full-body census');assert.deepEqual(res.body.parentProject,{id:'source',revision:7});assert.deepEqual(res.body.state.versionBookmarks,[]);assert.equal(source.state.versionBookmarks.length,1);
});

for(const mode of ['pressure','logout','wrong-parent','wrong-owner'])test('native COPY '+mode+' qualifies original source and unknown response allocation',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},source={id:'source',owner:'other',members:['other','u'],roles:{other:'owner',u:'viewer'},revision:7},workRef={current:source},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),original=globalThis.fetch,sibling=createGovernedEvidenceResourceLedger({governor,actorId:'other',sessionToken:{},isCurrent:()=>true,capacity:policy.aggregate.capacity,foregroundReserve:policy.aggregate.foregroundReserve});controller.bindGovernor(governor);
 const state=initialState(),text=JSON.stringify({id:'native-copy',owner:mode==='wrong-owner'?'other':'u',members:['u'],roles:{u:'owner'},initial:state,state,events:[],revision:0,parentProject:{id:mode==='wrong-parent'?'wrong':'source',revision:9}}),response=new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});let seen,release,blocker,publish=true,posts=0;const headers=new Promise(resolve=>seen=resolve),hold=new Promise(resolve=>release=resolve),funding=controller.captureDocumentFunding();
 try{
  globalThis.fetch=async(url,options)=>{posts++;assert.equal(url,'/api/workspaces/source/copy');assert.equal(options.headers['X-BioLens-Owned-Source'],'copy-v1');seen();await hold;return response;};await assert.rejects(controller.readDocumentCopy(structuredClone(source),{},{isCurrent:funding,canPublish:()=>publish}),{name:'UnpreparableInputError'});assert.equal(posts,0);
  const pending=controller.readDocumentCopy(source,{},{isCurrent:funding,canPublish:()=>publish});await headers;
  if(mode==='pressure'||mode==='logout'){const aggregate=governor.diagnostics();blocker=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:aggregate.capacity.retainedBytes-aggregate.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;}
  release();if(blocker){for(let i=0;i<80;i++)await Promise.resolve();assert.equal(response.bodyUsed,false);publish=false;++loadRef.current;if(mode==='logout')authRef.current={phase:'pending',userId:null};controller.reconcilePendingActions();if(mode==='logout')await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();blocker=null;}
  if(mode==='pressure'){const copy=await pending;assert.deepEqual(copy.parentProject,{id:'source',revision:9});assert.equal(controller.hasCandidate(copy),false);assert.equal(controller.prepareAccept(copy),null);await assert.rejects(controller.readDocumentAction(copy,{id:'not-create-lineage',revision:0,type:'load',payload:{}},{isCurrent:funding}),{name:'UnpreparableInputError'});assert.equal(posts,1);controller.discardReads(funding);}
  else if(mode!=='logout')await assert.rejects(pending,{name:'UnpreparableInputError'});assert.equal(workRef.current,source);
 }finally{release();blocker?.release();blocker?.finish();sibling.dispose();controller.retire();globalThis.fetch=original;}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});

test('actual original project IMPORT full native response supplies census after verified replay and save',async()=>{
 const state=initialState(),source={id:'archive-source',revision:0,initial:state,state:structuredClone(state),events:[]},routes=[];let saved=false;
 installWorkspaceImportRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},save:async()=>{saved=true;},newWorkspace:(user,name)=>({id:'native-import',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state:{...initialState(),name},events:[],revision:0}),data:w=>w});
 const req={auth:{userId:'u',user:{id:'u'}},headers:{'x-biolens-owned-source':'import-v1'},body:{workspace:source}},res=serializedWorkspaceResponse({status(){return this;},json(value){this.wireBody=JSON.stringify(value);this.body=value;return this;}});await routes.find(r=>r.path==='/api/workspaces/import').handlers.at(-1)(req,res);assert.equal(saved,true);assert.ok(res.headers.get('x-biolens-workspace-shape'),'original verified project IMPORT needs native full-response census');assert.deepEqual(res.body.importedFrom.project,'archive-source');
});

for(const mode of ['pressure','logout','wrong-owner'])test('native project IMPORT '+mode+' preserves funding but never borrows CREATE authority',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0},controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,schedule:()=>Promise.resolve()}),original=globalThis.fetch,sibling=createGovernedEvidenceResourceLedger({governor,actorId:'other',sessionToken:{},isCurrent:()=>true,capacity:policy.aggregate.capacity,foregroundReserve:policy.aggregate.foregroundReserve});controller.bindGovernor(governor);
 const state=initialState(),text=JSON.stringify({id:'native-import',owner:mode==='wrong-owner'?'other':'u',members:['u'],roles:{u:'owner'},initial:state,state,events:[],revision:0,importedFrom:{project:'archive',revision:9}}),response=new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});let seen,release,blocker,publish=true,posts=0;const headers=new Promise(resolve=>seen=resolve),hold=new Promise(resolve=>release=resolve),funding=controller.captureDocumentFunding();
 try{
  globalThis.fetch=async(url,options)=>{posts++;assert.equal(url,'/api/workspaces/import');assert.equal(options.headers['X-BioLens-Owned-Source'],'import-v1');seen();await hold;return response;};const pending=controller.readDocumentImport({workspace:{id:'archive'}},{isCurrent:funding,canPublish:()=>publish});await headers;
  if(mode!=='wrong-owner'){const aggregate=governor.diagnostics();blocker=sibling.request({key:sibling.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{readers:0,transientBytes:0,retainedBytes:aggregate.capacity.retainedBytes-aggregate.used.retainedBytes,rowSlots:0,keySlots:0}});await blocker.ready;}
  release();if(blocker){for(let i=0;i<80;i++)await Promise.resolve();assert.equal(response.bodyUsed,false);publish=false;++loadRef.current;if(mode==='logout')authRef.current={phase:'pending',userId:null};controller.reconcilePendingActions();if(mode==='logout')await assert.rejects(pending,{name:'AbortError'});blocker.release();blocker.finish();blocker=null;}
  if(mode==='pressure'){const imported=await pending;assert.equal(controller.hasCandidate(imported),false);assert.equal(controller.prepareAccept(imported),null);await assert.rejects(controller.readDocumentAction(imported,{id:'not-create-lineage',revision:0,type:'load',payload:{}},{isCurrent:funding}),{name:'UnpreparableInputError'});assert.equal(posts,1);controller.discardReads(funding);}else if(mode==='wrong-owner')await assert.rejects(pending,{name:'UnpreparableInputError'});
 }finally{release();blocker?.release();blocker?.finish();sibling.dispose();controller.retire();globalThis.fetch=original;}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});
