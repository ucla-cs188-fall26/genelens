import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createAutomaticPublisher} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

const require=createRequire(import.meta.url);let serial=0;
async function fixture(run,{embedded=false,automatic=false}={}){
 const keys=['window','document','ResizeObserver','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT','__tooltipNative'],previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
 const observers=[],frames=new Map(),oldFrames=[],listeners=new Map(),writes=[];let nextFrame=1,root,unmounted=false,documentQueries=0;
 const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
 const geometry={scene:rect(100,40,800,600),dock:rect(100,900,800,0),inspector:rect(950,40,0,600),drawer:rect(900,40,0,600)};
 const readers={scene:0,dock:0,inspector:0,drawer:0,tooltip:0};
 function boundedNode(name){return {getBoundingClientRect(){readers[name]++;return {...geometry[name]};}};}
 const dock=boundedNode('dock'),inspector=boundedNode('inspector'),drawer={...boundedNode('drawer'),getClientRects(){return geometry.drawer.width&&geometry.drawer.height?[geometry.drawer]:[];}},outsideDock={getBoundingClientRect:()=>rect(0,100,1000,500)},outsideInspector={getBoundingClientRect:()=>rect(120,0,600,1000)};
 const popupRoot={querySelector:selector=>selector==='.studio-bottom-dock'?dock:selector==='.inspector'?inspector:selector==='.tool-drawer'?drawer:null,querySelectorAll:()=>drawer.getClientRects().length?[drawer]:[]};
 class HostDocument extends EventTarget{querySelector(selector){documentQueries++;return embedded?(selector==='.studio-bottom-dock'?outsideDock:selector==='.inspector'?outsideInspector:null):popupRoot.querySelector(selector);}}
 const document=new HostDocument(),activeElement={name:'existing editor focus'};document.activeElement=activeElement;
 class HostWindow extends EventTarget{
  addEventListener(type,callback,...rest){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback);return super.addEventListener(type,callback,...rest);}
  removeEventListener(type,callback,...rest){listeners.get(type)?.delete(callback);return super.removeEventListener(type,callback,...rest);}
 }
 const window=new HostWindow(),scene=new EventTarget();scene.getBoundingClientRect=boundedNode('scene').getBoundingClientRect;scene.ownerDocument=document;scene.closest=selector=>selector==='[data-scene-popup-root]'&&embedded||selector==='.studio-app'?popupRoot:null;
 const node={style:new Proxy({},{set(target,key,value){writes.push({key,value});target[key]=value;return true;}}),get offsetWidth(){readers.tooltip++;return 180;},get offsetHeight(){readers.tooltip++;return 90;},hidden:false,attributes:new Map(),getAttribute(key){return this.attributes.get(key)??null;},setAttribute(key,value){this.attributes.set(key,String(value));},removeAttribute(key){this.attributes.delete(key);}};
 globalThis.window=window;globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.ResizeObserver=class{
  constructor(callback){this.callback=callback;this.targets=new Set();this.disconnected=false;observers.push(this);}
  observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.disconnected=true;this.targets.clear();}
 };
 globalThis.requestAnimationFrame=callback=>{const id=nextFrame++;frames.set(id,callback);oldFrames.push(callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const Native=forwardRef(function Native({tag,...props},ref){
  const stable=useRef(null);if(stable.current===null)stable.current=tag==='div'?node:{tag};stable.current.props=props;
  useLayoutEffect(()=>{const cleanup=typeof ref==='function'?ref(stable.current):undefined;if(ref&&typeof ref==='object')ref.current=stable.current;return()=>{if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 globalThis.__tooltipNative=(tag,props,...children)=>React.createElement(typeof tag==='string'?Native:tag,typeof tag==='string'?{...props,tag}:props,...children);
 let automaticControl=null,feature={id:'unchanged-record',kind:'Evidence',name:'Stationary record',start:10,end:20,source:'Controlled source metadata'};
 if(automatic){
  // Real publication capability and real projected automatic track. A held
  // local draft revokes it without changing authoritative source/ref/feature.
  const context={owner:'tooltip-work',historyIndex:null,domain:'project',genome:'custom',chrom:'chr1',start:0,sequence:'ACGT'.repeat(30),revision:'original-revision',sourceVersion:'source-1'};
  const state={genome:context.genome,chrom:context.chrom,start:0,sequence:context.sequence,reference:context.sequence,tracks:[],overlays:{}};
  const publisher=createAutomaticPublisher({setPresentation(){},transition:apply=>apply(),readContext:()=>context});
  const source={...context},result={owner:context.owner,source,motifs:{hits:[{id:'automatic-hit',name:'Original automatic motif',start:10,end:20}]}};
  publisher.publish(result,'ready');
  const projected=createAutomaticProjectionReader(publisher)({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:context.owner,analyses:[],evidenceTracks:[],hasEvidenceIntent:false},result);
  const track=projected.tracks.find(track=>track.id==='automatic-motifs');assert.ok(track);
  feature={...track.features[0],track:track.id,kind:'Motif prediction',source:track.source,[AUTOMATIC_PRESENTATION_GATE]:track[AUTOMATIC_PRESENTATION_GATE]};
  automaticControl={publisher,context,result,gate:feature[AUTOMATIC_PRESENTATION_GATE],invalidateDraft:()=>publisher.invalidateDraft({...context,sequence:'T'+context.sequence.slice(1),revision:'held-draft-revision'})};
 }
 let props={feature:Object.freeze(feature),chrom:'chr1',sceneRef:{current:scene},pointerRef:{current:{x:850,y:610}}};
 const originalFeature=structuredClone(props.feature),pointer=props.pointerRef.current;
 try{
  const url=new URL('../src/SceneTooltip.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/^import ([^\r\n]+?) from (['"])([^'"]+)\2;/gm,(_,binding,quote,name)=>`import ${binding} from ${JSON.stringify(name.startsWith('.')?new URL(name,url).href:pathToFileURL(require.resolve(name)).href)};`);
  source+='\nconst capture=globalThis.__tooltipNative;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'});
  const Tooltip=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#tooltip-'+(++serial))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);let camera;
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{camera=state.camera;}});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Tooltip,props)));};
  const flush=async()=>act(async()=>{const queued=[...frames];frames.clear();for(const[,callback]of queued)callback();});
  const resize=async targets=>{await act(async()=>{for(const observer of observers)if(!observer.disconnected){const entries=targets.filter(target=>observer.targets.has(target)).map(target=>({target}));if(entries.length)observer.callback(entries);}});await flush();};
  const unmount=async()=>{await act(async()=>root.unmount());unmounted=true;};
  await render({});const originalCamera={position:camera.position.toArray(),quaternion:camera.quaternion.toArray()};
  await run({render,resize,flush,unmount,node,scene,dock,inspector,drawer,geometry,readers,writes,observers,frames,oldFrames,listeners,popupRoot,outsideDock,outsideInspector,automatic:automaticControl,get props(){return props;},get documentQueries(){return documentQueries;}});
  assert.deepEqual(Object.fromEntries(Object.entries(props.feature)),originalFeature);if(automaticControl)assert.equal(props.feature[AUTOMATIC_PRESENTATION_GATE],automaticControl.gate);assert.equal(props.pointerRef.current,pointer);assert.equal(document.activeElement,activeElement);assert.deepEqual({position:camera.position.toArray(),quaternion:camera.quaternion.toArray()},originalCamera);
 }finally{try{if(root&&!unmounted)await act(async()=>root.unmount());}finally{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}

test('stationary tooltip follows dock/inspector/scene bounds without pointermove or window resize',()=>fixture(async f=>{
 const feature=f.props.feature;assert.equal(f.node.style.transform,'translate(550px,470px)');
 f.geometry.dock={left:100,top:400,width:800,height:200,right:900,bottom:600};f.geometry.inspector={left:650,top:40,width:250,height:600,right:900,bottom:640};
 await f.resize([f.scene,f.dock,f.inspector]);
 assert.equal(f.node.style.transform,'translate(362px,262px)','stationary bounds change must re-clamp current tooltip');assert.equal(f.node.style.maxWidth,'280px');assert.equal(f.node.style.maxHeight,'312px');assert.equal(f.props.feature,feature);
 f.geometry.scene={left:100,top:40,width:360,height:300,right:460,bottom:340};
 await f.resize([f.scene]);assert.equal(f.node.style.maxWidth,'280px');assert.equal(f.node.style.maxHeight,'220px');assert.equal(f.node.style.transform,'translate(168px,170px)');
}));

test('retired RAF/listener/observer callbacks cannot measure or mutate tooltip after replacement/unmount',()=>fixture(async f=>{
 const resizeListener=[...f.listeners.get('resize')][0];await act(async()=>resizeListener());const pending=f.oldFrames.at(-1);assert.equal(f.frames.size,1);
 // Owner lifetime is represented by a fresh ref, without changing the exact
 // biological feature, focus, pointer or camera. Cleanup must retire old work.
 await f.render({sceneRef:{current:f.scene}});assert.equal(f.frames.size,0);
 const before=f.writes.length,reads={...f.readers};await act(async()=>{pending();resizeListener();});await f.flush();assert.equal(f.writes.length,before);assert.deepEqual(f.readers,reads);
 const latestResize=[...f.listeners.get('resize')][0];await act(async()=>latestResize());const finalFrame=f.oldFrames.at(-1);await f.unmount();
 assert.equal(f.frames.size,0);assert.equal(f.listeners.get('resize').size,0);assert.ok(f.observers.every(observer=>observer.disconnected));
 const stopped=f.writes.length,stoppedReads={...f.readers};await act(async()=>{finalFrame();latestResize();for(const observer of f.observers)observer.callback([{target:f.scene}]);});await f.flush();assert.equal(f.writes.length,stopped);assert.deepEqual(f.readers,stoppedReads);
}));

test('embedded popup scope observes only its own chrome and ignores unrelated document panels',()=>fixture(async f=>{
 assert.equal(f.documentQueries,0);const before=f.writes.length;
 await f.resize([f.outsideDock,f.outsideInspector]);assert.equal(f.writes.length,before);
 f.geometry.dock={left:100,top:400,width:800,height:200,right:900,bottom:600};await f.resize([f.dock]);assert.equal(f.node.style.transform,'translate(550px,262px)');assert.equal(f.documentQueries,0);
 for(const observer of f.observers){assert.equal(observer.targets.has(f.outsideDock),false);assert.equal(observer.targets.has(f.outsideInspector),false);}
},{embedded:true}));

test('held draft revocation keeps the same mounted automatic tooltip hidden without geometry work',()=>fixture(async f=>{
 const feature=f.props.feature,sceneRef=f.props.sceneRef,pointerRef=f.props.pointerRef,gate=f.automatic.gate;
 assert.equal(automaticGateCurrent(gate),true);assert.equal(f.node.hidden,false);
 const resizeListener=[...f.listeners.get('resize')][0];await act(async()=>resizeListener());assert.equal(f.frames.size,1);const pending=f.oldFrames.at(-1);
 await act(async()=>assert.equal(f.automatic.invalidateDraft(),true));
 assert.equal(automaticGateCurrent(gate),false);assert.equal(f.node.hidden,true);assert.equal(f.node.style.display,'none');
 // Gate hide/display/aria writes are legitimate. Only subsequent placement
 // reads/writes are forbidden; no claim of stale scientific content exposure.
 const beforeReads={...f.readers},placement=()=>f.writes.filter(row=>['transform','maxWidth','maxHeight'].includes(row.key)).length,beforeWrites=placement();
 await f.resize([f.node,f.scene,f.dock,f.inspector]);await act(async()=>{pending();resizeListener();});await f.flush();
 assert.deepEqual(f.readers,beforeReads,'Revoked mounted tooltip must not read hidden scene/chrome/tooltip geometry');assert.equal(placement(),beforeWrites,'Revoked mounted tooltip must not update placement styles');
 assert.equal(f.props.feature,feature);assert.equal(f.props.sceneRef,sceneRef);assert.equal(f.props.pointerRef,pointerRef);assert.equal(f.node.hidden,true);assert.equal(f.node.style.display,'none');assert.equal(automaticGateCurrent(gate),false);
 // A different current publication cannot resurrect the original capability.
 const next={...f.automatic.result,source:{...f.automatic.result.source},motifs:{hits:[]}};await act(async()=>f.automatic.publisher.publish(next,'ready'));
 assert.equal(automaticGateCurrent(gate),false);assert.equal(f.node.hidden,true);
 await f.resize([f.node,f.scene,f.dock,f.inspector]);assert.deepEqual(f.readers,beforeReads);assert.equal(placement(),beforeWrites);
},{automatic:true}));


test('stationary tooltip avoids an opened drawer and returns when it closes',()=>fixture(async f=>{
 const original=f.node.style.transform;
 const tooltipRect=()=>{const [,left,top]=/translate\(([-\d.]+)px,([-\d.]+)px\)/.exec(f.node.style.transform);return {left:Number(left)+f.geometry.scene.left,top:Number(top)+f.geometry.scene.top,right:Number(left)+f.geometry.scene.left+180,bottom:Number(top)+f.geometry.scene.top+90};};
 const covered=()=>{const r=tooltipRect(),d=f.geometry.drawer;return Math.max(0,Math.min(r.right,d.right)-Math.max(r.left,d.left))*Math.max(0,Math.min(r.bottom,d.bottom)-Math.max(r.top,d.top));};
 f.geometry.drawer={left:600,top:400,width:300,height:240,right:900,bottom:640};await f.resize([f.drawer]);assert.equal(covered(),0,'Opened drawer must not cover the stationary tooltip');assert.ok(f.observers.some(observer=>observer.targets.has(f.drawer)));
 f.geometry.drawer={left:400,top:350,width:500,height:290,right:900,bottom:640};await f.resize([f.drawer]);assert.equal(covered(),0,'Resized drawer must be avoided without pointermove');
 f.geometry.drawer={left:900,top:40,width:0,height:600,right:900,bottom:640};await f.resize([f.drawer]);assert.equal(f.node.style.transform,original,'No obstacle restores the original adjacent placement');
}));
