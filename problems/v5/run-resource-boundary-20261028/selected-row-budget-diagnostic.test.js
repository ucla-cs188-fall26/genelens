// Existing named policy, actual native body and tiny selected run. Deliberate
// requirement diagnostic outside the normal test glob; no smaller test policy.
import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../../../src/api.js';
import {initialState,applyAction} from '../../../shared/model.js';
import {createEvidenceResourceGovernor} from '../../../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../../../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../../../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../../../src/owned-workspace-publication.js';
import {prepareOwnedSavedRunSession} from '../../../src/owned-recorded-run-session.js';
test('tiny selected run must not reserve unrelated complete workspace rows again',async()=>{
 const features=Array.from({length:15000},(_,index)=>({id:'gene-'+index,start:index%8,end:index%8+1,kind:'gene'})),initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'old',start:100,sequence:'TTTTTTTT',tracks:[{id:'complete-unrelated-track',kind:'genes',features}]}}),manifest={id:'tiny-run',workspaceId:'A',module:'motif',scope:'sequence',status:'completed',inputs:{sequence:'AACCGGTT',pattern:'CC'},source:{assembly:'custom',contig:'old',start0:100,end0:108,sequence:'AACCGGTT',revision:'original',coordinateDomain:'project'}},event={id:'saved-event',type:'analysis',userId:'u',revision:1,payload:{kind:'motif',input:manifest.inputs,manifest,result:{pattern:'CC',hits:[{start:2,end:4,strand:'+',sequence:'CC'}]}}},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,initial,state:applyAction(initial,event),events:[event]};
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},loadRef={current:0},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),previous=globalThis.fetch;let cap,session;
 try{globalThis.fetch=async()=>{const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;assert.ok(scope.ledger.diagnostics().used.rowSlots<scope.ledger.diagnostics().capacity.rowSlots);const row=work.state.analyses[0];assert.ok(JSON.stringify(row).length<1000);session=await prepareOwnedSavedRunSession(row,work,{scope,owner:{},isCurrent:()=>true});assert.equal(session.value.input,JSON.stringify(row.input,null,2));session.completePublication();}
 finally{session?.release();if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=previous;}
});
