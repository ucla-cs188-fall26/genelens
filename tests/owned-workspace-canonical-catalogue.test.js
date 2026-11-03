import {actualReferenceMolecularCaller} from './helpers/reference-molecular-caller.js';
import {createCanonicalTranscriptSourceParts} from '../src/canonical-transcript-source-parts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState,applyAction} from '../shared/model.js';
import {transcriptContextModels,transcriptContextParts} from '../shared/transcript-context.js';
import {transcriptDisplaySegments} from '../shared/transcript-display.js';
import {prepareOwnedCanonicalTranscriptParts} from '../src/owned-canonical-transcript-parts.js';
import {projectImportedTracks} from '../shared/import-source-context.js';
import {prepareOwnedWorkspaceCanonicalCatalogue,prepareOwnedCanonicalViewport,readOwnedCanonicalCatalogue} from '../src/owned-workspace-canonical-catalogue.js';
import {createWorkspacePublicationOwner,workspacePublicationScope} from '../src/owned-workspace-publication.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,OVERVIEW_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import React,{act,useMemo,useLayoutEffect,useState,Suspense} from 'react';
import {useThree} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {browsingState} from '../shared/browsing.js';
import {readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {createRoot} from '@react-three/fiber';
import {useOwnedWorkspaceCanonical} from '../src/use-owned-workspace-canonical.js';
import {prepareOwnedCanonicalTranscriptGeometry} from '../src/owned-canonical-transcript-geometry.js';
import {prepareOwnedCanonicalTranscriptPresentation} from '../src/owned-canonical-transcript-presentation.js';
import {useOwnedTranscriptPresentation} from '../src/use-owned-transcript-presentation.js';
import * as transcriptHooks from '../src/use-canonical-transcript-span-scene.js';
import * as spanOwners from '../src/owned-canonical-transcript-presentation.js';
import {bindAutomaticSceneGate} from '../shared/automatic-scene-gate.js';
import {projectEvidenceData,projectOverviewTracks} from '../shared/automatic-presentation.js';
import {loadOwnedChromosomeOverview} from '../src/owned-chromosome-overview.js';
import {useChromosomeOverview,readOwnedChromosomeOverview} from '../src/use-chromosome-overview.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {selectedPrimerTracks} from '../shared/primer-pair-selection.js';

const appSource=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),sourceStart=appSource.indexOf('  const sourceData=useMemo('),sourceEnd=appSource.indexOf('  const transcriptSource =',sourceStart),canonicalStart=appSource.indexOf('  const fundedOverviewSource='),canonicalEnd=appSource.indexOf('  const transcriptPresentation=',canonicalStart);
assert.ok(sourceStart>=0&&sourceEnd>sourceStart&&canonicalStart>=0&&canonicalEnd>canonicalStart);
const actualAppBody=appSource.slice(sourceStart,sourceEnd)+appSource.slice(canonicalStart,canonicalEnd)+';return {fundedTranscriptOrigin,canonicalTranscripts,transcriptModels,transcriptPreparation};';
const projectionStart=appSource.indexOf('  const evidenceProjection=useMemo('),projectionEnd=appSource.indexOf('  const [readAutomaticProjection]',projectionStart),automaticStart=appSource.indexOf('  const automaticData=useMemo('),automaticEnd=appSource.indexOf('  const browsingOutsideProject',automaticStart),trackStart=appSource.indexOf('  const trackData=useMemo('),trackEnd=appSource.indexOf('\n',trackStart);
assert.ok(projectionStart>=0&&projectionEnd>projectionStart&&automaticStart>=0&&automaticEnd>automaticStart&&trackStart>=0&&trackEnd>trackStart);
const actualCompleteAppBody=appSource.slice(sourceStart,sourceEnd)+appSource.slice(projectionStart,projectionEnd)+appSource.slice(automaticStart,automaticEnd)+appSource.slice(trackStart,trackEnd)+appSource.slice(canonicalStart,canonicalEnd)+';return {fundedTranscriptOrigin,canonicalTranscripts,transcriptPreparation};';

const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function gene(index){const start=index*16;return {id:'gene-'+index,name:'Synthetic test gene '+index,start,end:start+12,details:{name:'tx-'+index,genome:'custom',chrom:'seq',strand:'+',txStart:start,txEnd:start+12,exonStarts:start+','+(start+8)+',',exonEnds:(start+4)+','+(start+12)+',',cdsStart:start,cdsEnd:start+12}};}
async function fixture(run,{count=12,configure=()=>{},tracks:configureTracks=tracks=>tracks,edit=false,genome='custom',chrom='seq',withHistory=false,nativeSchedule=()=>Promise.resolve(),nativeQuantum=2048,onOwner=()=>{}}={}){
 const track={id:'test-genes',kind:'genes',source:'Synthetic fixture, not biological annotation',sourceVersion:'test/v1',features:Array.from({length:count},(_,index)=>gene(index)),overflow:[gene(count)]};configure(track);
 const initial=applyAction(initialState(),{id:'load',type:'load',payload:{genome,chrom,start:0,sequence:'ACGT'.repeat(8*(count+1)),source:'Custom sequence',tracks:configureTracks([track])}}),state=edit?applyAction(initial,{id:'insert',type:'edit',payload:{start:4,end:4,sequence:'AA'}}):initial;
 const raw={id:'A',owner:'u',members:[{id:'u'}],revision:withHistory&&edit?2:1,initial,state,events:withHistory?[{id:'load',type:'load',userId:'u',revision:1,payload:{genome,chrom,start:0,sequence:initial.sequence,tracks:initial.tracks}},...(edit?[{id:'insert',type:'edit',userId:'u',revision:2,payload:{start:4,end:4,sequence:'AA'}}]:[])]:[]},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:nativeSchedule,workQuantum:nativeQuantum}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;let cap;onOwner(owner);
 try{cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const workspace=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=owner.prepareAccept(workspace);workRef.current=workspace;assert.equal(token.commit(),true);owner.finishRead(cap);cap=null;await run({workspace,owner,scope,governor,policy,workRef,loadRef});}
 finally{if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;}
}
const options=f=>({scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:8});
const expected=(f,min=-1e9,max=1e9)=>transcriptContextModels(projectImportedTracks(f.workspace.state.tracks,f.workspace.state),{min,max,overlays:f.workspace.state.overlays});

test('actual native working/custom producer retains the full canonical catalogue while independently funding each viewport',()=>fixture(async f=>{
 const receipts=[],catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),schedule:async receipt=>receipts.push(receipt)});let first,next;
 try{assert.deepEqual(catalogue.models,expected(f));assert.equal(catalogue.models.length,13);assert.equal(catalogue.models[0].details,f.workspace.state.tracks[0].features[0].details);assert.equal(Object.isFrozen(catalogue.models[0].transcriptSource),true);
  const work=receipts.filter(item=>item.kind==='projection-work');assert.ok(work.length>1);assert.deepEqual(work.map(item=>item.work),work.map((_,index)=>(index+1)*8));
  first=await prepareOwnedCanonicalViewport(catalogue,{...options(f),min:0,max:10});assert.deepEqual(first.models,expected(f,0,10));assert.equal(first.models.length,1);assert.equal(first.sourceModels,catalogue.models);assert.equal(first.sourceReady,true);
  next=await prepareOwnedCanonicalViewport(catalogue,{...options(f),min:160,max:170});assert.deepEqual(next.models,expected(f,160,170));assert.equal(next.models[0].id,'gene-10');assert.equal(next.sourceModels,first.sourceModels);assert.equal(next.isCurrent(),true);
 }finally{first?.release();next?.release();catalogue.release();}
}));

test('canonical producer reuses exact native import mapping then merges all original mapped fragments',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));try{assert.deepEqual(catalogue.models,expected(f));const model=catalogue.models.find(item=>item.id==='gene-0');assert.equal(model.mappedSegments.length,2);assert.equal(model.mappedSegments[0].referenceStart,0);assert.equal(model.mappedSegments[1].referenceEnd,12);}finally{catalogue.release();}
},{count:2,edit:true,configure(track){track.assembly='custom';track.contig='seq';track.importDataset={id:'dataset',context:{assembly:'custom',coordinatePolicy:'resolved'},recordCount:3,contigs:['seq']};for(const feature of [...track.features,...track.overflow])feature.anchor={assembly:'custom',contig:'seq',kind:'interval',start0:feature.start,end0:feature.end};}}));

test('complete canonical derived grant precedes construction and cancellation refunds only its own original allocations',()=>fixture(async f=>{
 const before=f.governor.diagnostics().used,caller=new AbortController(),phases=[];let blocker;
 const pending=prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),workQuantum:1,signal:caller.signal,schedule:async({phase})=>{phases.push(phase);if(phase==='canonical-key-census'&&!blocker){const status=f.scope.ledger.diagnostics(),retainedBytes=status.capacity.retainedBytes-f.policy.evidence.structureReserve.retainedBytes-status.used.retainedBytes;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes}});await blocker.ready;}}});const rejected=assert.rejects(pending,{name:'AbortError'});
 try{for(let n=0;n<3000&&f.scope.ledger.diagnostics().waiting===0;n++)await Promise.resolve();assert.ok(blocker);assert.ok(f.scope.ledger.diagnostics().waiting>0);assert.equal(phases.includes('canonical-constructor-admitted'),false);caller.abort();await rejected;}
 finally{caller.abort();await pending.catch(()=>{});blocker?.release();blocker?.finish();}assert.deepEqual(f.governor.diagnostics().used,before);
},{count:2}));

