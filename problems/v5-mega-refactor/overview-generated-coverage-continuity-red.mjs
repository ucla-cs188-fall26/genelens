import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSignalScene} from '../../tests/helpers/native-signal-scene-fixture.js';
import {projectOverviewTracks} from '../../shared/automatic-presentation.js';
import {loadOwnedChromosomeOverview,readOwnedChromosomeOverview} from '../../src/owned-chromosome-overview.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,OVERVIEW_SHAPE_HEADER} from '../../server/workspace-json-publication.js';
import {prepareSceneSignalObservation} from '../../src/scene-signal-observation.js';
import {browsingState} from '../../shared/browsing.js';
import {applyAction} from '../../shared/model.js';

test('diagnostic RED: original admitted overview coverage bars survive same-source wide sequence zoom',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),sessionToken={};let live=true,source,loan;
 const ledger=createGovernedEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>live,governor,...policy.evidence}),scope={actorId:'A',sessionToken,ledger},prior=globalThis.fetch;
 const original={genome:'hg38',chrom:'chr1',size:1000000,genes:[],track:{source:'SIMULATED native overview',label:'SIMULATED chromosome annotation'},sourceVersion:'same-v1',bins:Array.from({length:512},(_,i)=>({start:100090+i%18,end:100091+i%18+i%3,coverage:(i%11)/10,geneCount:i%4}))};
 try{
  globalThis.fetch=async()=>{const text=JSON.stringify(original);return new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  source=await loadOwnedChromosomeOverview({scope,genome:'hg38',chrom:'chr1',size:original.size,isCurrent:()=>live,schedule:()=>Promise.resolve()});globalThis.fetch=prior;
  const descriptor=readOwnedChromosomeOverview(source.overview,scope);assert.ok(descriptor);loan=await descriptor.acquire();assert.equal(loan.isCurrent(),true);assert.ok(Object.isFrozen(source.overview.bins)&&source.overview.bins.every(Object.isFrozen));
  await nativeSignalScene(async f=>{
   const state=browsingState(applyAction(f.workspace.state,{type:'browse',payload:{genome:'hg38',chrom:'chr1',start:50000,end:150000}})),view={...f.props.view,center:100100,span:100002,geneView:false},data=projectOverviewTracks(state,{wideTrackView:true,matchingOverview:source.overview,state});
   const coverage=data.tracks.find(t=>t.id==='gene-span-coverage');assert.equal(coverage.features.length,512);assert.ok(coverage.features.every((row,index)=>row.value===source.overview.bins[index].coverage));
   const mapping={workspaceId:f.workspace.id,genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true};
   const prepare=(track,output,options)=>prepareSceneSignalObservation(track,output,{workspace:f.workspace,scope:f.scope,evidenceScope:scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>live,...options});
   await f.render({state,data,view,prepareSignalObservation:prepare});await f.scheduler.drain();const visible=()=>f.meshes().filter(m=>m.userData.trackId==='gene-span-coverage'&&m.visible&&m.count>0);
   assert.ok(visible().length,'authentic original overview projector renders its generated coverage signal');const old=visible()[0],oldRaycast=old.raycast.bind(old),oldClick=old.__r3f.handlers.onClick;
   await f.render({view:{...view,span:100001}});assert.ok(f.scheduler.size,'real viewport projection is pending');const pending=visible().length,hits=[];oldRaycast(f.rayFor(old),hits);assert.equal(hits.length,0,'old scientific viewport picking remains denied');oldClick({instanceId:0,stopPropagation(){}});assert.equal(f.selected.length,0);
   await f.scheduler.drain();assert.ok(visible().length,'fresh original coverage projection returns');assert.equal(loan.isCurrent(),true,'same original admitted overview was never revoked');
   assert.ok(pending>0,'original current overview observations must not disappear solely while its next viewport is prepared');
  });
 }finally{globalThis.fetch=prior;loan?.release();source?.retire();live=false;ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});}
});
