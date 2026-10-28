import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useRef,useInsertionEffect} from 'react';
import {useNavigationPreferences} from '../src/navigation-preferences.js';
import {useWorkspaceViewerNavigation} from '../src/use-workspace-viewer-navigation.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
async function production(name,hook){let source=await readFile(new URL('../src/'+name,import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('}){','}){\n  const {setTimeout,clearTimeout,requestAnimationFrame,cancelAnimationFrame,performance}=environment;');return import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+source).toString('base64'));}
const playback=await production('use-workspace-playback.js'),wheel=await production('use-viewport-wheel.js');
function host(){const listeners=new Map(),adds=[],removes=[],element={clientWidth:1000,clientHeight:800,ownerDocument:{activeElement:null},closest:()=>null,listeners,adds,removes,addEventListener(...args){adds.push(args);listeners.set(args[0],args[1]);},removeEventListener(...args){removes.push(args);if(listeners.get(args[0])===args[1])listeners.delete(args[0]);}};return element;}

async function fixture(module,hook,input){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,oldRAF=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),timers=new Map(),frames=new Map(),cleared=[],cancelled=[],wheelOwned=hook==='useViewportWheel',actor=wheelOwned?createVerifiedToolActor('navigation-wheel-fixture'):null,storage={getItem:()=>null,setItem(){}};let id=0,now=0,props=input;
 const environment={performance:{now:()=>now},setTimeout:(callback,delay)=>{timers.set(++id,{callback,delay});return id;},clearTimeout:key=>{cleared.push(key);timers.delete(key);},requestAnimationFrame:callback=>{frames.set(++id,callback);return id;},cancelAnimationFrame:key=>{cancelled.push(key);frames.delete(key);}};
 module.setup(environment);if(wheelOwned){globalThis.requestAnimationFrame=environment.requestAnimationFrame;globalThis.cancelAnimationFrame=environment.cancelAnimationFrame;}
 function Harness(props){
  if(wheelOwned){const preferences=useNavigationPreferences('navigation-wheel-fixture',{storage}),owner=useMemo(()=>({}),[props.workspaceId]),committed=useRef(null),pointer=useRef(null);useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
   const bridge=useWorkspaceViewerNavigation({owner,elementRef:props.sceneElement,pointerRef:pointer,isCurrent:()=>committed.current===owner&&workspaceFieldStore.actorAvailable('navigation-wheel-fixture'),enabled:!!props.workspaceId,blocked:false,view:props.view??{center:100,span:100},state:{genome:'custom',chrom:'fixture',start:0,sequence:'A'.repeat(10000)},range:null,selected:null,chromosomes:[],level:'sequence',preferences,runLocalPresentation:callback=>callback(),applyView:props.onView??(()=>{}),resetView:()=>{}});module[hook]({...props,bridge});
  }else module[hook](props);return null;
 }
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 return {timers,frames,cleared,cancelled,actor,get props(){return props;},set now(value){now=value;},async render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));},async frame(){assert.equal(frames.size,1);const [key,callback]=frames.entries().next().value;frames.delete(key);await act(async()=>callback());},async timer(){assert.equal(timers.size,1);const [key,timer]=timers.entries().next().value;timers.delete(key);await act(async()=>timer.callback());},async close(){try{await act(async()=>root.unmount());actor?.retire();}finally{if(wheelOwned){if(oldRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=oldRAF;if(oldCancel===undefined)delete globalThis.cancelAnimationFrame;else globalThis.cancelAnimationFrame=oldCancel;}if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}}};
}

function playbackProps(){const calls=[],samples=[{time:0,center:0,span:72,rotation:0},{time:1000,center:100,span:72,rotation:0}];return {calls,playing:true,work:{id:'A',events:[{time:0,type:'selection',payload:{}},{time:1000,type:'view',payload:{samples}}]},historyIndex:1,speed:1,state:{view:{center:0,span:72}},playTimer:{current:null},replayClock:{current:{index:null,elapsed:0}},setPlaying:value=>{calls.push(['playing',value]);},setReplayView:value=>{calls.push(['view',value]);},setHistoryIndex:value=>{calls.push(['history',value]);}};}

test('actual playback hook preserves reset-before-start, sample interpolation and elapsed continuity across speed change',async()=>{
 const props=playbackProps(),f=await fixture(playback,'useWorkspacePlayback',props);try{await f.render();assert.deepEqual(props.calls[0],['view',null]);assert.equal([...f.timers.values()][0].delay,1000);f.now=500;await f.frame();assert.equal(props.calls.at(-1)[1].center,50);await f.render({speed:2});assert.equal(props.replayClock.current.elapsed,500);assert.equal([...f.timers.values()][0].delay,250);f.now=625;await f.frame();assert.equal(props.calls.at(-1)[1].center,75);await f.timer();assert.deepEqual(props.calls.slice(-2),[['view',null],['history',2]]);
 }finally{await f.close();assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);}
});

