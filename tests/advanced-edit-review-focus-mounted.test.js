import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,createContext,useContext,useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);

// Actual component/producer/model, controlled native refs/focus. Not native CSS,
// clipping, trusted input, browser event order or actual App/surface proof.
async function focusFixture(run,{strict=false,ownedCoordinates=false}={}){
 const priorWindow=globalThis.window;globalThis.window={addEventListener(){},removeEventListener(){}};
 const Parent=createContext(null),nodes=new Set(),focuses=[],reveals=[],listeners=new Map();let onReveal=null,onRef=null;
 const doc={body:{},activeElement:null,defaultView:{getComputedStyle:()=>({visibility:'visible'})},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},querySelectorAll(){throw Error('No global focus query');}};doc.activeElement=doc.body;
 const focus=node=>{doc.activeElement=node;for(const callback of listeners.get('focusin')||[])callback({target:node});};
 function Host({tag,ref:forwarded,...props}){
  const parent=useContext(Parent),slot=useRef(null);
  if(!slot.current){const node={tag,parentElement:parent,ownerDocument:doc,isConnected:false};node.contains=target=>{for(let current=target;current;current=current.parentElement)if(current===node)return true;return false;};node.closest=()=>{for(let current=node;current;current=current.parentElement)if(current.props.hidden||current.props.inert||current.hiddenForTest)return current;return null;};node.getClientRects=()=>node.isConnected&&!node.closest()?[{}]:[];node.focus=options=>{if(node.getClientRects().length&&!node.props.disabled){focuses.push({node,options});focus(node);}};node.scrollIntoView=options=>{reveals.push({node,options});onReveal?.(node);};node.querySelectorAll=()=>[];node.addEventListener=()=>{};node.removeEventListener=()=>{};slot.current=node;}
  const node=slot.current;node.props=props;node.disabled=!!props.disabled;
  useInsertionEffect(()=>{node.isConnected=true;nodes.add(node);return()=>{node.isConnected=false;nodes.delete(node);if(doc.activeElement===node)doc.activeElement=doc.body;};},[]);
  useLayoutEffect(()=>{if(typeof forwarded==='function'){const cleanup=forwarded(node);return typeof cleanup==='function'?cleanup:()=>forwarded(null);}if(forwarded){if(onRef?.(node,forwarded)===false)return;forwarded.current=node;return()=>{if(forwarded.current===node)forwarded.current=null;};}},[forwarded]);
  return React.createElement(Parent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const host={create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[]}),get nodes(){return [...nodes];}};
 try{return await mountedAdvancedEditReview(context=>run({...context,doc,focuses,reveals,focus,listeners,setRevealObserver:callback=>{onReveal=callback;},setRefObserver:callback=>{onRef=callback;}}),{hostFactory:()=>host,strict,ownedCoordinates});}finally{if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow;}
}

test('owned pending coordinate focus interruption is sticky before reentrant source reads and never recursively retires again',async()=>{
 const actor=createVerifiedToolActor('actor');try{await focusFixture(async({env,f,doc,focus})=>{
  const invoker=env.nativeNodes().find(node=>node.tag==='button'&&text(node).trim()==='Replace');focus(invoker);let depth=0,maxDepth=0,reads=0;
  f.onCoordinateRead=()=>{depth++;reads++;maxDepth=Math.max(maxDepth,depth);try{if(depth<4){focus({outside:true});focus(doc.body);}}finally{depth--;}};
  await act(async()=>invoker.props.onClick({currentTarget:invoker}));f.onCoordinateRead=null;
  assert.ok(reads>0,'actual source reader was reached');assert.ok(maxDepth<=2,'first interruption may retire, repeated focus delivery must not recursively retire');assert.equal(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),false);assert.deepEqual(f.issued,[]);assert.deepEqual(f.drafts,[]);
 },{ownedCoordinates:true});}finally{actor.retire();}
});

test('explicit current Replace reveals and focuses its actual comparison heading once without issuing',()=>focusFixture(async({env,f,doc,focuses,reveals,focus,render})=>{
 assert.deepEqual(focuses,[]);assert.deepEqual(reveals,[]);const invoker=env.nativeNodes().find(node=>node.tag==='button'&&text(node).trim()==='Replace');assert.ok(invoker);focus(invoker);
 await act(async()=>invoker.props.onClick({currentTarget:invoker}));
 const region=env.nativeNodes().find(node=>node.props['aria-label']==='Review advanced DNA edit'),heading=env.nativeNodes().find(node=>node.tag==='h3'&&region?.contains(node));assert.ok(heading,'actual comparison child ref prerequisite');
 assert.ok(doc.activeElement===heading,'literal comparison heading must receive explicit review focus');assert.deepEqual(reveals.map(entry=>entry.node===heading),[true]);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);assert.deepEqual(f.drafts,[]);
 await render({});assert.ok(doc.activeElement===heading);assert.equal(focuses.length,1);assert.equal(reveals.length,1);
}));

