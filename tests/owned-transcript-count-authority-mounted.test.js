import {transcriptSpanSegments} from '../shared/transcript-presentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo} from 'react';
import {readFile} from 'node:fs/promises';
import {createRoot,useThree} from '@react-three/fiber';
import {canonicalSpanRecords,canonicalSpanGate} from '../src/owned-canonical-transcript-presentation.js';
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
import {prioritizeTranscripts,transcriptSourceIdentity} from '../shared/transcript-display.js';

const moleculeSource=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8'),gateStart=moleculeSource.indexOf('  const geneMarkers=genePresentation.models;'),gateEnd=moleculeSource.indexOf('  const transcriptPartsOwner=',gateStart);
assert.ok(gateStart>=0&&gateEnd>gateStart);
const actualMoleculeGates=new Function('useThree','canonicalSpanRecords','canonicalSpanGate','transcriptSpanSegments','useMemo','useGeneStructureGates','providedTranscriptPreparation','evidenceOwner','min','max','transcriptScope','canInspectTranscript','stagedEvidence','genePresentation','preparedGenePresentation','selectedFeature','canonicalTranscriptModels','prioritizeTranscripts','transcriptSourceIdentity',moleculeSource.slice(gateStart,gateEnd)+';return {transcriptProjectionGate,transcriptModels};');

test('a held actual model chooser survives complete count publications but never source intent retirement',async()=>{
 const originalFetch=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorWindow=globalThis.window,priorDiagnostic=priorWindow?.__BIOLENS_TRANSCRIPT_AUTHORITY_DIAGNOSTIC__;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'seq',start:0,sequence:'ACGT'.repeat(128),tracks:[{id:'genes',kind:'genes',source:'SIMULATED count-race fixture',features:Array.from({length:13},(_,index)=>({id:'gene'+index,name:'Gene '+index,start:index*16,end:index*16+12,details:{genome:'custom',chrom:'seq',exonStarts:[index*16,index*16+8],exonEnds:[index*16+4,index*16+12]}}))}]}}),workspace={id:'A',owner:'u',members:['u'],initial:state,state,events:[]},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef:{current:{phase:'verified',userId:'u'}},statusRef:{current:{userId:'u'}},workRef,loadRef:{current:0},governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),root=createRoot({width:20,height:20}),queue=[],calls=[],sceneOwner={},canInspect=()=>true,onSelect=record=>calls.push(record);let cap,catalogue,read,authority,gateFor,snapshots=0;
 const schedule=receipt=>new Promise(resolve=>queue.push({receipt,resolve}));let independentPresentation;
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
  independentPresentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{scope,min:0,max:512,selected:model,isCurrent:catalogue.isCurrent,schedule:()=>Promise.resolve(),workQuantum:8});let unrelatedStageLive=true,permission=true,moleculeAuthority,moleculeGate;
  const diagnostic={enabled:true,events:[]};if(!globalThis.window)globalThis.window={};globalThis.window.__BIOLENS_TRANSCRIPT_AUTHORITY_DIAGNOSTIC__=diagnostic;
  const stagedEvidence={viewportGate:{isCurrent:()=>unrelatedStageLive,subscribe:()=>()=>{}}},canInspectOwned=()=>permission,preparedGenePresentation={models:independentPresentation.models,gates:null};
  function MoleculeGateProbe(){const actual=actualMoleculeGates(useThree,canonicalSpanRecords,canonicalSpanGate,transcriptSpanSegments,useMemo,useGeneStructureGates,independentPresentation,sceneOwner,0,512,sceneOwner,canInspectOwned,stagedEvidence,preparedGenePresentation,preparedGenePresentation,model,independentPresentation.models,prioritizeTranscripts,transcriptSourceIdentity);moleculeGate=actual.transcriptProjectionGate(model);moleculeAuthority=useTranscriptAuthority({models:actual.transcriptModels,scope:sceneOwner,canInspect:canInspectOwned,onSelect,projectionGateFor:actual.transcriptProjectionGate,preparation:independentPresentation});return null;}
  await act(async()=>root.render(React.createElement(MoleculeGateProbe)));assert.equal(independentPresentation.isCurrent(),true);moleculeAuthority.model({...model});assert.equal(calls.length,2);
  unrelatedStageLive=false;assert.equal(independentPresentation.isCurrent(),true);moleculeAuthority.model({...model});assert.equal(calls.length,3,'actual owned Molecule must not borrow the excluded gene subsystem gate');
  permission=false;assert.equal(moleculeAuthority.model({...model}),false);assert.equal(calls.length,3);permission=true;
  const retiredAuthority=moleculeAuthority,retiredGate=moleculeGate;let localNotifications=0;const unsubscribe=retiredGate.subscribe(()=>localNotifications++);await act(async()=>root.render(null));assert.equal(independentPresentation.isCurrent(),true);assert.equal(retiredGate.isCurrent(),false);assert.ok(localNotifications>0,'real local owner retirement must notify source-valid gate subscribers without source abort');unsubscribe();assert.equal(retiredAuthority.model({...model}),false);
  await act(async()=>root.render(React.createElement(MoleculeGateProbe)));assert.equal(independentPresentation.isCurrent(),true);assert.equal(retiredAuthority.model({...model}),false,'equal owner labels cannot revive the retired local scope');moleculeAuthority.model({...model});assert.equal(calls.length,4);catalogue.release();assert.equal(moleculeAuthority.model({...model}),false);assert.equal(calls.length,4);
  assert.ok(diagnostic.events.some(event=>event.stage==='delivery'&&event.accepted&&event.handlerPresent));assert.ok(diagnostic.events.some(event=>event.stage==='owner-before'&&!event.accepted&&event.permissionChecked&&event.permissionAllowed===false));assert.ok(diagnostic.events.some(event=>event.stage==='model'&&!event.accepted));for(let index=0;index<70;index++)moleculeAuthority.model({...model});assert.equal(diagnostic.events.length,64);assert.ok(diagnostic.truncated>0);
  const actions=new Set(['model','part']),stages=new Set(['owner-before','model','projection','identity','coordinates','owner-after','part','delivery']);for(const event of diagnostic.events){assert.ok(actions.has(event.action));assert.ok(stages.has(event.stage));for(const [key,value]of Object.entries(event))if(key!=='action'&&key!=='stage')assert.ok(typeof value==='boolean'||value===null,'diagnostics contain only bounded boolean stage metadata');}
 }finally{
  await act(async()=>root.unmount());while(queue.length)queue.shift().resolve();independentPresentation?.release();catalogue?.release();if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorWindow===undefined)delete globalThis.window;else{globalThis.window=priorWindow;if(priorDiagnostic===undefined)delete priorWindow.__BIOLENS_TRANSCRIPT_AUTHORITY_DIAGNOSTIC__;else priorWindow.__BIOLENS_TRANSCRIPT_AUTHORITY_DIAGNOSTIC__=priorDiagnostic;}
 }
});
