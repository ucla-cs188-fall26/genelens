// Actual AST-selected App request effect + actual chromosome renderer.
// State plumbing/native JSX capture only: not full App, browser geometry or provider proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),effects=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.name==='useEffect'&&app.slice(node.start,node.end).includes('/chromosome-overview?'))effects.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);}
walk(parse(app,{sourceType:'module',plugins:['jsx']}));assert.equal(effects.length,1,'exact actual request effect, not neighboring effects');
assert.match(app,/chromosomeOverview=\{matchingOverview\}/,'actual App feeds matched overview to scene');
const effect=app.slice(effects[0].start,effects[0].end);
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]);
async function mounted(run){
 const prior={capture:globalThis.__detailRecovery,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[],snapshot={};let root;
 let props={state:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',annotations:[],overlays:{}},historyIndex:null,wideTrackView:true,sceneLevel:'chromosome'};
 const service={React,snapshot,api:(path,body)=>new Promise((resolve,reject)=>requests.push({path,body,resolve,reject}))};globalThis.__detailRecovery=service;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return path.includes('ScenePresentationContext')?'const Html="test-html";':`const ${binding}="test-child";`;
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+=`\nconst {snapshot,api}=globalThis.__detailRecovery;const useEffect=React.useEffect;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted({state,historyIndex,wideTrackView,sceneLevel}){const [chromosomeOverview,setChromosomeOverview]=React.useState(null),[loadingOverview,setLoadingOverview]=React.useState(false);${effect};const matchingOverview=historyIndex===null&&chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom?chromosomeOverview:null;snapshot.loading=loadingOverview;snapshot.overview=matchingOverview;snapshot.tree=ChromosomeOverview({state,view:{center:2},chromosomes:[{name:state.chrom,size:100}],chromosomeOverview:matchingOverview,onHover(){},onSelect(){}});return null;}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#detail-recovery-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  await run({requests,snapshot,render,props:()=>props,text:()=>text(snapshot.tree),button:name=>nodes(snapshot.tree).find(n=>n.type==='button'&&text(n)===name),settle:async(index,value,reject=false)=>act(async()=>requests[index][reject?'reject':'resolve'](value))});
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
