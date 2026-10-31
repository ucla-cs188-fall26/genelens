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
import {initialState} from '../shared/model.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};

// High-level journey RED: the existing App destination handler must choose a
// large-only new-document handoff after genuine GET headers, before decoding a second full native body.
test('actual App large workspace choice uses its purpose-specific handoff after genuine GET headers',async()=>{
 const old=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/native-large-import-20261031/observed.json.gz',import.meta.url)),{maxOutputLength:16000000})),target={...old,id:'other-durable-large-workspace'},actor=old.owner,policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authIdentity={current:{phase:'verified',userId:actor}},statusIdentity={current:{userId:actor}},workRef={current:null},loadGeneration={current:0},publicationOwner=createWorkspacePublicationController({authRef:authIdentity,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),owner={current:{alive:true,request:null,issue:null}},originalFetch=globalThis.fetch,oldBody=JSON.stringify(old);let loan,pending,targetRequests=0,targetBodyReads=0,applyCount=0;const handoffs=[];
 const respond=text=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
 try{
  publicationOwner.bindGovernor(governor);globalThis.fetch=async()=>respond(oldBody);const current=await publicationOwner.read('/workspaces/'+old.id,{isCurrent:()=>true}),acceptToken=publicationOwner.prepareAccept(current);workRef.current=current;loadGeneration.current++;assert.equal(acceptToken.commit(),true);const support=publicationOwner.readSupport(current);loan=await support.descriptor.acquire();const paid=governor.diagnostics().used.rowSlots;
  globalThis.fetch=async(url)=>{assert.equal(url,'/api/workspaces/'+target.id);targetRequests++;const bytes=new TextEncoder().encode(JSON.stringify(target));return new Response(new ReadableStream({pull(controller){targetBodyReads++;controller.enqueue(bytes);controller.close();}},{highWaterMark:0}),{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(JSON.stringify(target)))}});};
  const readSavedWorkspace=createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept:()=>()=>applyCount++,setStatus(){},publicationOwner}).readSavedWorkspace;
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('  async function changeWorkspace('),end=app.indexOf('  async function share(',start);assert.ok(start>=0&&end>start);
  const ports={user:{id:actor},statusIdentity,workRef,loadGeneration,workspaces:[{id:old.id},{id:target.id}],readSavedWorkspace,setPlaying(){},setModal(){},invalidateModalOwner(){},pauseReadRetryRecovery(){},setHistoryIndex(){},accept(){applyCount++;},setStream(){},fail(message){assert.fail(message);},reloadWorkspaceChoice(id,options){handoffs.push({id,options});assert.equal(id,target.id);assert.equal(options.actorId,actor);assert.equal(workRef.current,current);assert.ok(governor.diagnostics().used.rowSlots>=paid,'navigation request cannot refund actual old aliases');return true;}};
  const changeWorkspace=new Function(...Object.keys(ports),app.slice(start,end)+';return changeWorkspace;')(...Object.values(ports));
  pending=changeWorkspace({target:{value:target.id}});
  for(let i=0;i<128&&!handoffs.length&&support.scope.ledger.diagnostics().waiting===0;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(workRef.current,current);assert.equal(loan.workspace,current);assert.ok(governor.diagnostics().used.rowSlots>=paid);assert.equal(applyCount,0);assert.equal(targetBodyReads,0,'incoming full body must not be decoded while old mandatory backing blocks admission');
  assert.equal(handoffs.length,1,'Original App choice still starts a full GET instead of its explicit new-document handoff');assert.equal(targetRequests,1,'original successful GET headers decide whether a large-only handoff is needed');await pending;pending=null;
 }finally{
  owner.current.alive=false;owner.current.request?.sourceController?.abort();if(pending)await pending;publicationOwner.retire();if(loan){assert.ok(governor.diagnostics().used.rowSlots>0);loan.release();loan=null;}globalThis.fetch=originalFetch;assert.deepEqual(governor.diagnostics().used,zero);
 }
});

for(const outcome of ['small','http503','missing-header','malformed-header'])test('actual App workspace choice preserves original in-page '+outcome+' path without reload',async()=>{
 const actor='choice-owner',state=initialState(),old={id:'small-old',owner:actor,members:[actor],roles:{[actor]:'owner'},initial:state,state,events:[],revision:0},target={...old,id:'small-target'},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authIdentity={current:{phase:'verified',userId:actor}},statusIdentity={current:{userId:actor}},workRef={current:null},loadGeneration={current:0},publicationOwner=createWorkspacePublicationController({authRef:authIdentity,statusRef:statusIdentity,workRef,loadRef:loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),owner={current:{alive:true,request:null,issue:null}},originalFetch=globalThis.fetch;let gets=0,handoffs=0,applied=0;const failures=[];
 const respond=value=>{const text=JSON.stringify(value);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
 try{
  publicationOwner.bindGovernor(governor);globalThis.fetch=async()=>respond(old);const current=await publicationOwner.read('/workspaces/'+old.id,{isCurrent:()=>true}),token=publicationOwner.prepareAccept(current);workRef.current=current;loadGeneration.current++;assert.equal(token.commit(),true);
  globalThis.fetch=async url=>{assert.equal(url,'/api/workspaces/'+target.id);gets++;return outcome==='http503'?new Response('SIMULATED saved read unavailable',{status:503}):outcome==='missing-header'?new Response(JSON.stringify(target)):outcome==='malformed-header'?new Response(JSON.stringify(target),{headers:{[WORKSPACE_SHAPE_HEADER]:'not-a-native-shape'}}):respond(target);};
  const readSavedWorkspace=createSavedWorkspaceReader({owner,workRef,statusIdentity,authIdentity,loadGeneration,readAccept:()=>()=>assert.fail('original explicit destination supplies apply'),setStatus(){},publicationOwner}).readSavedWorkspace;
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('  async function changeWorkspace('),end=app.indexOf('  async function share(',start),ports={user:{id:actor},statusIdentity,workRef,loadGeneration,workspaces:[{id:old.id},{id:target.id}],readSavedWorkspace,setPlaying(){},setModal(){},invalidateModalOwner(){},pauseReadRetryRecovery(){},setHistoryIndex(){},accept(next){const accepted=publicationOwner.prepareAccept(next);assert.ok(accepted,'actual owned candidate required');workRef.current=next;loadGeneration.current++;assert.equal(accepted.commit(),true);applied++;},setStream(){},fail:message=>failures.push(message),reloadWorkspaceChoice(){handoffs++;return true;}};
  const changeWorkspace=new Function(...Object.keys(ports),app.slice(start,end)+';return changeWorkspace;')(...Object.values(ports));await changeWorkspace({target:{value:target.id}});
  assert.equal(gets,1);assert.equal(handoffs,0,'ordinary small/read-error journey must not reload');assert.equal(applied,outcome==='small'?1:0);assert.equal(workRef.current.id,outcome==='small'?target.id:old.id);assert.equal(failures.length,outcome==='small'?0:1);if(outcome!=='small'){assert.equal(owner.current.issue.reason,'workspace-choice');assert.equal(owner.current.issue.workspaceId,target.id);}
 }finally{publicationOwner.retire();globalThis.fetch=originalFetch;assert.deepEqual(governor.diagnostics().used,zero);}
});
