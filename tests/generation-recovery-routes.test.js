import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {installGenerationRecoveryRoutes} from '../server/generation-recovery-routes.js';
import {generationRecoveryHash as hash,generationRawHash,publicGenerationWorkspace} from '../server/generation-recovery-contract.js';
import {prepareGenerationSubmission} from '../shared/generation-submission.js';
import {initialState,applyAction} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {createWorkspaceDurableReads} from '../server/workspace-durable-reads.js';
import {installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {installComputationPolicyRoutes} from '../server/computation-policy.js';
const archivePath='/api/workspaces/:id/computation-runs/:runId/generation-recovery-archive',statePath='/api/workspaces/:id/generation-recovery-state',quarantinePath='/api/workspaces/:id/generation-recovery-quarantines';
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
async function fixture(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-generation-archive-'));
 const state=applyAction(initialState(),{id:'original-source',type:'load',payload:{genome:'custom',chrom:'original',start:0,sequence:'ACGT'}});
 const preparation={...await prepareGenerationSubmission({userId:'u',workspaceId:'A',input:{modelId:'model',function:'objective',maxTokens:100,temperature:0},state,authorization:{trigger:'user'}}),status:'acknowledged'};
 const ledgerRun={id:preparation.manifest.id,workspaceId:'A',userId:'u',action:'generation',provider:'local-generation',status:'completed',input:structuredClone(preparation.input),inputHash:hash(preparation.input),output:{sequence:'AAAA'}};
 const w={id:'A',owner:'u',members:['u','other'],initial:state,state:structuredClone(state),events:[],revision:0,computationRuns:[ledgerRun]},db={users:{},sessions:{},workspaces:{A:w}};
 let fail=false,gate=null,entered=null;const persistence=createWorkspacePersistence({directory,getDatabase:()=>db,io:{...fs,rename:async(...args)=>{if(gate){entered.resolve();await gate.promise;}if(fail)throw Error('injected persistence failure');return fs.rename(...args);}}});
 const routes=[],authorize=()=>{},limited=()=>{};
 const workspace=req=>{if(!w.members.includes(req.auth.userId))throw Object.assign(Error('missing workspace'),{status:404});return db.workspaces.A;};
 installGenerationRecoveryRoutes({get:(path,...handlers)=>routes.push({method:'get',path,handlers}),post:(path,...handlers)=>routes.push({method:'post',path,handlers})},{authorize,limited,workspace,transactRecoveryMetadata:persistence.transactRecoveryMetadata});
 const invoke=async(method,path,body={},actor='u',params={})=>{const route=routes.find(item=>item.method===method&&item.path===path);assert.ok(route);const res={json(value){this.body=value;return this;}};await route.handlers.at(-1)({body,auth:{userId:actor},params:{id:'A',runId:ledgerRun.id,...params},method:method.toUpperCase()},res);return res.body;};
 try{await persistence.load();await persistence.save({workspaceIds:['A']});await run({w,db,preparation,ledgerRun,persistence,directory,routes,authorize,limited,invoke,body:()=>({preparation,preparationSha256:hash(preparation)}),set fail(value){fail=value;},hold(){gate=deferred();entered=deferred();return {entered:entered.promise,release(){gate.resolve();gate=null;}};}});}
 finally{gate?.resolve();await fs.rm(directory,{recursive:true,force:true});}
}
test('monitoring summaries omit full original preparation while actor detail retains it',()=>fixture(async f=>{
 const adopted=await f.invoke('post',archivePath,f.body());
 const routes=[];
 installComputationPolicyRoutes({get:(path,...handlers)=>routes.push({path,handlers}),post:()=>{}},{authorize:f.authorize,workspace:()=>f.w,persist:async()=>{}});
 const read=(path,actor='u')=>{let body;routes.find(route=>route.path===path).handlers.at(-1)({auth:{userId:actor},params:{id:'A',runId:f.ledgerRun.id}},{json(value){body=value;}});return body;};
 const summary=read('/api/workspaces/:id/computation-policies');
 assert.equal(summary.runs.length,1);
 assert.equal(Object.hasOwn(summary.runs[0],'recoveryArchive'),false);
 assert.equal(Object.hasOwn(summary.runs[0],'input'),false);
 assert.equal(Object.hasOwn(summary.runs[0],'output'),false);
 assert.equal(Object.hasOwn(summary.runs[0],'context'),false);
 assert.equal(JSON.stringify(summary).includes('original-source'),false);
 assert.equal(JSON.stringify(summary).includes('ACGT'),false);
 assert.deepEqual(read('/api/workspaces/:id/computation-runs/:runId').recoveryArchive,adopted);
 assert.deepEqual(read('/api/workspaces/:id/computation-policies','other').runs,[]);
 assert.throws(()=>read('/api/workspaces/:id/computation-runs/:runId','other'),error=>error.status===404);
}));

test('terminal adoption is exact, durable before response and idempotent after a lost response',()=>fixture(async f=>{
 const gate=f.hold(),pending=f.invoke('post',archivePath,f.body());await gate.entered;assert.equal(f.ledgerRun.recoveryArchive,undefined);gate.release();
 const first=await pending;assert.equal(first.receipt.preparationSha256,hash(f.preparation));assert.equal(f.ledgerRun.recoveryArchive.receipt.id,first.receipt.id);
 const committed=await f.persistence.readCommittedWorkspace('A');assert.equal(committed.status,'ready');assert.deepEqual(committed.workspace.computationRuns[0].recoveryArchive,first);
 const retry=await f.invoke('post',archivePath,f.body());assert.deepEqual(retry,first);assert.equal(f.w.computationRuns.length,1);
 const restarted=await createWorkspacePersistence({directory:f.directory,getDatabase:()=>({workspaces:{}})}).load();assert.deepEqual(restarted.workspaces.A.computationRuns[0].recoveryArchive,first,'actual disk restart retains original preparation and receipt');
 const changed=structuredClone(f.preparation);changed.manifest.source.sequence='TTTT';changed.manifest.source.sequenceHash=hash('TTTT');await assert.rejects(f.invoke('post',archivePath,{preparation:changed,preparationSha256:hash(changed)}),error=>error.status===409);
}));
test('failed metadata persistence publishes no apparent receipt and later generic saves do not auto-commit failed adoption',()=>fixture(async f=>{
 f.fail=true;await assert.rejects(f.invoke('post',archivePath,f.body()),/injected persistence failure/);assert.equal(f.ledgerRun.recoveryArchive,undefined);
 f.fail=false;await f.persistence.save({workspaceIds:['A']});const committed=await f.persistence.readCommittedWorkspace('A');assert.equal(committed.workspace.computationRuns[0].recoveryArchive,undefined);
 await f.invoke('post',archivePath,f.body());assert.ok(f.ledgerRun.recoveryArchive);
}));
test('metadata staging does not replace concurrent dispatch identity or let an older save capture uncommitted metadata',()=>fixture(async f=>{
 const gate=f.hold(),pending=f.invoke('post',archivePath,f.body());await gate.entered;
 const concurrent={id:'concurrent-generation',userId:'u',workspaceId:'A',action:'generation',provider:'local-generation',status:'running',inputHash:'b'.repeat(64)};f.w.computationRuns.push(concurrent);
 const save=f.persistence.save({workspaceIds:['A']});assert.equal(f.ledgerRun.recoveryArchive,undefined);gate.release();await Promise.all([pending,save]);
 assert.equal(f.w.computationRuns[1],concurrent);assert.ok(f.ledgerRun.recoveryArchive);const committed=await f.persistence.readCommittedWorkspace('A');assert.equal(committed.workspace.computationRuns.length,2);assert.ok(committed.workspace.computationRuns[0].recoveryArchive);
}));
test('changed live terminal target during I/O cannot receive or acknowledge a stale archive',()=>fixture(async f=>{
 const gate=f.hold(),pending=f.invoke('post',archivePath,f.body());await gate.entered;f.w.computationRuns[0]={...f.ledgerRun,status:'unknown'};gate.release();await assert.rejects(pending,/live target changed/);assert.equal(f.w.computationRuns[0].recoveryArchive,undefined);
}));
test('archive requires exact actor/input/digest/terminal preparation and rejects opaque authorization extras',()=>fixture(async f=>{
 await assert.rejects(f.invoke('post',archivePath,f.body(),'other'),error=>error.status===404);
 for(const patch of [{status:'dispatched'},{userId:'other'},{authorization:{...f.preparation.authorization,headers:'SECRET'}}]){
  const preparation={...f.preparation,...patch};await assert.rejects(f.invoke('post',archivePath,{preparation,preparationSha256:hash(preparation)}));
 }
 await assert.rejects(f.invoke('post',archivePath,{...f.body(),preparationSha256:'f'.repeat(64)}),error=>error.status===400);
 f.ledgerRun.status='unknown';await assert.rejects(f.invoke('post',archivePath,f.body()),error=>error.status===409);assert.equal(f.ledgerRun.recoveryArchive,undefined);
}));
test('opaque quarantine binds exact raw and terminal ledger, survives retry, and is never generic workspace/export content',()=>fixture(async f=>{
 const state=await f.invoke('get',statePath),raw='corrupt raw with private credential SECRET',body={requestId:'quarantine-original',raw,rawSha256:generationRawHash(raw),ledgerSha256:state.ledgerSha256};
 const response=await f.invoke('post',quarantinePath,body);assert.equal(response.raw,raw);assert.equal(response.receipt.missingProvenance,true);assert.deepEqual(response.receipt.unknownRunIds,[]);
 assert.deepEqual(await f.invoke('post',quarantinePath,body),response);
 const restarted=await createWorkspacePersistence({directory:f.directory,getDatabase:()=>({workspaces:{}})}).load();assert.deepEqual(restarted.workspaces.A.generationRecoveryQuarantines[0],response,'opaque raw receipt survives actual disk restart');
 assert.deepEqual(await f.invoke('get',quarantinePath+'/:quarantineId',{},'u',{quarantineId:body.requestId}),response);
 await assert.rejects(f.invoke('get',quarantinePath+'/:quarantineId',{},'other',{quarantineId:body.requestId}),error=>error.status===404);
 assert.deepEqual((await f.invoke('get',statePath,{},'other')).quarantines,[]);
 const publicWorkspace=publicGenerationWorkspace(f.w);assert.equal(Object.hasOwn(publicWorkspace,'generationRecoveryQuarantines'),false);
 const descriptor={memberIds:['u','other'],summary:{id:'A'}},reads=createWorkspaceDurableReads({session:()=>({token:'t',userId:'other'}),getDatabase:()=>f.db,getDescriptor:()=>descriptor,listDescriptors:()=>[descriptor],readWorkspace:async()=>({status:'ready',workspace:structuredClone(f.w),descriptor}),data:publicGenerationWorkspace});
 const responseBody=serializedWorkspaceResponse({json(value){this.body=value;return this;}});await reads.detail({params:{id:'A'}},responseBody);assert.equal(JSON.stringify(responseBody.body).includes('SECRET'),false,'actual committed workspace detail projection cannot disclose another actor raw');
 const socketObservation=await reads.observe({},'A');assert.equal(socketObservation.status,200);assert.equal(JSON.stringify(socketObservation.workspace).includes('SECRET'),false,'same committed socket observation is sanitized');
 const copyRoutes=new Map();let copied;
 installWorkspaceImportRoutes({post:(path,...handlers)=>copyRoutes.set(path,handlers.at(-1))},{authorize(){},workspace:()=>f.w,save:async()=>{},newWorkspace:()=>{copied={id:'copy',owner:'other',members:['other'],state:{...initialState(),name:'copy'},events:[],revision:0};return copied;},data:publicGenerationWorkspace});
 await copyRoutes.get('/api/workspaces/:id/copy')({auth:{user:{id:'other'}}},{json(value){this.body=value;return this;},status(){return this;}});assert.equal(Object.hasOwn(copied,'generationRecoveryQuarantines'),false,'actual copy handler copies DNA/state, not private quarantine');
 const archive=await createProjectArchive(publicWorkspace);await verifyProjectArchive(archive);assert.equal(JSON.stringify(archive).includes('SECRET'),false);
 const summary=await f.invoke('get',statePath);assert.equal(summary.quarantines[0].id,body.requestId);assert.equal(JSON.stringify(summary).includes('SECRET'),false);
}));
test('concurrent new generation during quarantine persistence refuses stale reset evidence without publishing it',()=>fixture(async f=>{
 const state=await f.invoke('get',statePath),raw='original raw',body={requestId:'quarantine-race',raw,rawSha256:generationRawHash(raw),ledgerSha256:state.ledgerSha256};
 const gate=f.hold(),pending=f.invoke('post',quarantinePath,body);await gate.entered;
 f.w.computationRuns.push({id:'new-reserved',userId:'u',workspaceId:'A',action:'generation',provider:'local-generation',status:'reserved',inputHash:'c'.repeat(64)});
 gate.release();await assert.rejects(pending,/live target changed/);assert.equal(f.w.generationRecoveryQuarantines,undefined);
 const latest=await f.invoke('get',statePath);assert.deepEqual(latest.unknownRunIds,['new-reserved']);assert.notEqual(latest.ledgerSha256,state.ledgerSha256);
}));
test('unresolved or changing ledger blocks quarantine, raw limits retain originals, and persistence failure publishes no raw receipt',()=>fixture(async f=>{
 const raw='raw',state=await f.invoke('get',statePath),body={requestId:'quarantine-original',raw,rawSha256:generationRawHash(raw),ledgerSha256:state.ledgerSha256};
 f.ledgerRun.status='reserved';const outstanding=await f.invoke('get',statePath);assert.deepEqual(outstanding.unknownRunIds,[f.ledgerRun.id]);await assert.rejects(f.invoke('post',quarantinePath,{...body,ledgerSha256:outstanding.ledgerSha256}),error=>error.status===409);
 f.ledgerRun.status='completed';f.fail=true;await assert.rejects(f.invoke('post',quarantinePath,body),/persistence failure/);assert.equal(f.w.generationRecoveryQuarantines,undefined);
 f.fail=false;const large='x'.repeat(1_000_001);await assert.rejects(f.invoke('post',quarantinePath,{...body,raw:large,rawSha256:generationRawHash(large)}),error=>error.status===413);assert.equal(f.w.generationRecoveryQuarantines,undefined);
}));
test('coherent computation-run supplement preserves adopted preparation and receipt without executing imported jobs',()=>fixture(async f=>{
 const adopted=await f.invoke('post',archivePath,f.body()),bundle=await createProjectArchive(publicGenerationWorkspace(f.w));await verifyProjectArchive(bundle);
 assert.deepEqual(archiveSupplement(bundle,'computationRuns')[0].recoveryArchive,adopted);
 assert.equal(bundle.archive.replay.executeScientificRequests,false);assert.equal(bundle.archive.replay.restoreActivePolicies,false);
 const routes=new Map();let imported;
 installWorkspaceImportRoutes({post:(path,...handlers)=>routes.set(path,handlers.at(-1))},{authorize(){},save:async()=>{},newWorkspace:()=>{imported={id:'imported',owner:'other',members:['other'],state:initialState(),events:[],revision:0};return imported;},data:publicGenerationWorkspace});
 await routes.get('/api/workspaces/import')({body:bundle,auth:{user:{id:'other'}}},{json(value){this.body=value;return this;},status(){return this;}});
 assert.equal(imported.computationRuns,undefined,'actual import handler does not adopt old actors executable ledger');assert.deepEqual(archiveSupplement(imported.archivedSnapshots,'computationRuns')[0].recoveryArchive,adopted,'old receipt remains only its original inert archive provenance');
 const source=await readFile(new URL('../server/workspace-document-routes.js',import.meta.url),'utf8');assert.match(source,/if \(bundle.archive\) w.archivedSnapshots = structuredClone\(bundle.archive\)/);assert.doesNotMatch(source,/w\.computationRuns\s*=/);
 const index=await readFile(new URL('../server/index.js',import.meta.url),'utf8');assert.match(index,/\.\.\.publicGenerationWorkspace\(w\)/);assert.match(index,/installGenerationRecoveryRoutes\(app,\{authorize,limited,workspace,transactRecoveryMetadata\}\)/);
}));
