import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,createContext,useContext,useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);

// Real original navigator and refs; controlled native focus/visibility only.
async function metadataFocus(value,run,{isCurrent,strict=false}={}){
 const priorWindow=globalThis.window;globalThis.window={addEventListener(){},removeEventListener(){}};
 const Parent=createContext(null),nodes=new Set(),focuses=[],reveals=[],listeners=new Map();let onReveal=null;
 const doc={body:{},activeElement:null,defaultView:{getComputedStyle:()=>({visibility:'visible'})},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},querySelectorAll(){throw Error('No global focus query');}};doc.activeElement=doc.body;
 const focus=node=>{doc.activeElement=node;for(const callback of listeners.get('focusin')||[])callback({target:node});};
 function Host({tag,ref:forwarded,...props}){
  const parent=useContext(Parent),slot=useRef(null);
  if(!slot.current){const node={tag,parentElement:parent,ownerDocument:doc,isConnected:false};node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};node.closest=()=>{for(let current=node;current;current=current.parentElement)if(current.props.hidden||current.props.inert||current.hiddenForTest)return current;return null;};node.getClientRects=()=>node.isConnected&&!node.closest()?[{}]:[];node.focus=options=>{if(node.getClientRects().length&&!node.props.disabled){focuses.push({node,options});focus(node);}};node.scrollIntoView=options=>{reveals.push({node,options});onReveal?.(node);};node.querySelectorAll=()=>[];node.addEventListener=()=>{};node.removeEventListener=()=>{};slot.current=node;}
  const node=slot.current;node.props=props;node.disabled=!!props.disabled;
  useInsertionEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);if(doc.activeElement===node)doc.activeElement=doc.body;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const nativeTypes=new Map();function native(type){if(!nativeTypes.has(type))nativeTypes.set(type,props=>React.createElement(Host,{...props,tag:type}));return nativeTypes.get(type);}
 const host={create:(type,props,...children)=>React.createElement(typeof type==='string'?native(type):type,props,...children),snapshot:()=>({children:[]}),get nodes(){return [...nodes];}};
 try{return await mountedChrome('OriginalMetadataInspection',{selection:{},value,isCurrent},context=>run({...context,doc,focuses,reveals,focus,listeners,setRevealObserver:callback=>{onReveal=callback;}}),{hostFactory:()=>host,wrap:(Component,props)=>strict?React.createElement(React.StrictMode,null,React.createElement(Component,props)):React.createElement(Component,props)});}finally{if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;}
}


const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node)===label);
async function open(env){const details=env.nativeNodes().find(node=>node.tag==='details');await act(async()=>details.props.onToggle({currentTarget:{open:true}}));}

test('explicit metadata descent replacing focused scalar field moves to actual current value heading once',()=>metadataFocus({original:'exact retained string'},async({env,doc,focus,focuses,reveals,render})=>{
 assert.deepEqual(focuses,[]);await open(env);assert.deepEqual(focuses,[]);const invoker=button(env,'Inspect original');assert.ok(invoker);focus(invoker);await act(async()=>invoker.props.onClick({currentTarget:invoker}));
 assert.ok(env.nativeNodes().some(node=>node.tag==='pre'&&text(node)==='exact retained string'),'actual scalar child prerequisite');assert.equal(invoker.isConnected,false,'native-type replacement unmounts original field button');const heading=env.nativeNodes().find(node=>/^h[1-6]$/.test(node.tag)&&text(node).includes('Original metadata value'));assert.ok(heading,'explicit descent needs a literal current-value heading');assert.ok(doc.activeElement===heading,'actual current-value heading must receive focus');assert.deepEqual(reveals.map(entry=>entry.node===heading),[true]);
 await render({});assert.equal(focuses.length,1);assert.equal(reveals.length,1);assert.ok(doc.activeElement===heading);
}));
