import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,useState} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const informationContext=await actualJsxCompiler()(new URL('../src/ScenePresentationContext.jsx',import.meta.url));
const broadMotifsURL=await actualJsxCompiler({aliases:new Map([[new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,informationContext]])})(new URL('../src/BroadAutomaticMotifs.jsx',import.meta.url));
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const overflowFile=new URL('../src/SceneOverflowChoice.jsx',import.meta.url);
const overflowSource=(await readFile(overflowFile,'utf8')).replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,overflowFile).href:pathToFileURL(require.resolve(specifier)).href)}`);
const actualOverflowURL='data:text/javascript;base64,'+Buffer.from((await transform(overflowSource,{loader:'jsx',format:'esm'})).code).toString('base64');
const cards=[];
// The browser portal and unrelated renderer leaves are isolated. Both producer
// and card execute their production bodies and hooks in the mounted Fiber tree.
async function load(file,extra=''){
 let source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
 source=source.replace("import BroadAutomaticMotifs from './BroadAutomaticMotifs.jsx';",'import BroadAutomaticMotifs from '+JSON.stringify(broadMotifsURL)+';').replace("import {Html,SceneViewInformation} from './ScenePresentationContext.jsx';",`const Html=()=>null;import {SceneViewInformation} from ${JSON.stringify(informationContext)};`).replace("import {Html} from './ScenePresentationContext.jsx';",'const Html=()=>null;')
  .replace("import Line from './StableLine.jsx';",'const Line=()=>null;')
  .replace("import AtlasGeneBands from './AtlasGeneBands.jsx';",'const AtlasGeneBands=()=>null;')
  .replace("import {useAtlasGenes} from './use-atlas-genes.js';",'const useAtlasGenes=()=>({});')
  .replace("import OverflowChoice from './SceneOverflowChoice.jsx';",`import OverflowChoice from ${JSON.stringify(actualOverflowURL)};`)
  .replace(/from "([^"\n]+)"|from '([^'\n]+)'/g,(_,double,single)=>{const path=double||single;return `from ${JSON.stringify(path.startsWith('data:')?path:path.startsWith('.')?new URL('../src/'+path,import.meta.url).href:pathToFileURL(require.resolve(path)).href)}`;});
 const {code}=await transform(source+'\n'+extra,{loader:'jsx',format:'esm'});
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const {ReferenceHighlightMarks}=await load('SceneChromosomeRenderers.jsx','export {ReferenceHighlightMarks};');
const {SceneRecordCard}=await load('SceneAnnotations.jsx');
function nodes(node){if(Array.isArray(node))return node.flatMap(nodes);if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){return Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null?'':String(node);}

for(const vertical of [false,true])test(`mounted ${vertical?'atlas':'horizontal'} highlight click shows saved label in actual record card`,async()=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,oldWindow=globalThis.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();
 const canvas={width:100,height:100},root=createRoot(canvas),selected=[];let scene;
 const anchor={domain:'project',kind:'interval',assembly:'custom',contig:'local',start:2,end:8};
 function Harness({label}){
  const [record,setRecord]=useState(null),annotation={id:'saved-highlight',kind:'highlight',start:2,end:8,label,anchor};
  const state={genome:'custom',chrom:'local',start:1000,sequence:'A'.repeat(20),annotations:[annotation]};
  return React.createElement(React.Fragment,null,
   React.createElement(ReferenceHighlightMarks,{state,chrom:'local',size:20,length:22,vertical,workspaceId:'workspace',onSelect:record=>{selected.push(record);setRecord(record);}}),
   record&&React.createElement(SceneRecordCard,{record,position:[0,0,0],Html:({children})=>{cards.push(children);return null;}}));
 }
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:current=>{scene=current.scene;}});
  for(const label of ['Highlight','Renamed saved region','']){
   await act(async()=>root.render(React.createElement(Harness,{label})));
   let mark;scene.traverse(node=>{if(node.isMesh&&node.__r3f?.handlers.onClick)mark=node;});assert.ok(mark);
   cards.length=0;await act(async()=>mark.__r3f.handlers.onClick({point:new THREE.Vector3(),ctrlKey:false,stopPropagation(){}}));
   const heading=cards.flatMap(nodes).find(node=>node.type==='strong');assert.ok(heading);assert.equal(text(heading),label||'Highlight');
   const record=selected.at(-1);assert.equal(record.kind,'Annotation');assert.equal(record.label,label);assert.equal(record.id,'saved-highlight');assert.equal(record.anchor,anchor);
   assert.deepEqual(record.inspectionTarget,{type:'saved-annotation',workspaceId:'workspace',annotationId:'saved-highlight'});assert.deepEqual([record.start,record.end],[1002,1008]);
  }
 }finally{try{await act(async()=>root.unmount());}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}}
});
