import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction,reverseComplement} from '../shared/model.js';

const require=createRequire(import.meta.url),url=new URL('../src/InlineSequenceEditor.jsx',import.meta.url);
let source=await readFile(url,'utf8');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,path)=>path.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(path,path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));
source+='\nfunction native(...args){return globalThis.__selectAllHost.create(...args);}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});
const {default:Editor}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const content=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):'';

async function mounted(strand,run){
 const names=['IS_REACT_ACT_ENVIRONMENT','localStorage','document','window','__selectAllHost'];
 const previous=new Map(names.map(key=>[key,{exists:Object.hasOwn(globalThis,key),value:globalThis[key]}]));
 const nodes=new Set(),storage=new Map(),calls=[],errors=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
 globalThis.document=Object.assign(new EventTarget(),{activeElement:null});globalThis.window=new EventTarget();
 function Host({tag,...props}){
  const saved=useRef(null);if(!saved.current)saved.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),isConnected:false,ownerDocument:document,selectionStart:0,selectionEnd:0,value:'',focus(){document.activeElement=this;this.props.onFocus?.({target:this,currentTarget:this});},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}});
  const node=saved.current;
  useLayoutEffect(()=>{node.props=props;if(props.value!==undefined)node.value=props.value;});
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);if(typeof props.ref==='function')props.ref(node);else if(props.ref)props.ref.current=node;return()=>{node.isConnected=false;nodes.delete(node);if(typeof props.ref==='function')props.ref(null);else if(props.ref?.current===node)props.ref.current=null;};},[props.ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 globalThis.__selectAllHost={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};
 const dna=('AACGT'.repeat(122)).slice(0,609),load={id:'load',type:'load',payload:{genome:'custom',chrom:'editor-synthetic',start:0,sequence:dna,source:'SIMULATED'}},state=applyAction(initialState(),load);
 let props={state,strand,range:{start:250,end:250},recoveryKey:`select-all-${strand}`,userId:'select-all-actor',isLive:true,onRange(){},onEdit:async(payload,options)=>{calls.push({payload,options});return {};},onError:error=>errors.push(error)};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Editor,props)));};
 const input=()=>[...nodes].find(node=>node.props['aria-label']==='Edit DNA bases directly');
 const summary=()=>[...nodes].map(node=>content(node.props.children)).join(' ');
 const event=(extra={})=>({target:input(),currentTarget:input(),nativeEvent:{},defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...extra});
 try{
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await act(async()=>input().focus());
  await run({input,summary,event,render,calls,errors,nodes,dna,state,get props(){return props;}});
 }finally{
  if(root)await act(async()=>root.unmount());
  for(const [key,value]of previous){if(value.exists)globalThis[key]=value.value;else delete globalThis[key];}
 }
}

for(const strand of ['+','-'])test(`${strand}: Select All declares609 intended bases while rendering200 and copies displayed orientation`,()=>mounted(strand,async f=>{
 assert.equal(f.input().value.length,200);
 const select=f.event({key:'a',metaKey:true});await act(async()=>f.input().props.onKeyDown(select));
 assert.equal(select.defaultPrevented,true,'native200-character default is replaced by explicit logical whole-sequence scope');
 assert.match(f.summary(),/609 bases selected/i);assert.match(f.summary(),/whole.*sequence/i);
 assert.equal(f.input().value.length,200,'no render-budget increase');
 const copied=[],copy=f.event({clipboardData:{setData:(format,value)=>copied.push({format,value})}});
 await act(async()=>f.input().props.onCopy(copy));
 assert.equal(copy.defaultPrevented,true);assert.deepEqual(copied,[{format:'text/plain',value:strand==='-'?reverseComplement(f.dna):f.dna}]);
 assert.equal(f.calls.length,0);assert.deepEqual(f.errors,[]);
}));
