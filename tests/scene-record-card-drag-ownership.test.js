import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {savedAnnotationCard} from '../src/saved-annotation-card.js';
const require=createRequire(import.meta.url);
const overflowFile=new URL('../src/SceneOverflowChoice.jsx',import.meta.url);
const overflowSource=(await readFile(overflowFile,'utf8')).replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,overflowFile).href:pathToFileURL(require.resolve(specifier)).href)}`);
const actualOverflowURL='data:text/javascript;base64,'+Buffer.from((await transform(overflowSource,{loader:'jsx',format:'esm'})).code).toString('base64');
// Count calls while delegating to the original R3F invalidator. Controlled
// frameloop never does not itself certify native demand scheduling.
let source=await readFile(new URL('../src/SceneAnnotations.jsx',import.meta.url),'utf8');
source=source.replace("import Line from './StableLine.jsx';",'const Line=()=>null;')
 .replace("import OverflowChoice from './SceneOverflowChoice.jsx';",`import OverflowChoice from ${JSON.stringify(actualOverflowURL)};`)
 .replace('import { useFrame, useThree } from "@react-three/fiber";','import {useThree as actualUseThree} from "@react-three/fiber"; let frame,invalidations=0; function useThree(){const state=actualUseThree(),invalidate=React.useMemo(()=>()=>{invalidations++;return state.invalidate();},[state.invalidate]);return {...state,invalidate};} const useFrame=callback=>{frame=callback;}; export function drawCard(){frame();} export function cardInvalidations(){return invalidations;}')
 .replace(/from "([^"\n]+)"|from '([^'\n]+)'/g,(_,a,b)=>{const name=a||b;return `from ${JSON.stringify(name.startsWith('data:')?name:name.startsWith('.')?new URL('../src/'+name,import.meta.url).href:pathToFileURL(require.resolve(name)).href)}`;});
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {SceneRecordCard,drawCard,cardInvalidations}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(Array.isArray(node))return node.flatMap(nodes);if(!node||typeof node!=='object')return [];return [node,...nodes(node.props?.children)];}
async function fixture(){
 const priorWindow=globalThis.window,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorRO=globalThis.ResizeObserver,priorMO=globalThis.MutationObserver,observers=[],mutations=[];let infoRect=null,queries=0,earlierRect=null;
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const rect={left:0,top:0,right:1000,bottom:600,width:1000,height:600};
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.targets=new Set();this.disconnected=false;observers.push(this);}observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();this.disconnected=true;}};globalThis.MutationObserver=class{constructor(callback){this.callback=callback;this.disconnected=false;mutations.push(this);}observe(){}disconnect(){this.disconnected=true;}};
 const earlier={dataset:{cardOrder:'0'},getBoundingClientRect:()=>earlierRect};
 const information={getBoundingClientRect:()=>infoRect,getClientRects:()=>infoRect?[infoRect]:[]},scene={querySelector:selector=>{queries++;return selector==='.scene-view-information'&&infoRect?information:null;},querySelectorAll:selector=>selector==='.scene-record-card'&&earlierRect?[earlier]:selector.split(',').includes('.scene-view-information')&&infoRect?[information]:[]},canvas={width:1000,height:600,getBoundingClientRect:()=>rect,closest:selector=>['.scene','.studio-app'].includes(selector)?scene:null,ownerDocument:{querySelector:()=>null}};
 const root=createRoot(canvas),writes=[],capture=new Set();let tree,props,closed=false;
 const card={offsetWidth:288,offsetHeight:200,getBoundingClientRect:()=>({left:100,top:100,width:288,height:200,right:388,bottom:300}),style:{},dataset:{}};
 const target={setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),releasePointerCapture:id=>capture.delete(id)};
 function Html({children}){tree=children;return null;}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:1000,height:600,top:0,left:0},frameloop:'never',dpr:1});
 const lookup=label=>nodes(tree).find(node=>node.props?.['aria-label']===label);
 async function render(next={}){props={record:{id:'record',genome:'hg38',chrom:'chr1',start:100,end:120},placementOwner:'workspace-A:record',position:[0,0,0],...props,...next};const destination=props.placementOwner;await act(async()=>root.render(React.createElement(SceneRecordCard,{...props,Html,onPlacementChange:value=>writes.push({destination,value})})));nodes(tree).find(node=>node.type==='article').props.ref(card);}
 const event=(id=1,x=100,y=100)=>({button:0,pointerId:id,clientX:x,clientY:y,currentTarget:target,stopPropagation(){},preventDefault(){}});
 return {render,lookup,event,writes,capture,card,scene,information,earlier,observers,mutations,get invalidations(){return cardInvalidations();},get queries(){return queries;},setInfo(value){infoRect=value;},setEarlier(value){earlierRect=value;},draw:drawCard,async close(){if(closed)return;closed=true;try{await act(async()=>root.unmount());}finally{if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorRO===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=priorRO;if(priorMO===undefined)delete globalThis.MutationObserver;else globalThis.MutationObserver=priorMO;}}};
}
test('same-owner drag survives callback rerender and keeps optimistic placement until prop ACK',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();let move=f.lookup('Move feature card');await act(async()=>{move.props.onPointerDown(f.event());move.props.onPointerMove(f.event(1,160,140));});
  await f.render({record:{id:'record',genome:'hg38',chrom:'chr1',start:100,end:120,name:'same record'}});move=f.lookup('Move feature card');await act(async()=>move.props.onPointerUp(f.event(1,160,140)));
  assert.equal(f.writes.length,1);assert.equal(f.writes[0].destination,'workspace-A:record');assert.deepEqual(f.writes[0].value,{x:100/640,y:100/320});f.draw();const optimistic=f.card.style.transform;assert.equal(optimistic,'translate(160px,140px)');
  await f.render();f.draw();assert.equal(f.card.style.transform,optimistic);assert.equal(f.capture.size,0);
 }finally{await f.close();}
});
test('record replacement retires held drag and retained callbacks cannot place new record',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render({placement:{x:.2,y:.2}});const old=f.lookup('Move feature card'),reset=nodes(f.lookup('Anchored feature details')).find(node=>node.type==='button'&&node.props.children==='Automatic placement');
  await act(async()=>{old.props.onPointerDown(f.event());old.props.onPointerMove(f.event(1,160,140));});
  await f.render({record:{id:'B',genome:'hg38',chrom:'chr1',start:200,end:220},placementOwner:'workspace-A:B'});assert.equal(f.capture.size,0);
  await act(async()=>{old.props.onPointerMove(f.event(1,200,200));old.props.onPointerUp(f.event());old.props.onKeyDown({...f.event(),key:'ArrowRight'});reset.props.onClick();f.lookup('Move feature card').props.onPointerUp(f.event());});assert.equal(f.writes.length,0);
  const current=f.lookup('Move feature card');await act(async()=>{current.props.onPointerDown(f.event());current.props.onPointerMove(f.event(1,140,120));current.props.onPointerUp(f.event());});assert.equal(f.writes.length,1);assert.equal(f.writes[0].destination,'workspace-A:B');
 }finally{await f.close();}
});
test('workspace and source ABA cannot reactivate retained placement handlers',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();const old=f.lookup('Move feature card');await act(async()=>old.props.onPointerDown(f.event()));
  await f.render({placementOwner:'workspace-B:record'});await f.render({placementOwner:'workspace-A:record'});
  await act(async()=>{old.props.onPointerDown(f.event());old.props.onPointerMove(f.event(1,180,150));old.props.onPointerUp(f.event());});assert.equal(f.writes.length,0);
  const current=f.lookup('Move feature card');await act(async()=>current.props.onPointerDown(f.event()));await f.render({record:{id:'record',genome:'hg19',chrom:'chr1',start:100,end:120,sourceVersion:'replacement'}});
  await act(async()=>{current.props.onPointerMove(f.event(1,180,150));current.props.onPointerUp(f.event());});assert.equal(f.writes.length,0);assert.equal(f.capture.size,0);
 }finally{await f.close();}
});
test('wrong pointer does not steal drag; cancellation, capture loss and blur never save',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();const button=f.lookup('Move feature card');
  for(const cancel of ['onPointerCancel','onLostPointerCapture','blur']){
   await act(async()=>{button.props.onPointerDown(f.event());button.props.onPointerMove(f.event(1,160,140));button.props.onPointerCancel(f.event(2));});assert.equal(f.capture.has(1),true);
   await act(async()=>{if(cancel==='blur')window.dispatchEvent(new Event('blur'));else button.props[cancel](f.event());button.props.onPointerUp(f.event());});assert.equal(f.capture.size,0);assert.equal(f.writes.length,0);
  }
  await act(async()=>{button.props.onPointerDown(f.event());button.props.onPointerMove(f.event(1,160,140));button.props.onPointerUp(f.event());});assert.equal(f.writes.length,1);
 }finally{await f.close();}
});
test('unmounted card callbacks cannot publish placement',{timeout:10000},async()=>{
 const f=await fixture();let closed=false;try{await f.render();const old=f.lookup('Move feature card');await act(async()=>{old.props.onPointerDown(f.event());old.props.onPointerMove(f.event(1,160,140));});await f.close();closed=true;old.props.onPointerUp(f.event());assert.equal(f.writes.length,0);assert.equal(f.capture.size,0);}finally{if(!closed)await f.close();}
});

test('canonical title ACK preserves held drag and optimistic placement; unavailable Focus is inert',{timeout:10000},async()=>{
 const f=await fixture();try{
  const record={id:'pin',kind:'Annotation',start:102,end:102,inspectionTarget:{type:'saved-annotation',workspaceId:'work',annotationId:'pin'}};
  const document={genome:'custom',chrom:'source',start:100,sequence:'ACGT',annotations:[{id:'pin',kind:'pin',label:'Original',start:2,end:2,anchor:{domain:'project',kind:'boundary'}}],deletedAnnotations:[]};
  let presentation=savedAnnotationCard(record,{workspaceId:'work',documentState:document});const frames=[];
  await f.render({record,title:presentation.title,presentationRecord:presentation.presentationRecord,recordStatus:presentation.status,focusAvailable:!!presentation.focusTarget,onFrame:value=>frames.push(value)});
  const move=f.lookup('Move feature card');await act(async()=>{move.props.onPointerDown(f.event());move.props.onPointerMove(f.event(1,160,140));});
  document.annotations=[{...document.annotations[0],label:'Renamed',start:3,end:3}];presentation=savedAnnotationCard(record,{workspaceId:'work',documentState:document});
  await f.render({title:presentation.title,presentationRecord:presentation.presentationRecord});
  assert.equal(nodes(f.lookup('Anchored feature details')).find(node=>node.type==='strong').props.children,'Renamed');
  assert.ok(nodes(f.lookup('Anchored feature details')).some(node=>node.type==='p'&&String(node.props.children).includes('Boundary 3')),'Canonical coordinate text changes without replacing picked record');
  await act(async()=>move.props.onPointerUp(f.event()));assert.equal(f.writes.length,1);f.draw();assert.equal(f.card.style.transform,'translate(160px,140px)');
  document.deletedAnnotations=document.annotations;document.annotations=[];presentation=savedAnnotationCard(record,{workspaceId:'work',documentState:document});
  await f.render({title:presentation.title,recordStatus:presentation.status,focusAvailable:false});
  const tree=f.lookup('Anchored feature details'),focus=nodes(tree).find(node=>node.type==='button'&&node.props.children==='Focus');
  assert.equal(focus.props.disabled,true);await act(async()=>focus.props.onClick());assert.equal(frames.length,0);
  assert.match(nodes(tree).find(node=>node.props?.role==='status').props.children,/Deleted/);
  assert.equal(f.writes.length,1);assert.equal(record.start,102);
 }finally{await f.close();}
});

test('presentation action ABA retires retained callbacks independently of held placement drag',{timeout:10000},async()=>{
 const f=await fixture();try{
  let current=true;const calls=[],a={},b={};const record={id:'record',kind:'Gene',start:100,end:120};
  const handlers={record,actionOwner:a,isCurrentAction:()=>current,onFrame:()=>calls.push('focus'),onPin:()=>calls.push('pin'),onInspect:()=>calls.push('inspect'),onClose:()=>calls.push('close')};
  await f.render(handlers);const tree=f.lookup('Anchored feature details'),findButton=text=>nodes(tree).find(node=>node.type==='button'&&node.props.children===text),old=[findButton('Focus'),findButton('Pin comparison'),findButton('All source fields'),f.lookup('Close feature card')];
  const move=f.lookup('Move feature card');await act(async()=>{move.props.onPointerDown(f.event());move.props.onPointerMove(f.event(1,160,140));});
  await f.render({actionOwner:b,title:'Canonical rename'});await f.render({actionOwner:a});
  await act(async()=>{for(const button of old)button.props.onClick();});assert.deepEqual(calls,[]);
  await act(async()=>move.props.onPointerUp(f.event()));assert.equal(f.writes.length,1,'Action retirement must not cancel legitimate same-placement drag');
  const currentTree=f.lookup('Anchored feature details');const focus=nodes(currentTree).find(node=>node.type==='button'&&node.props.children==='Focus');await act(async()=>focus.props.onClick());assert.deepEqual(calls,['focus']);
  current=false;await act(async()=>focus.props.onClick());assert.deepEqual(calls,['focus'],'Event-time canonical owner refusal works before rerender');
 }finally{await f.close();}
});

test('actual card requests a demand frame when current View information appears/resizes, and retires old observers',{timeout:10000},async()=>{
 const f=await fixture();try{await f.render();assert.ok(f.mutations.length,'actual card observes late native information attachment');f.setInfo({left:100,top:100,right:400,bottom:320,width:300,height:220});for(const observer of f.mutations)if(!observer.disconnected)observer.callback([{type:'childList',target:f.scene}]);assert.ok(f.observers.some(observer=>observer.targets.has(f.information)),'actual information geometry observed');const before=f.invalidations;for(const observer of f.observers)if(!observer.disconnected)observer.callback([{target:f.information}]);assert.ok(f.invalidations>before,'actual R3F invalidate requested in demand mode');const oldRO=f.observers.at(-1),oldMO=f.mutations.at(-1);await f.render({placementOwner:'replacement:record'});const count=f.invalidations,queries=f.queries;oldRO.callback([{target:f.information}]);oldMO.callback([{type:'childList',target:f.scene}]);assert.equal(f.invalidations,count);assert.equal(f.queries,queries);assert.ok(oldRO.disconnected&&oldMO.disconnected);const finalRO=f.observers.at(-1),finalMO=f.mutations.at(-1);f.setInfo(null);finalMO.callback([{type:'childList',target:f.scene}]);assert.equal(finalRO.targets.has(f.information),false,'removed Info is unobserved');const removedCount=f.invalidations;finalRO.callback([{target:f.information}]);assert.equal(f.invalidations,removedCount,'queued old Info resize cannot request a new frame after removal');await f.close();const stopped=f.invalidations,stoppedQueries=f.queries;finalRO.callback([{target:f.information}]);finalMO.callback([{type:'childList',target:f.scene}]);assert.equal(f.invalidations,stopped);assert.equal(f.queries,stoppedQueries);assert.ok(finalRO.disconnected&&finalMO.disconnected);
 }finally{await f.close();}
});

 test('later card invalidates on earlier card reflow without looping on identical style writes',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render({cardIndex:1});const mutation=f.mutations.at(-1),resize=f.observers.at(-1);
  f.setEarlier({left:60,top:640,right:348,bottom:880,width:288,height:240});
  let before=f.invalidations;mutation.callback([{type:'childList',target:f.scene}]);assert.ok(f.invalidations>before);assert.ok(resize.targets.has(f.earlier));
  before=f.invalidations;f.setEarlier({left:286,top:640,right:574,bottom:912,width:288,height:272});mutation.callback([{type:'attributes',target:f.earlier,attributeName:'style'}]);assert.ok(f.invalidations>before);
  before=f.invalidations;mutation.callback([{type:'attributes',target:f.earlier,attributeName:'style'}]);resize.callback([{target:f.earlier}]);assert.equal(f.invalidations,before);
  f.setEarlier(null);mutation.callback([{type:'childList',target:f.scene}]);assert.equal(resize.targets.has(f.earlier),false);
  before=f.invalidations;resize.callback([{target:f.earlier}]);assert.equal(f.invalidations,before);
  await f.close();before=f.invalidations;mutation.callback([{type:'childList',target:f.scene}]);resize.callback([{target:f.earlier}]);assert.equal(f.invalidations,before);
 }finally{await f.close();}
 });
