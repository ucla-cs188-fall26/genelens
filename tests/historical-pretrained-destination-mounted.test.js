import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {initialState} from '../shared/model.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
test('actual historical TrainingPanel focuses its unavailable pretrained task explanation without executing or exposing a live prompt',async()=>{
 const url=new URL('../src/TrainingPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');const imports=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration'),key='__historicalPretrainedFocus',focused=[],nodes=new Set(),requests=[];
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,document:globalThis.document,window:globalThis.window,storage:globalThis.localStorage,fixture:globalThis[key]},storage=new Map();
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){focused.push(node);}}),[]);node.disabled=!!props.disabled;node.props=props;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[node]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[key]={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),api:async(...args)=>{requests.push(args);throw Error('No historical scientific/API request permitted');},download(){throw Error('Opening a task must not export');},useWorkspaceJobs:()=>({models:[],computations:[]}),workspaceJobs:{ensure(){},refresh(){throw Error('No job refresh from historical task');}}};
 for(const node of imports.reverse()){
  const spec=node.source.value,binding=source.slice(node.start,node.end).match(/^import\s+([\s\S]+?)\s+from/)[1];let replacement;
  if(spec==='lucide-react')replacement='const '+node.specifiers.map(item=>item.local.name+'=()=>null').join(',')+';';
  else if(spec.endsWith('.jsx'))replacement=`const ${binding}=()=>null;`;
  else if(spec==='./api.js'||spec==='./use-workspace-jobs.js')replacement=`const ${binding}=globalThis[${JSON.stringify(key)}];`;
  else replacement=`import ${binding} from ${JSON.stringify(spec.startsWith('.')?new URL(spec,url).href:pathToFileURL(require.resolve(spec)).href)};`;
  source=source.slice(0,node.start)+replacement+source.slice(node.end);
 }
 source+=`\nconst native=globalThis[${JSON.stringify(key)}].create;`;
 let root;const work={id:'historical-pretrained-work',state:initialState()},before=structuredClone(work);
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.document={activeElement:{},addEventListener(){},removeEventListener(){}};globalThis.window=new EventTarget();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};activateWorkspaceFieldActor('historical-pretrained-actor');
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'}),Panel=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(ScientificDestinationProvider,{request:{id:'models.pretrained',token:{},isCurrent:()=>true},open:true,panel:'training',owner:{}},React.createElement(Panel,{work,userId:'historical-pretrained-actor',readOnly:true,replaySnapshot:{key:'past',revision:3},onError:message=>{throw Error(message);},onCreate(){throw Error('No document creation');}}))));
  assert.equal(focused.length,1,'historical task needs its own actual rendered focus target');
  assert.equal(focused[0].props['data-scientific-destination'],'models.pretrained');assert.equal(focused[0].props.tabIndex,-1);
  assert.equal([...nodes].some(node=>node.props.id==='pretrained-prompt'),false,'historical task must not manufacture a live prompt');
  const text=value=>typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
  assert.match([...nodes].map(node=>text(node.props.children)).join(' '),/No current conversation is shown or executed in replay/);
  assert.deepEqual(requests,[]);assert.deepEqual(work,before);
 }finally{if(root)await act(async()=>root.unmount());activateWorkspaceFieldActor(null);for(const [name,value]of [['IS_REACT_ACT_ENVIRONMENT',previous.act],['document',previous.document],['window',previous.window],['localStorage',previous.storage],[key,previous.fixture]])if(value===undefined)delete globalThis[name];else globalThis[name]=value;}
});
