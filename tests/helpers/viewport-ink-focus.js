import React,{createContext,useContext,useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {mountedChrome} from './mounted-workspace-chrome.js';

/** Real ink component/hooks; controlled native refs/focus/RAF, not browser proof. */
export async function viewportInkFocus(props,run,{strict=false}={}){
 const previous={document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame},nodes=new Set(),focuses=[],reveals=[],listeners=new Map(),frames=new Map(),Parent=createContext(null);let sequence=0,onReveal=null;
 const doc={body:{isConnected:true},activeElement:null,defaultView:{getComputedStyle:node=>({visibility:node.visibility||'visible'})},querySelectorAll(){throw Error('No global focus query is allowed');},addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback);},removeEventListener(type,callback){listeners.get(type)?.delete(callback);if(!listeners.get(type)?.size)listeners.delete(type);}};doc.activeElement=doc.body;
 const notify=node=>{doc.activeElement=node;for(const listener of [...listeners.get('focusin')||[]])listener({target:node});};
 function Host({tag,ref:forwarded,...value}){
  const parent=useContext(Parent),slot=useRef(null);
  if(!slot.current){const node={tag,parentElement:parent,isConnected:false,ownerDocument:doc};
   node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};
   node.closest=()=>{for(let current=node;current;current=current.parentElement)if(current.props?.hidden||current.props?.inert||current.hiddenForTest)return current;return null;};
   node.getClientRects=()=>node.isConnected&&!node.closest()?[{}]:[];node.querySelectorAll=()=>{throw Error('No guessed local return fallback is allowed');};
   node.focus=options=>{if(node.isConnected&&node.getClientRects().length&&!node.props.disabled&&node.visibility!=='hidden'){focuses.push({node,options});notify(node);}};node.scrollIntoView=options=>{reveals.push({node,options});onReveal?.(node);};slot.current=node;
  }
  const node=slot.current;node.props=value;node.disabled=!!value.disabled;
  // StrictMode replays layout effects/refs without physically removing the DOM.
  // Model native connection with the insertion lifetime, not that replay.
  useInsertionEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);if(doc.activeElement===node)doc.activeElement=doc.body;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(value.children).filter(React.isValidElement));
 }
 const host={create:(type,value,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...value,tag:type}:value,...children),snapshot:()=>({children:[]}),get nodes(){return [...nodes];}};
 globalThis.document=doc;globalThis.requestAnimationFrame=callback=>{const id=++sequence;frames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const external=()=>({isConnected:true,focus(){notify(this);}});
 try{return await mountedChrome('ViewportInkList',props,({env,render})=>run({env,render,doc,focuses,reveals,setRevealObserver:callback=>{onReveal=callback;},listeners,frames,external,flush:()=>{for(const [id,callback] of [...frames]){frames.delete(id);callback();}}}),{hostFactory:()=>host,wrap:(Component,value)=>strict?React.createElement(React.StrictMode,null,React.createElement(Component,value)):React.createElement(Component,value)});}
 finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
