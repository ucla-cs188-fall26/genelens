import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
const response=value=>{const text=JSON.stringify(value);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
test('native track ACK remains readable when exact same-workspace GET commits during original admitted construction',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:null},loadRef={current:0};
 let pause=false,entered,release;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
 const controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence,workQuantum:1,schedule:()=>{if(pause){pause=false;entered();return gate;}return Promise.resolve();}}),prior=globalThis.fetch;
 const raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:1,state:{sequence:'ACGT',tracks:[]},initial:{sequence:'ACGT',tracks:[]},events:[{id:'seed',revision:1,type:'view',payload:{},userId:'u'}]};
 const accept=value=>{const token=controller.prepareAccept(value);assert.ok(token);if(workRef.current?.id!==value.id)loadRef.current++;workRef.current=value;assert.equal(token.commit(),true);};
 try{controller.bindGovernor(governor);globalThis.fetch=async()=>response(raw);const original=await controller.read('/workspaces/A',{isCurrent:()=>true});accept(original);
  const imported={...raw,revision:2,state:{...raw.state,tracks:[{id:'imported',features:[{id:'known',start:1,end:2,unknown:{retained:true}}]}]},events:[...raw.events,{id:'exact-import',revision:2,userId:'u',type:'batch',payload:{actions:[]}}]},request={revision:1,format:'bed',text:'A\t1\t2'};
  globalThis.fetch=async()=>response({workspace:imported});pause=true;const pending=controller.readDocumentTrackImport(original,request,{isCurrent:()=>true});await started;
  globalThis.fetch=async()=>response(imported);const current=await controller.read('/workspaces/A',{isCurrent:()=>true});accept(current);release();const ack=await pending;
  assert.equal(ack.workspace.events.at(-1).id,'exact-import');assert.equal(controller.nativeTrackCanonicalStatus(ack.workspace),'newer-current');assert.equal(workRef.current,current);assert.equal(current.state.tracks[0].features[0].unknown.retained,true);controller.releaseDocumentResponse(ack.workspace);
 }finally{release?.();controller.retire();governor.dispose();globalThis.fetch=prior;}
});