test('canonical authority cannot be minted from workspace/catalogue clones or an unowned graph getter',()=>fixture(async f=>{
 let reads=0;const unknown=new Proxy({}, {get(){reads++;throw Error('unknown graph');}});await assert.rejects(prepareOwnedWorkspaceCanonicalCatalogue(unknown,options(f)),{name:'UnpreparableInputError'});assert.equal(reads,0);await assert.rejects(prepareOwnedWorkspaceCanonicalCatalogue({...f.workspace},options(f)),{name:'UnpreparableInputError'});
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));try{assert.equal(readOwnedCanonicalCatalogue({...catalogue},f.scope),null);await assert.rejects(prepareOwnedCanonicalViewport({...catalogue},{...options(f),min:0,max:10}),{name:'UnpreparableInputError'});}finally{catalogue.release();}
}));

test('native metadata deeper than wire64 is retained through the complete catalogue',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));try{assert.deepEqual(catalogue.models,expected(f));let value=catalogue.models[0].deep;for(let n=0;n<100;n++)value=value.next;assert.equal(value.retained,'original');}finally{catalogue.release();}
},{count:2,configure(track){let value={retained:'original'};for(let n=0;n<100;n++)value={next:value};track.features[0].deep=value;}}));

test('retiring the source during canonical census publishes no partial catalogue',()=>fixture(async f=>{
 let retired=false;await assert.rejects(prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),workQuantum:1,schedule:async({phase})=>{if(phase==='canonical-list-census'&&!retired){retired=true;f.owner.forgetCurrent();}}}),{name:'AbortError'});assert.equal(retired,true);assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2}));

test('retired catalogue loses authority immediately while its captured viewport retains original physical sources until release',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),view=await prepareOwnedCanonicalViewport(catalogue,{...options(f),min:0,max:10});
 catalogue.release();f.owner.forgetCurrent();assert.equal(view.isCurrent(),false);assert.equal(catalogue.retirementSignal.aborted,true);assert.ok(f.governor.diagnostics().used.retainedBytes>0);view.release();assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2}));

test('catalogue retirement aborts a queued child even when its caller and captured physical alias remain live',()=>fixture(async f=>{
 const before=f.governor.diagnostics().used,catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),descriptor=readOwnedCanonicalCatalogue(catalogue,f.scope),held=await descriptor.acquire();let blocker,pending,settled=false;
 try{const status=f.scope.ledger.diagnostics(),retainedBytes=status.capacity.retainedBytes-f.policy.evidence.structureReserve.retainedBytes-status.used.retainedBytes;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes}});await blocker.ready;const caller=new AbortController();pending=descriptor.acquire({signal:caller.signal});const rejected=assert.rejects(pending,{name:'AbortError'}).then(()=>{settled=true;});for(let index=0;index<40;index++)await Promise.resolve();assert.equal(f.scope.ledger.diagnostics().waiting,1);catalogue.release();for(let index=0;index<40;index++)await Promise.resolve();assert.equal(caller.signal.aborted,false);assert.equal(held.retirementSignal.aborted,true);assert.equal(settled,true,'queued consumer must not await unrelated capacity after original catalogue retirement');await rejected;assert.equal(f.scope.ledger.diagnostics().waiting,0);}
 finally{catalogue.release();blocker?.release();blocker?.finish();await pending?.catch(()=>{});held.release();}assert.deepEqual(f.governor.diagnostics().used,before);
},{count:2}));

test('full-catalogue tail model keeps complete original parts independently of viewport',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));let view,parts;
 try{view=await prepareOwnedCanonicalViewport(catalogue,{...options(f),min:0,max:10});const model=catalogue.models.at(-1);assert.equal(view.models.includes(model),false);
  parts=await prepareOwnedCanonicalTranscriptParts(catalogue,model,options(f));assert.deepEqual(parts.parts,transcriptContextParts(model));assert.deepEqual(parts.segments,transcriptDisplaySegments(model));assert.ok(parts.counts.partUpperBound>=parts.parts.length);assert.equal(parts.isCurrent(),true);
  await assert.rejects(prepareOwnedCanonicalTranscriptParts(catalogue,{...model},options(f)),{name:'UnpreparableInputError'});
  catalogue.release();f.owner.forgetCurrent();assert.equal(parts.isCurrent(),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
 }finally{parts?.release();view?.release();catalogue.release();}assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2}));

test('full parts retain every exon in a multi-exon model',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));let parts,geometry;
 try{const model=catalogue.models[0];parts=await prepareOwnedCanonicalTranscriptParts(catalogue,model,options(f));assert.deepEqual(parts.parts,transcriptContextParts(model));assert.deepEqual(parts.segments,transcriptDisplaySegments(model));assert.ok(parts.parts.length>=129);assert.ok(parts.counts.partUpperBound>=parts.parts.length);
  geometry=await prepareOwnedCanonicalTranscriptGeometry(parts,{...options(f),min:0,max:512,includeGeneExonCounts:true});assert.equal(geometry.parts.length,parts.parts.length);assert.ok(geometry.geometryParts.length>=129);assert.equal(geometry.visibleExons,128);assert.equal(geometry.parts[0],parts.parts[0]);await assert.rejects(prepareOwnedCanonicalTranscriptGeometry({...parts},{...options(f),min:0,max:512}),{name:'UnpreparableInputError'});
  parts.release();assert.equal(geometry.isCurrent(),false);catalogue.release();f.owner.forgetCurrent();assert.ok(f.governor.diagnostics().used.retainedBytes>0);
 }
 finally{geometry?.release();parts?.release();catalogue.release();}assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:1,configure(track){const feature=track.features[0];feature.end=512;Object.assign(feature.details,{txEnd:512,cdsEnd:512,exonStarts:Array.from({length:129},(_,n)=>n*3).join(','),exonEnds:Array.from({length:129},(_,n)=>n*3+2).join(',')});}}));

test('retirement during full parts census publishes no partial parts and refunds its own allocations',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));let retired=false;
 try{await assert.rejects(prepareOwnedCanonicalTranscriptParts(catalogue,catalogue.models[0],{...options(f),workQuantum:1,schedule:async({phase})=>{if(phase==='parts-list-count'&&!retired){retired=true;f.owner.forgetCurrent();}}}),{name:'AbortError'});assert.equal(retired,true);}
 finally{catalogue.release();}assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:1}));

test('funded presentation counts every visible original model and exposes separate full tail inspection',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));let presentation,tail;const progress=[];
 try{presentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:512,onProgress:value=>progress.push(value)});assert.equal(presentation.models.length,13);assert.equal(presentation.displayed.length,6);assert.equal(presentation.counts.parts,catalogue.models.reduce((total,model)=>total+transcriptContextParts(model).length,0));assert.equal(presentation.counts.geometryParts,presentation.displayed.reduce((total,model)=>total+Math.min(128,transcriptContextParts(model).length),0));assert.ok(progress.some(value=>value.counts===null&&value.sectionFor(value.displayed[0]).status==='ready'));
  const section=presentation.sectionFor(presentation.displayed[0]);assert.equal(presentation.currentPart(section.parts[0]),section.parts[0]);
  tail=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:10,selected:catalogue.models.at(-1)});const inspection=tail.fullPartsFor(catalogue.models.at(-1));assert.equal(tail.models.length,1);assert.equal(inspection.status,'ready');assert.deepEqual(inspection.parts,transcriptContextParts(catalogue.models.at(-1)));assert.equal(tail.currentPart(inspection.parts[0]),inspection.parts[0]);
  presentation.release();assert.equal(progress[0].isCurrent(),false);assert.equal(presentation.currentPart(section.parts[0]),null);
 }finally{tail?.release();presentation?.release();catalogue.release();}
}));

test('native catalogue preserves actual last-value first-position duplicate-track semantics',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));
 try{const tracks=[...new Map(f.workspace.state.tracks.map(track=>[track.id,track])).values()];assert.deepEqual(catalogue.models,transcriptContextModels(projectImportedTracks(tracks,f.workspace.state),{min:-1e9,max:1e9,overlays:f.workspace.state.overlays}));assert.equal(catalogue.models.length,1);assert.equal(catalogue.models[0].id,'replacement');}
 finally{catalogue.release();}
},{count:1,tracks([track]){return [track,{...track,id:'suppressed',features:[gene(4)],overflow:[]},{...track,features:[{...gene(3),id:'replacement'}],overflow:[]},{id:'suppressed',kind:'custom',features:[]}];}}));

