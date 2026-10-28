import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {useModalFocus} from '../src/use-modal-focus.js';
import {fixture} from './helpers/modal-focus-fixture.js';
test('actual mounted modal focus hook owns lifecycle, current close callback and child handoff',async()=>{
 const f=fixture(),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorRAF=globalThis.requestAnimationFrame,tasks=[];let events,closed=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{tasks.push(fn);return tasks.length;};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness({onClose}){const dialog=useRef(f.element),close=useRef(f.close);events=useModalFocus(dialog,close,onClose,f.doc);return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness,{onClose:()=>closed++})));assert.equal(f.doc.activeElement,f.close);
  await act(async()=>root.render(React.createElement(Harness,{onClose:()=>closed+=10})));events.onKeyDown(f.key('Escape'));assert.equal(closed,10);
  events.onClickCapture();f.fallback.focus();assert.equal(f.doc.activeElement,f.fallback);
  await act(async()=>root.unmount());f.element.isConnected=false;for(const child of f.element.children)child.isConnected=false;
  while(tasks.length)tasks.shift()();assert.equal(f.doc.activeElement,f.fallback);assert.equal(f.listeners.size,0);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=priorRAF;}
});

test('actual mounted nested modal keeps SyntheticEvent native composition Escape and Tab local',async()=>{const f=fixture(),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorRAF=globalThis.requestAnimationFrame,tasks=[],handlers={};let parentClosed=0,childClosed=0;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{tasks.push(fn);return tasks.length;};const canvas={width:20,height:20},root=createRoot(canvas),nested=f.node({modal:true,managed:true,tabIndex:-1,parent:f.element}),nestedClose=f.node({parent:nested}),nestedLast=f.node({parent:nested});nested.children=[nestedClose,nestedLast];nested.isConnected=false;
 function Layer({id,element,preferred,onClose}){const dialog=useRef(element),close=useRef(preferred);handlers[id]=useModalFocus(dialog,close,onClose,f.doc);return null;}
 const render=child=>act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement(Layer,{key:'parent',id:'parent',element:f.element,preferred:f.close,onClose:()=>parentClosed++}),child&&React.createElement(Layer,{key:'child',id:'child',element:nested,preferred:nestedClose,onClose:()=>childClosed++}))));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render(false);f.input.focus();nested.isConnected=true;await render(true);assert.equal(f.doc.activeElement,nestedClose);const behind=f.key('Escape');handlers.parent.onKeyDown(behind);assert.equal(parentClosed,0);assert.equal(behind.stopped,false);
 for(const key of ['Escape','Tab'])for(const nativeEvent of [{isComposing:true,keyCode:0},{isComposing:false,keyCode:229}]){nestedLast.focus();const event=f.key(key,{isComposing:undefined,keyCode:0,nativeEvent});handlers.child.onKeyDown(event);assert.equal(childClosed,0,'Native composition must not close child');assert.equal(event.defaultPrevented,false,'IME keeps default action');assert.equal(event.stopped,true,'Top modal retains scene propagation barrier');assert.equal(f.doc.activeElement,nestedLast,'IME Tab cannot cycle application focus');}
 const tab=f.key('Tab');handlers.child.onKeyDown(tab);assert.equal(tab.defaultPrevented,true);assert.equal(f.doc.activeElement,nestedClose);handlers.child.onKeyDown(f.key('Escape'));assert.equal(childClosed,1);assert.equal(parentClosed,0);await render(false);f.detach(nested);while(tasks.length)tasks.shift()();assert.equal(f.doc.activeElement,f.input);handlers.parent.onKeyDown(f.key('Escape'));assert.equal(parentClosed,1);
 }finally{await act(async()=>root.unmount());while(tasks.length)tasks.shift()();globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=priorRAF;}});
