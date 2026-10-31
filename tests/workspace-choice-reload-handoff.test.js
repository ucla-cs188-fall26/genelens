import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {workspaceSourceReservation} from '../shared/workspace-source-reservation.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};

// High-level journey RED: the existing App destination handler must choose a
// safe new-document handoff BEFORE asking for a second full native body.
test('actual App workspace choice uses its purpose-specific reload handoff before native GET',async()=>{
 const old=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/native-large-import-20261031/observed.json.gz',import.meta.url)),{maxOutputLength:16000000})),target={...old,id:'other-durable-large-workspace'},actor=old.owner,policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authIdentity={current:{phase:'verified',userId:actor}},statusIdentity={current:{userId:actor}},workRef={current:null},loadGeneration={current:0},publicationOwner=createWorkspacePublicationController({authRef:authIdentity,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),owner={current:{alive:true,request:null,issue:null}},originalFetch=globalThis.fetch,oldBody=JSON.stringify(old);let loan,pending,targetRequests=0,applyCount=0;const handoffs=[];
 const respond=text=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
 try{
  publicationOwner.bindGovernor(governor);globalThis.fetch=async()=>respond(oldBody);const current=await publicationOwner.read('/workspaces/'+old.id,{isCurrent:()=>true}),acceptToken=publicationOwner.prepareAccept(current);workRef.current=current;loadGeneration.current++;assert.equal(acceptToken.commit(),true);const support=publicationOwner.readSupport(current);loan=await support.descriptor.acquire();const paid=governor.diagnostics().used.rowSlots;
  globalThis.fetch=async(url)=>{assert.equal(url,'/api/workspaces/'+target.id);targetRequests++;return respond(JSON.stringify(target));};
  const readSavedWorkspace=createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept:()=>()=>applyCount++,setStatus(){},publicationOwner}).readSavedWorkspace;
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('  async function changeWorkspace('),end=app.indexOf('  async function share(',start);assert.ok(start>=0&&end>start);
  const ports={user:{id:actor},statusIdentity,workRef,loadGeneration,workspaces:[{id:old.id},{id:target.id}],readSavedWorkspace,setPlaying(){},setModal(){},invalidateModalOwner(){},pauseReadRetryRecovery(){},setHistoryIndex(){},accept(){applyCount++;},setStream(){},fail(message){assert.fail(message);},reloadWorkspaceChoice(id,options){handoffs.push({id,options});assert.equal(id,target.id);assert.equal(options.actorId,actor);assert.equal(workRef.current,current);assert.ok(governor.diagnostics().used.rowSlots>=paid,'navigation request cannot refund actual old aliases');return true;}};
  const changeWorkspace=new Function(...Object.keys(ports),app.slice(start,end)+';return changeWorkspace;')(...Object.values(ports));
  pending=changeWorkspace({target:{value:target.id}});
  for(let i=0;i<128&&!handoffs.length&&support.scope.ledger.diagnostics().waiting===0;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(workRef.current,current);assert.equal(loan.workspace,current);assert.ok(governor.diagnostics().used.rowSlots>=paid);assert.equal(applyCount,0);
  assert.equal(handoffs.length,1,'Original App choice still starts a full GET instead of its explicit new-document handoff');assert.equal(targetRequests,0,'safe handoff must not create the impossible second-body reservation');await pending;pending=null;
 }finally{
  owner.current.alive=false;owner.current.request?.sourceController?.abort();if(pending)await pending;publicationOwner.retire();if(loan){assert.ok(governor.diagnostics().used.rowSlots>0);loan.release();loan=null;}globalThis.fetch=originalFetch;assert.deepEqual(governor.diagnostics().used,zero);
 }
});
