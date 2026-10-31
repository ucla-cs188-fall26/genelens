import {createImportContext,importReferenceBaseline} from '../shared/import-source-context.js';
import {installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {prepareImportedTracks} from '../server/import-tracks.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {initialState,applyAction} from '../shared/model.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createWorkspaceNavigation} from '../src/workspace-navigation.js';
import {createRecordedAppDisplayReceiver} from '../src/recorded-app-display-receiver.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {sendWorkspaceJSON,workspaceJSONShape} from '../server/workspace-json-publication.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
async function fixture(run,{signal,historyRows=125000,postActor=null,tamperAck=null,initialChrom='chr1'}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusIdentity={current:{userId:'u'}},workRef={current:{id:'A'}},loadGeneration={current:0},publicationOwner=createWorkspacePublicationController({authRef,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),releaseGovernor=publicationOwner.bindGovernor(governor),originalFetch=globalThis.fetch,originalStorage=globalThis.localStorage,storage=new Map(),wireSeen=deferred(),wires=[],calls=[],errors=[];
 globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
 const stop=()=>publicationOwner.retire();signal?.addEventListener('abort',stop,{once:true});
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg38',chrom:initialChrom,start:100,sequence:'ACGT'.repeat(123).slice(0,490),tracks:[{id:'first',kind:'genes',features:[]},{id:'second',kind:'variants',features:[]}]}});state.view={...state.view,center:2e9,span:4e9,sceneLevel:'genome'};
 const saved={id:'A',owner:'u',members:['u'],roles:{u:'owner'},initial:structuredClone(state),state,events:[],revision:0,unrelatedHistory:Array.from({length:historyRows},(_,index)=>({id:'history-'+index,payload:'KEEP original unrelated history'}))},app=express();let server,base,work,pending=0,receiver;
 app.use(express.json({limit:'32mb'}));app.use((req,res,next)=>{req.auth={userId:req.method==='POST'&&postActor?postActor:'u',user:{id:req.method==='POST'&&postActor?postActor:'u',name:'User'}};res.setHeader('Connection','close');next();});app.get('/api/workspaces/A',(req,res)=>sendWorkspaceJSON(res,saved));
 installWorkspaceImportRoutes(app,{authorize:(req,res,next)=>next(),workspace:()=>saved,data:value=>value,save:async()=>calls.push(['import-save']),broadcast:()=>calls.push(['import-broadcast']),prepareImportedTracks,chromosomes:async()=>[{name:'chr1',size:248956422}]});
 installWorkspaceMutationRoutes(app,{authorize:(req,res,next)=>next(),workspace:()=>saved,data:value=>value,save:async()=>calls.push(['save']),broadcast:()=>calls.push(['broadcast'])});
 try{
  server=http.createServer(app);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  let nativeGets=0;globalThis.fetch=async(input,options={})=>{const response=await originalFetch(new URL(input,base),options);if(options.method!=='POST')nativeGets++;if(options.method==='POST'){const wire={request:JSON.parse(options.body),source:options.headers?.['X-BioLens-Owned-Source'],action:options.headers?.['X-BioLens-Owned-Action'],shape:JSON.parse(response.headers.get('x-biolens-action-ack-shape'))};wires.push(wire);if(wire.source!=='current-action-v1')wire.body=await response.clone().json();wireSeen.resolve(wire);if(tamperAck){const data=await response.json();tamperAck(data);const text=JSON.stringify(data),headers=new Headers(response.headers);headers.set('x-biolens-action-ack-shape',JSON.stringify(workspaceJSONShape(text)));return new Response(text,{status:response.status,headers});}}return response;};
  work=await publicationOwner.read('/workspaces/A',{isCurrent:()=>true});const token=publicationOwner.prepareAccept(work);workRef.current=work;assert.equal(token.commit(),true);const scope=publicationOwner.readSupport(work).scope;
  const refs={workRef,statusIdentity,loadGeneration,navigationPreviewRef:{current:null},workingTargets:{current:new Map()},viewRef:{current:work.state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null}};
  const input={...refs,user:{id:'u'},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,publicationOwner,fail:message=>errors.push(message),setPendingActions:value=>{pending=typeof value==='function'?value(pending):value;},setLocalDraft(){}};
  for(const name of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setWork','setView','setPresentation','setModal','setUnresolvedResume'])input[name]=value=>calls.push([name,value]);
  const transport=createWorkspaceTransport(input);receiver=createRecordedAppDisplayReceiver({isCurrent:()=>true});
  const navigationInput={...input,work,state:work.state,selected:null,range:{start:0,end:0},organisms:[],inspectionDocument:work.state,documentOpenRead:{current:null},readCommittedDraftAcceptance:()=>({historyIndex:null}),action:transport.action,accept:transport.accept,refreshList:async()=>{},acquireRecordedDisplay:receiver.acquireRecordedDisplay};for(const name of ['setBusy','setMatches','setSearch','setReplayView','setNotice'])navigationInput[name]=value=>calls.push([name,value]);
  await run({policy,governor,authRef,scope,publicationOwner,workRef,loadGeneration,work,saved,calls,errors,wires,wireSeen,navigation:createWorkspaceNavigation(navigationInput),transport,get pending(){return pending;},get nativeGets(){return nativeGets;},async commitServerView(){const response=await originalFetch(base+'/api/workspaces/A/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'preceding-original-view',revision:saved.revision,type:'view',payload:{center:150000000,span:300000000,sceneLevel:'genome'}})});assert.equal(response.ok,true);return response.json();}});
 }finally{signal?.removeEventListener('abort',stop);receiver?.retire();publicationOwner.retire();releaseGovernor();governor.dispose();globalThis.fetch=originalFetch;if(originalStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=originalStorage;if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}assert.deepEqual(governor.diagnostics().used,zero);}
}

test('actual compact browse revision gap reconciles preceding committed VIEW through one native GET without repeating POST',{timeout:10000},t=>fixture(async f=>{
 const original=f.work;await f.commitServerView();assert.equal(f.saved.revision,1);assert.equal(f.workRef.current.revision,0);
 await f.navigation.navigate({chrom:'chr11',start:0,end:135086622});
 assert.equal(f.wires.length,1);assert.equal(f.wires[0].request.type,'browse');assert.equal(f.wires[0].request.revision,0);assert.equal(f.wires[0].body.revision,2);assert.equal(f.nativeGets,2,'one initial GET and one authoritative gap GET');assert.deepEqual(f.errors,[]);assert.equal(f.pending,0);assert.equal(f.workRef.current.revision,2);assert.equal(f.workRef.current.state.browseLocation.chrom,'chr11');assert.equal(f.workRef.current.state.sequence,original.state.sequence);assert.deepEqual(f.saved.events.map(row=>row.type),['view','browse']);assert.equal(new Set(f.saved.events.map(row=>row.id)).size,2);assert.equal(f.publicationOwner.readSupport(original),null);assert.ok(f.publicationOwner.readSupport(f.workRef.current));
},{signal:t.signal,historyRows:0,initialChrom:'chr11'}));

for(const [field,value]of [['id','foreign-event'],['type','edit'],['userId','foreign-actor'],['revision',1]])test('gap browse refuses tampered native ACK '+field+' before adopting a source',{timeout:10000},t=>fixture(async f=>{
 await f.commitServerView();f.loadGeneration.current++;const original=f.work;
 await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(original,{id:'exact-gap-browse',type:'browse',revision:0,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}},{isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(f.workRef.current,original);assert.equal(f.wires.length,1);assert.equal(f.nativeGets,1);assert.equal(f.publicationOwner.readSupport(original),null);
},{signal:t.signal,historyRows:0,tamperAck:ack=>{ack.event[field]=value;}}));

test('real Node route and actual transport save large-history whole-chromosome navigation through compact native ACK', {timeout:10000},t=>fixture(async f=>{
 let pending;
 try{
  const old=f.work,oldDNA=old.state.sequence,oldTracks=old.state.tracks,oldHistory=old.unrelatedHistory;assert.ok(f.governor.diagnostics().used.rowSlots<f.policy.aggregate.capacity.rowSlots);
  pending=f.navigation.navigate({chrom:'chr11',start:0,end:135086622});pending.catch(()=>{});const wire=await Promise.race([f.wireSeen.promise,pending.then(()=>{throw Error('Navigation settled before POST: '+JSON.stringify(f.errors));},error=>{throw error;})]);
  for(let index=0;index<8;index++)await new Promise(setImmediate);
  if(wire.source==='current-action-v1'){
   assert.ok(f.scope.ledger.diagnostics().waiting>0,'original full ACK is blocked behind the still-held native parent');f.publicationOwner.retire();await pending.catch(()=>{});assert.fail('generation-retired native browse forced a full second workspace ACK and kept Syncing pending');
  }
  await pending;
  assert.equal(wire.action,'browse-v1');assert.equal(wire.source,undefined);assert.deepEqual(Object.keys(wire.body).sort(),['event','revision']);assert.equal(wire.request.compact,true);assert.equal(f.wires.length,1);assert.equal(f.pending,0);assert.deepEqual(f.errors,[]);
  const next=f.workRef.current;assert.notEqual(next,old);assert.equal(next.revision,1);assert.equal(next.state.sequence,oldDNA);assert.equal(next.state.tracks,oldTracks);assert.equal(next.unrelatedHistory,oldHistory);assert.equal(next.unrelatedHistory.length,125000);assert.equal(next.state.browseLocation.chrom,'chr11');assert.equal(next.state.browseLocation.end,135086622);assert.equal(f.saved.state.browseLocation.chrom,'chr11');assert.equal(f.calls.filter(value=>value[0]==='save').length,1);assert.equal(f.calls.filter(value=>value[0]==='broadcast').length,1);assert.equal(f.publicationOwner.readSupport(old),null,'old native READ permission never revives');assert.ok(f.publicationOwner.readSupport(next),'only new actual compact ACK pointer qualifies');
 }finally{f.publicationOwner.retire();await pending?.catch(()=>{});}
},{signal:t.signal}));
test('current-native compact browse rejects clone, wrong prefix, unsupported type and retired actor before POST', {timeout:10000},t=>fixture(async f=>{
 const old=f.work;f.loadGeneration.current++;assert.equal(f.publicationOwner.readSupport(old),null);assert.ok(f.publicationOwner.readCurrentNativeMetadataSupport(old,'browse'));assert.equal(f.publicationOwner.readCurrentNativeMetadataSupport(old,'view'),null);
 const request={id:'negative-browse',type:'browse',revision:0,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}},before={...f.governor.diagnostics().used};
 let traps=0;const proxy=new Proxy(old,{get(){traps++;throw Error('foreign pointer read');},ownKeys(){traps++;throw Error('foreign enumeration');}});
 for(const value of [{...old},proxy]){assert.equal(f.publicationOwner.readCurrentNativeMetadataSupport(value,'browse'),null);await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(value,request,{isCurrent:()=>true}),{name:'UnpreparableInputError'});}assert.equal(traps,0);
 await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(old,{...request,revision:1},{isCurrent:()=>true}),{name:'UnpreparableInputError'});await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(old,{...request,type:'view'},{isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(f.wires.length,0);
 f.authRef.current={phase:'guest',userId:null};f.publicationOwner.retireSession();assert.equal(f.publicationOwner.readCurrentNativeMetadataSupport(old,'browse'),null);await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(old,request,{isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(f.wires.length,0);
},{signal:t.signal,historyRows:0}));

test('new compact browse validates actual server ACK actor before minting a successor', {timeout:10000},t=>fixture(async f=>{
 const old=f.work;f.loadGeneration.current++;assert.equal(f.publicationOwner.readSupport(old),null);const request={id:'actor-mismatch',type:'browse',revision:0,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}};
 await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(old,request,{isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(f.workRef.current,old);assert.equal(f.publicationOwner.readSupport(old),null);assert.equal(f.wires.length,1);assert.equal(f.wires[0].source,undefined);assert.equal(f.wires[0].body.event.userId,'other');
},{signal:t.signal,historyRows:0,postActor:'other'}));

test('queued current-native borrow holds real parent before metadata wait and cancels on actor retirement', {timeout:10000},t=>fixture(async f=>{
 f.loadGeneration.current++;assert.equal(f.publicationOwner.readSupport(f.work),null);const {capacity,used}=f.scope.ledger.diagnostics(),blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;let pending;
 try{pending=f.publicationOwner.readCurrentNativeMetadataAction(f.work,{id:'queued-parent',type:'browse',revision:0,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}},{isCurrent:()=>true});pending.catch(()=>{});await new Promise(setImmediate);assert.ok(f.scope.ledger.diagnostics().waiting>0);f.authRef.current={phase:'guest',userId:null};f.publicationOwner.retireSession();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'synchronous original-body borrow prevents early refund');await assert.rejects(pending,{name:'AbortError'});assert.equal(f.wires.length,0);assert.equal(f.governor.diagnostics().used.retainedBytes,0);}finally{blocker.release();blocker.finish();await pending?.catch(()=>{});}
},{signal:t.signal,historyRows:0}));

test('genuine PRIVATE track-import working body cannot promote through compact native-prefix browse', {timeout:10000},t=>fixture(async f=>{
 const text='chr1\t100\t104\tprivate-import',context=await createImportContext({workspaceId:'A',revision:0,assembly:'hg38',contigs:{chr1:248956422},format:'bed',name:'private',text,reference:importReferenceBaseline(f.work.state,'hg38')}),response=await f.publicationOwner.readDocumentTrackImport(f.work,{revision:0,format:'bed',name:'private',text,context},{isCurrent:()=>true}),next=response.workspace,token=f.publicationOwner.prepareCanonicalAccept(next);assert.ok(token);f.workRef.current=next;assert.equal(token.commit(),true);assert.equal(f.publicationOwner.readSupport(next),null);assert.equal(f.publicationOwner.readCurrentNativeMetadataSupport(next,'browse'),null);const count=f.wires.length;
 await assert.rejects(f.publicationOwner.readCurrentNativeMetadataAction(next,{id:'no-promotion',type:'browse',revision:next.revision,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}},{isCurrent:()=>true}),{name:'UnpreparableInputError'});assert.equal(f.wires.length,count);
},{signal:t.signal,historyRows:0}));
for(const [field,value] of [['type','edit'],['id','changed-after-wait'],['revision',1],['compact',false]])test('blocked native-prefix grant rejects later request '+field+' mutation before dispatch',{timeout:10000},t=>fixture(async f=>{
 f.loadGeneration.current++;assert.equal(f.publicationOwner.readSupport(f.work),null);const before={...f.governor.diagnostics().used},{capacity,used}=f.scope.ledger.diagnostics(),blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;
 const request={id:'stable-browse',type:'browse',revision:0,compact:true,payload:{genome:'hg38',chrom:'chr11',start:0,end:135086622}};let pending;
 try{pending=f.publicationOwner.readCurrentNativeMetadataAction(f.work,request,{isCurrent:()=>true});pending.catch(()=>{});await new Promise(setImmediate);assert.ok(f.scope.ledger.diagnostics().waiting>0);const afterOriginalCacheEviction={...f.governor.diagnostics().used,transientBytes:0};request[field]=value;blocker.release();blocker.finish();await assert.rejects(pending,{name:'AbortError'});assert.equal(f.wires.length,0);assert.equal(f.saved.revision,0);assert.equal(f.workRef.current,f.work);assert.deepEqual(f.governor.diagnostics().used,afterOriginalCacheEviction);}finally{blocker.release();blocker.finish();await pending?.catch(()=>{});}
},{signal:t.signal,historyRows:0}));
