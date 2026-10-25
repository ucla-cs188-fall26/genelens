import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,createContext,useContext,useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);

// Actual component/producer/model, controlled native refs/focus. Not native CSS,
// clipping, trusted input, browser event order or actual App/surface proof.
async function focusFixture(run){
 const priorWindow=globalThis.window;globalThis.window={addEventListener(){},removeEventListener(){}};
 const Parent=createContext(null),nodes=new Set(),focuses=[],reveals=[],listeners=new Map();
 const doc={body:{},activeElement:null,defaultView:{getComputedStyle:()=>({visibility:'visible'})},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},querySelectorAll(){throw Error('No global focus query');}};doc.activeElement=doc.body;
 const focus=node=>{doc.activeElement=node;for(const callback of listeners.get('focusin')||[])callback({target:node});};
 function Host({tag,ref:forwarded,...props}){
  const parent=useContext(Parent),slot=useRef(null);
  if(!slot.current){const node={tag,parentElement:parent,ownerDocument:doc,isConnected:false};node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};node.closest=()=>{for(let current=node;current;current=current.parentElement)if(current.props.hidden||current.props.inert)return current;return null;};node.getClientRects=()=>node.isConnected&&!node.closest()?[{}]:[];node.focus=options=>{if(node.getClientRects().length&&!node.props.disabled){focuses.push({node,options});focus(node);}};node.scrollIntoView=options=>reveals.push({node,options});node.querySelectorAll=()=>[];node.addEventListener=()=>{};node.removeEventListener=()=>{};slot.current=node;}
  const node=slot.current;node.props=props;node.disabled=!!props.disabled;
  useInsertionEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);if(doc.activeElement===node)doc.activeElement=doc.body;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const host={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[]}),get nodes(){return [...nodes];}};
 try{return await mountedAdvancedEditReview(context=>run({...context,doc,focuses,reveals,focus}),{hostFactory:()=>host});}finally{if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;}
}

test('explicit current Replace reveals and focuses its actual comparison heading once without issuing',()=>focusFixture(async({env,f,doc,focuses,reveals,focus,render})=>{
 assert.deepEqual(focuses,[]);assert.deepEqual(reveals,[]);const invoker=env.nativeNodes().find(node=>node.tag==='button'&&text(node).trim()==='Replace');assert.ok(invoker);focus(invoker);
 await act(async()=>invoker.props.onClick({currentTarget:invoker}));
 const region=env.nativeNodes().find(node=>node.props['aria-label']==='Review advanced DNA edit'),heading=env.nativeNodes().find(node=>node.tag==='h3'&&region?.contains(node));assert.ok(heading,'actual comparison child ref prerequisite');
 assert.ok(doc.activeElement===heading,'literal comparison heading must receive explicit review focus');assert.deepEqual(reveals.map(entry=>entry.node===heading),[true]);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);assert.deepEqual(f.drafts,[]);
 await render({});assert.ok(doc.activeElement===heading);assert.equal(focuses.length,1);assert.equal(reveals.length,1);
}));
