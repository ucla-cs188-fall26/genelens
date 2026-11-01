import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSignalScene} from './helpers/native-signal-scene-fixture.js';
import {readOriginalOverviewCoverageOrigin,projectOverviewTracks} from '../shared/automatic-presentation.js';
import {loadOwnedChromosomeOverview,readOwnedChromosomeOverview} from '../src/owned-chromosome-overview.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,OVERVIEW_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {readSceneSignalObservationSourceIdentity,prepareSceneSignalObservation} from '../src/scene-signal-observation.js';
import {browsingState} from '../shared/browsing.js';
import {applyAction} from '../shared/model.js';

test('original admitted overview coverage retains observations across regenerated wide viewport projections',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),sessionToken={};let live=true,source,replacement,loan;
 const ledger=createGovernedEvidenceResourceLedger({actorId:'A',sessionToken,isCurrent:()=>live,governor,...policy.evidence}),scope={actorId:'A',sessionToken,ledger},prior=globalThis.fetch;
 const original={genome:'hg38',chrom:'chr1',size:1000000,genes:[],track:{source:'SIMULATED native overview',label:'SIMULATED chromosome annotation'},sourceVersion:'same-v1',bins:Array.from({length:512},(_,i)=>({start:100090+i%18,end:100091+i%18+i%3,coverage:(i%11)/10,geneCount:i%4}))};
 try{
  globalThis.fetch=async()=>{const text=JSON.stringify(original);return new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  source=await loadOwnedChromosomeOverview({scope,genome:'hg38',chrom:'chr1',size:original.size,isCurrent:()=>live,schedule:()=>Promise.resolve()});globalThis.fetch=prior;
  const originalText=JSON.stringify(original);globalThis.fetch=async()=>new Response(originalText,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(originalText))}});replacement=await loadOwnedChromosomeOverview({scope,genome:'hg38',chrom:'chr1',size:original.size,isCurrent:()=>live,schedule:()=>Promise.resolve()});globalThis.fetch=prior;assert.notEqual(readOwnedChromosomeOverview(replacement.overview,scope).visualIdentity,readOwnedChromosomeOverview(source.overview,scope).visualIdentity,'distinct admitted overview is not the same source even with equal content/version');
  const descriptor=readOwnedChromosomeOverview(source.overview,scope);assert.ok(descriptor);loan=await descriptor.acquire();assert.equal(loan.isCurrent(),true);assert.ok(Object.isFrozen(source.overview.bins)&&source.overview.bins.every(Object.isFrozen));
  await nativeSignalScene(async f=>{
   const state=browsingState(applyAction(f.workspace.state,{type:'browse',payload:{genome:'hg38',chrom:'chr1',start:50000,end:150000}})),view={...f.props.view,center:100100,span:100002,geneView:false},data=projectOverviewTracks(state,{wideTrackView:true,matchingOverview:source.overview,state});
   const coverage=data.tracks.find(t=>t.id==='gene-span-coverage');assert.equal(coverage.features.length,512);assert.ok(coverage.features.every((row,index)=>row.value===source.overview.bins[index].coverage));
   const mapping={workspaceId:f.workspace.id,genome:'hg38',chrom:'chr1',strand:'+',historyIndex:null,draftPending:false,browsingReference:true};
   const prepare=(track,output,options)=>prepareSceneSignalObservation(track,output,{workspace:f.workspace,scope:f.scope,evidenceScope:scope,readWorkspace:()=>f.workRef.current,readMapping:()=>mapping,isCurrent:()=>live,...options});
   prepare.sourceIdentity=track=>readSceneSignalObservationSourceIdentity(track,{workspace:f.workspace,scope:f.scope,evidenceScope:scope,mapping,isCurrent:()=>live});assert.equal(prepare.sourceIdentity(coverage),descriptor.visualIdentity);assert.equal(prepare.sourceIdentity({...coverage}),null,'caller clone is not an original derivation');assert.equal(readSceneSignalObservationSourceIdentity(coverage,{workspace:f.workspace,evidenceScope:scope,mapping:{...mapping,chrom:'chr2'},isCurrent:()=>live}),null,'actual source mapping must match');assert.equal(readSceneSignalObservationSourceIdentity(coverage,{workspace:f.workspace,evidenceScope:{...scope,sessionToken:{}},mapping,isCurrent:()=>live}),null,'foreign session cannot qualify original source');
   await f.render({state,data,view,prepareSignalObservation:prepare});await f.scheduler.drain();const visible=()=>f.meshes().filter(m=>m.userData.trackId==='gene-span-coverage'&&m.visible&&m.count>0);
   assert.ok(visible().length,'authentic original overview projector renders its generated coverage signal');const old=visible()[0],oldRaycast=old.raycast.bind(old),oldClick=old.__r3f.handlers.onClick;
   const next=projectOverviewTracks(state,{wideTrackView:true,matchingOverview:source.overview,state});assert.notEqual(next.tracks.at(-1),coverage);assert.equal(prepare.sourceIdentity(next.tracks.at(-1)),descriptor.visualIdentity,'new original coverage output retains exact admitted source identity');await f.render({data:next,view:{...view,span:100001}});assert.ok(f.scheduler.size,'real viewport projection is pending');const pending=visible().length,hits=[];oldRaycast(f.rayFor(old),hits);assert.equal(hits.length,0,'old scientific viewport picking remains denied');oldClick({instanceId:0,stopPropagation(){}});assert.equal(f.selected.length,0);
   await f.scheduler.drain();assert.ok(visible().length,'fresh original coverage projection returns');assert.equal(loan.isCurrent(),true,'same original admitted overview was never revoked');
   assert.ok(pending>0,'original current overview observations must not disappear solely while its next viewport is prepared');source.retire();assert.equal(descriptor.isCurrent(),false);assert.equal(prepare.sourceIdentity(next.tracks.at(-1)),null,'retired original source immediately loses desired identity');assert.ok(governor.diagnostics().used.retainedBytes>0,'physical loan stays paid until original consumer release');
  });
 }finally{globalThis.fetch=prior;loan?.release();source?.retire();replacement?.retire();live=false;ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});}
});


