import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useImperativeHandle,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const cases=[['models.pretrained','TrainingPanel.jsx','pretrained'],['models.train','TrainingPanel.jsx','train'],['models.generate','TrainingPanel.jsx','generate'],['protein.existing','AlphaFoldPanel.jsx','existing'],['protein.similarity','AlphaFoldPanel.jsx','similarity'],['protein.predict','AlphaFoldPanel.jsx','predict']];
function all(node,result=[]){if(!node||typeof node!=='object')return result;if(node.type)result.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>all(child,result));else if(value&&typeof value==='object')all(value,result);return result;}
function attribute(node,name){return node.openingElement.attributes.find(item=>item.type==='JSXAttribute'&&item.name.name===name);}
let serial=0;
async function fixture(id,file,key,{disabled=false,interrupt=false,strict=false}={}){
 const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8'),ast=all(parse(source,{sourceType:'module',plugins:['jsx']}));
 const declaration=ast.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='destinations'));assert.equal(declaration.length,1);
 if(file==='AlphaFoldPanel.jsx'||file==='TrainingPanel.jsx')assert.ok(source.slice(declaration[0].start,declaration[0].end).includes(`useScientificDestination('${id}',{ready:selectedTask==='${key}'})`));
 else assert.match(source.slice(declaration[0].start,declaration[0].end),new RegExp(`useScientificDestination\\('${id.replace('.','\\.')}\\'\\)`));
 const elements=ast.filter(node=>node.type==='JSXElement'),fields=elements.filter(node=>['input','textarea'].includes(node.openingElement.name.name)&&source.slice(attribute(node,'ref')?.start??0,attribute(node,'ref')?.end??0)===`ref={destinations.${key}.fieldRef}`),headings=elements.filter(node=>attribute(node,'data-scientific-destination')?.value?.value===id&&!attribute(node,'data-scientific-unavailable'));
 assert.equal(fields.length,1,'one actual existing task field');assert.equal(headings.length,1,'one actual task landmark');assert.equal(source.slice(attribute(headings[0],'ref').start,attribute(headings[0],'ref').end),`ref={destinations.${key}.headingRef}`);assert.equal(source.slice(attribute(headings[0],'tabIndex').start,attribute(headings[0],'tabIndex').end),'tabIndex={-1}');
 const snapshots=[],focuses=[],listeners=new Map(),token='__scientificField'+(++serial),previous=globalThis.IS_REACT_ACT_ENVIRONMENT,priorDocument=globalThis.document;let mutations=0;
 const document={activeElement:{name:'invoker'},addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);}};
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({isConnected:true,focus(){focuses.push(tag);}}),[]);node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);snapshots.push({tag,props});return null;});
 globalThis[token]={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const definitions=`const selectedTask=${JSON.stringify(key)};const destinationsDecl=0;${source.slice(declaration[0].start,declaration[0].end)}const pretrainedPrompt='PRESERVED PROMPT',pretrainedBusy=disabled,readOnly=disabled,config='PRESERVED CONFIG',functionText='PRESERVED FUNCTION',accession='PRESERVED ACCESSION',protein='PRESERVED PROTEIN',sequence='PRESERVED SEQUENCE';const pretrainedInputIntent=mutate,setPretrainedPrompt=mutate,setConfig=mutate,setFunctionText=mutate,changeAccession=mutate,setProtein=mutate,setSequenceLinked=mutate,setSequence=mutate,importSequence={invalidate:mutate},importDataset={invalidate:mutate};`;
 const body=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useScientificDestination} from ${JSON.stringify(new URL('../src/scientific-destination-context.js',import.meta.url).href)};const native=globalThis[${JSON.stringify(token)}].create;export default function View({disabled,mutate}){${definitions}return <>${source.slice(headings[0].start,headings[0].end)}${source.slice(fields[0].start,fields[0].end)}</>;}`;
 let root;
 try{
  const {code}=await transform(body,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  let resolveLazy;const Lazy=React.lazy(()=>new Promise(resolve=>{resolveLazy=resolve;})),request={id,token:{},isCurrent:()=>true},owner={},panel=id.startsWith('models.')?'training':'alphafold';
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const content=React.createElement(ScientificDestinationProvider,{request,open:true,panel,owner},React.createElement(React.Suspense,{fallback:null},React.createElement(Lazy,{disabled,mutate:()=>{mutations++;}})));
  await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,content):content));assert.deepEqual(focuses,[],'lazy target not yet mounted');assert.equal(listeners.size,3);
  if(interrupt)listeners.get('keydown')({type:'keydown',isTrusted:true,target:{name:'new intent'}});
  await act(async()=>resolveLazy({default:View}));
  assert.deepEqual(focuses,interrupt?[]:[disabled&&id==='models.pretrained'?'h3':fields[0].openingElement.name.name]);assert.equal(mutations,0,'opening/focusing must not invoke any field mutation or scientific action');
  assert.ok(snapshots.find(node=>node.props.value?.startsWith('PRESERVED ')),'actual existing field retains its value');assert.equal(listeners.size,0);
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[token];if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
}
for(const [id,file,key]of cases)test(`${id} resolves to its actual existing field after lazy mount`,()=>fixture(id,file,key));
test('disabled pretrained field uses only its matching heading',()=>fixture(...cases[0],{disabled:true}));
test('intervening user intent cancels actual lazy destination focus',()=>fixture(...cases[4],{interrupt:true}));
test('controlled StrictMode lazy mount consumes destination once',()=>fixture(...cases[1],{strict:true}));
test('actual Drawer owner keeps equivalent fresh history props but retires real owner changes and ABA',async()=>{
 const source=await readFile(new URL('../src/ScientificToolDrawer.jsx',import.meta.url),'utf8'),declarations=all(parse(source,{sourceType:'module',plugins:['jsx']})).filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='destinationOwner'));
 assert.equal(declarations.length,1);const body=source.slice(declarations[0].start,declarations[0].end);
 let observed;const Component=Function('useMemo','useLayoutEffect','capture',`return function View({keyedPanelIdentity,annotationUserId,workspaceId,replayRevision,historyToken}){${body};useLayoutEffect(()=>capture(destinationOwner));return null;};`)(React.useMemo,React.useLayoutEffect,value=>{observed=value;});
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),base={keyedPanelIdentity:'panel-A',annotationUserId:'actor-A',workspaceId:'workspace-A',replayRevision:null,historyToken:{eventCount:5,headEventId:'event-5'}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async props=>act(async()=>root.render(React.createElement(Component,props)));await render(base);const first=observed;
  await render({...base,historyToken:{...base.historyToken}});assert.equal(observed,first,'ordinary App render reconstructs history object without changing owner');
  for(const patch of [{keyedPanelIdentity:'panel-B'},{annotationUserId:'actor-B'},{workspaceId:'workspace-B'},{replayRevision:2},{historyToken:{eventCount:6,headEventId:'event-5'}},{historyToken:{eventCount:5,headEventId:'event-6'}}]){
   const old=observed;await render({...base,...patch});assert.notEqual(observed,old);await render({...base,historyToken:{...base.historyToken}});assert.notEqual(observed,first,'return to same scalar values does not revive original committed owner');
  }
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
