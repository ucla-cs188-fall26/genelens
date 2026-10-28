import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {WindowArrangementContext} from '../src/window-arrangement-context.js';

function panel(){
 const style={width:'400px',height:'300px',left:'80px',top:'50px',bottom:'',maxHeight:'',removeProperty(key){this[key==='max-height'?'maxHeight':key]='';}},listeners=new Map();
 return {style,offsetParent:null,tagName:'ASIDE',addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);},getClientRects:()=>[{}],getBoundingClientRect(){const width=parseFloat(style.width)||400,height=parseFloat(style.height)||300;return {left:80,top:50,right:80+width,bottom:50+height,width,height};}};
}
function resizeHost(parent){
 const nodes=new Set();
 function Host(props){const ref=useRef(null);if(!ref.current){const capture=new Set();ref.current={parentElement:parent,setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),releasePointerCapture:id=>capture.delete(id)};}const node=ref.current;node.props=props;
  useLayoutEffect(()=>{nodes.add(node);if(props.ref){if(typeof props.ref==='function')props.ref(node);else props.ref.current=node;}return()=>{nodes.delete(node);if(props.ref){if(typeof props.ref==='function')props.ref(null);else props.ref.current=null;}};},[props.ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 return {create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:'button',props:node.props,node}))}),get nodes(){return [...nodes];}};
}
const event=(node,extra={})=>{const log={prevented:0,stopped:0};return {button:0,pointerId:1,clientX:100,clientY:100,currentTarget:node,preventDefault(){log.prevented++;},stopPropagation(){log.stopped++;},log,...extra};};
const snapshot=parent=>Object.fromEntries(['width','height','left','top','bottom','maxHeight'].map(key=>[key,parent.style[key]]));
async function mounted(run,{persisted=false}={}){
 const old=globalThis.window,oldObserver=globalThis.ResizeObserver,listeners=new Map(),parent=panel(),commits=[],localWrites=[];
 globalThis.window={innerWidth:1200,innerHeight:900,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};globalThis.ResizeObserver=undefined;
 const props={label:'tool panel',onResize:value=>commits.push(value)},arrangement={layout:'studio',presentation:{},setPresentationForLayout:(layout,update)=>localWrites.push({layout,value:update({})})};
 try{await mountedChrome(persisted?'PersistedWindowResize':'WindowResize',props,async f=>{
  const current=()=>f.env.nativeNodes()[0],send=async(name,extra={})=>{const node=current(),e=event(node,extra);await act(async()=>node.props[name](e));return e;};
  await run({...f,parent,commits,localWrites,current,send,snapshot:()=>snapshot(parent),arrangement});
 },{hostFactory:()=>resizeHost(parent),wrap:(Component,value)=>React.createElement(WindowArrangementContext.Provider,{value:arrangement},React.createElement(Component,value))});
 }finally{if(old===undefined)delete globalThis.window;else globalThis.window=old;if(oldObserver===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=oldObserver;}
}
test('real mounted resize pointerup commits once and later lostcapture is inert',()=>mounted(async f=>{
 await f.send('onPointerDown');await f.send('onPointerMove',{clientX:140,clientY:130});assert.equal(f.parent.style.width,'440px');assert.equal(f.commits.length,0);await f.send('onPointerUp');assert.deepEqual(f.commits,[{width:440,height:330}]);await f.send('onLostPointerCapture');assert.equal(f.commits.length,1);
}));
test('actual pointercancel restores pre-drag geometry and does not persist a canceled arrangement',()=>mounted(async f=>{
 const before=f.snapshot();await f.send('onPointerDown');await f.send('onPointerMove',{clientX:140,clientY:130});assert.equal(f.parent.style.width,'440px');await f.send('onPointerCancel');assert.equal(f.commits.length,0,'cancel is not a successful release');assert.deepEqual(f.snapshot(),before);assert.equal(f.localWrites.length,0);
},{persisted:true}));
test('unexpected lostcapture cancels preview and foreign pointer cannot commit it',()=>mounted(async f=>{
 const before=f.snapshot();await f.send('onPointerDown');await f.send('onPointerMove',{clientX:120,clientY:110});await f.send('onPointerUp',{pointerId:2});assert.equal(f.commits.length,0);await f.send('onLostPointerCapture');assert.equal(f.commits.length,0);assert.deepEqual(f.snapshot(),before);
}));
test('modified, composing and already-owned resize arrows are untouched; plain and Shift keep original steps',()=>mounted(async f=>{
 for(const extra of [{metaKey:true},{ctrlKey:true},{altKey:true},{isComposing:true},{nativeEvent:{isComposing:true}},{defaultPrevented:true}]){const before=f.snapshot(),e=await f.send('onKeyDown',{key:'ArrowRight',...extra});assert.equal(e.log.prevented,0,JSON.stringify(extra));assert.equal(e.log.stopped,0);assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);}
 await f.send('onKeyDown',{key:'ArrowRight'});assert.equal(f.parent.style.width,'410px');await f.send('onKeyDown',{key:'ArrowRight',shiftKey:true});assert.equal(f.parent.style.width,'450px');assert.equal(f.commits.length,2);
}));
test('successful persisted resize writes only the actual captured layout and original geometry fields',()=>mounted(async f=>{
 await f.send('onPointerDown');await f.send('onPointerMove',{clientX:120,clientY:110});await f.send('onPointerUp');assert.equal(f.localWrites.length,1);assert.equal(f.localWrites[0].layout,'studio');assert.deepEqual(f.localWrites[0].value,{windowSizes:{tools:{width:420,height:310}},panelWidths:{tools:420}});
},{persisted:true}));
test('reset retires old pointer and keyboard closures, including reset ABA',()=>mounted(async f=>{
 const node=f.current(),old=node.props;await f.send('onPointerDown');await f.send('onPointerMove',{clientX:130});await f.render({resetKey:'other'});const after=f.snapshot();await act(async()=>{old.onPointerMove(event(node,{clientX:160}));old.onPointerUp(event(node));old.onKeyDown(event(node,{key:'ArrowRight'}));});assert.deepEqual(f.snapshot(),after);assert.equal(f.commits.length,0);await f.render({resetKey:undefined});await act(async()=>old.onPointerDown(event(node)));await f.send('onPointerMove',{clientX:150});await f.send('onPointerUp');assert.equal(f.commits.length,0,'old reset token must not revive');
}));
test('same handle moved to a replacement panel cannot commit old geometry into that panel',()=>mounted(async f=>{
 await f.send('onPointerDown');await f.send('onPointerMove',{clientX:130});const replacement=panel(),before=snapshot(replacement);f.current().parentElement=replacement;await f.send('onPointerUp');assert.equal(f.commits.length,0);assert.deepEqual(snapshot(replacement),before);
}));
test('callbacks retained after actual unmount cannot resize or persist',async()=>{
 let retained,node,parent,commits;await mounted(async f=>{node=f.current();retained=node.props;parent=f.parent;commits=f.commits;await f.send('onPointerDown');await f.send('onPointerMove',{clientX:130});});const after=snapshot(parent);retained.onPointerMove(event(node,{clientX:180}));retained.onPointerUp(event(node));retained.onKeyDown(event(node,{key:'ArrowRight'}));retained.onPointerDown(event(node));assert.deepEqual(snapshot(parent),after);assert.equal(commits.length,0);
});
test('held pointer exclusively owns resize; arrows cannot persist an intermediate conflicting geometry',async()=>{
 for(const ending of ['onPointerCancel','onPointerUp'])await mounted(async f=>{
  const before=f.snapshot();await f.send('onPointerDown');await f.send('onPointerMove',{clientX:130,clientY:120});const preview=f.snapshot();const key=await f.send('onKeyDown',{key:'ArrowRight'});assert.equal(key.log.prevented,0);assert.equal(key.log.stopped,0);assert.deepEqual(f.snapshot(),preview);assert.equal(f.commits.length,0);await f.send(ending);if(ending==='onPointerCancel'){assert.deepEqual(f.snapshot(),before);assert.equal(f.commits.length,0);}else assert.deepEqual(f.commits,[{width:430,height:320}]);
 });
});
