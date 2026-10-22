import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction,reverseComplement} from '../../shared/model.js';

const require=createRequire(import.meta.url),url=new URL('../../src/InlineSequenceEditor.jsx',import.meta.url);
let source=await readFile(url,'utf8');
const feedbackUrl=new URL('../../src/EditFeedback.js',import.meta.url);
let feedbackSource=await readFile(feedbackUrl,'utf8');
feedbackSource=feedbackSource.replace(/^import .* from ['"](.+)['"];$/gm,(line,path)=>line.replace(path,path.startsWith('.')?new URL(path,feedbackUrl).href:pathToFileURL(require.resolve(path)).href)).replaceAll('React.createElement','native');
feedbackSource+='\nfunction native(...args){return globalThis.__undoEditorHost.create(...args);}';
const feedbackModule='data:text/javascript;base64,'+Buffer.from(feedbackSource).toString('base64');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,path)=>path.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(path,path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href));
source=source.replace(feedbackUrl.href,feedbackModule);
// Explicit compatibility utility for tests whose original gesture was local to
// the bounded presentation context. Native textarea offsets themselves remain
// global; callers must opt into conversion rather than silently remapping DOM.
source=source.replace('  const visible = sequence.slice(windowStart, windowStart + 200);',
 '  const visible = sequence.slice(windowStart, windowStart + 200);globalThis.__undoEditorHost.nativeWindowStart=windowStart;');
source+='\nfunction native(...args){return globalThis.__undoEditorHost.create(...args);}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});
const {default:Editor}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const content=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):'';

export async function mountedUndoEditor(strand,run,{length=609,wrap=null}={}){
 const names=['IS_REACT_ACT_ENVIRONMENT','localStorage','document','window','__undoEditorHost'];
 const previous=new Map(names.map(key=>[key,{exists:Object.hasOwn(globalThis,key),value:globalThis[key]}]));
 const nodes=new Set(),storage=new Map(),calls=[],errors=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
 globalThis.document=Object.assign(new EventTarget(),{activeElement:null});globalThis.window=new EventTarget();
 function Host({tag,...props}){
  const saved=useRef(null);if(!saved.current)saved.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),isConnected:false,ownerDocument:document,selectionStart:0,selectionEnd:0,value:'',focus(){document.activeElement=this;this.props.onFocus?.({target:this,currentTarget:this});},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}});
  const node=saved.current;
  useLayoutEffect(()=>{node.props=props;if(props.value!==undefined)node.value=props.value;});
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);if(typeof props.ref==='function')props.ref(node);else if(props.ref)props.ref.current=node;return()=>{node.isConnected=false;nodes.delete(node);if(typeof props.ref==='function')props.ref(null);else if(props.ref?.current===node)props.ref.current=null;};},[props.ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 globalThis.__undoEditorHost={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};
 const dna=('AACGT'.repeat(Math.ceil(length/5))).slice(0,length),load={id:'load',type:'load',payload:{genome:'custom',chrom:'editor-synthetic',start:0,sequence:dna,source:'SIMULATED'}},state=applyAction(initialState(),load);
 let props={state,strand,range:{start:Math.min(250,length),end:Math.min(250,length)},recoveryKey:`select-all-${strand}`,userId:'select-all-actor',isLive:true,onRange(){},onEdit:async(payload,options)=>{calls.push({payload,options});return {};},onError:error=>errors.push(error)};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(wrap?wrap(Editor,props):React.createElement(Editor,props)));};
 const input=()=>[...nodes].find(node=>node.props['aria-label']==='Edit DNA bases directly');
 const summary=()=>[...nodes].map(node=>content(node.props.children)).join(' ');
 const event=(extra={})=>({target:input(),currentTarget:input(),nativeEvent:{},defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...extra});
 try{
  root=createRoot({width:20,height:20});await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await act(async()=>input().focus());
  await run({input,summary,event,render,calls,errors,nodes,dna,state,storage,nativeDisplayOffset:local=>globalThis.__undoEditorHost.nativeWindowStart+local,async unmount(){await act(async()=>root.unmount());root=null;},get props(){return props;}});
 }finally{
  if(root)await act(async()=>root.unmount());
  for(const [key,value]of previous){if(value.exists)globalThis[key]=value.value;else delete globalThis[key];}
 }
}


