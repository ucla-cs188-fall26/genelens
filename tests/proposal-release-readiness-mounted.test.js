// Reviewed evergreen execution-policy sentence only; every proposal handler and original assertion is unchanged.
// Reviewed mounted/current-parent comparison export only; original Apply/Open source/science gates unchanged, newer science/local-layer pins retained.
// Reviewed separate guide display source lifetime guard only; original sequence proposal apply/action gates unchanged.
// Component contract + actual current-apply guard, NOT native App incidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createWorkspaceScience} from '../src/workspace-science.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const url=new URL('../src/SequenceProposal.jsx',import.meta.url),source=await readFile(url,'utf8');
// Display-only original-input human target and native-envelope disclosure reviewed; command/science and
// declared-release precedence are unchanged and independently remain pinned.
// Reviewed localLayerEnabled extraction: the original layerPlan enabled expression is identical; proposal/apply/source precedence and every release oracle remain unchanged.
// Reviewed only result Focus current-state and exact auth-session guards; original proposal applicability, apply, export, and creation bodies are unchanged.
for(const [file,pin]of[['../src/SequenceProposal.jsx','680ac1c240bce56c49ca340ecc383a129cae20f3'],['../src/workspace-science.js','cdaac101781e670c797028119cf4c9bbe68f5dcc'],['../shared/sequence-proposal.js','2e0b2e54d909dbad0f0b900796276cded31eac02'],['../shared/local-layer-state.js','e2c96c079c65ed97c4e5a3ccb128b47684e6dc34']]){
 const bytes=Buffer.from((await readFile(new URL(file,import.meta.url),'utf8')).replace(/\r\n/g,'\n'));assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),pin,'Review real component/apply/source contract before changing pin');
}
const declarations={
 sourceVersion:value=>({sourceVersion:value}),
 manifestSourceVersion:value=>({sourceManifest:{sourceVersion:value}}),
 manifestVersion:value=>({sourceManifest:{version:value}}),
 manifestRelease:value=>({sourceManifest:{release:value}}),
};
const original=()=>({genome:'custom',chrom:'SIMULATED-proposal-release',start:0,sequence:'ATGGCTTAA',reference:'ATGGCTTAA',source:'SIMULATED',sequenceRevision:{id:'unchanged-sequence-revision'}});

async function mounted(props,run){
 const host=createMountedNativeHost(),key='__proposalRelease'+(++serial),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis[key]=host.create;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root;
 try{
  const imports=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration');let compiledSource=source;
  for(const node of imports.sort((a,b)=>b.source.start-a.source.start)){const specifier=node.source.value,href=specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href;compiledSource=compiledSource.slice(0,node.source.start)+JSON.stringify(href)+compiledSource.slice(node.source.end);}
  const {code}=await transform(`const native=globalThis[${JSON.stringify(key)}];`+compiledSource,{loader:'jsx',format:'esm',jsxFactory:'native'}),{default:SequenceProposal}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(SequenceProposal,props)));};await render({});const nodes=()=>host.snapshot().children,button=name=>nodes().find(node=>node.type==='button'&&node.children[0]===name),status=()=>nodes().find(node=>node.props.role==='status')?.children[0];await run({render,nodes,button,status});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