test('actual automatic non-gene replacement suppresses the original native gene ID in the funded plan',()=>fixture(async f=>{
 const state=f.workspace.state,source={domain:'project',sequence:state.sequence,start:state.start,genome:state.genome,chrom:state.chrom},projected=projectEvidenceData({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:f.workspace.id,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},{owner:f.workspace.id,source,motifs:{hits:[]}}),catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),projectionTracks:projected.tracks});
 try{assert.deepEqual(catalogue.models,transcriptContextModels(projected.tracks,{min:-1e9,max:1e9,overlays:state.overlays}));assert.equal(catalogue.models.length,0);}
 finally{catalogue.release();}
 await assert.rejects(prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),projectionTracks:[{id:'unowned-gene-origin',kind:'genes'}]}),{name:'UnpreparableInputError'});
},{count:1,configure(track){track.id='automatic-motifs';}}));

test('actual native overview composition preserves replacement and additional gene-view occurrences independently',()=>fixture(async f=>{
 const originalFetch=globalThis.fetch,original={genome:'hg38',chrom:'chr11',size:1000,genes:[{...gene(10),details:{...gene(10).details,genome:'hg38',chrom:'chr11'}},{...gene(11),geometry:'summary',details:{...gene(11).details,genome:'hg38',chrom:'chr11'}}],track:{id:'overview-source',source:'SIMULATED overview annotation',label:'Original overview'},sourceVersion:'overview/v1'},text=JSON.stringify(original);let source;
 try{globalThis.fetch=async()=>new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});source=await loadOwnedChromosomeOverview({scope:f.scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:8});const overview=source.overview;
  for(const [replaceGenes,appendGenes]of [[false,true],[true,false],[true,true]]){const projected=projectOverviewTracks(f.workspace.state,{wideTrackView:replaceGenes,matchingOverview:overview,state:f.workspace.state}),expected=transcriptContextModels(projected.tracks,{min:-1e9,max:1e9,overlays:f.workspace.state.overlays,overview:appendGenes?overview:null}),catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),projectionTracks:projected.tracks,overviewSource:{overview,scope:f.scope,replaceGenes,appendGenes,isCurrent:source.isCurrent}});
   try{assert.deepEqual(catalogue.models,expected);assert.equal(catalogue.counts.sourceRows,replaceGenes?(appendGenes?3:1):5);if(replaceGenes&&appendGenes){assert.equal(catalogue.models.length,3);assert.ok(catalogue.models.some(model=>model.transcriptSource.track==='overview-source'));assert.ok(catalogue.models.some(model=>model.transcriptSource.track==='chromosome-genes'));}}
   finally{catalogue.release();}
  }
  await assert.rejects(prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),overviewSource:{overview:{...overview},scope:f.scope,appendGenes:true,isCurrent:()=>true}}),{name:'UnpreparableInputError'});
 }finally{source?.retire();globalThis.fetch=originalFetch;}
},{count:2,genome:'hg38',chrom:'chr11',configure(track){for(const feature of [...track.features,...track.overflow])Object.assign(feature.details,{genome:'hg38',chrom:'chr11'});}}));

test('full part constructor waits for original derived capacity and cancellation releases only its own reservations',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),before=f.governor.diagnostics().used,caller=new AbortController(),phases=[];let blocker;
 const pending=prepareOwnedCanonicalTranscriptParts(catalogue,catalogue.models[0],{...options(f),workQuantum:1,signal:caller.signal,schedule:async({phase})=>{phases.push(phase);if(phase==='parts-exon-count'&&!blocker){const status=f.scope.ledger.diagnostics(),retainedBytes=status.capacity.retainedBytes-f.policy.evidence.structureReserve.retainedBytes-status.used.retainedBytes;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes}});await blocker.ready;}}}),rejected=assert.rejects(pending,{name:'AbortError'});
 try{for(let n=0;n<3000&&f.scope.ledger.diagnostics().waiting===0;n++)await Promise.resolve();assert.ok(blocker);assert.ok(f.scope.ledger.diagnostics().waiting>0);assert.equal(phases.includes('parts-constructor-admitted'),false);caller.abort();await rejected;}
 finally{caller.abort();await pending.catch(()=>{});blocker?.release();blocker?.finish();}assert.deepEqual(f.governor.diagnostics().used,before);catalogue.release();
},{count:1}));

test('committed native hook preserves full source across pan and retires every captured demand on replacement',()=>fixture(async f=>{
 const baseline=f.governor.diagnostics().used;
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null};let value;
 function Probe(props){value=useOwnedWorkspaceCanonical(props);return null;}
 const render=async patch=>act(async()=>root.render(React.createElement(Probe,{workspace:f.workspace,publicationOwner,min:0,max:10,scheduler,workQuantum:8,...patch})));
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(value.status,'ready');const catalogue=value.catalogue,models=value.sourceModels,old=value,model=models.at(-1);let parts;
  let geometry;await act(async()=>{parts=await value.prepareParts(model);geometry=await value.prepareGeometry(parts);});assert.deepEqual(parts.parts,transcriptContextParts(model));assert.equal(geometry.isCurrent(),true);
  await render({min:32,max:42});assert.equal(value.status,'ready');assert.equal(value.catalogue,catalogue);assert.equal(value.sourceModels,models);assert.equal(old.isCurrent(),false);assert.equal(parts.isCurrent(),true,'pan does not retire complete source parts');assert.equal(geometry.isCurrent(),false,'pan retires separately owned geometry');geometry.release();
  await render({enabled:false});assert.equal(value.status,'unavailable');assert.equal(value.sourceAdmitted,false);assert.equal(catalogue.isCurrent(),false);assert.equal(parts.isCurrent(),false);assert.deepEqual(f.governor.diagnostics().used,baseline,'disabling the real source retires all child authority and refunds its own allocations');
  await render({});assert.equal(value.status,'ready');const replacement=value.catalogue;assert.notEqual(replacement,catalogue);assert.equal(catalogue.isCurrent(),false);assert.equal(parts.isCurrent(),false);assert.equal(value.isCurrent(),true);
  await render({workspace:{...f.workspace}});assert.equal(value.status,'unavailable');assert.equal(parts.isCurrent(),false);await assert.rejects(old.prepareParts(model),{name:'AbortError'});assert.equal(replacement.isCurrent(),false);assert.deepEqual(f.governor.diagnostics().used,baseline);parts.release();
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2}));

test('actual composed UI hooks publish original prepared Inspector parts and deny retired viewport callbacks',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null};let canonical,prepared;
 function Probe(props){canonical=useOwnedWorkspaceCanonical({...props,publicationOwner,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,selected:props.selected,geneView:props.geneView});return null;}
 const render=async patch=>act(async()=>root.render(React.createElement(Probe,{workspace:f.workspace,min:0,max:10,...patch})));
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(prepared.status,'ready');assert.equal(prepared.counts.models,1);const selected=canonical.sourceModels.at(-1);await render({selected});const tail=prepared.fullPartsFor(selected),old=prepared;assert.equal(tail.status,'ready');assert.deepEqual(tail.parts,transcriptContextParts(selected));assert.equal(prepared.currentPart(tail.parts[0]),tail.parts[0]);
  await render({selected,min:32,max:42,geneView:true});assert.equal(prepared.status,'ready');assert.equal(prepared.displayed.length,1);assert.equal(old.isCurrent(),false);assert.equal(old.currentPart(tail.parts[0]),null);assert.equal(prepared.fullPartsFor(selected).status,'ready');
  await render({workspace:{...f.workspace}});assert.equal(prepared.status,'unavailable');assert.equal(prepared.currentPart(tail.parts[0]),null);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2}));

test('actual native saved custom document enters the actual App funded route and exposes complete tail Inspector parts',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),state=browsingState(f.workspace.state),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}},trackData=projectEvidenceData({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:f.workspace.id,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},null);let value;
 const bindings={useMemo,useOwnedWorkspaceCanonical,useOwnedTranscriptPresentation,historyIndex:null,draftPending:false,state,stream:null,evidence:{contextTracks:[],contextResolution:'ready'},referenceCatalog:{status:'ready'},work:f.workspace,publicationOwner,sceneLevel:'sequence',matchingOverview:null,overviewPublicationScope:null,wideTrackView:false,referenceAuthority:{isCurrent:()=>true},referenceIntent:{isCurrent:()=>true},trackData,automaticResult:null,sceneState:{analyses:[]},transcriptContextModels(){throw Error('Actual admitted App route must not construct the legacy catalogue.');}};
 const run=new Function(...Object.keys(bindings),'shownView','selected',actualAppBody);
 function Probe({selected,center=2}){value=run(...Object.values(bindings),{center,span:8,geneView:false},selected);return null;}
 const render=async props=>act(async()=>root.render(React.createElement(Probe,props)));
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(value.fundedTranscriptOrigin,true);assert.equal(value.transcriptPreparation.status,'ready');const catalogue=value.canonicalTranscripts.catalogue,selected=value.canonicalTranscripts.sourceModels.at(-1);await render({selected});const full=value.transcriptPreparation.fullPartsFor(selected);assert.equal(full.status,'ready');assert.deepEqual(full.parts,transcriptContextParts(selected));assert.equal(value.transcriptPreparation.currentPart({...full.parts[0]}),full.parts[0]);await render({selected,center:34});assert.equal(value.canonicalTranscripts.catalogue,catalogue);assert.equal(value.transcriptPreparation.status,'ready');}
 finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2}));

