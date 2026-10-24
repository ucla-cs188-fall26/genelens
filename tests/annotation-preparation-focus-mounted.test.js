import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useLayoutEffect,useRef} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

function nativeHost(){
 const nodes=new Set(),doc={activeElement:null,addEventListener(){},removeEventListener(){},defaultView:{getComputedStyle:()=>({visibility:'visible',display:'block'})}};
 function Host({tag,...props}){
  const ref=useRef(null);if(!ref.current)ref.current={tag,ownerDocument:doc,isConnected:true,getClientRects(){return this.visible===false?[]:[{}];},closest(){return null;},focus(){doc.activeElement=this;this.focuses=(this.focuses||0)+1;},scrollIntoView(){this.scrolls=(this.scrolls||0)+1;},setSelectionRange(){},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:200,height:30})};
  const node=ref.current;node.props=props;node.disabled=!!props.disabled;node.value=props.value??'';
  useLayoutEffect(()=>{nodes.add(node);node.isConnected=true;let cleanup;if(typeof props.ref==='function')cleanup=props.ref(node);else if(props.ref)props.ref.current=node;return()=>{nodes.delete(node);node.isConnected=false;if(typeof cleanup==='function')cleanup();else if(typeof props.ref==='function')props.ref(null);else if(props.ref?.current===node)props.ref.current=null;};},[props.ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 return {doc,nodes,create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[...nodes].map(node=>({type:node.tag,props:node.props}))})};
}
async function editor(run){
 const actor=createVerifiedToolActor('focus-user');const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
 let host;const ref={current:null},props={state:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',annotations:[],sequenceRevision:{id:'one'}},range:{start:0,end:2},recoveryKey:'focus-work',userId:'focus-user',isLive:true,onError:()=>{},annotationInputRef:ref};
 try{return await mountedChrome('InlineSequenceEditor',props,f=>run({...f,ref,host}),{hostFactory:()=>host=nativeHost()});}finally{actor.retire();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
test('actual annotation preparation field exposes its literal ref and consumes only an explicit current visible request',()=>editor(async f=>{
 assert.ok(f.ref.current,'literal existing annotation field ref');assert.equal(f.ref.current.props['aria-label'],'Name highlighted DNA annotation');assert.equal(f.ref.current.focuses||0,0);
 const request={token:{},isCurrent:()=>true};await f.render({annotationFocusRequest:request});assert.ok(f.host.doc.activeElement===f.ref.current);assert.equal(f.ref.current.focuses,1);assert.equal(f.ref.current.scrolls,1);await f.render({annotationFocusRequest:request});assert.equal(f.ref.current.focuses,1);
}));
test('actual sole GenomeSearch input exposes an optional literal ref without changing its controlled handlers',async()=>{
 let host;const inputRef={current:null},changes=[];
 await mountedChrome('GenomeSearch',{inputRef,value:'SIMULATED',matches:[],suggestionIndex:-1,searching:false,decode:value=>value,onChange:event=>changes.push(event.target.value)},async()=>{
  assert.ok(inputRef.current,'actual sole search input ref');assert.equal(inputRef.current.props.role,'combobox');inputRef.current.props.onChange({target:{value:'other'}});assert.deepEqual(changes,['other']);assert.equal(inputRef.current.focuses||0,0);
 },{hostFactory:()=>host=nativeHost()});assert.equal(inputRef.current,null);
});
test('hidden annotation preparation waits without consumption, then only the current visible request reveals the same field',()=>editor(async f=>{
 const node=f.ref.current,request={token:{},isCurrent:()=>true};node.visible=false;await f.render({annotationFocusRequest:request,focusEnabled:false});assert.equal(node.focuses||0,0);assert.equal(node.scrolls||0,0);
 node.visible=true;await f.render({focusEnabled:true});assert.ok(f.ref.current===node);assert.equal(node.focuses,1);assert.equal(node.scrolls,1);
 await f.render({annotationFocusRequest:{...request}});assert.equal(node.focuses,1,'wrapping a consumed token does not authorize another arrival');
}));
test('retired request and source ABA cannot focus the old or returned annotation field',()=>editor(async f=>{
 const original=f.ref.current,source=f.env.output;let allowed=true;const request={token:{},isCurrent:()=>allowed};
 await f.render({focusEnabled:false,annotationFocusRequest:request});allowed=false;await f.render({focusEnabled:true});assert.equal(original.focuses||0,0);allowed=true;await f.render({annotationFocusRequest:request});assert.equal(original.focuses||0,0);
 const pending={token:{},isCurrent:()=>true};await f.render({focusEnabled:false,annotationFocusRequest:pending});
 const a={genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',annotations:[],sequenceRevision:{id:'one'}};
 await f.render({state:{...a,chrom:'other'}});await f.render({state:a,focusEnabled:true});assert.equal(original.focuses||0,0);
 assert.ok(source,'actual full editor return was mounted');
}));
test('explicit current request respects readonly and newer focus ownership without changing preparation',()=>editor(async f=>{
 const node=f.ref.current,request={token:{},isCurrent:()=>true};await f.render({readOnly:true,annotationFocusRequest:request});assert.equal(node.focuses||0,0);
 await f.render({readOnly:false});assert.equal(node.focuses||0,0,'permission replacement retires old arrival');
 const fresh={token:{},isCurrent:()=>false};await f.render({annotationFocusRequest:fresh});assert.equal(node.focuses||0,0);assert.equal(node.value,'');
}));
test('literal annotation callback ref preserves React cleanup once without a spurious null callback',async()=>{
 let attached=0,cleaned=0;await editor(async f=>{
  const callback=node=>{assert.ok(node);attached++;return()=>cleaned++;};await f.render({annotationInputRef:callback});assert.equal(attached,1);await f.render({annotationInputRef:callback});assert.equal(attached,1);assert.equal(cleaned,0);
 });assert.equal(cleaned,1);
});
test('nearest reveal rechecks current request before focus, and unmount clears the exact field ref',async()=>{
 let ref,node;await editor(async f=>{
  ref=f.ref;node=ref.current;let allowed=true;node.scrollIntoView=()=>{allowed=false;};await f.render({annotationFocusRequest:{token:{},isCurrent:()=>allowed}});assert.equal(node.focuses||0,0);
 });assert.equal(ref.current,null);assert.equal(node.isConnected,false);
});
