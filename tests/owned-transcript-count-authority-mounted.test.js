import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {prepareOwnedWorkspaceCanonicalCatalogue} from '../src/owned-workspace-canonical-catalogue.js';
import {prepareOwnedCanonicalTranscriptPresentation} from '../src/owned-canonical-transcript-presentation.js';
import {useOwnedTranscriptPresentation} from '../src/use-owned-transcript-presentation.js';
import {useGeneStructureGates} from '../src/use-gene-structure-gates.js';
import {useTranscriptAuthority} from '../src/use-transcript-authority.js';

test('a held actual model chooser survives complete count publications but never source intent retirement',async()=>{
 const originalFetch=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'seq',start:0,sequence:'ACGT'.repeat(128),tracks:[{id:'genes',kind:'genes',source:'SIMULATED count-race fixture',features:Array.from({length:13},(_,index)=>({id:'gene'+index,name:'Gene '+index,start:index*16,end:index*16+12,details:{genome:'custom',chrom:'seq',exonStarts:[index*16,index*16+8],exonEnds:[index*16+4,index*16+12]}}))}]}}),workspace={id:'A',owner:'u',members:['u'],initial:state,state,events:[]},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef:{current:{phase:'verified',userId:'u'}},statusRef:{current:{userId:'u'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),root=createRoot({width:20,height:20}),queue=[],calls=[],sceneOwner={},canInspect=()=>true,onSelect=record=>calls.push(record);let cap,catalogue,read,authority,gateFor,snapshots=0;
 const schedule=receipt=>new Promise(resolve=>queue.push({receipt,resolve}));
 try{
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const text=JSON.stringify(workspace);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const saved=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=owner.prepareAccept(saved);workRef.current=saved;assert.equal(token.commit(),true);owner.finishRead(cap);cap=null;
  catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(saved,{scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:8});
  const canonical={status:'ready',models:catalogue.models,sourceModels:catalogue.models,isCurrent:catalogue.isCurrent,preparePresentation:options=>prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options,scope,min:0,max:512,isCurrent:catalogue.isCurrent,schedule,workQuantum:8})};
  function Probe({enabled=true}){read=useOwnedTranscriptPresentation({canonical,enabled,geneView:true});gateFor=useGeneStructureGates({owner:sceneOwner,models:read.models,canInspect,membership:read.membership});authority=useTranscriptAuthority({models:read.models,scope:sceneOwner,canInspect,onSelect,projectionGateFor:gateFor,preparation:read});snapshots++;return null;}
  await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{})));
  const step=()=>act(async()=>{queue.shift()?.resolve();await Promise.resolve();});
  for(let index=0;index<2000&&!(read.membership&&read.isCurrent()&&read.counts===null);index++)await step();
  assert.ok(read.membership);assert.equal(read.counts,null);const held=authority,membership=read.membership,projection=gateFor,model=read.models.at(-1),gate=projection(model),before=snapshots;
  for(let index=0;index<10000&&read.status!=='ready';index++)await step();
  assert.equal(read.status,'ready');assert.ok(snapshots>before,'real section/count progress committed while the chooser remained held');assert.equal(read.membership,membership);assert.equal(gateFor,projection);assert.equal(authority,held);assert.equal(gateFor(model),gate);held.model({...model});assert.deepEqual(calls,[model]);
  await act(async()=>root.render(React.createElement(Probe,{enabled:false})));assert.equal(held.model({...model}),false);assert.deepEqual(calls,[model]);assert.equal(gate.isCurrent(),false);
 }finally{
  await act(async()=>root.unmount());while(queue.length)queue.shift().resolve();catalogue?.release();if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;
 }
});