test('actual publicationScope overview hook keeps ready source current and retires queued owners without legacy requests',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,originalFetch=globalThis.fetch,before=f.governor.diagnostics().used;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),request=()=>{throw Error('Owned scope must not fall back to the legacy request.');};let value,alias,fetches=0;
 function Probe(props){value=useChromosomeOverview({genome:'hg38',chrom:'chr11',size:1000,enabled:true,ownerKey:'A',publicationScope:f.scope,request,...props});return null;}
 const render=async props=>act(async()=>root.render(React.createElement(Probe,props)));
 try{globalThis.fetch=async()=>{fetches++;const text=JSON.stringify({genome:'hg38',chrom:'chr11',size:1000,genes:[{id:'overview',start:10,end:20}],track:{id:'overview-source'},sourceVersion:'test/v1'});return new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(value.status,'ready');const first=value.overview,descriptor=readOwnedChromosomeOverview(first,f.scope);assert.ok(descriptor);alias=await descriptor.acquire();assert.equal(alias.isCurrent(),true,'status ready must not revoke original producer');await render({ownerKey:'B',publicationScope:null});assert.equal(value.status,'pending');assert.equal(fetches,1);assert.equal(alias.isCurrent(),false);assert.equal(alias.retirementSignal.aborted,true);alias.release();alias=null;await render({ownerKey:'B'});assert.equal(value.status,'ready');assert.notEqual(value.overview,first);assert.equal(fetches,2);}
 finally{alias?.release();await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}assert.deepEqual(f.governor.diagnostics().used,before);
},{count:1}));

test('actual enabled noncustom source ignores retry callback wrapper churn but retires on a real native source change',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,originalFetch=globalThis.fetch;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),tracks=[],contextTracks=[],analyses=[],authority={isCurrent:()=>true},intent={isCurrent:()=>true},reader=createAutomaticProjectionReader(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let value,renders=0,cap;
 function Probe({work=f.workspace,tick=0}){renders++;const state=useMemo(()=>browsingState(work.state),[work]),bindings={useMemo,useOwnedWorkspaceCanonical,useOwnedTranscriptPresentation,state,work,publicationOwner,historyIndex:null,draftPending:false,stream:null,evidence:{contextTracks,tracks,contextSourceTracks:contextTracks,sourceTracks:tracks,hasIntent:false,retry:()=>{}},referenceCatalog:{status:'ready'},sceneLevel:'sequence',chromosomeOverview:null,matchingOverview:null,overviewPublicationScope:f.scope,wideTrackView:false,referenceAuthority:authority,referenceIntent:intent,automaticResult:null,sceneState:{analyses},readAutomaticProjection:reader,selectedPrimerTracks,primerPairSelection:null,automaticPublisher:null,projectOverviewTracks,shownView:{center:16,span:64,geneView:false},selected:null,transcriptContextModels};value=new Function(...Object.keys(bindings),actualCompleteAppBody)(...Object.values(bindings));return null;}
 const render=props=>act(async()=>root.render(React.createElement(Probe,props)));
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(value.fundedTranscriptOrigin,true);assert.equal(value.transcriptPreparation.status,'ready');const old=value.canonicalTranscripts.catalogue,oldModels=value.canonicalTranscripts.sourceModels;assert.ok(renders<40);
  await render({tick:1});assert.equal(value.canonicalTranscripts.catalogue,old);assert.equal(value.transcriptPreparation.status,'ready');
  const raw=structuredClone(f.workspace);raw.revision++;raw.state.tracks[0].features[0].name='Actual changed native annotation';const text=JSON.stringify(raw);globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(token.commit(),true);f.owner.finishRead(cap);cap=null;assert.equal(old.isCurrent(),false);await render({work:next,tick:2});assert.equal(value.transcriptPreparation.status,'ready');assert.notEqual(value.canonicalTranscripts.catalogue,old);assert.notEqual(value.canonicalTranscripts.sourceModels,oldModels);assert.equal(value.canonicalTranscripts.sourceModels[0].name,raw.state.tracks[0].features[0].name);
 }finally{if(cap)f.owner.finishRead(cap);await act(async()=>root.unmount());f.owner.forgetCurrent();globalThis.fetch=originalFetch;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2,genome:'hg38',chrom:'chr11',configure(track){for(const feature of [...track.features,...track.overflow])Object.assign(feature.details,{genome:'hg38',chrom:'chr11'});}}));


// An actual native decode/accept replaces every decoded object. This is not a
// caller clone adoption or string-equality source certificate.
test('genuine native neutral VIEW replacement retains the funded scientific catalogue without a pending display gap',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));let cap;const originalFetch=globalThis.fetch;
 try{
  const event={id:'camera-view',type:'view',userId:'u',revision:2,payload:{center:16,span:64,camera:null}};
  const raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
  const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  assert.notEqual(next.state.tracks,f.workspace.state.tracks,'native full transport creates genuinely new decoded members');
  assert.equal(catalogue.isCurrent(),true,'a proven neutral native tail must not erase the unchanged scientific presentation');
  assert.ok(readOwnedCanonicalCatalogue(catalogue,f.scope));
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();}
},{count:2,withHistory:true}));

test('scientific continuation rejects a gene event and unowned replacement; actor retirement keeps only physical captured backing',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),descriptor=readOwnedCanonicalCatalogue(catalogue,f.scope),held=await descriptor.acquire();const originalFetch=globalThis.fetch;let cap;
 try{
  const event={id:'gene-track',type:'track',userId:'u',revision:2,payload:{...f.workspace.state.tracks[0],features:[{...f.workspace.state.tracks[0].features[0],name:'Changed gene'}]}};
  const raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  assert.equal(catalogue.isCurrent(),false);assert.equal(held.isCurrent(),false);assert.equal(held.retirementSignal.aborted,true);assert.equal(readOwnedCanonicalCatalogue({...catalogue},f.scope),null);
  assert.ok(f.governor.diagnostics().used.retainedBytes>0);catalogue.release();f.owner.retire();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'captured scientific alias remains physically funded after actor retirement');
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();held.release();}
 assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2,withHistory:true}));

for(const changed of ['load','edit'])test('complete genuine native scientific prefix refuses same-ID altered '+changed+' payload',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),originalFetch=globalThis.fetch;let cap;
 try{const raw=structuredClone(f.workspace),recorded=raw.events.find(event=>event.type===changed);recorded.payload={...recorded.payload,unknownScientificMetadata:{retained:'changed without a new event identity'}};
  const event={id:'neutral-after-tamper',type:'view',userId:'u',revision:raw.revision+1,payload:{center:16,span:64}};raw.events.push(event);raw.revision++;raw.state=applyAction(raw.state,event);
  const text=JSON.stringify(raw);cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  assert.equal(catalogue.isCurrent(),false,'same event IDs cannot conceal changed original scientific payload or unknown metadata');
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();}
},{count:2,withHistory:true,edit:changed==='edit'}));

test('actual mounted metadata replacement never drops ready transcript geometry while validating a renewed native plan',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,originalFetch=globalThis.fetch;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let canonical,prepared,cap;const observations=[];
 function Probe({workspace}){const context=useMemo(()=>({sourceData:workspace.state,state:workspace.state,workspaceId:workspace.id,historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false}),[workspace]),projection=useMemo(()=>projectEvidenceData(context,null),[context]);canonical=useOwnedWorkspaceCanonical({workspace,publicationOwner,projectionTracks:projection.tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});observations.push(prepared.status);return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{workspace:f.workspace})));assert.equal(prepared.status,'ready');const originalCatalogue=canonical.catalogue,originalPrepared=prepared;observations.length=0;
  const event={id:'camera-view',type:'view',userId:'u',revision:2,payload:{center:16,span:64,camera:null}},raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  await act(async()=>root.render(React.createElement(Probe,{workspace:next})));assert.deepEqual(observations.filter(status=>status!=='ready'),[],'no commit may erase valid gene geometry during source-neutral plan validation');assert.equal(canonical.catalogue,originalCatalogue);assert.equal(prepared,originalPrepared);assert.equal(prepared.isCurrent(),true);
 }finally{if(cap)f.owner.finishRead(cap);await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true}));

