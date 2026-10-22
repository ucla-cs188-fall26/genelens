// Actual renderer + actual useAtlasGenes; captured native JSX, not browser geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);let serial=0;
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]);
async function mounted(run,{component='Chromosomes',extra={}}={}){
 const previous={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT,capture:globalThis.__atlasRecovery},requests=[];let root;
 const state={genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',annotations:[],overlays:{}};
 let props={state,chromosomes:[{name:'chr1',size:100},{name:'chr2',size:200}],view:{center:2},onHover(){},onSelect(){},onChromosome(){},...extra};
 const capture={};globalThis.__atlasRecovery=capture;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));
 try{
  const url=new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return path.includes('ScenePresentationContext')?'const Html="test-html";':`const ${binding}="test-child";`;
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+=`\nconst owner=globalThis.__atlasRecovery;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=${component}(props);return null;}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#atlas-recovery-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  await run({requests,state,render,find:p=>nodes(capture.tree).find(p),text:()=>text(capture.tree),settle:async(index,value,ok=true)=>act(async()=>requests[index].resolve({ok,json:async()=>value}))});
 }finally{try{if(root)await act(async()=>root.unmount());}finally{globalThis.fetch=previous.fetch;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;if(previous.capture===undefined)delete globalThis.__atlasRecovery;else globalThis.__atlasRecovery=previous.capture;}}
}
test('failed atlas genes have explicit same-source retry without refetching a ready sibling',()=>mounted(async f=>{
 const before=structuredClone(f.state);assert.equal(f.requests.length,2,'bounded initial workers');
 await f.settle(0,{error:'Offline gene service'},false);await f.settle(1,{genome:'hg38',chrom:'chr2',size:200,genes:[]});
 assert.match(f.text(),/Genes unavailable/);assert.doesNotMatch(f.text(),/Loading genes/);
 const retry=f.find(n=>n.type==='button'&&text(n)==='Retry genes for chr1');assert.ok(retry,'failed chromosome offers explicit recovery without navigation');
 await act(async()=>{retry.props.onClick();});assert.equal(f.requests.length,3);assert.match(f.requests[2].url,/chrom=chr1/);
 await f.settle(2,{genome:'hg38',chrom:'chr1',size:100,genes:[]});
 assert.equal(f.requests.filter(r=>String(r.url).includes('chrom=chr2')).length,1,'ready sibling retained');assert.doesNotMatch(f.text(),/Genes unavailable|Loading genes/);assert.deepEqual(f.state,before);
}));
test('chromosome overview distinguishes completed empty evidence from loading or unavailable',()=>mounted(async f=>{
 assert.doesNotMatch(f.text(),/loading or unavailable/i,'successful zero-record receipt is not pending or failed');
 assert.match(f.text(),/0.*gene|no.*returned|no.*displayed/i);assert.match(f.text(),/does not imply absent genes/i);
},{component:'ChromosomeOverview',extra:{chromosomeOverview:{genome:'hg38',chrom:'chr1',size:100,genes:[],warnings:[],truncated:false}}}));
