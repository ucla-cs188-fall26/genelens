import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useViewportWheel} from '../src/use-viewport-wheel.js';
import {genomeControlOwnsInput} from '../shared/genome-input-ownership.js';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const element=new EventTarget(),zoomed=[];element.clientHeight=800;
 const sceneElement={current:element},zoomHandler={current:null},canvas={width:20,height:20},root=createRoot(canvas);
 function Host(){useViewportWheel({workspaceId:'A',sceneElement,zoomHandler,zoom:(...args)=>zoomed.push(args),viewTimer:{current:null},viewFrame:{current:null}});return null;}
 // Cleanup uses a browser RAF boundary; retain its owner without scheduling work.
 const priorCancel=globalThis.cancelAnimationFrame;globalThis.cancelAnimationFrame=()=>{};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Host)));
  const send=(kind='canvas',patch={})=>{const target=patch.target??{closest:selector=>kind==='canvas'?null:selector.includes(kind)?target:null};const event=new Event('wheel',{cancelable:true});Object.defineProperties(event,{target:{value:target},deltaY:{value:patch.deltaY??40},deltaX:{value:0},deltaMode:{value:0}});element.dispatchEvent(event);return event;};
  await run({send,zoomed});
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(priorCancel===undefined)delete globalThis.cancelAnimationFrame;else globalThis.cancelAnimationFrame=priorCancel;}
}
test('scene wheel does not hijack embedded text, lens, dialog or scrollable card surfaces',()=>fixture(async f=>{
 for(const target of ['textarea','input','select','button','.scene-sequence-lens','[role="dialog"]','[data-genome-input-owner]','.molecule-tooltip','[role="tooltip"]'])assert.equal(f.send(target).defaultPrevented,false,target);
 assert.deepEqual(f.zoomed,[]);
}));
test('zero-motion wheel is not a navigation intent; canvas wheel retains zoom',()=>fixture(async f=>{
 assert.equal(f.send('canvas',{deltaY:0}).defaultPrevented,false);assert.deepEqual(f.zoomed,[]);
 assert.equal(f.send('canvas').defaultPrevented,true);assert.equal(f.zoomed.length,1);assert.ok(f.zoomed[0][0]>1);
}));
test('actual scene context and keyboard handlers preserve native embedded-control intent',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let scene;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.attributes.some(a=>a.name?.name==='aria-label'&&a.value?.value==='3D genome viewport'))scene=node;for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);assert.ok(scene);
 const target={closest:selector=>selector.includes('textarea')?target:null},event={target,key:'ContextMenu',button:2,clientX:10,clientY:10,preventDefault(){throw Error('native event was cancelled');}},contextGesture={current:{x:10,y:10}};
 const denied=()=>{throw Error('scene action stole embedded control input');};
 for(const name of ['onContextMenu','onPointerDown','onPointerUp','onKeyDown']){const node=scene.attributes.find(a=>a.name?.name===name).value.expression;const handler=Function('genomeControlOwnsInput','contextGesture','setContextMenu','typeFromScene',`return (${source.slice(node.start,node.end)});`)(genomeControlOwnsInput,contextGesture,denied,denied);handler(event);}
 assert.equal(contextGesture.current,null);
});
test('composed embedded surfaces and already-owned wheel events do not leak into camera input',()=>{
 const surface={closest:selector=>selector.includes('[data-genome-input-owner]')?surface:null};
 assert.equal(genomeControlOwnsInput({target:{},composedPath:()=>[surface]}),true);
 assert.equal(genomeControlOwnsInput({target:{closest:()=>null},composedPath:()=>[]}),false);
});
test('actual transcript scene and fallback markup own paragraph wheel input in both directions',()=>fixture(async f=>{
 const {parse}=createRequire(import.meta.url)('@babel/parser');
 for(const [file,name]of [['TranscriptContextPresentation.jsx','scene-transcript-context'],['TranscriptContextFallback.jsx','transcript-context-fallback']]){
  const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let opening;
  function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.attributes.some(attribute=>attribute.name?.name==='className'&&attribute.value?.value===name))opening=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
  visit(ast);assert.ok(opening);const marker=opening.attributes.find(attribute=>attribute.name?.name==='data-genome-input-owner');
  // Native paragraph descendants have no keyboard-control shortcut. Their real
  // ancestor declaration, not a CSS class added to routing, owns the wheel.
  const surface={closest:selector=>marker&&selector.includes('[data-genome-input-owner]')?surface:null},paragraph={closest:selector=>surface.closest(selector)};
  for(const deltaY of [600,-2000])assert.equal(f.send('canvas',{target:paragraph,deltaY}).defaultPrevented,false,file+' '+deltaY);
 }
 assert.deepEqual(f.zoomed,[],'inner scroll must not also change genomic span/camera');
}));
