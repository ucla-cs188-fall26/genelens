import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/AnnotationManager.jsx',import.meta.url),'utf8');
const body=`import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};`+
 source.slice(source.indexOf('export function AnnotationManager('))
 .replace('return <section className="annotation-manager"','capture(<section className="annotation-manager"')
 .replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
let capture;export function setup(fn){capture=fn;}
const annotationCoordinates=()=>'';
const AnnotationIntervalFields='interval-fields';const AnchoredNoteEditor='note-editor';
${body}`,{loader:'jsx',format:'esm'});
const actual=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

// Actual manager hooks and returned child elements; child editor bodies are not
// mounted here. Composed draft/focus controls are required before product freeze.
async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree;
 actual.setup(value=>{tree=value;});
 const calls=[],annotations=Array.from({length:51},(_,i)=>({id:`a${i}`,kind:'text',label:`Annotation ${i+1}`,start:i,end:i+1}));
 const state={genome:'custom',chrom:'construct',sequence:'A'.repeat(100),view:{strand:'+'},annotations,deletedAnnotations:[]};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const result=[];function visit(node){if(!node||typeof node!=='object')return;result.push(node);for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(tree);return result;};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(actual.AnnotationManager,{state,workspaceId:'w',userId:'u',range:{start:1,end:2},onFocus:(...args)=>calls.push(args),onAction(){throw Error('Presentation must not mutate');}})));
  await run({nodes,calls,annotations});
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('complete 51-row input does not eagerly construct every row editor',()=>fixture(async f=>{
 assert.equal(f.annotations.length,51);
 assert.ok(f.nodes().filter(n=>n.type==='note-editor').length<=1,'compact roster must not eagerly mount all note editors');
 assert.ok(f.nodes().filter(n=>n.type==='article').length<=50,'roster page remains bounded without truncating original input');
 assert.equal(f.annotations.at(-1).id,'a50');
}));

test('explicit Frame action uses original annotation with zoom true without modifier chord',()=>fixture(async f=>{
 const frame=f.nodes().find(n=>n.type==='button'&&(n.props.children==='Frame'||n.props['aria-label']==='Frame Annotation 1'));
 assert.ok(frame,'framing must have an explicit visible action');
 await act(async()=>frame.props.onClick({ctrlKey:false,metaKey:false}));
 assert.deepEqual(f.calls,[[f.annotations[0],{zoom:true}]]);
}));
