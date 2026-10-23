import React,{act,createContext,useContext,useLayoutEffect,useRef,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createWorkspaceJobService} from '../../src/workspace-jobs.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const content=value=>Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):value==null||typeof value==='boolean'?'':String(value);
const normalize=value=>content(value).replace(/\s+/g,' ').trim();

// Execute real wrapper + ActivityPanel + inspector + actor/selection hooks.
// Only outer Modal chrome, native DOM/ref/focus and network are controlled.
// NOT browser geometry, whole-modal focus, native events, or provider proof.
export async function activityFocusComposed(run,{component='WorkspaceActivityDialog',strict=false,props:initialProps={}}={}){
 const key='__activityComposed'+(++serial),priorDocument=globalThis.document,priorFetch=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,nodes=new Set(),focuses=[],mounts=[],reads=[];
 const document={activeElement:null},Parent=createContext(null),cache=new Map();let root,held=null;
 let records={models:[{id:'SIMULATED-one',baseModel:'SIMULATED model one',status:'complete',inputHash:'SIMULATED-hash-one'},{id:'SIMULATED-two',baseModel:'SIMULATED model two',status:'complete'}],jobs:[],similarity:[],computations:[]};
 const service=createWorkspaceJobService({canDiscover:id=>workspaceFieldStore.actorAvailable(id),request:async path=>path.endsWith('/models')?records.models:path.endsWith('/alphafold/jobs')?records.jobs:path.endsWith('/alphafold/similarity')?records.similarity:{policies:[],runs:records.computations},schedule:()=>({}),unschedule(){}});
 activateWorkspaceFieldActor('a');service.bindActor('a',workspaceFieldStore.actorVersion());await service.refresh('SIMULATED-work');
 const env={workspaceJobs:service,useWorkspaceJobs:id=>useSyncExternalStore(fn=>service.subscribe(id,fn),()=>service.snapshot(id))};
 function Host({tag,ref:forwarded,...props}){
  const parent=useContext(Parent),slot=useRef(null);if(!slot.current){const node={nodeType:1,tagName:tag.toUpperCase(),parentElement:parent,isConnected:false,ownerDocument:document,hiddenForTest:false,disabledForTest:false};
   node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};
   node.getClientRects=()=>{for(let current=node;current;current=current.parentElement)if(!current.isConnected||current.hiddenForTest||current.props?.hidden||current.props?.inert||current.props?.style?.display==='none')return [];return [{}];};
   Object.defineProperty(node,'disabled',{get:()=>node.disabledForTest||!!node.props?.disabled});
   node.focus=options=>{focuses.push({node,options});if(node.isConnected&&node.getClientRects().length&&!node.disabled)document.activeElement=node;};slot.current=node;
  }const node=slot.current;node.props=props;
  useLayoutEffect(()=>{node.isConnected=true;nodes.add(node);mounts.push(node);return()=>{node.isConnected=false;nodes.delete(node);};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 env.create=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 env.Modal=({children})=>env.create('div',{'data-modal-boundary':true},children);
 async function compile(url){
  if(cache.has(url.href))return cache.get(url.href);
  const promise=(async()=>{let source=await readFile(url,'utf8'),changes=[];for(const item of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(n=>n.type==='ImportDeclaration')){
   const path=item.source.value;
   if(path==='./WorkspaceModal.jsx'){changes.push({start:item.start,end:item.end,text:`const Modal=globalThis[${JSON.stringify(key)}].Modal;`});continue;}
   if(path==='./use-workspace-jobs.js'){changes.push({start:item.start,end:item.end,text:`const {workspaceJobs,useWorkspaceJobs}=globalThis[${JSON.stringify(key)}];`});continue;}
   const target=path.startsWith('.')?new URL(path,url):null,href=target?(target.pathname.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:item.source.start,end:item.source.end,text:JSON.stringify(href)});
  }for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.text+source.slice(change.end);source+=`\nconst create=globalThis[${JSON.stringify(key)}].create;`;const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');})();cache.set(url.href,promise);return promise;
 }
 globalThis[key]=env;globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.fetch=async(url,options={})=>{reads.push({url:String(url),method:options.method||'GET',signal:options.signal});if(!held)throw Error('Unexpected original-record read: '+url);return held.promise;};
 let props={workspaceId:'SIMULATED-work',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,onClose(){},...initialProps};
 try{const Component=(await import(await compile(new URL('../../src/'+component+'.jsx',import.meta.url)))).default,canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};const tree=React.createElement(Component,props);await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,tree):tree));};await render({});
  const find=(tag,name)=>[...nodes].find(node=>node.tagName===tag.toUpperCase()&&normalize(node.props.children)===name),section=name=>[...nodes].find(node=>node.tagName==='SECTION'&&node.props['aria-label']===name);
  const click=async node=>{assertNode(node);document.activeElement=node;await act(async()=>{await node.props.onClick?.({currentTarget:node,preventDefault(){},stopPropagation(){}});});};
  await run({document,focuses,mounts,reads,find,section,render,click,act,get nodes(){return [...nodes];},refresh:async patch=>{records={...records,...patch};await act(async()=>service.refresh(props.workspaceId));},holdOriginal:()=>{let resolve;const promise=new Promise(done=>resolve=done);held={promise,resolve:record=>resolve({ok:true,status:200,json:async()=>record})};return held;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());service.dispose();activateWorkspaceFieldActor(null);delete globalThis[key];if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;globalThis.fetch=priorFetch;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
function assertNode(node){if(!node?.isConnected)throw Error('Actual connected composed child node prerequisite was not reached.');}
