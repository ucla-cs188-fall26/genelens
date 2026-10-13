import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);let source=await readFile(new URL('../src/WindowResize.jsx',import.meta.url),'utf8');source=source.replace('from \'react\'',`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
source+='\nfunction capture(type,props,...children){if(props.ref)props.ref.current=globalThis.__windowSize.button;globalThis.__windowSize.node={type,props,children};return null;}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function fixture(run){
 const oldWindow=globalThis.window,oldObserver=globalThis.ResizeObserver,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const listeners=new Map(),panelListeners=new Map(),captures=new Set(),observers=[];globalThis.window={innerWidth:1200,innerHeight:900,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);}};
 globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){this.closed=true;}};
 const style={removeProperty(key){delete this[key.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())];}},panel={style,tagName:'SECTION',open:true,addEventListener:(key,fn)=>panelListeners.set(key,fn),removeEventListener:(key,fn)=>{if(panelListeners.get(key)===fn)panelListeners.delete(key);},getClientRects:()=>[{}],getBoundingClientRect:()=>({left:20,top:20,right:20+(parseFloat(style.width)||300),bottom:20+(parseFloat(style.height)||200),width:parseFloat(style.width)||300,height:parseFloat(style.height)||200}),offsetParent:{getBoundingClientRect:()=>({left:0,top:0,right:window.innerWidth,bottom:window.innerHeight,width:window.innerWidth,height:window.innerHeight})}};
 const button={parentElement:panel,setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id)},canvas={width:20,height:20},root=createRoot(canvas);globalThis.__windowSize={button};let props={label:'test',resetKey:'studio'},callbacks=[];
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(production.default,props)));};
 const fire=async(type,patch={})=>act(async()=>globalThis.__windowSize.node.props[type]({currentTarget:button,pointerId:1,button:0,clientX:0,clientY:0,preventDefault(){},stopPropagation(){},...patch}));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({onResize:size=>callbacks.push(size)});await run({render,fire,style,panel,callbacks,listeners,panelListeners,observers});}finally{await act(async()=>root.unmount());globalThis.window=oldWindow;globalThis.ResizeObserver=oldObserver;globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;delete globalThis.__windowSize;}
}
test('mounted restored sizes clamp without saving and recover desired dimensions; reset and partial removal clear old styles',()=>fixture(async f=>{
 await f.render({persistedSize:{width:700,height:500}});assert.equal(f.style.width,'700px');assert.equal(f.style.height,'500px');window.innerWidth=400;window.innerHeight=320;f.listeners.get('resize')();assert.equal(f.style.width,'372px');assert.equal(f.style.height,'292px');assert.deepEqual(f.callbacks,[]);
 window.innerWidth=1200;window.innerHeight=900;f.listeners.get('resize')();assert.equal(f.style.width,'700px');assert.equal(f.style.height,'500px');await f.render({persistedSize:{width:600}});assert.equal(f.style.width,'600px');assert.equal(f.style.height,undefined);await f.render({persistedSize:undefined});assert.equal(f.style.width,undefined);assert.equal(f.style.maxHeight,undefined);
}));
test('mounted closed genomic context stays compact and restores remembered dimensions only when opened',()=>fixture(async f=>{
 f.panel.tagName='DETAILS';f.panel.open=false;await f.render({persistedSize:{width:500,height:400}});assert.equal(f.style.width,undefined);assert.equal(f.style.height,undefined);f.panel.open=true;f.panelListeners.get('toggle')();assert.equal(f.style.width,'500px');assert.equal(f.style.height,'400px');f.panel.open=false;f.panelListeners.get('toggle')();assert.equal(f.style.height,undefined);assert.deepEqual(f.callbacks,[]);
}));
test('mounted resize completion owns pointerdown callback; layout reset cancels without publishing another layout',()=>fixture(async f=>{
 const owners=[];await f.render({onResize:size=>owners.push(['A',size])});await f.fire('onPointerDown');await f.render({onResize:size=>owners.push(['B',size])});await f.fire('onPointerMove',{clientX:60,clientY:50});await f.fire('onPointerUp');assert.equal(owners[0][0],'A');assert.deepEqual(owners[0][1],{width:360,height:250});
 await f.fire('onPointerDown');await f.fire('onPointerMove',{clientX:20,clientY:20});await f.render({resetKey:'immersive',persistedSize:{width:440,height:350}});await f.fire('onPointerUp');assert.equal(owners.length,1);assert.equal(f.style.width,'440px');assert.equal(f.style.height,'350px');
 await f.fire('onKeyDown',{key:'ArrowDown',shiftKey:true});assert.equal(owners[1][0],'B');assert.equal(owners[1][1].height,390);
}));