for(const [name,declare]of Object.entries(declarations))test(`actual proposal ${name} release-only replacement revokes visible readiness while real apply guard rejects the old proposal`,async()=>{
 const initial={...original(),...declare('release1')},changed={...initial,...declare('release2')},result=Object.freeze({sequence:'ATGGCCTAG',status:'Optimal',feasible:true});
 const manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input:{sequence:initial.sequence,protein:'MA*',geneticCode:1},state:initial,workspaceId:'proposal-owner'}),'completed',{output:result}),initialProposal=prepareSequenceProposal(manifest,result,initial),before=structuredClone({initial,changed,result,manifest});
 assert.equal(manifest.source.release,'release1');assert.equal(declaredSourceVersion(changed),'release2');assert.equal(initialProposal.canApply,true);assert.equal(initialProposal.validation.status,'passed');assert.equal(prepareSequenceProposal(manifest,result,changed).canApply,false);assert.equal(prepareSequenceProposal(manifest,result,changed).canOpenSeparately,true);assert.equal(changed.sequence,initial.sequence);assert.equal(changed.sequenceRevision.id,initial.sequenceRevision.id);
 const writes=[],errors=[],work={id:'proposal-owner',state:changed},commands=createWorkspaceScience({work,user:{id:'actor'},state:changed,historyIndex:null,readOnlyProject:false,draftPending:false,actionStatus:{getSnapshot:()=>({pending:0})},workRef:{current:work},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},action:async()=>{writes.push('action');throw Error('Unexpected document action');},editDNA:async()=>{writes.push('edit');throw Error('Unexpected DNA mutation');},setNotice:()=>{},fail:error=>errors.push(error)});
 // Real safety guard is reached BEFORE the intended UI-red assertion. No API,
 // provider or actual document mutation can occur through the supplied traps.
 await assert.rejects(commands.applySequenceProposal(initialProposal),/source version changed/i);assert.deepEqual(writes,[]);
 await mounted({manifest,result,state:initial,readOnly:false,onApply:commands.applySequenceProposal,onCreate:()=>{writes.push('create');},onError:error=>errors.push(error)},async f=>{
  assert.equal(f.button('Apply reviewed proposal').props.disabled,false);assert.match(f.status(),/Matches the original sequence/);await f.render({state:changed});
  assert.equal(f.button('Apply reviewed proposal').props.disabled,true,'Release-only context change must revoke visible Apply readiness');assert.match(f.status(),/source version changed/i);assert.equal(f.button('Open proposal as separate construct').props.disabled,false);assert.ok(f.button('Export proposal comparison'));assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  await f.render({state:{...initial}});assert.equal(f.button('Apply reviewed proposal').props.disabled,false,'Restoring the effective declared source restores applicability');assert.match(f.status(),/Matches the original sequence/);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
 });
 assert.deepEqual({initial,changed,result,manifest},before,'Readiness inspection cannot mutate source/candidate/run or replacement state');
});

for(const [name,first,lowerChange]of[
 ['state overrides manifest',{sourceVersion:'release1',sourceManifest:{sourceVersion:'shadow1',version:'shadow2',release:'shadow3'}},{sourceManifest:{sourceVersion:'different1',version:'different2',release:'different3'}}],
 ['manifest sourceVersion overrides version and release',{sourceManifest:{sourceVersion:'release1',version:'shadow2',release:'shadow3'}},{sourceManifest:{sourceVersion:'release1',version:'different2',release:'different3'}}],
 ['manifest version overrides release',{sourceManifest:{version:'release1',release:'shadow3'}},{sourceManifest:{version:'release1',release:'different3'}}],
])test(`actual proposal effective release precedence: ${name}`,async()=>{
 const state={...original(),...first},changed={...state,...lowerChange},result=Object.freeze({sequence:'ATGGCCTAG',feasible:true}),manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input:{sequence:state.sequence,protein:'MA*',geneticCode:1},state,workspaceId:'proposal-owner'})),before=structuredClone({state,changed,result,manifest}),calls=[];
 assert.equal(declaredSourceVersion(state),'release1');assert.equal(declaredSourceVersion(changed),'release1');assert.equal(prepareSequenceProposal(manifest,result,changed).canApply,true);
 await mounted({manifest,result,state,readOnly:false,onApply:proposal=>calls.push(proposal),onCreate:()=>calls.push('create'),onError:error=>calls.push(error)},async f=>{
  const reason=f.status();assert.equal(f.button('Apply reviewed proposal').props.disabled,false);await f.render({state:changed});assert.equal(f.button('Apply reviewed proposal').props.disabled,false,'Shadowed metadata must not falsely stale current source');assert.equal(f.status(),reason);assert.deepEqual(calls,[]);
 });assert.deepEqual({state,changed,result,manifest},before);
});

test('irrelevant metadata and read-only presentation preserve actual current proposal science and explicit actions',async()=>{
 const state={...original(),sourceVersion:'release1'},result={sequence:'ATGGCCTAG',feasible:true},manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input:{sequence:state.sequence,protein:'MA*',geneticCode:1},state,workspaceId:'proposal-owner'})),calls=[];
 await mounted({manifest,result,state,readOnly:false,onApply:proposal=>calls.push(proposal),onCreate:()=>calls.push('create'),onError:error=>calls.push(error)},async f=>{
  const reason=f.status();await f.render({state:{...state,annotations:[{id:'unrelated-note'}],view:{layout:'studio'}}});assert.equal(f.button('Apply reviewed proposal').props.disabled,false);assert.equal(f.status(),reason);await f.render({readOnly:true});assert.equal(f.button('Apply reviewed proposal').props.disabled,true);assert.equal(f.button('Open proposal as separate construct').props.disabled,true);assert.ok(f.button('Export proposal comparison'));assert.deepEqual(calls,[]);
 });
});