const nativeButton=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node).trim()===label);
async function requestReview(env,focus,mode='Replace'){const invoker=nativeButton(env,mode);focus(invoker);await act(async()=>invoker.props.onClick({currentTarget:invoker}));return invoker;}

test('Cancel returns literal invoker before unmount and cannot adopt a newer review',()=>focusFixture(async({env,f,doc,focus})=>{
 const invoker=await requestReview(env,focus),oldCancel=nativeButton(env,'Cancel review').props.onClick;await act(async()=>oldCancel());assert.ok(doc.activeElement===invoker);assert.equal(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),false);assert.deepEqual(f.issued,[]);
 await requestReview(env,focus,'Insert');const heading=doc.activeElement;await act(async()=>oldCancel());assert.ok(doc.activeElement===heading);assert.ok(nativeButton(env,'Confirm insertion'));assert.deepEqual(f.issued,[]);
}));

test('newer focus before ref commit wins over explicit review opening',()=>focusFixture(async({env,f,doc,focus,focuses,reveals})=>{
 const invoker=nativeButton(env,'Replace'),other={isConnected:true};focus(invoker);await act(async()=>{invoker.props.onClick({currentTarget:invoker});focus(other);});assert.ok(doc.activeElement===other);assert.deepEqual(focuses,[]);assert.deepEqual(reveals,[]);assert.deepEqual(f.issued,[]);
}));

for(const retirement of ['owner','newfocus','hidden','throw'])test('reentrant '+retirement+' during nearest reveal cannot grant subsequent heading focus',()=>focusFixture(async({env,f,doc,focus,focuses,reveals,setRevealObserver})=>{
 const other={isConnected:true};setRevealObserver(heading=>{if(retirement==='owner')f.uiCurrent={};if(retirement==='newfocus')focus(other);if(retirement==='hidden')heading.hiddenForTest=true;if(retirement==='throw')throw Error('Controlled reveal failure');});const invoker=await requestReview(env,focus);assert.equal(reveals.length,1);assert.deepEqual(focuses,[]);assert.ok(doc.activeElement===(retirement==='newfocus'?other:invoker));assert.deepEqual(f.issued,[]);
}));

test('hidden literal invoker is never revealed or focused and gives no guessed return fallback',()=>focusFixture(async({env,f,doc,focus,reveals,focuses})=>{
 const invoker=nativeButton(env,'Replace');invoker.hiddenForTest=true;focus(invoker);await act(async()=>invoker.props.onClick({currentTarget:invoker}));assert.deepEqual(reveals,[]);assert.deepEqual(focuses,[]);await act(async()=>nativeButton(env,'Cancel review').props.onClick());assert.ok(doc.activeElement===invoker);assert.deepEqual(f.issued,[]);
}));

test('old Cancel after precommit source owner retirement cannot restore or close current comparison',()=>focusFixture(async({env,f,doc,focus,focuses})=>{
 await requestReview(env,focus);const old=nativeButton(env,'Cancel review').props.onClick,heading=doc.activeElement;f.uiCurrent={};await act(async()=>old());assert.ok(doc.activeElement===heading);assert.equal(focuses.length,1);assert.ok(nativeButton(env,'Confirm replacement'));assert.deepEqual(f.issued,[]);
}));

test('Cancel does not steal intervening external focus and actual unmount removes listeners',async()=>{
 let retained;await focusFixture(async({env,f,doc,focus,listeners})=>{await requestReview(env,focus);const cancel=nativeButton(env,'Cancel review').props.onClick,other={isConnected:true};focus(other);await act(async()=>cancel());assert.ok(doc.activeElement===other);retained={cancel,f,doc,other,listeners};});await act(async()=>retained.cancel());assert.ok(retained.doc.activeElement===retained.other);assert.deepEqual(retained.f.issued,[]);assert.ok([...retained.listeners.values()].every(set=>set.size===0));
});

test('actual local field ABA retires comparison and old Cancel without moving focus',()=>focusFixture(async({env,f,doc,focus,focuses})=>{
 await requestReview(env,focus);const old=nativeButton(env,'Cancel review').props.onClick,input=env.nativeNodes().find(node=>node.props['aria-label']==='Replacement DNA'),count=focuses.length;focus(input);await act(async()=>{input.props.onChange({target:{value:'A'}});f.setReplacement('TT');});assert.equal(f.fields.replacementDNA,'TT');await act(async()=>old());assert.ok(doc.activeElement===input);assert.equal(focuses.length,count);assert.deepEqual(f.issued,[]);
}));

