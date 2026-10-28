import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useImperativeHandle,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {SettingsDestinationProvider} from '../src/settings-destination-context.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
function walk(node,out=[]){if(!node||typeof node!=='object')return out;if(node.type)out.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,out));else if(value&&typeof value==='object')walk(value,out);return out;}
const attribute=(node,name)=>node.openingElement.attributes.find(item=>item.name?.name===name);
const cases=[['settings.motifs','motifDestination'],['settings.orfs','orfDestination'],['settings.guides','guideDestination'],['settings.primers','primerDestination'],['settings.transcript','transcriptDestination']];
async function fixture(id,key,{lazy=false,interrupt=false,empty=false,open=true,ownerABA=false}={}){
 const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']}));
 const declarations=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='motifDestination'));assert.equal(declarations.length,1);
 assert.ok(declarations[0].start<source.indexOf('if(!presentationVisible)return'),'hooks remain unconditional across hide/show');
 const elements=nodes.filter(node=>node.type==='JSXElement'),ref=`ref={${key}.fieldRef}`,fields=elements.filter(node=>{const a=attribute(node,'ref');return a&&source.slice(a.start,a.end)===ref;});assert.equal(fields.length,1);
 const emptyHeading=elements.find(node=>attribute(node,'data-settings-destination')?.value?.value==='settings.transcript'&&node.openingElement.name.name==='p');assert.ok(emptyHeading);
 // Mount the actual unique hook declaration and original existing native field;
 // no controller/scientific worker replacement is claimed by this host adapter.
 const jsx=empty?source.slice(emptyHeading.start,emptyHeading.end):source.slice(fields[0].start,fields[0].end),token='__settingsFields'+(++serial),focuses=[],snapshots=[],listeners=new Map();let mutations=0,root;
 const priorDocument=globalThis.document,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;const document={activeElement:{},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({isConnected:true,focus(){focuses.push(tag);}}),[]);node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);snapshots.push({tag,props});return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[token]={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const body=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useSettingsDestination} from ${JSON.stringify(new URL('../src/settings-destination-context.js',import.meta.url).href)};const native=globalThis[${JSON.stringify(token)}].create;export default function View({mutate}){${source.slice(declarations[0].start,declarations[0].end)}const settings={motifs:false,orfs:false,guides:false,primers:false},update=mutate,setPreferredTranscript=mutate,transcripts=[{id:'TX-A',name:'Original transcript',version:'v1',strand:'-'}],preferredTranscript='TX-A',transcriptSelectionKey=model=>model.id;return <>${jsx}</>;}`;
  const {code}=await transform(body,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#'+serial)).default;
  let resolve;const Lazy=React.lazy(()=>new Promise(value=>{resolve=value;})),owner={},request={id,token:{},isCurrent:()=>true};const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async owner=>act(async()=>root.render(React.createElement(SettingsDestinationProvider,{request,open,owner,panel:settingsDestinationPanel(id)},React.createElement(React.Suspense,{fallback:null},React.createElement(lazy?Lazy:View,{mutate:()=>mutations++})))));
  await render(owner);
  if(lazy){assert.deepEqual(focuses,[]);if(interrupt)listeners.get('keydown')({type:'keydown',isTrusted:true});if(ownerABA){await render({});await render(owner);}await act(async()=>resolve({default:View}));}
  assert.deepEqual(focuses,!open||interrupt||ownerABA?[]:[empty?'p':id==='settings.transcript'?'select':'input']);assert.equal(mutations,0,'arrival must not enable, configure, run or select a transcript');
  if(!empty&&id!=='settings.transcript')assert.equal(snapshots.find(node=>node.tag==='input').props.checked,false,'default-off setting stays off');
  assert.equal(listeners.size,0);
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[token];if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
for(const [id,key]of cases)test(`${id} focuses original control without changing settings`,()=>fixture(id,key));
test('missing transcript models focus truthful explanation rather than fabricate selection',()=>fixture('settings.transcript','transcriptDestination',{empty:true}));
test('lazy settings target arrives once; intervening trusted input cancels it',async()=>{await fixture(...cases[1],{lazy:true});await fixture(...cases[1],{lazy:true,interrupt:true});});
test('closed/default-off destination provider does not focus or install listeners',()=>fixture(...cases[0],{open:false}));
test('actual provider owner ABA cannot revive an unresolved settings request',()=>fixture(...cases[2],{lazy:true,ownerABA:true}));

async function mountedOriginalLayoutAnchor(){
 const nativeNodes=new Set(),focuses=[],listeners=new Map(),previousDocument=globalThis.document;let mutations=0;
 globalThis.document={activeElement:{},addEventListener:(type,callback)=>listeners.set(type,callback),removeEventListener:(type,callback)=>{if(listeners.get(type)===callback)listeners.delete(type);}};
 const hostFactory=()=>{
  const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({tag,isConnected:true,focus(){focuses.push(this);}}),[]);node.props=props;node.disabled=!!props.disabled;useImperativeHandle(ref,()=>node,[node]);useLayoutEffect(()=>{nativeNodes.add(node);return()=>{node.isConnected=false;nativeNodes.delete(node);};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
  return {create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),get nodes(){return [...nativeNodes];},snapshot:()=>({children:[...nativeNodes].map(node=>({type:node.tag,props:node.props}))})};
 };
 try{await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:317}},onChange:()=>mutations++},async({env})=>{
  assert.equal(env.nativeNodes().filter(node=>node.props['data-settings-destination']==='settings.layout').length,1,'one actual layout heading remains');
  assert.equal(env.nativeNodes().filter(node=>node.props['data-settings-control']==='settings.layout.properties-width').length,1,'one original width focus target remains');
  assert.deepEqual(focuses.map(node=>node.tag),['input']);assert.equal(mutations,0);assert.equal(focuses[0].props.value,317);assert.ok(focuses[0]===env.nativeNodes().find(node=>node.props['data-settings-control']==='settings.layout.properties-width'),'the parent group ref is the literal original width input');assert.equal(listeners.size,0);
 },{hostFactory,settingsProviderProps:()=>({open:true,owner:{},panel:'layout-arrangement',request:{id:'settings.layout',token:{},isCurrent:()=>true}})});assert.equal(nativeNodes.size,0,'all real native refs are retired on unmount');assert.equal(listeners.size,0);
 }finally{if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}
}

for(const [file,id]of [['LayoutArrangement.jsx','settings.layout'],['WorkspaceCollectionSidebar.jsx','settings.layers']])test(`${id} uses original local surface anchor without invoking actions`,async()=>{
 if(id==='settings.layout'){await mountedOriginalLayoutAnchor();return;}
 const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']})),declarations=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='destination'));assert.equal(declarations.length,1);
 const elements=nodes.filter(node=>node.type==='JSXElement'),fields=elements.filter(node=>{const a=attribute(node,'ref');return a&&source.slice(a.start,a.end).includes('destination.fieldRef');});assert.equal(fields.length,1);
 const headings=elements.filter(node=>attribute(node,'data-settings-destination')?.value?.value===id);assert.equal(headings.length,1);
 const globalKey='__settingsSurface'+(++serial),focuses=[],snapshots=[],priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;let mutations=0,root;
 const Host=React.forwardRef(function Host({tag,...props},ref){const node=useMemo(()=>({isConnected:true,focus(){focuses.push(tag);}}),[]);useImperativeHandle(ref,()=>node,[node]);snapshots.push({tag,props});return null;});globalThis[globalKey]={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const body=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};import {useSettingsDestination} from ${JSON.stringify(new URL('../src/settings-destination-context.js',import.meta.url).href)};const native=globalThis[${JSON.stringify(globalKey)}].create;function Plus(){return null;}export default function View({mutate}){${source.slice(declarations[0].start,declarations[0].end)}const panel='inspector',presentation={panelWidths:{inspector:317}},onChange=mutate,onBrowseTracks=mutate;return <>${source.slice(fields[0].start,fields[0].end)}</>;}`;
  const {code}=await transform(body,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{open:true,owner:{},request:{id,token:{},isCurrent:()=>true},panel:settingsDestinationPanel(id)},React.createElement(View,{mutate:()=>mutations++}))));
  assert.deepEqual(focuses,['button']);assert.equal(mutations,0);assert.equal(snapshots[0].props['aria-label'],'Add UCSC track');
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[globalKey];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
});

