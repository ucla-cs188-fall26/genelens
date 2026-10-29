import {privateInspectionFixture} from './helpers/private-inspection-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {syntheticPopulationExample,populationCompatibilityReview} from '../shared/population-readiness.js';
import {examples} from '../shared/examples.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url),url=new URL('../src/use-analysis-binding.js',import.meta.url);
let source=await readFile(url,'utf8');source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
 if(path==='./api.js')return 'const api=(...args)=>globalThis.__populationBinding.api(...args);';if(path==='./use-workspace-field.js')return `import {workspaceToolFieldWriterMatches,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft} from ${JSON.stringify(new URL(path,url).href)}; const useWorkspaceField=(...args)=>globalThis.__populationBinding.useWorkspaceField(...args);`;
 return `import ${binding} from ${JSON.stringify(path==='react'?pathToFileURL(require.resolve('react')).href:new URL(path,url).href)};`;
});
const {code}=await transform(source,{loader:'js',format:'esm'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('actual population binding pins synthetic preset across source changes and rejects recycled guide-map identities after relink',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('population-binding-fixture');
 let binding,text,guideSequence='ACGT'.repeat(5),requests=0,delay=false,delayed;const canvas={width:20,height:20},root=createRoot(canvas);
 globalThis.__populationBinding={useWorkspaceField:(_workspace,_scope,_key,initial)=>useState(initial),api:async()=>{requests++;const guides=[{id:'g1',sequence:guideSequence,pam:'AGG',strand:'+',position:100,chrom:'chr1',efficiency:.9}];if(delay){delay=false;return new Promise(resolve=>delayed=()=>resolve(guides));}return guides;}};
 function Harness({sequence,genome}){const [input,setInput]=useState(JSON.stringify(examples['population-crispr']));text=input;binding=production.useAnalysisBinding({workspaceId:'w',kind:'population-crispr',state:{sequence,start:100,chrom:'chr1',genome},input,setInput});return null;}
 async function render(sequence,genome='hg38'){await act(async()=>root.render(React.createElement(Harness,{sequence,genome})));}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render('A'.repeat(60));
  assert.equal(binding.populationReadiness.ready,false);assert.match(binding.populationReadiness.reason,/incomplete/);
  const preset=syntheticPopulationExample(examples['population-crispr']);await act(async()=>binding.edit(JSON.stringify(preset),true));assert.equal(binding.populationReadiness.ready,true);assert.equal(binding.ownership.$dataset,'user-supplied');
  const pinned=text,calls=requests;await render('C'.repeat(60));assert.equal(text,pinned);assert.equal(requests,calls);
  await act(async()=>binding.link());assert.equal(binding.populationReadiness.ready,false);assert.equal(JSON.parse(text).provenance,undefined);
  const supplied=JSON.parse(text);supplied.individuals=[{id:'reviewed',compatibility:{g1:true}}];await act(async()=>binding.edit(JSON.stringify(supplied),true));assert.equal(binding.populationReadiness.ready,true);
  await act(async()=>binding.link());assert.equal(binding.populationReadiness.ready,false,'Manual dataset has no inferred assembly association after relinking');await act(async()=>binding.reviewPopulation());assert.equal(binding.populationReadiness.ready,true);
  await render('C'.repeat(60),'hg19');assert.equal(binding.populationReadiness.ready,false,'Same chromosome, positions and DNA in another assembly are not the reviewed context');await act(async()=>binding.reviewPopulation());assert.equal(binding.populationReadiness.ready,true);
  const old=JSON.parse(text);guideSequence='T'.repeat(20);await render('G'.repeat(60));assert.equal(JSON.parse(text).candidates[0].id,'g1');assert.notEqual(populationCompatibilityReview(JSON.parse(text)),populationCompatibilityReview(old));assert.equal(binding.populationReadiness.ready,false);assert.match(binding.populationReadiness.reason,/exact guide identities/);
  delay=true;guideSequence='A'.repeat(20);await render('A'.repeat(60));guideSequence='C'.repeat(20);await render('T'.repeat(60));const latest=text;await act(async()=>delayed());assert.equal(text,latest,'Late canceled guide response cannot replace the latest identity/model');
 }finally{await act(async()=>root.unmount());actor.retire();delete globalThis.__populationBinding;globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
test('actual optimization readiness callback rejects before busy, result, manifest or request changes',async()=>{
 const panel=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),body=panel.slice(panel.indexOf('  async function run()'),panel.indexOf('  async function useRegion()'));
 // Readiness is tested inside an explicitly current extracted action owner.
 const errors=[],run=Function('workspaceFieldStore','inspectionEntry','ownsDispatch','mutationBlocked','busy','binding','kind','onError',`${body};return run;`)(...Object.values(privateInspectionFixture()),()=>true,false,false,{preparing:false,populationReadiness:{ready:false,reason:'Exact guide review required'}},'population-crispr',message=>errors.push(message));
 await run();assert.deepEqual(errors,['Exact guide review required']);
 // No busy/result/manifest/network dependencies are installed: accessing any
 // of them before readiness would throw and fail this production-function test.
});