test('six genuine non-gene TRACK replacements preserve exact scientific lineage and mounted prepared geometry',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,originalFetch=globalThis.fetch;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let canonical,prepared,cap,workspace=f.workspace;const observations=[];
 function Probe({workspace}){const context=useMemo(()=>({sourceData:workspace.state,state:workspace.state,workspaceId:workspace.id,historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false}),[workspace]),projection=useMemo(()=>projectEvidenceData(context,null),[context]);canonical=useOwnedWorkspaceCanonical({workspace,publicationOwner,projectionTracks:projection.tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});observations.push(prepared.status);return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{workspace})));assert.equal(prepared.status,'ready');const originalCatalogue=canonical.catalogue,originalPrepared=prepared;observations.length=0;
  for(let index=0;index<6;index++){const event={id:'late-'+index,type:'track',userId:'u',revision:workspace.revision+1,payload:{id:'late-'+index,kind:'custom',pinned:true,features:[]}},raw={...workspace,state:applyAction(workspace.state,event),revision:event.revision,events:[...workspace.events,event]},text=JSON.stringify(raw);
   cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;workspace=next;await act(async()=>root.render(React.createElement(Probe,{workspace})));}
  assert.deepEqual(observations.filter(status=>status!=='ready'),[]);assert.equal(canonical.catalogue,originalCatalogue);assert.equal(prepared,originalPrepared);assert.equal(prepared.isCurrent(),true);
 }finally{if(cap)f.owner.finishRead(cap);await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true,tracks:tracks=>[...tracks,...Array.from({length:6},(_,index)=>({id:'late-'+index,kind:'custom',features:[]}))]}));

test('genuine neutral native replacement during original import preparation keeps exact privately held gene membership',()=>fixture(async f=>{
 const originalFetch=globalThis.fetch;let cap,changed=false;
 try{const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),workQuantum:1,schedule:async({phase})=>{if(phase!=='canonical-source-track'||changed)return;changed=true;
  const event={id:'mid-preparation-view',type:'view',userId:'u',revision:2,payload:{center:16,span:64}},raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
 }});try{assert.equal(changed,true);assert.equal(catalogue.isCurrent(),true);assert.deepEqual(catalogue.models,expected(f));}finally{catalogue.release();}
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;}
},{count:2,withHistory:true}));

test('mounted native plan changes still replace catalogue instead of being ignored by source continuity',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let canonical,prepared;const none=[];
 function Probe({tracks}){canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,projectionTracks:tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{tracks:f.workspace.state.tracks})));assert.equal(prepared.status,'ready');const old=canonical.catalogue;
  await act(async()=>root.render(React.createElement(Probe,{tracks:none})));assert.equal(prepared.status,'ready');assert.equal(prepared.displayed.length,0);assert.equal(canonical.sourceModels.length,0);assert.notEqual(canonical.catalogue,old);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true}));

test('automatic non-gene collision changes authentic original plan and cannot keep old suppressed gene current',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let canonical,prepared,finalTracks;const statuses=[];
 function Probe({automatic}){const context=useMemo(()=>({sourceData:f.workspace.state,state:f.workspace.state,workspaceId:f.workspace.id,historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false}),[]),projection=useMemo(()=>projectEvidenceData(context,automatic),[context,automatic]);finalTracks=projection.tracks;canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,projectionTracks:projection.tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});statuses.push(prepared.status);return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{automatic:null})));assert.equal(prepared.displayed.length,1);const old=canonical.catalogue;statuses.length=0;
  const state=f.workspace.state,automatic={owner:'A',source:{domain:'project',sequence:state.sequence,start:state.start,genome:state.genome,chrom:state.chrom},motifs:{hits:[]}};await act(async()=>root.render(React.createElement(Probe,{automatic})));
  assert.equal(f.workspace.state.tracks[0].id,'automatic-motifs','collision is the source TRACK Map key');assert.equal(finalTracks.some(track=>track.kind==='genes'),false,'actual original producer suppresses the colliding gene track');assert.ok(statuses.includes('pending'),'unvalidated changed plan must hide previous geometry immediately');assert.equal(old.isCurrent(),false);assert.notEqual(canonical.catalogue,old);assert.equal(prepared.displayed.length,0);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true,configure(track){track.id='automatic-motifs';}}));

test('actual A to B plan commit releases A funding after old demands clean up without a third change',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root=createRoot({width:20,height:20});const scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}},none=[];let canonical,prepared;
 function Probe({tracks}){canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,projectionTracks:tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});return null;}
 const configure=()=>root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 try{await configure();await act(async()=>root.render(React.createElement(Probe,{tracks:f.workspace.state.tracks})));assert.equal(prepared.status,'ready');const old=canonical.catalogue;
  await act(async()=>root.render(React.createElement(Probe,{tracks:none})));assert.equal(prepared.status,'ready');assert.equal(old.isCurrent(),false);const afterB=f.governor.diagnostics().used;
  await act(async()=>root.unmount());root=createRoot({width:20,height:20});await configure();await act(async()=>root.render(React.createElement(Probe,{tracks:none})));assert.equal(prepared.status,'ready');assert.deepEqual(f.governor.diagnostics().used,afterB,'B alone has exactly the same funding as A?B; no old A pin waits for C');
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true}));

for(const mutation of ['edit','gene-overlay','gene-id-collision'])test('scientific continuation hides immediately for actual native '+mutation,()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),originalFetch=globalThis.fetch;let cap;
 try{const event={id:'changed-'+mutation,userId:'u',revision:2,...(mutation==='edit'?{type:'edit',payload:{start:0,end:1,sequence:'T'}}:mutation==='gene-overlay'?{type:'overlay',payload:{key:'test-genes',enabled:false}}:{type:'track',payload:{id:'test-genes',kind:'custom',features:[]}})},raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;assert.equal(catalogue.isCurrent(),false);assert.equal(catalogue.retirementSignal.aborted,true);
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();}
},{count:2,withHistory:true}));

test('actor retirement revokes a continued scientific source while captured child backing waits its own release',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),held=await readOwnedCanonicalCatalogue(catalogue,f.scope).acquire();f.owner.retire();assert.equal(catalogue.isCurrent(),false);assert.equal(held.isCurrent(),false);catalogue.release();assert.ok(f.governor.diagnostics().used.retainedBytes>0);held.release();assert.deepEqual(f.governor.diagnostics().used,zero);
},{count:2,withHistory:true}));

let prefixRetirementOwner;
test('retiring native parent during admitted full-prefix verification cancels its own work and refunds after cleanup',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),originalFetch=globalThis.fetch;let cap;
 try{const event={id:'queued-view',type:'view',userId:'u',revision:2,payload:{center:16,span:64}},raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
  await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}),{name:'AbortError'});assert.equal(catalogue.isCurrent(),false);assert.equal(f.scope.ledger.diagnostics().waiting,0);f.owner.finishRead(cap);cap=null;catalogue.release();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();}
},{count:2,withHistory:true,nativeQuantum:1,onOwner(owner){prefixRetirementOwner=owner;},nativeSchedule:async receipt=>{if(receipt?.phase==='native-transcript-prefix')prefixRetirementOwner.forgetCurrent();}}));

test('authentic PRIVATE canonical working import builds gene catalogue without promoting a native certificate',()=>fixture(async f=>{
 const originalFetch=globalThis.fetch;let cap,catalogue;
 try{const request={revision:1,format:'bed',text:'seq\t1\t2'},event={id:'private-import',type:'batch',userId:'u',revision:2,payload:{actions:[]}},body={...f.workspace,revision:2,events:[...f.workspace.events,event]},text=JSON.stringify({workspace:body});
  cap=await f.owner.beginDocumentTrackImport({sourceId:'A',revision:1,source:f.workspace,request,isCurrent:()=>true,canPublish:()=>false});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const ack=await api('/workspaces/A/import-tracks',request,{workspacePublication:cap}),accept=f.owner.prepareCanonicalAccept(ack.workspace);f.workRef.current=ack.workspace;assert.equal(accept.commit(),true);f.owner.finishRead(cap);cap=null;
  assert.equal(readOwnedWorkspacePublication(ack.workspace,f.scope),null);catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(ack.workspace,options(f));assert.equal(catalogue.isCurrent(),true);assert.deepEqual(catalogue.models,expected(f));assert.equal(readOwnedWorkspacePublication(ack.workspace,f.scope),null);
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue?.release();}
},{count:2,withHistory:true}));

for(const boundary of ['same-ID raw body','generation ABA'])test('continued scientific purpose rejects '+boundary+' without borrowing historical permission',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),held=await readOwnedCanonicalCatalogue(catalogue,f.scope).acquire();
 try{if(boundary==='same-ID raw body')f.workRef.current={...f.workspace};else f.loadRef.current++;assert.equal(held.isCurrent(),false);assert.equal(catalogue.isCurrent(),false);
  if(boundary==='same-ID raw body')f.workRef.current=f.workspace;else f.loadRef.current--;assert.equal(held.isCurrent(),false);assert.equal(catalogue.isCurrent(),false,'a retired purpose cannot borrow restored fields after ABA');
 }finally{catalogue.release();held.release();}
},{count:2,withHistory:true}));

