import {savedInspectionHint} from '../src/recorded-inspection-resume.js';
import {privateInspectionFixture} from './helpers/private-inspection-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,reconcileAnalysisFailure,restoreComputationManifest,analysisCurrency,analysisResultSource} from '../shared/analysis-run.js';
import {readFile} from 'node:fs/promises';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';

const source=()=>({genome:'custom',chrom:'A',start:10,sequence:'ATGGCTTAA',reference:'ATGGCTTAA',sourceVersion:'release-A',sequenceRevision:{id:'map-A',reference:{assembly:'custom',contig:'A',domain:'project-source',start:10,length:9},segments:[{id:'segment-A',offset:0,length:9,referenceStart:10,orientation:'+'}]}});
const data={sequence:'ATGGCTTAA',pattern:'ATG'};
const dispatch=()=>({...source(),chrom:'B',start:100,sequenceRevision:{id:'map-B'},sourceVersion:'release-B'});
const record=(run,context=dispatch())=>({id:run.id,workspaceId:'w',action:'optimization',input:{kind:'motif',input:data},context,status:'completed',createdAt:0,output:{hits:[{start:0,end:3}]}});

test('hash await cannot change original coordinate map or captured scientific source',async()=>{
 const state=source();
 const pending=createAnalysisRun({module:'motif',input:data,state,workspaceId:'w'});
 state.chrom='B';state.sequenceRevision.segments[0].referenceStart=999;state.sequenceRevision.id='map-B';
 const run=await pending;
 assert.equal(run.source.contig,'A');assert.equal(run.source.coordinateMap.id,'map-A');assert.equal(run.source.coordinateMap.segments[0].referenceStart,10);
});

test('exact known request reconciliation preserves invocation A despite dispatch at B',async()=>{
 const state=source(),run=await createAnalysisRun({module:'motif',input:data,state,workspaceId:'w'});
 const recovered=await reconcileAnalysisFailure({run,error:new Error('response lost'),dispatched:true,action:'optimization',readRun:async()=>record(run)});
 assert.equal(recovered.status,'completed');assert.deepEqual(recovered.source,run.source);assert.equal(recovered.sourceRecovery,'original-known-invocation');
 assert.equal(analysisCurrency(recovered,state),'current');assert.equal(analysisCurrency(recovered,dispatch()),'incompatible');
 const mismatched=await reconcileAnalysisFailure({run,error:new Error('response lost'),dispatched:true,action:'optimization',readRun:async()=>({...record(run),input:{kind:'motif',input:{...data,pattern:'GCT'}}})});
 assert.equal(mismatched.status,'unknown');assert.deepEqual(mismatched.source,run.source);
});

test('reload uses verified original invocation and labels legacy dispatch-only recovery',async()=>{
 const state=source(),invocation=captureOptimizationInvocation({workspaceId:'w',workspaceRevision:7,state,historyToken:{eventCount:2,headEventId:'event-A'},sourceLinked:true});
 const run=await createAnalysisRun({module:'motif',input:data,state,workspaceId:'w',invocation});
 const restored=await restoreComputationManifest({...record(run),invocation:{...invocation,verification:'authoritative-workspace-history'}});
 assert.equal(restored.source.contig,'A');assert.equal(restored.source.coordinateMap.id,'map-A');assert.equal(restored.sourceRecovery,'verified-original-invocation');assert.equal(restored.dispatchContext.chrom,'B');
 const legacy=await restoreComputationManifest(record(run,state));assert.equal(legacy.sourceRecovery,'legacy-dispatch-context');
 const scenario=await restoreComputationManifest({...record(run,state),invocation:{...invocation,scope:'scenario',context:null,verification:'authoritative-workspace-history'}});
 assert.equal(scenario.scope,'scenario');assert.equal(scenario.source,null);
});

test('authoritative contradictory invocation cannot publish another original request output',async()=>{
 const state=source(),invocation=captureOptimizationInvocation({workspaceId:'w',workspaceRevision:7,state,historyToken:{eventCount:2,headEventId:'event-A'},sourceLinked:true});
 const run=await createAnalysisRun({module:'motif',input:data,state,workspaceId:'w',invocation});
 const different={...invocation,workspaceRevision:8,headEventId:'event-B',verification:'authoritative-workspace-history'};
 const recovered=await reconcileAnalysisFailure({run,error:new Error('lost'),dispatched:true,action:'optimization',readRun:async()=>({...record(run),invocation:different})});
 assert.equal(recovered.status,'unknown');assert.deepEqual(recovered.source,run.source);assert.equal(recovered.output,undefined);
});