test('coverage derivation refuses mutable or accessor numeric sources and never certifies a caller copy',()=>{
 const options=overview=>({wideTrackView:true,matchingOverview:overview,state:{end:100}}),project=overview=>projectOverviewTracks({tracks:[]},options(overview)).tracks.at(-1);
 const row={start:0,end:10,coverage:.5,geneCount:1},mutable={size:100,genes:[],bins:[row]};assert.equal(readOriginalOverviewCoverageOrigin(project(mutable)),null);Object.freeze(mutable.bins);Object.freeze(mutable);assert.equal(readOriginalOverviewCoverageOrigin(project(mutable)),null,'shallow freeze does not lock raw numeric fields');
 const frozen=Object.freeze({size:100,genes:Object.freeze([]),bins:Object.freeze([Object.freeze({...row})])}),track=project(frozen);assert.equal(readOriginalOverviewCoverageOrigin(track),frozen);assert.equal(readOriginalOverviewCoverageOrigin({...track}),null);assert.ok(Object.isFrozen(track.features)&&Object.isFrozen(track.features[0]));
 const accessor=Object.freeze({start:0,end:10,get coverage(){return .5;},geneCount:1}),withAccessor=Object.freeze({...frozen,bins:Object.freeze([accessor])});assert.equal(readOriginalOverviewCoverageOrigin(project(withAccessor)),null,'frozen accessor can still change numeric value');
 const replaced=Object.freeze({...frozen,bins:Object.freeze([Object.freeze({...row,coverage:.75})])});assert.equal(readOriginalOverviewCoverageOrigin(project(replaced)),replaced);assert.notEqual(readOriginalOverviewCoverageOrigin(track),replaced,'equal labels/version never replace exact original overview');
});
