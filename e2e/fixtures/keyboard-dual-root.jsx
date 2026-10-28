import React,{useLayoutEffect,useState} from 'react';
import {createRoot as createDOMRoot} from 'react-dom/client';
import {flushSync as flushDOM} from 'react-dom';
import {createRoot as createSceneRoot,flushSync as flushScene,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {commitKeyboardFrame} from '../../src/keyboard-frame-commit.js';
import ViewerProjection from '../../src/ViewerProjection.jsx';
import NavigationFrameTiming from '../../src/NavigationFrameTiming.jsx';
import {createNavigationViewTiming} from '../../shared/navigation-view-timing.js';
extend(THREE);
const canvas=document.querySelector('canvas'),container=document.querySelector('#dom-root'),sceneRoot=createSceneRoot(canvas),owner={},session=createNavigationViewTiming({isCurrent:()=>true,source:'custom-working'});
let sceneState,setView,currentView,registeredCommit,retiredCommit,updates=0;
const state={genome:'custom',chrom:'SIMULATED',start:0,sequence:'A'.repeat(100),reference:'A'.repeat(100)};
function Scene({view}){return <><ViewerProjection register={(_read,_owner,_pointer,_display,_pan,commit)=>{registeredCommit=commit;return()=>{if(registeredCommit===commit)registeredCommit=null;};}} owner={owner} view={view} strand="+" level="sequence" state={state} chromosomes={[]}/><NavigationFrameTiming measurement={session.capture(view)}/><mesh name="committed-view" userData={{span:view.span,center:view.center}}><boxGeometry/><meshBasicMaterial color="#66dfb1"/></mesh></>;}
function App(){const[view,change]=useState({center:50,span:100,sceneLevel:'sequence'});setView=change;currentView=view;useLayoutEffect(()=>{sceneRoot.render(<Scene view={view}/>);},[view]);return <output aria-label="Committed DOM view" data-span={view.span} data-center={view.center}>{view.span}</output>;}
const capture=()=>({dom:Number(container.querySelector('output')?.dataset.span),scene:sceneState?.scene.getObjectByName('committed-view')?.userData.span??null,sample:session.snapshot().samples?.at(-1)??null});
const ready=(async()=>{await sceneRoot.configure({size:{width:320,height:200,top:0,left:0},dpr:1,frameloop:'never',gl:{antialias:false},onCreated:value=>{sceneState=value;}});const domRoot=createDOMRoot(container);commitKeyboardFrame(()=>domRoot.render(<App/>),flushScene);window.dualRootFixture.domRoot=domRoot;return capture();})();
window.dualRootFixture={ready,capture,run(mode,span){const next={center:50,span,sceneLevel:'sequence'};session.recordView(next,currentView);const update=()=>{updates++;setView(next);};retiredCommit=registeredCommit;if(mode==='dual')commitKeyboardFrame(update,registeredCommit);else if(mode==='dom')flushDOM(update);else update();return {...capture(),updates};},advance(){sceneState.advance(performance.now());return capture();},retired(){let called=0;commitKeyboardFrame(()=>called++,retiredCommit);return called;},failure(){let called=0;try{commitKeyboardFrame(()=>{called++;throw Error('Original keyboard updater failure');},registeredCommit);}catch(error){return{called,message:error.message};}return{called,message:null};},dispose(){flushDOM(()=>window.dualRootFixture.domRoot.unmount());sceneRoot.unmount();session.dispose();}};