for(const change of ['exact','unknown-state','gene'])test('same-revision full native refresh '+change+' uses exact whole-state proof',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),originalFetch=globalThis.fetch;let cap;
 try{const raw=structuredClone(f.workspace);if(change==='unknown-state')raw.state.unknownNativeMetadata={full:['changed',null]};if(change==='gene')raw.state.tracks[0].features[0].details.unknownGeneMetadata={retained:'changed'};const text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  assert.notEqual(next.state,f.workspace.state);assert.equal(catalogue.isCurrent(),change==='exact','equal revision/event IDs alone cannot carry scientific permission');
 }finally{if(cap)f.owner.finishRead(cap);globalThis.fetch=originalFetch;catalogue.release();}
},{count:2,withHistory:true}));

test('actual numeric pan keeps admitted gene source spans across eight 40ms windows without interactive old parts',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null};let prepared,old;const observations=[];
 function Probe({min,max}){const canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min,max,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});const spans=transcriptHooks.useCanonicalTranscriptSpanScene?.(prepared);const snapshot=prepared,model=canonical.sourceModels[0];useLayoutEffect(()=>{observations.push({status:snapshot.status,spans:(spans===undefined?snapshot.displayed:spans??[]).length,current:old?.currentModel(model)!=null});});return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{min:0,max:10})));assert.equal(prepared.status,'ready');old=prepared;observations.length=0;
  for(let step=1;step<=8;step++){await act(async()=>root.render(React.createElement(Probe,{min:step,max:10+step})));await new Promise(resolve=>setTimeout(resolve,40));}
  assert.ok(observations.some(value=>value.status==='pending'));assert.equal(observations.every(value=>value.spans===1),true,'genuine source-owned marker must not unmount between numeric pan windows');assert.equal(observations.filter(value=>value.status==='pending').every(value=>!value.current),true,'old window detail/count/inspection authority never carries with source spans');
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));

const spanRootOptions={gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1};
test('actual independent Canvas span ACK keeps physical native and derived parents through actor and governor disposal',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const app=createRoot({width:20,height:20}),scene=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null};let prepared,count;
 function App(){const canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});return null;}
 function Scene({value}){const models=transcriptHooks.useCanonicalTranscriptSpanScene(value);count=models?.length??0;return null;}
 try{await app.configure(spanRootOptions);await scene.configure(spanRootOptions);await act(async()=>app.render(React.createElement(App)));assert.ok(prepared.spanCapsule);await act(async()=>scene.render(React.createElement(Scene,{value:prepared})));assert.equal(count,1);const token=prepared.spanCapsule;
  await act(async()=>app.unmount());prepared=null;f.owner.retire();f.governor.dispose();assert.equal(spanOwners.canonicalSpanCurrent(token),false);assert.ok(f.governor.diagnostics().used.retainedBytes>0,'source/span backing must survive producer and aggregate disposal while Canvas retains raw aliases');
  await act(async()=>scene.unmount());assert.deepEqual(f.governor.diagnostics().used,zero,'only actual Canvas cleanup releases the last physical native/model/span parents');
 }finally{await act(async()=>app.unmount());await act(async()=>scene.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));

test('span scope ABA retires synchronously and actor abort hides current and late DOM gates without a frame',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),presentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:10,geneView:true}),scopeA={},scopeB={},borrow=spanOwners.takeCanonicalSpanCapsule(presentation.spanCapsule,null,scopeA),root=()=>{};let cleanup;
 try{assert.ok(borrow);assert.equal(spanOwners.canonicalSpanRecords(borrow.value,root).length,1);spanOwners.setCanonicalSpanScope(borrow.presenter,scopeB);spanOwners.setCanonicalSpanScope(borrow.presenter,scopeA);assert.equal(spanOwners.canonicalSpanCurrent(borrow.value),false,'A?B?A cannot revive a capsule even without an intervening currentness poll');
  const fresh=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:10,geneView:true}),next=spanOwners.takeCanonicalSpanCapsule(fresh.spanCapsule,null,{});
  const element=()=>{const attrs=new Map();return{hidden:false,style:{display:'inline'},setAttribute:(key,value)=>attrs.set(key,value),getAttribute:key=>attrs.get(key)??null,removeAttribute:key=>attrs.delete(key)};},node=element(),object={visible:true},gate=spanOwners.canonicalSpanGate(next.value);let invalidations=0;
  const first=bindAutomaticSceneGate(gate,{object,elements:[node],invalidate:()=>invalidations++});f.owner.retire();assert.equal(object.visible,false);assert.equal(node.hidden,true);assert.equal(node.style.display,'none');assert.ok(invalidations>1);const late=element(),second=bindAutomaticSceneGate(gate,{elements:[late]});assert.equal(late.hidden,true,'a late independent Html mount starts hidden after actor abort without useFrame');
  first();second();next.release();spanOwners.closeCanonicalSpanPresenter(next.presenter);fresh.release();
 }finally{cleanup?.();borrow?.release();spanOwners.acknowledgeCanonicalSpanRelease(borrow?.value,root);spanOwners.closeCanonicalSpanPresenter(borrow?.presenter);spanOwners.acknowledgeCanonicalSpanUnmount(borrow?.presenter,root);presentation.release();catalogue.release();}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));

test('admitted source capsule preserves every mapped fragment and full original unknown metadata',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),presentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:10,geneView:true}),scope={},borrow=spanOwners.takeCanonicalSpanCapsule(presentation.spanCapsule,null,scope),root=()=>{};
 try{const sourceModels=spanOwners.canonicalSpanRecords(borrow.value,root);assert.equal(Object.isFrozen(sourceModels),true,'published private source list must not accept caller model injection');assert.throws(()=>sourceModels.push({id:'unqualified'}),TypeError);const model=sourceModels[0],entry=spanOwners.canonicalSpanGeometry(borrow.value,model);assert.equal(entry.segments.length,37);assert.deepEqual(entry.segments.map(segment=>({start:segment.start,end:segment.end})),model.mappedSegments.map(segment=>({start:Number(segment.start),end:Number(segment.end)})));assert.equal(model.mappedSegments[0].unknownOriginal.retained,'WHOLE');assert.equal(model.fullUnknownGraph.values.length,1000);assert.equal(spanOwners.canonicalSpanRecords({...borrow.value},root),null);
 }finally{borrow.release();spanOwners.acknowledgeCanonicalSpanRelease(borrow.value,root);spanOwners.closeCanonicalSpanPresenter(borrow.presenter);presentation.release();catalogue.release();}
},{count:1,withHistory:true,configure(track){track.overflow=[];track.features[0].mappedSegments=Array.from({length:37},(_,index)=>({start:index*2,end:index*2+1,unknownOriginal:{retained:'WHOLE'}}));track.features[0].fullUnknownGraph={values:Array.from({length:1000},(_,index)=>({index,retained:'UNCHANGED'}))};}}));

test('abandoned actual Canvas render keeps capsule parents until real root teardown',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const app=createRoot({width:20,height:20}),scene=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null},suspend=new Promise(()=>{});let prepared,reads=0;
 function App(){const canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});return null;}
 function Abandoned({token}){const root=useThree(state=>state.get),[held]=useState(()=>spanOwners.canonicalSpanRecords(token,root));if(held)reads++;throw suspend;}
 function Surface({value}){transcriptHooks.useCanonicalTranscriptSpanScene(value);return React.createElement(Suspense,{fallback:null},React.createElement(Abandoned,{token:value.spanCapsule}));}
 try{await app.configure(spanRootOptions);await scene.configure(spanRootOptions);await act(async()=>app.render(React.createElement(App)));await act(async()=>scene.render(React.createElement(Surface,{value:prepared})));assert.ok(reads>0);
  await act(async()=>app.unmount());prepared=null;f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'a suspended actual render cannot be acknowledged by producer/actor cleanup');await act(async()=>scene.unmount());assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{await act(async()=>app.unmount());await act(async()=>scene.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));

