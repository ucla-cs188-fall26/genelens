import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState,reverseComplement} from '../shared/model.js';
const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');
const render=source.indexOf('  return endPhaseRender(phaseRender,<section');
// Extract the actual named editor's callbacks, not a frozen spelling of their
// bodies. Blur now also retires whole-sequence clipboard scope.
const {parse}=require('@babel/parser'),editors=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name.name==='textarea'&&node.attributes.some(attribute=>attribute.name?.name==='aria-label'&&attribute.value?.value==='Edit DNA bases directly'))editors.push(node);for(const child of Object.values(node))if(Array.isArray(child))child.forEach(walk);else if(child&&typeof child==='object')walk(child);}
walk(parse(source,{sourceType:'module',plugins:['jsx']}));assert.equal(editors.length,1);
const callback=name=>{const attributes=editors[0].attributes.filter(attribute=>attribute.name?.name===name);assert.equal(attributes.length,1);const expression=attributes[0].value.expression;return source.slice(expression.start,expression.end);};
const focus=callback('onFocus'),blur=callback('onBlur');
assert.ok(render>0&&focus&&blur);
source=source.slice(0,render)+`  inspection={windowStart,visible,visibleBounds,focus:(${focus}),blur:(${blur}),setSaving,setBulk};return null;\n}\nexport let inspection;`;
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function fixture(run){
 const keys=['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'],originals=new Map(keys.map(key=>[key,{present:Object.hasOwn(globalThis,key),value:globalThis[key]}])),values=new Map();
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 globalThis.window={addEventListener(){},removeEventListener(){}};globalThis.document={querySelectorAll:()=>[],querySelector:()=>null};
 const canvas={width:20,height:20},root=createRoot(canvas),sequence='ACGT'.repeat(30);
 let props={state:{...initialState(),genome:'custom',chrom:'A',start:1000,sequence,reference:sequence},range:{start:2,end:4},strand:'-',viewport:{center:1060},focusToken:1,recoveryKey:'camera-intent',userId:'u',onError:()=>{}};
 let key='A';
 const update=async(patch={},nextKey=key)=>{props={...props,...patch};key=nextKey;await act(async()=>root.render(React.createElement(editor.default,{...props,key})));};
 const invoke=async(name,...args)=>act(async()=>editor.inspection[name](...args));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await update();await run({update,invoke,sequence,get current(){return editor.inspection;},get props(){return props;}});}
 finally{try{await act(async()=>root.unmount());}finally{for(const [key,item] of originals){if(item.present)globalThis[key]=item.value;else delete globalThis[key];}}}
}
test('actual mounted reverse44 window survives blur, save gates and null broad/foreign viewport reentry',()=>fixture(async f=>{
 assert.equal(f.current.windowStart,76);assert.equal(f.current.visible,reverseComplement(f.sequence).slice(76));assert.equal(f.current.visible.length,44);
 const bounds={...f.current.visibleBounds},value=f.current.visible;
 await f.invoke('focus');await f.invoke('blur');assert.equal(f.current.visible,value);
 await f.invoke('setSaving',1);await f.invoke('setSaving',0);assert.equal(f.current.visible,value);
 await f.update({viewport:null,readOnly:true});await f.update({viewport:null,readOnly:true});await f.update({viewport:{center:1060},readOnly:false});
 assert.equal(f.current.windowStart,76);assert.equal(f.current.visible,value);assert.deepEqual(f.current.visibleBounds,bounds);
}));
test('actual idle camera pans follow while a focused pan waits and is consumed once on blur',()=>fixture(async f=>{
 const sequence='ACGT'.repeat(250);await f.update({state:{...f.props.state,sequence,reference:sequence},strand:'+',range:{start:2,end:4},focusToken:0,viewport:{center:1200}},'long-A');assert.equal(f.current.windowStart,100);
 await f.update({viewport:{center:1600}});assert.equal(f.current.windowStart,500);
 await f.invoke('focus');await f.update({viewport:{center:1800}});assert.equal(f.current.windowStart,500);
 await f.invoke('blur');assert.equal(f.current.windowStart,700);
 await f.invoke('focus');await f.invoke('blur');assert.equal(f.current.windowStart,700);
}));
test('actual new source identity gets its own camera window rather than old source intent',()=>fixture(async f=>{
 const sequence='TGCA'.repeat(250);await f.update({state:{...f.props.state,chrom:'B',start:5000,sequence,reference:sequence},range:{start:0,end:0},strand:'+',focusToken:0,viewport:{center:5600}},'B');assert.equal(f.current.windowStart,500);assert.deepEqual(f.current.visibleBounds,{start:5500,end:5700});
}));
