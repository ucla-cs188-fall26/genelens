// Actual controller/collection + AST-selected AutomaticAnalysis loading/settings.
// Only the bundled data import is deferred; gzip/SHA/count/PFM validation is real.
// Captured native output, not full AutomaticAnalysis, browser or scientific scan.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {AutomaticPresentationContext} from '../src/automatic-result-presentation-context.js';
import {MOTIF_COLLECTIONS} from '../shared/automatic-analysis.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const analysis=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),loads=[],catalogs=[],effective=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.name==='loadJasparVertebrates')loads.push(node);if(node.type==='VariableDeclarator'&&node.id?.name==='catalog')catalogs.push(node.init);if(node.type==='VariableDeclarator'&&node.id?.name==='effective')effective.push(node.init);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}
visit(parse(analysis,{sourceType:'module',plugins:['jsx']}));assert.equal(loads.length,0,'no independent execution catalog loader');assert.equal(catalogs.length,1);assert.equal(effective.length,1);
const loadingEffect='',catalogExpression=analysis.slice(catalogs[0].start,catalogs[0].end),effectiveExpression=analysis.slice(effective[0].start,effective[0].end);
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]),nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
async function mounted(run){
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,service:globalThis.__jasparRecovery},pending=[],service={React,MOTIF_COLLECTIONS,JASPAR_PRESET,AutomaticPresentationContext,pending};let root;
 service.data=()=>new Promise((resolve,reject)=>pending.push({resolve,reject}));globalThis.__jasparRecovery=service;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const libraryURL=new URL('../shared/jaspar-library.js',import.meta.url);let library=await readFile(libraryURL,'utf8');const seam="await import('./jaspar-vertebrates-2026-data.js')";assert.equal(library.split(seam).length,2);library=library.replace(seam,'await globalThis.__jasparRecovery.data()');service.library=await import('data:text/javascript;base64,'+Buffer.from(library).toString('base64')+'#cold-jaspar-'+(++serial));
  const url=new URL('../src/JasparCollection.jsx',import.meta.url);let source=await readFile(url,'utf8');const importLine="import {JASPAR_LIBRARY,loadJasparVertebrates,verifiedJasparCatalog} from '../shared/jaspar-library.js';";assert.ok(source.includes(importLine));source=source.replace(importLine,'const {JASPAR_LIBRARY,loadJasparVertebrates,verifiedJasparCatalog}=globalThis.__jasparRecovery.library;');
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,path)=>`from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)}`);
  source+=`\nconst {AutomaticPresentationContext,MOTIF_COLLECTIONS,JASPAR_PRESET}=globalThis.__jasparRecovery;const useMemo=React.useMemo;function capture(type,props,...children){const node={type,props:props||{},children:children.flat(Infinity)};if(type==='details'){globalThis.__jasparRecovery.tree=node;return null;}return node;}function Child(props){return JasparCollection(props);}export function Mounted({scope,enabled}){const settings={profileIds:JASPAR_PRESET.map(m=>m.id),collection:JASPAR_LIBRARY.id,backgroundMode:'uniform'},collectionId=enabled?JASPAR_LIBRARY.id:'',jasparController=useJasparCollectionController({enabled,scope}),[catalog,setCatalog]=React.useState(null),[importError,setImportError]=React.useState('');${loadingEffect};const effective=${effectiveExpression};globalThis.__jasparRecovery.current={controller:jasparController,effective,importError,settings};const presentation={value:(_key,fallback)=>fallback,set(){},detail:()=>({open:true}),jasparController};return React.createElement(AutomaticPresentationContext.Provider,{value:presentation},React.createElement(Child,{value:settings.profileIds,onChange(){},sequenceLength:200}));}`;
  // Preserve actual JASPAR_PRESET import; only the harness-only context binding
  // is added. React hooks already imported by the component stay authoritative.
  source=source.replace('const {AutomaticPresentationContext,MOTIF_COLLECTIONS,JASPAR_PRESET}=globalThis.__jasparRecovery;const useMemo=React.useMemo;','const {AutomaticPresentationContext,MOTIF_COLLECTIONS}=globalThis.__jasparRecovery;');
  source=source.replace('export function Mounted({scope,enabled}){','export function Mounted({scope,enabled}){const useMemo=React.useMemo;');
  source=source.replace('[catalog,setCatalog]=React.useState(null)',`catalog=(${catalogExpression})`);
  // Actual workspace settings retain profileIds identity across loader renders.
  source=source.replace("const settings={profileIds:JASPAR_PRESET.map(m=>m.id),collection:JASPAR_LIBRARY.id,backgroundMode:'uniform'},collectionId=","const [settings]=React.useState(()=>({profileIds:JASPAR_PRESET.map(m=>m.id),collection:JASPAR_LIBRARY.id,backgroundMode:'uniform'}));const collectionId=");
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#jaspar-chain-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});let props={scope:'owner-A',enabled:true};
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  await run({pending,render,unmount:async()=>{await act(async()=>root.unmount());root=null;},text:()=>text(service.tree),button:name=>nodes(service.tree).find(n=>n.type==='button'&&text(n)===name),current:()=>service.current,reject:async index=>act(async()=>{pending[index].reject(Error('SIMULATED bundled chunk temporarily unavailable'));}),resolve:async(index,override)=>{const actual=await import('../shared/jaspar-vertebrates-2026-data.js');await act(async()=>{pending[index].resolve(override?{default:{...actual.default,...override}}:actual);await service.library.loadJasparVertebrates().catch(()=>{});});}});
 }finally{try{if(root)await act(async()=>root.unmount());}finally{if(prior.service===undefined)delete globalThis.__jasparRecovery;else globalThis.__jasparRecovery=prior.service;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}}
}
test('unavailable JASPAR catalog/window counts remain unknown rather than zero',()=>mounted(async f=>{
 assert.equal(f.pending.length,1,'actual library shares one cold import');await f.reject(0);assert.match(f.text(),/SIMULATED bundled chunk temporarily unavailable/);
 assert.doesNotMatch(f.text(),/0 matching catalog records|0 selected model windows/,'failed catalog has unknown records/windows');assert.match(f.text(),/unknown|unavailable/i);assert.equal(f.current().effective.catalogPending,true);
}));
test('explicit same-source JASPAR retry resolves verified UI catalog and actual execution readiness together',()=>mounted(async f=>{
 await f.reject(0);const profiles=[...f.current().settings.profileIds],retry=f.button('Retry JASPAR collection');assert.ok(retry,'same-source retry without changing selection/layout');
 await act(async()=>{retry.props.onClick();});assert.equal(f.pending.length,2);await f.resolve(1);
 assert.equal(f.current().controller.library.motifs.length,1019);assert.equal(f.current().effective.catalogPending,false,'execution catalog must recover, not only visible chooser');assert.deepEqual(f.current().settings.profileIds,profiles);
 const motifs=f.current().controller.library.motifs,windows=motifs.filter(m=>profiles.includes(m.id)).reduce((n,m)=>n+Math.max(0,200-m.width+1),0);
 assert.match(f.text(),/1019 matching catalog records/);assert.ok(f.text().includes(`${windows.toLocaleString()} selected model windows`));assert.equal(f.current().effective.resolvedCollection.motifs.length,profiles.length);assert.match(f.current().controller.library.sha256,/^[a-f0-9]{64}$/);
}));
test('retired disabled JASPAR owner does not publish a late import failure',()=>mounted(async f=>{
 await f.render({scope:'owner-B',enabled:false});await f.reject(0);assert.equal(f.current().controller.library,null);assert.equal(f.current().controller.error,'');assert.equal(f.current().importError,'');assert.equal(f.pending.length,1);
}));
test('JASPAR retry is single-use and retired owner ABA/unmount cannot issue another load',()=>mounted(async f=>{
 await f.reject(0);const old=f.current().controller.retry;await act(async()=>{old();old();});assert.equal(f.pending.length,2);
 await f.render({scope:'owner-B',enabled:false});await f.reject(1);assert.equal(f.current().controller.error,'');
 await f.render({scope:'owner-A',enabled:true});assert.equal(f.pending.length,3);await act(async()=>old());assert.equal(f.pending.length,3);
 await f.reject(2);const last=f.current().controller.retry;await f.unmount();await act(async()=>last());assert.equal(f.pending.length,3);
}));
test('explicit JASPAR retry cannot bypass actual pinned checksum validation',()=>mounted(async f=>{
 await f.reject(0);await act(async()=>f.current().controller.retry());await f.resolve(1,{sha256:'0'.repeat(64)});
 assert.equal(f.current().controller.status,'failed');assert.equal(f.current().controller.library,null);assert.match(f.text(),/checksum mismatch/);assert.equal(f.current().effective.catalogPending,true);assert.doesNotMatch(f.text(),/0 matching catalog records|0 selected model windows/);
}));
