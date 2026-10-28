import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const require=createRequire(import.meta.url);let source=await readFile(new URL('../src/WindowResize.jsx',import.meta.url),'utf8');source=source.replace('from \'react\'',`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
const sizeEntryModule=await actualJsxCompiler()(new URL('../src/WindowSizeEntry.jsx',import.meta.url));source=source.replace("import WindowSizeEntry from './WindowSizeEntry.jsx';",'import WindowSizeEntry from '+JSON.stringify(sizeEntryModule)+';');
source+='\nfunction capture(type,props,...children){if(type==="button"&&props?.ref){props.ref.current=globalThis.__windowSize.button;globalThis.__windowSize.node={type,props,children};}return null;}';
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function fixture(run){
 const oldWindow=globalThis.window,oldObserver=globalThis.ResizeObserver,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const listeners=new Map(),panelListeners=new Map(),captures=new Set(),observers=[];globalThis.window={innerWidth:1200,innerHeight:900,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);}};
 globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;this.targets=new Set();observers.push(this);}observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.closed=true;}};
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
test('mounted fixed-right grown restoration preserves its ending anchor across narrow-to-wide viewport return',()=>fixture(async f=>{
 f.panel.getBoundingClientRect=()=>{const width=parseFloat(f.style.width)||268,height=parseFloat(f.style.height)||200,right=window.innerWidth-20;return {left:right-width,right,top:20,bottom:20+height,width,height};};
 await f.render({horizontalAnchor:()=> 'right',persistedSize:{width:700,height:400}});assert.equal(f.style.width,'700px');assert.equal(f.style.left,'auto');assert.ok(globalThis.__windowSize.node.props.className.includes('window-resize-left'));
 window.innerWidth=560;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'532px');window.innerWidth=1200;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'700px');assert.deepEqual(f.callbacks,[]);
 await f.fire('onPointerDown');await f.fire('onPointerMove',{clientX:-20,clientY:20});await f.fire('onPointerUp');assert.deepEqual(f.callbacks[0],{width:720,height:420});
}));
test('mounted centered grown dimensions recover on both axes without forcing positioned anchors',()=>fixture(async f=>{
 f.panel.getBoundingClientRect=()=>{const width=parseFloat(f.style.width)||400,height=parseFloat(f.style.height)||200,left=(window.innerWidth-width)/2,top=(window.innerHeight-height)/2;return {left,right:left+width,top,bottom:top+height,width,height};};
 await f.render({horizontalAnchor:'center',verticalAnchor:'center',persistedSize:{width:1000,height:700}});assert.equal(f.style.width,'1000px');assert.equal(f.style.height,'700px');assert.equal(f.style.left,undefined);assert.equal(f.style.bottom,undefined);
 window.innerWidth=560;window.innerHeight=500;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'544px');assert.equal(f.style.height,'484px');window.innerWidth=1200;window.innerHeight=900;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'1000px');assert.equal(f.style.height,'700px');assert.deepEqual(f.callbacks,[]);
 await f.fire('onPointerDown');await f.fire('onPointerMove',{clientX:10,clientY:10});await f.fire('onPointerUp');assert.deepEqual(f.callbacks[0],{width:1020,height:720});
}));
test('mounted adaptive grown lens does not use its old near-edge position as a size cap',()=>fixture(async f=>{
 f.panel.getBoundingClientRect=()=>{const width=parseFloat(f.style.width)||268,height=parseFloat(f.style.height)||200,left=window.innerWidth-width-8,top=window.innerHeight-height-8;return {left,right:left+width,top,bottom:top+height,width,height};};
 await f.render({horizontalAnchor:'adaptive',verticalAnchor:'adaptive',persistedSize:{width:700,height:500}});assert.equal(f.style.width,'700px');assert.equal(f.style.height,'500px');assert.equal(f.style.bottom,undefined);
 window.innerWidth=560;window.innerHeight=400;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'544px');assert.equal(f.style.height,'384px');window.innerWidth=1200;window.innerHeight=900;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'700px');assert.equal(f.style.height,'500px');assert.deepEqual(f.callbacks,[]);
}));
test('mounted hidden-to-visible and replaced containing parents rebind the observer without saving',()=>fixture(async f=>{
 const initialParent=f.panel.offsetParent;f.panel.offsetParent=null;await f.render({persistedSize:{width:600,height:400}});const observer=f.observers.at(-1);assert.equal(observer.targets.has(initialParent),false);f.panel.offsetParent=initialParent;await act(async()=>observer.fn());assert.equal(observer.targets.has(initialParent),true);
 const replacement={getBoundingClientRect:()=>({left:0,top:0,right:400,bottom:300,width:400,height:300})};f.panel.offsetParent=replacement;await act(async()=>observer.fn());assert.equal(observer.targets.has(initialParent),false);assert.equal(observer.targets.has(replacement),true);assert.equal(f.style.width,'372px');assert.equal(f.style.height,'272px');assert.deepEqual(f.callbacks,[]);
}));
test('callable right-to-left and bottom-to-adaptive responsive modes release only raw-owned overrides',()=>fixture(async f=>{
 f.style.left='50px';f.style.top='180px';
 await f.render({horizontalAnchor:()=>window.innerWidth>=900?'right':'left',verticalAnchor:()=>window.innerWidth>=900?'adaptive':'bottom',persistedSize:{width:400,height:300}});assert.equal(f.style.left,'auto');assert.equal(f.style.top,'180px');
 window.innerWidth=560;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.left,'50px');assert.equal(f.style.top,'auto');assert.ok(globalThis.__windowSize.node.props.className.includes('window-resize-top'));assert.ok(!globalThis.__windowSize.node.props.className.includes('window-resize-left'));
 window.innerWidth=1200;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.top,'180px');assert.equal(f.style.left,'auto');
 // External lens placement may write a newer anchor while mobile mode is held.
 window.innerWidth=560;await act(async()=>f.listeners.get('resize')());f.style.top='220px';window.innerWidth=1200;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.top,'220px','Do not overwrite external placement with a stale raw-owned original');
}));
test('a single responsive restoration measures newly resolved right/bottom and left/top anchors before clamping',()=>fixture(async f=>{
 f.style.left='50px';f.style.top='120px';
 f.panel.getBoundingClientRect=()=>{const width=parseFloat(f.style.width)||268,height=parseFloat(f.style.height)||200,left=f.style.left==='auto'?window.innerWidth-width-20:parseFloat(f.style.left)||50,top=f.style.top==='auto'?window.innerHeight-height-20:parseFloat(f.style.top)||120;return {left,right:left+width,top,bottom:top+height,width,height};};
 await f.render({horizontalAnchor:()=>window.innerWidth>=900?'right':'left',verticalAnchor:()=>window.innerWidth>=900?'bottom':'top',persistedSize:{width:700,height:600}});
 assert.equal(f.style.width,'700px','Apply right anchor before measuring default left-anchored geometry');assert.equal(f.style.height,'600px','Apply bottom anchor before measuring default top-anchored geometry');
 window.innerWidth=560;window.innerHeight=400;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'502px');assert.equal(f.style.height,'272px');const box=f.panel.getBoundingClientRect();assert.equal(box.left,50);assert.equal(box.top,120);assert.ok(box.right<=window.innerWidth-8);assert.ok(box.bottom<=window.innerHeight-8);assert.deepEqual(f.callbacks,[]);
 window.innerWidth=1200;window.innerHeight=900;await act(async()=>f.listeners.get('resize')());assert.equal(f.style.width,'700px');assert.equal(f.style.height,'600px');
}));
