import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);let serial=0;
async function fixture(run){
 const actorScope=createVerifiedToolActor("layout-user");
 const keys=['window','document','localStorage','ResizeObserver','IS_REACT_ACT_ENVIRONMENT','__noteLayoutNative'];
 const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map(),calls=[],observers=[],resizeListeners=new Set(),oldResize=[],hosts=new Set();
 const counts={svgBounds:0,railBounds:0,clientRects:0,computedStyle:0,closest:0,query:0,writes:0};let inset,root,unmounted=false;
 let scene={left:0,right:760,top:80,bottom:475,width:760,height:395},railBounds={left:8,right:752,top:375,bottom:427},railStyle={display:'block',visibility:'visible'};
 const rail={hidden:false,getClientRects(){counts.clientRects++;return rail.hidden?[]:[railBounds];},getBoundingClientRect(){counts.railBounds++;return {...railBounds};}};
 const container={style:{setProperty(name,value){assert.equal(name,'--viewport-note-bottom-inset');counts.writes++;inset=value;}}};
 const svg={parentElement:container,getBoundingClientRect(){counts.svgBounds++;return {...scene};},closest(selector){counts.closest++;assert.equal(selector,'.studio-app');return {querySelector(selector){counts.query++;assert.equal(selector,'.studio-toolrail');return rail;}};}};
 class HostWindow extends EventTarget{addEventListener(type,callback,...rest){if(type==='resize'){resizeListeners.add(callback);oldResize.push(callback);}return super.addEventListener(type,callback,...rest);}removeEventListener(type,callback,...rest){if(type==='resize')resizeListeners.delete(callback);return super.removeEventListener(type,callback,...rest);}}
 globalThis.window=new HostWindow();window.getComputedStyle=()=>{counts.computedStyle++;return {...railStyle};};globalThis.document=new EventTarget();document.activeElement=null;
 globalThis.localStorage={get length(){return storage.size;},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(String(key))??null,setItem:(key,value)=>storage.set(String(key),String(value)),removeItem:key=>storage.delete(String(key))};
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.observed=[];this.disconnected=false;observers.push(this);}observe(node){this.observed.push(node);}disconnect(){this.disconnected=true;}};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const Native=forwardRef(function Native({tag,...props},ref){
  const stable=useRef(null);if(!stable.current)stable.current=tag==='svg'?svg:{tag};const node=stable.current;node.tag=tag;node.props=props;
  useLayoutEffect(()=>{hosts.add(node);if(typeof ref==='function')ref(node);else if(ref)ref.current=node;return()=>{hosts.delete(node);if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 globalThis.__noteLayoutNative=(type,props,...children)=>React.createElement(typeof type==='string'?Native:type,typeof type==='string'?{...props,tag:type}:props,...children);
 let props={annotations:[],active:false,showPreparation:false,anchor:{genome:'hg38',chrom:'chr1',sceneLevel:'sequence',center:100,span:36},workspaceId:'note-layout-'+(++serial),userId:'layout-user',historyIndex:null,sourceRevision:'r1',sourceVersion:'v1',onCreate:(...args)=>calls.push(args),onRemove:(...args)=>calls.push(args)};
 const find=predicate=>[...hosts].find(predicate),copyCounts=()=>({...counts});
 try{
  const url=new URL('../src/AnnotationOverlay.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/^(import\s+[^;]+?\s+from\s+)(['"])([^'"]+)\2/gm,(_full,prefix,_quote,specifier)=>prefix+JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href));
  source+='\nconst capture=globalThis.__noteLayoutNative;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'});
  const Overlay=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#note-layout-'+serial)).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Overlay,props)));};await render({});
  await run({nodes:()=>[...hosts],render,find,counts,copyCounts,storage,calls,observers,resizeListeners,oldResize,svg,rail,get inset(){return inset;},geometry:(nextScene,nextRail)=>{if(nextScene)scene={...scene,...nextScene};if(nextRail)railBounds={...railBounds,...nextRail};},style:patch=>Object.assign(railStyle,patch),resize:async()=>act(async()=>window.dispatchEvent(new Event('resize'))),fire:async observer=>act(async()=>observer.callback()),unmount:async()=>{await act(async()=>root.unmount());unmounted=true;},get props(){return props;}});
 }finally{try{if(root&&!unmounted)await act(async()=>root.unmount());assert.equal(hosts.size,0);}finally{actorScope.retire();for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}

test('hidden preparation performs zero layout work; reveal measures current geometry once before commit returns',()=>fixture(async f=>{
 assert.deepEqual(f.copyCounts(),{svgBounds:0,railBounds:0,clientRects:0,computedStyle:0,closest:0,query:0,writes:0});assert.equal(f.observers.length,0);assert.equal(f.resizeListeners.size,0);
 const stored=[...f.storage];await f.render({color:'#ffffff'});await f.render({sourceRevision:'r2'});await f.resize();assert.equal(Object.values(f.counts).reduce((sum,value)=>sum+value,0),0);assert.equal(f.observers.length,0);assert.equal(f.resizeListeners.size,0);assert.deepEqual([...f.storage],stored);assert.deepEqual(f.calls,[]);
 f.geometry({bottom:520,height:440});await f.render({showPreparation:true});assert.equal(f.inset,'153px');assert.equal(f.counts.writes,1,'First visible measurement occurs exactly once in layout effects');assert.equal(f.observers.length,1);assert.deepEqual(f.observers[0].observed,[f.svg,f.rail]);assert.equal(f.resizeListeners.size,1);
 assert.equal(f.props.active,false,'Read-only presentation still receives correct placement');
}));

test('visible preparation tracks geometry and rail visibility; hide/reveal retires callbacks without hidden reads',()=>fixture(async f=>{
 await f.render({showPreparation:true});assert.equal(f.inset,'108px');const first=f.observers[0],firstResize=f.oldResize[0];
 f.geometry({bottom:520,height:440});await f.fire(first);assert.equal(f.inset,'153px');
 f.style({display:'none'});await f.resize();assert.equal(f.inset,'0px');f.style({display:'block',visibility:'hidden'});await f.render({color:'#fff'});assert.equal(f.inset,'0px');
 f.style({visibility:'visible'});f.rail.hidden=true;await f.fire(first);assert.equal(f.inset,'0px');f.rail.hidden=false;f.geometry(null,{top:420,bottom:472});await f.resize();assert.equal(f.inset,'108px');
 await f.render({showPreparation:false});assert.equal(first.disconnected,true);assert.equal(f.resizeListeners.size,0);const hidden=f.copyCounts();
 await f.fire(first);await act(async()=>firstResize());await f.resize();await f.render({color:'#123456'});assert.deepEqual(f.copyCounts(),hidden,'Retired observer/listener and hidden commits do not read or write layout');
 f.geometry({bottom:600,height:520},{top:500,bottom:552});await f.render({showPreparation:true});assert.equal(f.inset,'108px');assert.equal(f.observers.length,2);assert.equal(f.resizeListeners.size,1);
 const reopened=f.copyCounts();await f.fire(first);await act(async()=>firstResize());assert.deepEqual(f.copyCounts(),reopened,'Old generation cannot measure after reopening');
 const latest=f.observers[1],latestResize=f.oldResize.at(-1);await f.unmount();assert.equal(latest.disconnected,true);assert.equal(f.resizeListeners.size,0);const stopped=f.copyCounts();await f.fire(latest);await act(async()=>latestResize());assert.deepEqual(f.copyCounts(),stopped);
 assert.deepEqual(f.calls,[]);
}));

test('actual retained note remains measured while inactive/read-only without resubmission or draft changes',()=>fixture(async f=>{
 await f.render({active:true,showPreparation:true});const event={button:0,detail:2,clientX:152,clientY:159,currentTarget:f.svg,preventDefault(){},stopPropagation(){}};
 await act(async()=>f.svg.props.onDoubleClick(event));let input=f.find(node=>node.props['aria-label']==='Freeform annotation text');assert.ok(input,'Actual recovery hook publishes retained note editor');
 await act(async()=>input.props.onChange({target:{value:'Retained note'}}));input=f.find(node=>node.props['aria-label']==='Freeform annotation text');assert.equal(input.props.value,'Retained note');
 const retained=[...f.storage],before=f.counts.writes;f.geometry({bottom:520,height:440});await f.render({active:false,showPreparation:true});input=f.find(node=>node.props['aria-label']==='Freeform annotation text');assert.equal(input.props.readOnly,true);assert.equal(input.props.value,'Retained note');assert.equal(f.inset,'153px');assert.ok(f.counts.writes>before);assert.deepEqual([...f.storage],retained);assert.deepEqual(f.calls,[]);
 await f.render({showPreparation:false});const hidden=f.copyCounts();await f.render({color:'#abcdef'});await f.resize();assert.deepEqual(f.copyCounts(),hidden);assert.deepEqual([...f.storage],retained);
 await f.render({showPreparation:true});assert.equal(f.find(node=>node.props['aria-label']==='Freeform annotation text').props.value,'Retained note');assert.equal(f.inset,'153px');assert.deepEqual([...f.storage],retained);assert.deepEqual(f.calls,[]);
}));

test('actual saved viewport ink supplier requires committed SVG and label hosts and refuses fonts pending or old source/unmount',()=>fixture(async f=>{let reader;const publish=value=>{reader=value;};const annotations=[{id:'saved-ink',label:'Retained note',color:'#ffffff',points:[[.1,.1],[.2,.2]],anchor:{...f.props.anchor}}];await f.render({annotations,onNavigationLayers:publish});assert.equal(reader.read(),null,'controlled fixture has not supplied native connected SVG proof');Object.defineProperties(f.svg,{isConnected:{configurable:true,get:()=>!!f.find(node=>node===f.svg)},childElementCount:{configurable:true,get:()=>f.nodes().filter(node=>node.tag==='g').length}});f.svg.getAttribute=name=>f.svg.props[name];Object.defineProperty(f.svg.parentElement,'children',{configurable:true,get:()=>f.nodes().filter(node=>node.props.className==='freeform-note').map(node=>({classList:{contains:name=>node.props.className===name}}))});await f.render({color:'#eeeeee'});assert.equal(reader.read().complete,true);f.svg.ownerDocument={fonts:{status:'loading'}};assert.equal(reader.read().complete,false);f.svg.ownerDocument.fonts.status='loaded';assert.equal(reader.read().complete,true);const old=reader;await f.render({sourceRevision:'new-revision'});assert.equal(old.read(),null);await f.unmount();assert.equal(reader.read(),null);}));
