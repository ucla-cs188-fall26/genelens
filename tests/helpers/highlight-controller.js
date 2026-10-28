import {createWheelGestureSession} from '../../shared/navigation-wheel.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../../shared/model.js';
import {prepareBroadHighlight,broadHighlightContext} from '../../shared/broad-highlight.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const file=new URL('../../src/SceneInteraction.jsx',import.meta.url);let source=await readFile(file,'utf8');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.includes('StableLine')?'const Line=()=>null;':line.replace(spec,spec.startsWith('.')?new URL(spec,file).href:pathToFileURL(require.resolve(spec)).href));
// Keep actual interaction hooks/native listeners; only decorative line is inert.
source=source.replaceAll('setTimeout(','confirmationTimers.setTimeout(').replaceAll('clearTimeout(','confirmationTimers.clearTimeout(');
const {code}=await transform('let confirmationTimers;export function setupHighlightTimers(value){confirmationTimers=value;}\n'+source,{loader:'jsx',format:'esm'}),controller=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')),Interaction=controller.default;
const app=await readFile(new URL('../../src/App.jsx',import.meta.url),'utf8');
function attribute(name){const marker=name+'={',start=app.indexOf(marker,app.indexOf('<GenomeScene'));assert.ok(start>=0,name);let depth=1,quote=null,i=start+marker.length;const begin=i;for(;i<app.length;i++){const c=app[i];if(quote){if(c==='\\'){i++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}assert.equal(depth,0);return app.slice(begin,i);}
const compile=(name,env)=>Function(...Object.keys(env),`return (${attribute(name)});`)(...Object.values(env));
export const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
class Pointer extends Event{constructor(type,fields={}){const {bubbles=true,cancelable=true,...writable}=fields;super(type,{bubbles,cancelable});Object.assign(this,{pointerType:'mouse',pointerId:1,button:0,buttons:type==='pointerup'?0:1,...writable});}}
function nodes(tree){if(!tree||typeof tree!=='object')return [];return [tree,...React.Children.toArray(tree.props?.children).flatMap(nodes)];}
export async function mountedHighlight(run,{genome='custom',chrom='local',origin=100,length=20,level='chromosome',strand='+',sceneChrom=chrom,interactionMode='highlight',defaultInteraction=false,navigationProfile='mouse',sequenceSurface=false,enabled=true,actionFactory,prepareFailure=false}={}){
 if(defaultInteraction)interactionMode=undefined;
 const previous={window:globalThis.window,PointerEvent:globalThis.PointerEvent,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};Object.assign(globalThis,{window:new EventTarget(),PointerEvent:Pointer,IS_REACT_ACT_ENVIRONMENT:true});
 const canvas=new EventTarget(),captured=new Set();let releases=0,canvasRect={left:0,top:0,width:1000,height:800};Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({...canvasRect}),setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>{if(captured.delete(id))releases++;}});
 const root=createRoot(canvas),requests=[],panEvents=[],trees=[],timers=new Map(),controls={current:{enabled:false,target:new THREE.Vector3(),update(){}}};let camera,scene,sceneState,sceneLevel=level,view={center:origin+length/2,span:length},workspaceId='w',userId='u',isLive=true,canEdit=true,generation=0,navigation=null,navGate=null,saveGate=null,clock=0,timerId=0;
 controller.setupHighlightTimers({setTimeout:(callback,ms)=>{const id=++timerId;timers.set(id,{callback,at:clock+ms});return id;},clearTimeout:id=>timers.delete(id)});
 let document=applyAction(initialState(),{id:'load',type:'load',payload:{genome,chrom,start:origin,sequence:'A'.repeat(length),source:'SIMULATED'}});sceneState=sceneChrom===chrom?document:{...document,chrom:sceneChrom,sequence:'',browsingReference:true};
 const workRef={current:{id:'w',state:document}},statusIdentity={current:{workspaceId:'w',userId:'u'}},loadGeneration={get current(){return generation;},set current(value){generation=value;}},committedDraftAcceptance={current:{historyIndex:null}},navigationPreviewRef={get current(){return navigation?{workspaceId,state:{...document,browseLocation:navigation}}:null;}};
 const env={workRef,statusIdentity,loadGeneration,committedDraftAcceptance,navigationPreviewRef,browsingState:s=>s.browseLocation?{...s,...s.browseLocation}:s,prepareBroadHighlight,color:'#123456',activeStrand:strand,user:{id:'u'},action:async(type,payload)=>{requests.push({type,payload});if(saveGate)await saveGate.promise;document=applyAction(document,{id:'annotation-'+requests.length,type,payload});workRef.current.state=document;},frameWorkingDNA:patch=>{generation++;view={...view,...patch};sceneState=document;sceneLevel='sequence';},navigate:destination=>{generation++;navigation=destination;return (navGate?.promise||Promise.resolve()).then(()=>{navigation=null;sceneState={...document,...destination,sequence:'',browsingReference:true};view={center:(destination.start+destination.end)/2,span:destination.end-destination.start};sceneLevel='sequence';},error=>{navigation=null;throw error;});}};
 if(prepareFailure){let first=true;env.prepareBroadHighlight=(...args)=>{if(first){first=false;throw Error('Source preparation failed');}return prepareBroadHighlight(...args);};}
 env.authIdentity={current:{phase:'verified'}};env.committedSceneCardLifetime={current:{}};
 const extension=actionFactory?.({env,requests,workRef,statusIdentity,loadGeneration,navigationPreviewRef})||{};
 if(extension.action)env.action=extension.action;
 const pendingTasks=new Set();
 for(const name of ['action','navigate']){const original=env[name];env[name]=(...args)=>{const pending=Promise.resolve(original(...args));pendingTasks.add(pending);pending.then(()=>pendingTasks.delete(pending),()=>pendingTasks.delete(pending));return pending;};}
 const readOwner=compile('readHighlightOwner',env),commit=compile('onCommitHighlight',env),navigate=compile('onHighlightNavigate',env);
 let statusPortalProps=null;
 function Html(props){if(props.wrapperClass==='highlight-status-portal')statusPortalProps=props;trees.push(props.children);return null;}
 function Surface(){if(sceneLevel==='sequence')return sequenceSurface?React.createElement('mesh',{userData:{genomicTarget:'sequence'}},React.createElement('boxGeometry',{args:[22,1.1,.4]}),React.createElement('meshBasicMaterial',{side:THREE.DoubleSide})):null;const context=broadHighlightContext(sceneState,sceneState.chrom,sceneState.genome==='custom'?sceneState.sequence.length:10000,workspaceId);return React.createElement('mesh',{userData:{highlightSurface:{context,size:context.size,length:22,vertical:sceneLevel==='genome'}}},React.createElement('planeGeometry',{args:sceneLevel==='genome'?[1,22]:[22,1.1]}),React.createElement('meshBasicMaterial',{side:THREE.DoubleSide}));}
 const wheelOwner={},wheelSession=createWheelGestureSession(),wheelPreferences={owner:wheelOwner,profile:navigationProfile,direction:'system'},wheelNavigation={classify:event=>wheelSession.classify(event,wheelPreferences,{owner:wheelOwner,width:1000,height:800})};
 const render=()=>act(async()=>{await Promise.resolve();root.render(React.createElement(React.Fragment,null,React.createElement(Surface),React.createElement(Interaction,{graphicalSelection:extension.graphicalSelection,wheelNavigation,state:sceneState,view,workspaceId,userId,isLive,sceneLevel,readOnly:!canEdit||!isLive||!!navigation,enabled,interactionMode,strand,controls,chromosomes:[{name:sceneState.chrom,size:10000}],readHighlightOwner:()=>({...readOwner(),canEdit:canEdit&&readOwner().canEdit}),onCommitHighlight:commit,onHighlightNavigate:navigate,onRequestExact:extension.onRequestExact,onRange:extension.onRange,onBoundary:extension.onBoundary,onPinPlace:extension.onPinPlace,onSketchCreate:extension.onSketchCreate,highlightStatusPortal:extension.highlightStatusPortal,onGenomicPan:(delta,camera)=>{panEvents.push(delta);view={...view,center:Math.max(origin+Math.min(view.span,length)/2,Math.min(origin+length-Math.min(view.span,length)/2,view.center+delta)),camera};},onPinchView:next=>{view={...view,...next};},onCameraChange:camera=>{view={...view,camera};},Html})));});
 const pointer=(type,x,y=0,fields={})=>act(async()=>{scene.updateMatrixWorld(true);camera.updateMatrixWorld();const p=new THREE.Vector3(x,y,0).project(camera);canvas.dispatchEvent(new Pointer(type,{clientX:canvasRect.left+(p.x+1)*canvasRect.width/2,clientY:canvasRect.top+(1-p.y)*canvasRect.height/2,...fields}));});
 const wheel=(deltaY,fields={})=>act(async()=>{const event=new Event('wheel',{cancelable:true});Object.assign(event,{deltaY,clientX:500,clientY:400,...fields});canvas.dispatchEvent(event);});
 const button=name=>nodes(trees.at(-1)).find(node=>node.type==='button'&&node.props.children===name)||null;
 const status=()=>nodes(trees.at(-1)).find(node=>node.props?.role==='status')?.props.children||'';
 const f={canvas,controls,requests,render,pointer,wheel,button,status,async click(name){const node=button(name);assert.ok(node,name);await act(async()=>node.props.onClick());},async frame(){await act(async()=>root.advance(performance.now()));},async escape(){await act(async()=>window.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'})));},holdNavigation(){return navGate=deferred();},holdSave(){return saveGate=deferred();},get camera(){return camera;},get releases(){return releases;},get captured(){return captured.size;},get document(){return document;},get sceneState(){return sceneState;},get view(){return view;},async transition(patch){if(patch.workspaceId){workspaceId=patch.workspaceId;workRef.current={...workRef.current,id:workspaceId};statusIdentity.current.workspaceId=workspaceId;}if(patch.userId){userId=patch.userId;statusIdentity.current.userId=userId;}if('isLive'in patch){isLive=patch.isLive;committedDraftAcceptance.current.historyIndex=isLive?null:1;}if('canEdit'in patch)canEdit=patch.canEdit;if(patch.edit){document=applyAction(document,{id:'edit',type:'edit',payload:patch.edit});workRef.current.state=document;sceneState=document;}if(patch.sceneLevel)sceneLevel=patch.sceneLevel;if(patch.sceneState)sceneState=patch.sceneState;if(patch.view)view=patch.view;if(patch.newNavigation){generation++;navigation=patch.newNavigation;}await render();}};
 f.tick=async ms=>{clock+=ms;await act(async()=>{for(const [id,timer]of [...timers])if(timer.at<=clock){timers.delete(id);timer.callback();}});};
 Object.defineProperty(f,'scene',{get:()=>scene});
 f.timerCount=()=>timers.size;
 f.captureTimer=()=>[...timers.values()].at(-1)?.callback;
 f.panEvents=panEvents;
 f.statusPortalProps=()=>statusPortalProps;
 f.clientPoint=(x,y=0)=>{scene.updateMatrixWorld(true);camera.updateMatrixWorld();const p=new THREE.Vector3(x,y,0).project(camera);return {clientX:canvasRect.left+(p.x+1)*canvasRect.width/2,clientY:canvasRect.top+(1-p.y)*canvasRect.height/2};};
 f.pointerClient=(type,point,fields={})=>act(async()=>canvas.dispatchEvent(new Pointer(type,{...point,...fields})));
 f.resize=async rect=>{canvasRect={...canvasRect,...rect};canvas.width=canvasRect.width;canvas.height=canvasRect.height;await act(async()=>{await root.configure({size:{...canvasRect},frameloop:'never'});camera.aspect=canvasRect.width/canvasRect.height;camera.updateProjectionMatrix();});};
 Object.assign(f,extension);Object.defineProperty(f,'document',{get:()=>workRef.current.state});
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{camera=state.camera;scene=state.scene;root.advance=state.advance;}});await render();await run(f);}
 finally{
  navGate?.resolve();saveGate?.resolve();let timer;
  try{await act(async()=>{await Promise.race([Promise.allSettled([...pendingTasks]),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Harness cleanup deadline')),5000);})]);});}
  finally{clearTimeout(timer);try{await act(async()=>root.unmount());}finally{for(const [key,value]of Object.entries(previous))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
}
