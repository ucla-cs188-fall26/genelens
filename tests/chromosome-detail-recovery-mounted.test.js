// Actual AST-selected App hook call + actual read hook/chromosome renderer.
// State plumbing/native JSX capture only: not full App, browser geometry or provider proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {summarizeChromosomeGenes} from '../server/genome.js';
import {validateChromosomeOverview} from '../src/use-chromosome-overview.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const informationContext=await actualJsxCompiler()(new URL('../src/ScenePresentationContext.jsx',import.meta.url));
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),calls=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.name==='useChromosomeOverview')calls.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);}
walk(parse(app,{sourceType:'module',plugins:['jsx']}));assert.equal(calls.length,1,'exact actual App read-hook call');
assert.match(app,/chromosomeOverview=\{matchingOverview\}/,'actual App feeds matched overview to scene');
assert.match(app,/onRetryChromosomeOverview=\{chromosomeOverviewRead\.retry\}/);assert.match(app,/chromosomeOverviewStatus=\{chromosomeOverviewRead\.status\}/);
assert.match(app,/const chromosomes=useMemo\(\(\)=>matchingChromosomeMetadata\(state,rawChromosomes,chromosomeAssembly\)/,'expected size comes only from assembly-matched metadata');
assert.match(app,/onRetryOverview=\{chromosomeOverviewRead\.retry\}/,'conventional context uses the same read owner');
const call=app.slice(calls[0].start,calls[0].end);
const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'),forwarders=[];
function findForward(node){if(!node||typeof node!=='object')return;if(node.type==='JSXElement'&&node.openingElement.name?.name==='ChromosomeOverview')forwarders.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(findForward):findForward(value);}
findForward(parse(scene,{sourceType:'module',plugins:['jsx']}));assert.equal(forwarders.length,1);const forwarding=scene.slice(forwarders[0].start,forwarders[0].end);
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]);
async function mounted(run){
 const prior={capture:globalThis.__detailRecovery,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[],snapshot={};let root;
 let props={state:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',annotations:[],overlays:{}},historyIndex:null,wideTrackView:true,sceneLevel:'chromosome',user:{id:'actor'},work:{id:'workspace'}};
 const service={React,snapshot,api:(path,body)=>new Promise((resolve,reject)=>requests.push({path,body,resolve,reject}))};globalThis.__detailRecovery=service;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return path.includes('ScenePresentationContext')?`const Html="test-html";import {SceneViewInformation} from ${JSON.stringify(informationContext)};`:`const ${binding}="test-child";`;
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+=`\nimport {useChromosomeOverview} from ${JSON.stringify(new URL('../src/use-chromosome-overview.js',import.meta.url).href)};const {snapshot,api}=globalThis.__detailRecovery;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted({state,historyIndex,wideTrackView,sceneLevel,user,work}){const overviewPublicationScope=undefined,atlasChromosomeOverview=null,chromosomes=[{name:state.chrom,size:100}],chromosomeOverviewRead=${call};const chromosomeOverview=chromosomeOverviewRead.overview,loadingOverview=chromosomeOverviewRead.loading;const matchingOverview=historyIndex===null&&chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom?chromosomeOverview:null;snapshot.loading=loadingOverview;snapshot.overview=matchingOverview;snapshot.read=chromosomeOverviewRead;const props={state,view:{center:2},chromosomes,chromosomeOverview:matchingOverview,chromosomeOverviewStatus:chromosomeOverviewRead.status,chromosomeOverviewError:chromosomeOverviewRead.error,onRetryChromosomeOverview:chromosomeOverviewRead.retry,onHover(){}},selectFeature=()=>{},forwarded=${forwarding};snapshot.tree=forwarded.type(forwarded.props);return null;}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#detail-recovery-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  await run({requests,snapshot,render,unmount:async()=>{await act(async()=>root.unmount());root=null;},props:()=>props,text:()=>text(snapshot.tree),button:name=>nodes(snapshot.tree).find(n=>n.type==='button'&&text(n)===name),settle:async(index,value,reject=false)=>act(async()=>requests[index][reject?'reject':'resolve'](value))});
 }finally{try{if(root)await act(async()=>root.unmount());}finally{if(prior.capture===undefined)delete globalThis.__detailRecovery;else globalThis.__detailRecovery=prior.capture;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}}
}
test('terminal chromosome-detail failure is not loading and can explicitly retry the same source',()=>mounted(async f=>{
 const before=structuredClone(f.props().state);assert.equal(f.requests.length,1);assert.equal(f.snapshot.loading,true);
 await f.settle(0,new Error('Overview offline'),true);assert.equal(f.snapshot.loading,false);
 assert.doesNotMatch(f.text(),/loading or unavailable/i,'settled failure must be distinct from loading');assert.match(f.text(),/failed|unavailable/i);
 const retry=f.button('Retry chromosome genes');assert.ok(retry,'same-source explicit recovery');await act(async()=>{retry.props.onClick({stopPropagation(){}});});assert.equal(f.requests.length,2);
 await f.settle(1,{genome:'hg38',chrom:'chr1',size:100,genes:[],bins:[],warnings:[]});assert.match(f.text(),/0 returned gene regions/);assert.equal(f.snapshot.loading,false);assert.deepEqual(f.props().state,before);assert.ok(f.requests.every(r=>r.body===undefined));
}));
test('existing overview gates and retired source response remain enforced',()=>mounted(async f=>{
 const original=f.props().state;await f.render({state:{...original,chrom:'chr2'}});assert.equal(f.requests.length,2);
 await f.settle(1,{genome:'hg38',chrom:'chr2',size:100,genes:[],warnings:[]});await f.settle(0,{genome:'hg38',chrom:'chr1',size:100,genes:[],warnings:[]});assert.equal(f.snapshot.overview.chrom,'chr2');
 for(const patch of [{historyIndex:1},{historyIndex:null,state:{...original,genome:'custom'}},{state:original,wideTrackView:false},{wideTrackView:true,sceneLevel:'genome'}]){await f.render(patch);assert.equal(f.requests.length,2);assert.equal(f.snapshot.loading,false);}
}));
test('detail retry is single-use and retired owner ABA/unmount cannot publish or issue',()=>mounted(async f=>{
 await f.settle(0,new Error('offline'),true);const retry=f.snapshot.read.retry;
 await act(async()=>{retry();retry();});assert.equal(f.requests.length,2);
 await f.render({work:{id:'other'}});assert.equal(f.requests.length,3);assert.equal(f.snapshot.overview,null);
 await f.settle(2,{genome:'hg38',chrom:'chr1',size:100,genes:[],warnings:[]});
 await f.render({work:{id:'workspace'}});assert.equal(f.requests.length,4);assert.equal(f.snapshot.overview,null,'same source does not revive retired owner data');
 await act(async()=>retry());assert.equal(f.requests.length,4);
 await f.settle(1,{genome:'hg38',chrom:'chr1',size:100,genes:[],warnings:[]});assert.equal(f.snapshot.read.status,'pending');
 await f.settle(3,new Error('offline again'),true);const last=f.snapshot.read.retry;await f.unmount();await act(async()=>last());assert.equal(f.requests.length,4);
}));
test('detail validates receipts and distinguishes successful advisories from failed transport',()=>mounted(async f=>{
 const invalid=[{genome:'hg19'},{chrom:'chr2'},{size:101},{genes:[{start:5,end:101}]},{genes:[{start:5,end:5}]},{warnings:[{}]},{bins:[{start:0,end:10,coverage:2,geneCount:1}]}];
 for(let index=0;index<invalid.length;index++){
  await f.settle(index,{genome:'hg38',chrom:'chr1',size:100,genes:[],warnings:[],...invalid[index]});
  assert.equal(f.snapshot.read.status,'failed');assert.equal(f.snapshot.overview,null);
  await act(async()=>f.snapshot.read.retry());assert.equal(f.requests.length,index+2);
 }
 await f.settle(invalid.length,{genome:'hg38',chrom:'chr1',size:100,genes:[],bins:[],warnings:['No gene annotation track is available for this assembly.'],truncated:false});
 assert.equal(f.snapshot.read.status,'ready');assert.match(f.text(),/0 returned gene regions/);assert.match(f.text(),/No gene annotation track is available/);assert.doesNotMatch(f.text(),/Loading chromosome|read failed/);
}));
test('actual short-chromosome producer empty bins remain valid without admitting empty gene intervals',()=>{
 const summary=summarizeChromosomeGenes([],4),receipt={genome:'hg38',chrom:'short',size:4,...summary,warnings:[]};
 assert.equal(summary.bins.length,128);assert.ok(summary.bins.some(bin=>bin.start===bin.end));
 assert.equal(validateChromosomeOverview(receipt,{genome:'hg38',chrom:'short',size:4}),receipt);
 const occupied=summarizeChromosomeGenes([{name:'Observed',start:10,end:20}],100),occupiedReceipt={genome:'hg38',chrom:'short',size:100,...occupied,warnings:[]};
 assert.ok(occupied.bins.some(bin=>bin.start===bin.end&&bin.geneCount>0&&bin.coverage===0));
 assert.equal(validateChromosomeOverview(occupiedReceipt,{genome:'hg38',chrom:'short',size:100}),occupiedReceipt);
 assert.throws(()=>validateChromosomeOverview({...receipt,genes:[{start:1,end:1}]},{genome:'hg38',chrom:'short',size:4}));
 assert.throws(()=>validateChromosomeOverview({...receipt,bins:[{start:1,end:1,coverage:1,geneCount:0}]},{genome:'hg38',chrom:'short',size:4}));
});