test('production restored-run callback derives result action source from invocation not dispatch',async()=>{
 const state=source(),invocation=captureOptimizationInvocation({workspaceId:'w',workspaceRevision:7,state,historyToken:{eventCount:2,headEventId:'event-A'},sourceLinked:true});
 const run=await createAnalysisRun({module:'motif',input:data,state,workspaceId:'w',invocation});
 const saved={...record(run),dispatchContext:dispatch(),invocation:{...invocation,verification:'authoritative-workspace-history'}};
 const sourceText=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8');
 const match=sourceText.match(/onRestore=\{(async\(record,\{inspectionCurrent\}=\{\}\)=>\{[\s\S]*?)\}\s*\/>/);assert.ok(match,'Extract the actual guarded restored-run callback');const callback=match[1];let fields,inputIntents=0,current=true,guardReads=0,restorations=0,commandCurrent=true;
 // This existing extracted-callback case isolates scientific source derivation.
 // Actual initial-click/GET/hook coupling is covered separately by the mounted
 // consumer tests; do not bypass either callback guard here.
 const begin=()=>{inputIntents++;return()=>{guardReads++;return current;};};
 const env={...privateInspectionFixture(),ownedInspectionRequired:false,ownsInspectionCommand:()=>commandCurrent,ownsDispatch:()=>true,dispatchOwner:{},inspectionReceipt:{current:null},inspectionValue:{current:null},workspaceId:'w',kind:'motif',panelScope:'optimization',historyIntent:{begin},classifierChoice:{current:0},restoreComputationManifest:async value=>{restorations++;return restoreComputationManifest(value);},analysisResultSource,activeTool:{current:{matches:()=>true}},importJson:{invalidate(){}},importAncestryPanel:{invalidate(){}},onInspectRun(){}};
 const resumeEntry=env.workspaceFieldStore.acquire('w','optimization','recordInspectionSelection',null),resumeContext={workspaceId:'w',actorEpoch:env.workspaceFieldStore.actorVersion(),kindIntent:env.workspaceFieldStore.receipt(env.workspaceFieldStore.acquire('w','optimization','kind','motif')),readOnly:false,replayRevision:null,mutationsAllowed:true};
 const rememberSource=sourceText.match(/function rememberSavedInspection\(row\)\{[^\n]+\}/)?.[0];assert.ok(rememberSource,'Bind the actual bounded selection helper, not a no-op');
 env.rememberSavedInspection=Function('workspaceFieldStore','resumeEntry','savedInspectionHint','state','resumeContext',rememberSource+';return rememberSavedInspection;')(env.workspaceFieldStore,resumeEntry,savedInspectionHint,state,resumeContext);
 const inspectSource=sourceText.slice(sourceText.indexOf('  function inspectRecorded('),sourceText.indexOf('  const ownsDisplayedRun='));assert.ok(inspectSource.includes('setWithReceipt'));env.inspectRecorded=Function(...Object.keys(env),inspectSource+';return inspectRecorded;')(...Object.values(env));
 await Function(...Object.keys(env),'return ('+callback+');')(...Object.values(env))(saved);fields=env.workspaceFieldStore.value(env.inspectionEntry);
 const remembered=env.workspaceFieldStore.value(resumeEntry);assert.equal(remembered.run[0],fields.recordId);assert.equal(remembered.source[1],'A');assert.equal('result' in remembered,false);
 assert.equal(fields.source.chrom,'A');assert.equal(fields.source.start,10);assert.equal(fields.source.sequenceRevision.id,'map-A');assert.equal(fields.manifest.dispatchContext.chrom,'B');assert.equal(inputIntents,1);
 assert.equal(guardReads,2,'Guard is checked before and after actual manifest restoration');
 assert.equal(restorations,1);
 const originalFields=fields;current=false;await Function(...Object.keys(env),'return ('+callback+');')(...Object.values(env))(saved,{inspectionCurrent:()=>current});assert.equal(env.workspaceFieldStore.value(env.inspectionEntry),originalFields,'Retired supplied click authority cannot publish');assert.equal(inputIntents,1,'Supplied original click authority is not notified or minted again after GET');
 current=true;await Function(...Object.keys(env),'return ('+callback+');')(...Object.values({...env,ownedInspectionRequired:true}))(saved);assert.equal(env.workspaceFieldStore.value(env.inspectionEntry),originalFields,'installed typed path never accepts legacy DTO restoration');assert.equal(restorations,1);assert.equal(inputIntents,1);commandCurrent=false;await Function(...Object.keys(env),'return ('+callback+');')(...Object.values(env))(saved);assert.equal(env.workspaceFieldStore.value(env.inspectionEntry),originalFields,'retired inspection command cannot start original restoration');assert.equal(restorations,1);assert.equal(inputIntents,1);
});
