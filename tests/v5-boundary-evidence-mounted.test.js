import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {normalizeEvidence} from '../shared/evidence.js';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';

// Actual SequenceTracks, hooks and children; controlled native hosts are not
// browser painting, native hit-testing, navigation or GPU evidence.
test('mounted SVG keeps boundary coordinates and ordinary inspection exact',async()=>{
 const projectionScheduler=createProjectionTestScheduler();
 const previous={window:globalThis.window,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT,__boundaryHost:globalThis.__boundaryHost},nodes=new Set();let root;
 const Native=forwardRef(function Native({tag,...props},ref){
  const stable=useRef(null);if(!stable.current){const attrs=new Map();stable.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),hidden:false,style:{},getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,String(value)),removeAttribute:key=>attrs.delete(key)});}
  const node=stable.current;node.props=props;
  useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);
  useLayoutEffect(()=>{const cleanup=typeof ref==='function'?ref(node):undefined;if(ref&&typeof ref==='object')ref.current=node;return()=>{if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__boundaryHost=(tag,props,...children)=>React.createElement(typeof tag==='string'?Native:tag,typeof tag==='string'?{...props,tag}:props,...children);
 try{
  const url=new URL('../src/SequenceTracks.jsx',import.meta.url),require=createRequire(import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);source+='\nconst capture=globalThis.__boundaryHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'}),Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const feature=normalizeEvidence({chrom:'SIMULATED',chromStart:10,chromEnd:10,name:'Boundary event'},{assembly:'custom',chrom:'SIMULATED',track:'events',family:'interval',format:'bed',sourceVersion:'v1'}),before=structuredClone(feature),selected=[];
  const state={genome:'custom',chrom:'SIMULATED',start:0,sequence:'A'.repeat(20),annotations:[],overlays:{}},track={id:'events',kind:'custom',type:'bed',features:[feature],viewportCoverage:{sourceEnd:20}},data={genome:state.genome,chrom:state.chrom,start:0,sequence:state.sequence,tracks:[track]};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Component,{projectionScheduler,workspaceId:'working',userId:'actor',state,data,view:{center:15,span:10},peers:[],onSelect:(record,options)=>selected.push({record,options}),onHover(){},onRange(){}})));
  await projectionScheduler.drain();
  const hit=[...nodes].find(node=>node.props.className==='track-feature');assert.ok(hit,'left-boundary event must actually render');assert.match(hit.props['aria-label'],/inter-base boundary 10/);
  hit.props.onKeyDown({key:'Enter',preventDefault(){}});assert.equal(selected.length,1);assert.equal(selected[0].record.id,feature.id);assert.equal(selected[0].record.start,10);assert.equal(selected[0].record.end,10);assert.equal(selected[0].record.anchor.kind,'boundary');assert.equal(selected[0].options.zoom,false);
  assert.ok([...nodes].some(node=>node.tagName==='RECT'&&node.props.width===2),'minimum visual width is pixels, not a fabricated genomic base');assert.deepEqual(feature,before);
 }finally{if(root)await act(async()=>root.unmount());for(const [key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