test('old actual Canvas cleanup cannot acknowledge future published unclaimed span capsule',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const app=createRoot({width:20,height:20}),oldScene=createRoot({width:20,height:20}),nextScene=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null};let prepared,canonical,count;
 function App({selected}){canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true,selected});return null;}function Scene({value}){count=transcriptHooks.useCanonicalTranscriptSpanScene(value)?.length??0;return null;}
 try{await app.configure(spanRootOptions);await oldScene.configure(spanRootOptions);await nextScene.configure(spanRootOptions);await act(async()=>app.render(React.createElement(App)));await act(async()=>oldScene.render(React.createElement(Scene,{value:prepared})));const old=prepared.spanCapsule;
  await act(async()=>app.render(React.createElement(App,{selected:canonical.sourceModels[0]})));const future=prepared.spanCapsule;assert.notEqual(future,old);assert.equal(spanOwners.canonicalSpanCurrent(future),true);await act(async()=>oldScene.unmount());assert.equal(spanOwners.canonicalSpanCurrent(future),true,'cleanup for A cannot refund or retire not-yet-presented B');
  await act(async()=>nextScene.render(React.createElement(Scene,{value:prepared})));assert.equal(count,1);await act(async()=>app.unmount());prepared=null;f.owner.retire();f.governor.dispose();assert.ok(f.governor.diagnostics().used.retainedBytes>0);await act(async()=>nextScene.unmount());assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{await act(async()=>app.unmount());await act(async()=>oldScene.unmount());await act(async()=>nextScene.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));

test('mapped span descriptor grant precedes construction and cancels without releasing unrelated blocker',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),caller=new AbortController(),phases=[];let blocker,pending;
 try{const status=f.scope.ledger.diagnostics(),retainedBytes=status.capacity.retainedBytes-f.policy.evidence.structureReserve.retainedBytes-status.used.retainedBytes-64000;blocker=f.scope.ledger.request({key:f.scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes}});await blocker.ready;const before=f.governor.diagnostics().used;
  pending=prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:0,max:10,geneView:true,signal:caller.signal,schedule:async receipt=>{phases.push(receipt.phase);}});const rejected=assert.rejects(pending,{name:'AbortError'});for(let index=0;index<5000&&f.scope.ledger.diagnostics().waiting===0;index++)await Promise.resolve();assert.equal(f.scope.ledger.diagnostics().waiting,1);assert.equal(phases.includes('source-span-descriptor'),false);caller.abort();await rejected;assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(blocker.snapshot().status,'admitted');
 }finally{caller.abort();await pending?.catch(()=>{});blocker?.release();blocker?.finish();catalogue.release();}
},{count:1,withHistory:true,configure(track){track.overflow=[];track.features[0].mappedSegments=Array.from({length:1000},(_,index)=>({start:index*2,end:index*2+1}));}}));

test('ordinary base view keeps genuine source spans while a same-source viewport presentation is held',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null},pending=[];let hold=false,canonical,prepared,old,catalogue;const observations=[];
 const scheduler=()=>hold?new Promise(resolve=>pending.push(resolve)):Promise.resolve();
 function Probe({min,max,enabled=true}){canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min,max,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:false,enabled});const sourceSpans=transcriptHooks.useCanonicalTranscriptSpanScene(prepared),snapshot=prepared;useLayoutEffect(()=>{observations.push({status:snapshot.status,spanCount:(sourceSpans===undefined?snapshot.displayed:sourceSpans??[]).length});});return null;}
 try{await root.configure(spanRootOptions);await act(async()=>root.render(React.createElement(Probe,{min:0,max:10})));assert.equal(prepared.status,'ready');assert.equal(prepared.displayed.length,1);old=prepared;catalogue=canonical.catalogue;observations.length=0;
  hold=true;await act(async()=>root.render(React.createElement(Probe,{min:1,max:11})));assert.equal(canonical.catalogue,catalogue);assert.equal(catalogue.isCurrent(),true,'actual full source is unchanged/current');assert.equal(old.isCurrent(),false,'old viewport presentation must remain retired');assert.ok(observations.some(row=>row.status==='pending'));
  assert.ok(observations.every(row=>row.spanCount===1),'current-source gene span must not disappear from ordinary base view while only viewport preparation waits');
  assert.equal(old.sectionFor(old.displayed[0]).status,'pending','source span continuity never revives old clipped parts');
  await act(async()=>root.render(React.createElement(Probe,{min:1,max:11,enabled:false})));assert.equal(prepared.spanCapsule,undefined,'disabled ordinary presentation retires its source-span permission immediately');
 }finally{await act(async()=>root.unmount());hold=false;for(const resolve of pending.splice(0))resolve();await act(async()=>{for(let i=0;i<100;i++)await Promise.resolve();});if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));


test('ordinary structural segments remain source-backed while successor viewport is preparing',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),publicationOwner={readSupport:workspace=>workspace===f.workspace?{scope:f.scope}:null},pending=[],observations=[];
 let held=false,canonical,prepared,model,old,catalogue;
 const scheduler=()=>held?new Promise(resolve=>pending.push(resolve)):Promise.resolve();
 function Probe({min,max}){
  canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,min,max,scheduler,workQuantum:8});
  prepared=useOwnedTranscriptPresentation({canonical,geneView:false});model=canonical.sourceModels[0];
  const snapshot=prepared,visual=model&&(snapshot.structuralPartsFor?.(model)??snapshot.sectionFor(model));
  useLayoutEffect(()=>{observations.push({status:snapshot.status,segments:visual?.geometryParts??[],model:visual?.model});});return null;
 }
 try{
  await root.configure(spanRootOptions);await act(async()=>root.render(React.createElement(Probe,{min:0,max:10})));
  assert.equal(prepared.status,'ready');old=prepared;catalogue=canonical.catalogue;
  const original=prepared.sectionFor(model).geometryParts;assert.ok(original.length>0,'fixture has genuine admitted structural geometry');observations.length=0;
  held=true;await act(async()=>root.render(React.createElement(Probe,{min:1,max:11})));
  assert.equal(canonical.catalogue,catalogue);assert.equal(catalogue.isCurrent(),true);assert.equal(old.isCurrent(),false);
  assert.equal(old.sectionFor(model).status,'pending','old clipped geometry does not regain viewport permission');
  const waiting=observations.filter(row=>row.status==='pending');assert.ok(waiting.length>0,'actual successor preparation passes through pending');
  assert.ok(waiting.every(row=>row.segments.length>0),'same-source structural visual segments must remain during viewport preparation');
 }finally{
  await act(async()=>root.unmount());held=false;for(const resolve of pending.splice(0))resolve();
  await act(async()=>{for(let index=0;index<100;index++)await Promise.resolve();});
  if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;
 }
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));


test('source structural cache eviction preserves independent borrows and retires on actual source release',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f));
 const baseline={...f.governor.diagnostics().used};let source=true;
 const cache=createCanonicalTranscriptSourceParts({catalogue,scope:f.scope,isCurrent:()=>source,schedule:()=>Promise.resolve(),workQuantum:8});
 const loans=[];
 try{
  const first=await cache.acquire(catalogue.models[0],{limit:2});loans.push(first);
  const second=await cache.acquire(catalogue.models[0],{limit:2});loans.push(second);
  assert.equal(first.segments,second.segments,'same exact source model shares its original full structural allocation');
  loans.push(await cache.acquire(catalogue.models[1],{limit:2}));loans.push(await cache.acquire(catalogue.models[2],{limit:2}));
  assert.equal(first.isCurrent(),true,'dropping cache root does not revoke an independent borrowed source');
  assert.ok(first.segments.length>0);second.release();assert.equal(first.isCurrent(),true,'one ACK cannot release another borrow');
  source=false;cache.release();assert.equal(first.isCurrent(),false,'actual source retirement revokes visuals immediately');
  assert.ok(f.governor.diagnostics().used.retainedBytes>baseline.retainedBytes,'captured structural aliases remain paid before consumer ACK');
  for(const loan of loans)loan.release();assert.deepEqual(f.governor.diagnostics().used,baseline,'actual aliases cleared before complete structural refund');
 }finally{cache.release();for(const loan of loans)loan.release();catalogue.release();}
},{count:3,withHistory:true,configure(track){track.overflow=[];}}));


test('structural source cache rejects cloned models and canceled demand without reviving retired work',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),baseline={...f.governor.diagnostics().used},blocked=[];
 let hold=false;const cache=createCanonicalTranscriptSourceParts({catalogue,scope:f.scope,isCurrent:()=>true,schedule:()=>hold?new Promise(resolve=>blocked.push(resolve)):Promise.resolve(),workQuantum:1});
 try{
  await assert.rejects(cache.acquire({...catalogue.models[0]}),{name:'UnpreparableInputError'});
  hold=true;const controller=new AbortController(),pending=cache.acquire(catalogue.models[0],{signal:controller.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});for(let index=0;index<100&&blocked.length===0;index++)await Promise.resolve();
  assert.ok(blocked.length>0,'genuine full structural constructor is held at its original work boundary');controller.abort();await rejected;
  cache.release();hold=false;for(const resolve of blocked.splice(0))resolve();for(let index=0;index<100;index++)await Promise.resolve();
  assert.deepEqual(f.governor.diagnostics().used,baseline);await assert.rejects(cache.acquire(catalogue.models[0]),{name:'AbortError'});
 }finally{cache.release();hold=false;for(const resolve of blocked.splice(0))resolve();catalogue.release();}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));