test('actual playback retires old captures and restarts current owner on same event-count workspace rerender',async()=>{
 const props=playbackProps(),f=await fixture(playback,'useWorkspacePlayback',props),other=[];try{await f.render();const timer=[...f.timers.keys()][0],frame=[...f.frames.keys()][0],oldTimer=f.timers.get(timer).callback,oldFrame=f.frames.get(frame);await f.render({work:{...props.work,id:'B'},setHistoryIndex:value=>{other.push(['history',value]);},setReplayView:value=>{other.push(['view',value]);},state:{view:{center:999,span:20}}});assert.notEqual([...f.timers.keys()][0],timer);assert.notEqual([...f.frames.keys()][0],frame);const oldWrites=props.calls.length,newWrites=other.length;await act(async()=>{oldTimer();oldFrame();});assert.equal(props.calls.length,oldWrites);assert.equal(other.length,newWrites);await f.timer();assert.deepEqual(other.slice(-2),[['view',null],['history',2]]);assert.equal(props.calls.length,oldWrites);
 }finally{await f.close();}
});

test('actual playback cleans paused resources, stops at end and retains zero-delay first event',async()=>{
 const props=playbackProps(),f=await fixture(playback,'useWorkspacePlayback',props);try{await f.render();f.now=200;await f.render({playing:false});assert.equal(f.timers.size,0);assert.equal(f.frames.size,0);assert.equal(props.replayClock.current.elapsed,200);await f.render({playing:true,historyIndex:2});assert.deepEqual(props.calls.at(-1),['playing',false]);assert.equal(f.timers.size,0);await f.render({historyIndex:0});assert.equal([...f.timers.values()][0].delay,0);assert.equal(f.frames.size,0);await f.timer();assert.deepEqual(props.calls.at(-1),['history',1]);
 }finally{await f.close();}
});


// Real verified preference + committed source bridge. Native DOM geometry and
// scientific transport remain separate evidence; original playback cases above stay intact.
test('actual owned wheel retains passivefalse units scoped anchor atlas skip and committed producer without listener churn',async()=>{
 const element=host(),calls=[],props={workspaceId:'A',sceneElement:{current:element},view:{center:100,span:100},zoomHandler:{current:null},zoom:(...args)=>calls.push(['legacy-A',...args]),onView:view=>calls.push(['A',view]),viewTimer:{current:100},viewFrame:{current:200}},f=await fixture(wheel,'useViewportWheel',props);
 try{await f.render();const wheelAdds=()=>element.adds.filter(row=>row[0]==='wheel');assert.equal(wheelAdds().length,1);assert.deepEqual(wheelAdds()[0][2],{passive:false});let prevented=0,stopped=0;const event={deltaY:2,deltaMode:1,biolensZoomCoordinate:99,timeStamp:1,preventDefault(){prevented++;},stopPropagation(){stopped++;}};
  element.listeners.get('wheel')(event);assert.equal(calls.length,0,'shared controller retains one RAF boundary');await f.frame();const first=calls[0][1],factor=Math.exp(32*.0018);assert.equal(calls[0][0],'A');assert.equal(first.span,100*factor);assert.ok(Math.abs(first.center-(99+(100-99)*factor))<1e-10);
  const latest=(...args)=>calls.push(['legacy-B',...args]);await f.render({view:first,zoom:latest,onView:view=>calls.push(['B',view])});assert.equal(wheelAdds().length,1);element.listeners.get('wheel')({...event,deltaY:1,deltaMode:2,timeStamp:2});await f.frame();assert.equal(calls.at(-1)[0],'B');assert.equal(calls.at(-1)[1].span,first.span*Math.exp(250*.0018));assert.ok(Math.abs(calls.at(-1)[1].center-(99+(first.center-99)*Math.exp(250*.0018)))<1e-10);
  const count=calls.length;element.listeners.get('wheel')({...event,biolensChromosomeZoom:true,timeStamp:3});assert.equal(calls.length,count);assert.equal(f.frames.size,0);assert.equal(prevented,3);assert.equal(stopped,3);assert.equal(f.cleared.length,0);assert.equal(f.cancelled.length,0);props.zoomHandler.current(.5,99);assert.deepEqual(calls.at(-1),['legacy-B',.5,99]);
 }finally{await f.close();assert.equal(element.listeners.size,0);assert.ok(f.cleared.includes(100));assert.ok(f.cancelled.includes(200));}
});

