// Deliberate requirement RED; excluded from the normal tests/*.test.js suite.
// Runs the existing native publication and actual App science factory, not a DTO registrar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../../../src/api.js';
import {createWorkspaceScience} from '../../../src/workspace-science.js';
import {createEvidenceResourceGovernor} from '../../../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../../../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../../../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../../../src/owned-workspace-publication.js';
import {workspaceFieldStore} from '../../../src/workspace-field-owner.js';

test('original saved exact owned member snapshot must admit derived geometry before publication',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),sessionToken={};
 const record={manifest:{id:'run-old',workspaceId:'A',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGTT',pattern:'CC'},source:{assembly:'custom',contig:'old',start0:100,end0:108,sequence:'AACCGGTT',revision:'old-revision',coordinateDomain:'project'}},result:{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]}};
 const raw={id:'A',owner:'u',revision:2,members:[{id:'u'}],events:[],state:{genome:'custom',chrom:'old',start:100,sequence:'TTTTTTTT',reference:'',tracks:[],analyses:[record]}};
 const workRef={current:{...raw,revision:1}},loadRef={current:1},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},originalFetch=globalThis.fetch;
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken,authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner);
 let cap,pin,published;
 try{
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});
  globalThis.fetch=async()=>{const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;
  pin=await readOwnedWorkspacePublication(work,scope).acquire();
  const exact=work.state.analyses[0];assert.notEqual(exact,record);assert.equal(Object.isFrozen(exact.result.hits),true);assert.ok(governor.diagnostics().used.retainedBytes>0,'actual original native backing is funded');
  const before={...governor.diagnostics().used};
  const science=createWorkspaceScience({work,user:{id:'u'},state:work.state,historyIndex:null,draftPending:false,workRef,statusIdentity:statusRef,loadGeneration:loadRef,setRunSnapshotInspection:value=>{published=value;},fail:message=>assert.fail(message)});
  await science.focusAnalysisResult({runId:'run-old',assembly:'custom',contig:'old',coordinateDomain:'project',revision:'old-revision',start0:102,end0:104},exact.manifest,exact.result);
  assert.equal(published.inspection.status,'available');assert.equal(published.inspection.data.tracks[0].features[0].start,102);
  assert.notEqual(published.inspection.data.tracks,exact.result.hits,'the actual producer allocates separate geometry');
  const after=governor.diagnostics().used;
  assert.ok(after.retainedBytes>before.retainedBytes||after.rowSlots>before.rowSlots||after.keySlots>before.keySlots,'missing original-run derivative admission: snapshot publishes fresh geometry while the actual shared governor remains at its original backing-only debit');
 }finally{if(cap)owner.finishRead(cap);pin?.release();owner.retire();governor.dispose();globalThis.fetch=originalFetch;}
});
test('actual protected private run fields remain separate from native authority but snapshot derivatives require admission',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'private-A'}},loadRef={current:0},authRef={current:{phase:'verified',userId:'private-u'}},statusRef={current:{userId:'private-u'}},previous=globalThis.fetch;
 const owner=createWorkspacePublicationOwner({actorId:'private-u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),raw={id:'private-A',owner:'private-u',members:['private-u'],revision:0,events:[],state:{genome:'custom',chrom:'current',start:0,sequence:'TTTTTTTT',tracks:[],analyses:[]}},manifest={id:'private-run',workspaceId:'private-A',scope:'sequence',status:'completed',module:'motif',inputs:{sequence:'AACCGGTT',pattern:'CC'},source:{assembly:'custom',contig:'old',start0:100,end0:108,sequence:'AACCGGTT',revision:'old',coordinateDomain:'project'}},result={pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]};
 let cap,published;
 try{workspaceFieldStore.activateActor('private-u');globalThis.fetch=async()=>{const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'private-A',isCurrent:()=>true});const work=await api('/workspaces/private-A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;
  const kind=workspaceFieldStore.acquire('private-A','optimization','kind','motif'),input=workspaceFieldStore.acquire('private-A','optimization:tool:motif','input','{"uncommitted":'),manifestEntry=workspaceFieldStore.acquire('private-A','optimization:tool:motif','runManifest',manifest),resultEntry=workspaceFieldStore.acquire('private-A','optimization:tool:motif','result',result);assert.equal(workspaceFieldStore.value(kind),'motif');const before={...governor.diagnostics().used};assert.ok(before.retainedBytes>0,'actual shared governor owns the live workspace, while private originals remain protected soft-store data');
  const science=createWorkspaceScience({work,user:{id:'private-u'},state:work.state,historyIndex:null,draftPending:false,workRef,statusIdentity:statusRef,loadGeneration:loadRef,setRunSnapshotInspection:value=>{published=value;},fail:message=>assert.fail(message)});await science.focusAnalysisResult({runId:'private-run',assembly:'custom',contig:'old',coordinateDomain:'project',revision:'old',start0:102,end0:104},workspaceFieldStore.value(manifestEntry),workspaceFieldStore.value(resultEntry));assert.equal(published.inspection.status,'available');assert.equal(published.inspection.state.sequence,'AACCGGTT');assert.equal(workspaceFieldStore.value(input),'{"uncommitted":');const after=governor.diagnostics().used;assert.ok(after.retainedBytes>before.retainedBytes||after.rowSlots>before.rowSlots,'missing dedicated private-purpose derivative admission from actual original singleton field receipts');
 }finally{if(cap)owner.finishRead(cap);workspaceFieldStore.activateActor(null);owner.retire();governor.dispose();globalThis.fetch=previous;}
});

