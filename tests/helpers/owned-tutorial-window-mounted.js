import React,{act,useContext,useLayoutEffect,useRef,createContext} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {tutorialAppBridgeSource} from './tutorial-app-bridge-source.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null||typeof value==='boolean'?'':String(value);
export async function ownedTutorialMounted(run,{strict=false,withRoot=false,appBridge=false,commands,navigationPreferences}={}){
 const prior={document:globalThis.document,storage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame},key='__ownedTutorial'+(++serial),Parent=createContext(null),nodes=new Set(),focuses=[],listeners=new Map(),frames=new Map(),doc={activeElement:null},cache=new Map();let value,props={owner:{},isCurrent:()=>true,modalOpen:false},root,serialFrame=0;
 doc.body={};doc.addEventListener=(type,fn)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);};doc.removeEventListener=(type,fn)=>listeners.get(type)?.delete(fn);
 function Host({tag,ref:forwarded,...attributes}){const parent=useContext(Parent),slot=useRef(null);if(!slot.current){const node={tagName:tag.toUpperCase(),isConnected:false,parentElement:parent,ownerDocument:doc};node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};node.getAttribute=name=>node.props[name]??null;node.getClientRects=()=>{for(let current=node;current;current=current.parentElement)if(!current.isConnected||current.props.hidden||current.props.inert)return [];return [{}];};node.closest=selector=>{if(selector==='[hidden],[inert]'){for(let current=node;current;current=current.parentElement)if(current.props.hidden||current.props.inert)return current;}return null;};node.querySelectorAll=selector=>[...nodes].filter(target=>node.contains(target)&&selector.includes('[data-modal-focus-fallback]')&&Object.hasOwn(target.props,'data-modal-focus-fallback'));node.focus=options=>{if(node.isConnected&&node.getClientRects().length){focuses.push({node,options});doc.activeElement=node;for(const fn of listeners.get('focusin')||[])fn({target:node});}};slot.current=node;}const node=slot.current;node.props=attributes;
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(attributes.children).filter(React.isValidElement));
 }
 const env={create:(type,attributes,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...attributes,tag:type}:attributes,...children)};
 async function compile(url){if(cache.has(url.href))return cache.get(url.href);const promise=(async()=>{let source=await readFile(url,'utf8'),changes=[];for(const item of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(item=>item.type==='ImportDeclaration')){const path=item.source.value,target=path.startsWith('.')?new URL(path,url):null,href=target?(target.pathname.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:item.source.start,end:item.source.end,value:JSON.stringify(href)});}for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+=`\nconst create=globalThis[${JSON.stringify(key)}].create;`;const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');})();cache.set(url.href,promise);return promise;}
 globalThis[key]=env;globalThis.document=doc;globalThis.localStorage={getItem:()=>null,setItem(){throw Error('No guide persistence authorized by opener tests');}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=callback=>{const id=++serialFrame;frames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 try{const {useOwnedTutorialWindow}=await import(new URL('../../src/use-owned-tutorial-window.js',import.meta.url));const TutorialWindow=(await import(await compile(new URL('../../src/TutorialWindow.jsx',import.meta.url)))).default;
  function Probe(){const rootRef=useRef(null);value=useOwnedTutorialWindow({...props,rootRef:withRoot?rootRef:undefined});const guide=value.visible?React.createElement(TutorialWindow,{userId:'SIMULATED-a',currentLayout:'immersive',commands,navigationPreferences,onTask:id=>value.handoff(()=>commands.invoke(id)),collapsed:value.collapsed,modalOpen:props.modalOpen,onToggle:value.toggle,onClose:value.close,onApply(){throw Error('No setup authorized');},focusRef:value.focusRef,surfaceRef:value.surfaceRef}):null;return withRoot?env.create('div',{ref:rootRef},!props.removeInvoker&&env.create('button',null,'Fixture invoker'),env.create('button',{'data-modal-focus-fallback':'',hidden:props.hideFallback},'Fixture scoped fallback'),guide):guide;}
  const session={phase:'verified'},work={id:'SIMULATED-work'};
  const bridge={authIdentity:{current:session},statusIdentity:{current:{userId:'SIMULATED-a'}},workRef:{current:work},loadGeneration:{current:1},user:{id:'SIMULATED-a'},work,modal:null,layout:'immersive',applyTutorialSetup(){throw Error('Guide opener must not apply setup');}};
  let Component=Probe;
  if(appBridge){
   const actual=await tutorialAppBridgeSource();env.bridge=bridge;env.output=output=>value={...output.ownedTutorial,open:output.openTutorial};
   const program=`import {useMemo,useRef} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useOwnedTutorialWindow} from ${JSON.stringify(new URL('../../src/use-owned-tutorial-window.js',import.meta.url).href)};
import TutorialWindow from ${JSON.stringify(await compile(new URL('../../src/TutorialWindow.jsx',import.meta.url)))};
const env=globalThis[${JSON.stringify(key)}],create=env.create;
export default function ActualAppBridge(){
const {authIdentity,statusIdentity,workRef,loadGeneration,user,work,modal,layout,applyTutorialSetup,workspaceCommands,navigationPreferences}=env.bridge;
${actual.body}
env.output({ownedTutorial,openTutorial});
return create('div',{ref:workspaceRoot},${actual.element});}`;
   const compiled=await transform(program,{loader:'jsx',format:'esm',jsxFactory:'create'});Component=(await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'))).default;
  }
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Component)):React.createElement(Component)));};await render({});
  await run({get value(){return value;},get nodes(){return [...nodes];},bridge,doc,focuses,render,act,flush:async()=>act(async()=>{for(const [id,callback]of [...frames]){frames.delete(id);callback();}}),find:(tag,label)=>[...nodes].find(node=>node.tagName===tag.toUpperCase()&&text(node.props.children)===label),unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];for(const [key,value]of Object.entries(prior)){const name=key==='storage'?'localStorage':key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(value===undefined)delete globalThis[name];else globalThis[name]=value;}}
}
