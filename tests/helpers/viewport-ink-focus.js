import React,{createContext,useContext,useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {mountedChrome} from './mounted-workspace-chrome.js';
import {createModalFocusOwner} from '../../src/modal-focus-owner.js';

/** Real ink component/hooks; controlled native refs/focus/RAF, not browser proof. */
export async function viewportInkFocus(props,run,{strict=false,component='ViewportInkList'}={}){
 const previous={document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame},nodes=new Set(),focuses=[],reveals=[],listeners=new Map(),frames=new Map(),Parent=createContext(null);let sequence=0,onReveal=null,parentLayer=null,modalRoot=null,modalClose=null;
 const doc={body:{isConnected:true},activeElement:null,defaultView:{getComputedStyle:node=>({visibility:node.visibility||'visible'})},querySelectorAll(selector){if(modalRoot&&selector==='[role="dialog"][aria-modal="true"]')return modalRoot.isConnected?[modalRoot]:[];if(modalRoot&&selector==='[aria-label="Search genome"],.scene canvas,[data-modal-focus-fallback]')return [];throw Error('No global focus query is allowed');},addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback);},removeEventListener(type,callback){listeners.get(type)?.delete(callback);if(!listeners.get(type)?.size)listeners.delete(type);}};doc.activeElement=doc.body;
 const notify=node=>{doc.activeElement=node;for(const listener of [...listeners.get('focusin')||[]])listener({target:node});};
 function Host({tag,ref:forwarded,...value}){
  const parent=useContext(Parent),slot=useRef(null);
  if(!slot.current){const node={tag,parentElement:parent,isConnected:false,ownerDocument:doc};
   node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};
   node.closest=()=>{for(let current=node;current;current=current.parentElement)if(current.props?.hidden||current.props?.inert||current.hiddenForTest)return current;return null;};
   node.getClientRects=()=>node.isConnected&&!node.closest()?[{}]:[];node.querySelectorAll=()=>{throw Error('No guessed local return fallback is allowed');};
   node.focus=options=>{if(node.isConnected&&node.getClientRects().length&&!node.props.disabled&&node.visibility!=='hidden'){focuses.push({node,options});notify(node);}};node.scrollIntoView=options=>{reveals.push({node,options});onReveal?.(node);};slot.current=node;
  }
  const node=slot.current;node.props=value;node.disabled=!!value.disabled;node.tabIndex=value.tabIndex??(['button','input','textarea','select','summary'].includes(tag)?0:-1);node.matches=()=>node.disabled;node.hasAttribute=name=>Object.hasOwn(value,name);
  // StrictMode replays layout effects/refs without physically removing the DOM.
  // Model native connection with the insertion lifetime, not that replay.
  useInsertionEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);if(doc.activeElement===node)doc.activeElement=doc.body;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(value.children).filter(React.isValidElement));
 }
 const host={create:(type,value,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...value,tag:type}:value,...children),snapshot:()=>({children:[]}),get nodes(){return [...nodes];}};
 globalThis.document=doc;globalThis.requestAnimationFrame=callback=>{const id=++sequence;frames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const flush=()=>{for(const [id,callback] of [...frames]){if(!frames.has(id))continue;frames.delete(id);callback();}};
 function attachParentModal(){
  if(parentLayer)throw Error('One actual parent focus owner per fixture');
  const root=[...nodes].find(node=>node.props['aria-label']==='Saved viewport ink');if(!root)throw Error('Actual ink root must mount before composing its parent owner');
  modalRoot={isConnected:true,ownerDocument:doc,tabIndex:-1,getClientRects:()=>[{}],closest:()=>null,matches:()=>false,hasAttribute:name=>name==='data-workspace-modal',contains(target){for(let current=target;current;current=current.parentElement)if(current===this)return true;return false;},querySelectorAll:()=>[modalClose,...nodes].filter(node=>node&&modalRoot.contains(node))};
  modalClose={isConnected:true,parentElement:modalRoot,ownerDocument:doc,tabIndex:0,getClientRects:()=>[{}],closest:()=>null,matches:()=>false,hasAttribute:()=>false,focus(){notify(this);}};root.parentElement=modalRoot;
  const manager=createModalFocusOwner(doc);parentLayer=manager.acquire({element:modalRoot,preferred:modalClose,opener:doc.body,onClose:()=>{throw Error('Parent modal must remain open');}});
  return {handoff:()=>parentLayer.handoff(),close:modalClose};
 }
 const external=()=>({isConnected:true,focus(){notify(this);}});
 try{return await mountedChrome(component,props,({env,render})=>run({env,render,doc,focuses,reveals,setRevealObserver:callback=>{onReveal=callback;},listeners,frames,external,attachParentModal,flush}),{hostFactory:()=>host,wrap:(Component,value)=>strict?React.createElement(React.StrictMode,null,React.createElement(Component,value)):React.createElement(Component,value)});}
 finally{if(parentLayer){parentLayer.release();modalRoot.isConnected=false;modalClose.isConnected=false;flush();}for(const [key,value] of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