test('structural source cache shrinks ordinary six slots to gene two even on an exact cache hit',()=>fixture(async f=>{
 const catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,options(f)),cache=createCanonicalTranscriptSourceParts({catalogue,scope:f.scope,isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:8}),loans=[];
 try{
  for(const model of catalogue.models)loans.push(await cache.acquire(model,{limit:6}));
  const requested=await cache.acquire(catalogue.models[5],{limit:2});loans.push(requested);
  assert.equal(requested.segments,loans[5].segments,'requested most-recent model survives cache shrink');
  const other=await cache.acquire(catalogue.models[4],{limit:2});loans.push(other);assert.equal(other.segments,loans[4].segments,'second gene slot remains cached');
  const evicted=await cache.acquire(catalogue.models[0],{limit:2});loans.push(evicted);
  assert.notEqual(evicted.segments,loans[0].segments,'old ordinary slot was actually evicted on the earlier cache hit');
  assert.equal(loans[0].isCurrent(),true,'evicted borrowed allocation still has its own source hold');
 }finally{cache.release();for(const loan of loans)loan.release();catalogue.release();}
},{count:6,withHistory:true,configure(track){track.overflow=[];}}));


test('actual App projection and native VIEW acceptance keep ordinary source spans and structural loans current',()=>fixture(async f=>{
 const {Mounted}=await actualReferenceMolecularCaller();
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,originalFetch=globalThis.fetch;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),reader=createAutomaticProjectionReader(),none=[],authority={isCurrent:()=>true},intent={isCurrent:()=>true},publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};
 let value,cap;const observations=[],scheduler=()=>Promise.resolve();
 function Probe({work=f.workspace,center=5,span=10}){
  const state=useMemo(()=>browsingState(work.state),[work]),bindings={useMemo,useOwnedWorkspaceCanonical:options=>useOwnedWorkspaceCanonical({...options,scheduler,workQuantum:8}),useOwnedTranscriptPresentation,state,work,publicationOwner,historyIndex:null,draftPending:false,stream:null,evidence:{contextTracks:none,tracks:none,hasIntent:false},referenceCatalog:{status:'ready'},sceneLevel:'sequence',chromosomeOverview:null,matchingOverview:null,overviewPublicationScope:f.scope,wideTrackView:false,referenceAuthority:authority,referenceIntent:intent,automaticResult:null,sceneState:{analyses:none},readAutomaticProjection:reader,selectedPrimerTracks,primerPairSelection:null,automaticPublisher:null,projectOverviewTracks,shownView:{center,span,geneView:false},selected:null,transcriptContextModels};
  value=new Function(...Object.keys(bindings),actualCompleteAppBody)(...Object.values(bindings));
  const spans=transcriptHooks.useCanonicalTranscriptSpanScene(value.transcriptPreparation),snapshot=value;
  useLayoutEffect(()=>{const markers=[];const visit=node=>{if(!node||typeof node!=='object')return;if(node.props?.gene&&Number.isFinite(node.props.min)&&Number.isFinite(node.props.max))markers.push(node);for(const child of [node.children??node.props?.children].flat(Infinity))visit(child);};visit(globalThis.__referenceMolecularTree);observations.push({catalogue:snapshot.canonicalTranscripts.catalogue,count:spans?.length??0,markers:markers.length,visual:spans?.[0]&&snapshot.transcriptPreparation.structuralPartsFor(spans[0])});});
  return React.createElement(Mounted,{state,view:{...state.view,center,span,geneView:false,reducedMotion:true},data:state,peers:[],onSelect(){},onHover(){},onRange(){},transcriptModels:value.canonicalTranscripts.models,transcriptPreparation:value.transcriptPreparation});
 }
 const render=props=>act(async()=>root.render(React.createElement(Probe,props)));
 try{
  await root.configure(spanRootOptions);await render({});assert.equal(value.transcriptPreparation.status,'ready');const catalogue=value.canonicalTranscripts.catalogue,old=value.transcriptPreparation;observations.length=0;
  await render({center:5.2,span:9.8});assert.equal(old.isCurrent(),true,'a small pan inside the padded window reuses the prepared transcripts');assert.ok(observations.every(row=>row.catalogue===catalogue&&row.count===1&&row.markers===1),'actual App view projection never discards its unchanged source spans: '+JSON.stringify(observations.map(row=>({same:row.catalogue===catalogue,count:row.count,markers:row.markers}))));
  const event={id:'actual-neutral-camera',type:'view',userId:'u',revision:2,payload:{center:5.2,span:9.8}},raw={...f.workspace,state:applyAction(f.workspace.state,event),revision:2,events:[...f.workspace.events,event]},text=JSON.stringify(raw);
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true});globalThis.fetch=async()=>new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});const next=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=f.owner.prepareAccept(next);f.workRef.current=next;assert.equal(accepted.commit(),true);f.owner.finishRead(cap);cap=null;
  observations.length=0;await render({work:next,center:5.2,span:9.8});assert.equal(catalogue.isCurrent(),true);assert.equal(value.canonicalTranscripts.catalogue,catalogue);assert.ok(observations.every(row=>row.catalogue===catalogue&&row.count===1&&row.markers===1&&row.visual?.geometryParts.length>0),'genuine accepted VIEW preserves original source visual loans through actual Main projection');
 }finally{if(cap)f.owner.finishRead(cap);await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:1,withHistory:true,configure(track){track.overflow=[];}}));


test('admitted overview span capsule keeps exact numeric source geometry and retires on original overview release',()=>fixture(async f=>{
 const originalFetch=globalThis.fetch,raw={genome:'hg38',chrom:'chr11',size:1000,genes:[{...gene(10),details:{...gene(10).details,genome:'hg38',chrom:'chr11'}}],track:{id:'overview-source',source:'SIMULATED'},sourceVersion:'overview/v1'},text=JSON.stringify(raw);
 let source,catalogue,presentation,borrow;const root=()=>{};
 try{
  globalThis.fetch=async()=>new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});
  source=await loadOwnedChromosomeOverview({scope:f.scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true,schedule:()=>Promise.resolve(),workQuantum:8});
  const projected=projectOverviewTracks(f.workspace.state,{wideTrackView:true,matchingOverview:source.overview,state:f.workspace.state});
  catalogue=await prepareOwnedWorkspaceCanonicalCatalogue(f.workspace,{...options(f),projectionTracks:projected.tracks,overviewSource:{overview:source.overview,scope:f.scope,replaceGenes:true,isCurrent:source.isCurrent}});
  presentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{...options(f),min:150,max:190,geneView:false});
  assert.ok(presentation.spanCapsule);borrow=spanOwners.takeCanonicalSpanCapsule(presentation.spanCapsule,null,{});
  const models=spanOwners.canonicalSpanRecords(borrow.value,root);assert.equal(models.length,1);
  const geometry=spanOwners.canonicalSpanGeometry(borrow.value,models[0]);assert.deepEqual(geometry.segments.map(({start,end})=>({start,end})),[{start:160,end:172}]);
  assert.ok(geometry.segments.every(segment=>Number.isFinite(segment.start)&&Number.isFinite(segment.end)&&segment.end>segment.start));
  const before=f.governor.diagnostics().used.retainedBytes;source.retire();assert.equal(spanOwners.canonicalSpanCurrent(borrow.value),false);assert.equal(spanOwners.canonicalSpanRecords(borrow.value,root),null);
  assert.ok(f.governor.diagnostics().used.retainedBytes>=before,'permission retirement does not acknowledge captured source-span aliases');
 }finally{if(borrow){spanOwners.acknowledgeCanonicalSpanRelease(borrow.value,root);borrow.release();spanOwners.closeCanonicalSpanPresenter(borrow.presenter);}presentation?.release();catalogue?.release();source?.retire();globalThis.fetch=originalFetch;}
},{count:1,genome:'hg38',chrom:'chr11',configure(track){for(const feature of [...track.features,...track.overflow])Object.assign(feature.details,{genome:'hg38',chrom:'chr11'});}}));

test('automatic motif arrival preserves the exact unchanged ordinary gene catalogue',()=>fixture(async f=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),scheduler=()=>Promise.resolve(),publicationOwner={readSupport(workspace){const descriptor=readOwnedWorkspacePublication(workspace,f.scope);return descriptor?{scope:f.scope,descriptor}:null;}};let canonical,prepared;const statuses=[];
 function Probe({automatic}){const context=useMemo(()=>({sourceData:f.workspace.state,state:f.workspace.state,workspaceId:f.workspace.id,historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false}),[]),projection=useMemo(()=>projectEvidenceData(context,automatic),[context,automatic]);canonical=useOwnedWorkspaceCanonical({workspace:f.workspace,publicationOwner,projectionTracks:projection.tracks,min:0,max:10,scheduler,workQuantum:8});prepared=useOwnedTranscriptPresentation({canonical,geneView:true});statuses.push(prepared.status);return null;}
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{automatic:null})));assert.equal(prepared.displayed.length,1);const old=canonical.catalogue;statuses.length=0;
  const state=f.workspace.state,automatic={owner:'A',source:{domain:'project',sequence:state.sequence,start:state.start,genome:state.genome,chrom:state.chrom},motifs:{hits:[]}};await act(async()=>root.render(React.createElement(Probe,{automatic})));
  assert.ok(statuses.every(status=>status==='ready'),'proven non-gene arrival must not remint ordinary gene source');assert.equal(old.isCurrent(),true);assert.equal(canonical.catalogue,old);assert.equal(prepared.displayed.length,1);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
},{count:2,withHistory:true}));