for(const [file,count]of [['OrfConfiguration.jsx',6],['GuideConfiguration.jsx',4]])test(`actual ${file} retains all nested settings and makes no arrival changes`,async()=>{
 const url=new URL('../src/'+file,import.meta.url),host=createMountedNativeHost(),globalKey='__nestedSettings'+(++serial),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;let root,mutations=0;
 globalThis[globalKey]=host;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 async function compileNested(target){let source=await readFile(target,'utf8'),edits=[];for(const item of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){const path=item.source.value,dependency=path.startsWith('.')?new URL(path,target):null,href=dependency?(dependency.pathname.endsWith('.jsx')?await compileNested(dependency):dependency.href):pathToFileURL(require.resolve(path)).href;edits.push({start:item.source.start,end:item.source.end,text:JSON.stringify(href)});}for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+edit.text+source.slice(edit.end);source+='\nconst native=globalThis['+JSON.stringify(globalKey)+'].create;';const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');}

 try{
  const View=(await import(await compileNested(url))).default,canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(View,{onChange:()=>mutations++})));
  const controls=host.snapshot().children.filter(node=>['input','select'].includes(node.type));assert.equal(controls.length,count);assert.equal(mutations,0);assert.ok(controls.every(node=>typeof node.props.onChange==='function'));
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[globalKey];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
});
