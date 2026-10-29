import {privateInspectionFixture} from './helpers/private-inspection-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import * as runs from '../shared/analysis-run.js';
import {verifiedOptimizationSource,declaredCodonSourceContext,optimizationExecutionContext} from '../shared/optimization-source.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
import {codonContextBinding} from '../shared/analysis-binding.js';
import {codonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
import {motifMatchesWorkspace} from '../src/annotation-provenance.js';
import {resultLayers} from '../shared/result-layers.js';
import {motifNavigationTargets} from '../shared/result-navigation.js';
import {prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {motifs} from '../server/optimization.js';
import React,{act,useState,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';

const loaded=(sequence='ATGCCCCGCT',start=100)=>applyAction(initialState(),{id:'source-load',type:'load',payload:{genome:'hg38',chrom:'chr1',start,sequence,source:'SIMULATED',tracks:[]}});
const model=(strand='+')=>({id:'declared-transcript',version:'1',genome:'hg38',chrom:'chr1',strand,geneticCode:1,cdsStart:100,cdsEnd:110,exons:[{start:100,end:103},{start:107,end:110}]});

test('production optimization callback detaches foreign templates and standalone protein, with existing placement/apply guards retained',async()=>{
 const source=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),body=source.slice(source.indexOf('  async function run()'),source.indexOf('  async function useRegion()')),state=loaded('ATGGCT',0);
 for(const [kind,input,output,linked] of [['motif',{sequence:'CCCCCC',pattern:'CC'},null,false],['motif',{sequence:state.sequence,pattern:'ATG'},null,true],['primer',{sequence:'CCCCCC',candidates:[]},{status:'completed',selected:[]},false],['primer',{sequence:state.sequence,candidates:[{id:'foreign',start:0,end:6,forward:'CC',reverse:'CC'}]},{status:'completed',selected:[]},false],['primer',{sequence:state.sequence},{status:'completed',selected:[]},true],['codon',{protein:'MA'},{status:'completed',sequence:'ATGGCT'},false],['codon',{sequence:state.sequence,protein:'FF'},{status:'completed',sequence:'TTTTTT'},false],['codon',{sequence:state.sequence,protein:'MA'},{status:'completed',sequence:'ATGGCC'},true]]){
  let manifest,resultSource,result,record,inputIntents=0;const env={...privateInspectionFixture(),...runs,verifiedOptimizationSource,onInputIntent:()=>{inputIntents++;return 'captured-presentation';},kind,input:JSON.stringify(input),state,workspaceId:'source-workspace',mutationBlocked:false,busy:false,binding:{preparing:false,ownership:{$dataset:'user-supplied'}},capturePermission:()=>()=>true,setBusy(){},setResult:value=>{result=value;},setRunManifest:value=>{manifest=value;},setResultInput(){},setResultSource:value=>{resultSource=value;},authorization:{trigger:'user'},activeTool:{current:{matches:()=>false}},workspaceJobs:{refresh(){}},findOutstandingAnalysis:async()=>null,isSyntheticPopulation:()=>false,api:async()=>output||motifs(input),onRecord:async(_type,value)=>{record=value;},onError:message=>{throw Error(message);}};
  Object.assign(env,{codonEligibility:codonOptimizerEligibility(input),captureOptimizationInvocation,workspaceRevision:1,historyToken:{eventCount:1,headEventId:'source-load'}});
  // Source-placement unit explicitly owns its current extracted callback.
  env.runManifest=null;
  Object.assign(env,{ownsDispatch:()=>true,historyIntent:{capture:()=>()=>true,captureOwner:()=>()=>true}});
  await Function(...Object.keys(env),body+';return run;')(...Object.values(env))();assert.equal(manifest.scope,linked?'sequence':'scenario',kind);assert.equal(Boolean(manifest.source),linked);assert.equal(Boolean(resultSource),linked);assert.deepEqual(record.input,input);assert.deepEqual(manifest.inputs,input);assert.equal(inputIntents,1);
  const recovered=await runs.restoreComputationManifest({id:manifest.id,workspaceId:'source-workspace',action:'optimization',input:{kind,input},context:optimizationExecutionContext(state),status:'completed',output:result,createdAt:0});assert.equal(Boolean(recovered.source),linked);assert.equal(recovered.scope,manifest.scope);
  if(!linked){assert.equal(resultLayers({manifest,result},state).length,0);assert.equal(motifNavigationTargets(manifest,result).length,0);if(kind==='motif')assert.equal(motifMatchesWorkspace(input,resultSource,state),false);if(kind==='codon')assert.equal(prepareSequenceProposal(manifest,result,state).canApply,false);}
 }
});

test('durable annotated spliced CDS verifies both strands, survives actual ledger context, and cannot apply to the whole construct',async()=>{
 for(const strand of ['+','-']){
  const state=loaded(strand==='+'?'ATGCCCCGCT':'AGCCCCCCAT');state.sourceManifest={release:'declared-release'};
  const context=transcriptContext(state,model(strand)),derived=codonContextBinding(context,{},null,state).derived;assert.equal(context.cds,'ATGGCT');assert.equal(context.protein,'MA');assert.ok(derived.codonSourceContext);assert.equal(verifiedOptimizationSource('codon',derived,state),true);
  const ledgerContext=optimizationExecutionContext(state);assert.equal(ledgerContext.sourceVersion,'declared-release');assert.deepEqual(ledgerContext.sequenceRevision,state.sequenceRevision);const recovered=await runs.restoreComputationManifest({id:'annotated',workspaceId:'w',action:'optimization',input:{kind:'codon',input:derived},context:ledgerContext,status:'completed',output:{sequence:'ATGGCC',status:'completed'},createdAt:0});assert.equal(recovered.scope,'sequence');assert.equal(recovered.source.sequence,state.sequence);assert.equal(prepareSequenceProposal(recovered,{sequence:'ATGGCC',status:'completed'},state).canApply,false);
  for(const mutate of [input=>{input.codonSourceContext.source.sourceVersion='other';},input=>{input.codonSourceContext.transcript.strand=strand==='+'?'-':'+';},input=>{input.sequence='TTTTTT';},input=>{input.protein='FF';},input=>{input.codonSourceContext.transcript.exons=[null];},input=>{input.codonSourceContext.transcript.cdsSegments=[null];}]){const bad=structuredClone(derived);mutate(bad);assert.doesNotThrow(()=>verifiedOptimizationSource('codon',bad,state));assert.equal(verifiedOptimizationSource('codon',bad,state),false);}
 }
});

test('composite CDS preserves exact pinned reference flanks and edited working coordinate maps without self-asserted shortcuts',async()=>{
 const state=loaded('CCCC',103);state.analysisReferenceSegments=[{genome:'hg38',chrom:'chr1',start:100,end:103,sequence:'ATG'},{genome:'hg38',chrom:'chr1',start:107,end:110,sequence:'GCT'}];
 const context=transcriptContext(state,model()),evidence=declaredCodonSourceContext(context,state),input={sequence:context.cds,protein:context.protein,codonSourceContext:evidence};assert.ok(evidence);assert.deepEqual(evidence.referenceSegments.map(segment=>segment.sequence),['ATG','GCT']);assert.equal(verifiedOptimizationSource('codon',input,optimizationExecutionContext(state)),true);
 for(const change of [value=>{value.referenceSegments[0].sequence='TTG';},value=>{value.referenceSegments[0].end++;},value=>{value.referenceSegments[0].genome='hg19';},value=>{value.referenceSegments[0].sourceVersion='other';}]){const bad=structuredClone(input);change(bad.codonSourceContext);assert.equal(verifiedOptimizationSource('codon',bad,state),false);}
 let edited=loaded();edited=applyAction(edited,{id:'intron-insert',type:'edit',payload:{start:4,end:4,sequence:'AA'}});const interpreted=transcriptContext(edited,model()),derived=codonContextBinding(interpreted,{},null,edited).derived;assert.ok(derived.codonSourceContext);assert.equal(verifiedOptimizationSource('codon',derived,optimizationExecutionContext(edited)),true);
 const pinned=codonContextBinding(interpreted,{protein:'user-supplied'},{protein:'FF'},edited);assert.equal(pinned.derived.codonSourceContext,undefined);
});

test('production source-display memo skips presentation renders but verifies changed input, revision, reference and release',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;const source=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),lines=source.split(/\r?\n/),memo=Function('useMemo','verifiedOptimizationSource','declaredSourceVersion','state','input','kind',lines.find(line=>line.includes('const policyInput=useMemo'))+'\n'+lines.find(line=>line.includes('const verifiedSourceForDisplay=useMemo'))+'\nreturn verifiedSourceForDisplay;');
 const canvas={width:20,height:20},root=createRoot(canvas);let calls=0,linked;
 const verify=(...args)=>{calls++;return verifiedOptimizationSource(...args);};
 function Harness({state,input,presentation}){linked=memo(useMemo,verify,declaredSourceVersion,state,input,'codon');return null;}
 const state=loaded('ATGGCT',0),input=JSON.stringify({sequence:state.sequence,protein:'MA'}),render=async(value,text=input,presentation={})=>act(async()=>root.render(React.createElement(Harness,{state:value,input:text,presentation})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render(state);assert.equal(linked,true);assert.equal(calls,1);
  await render({...state,view:{...state.view,camera:{zoom:3}},annotations:[{label:'presentation note'}]},input,{layout:'immersive'});assert.equal(calls,1);
  await render({...state,sequenceRevision:{...state.sequenceRevision,id:'changed-map'}});assert.equal(calls,2);await render({...state,reference:'ATGGCC'});assert.equal(calls,3);await render({...state,sourceManifest:{release:'new-source-release'}});assert.equal(calls,4);await render(state,JSON.stringify({sequence:state.sequence,protein:'FF'}));assert.equal(calls,5);assert.equal(linked,false);
 }finally{await act(async()=>root.unmount());}
});

test('mounted annotated codon binding refreshes durable mapping when transcript ID/exons change despite identical CDS/protein',async()=>{
 const {createVerifiedToolActor}=await import('./helpers/verified-tool-actor.js');
 const actor=createVerifiedToolActor('codon-mapping-fixture');
 const require=createRequire(import.meta.url),url=new URL('../src/use-analysis-binding.js',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/import\s+(.+?)\s+from\s+['"](.+?)['"];?/g,(_,binding,path)=>{
  if(path==='./api.js')return 'const api=()=>{throw Error("Codon interpretation must not submit a scientific request");};';if(path==='./use-workspace-field.js')return `import {workspaceToolFieldWriterMatches,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft} from ${JSON.stringify(new URL(path,url).href)}; const useWorkspaceField=(_workspace,_scope,_key,initial)=>globalThis.__codonMappingUseState(initial);`;return `import ${binding} from ${JSON.stringify(path==='react'?pathToFileURL(require.resolve('react')).href:new URL(path,url).href)};`;
 });const {code}=await transform(source,{loader:'js',format:'esm'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const state=loaded('ATGCCCCGCTATGCCCCGCT'),first=transcriptContext(state,model()),second=transcriptContext(state,{...model(),id:'different-transcript',version:'2',cdsStart:110,cdsEnd:120,exons:[{start:110,end:113},{start:117,end:120}]}),canvas={width:20,height:20},root=createRoot(canvas);let current;
 assert.equal(first.cds,second.cds);assert.equal(first.protein,second.protein);globalThis.__codonMappingUseState=useState;
 function Harness({transcript}){const [input,setInput]=useState('{}');production.useAnalysisBinding({workspaceId:'w',kind:'codon',state,input,setInput,transcript});current=JSON.parse(input);return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness,{transcript:first})));assert.equal(current.codonSourceContext.transcript.id,first.transcript.id);await act(async()=>root.render(React.createElement(Harness,{transcript:second})));assert.equal(current.codonSourceContext.transcript.id,'different-transcript');assert.deepEqual(current.codonSourceContext.transcript.exons,second.transcript.exons);assert.equal(verifiedOptimizationSource('codon',current,state),true);
 }finally{await act(async()=>root.unmount());actor.retire();delete globalThis.__codonMappingUseState;}
});