test('actual wheel reconciles DOM identity immediately and retires queued predecessor source while cleanup reads current refs',async()=>{
 const first=host(),second=host(),calls=[],props={workspaceId:'A',sceneElement:{current:first},zoomHandler:{current:null},zoom(){},onView:next=>calls.push(next),viewTimer:{current:1},viewFrame:{current:2}},f=await fixture(wheel,'useViewportWheel',props);
 try{await f.render();const event={deltaY:20,deltaMode:0,timeStamp:1,preventDefault(){},stopPropagation(){}};first.listeners.get('wheel')(event);const oldFrame=[...f.frames.values()][0];assert.equal(typeof oldFrame,'function');props.sceneElement.current=second;await f.render();assert.equal(first.listeners.has('wheel'),false);assert.equal(second.listeners.has('wheel'),true);assert.equal(f.frames.size,0);await act(async()=>oldFrame());assert.deepEqual(calls,[]);
  const adds=second.adds.filter(row=>row[0]==='wheel').length;second.listeners.get('wheel')({...event,timeStamp:300});const held=[...f.frames.values()][0];await f.render({workspaceId:'B'});assert.equal(second.adds.filter(row=>row[0]==='wheel').length,adds,'source changes update authority without native listener churn');assert.equal(f.frames.size,0);await act(async()=>held());assert.deepEqual(calls,[]);assert.equal(f.cleared.length,0);props.viewTimer.current=3;props.viewFrame.current=4;
 }finally{await f.close();assert.equal(second.listeners.size,0);assert.ok(f.cleared.includes(3));assert.ok(f.cancelled.includes(4));assert.equal(f.cleared.includes(1),false);}
});

test('actual missing-host hook stays absent until a real host commits then binds without needing workspace replacement',async()=>{
 const props={workspaceId:'A',sceneElement:{current:null},zoomHandler:{current:null},zoom(){},viewTimer:{current:null},viewFrame:{current:null}},f=await fixture(wheel,'useViewportWheel',props),element=host();try{await f.render();assert.equal(element.listeners.size,0);props.sceneElement.current=element;await f.render();assert.equal(element.listeners.has('wheel'),true);const adds=element.adds.filter(row=>row[0]==='wheel').length;await f.render({workspaceId:'B'});assert.equal(element.listeners.has('wheel'),true);assert.equal(element.adds.filter(row=>row[0]==='wheel').length,adds);}finally{await f.close();assert.equal(element.listeners.size,0);}
});

test('App preserves committed READ admission playback and late owned wheel bridge before the boot return',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),viewport=app.indexOf('  const {scientific:referenceAccess,read:referenceReadAccess}=useReferenceViewport('),play=app.indexOf('  useWorkspacePlayback('),wheelCall=app.indexOf('  const viewportWheel=useViewportWheel('),bridge=app.indexOf('  const viewerNavigation=useWorkspaceViewerNavigation('),data=app.indexOf('  const sourceData=useMemo('),draft=app.indexOf('const {committedDraftAcceptance,onEditorDraft}=useEditorDraftAcceptance('),playSource=await readFile(new URL('../src/use-workspace-playback.js',import.meta.url),'utf8'),wheelSource=await readFile(new URL('../src/use-viewport-wheel.js',import.meta.url),'utf8'),ownerSource=await readFile(new URL('../src/use-viewer-wheel.js',import.meta.url),'utf8'),controller=await readFile(new URL('../src/viewer-wheel-controller.js',import.meta.url),'utf8');
 assert.ok(viewport<play&&play<data&&data<bridge&&bridge<wheelCall&&wheelCall<app.indexOf('  if (!work)',wheelCall));const dependency=app.indexOf('  const dependencyReadScope=useMemo(');assert.ok(draft<dependency&&dependency<viewport,'actual committed draft acceptance precedes eager READ authority admission');assert.ok(playSource.includes('[historyIndex,work?.id,userId]'));assert.ok(playSource.includes('[playing,work?.id,userId,historyIndex,speed,work?.events]'));assert.ok(playSource.includes("import {useEffect,useLayoutEffect,useMemo,useRef} from 'react'"));assert.ok(playSource.indexOf('  useLayoutEffect(')<playSource.indexOf('  useEffect('));
 assert.ok(wheelSource.indexOf('clearTimeout(viewTimer.current)')<wheelSource.indexOf('zoomHandler.current='));assert.ok(wheelSource.indexOf('zoomHandler.current=')<wheelSource.indexOf('return useViewerWheel('));assert.ok(controller.includes("element.addEventListener('wheel',wheel,{passive:false})"));assert.ok(controller.includes("element.removeEventListener('wheel',wheel)"));assert.ok(ownerSource.includes('old.owner!==context.owner'));assert.ok(ownerSource.includes('controller.current?.cancel()'));assert.ok(ownerSource.includes('controller.current?.element===element'));assert.doesNotMatch(wheelSource,/useRef|useState|useMemo|useCallback/);
});
