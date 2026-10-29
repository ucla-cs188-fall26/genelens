import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspaceRun,readOwnedWorkspaceRunResult} from '../src/owned-workspace-publication.js';
import {prepareOwnedRunSnapshotInspection} from '../src/owned-run-snapshot-inspection.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture({spatial=false,legacy=false}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},loadRef={current:0},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},sessionToken={};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken,authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),raw={id:'A',owner:'u',members:['u'],revision:0,events:[],state:{sequence:'ACGT',tracks:[],analyses:[{id:'saved',manifest:{id:'run',source:null},result:{raw:['original']}}],researchRuns:[{id:'research',manifest:{id:'research-run',source:null},result:{rows:[1,2]}}]}};
 if(spatial)raw.state.analyses[0]={id:'saved',manifest:{id:'run-old',workspaceId:'A',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGTT',pattern:'CC'},source:{assembly:'custom',contig:'old',start0:100,end0:108,sequence:'AACCGGTT',revision:'old-revision',coordinateDomain:'project'}},result:{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]}};
 if(legacy)raw.state.analyses[0]={id:'legacy-failed',kind:'motif',input:{unknown:'preserve'},result:null};
 const previous=globalThis.fetch;globalThis.fetch=async()=>{const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
 let cap;
 try{cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);return{owner,scope,work,governor,authRef,statusRef,workRef,loadRef,cleanup(){owner.retire();governor.dispose();}};}finally{if(cap)owner.finishRead(cap);globalThis.fetch=previous;}
}
for(const field of ['analyses','researchRuns'])test('native '+field+' exact member borrows original backing until captured release',async()=>{
 const f=await fixture();let pin;
 try{const row=f.work.state[field][0],before={...f.governor.diagnostics().used},descriptor=readOwnedWorkspaceRun(row,f.work,f.scope);assert.equal(descriptor.field,field);pin=await descriptor.acquire();assert.equal(pin.row,row);assert.equal(pin.manifest,row.manifest);assert.equal(pin.result,row.result);assert.equal(pin.manifest.source,null);assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);assert.equal(pin.isCurrent(),true);f.owner.forgetCurrent();assert.equal(pin.isCurrent(),false);assert.equal(pin.retirementSignal.aborted,true);assert.ok(f.governor.diagnostics().used.retainedBytes>=before.retainedBytes,'captured physical backing remains funded');pin.release();pin.release();pin=null;assert.deepEqual(f.governor.diagnostics().used,zero);}
 finally{pin?.release();f.cleanup();}
});
test('native saved ownership preserves failed/legacy sourceNull rows without fabricating manifests or outputs',async()=>{
 const f=await fixture({legacy:true});let pin;try{const row=f.work.state.analyses[0];pin=await readOwnedWorkspaceRun(row,f.work,f.scope).acquire();assert.equal(pin.row,row);assert.equal(pin.manifest,undefined);assert.equal(pin.result,null);assert.equal(readOwnedWorkspaceRunResult(null,null,f.work,f.scope),null);}finally{pin?.release();f.cleanup();}
});
const target=()=>({runId:'run-old',assembly:'custom',contig:'old',coordinateDomain:'project',revision:'old-revision',start0:102,end0:104});
test('native result lookup needs exact manifest and result occurrences; admitted snapshot adds its own debit',async()=>{
 const f=await fixture({spatial:true});let output;
 try{const row=f.work.state.analyses[0];assert.ok(readOwnedWorkspaceRunResult(row.manifest,row.result,f.work,f.scope));for(const [manifest,result] of [[structuredClone(row.manifest),row.result],[row.manifest,structuredClone(row.result)]])assert.equal(readOwnedWorkspaceRunResult(manifest,result,f.work,f.scope),null);const before={...f.governor.diagnostics().used};output=await prepareOwnedRunSnapshotInspection(row.manifest,row.result,f.work,{scope:f.scope,target:target(),isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:4});assert.equal(output.inspection.status,'available');assert.equal(output.inspection.data.tracks[0].features[0].start,102);assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);assert.equal(output.isCurrent(),true);output.release();output.release();assert.equal(output.inspection,null);assert.deepEqual(f.governor.diagnostics().used,before);output=null;}
 finally{output?.release();f.cleanup();}
});
for(const cancel of [false,true])test('snapshot derivative '+(cancel?'cancellation':'waiting')+' withholds semantic construction until admitted',async()=>{
 const f=await fixture({spatial:true});let blocker,output,pending;const controller=new AbortController();
 try{const row=f.work.state.analyses[0],baseline={...f.governor.diagnostics().used},status=f.scope.ledger.diagnostics();blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,retainedBytes:status.capacity.retainedBytes-status.used.retainedBytes-8192}});await blocker.ready;let reads=0;const supplied=target();Object.defineProperty(supplied,'runId',{get(){reads++;assert.ok(f.governor.diagnostics().used.retainedBytes>baseline.retainedBytes+8192,'adapter starts with derivative debit');return 'run-old';}});pending=prepareOwnedRunSnapshotInspection(row.manifest,row.result,f.work,{scope:f.scope,target:supplied,isCurrent:()=>true,signal:controller.signal,schedule:()=>Promise.resolve(),workQuantum:4});let settled=false;pending.then(()=>settled=true,()=>settled=true);for(let n=0;n<500&&!f.scope.ledger.diagnostics().waiting;n++)await Promise.resolve();assert.equal(settled,false);assert.equal(f.scope.ledger.diagnostics().waiting,1);assert.equal(reads,0,'pure adapter has not read target before output reservation');if(cancel){controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(reads,0);}blocker.release();blocker.finish();blocker=null;if(!cancel){output=await pending;assert.ok(reads>0);assert.equal(output.inspection.status,'available');output.release();output=null;}assert.deepEqual(f.governor.diagnostics().used,baseline);}
 finally{controller.abort();await pending?.catch(()=>{});output?.release();blocker?.release();blocker?.finish();f.cleanup();}
});
test('retiring original source invalidates snapshot but captured derivative stays charged until release',async()=>{
 const f=await fixture({spatial:true});let output;
 try{const row=f.work.state.analyses[0];output=await prepareOwnedRunSnapshotInspection(row.manifest,row.result,f.work,{scope:f.scope,target:target(),isCurrent:()=>true,schedule:()=>Promise.resolve()});f.owner.forgetCurrent();assert.equal(output.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);output.release();output=null;assert.deepEqual(f.governor.diagnostics().used,zero);}
 finally{output?.release();f.cleanup();}
});
test('native run proof refuses clones, equal IDs, altered occurrences and foreign scope',async()=>{
 const f=await fixture();try{const row=f.work.state.analyses[0];for(const candidate of [structuredClone(row),{...row},{...row,manifest:structuredClone(row.manifest)},{id:row.id,manifest:row.manifest,result:row.result}])assert.equal(readOwnedWorkspaceRun(candidate,f.work,f.scope),null);assert.equal(readOwnedWorkspaceRun(row,{...f.work},f.scope),null);for(const scope of [{...f.scope,actorId:'other'},{...f.scope,sessionToken:{}},{...f.scope,ledger:{}}])assert.equal(readOwnedWorkspaceRun(row,f.work,scope),null);assert.equal(readOwnedWorkspaceRun(row,structuredClone(f.work),f.scope),null);}finally{f.cleanup();}
});
for(const change of ['actor','workspace','generation','retire'])test('captured run descriptor rejects '+change+' and ABA cannot revive',async()=>{
 const f=await fixture();try{const row=f.work.state.analyses[0],descriptor=readOwnedWorkspaceRun(row,f.work,f.scope);if(change==='actor')f.statusRef.current={userId:'other'};if(change==='workspace')f.workRef.current={...f.work};if(change==='generation')f.loadRef.current++;if(change==='retire')f.owner.forgetCurrent();assert.equal(readOwnedWorkspaceRun(row,f.work,f.scope),null);f.statusRef.current={userId:'u'};f.workRef.current=f.work;f.loadRef.current=0;assert.equal(readOwnedWorkspaceRun(row,f.work,f.scope),null);await assert.rejects(descriptor.acquire(),{name:'AbortError'});}finally{f.cleanup();}
});