test('source owner B then A does not resurrect original opening or refocus on arrival',()=>focusFixture(async({env,f,doc,focus,focuses,reveals,render})=>{
 await requestReview(env,focus);const old=nativeButton(env,'Cancel review').props.onClick,first=f.uiCurrent;const next={};f.uiCurrent=next;await render({uiOwner:next});f.uiCurrent=first;await render({uiOwner:first});const before=doc.activeElement;await act(async()=>old());assert.ok(doc.activeElement===before);assert.equal(focuses.length,1);assert.equal(reveals.length,1);assert.equal(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),false);assert.deepEqual(f.issued,[]);
}));

test('StrictMode actual ref replay preserves one explicit focus and owned Cancel return',()=>focusFixture(async({env,f,doc,focus,focuses,reveals})=>{
 const invoker=await requestReview(env,focus);assert.equal(doc.activeElement.tag,'h3');assert.equal(focuses.length,1);assert.equal(reveals.length,1);await act(async()=>nativeButton(env,'Cancel review').props.onClick());assert.ok(doc.activeElement===invoker);assert.deepEqual(f.issued,[]);
},{strict:true}));

for(const timing of ['reveal','reader'])test('new target then body during advanced '+timing+' cannot grant heading focus',()=>focusFixture(async({env,f,doc,focus,focuses,reveals,setRevealObserver})=>{
 const other={isConnected:true},interrupt=()=>{focus(other);focus(doc.body);};
 setRevealObserver(()=>{if(timing==='reveal')interrupt();else f.onReadCurrent=()=>{f.onReadCurrent=null;interrupt();};});
 await requestReview(env,focus);assert.equal(reveals.length,1,'actual nearest reveal prerequisite');assert.ok(doc.activeElement===doc.body,'intervening focus intent must not be stolen even after it returns to body');assert.equal(focuses.length,0);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);
}));

test('new target then body in initial request admission reader cannot grant later heading focus',()=>focusFixture(async({env,f,doc,focus,focuses,reveals})=>{
 const other={isConnected:true};f.onReadCurrent=()=>{f.onReadCurrent=null;focus(other);focus(doc.body);};
 await requestReview(env,focus);assert.equal(reveals.length,1,'actual preparation/refcommit reaches current heading reveal');assert.ok(doc.activeElement===doc.body,'newer focus during initial current/onPrepare admission must remain authoritative');assert.equal(focuses.length,0);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);
}));

const listenerCount=listeners=>[...listeners.values()].reduce((total,set)=>total+set.size,0);

test('denied precommit owner and invalid preparation clean request observers without any focus owner',()=>focusFixture(async({env,f,doc,focus,listeners})=>{
 const invoker=nativeButton(env,'Replace'),old=invoker.props.onClick,owner=f.uiCurrent;focus(invoker);f.uiCurrent={};await act(async()=>old({currentTarget:invoker}));assert.equal(listenerCount(listeners),0);assert.equal(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),false);
 f.uiCurrent=owner;await act(async()=>env.nativeNodes().find(node=>node.props['aria-label']==='Replacement DNA').props.onChange({target:{value:'Z'}}));const current=nativeButton(env,'Replace');focus(current);await act(async()=>current.props.onClick({currentTarget:current}));assert.equal(listenerCount(listeners),0);assert.equal(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),false);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);
}));

for(const retirement of ['missing-heading-ref','current-false'])test(retirement+' at child ref commit tears down successful-admission watcher',()=>focusFixture(async({env,f,focus,focuses,reveals,listeners,setRefObserver})=>{
 setRefObserver(node=>{if(node.tag!=='h3')return;if(retirement==='missing-heading-ref')return false;f.uiCurrent={};});await requestReview(env,focus);assert.equal(focuses.length,0);assert.equal(reveals.length,0);assert.equal(listenerCount(listeners),0);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);
}));

test('successful superseding reviews retain one return owner and Cancel or field retirement removes it',()=>focusFixture(async({env,f,focus,listeners})=>{
 await requestReview(env,focus);assert.equal(listenerCount(listeners),1,'only ordinary return owner remains after explicit focus');await requestReview(env,focus,'Insert');assert.equal(listenerCount(listeners),1,'supersede disposes original return owner and request watcher');await act(async()=>nativeButton(env,'Cancel review').props.onClick());assert.equal(listenerCount(listeners),0);
 await requestReview(env,focus);assert.equal(listenerCount(listeners),1);await act(async()=>env.nativeNodes().find(node=>node.props['aria-label']==='Replacement DNA').props.onChange({target:{value:'A'}}));assert.equal(listenerCount(listeners),0);assert.deepEqual(f.issued,[]);
}));

test('new owner committed before pending review refs cannot retain admission watcher',()=>focusFixture(async({env,f,focus,render,listeners,focuses,reveals})=>{
 const invoker=nativeButton(env,'Replace'),next={};focus(invoker);await act(async()=>{invoker.props.onClick({currentTarget:invoker});f.uiCurrent=next;await render({uiOwner:next});});assert.equal(listenerCount(listeners),0);assert.equal(focuses.length,0);assert.equal(reveals.length,0);assert.deepEqual(f.issued,[]);
}));
