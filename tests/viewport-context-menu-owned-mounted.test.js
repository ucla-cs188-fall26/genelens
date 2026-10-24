import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
let cssMinimum;
require('postcss').parse(await readFile(new URL('../src/studio.css',import.meta.url),'utf8')).walkRules(rule=>{if(rule.selector==='.studio-app .viewport-context-menu')rule.walkDecls('min-width',declaration=>{assert.match(declaration.value,/^\d+(?:\.\d+)?px$/,'controlled host models the actual literal CSS minimum');cssMinimum=parseFloat(declaration.value);});});assert.ok(Number.isFinite(cssMinimum));
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
async function mounted(run,{width=200,height=200,strict=false}={}){
 const key='__contextOwned'+(++serial),nodes=new Set(),focus=[],scrolls=[],frames=new Map(),listeners=new Map(),calls=[],closes=[],observers=[],delivered=[];let permitted=true,props,root,currentSource;
 const body={},doc={body,activeElement:null,addEventListener:(name,fn)=>{const set=listeners.get(name)||new Set();set.add(fn);listeners.set(name,set);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn)};
 const rootNode={isConnected:true,ownerDocument:doc,contains:node=>node===invoker||nodes.has(node),querySelectorAll:()=>[],getBoundingClientRect:()=>({left:0,top:0,right:width,bottom:height,width,height})};
 const invoker={isConnected:true,disabled:false,ownerDocument:doc,closest:()=>null,getClientRects:()=>[{}],focus(){doc.activeElement=this;focus.push('invoker');for(const callback of listeners.get('focusin')||[])callback({target:this});}};doc.activeElement=invoker;
 const win={innerWidth:width,innerHeight:height,addEventListener:doc.addEventListener,removeEventListener:doc.removeEventListener,getComputedStyle:()=>({visibility:'visible'})};doc.defaultView=win;
 const old={window:globalThis.window,document:globalThis.document,raf:globalThis.requestAnimationFrame,cancel:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT,observer:globalThis.ResizeObserver};globalThis.window=win;globalThis.document=doc;globalThis.requestAnimationFrame=callback=>{const id=frames.size+1;frames.set(id,callback);delivered.push(callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;observers.push(this);}observe(node){this.node=node;}disconnect(){this.closed=true;}};
 const types=new Map();function native(tag){if(!types.has(tag))types.set(tag,function Host(value){const ref=useRef(null);if(!ref.current)ref.current={tag,isConnected:true,ownerDocument:doc,closest:selector=>selector==='.studio-app'?rootNode:null,getClientRects:()=>[{}],contains:node=>nodes.has(node),scrollIntoView:options=>scrolls.push(options),getBoundingClientRect(){const style=this.props.style||{},left=Number(style.left)||0,top=Number(style.top)||0,w=Math.max(this.props.role==='menu'?(Number.isFinite(parseFloat(style.minWidth))?parseFloat(style.minWidth):cssMinimum):0,Math.min(222,parseFloat(style.maxWidth)||222)),h=Math.min(420,parseFloat(style.maxHeight)||420);return {left,top,right:left+w,bottom:top+h,x:left,y:top,width:w,height:h};},focus(){doc.activeElement=this;focus.push(text(this.props.children));for(const callback of listeners.get('focusin')||[])callback({target:this});}};const node=ref.current;node.props=value;node.disabled=!!value.disabled;useLayoutEffect(()=>{nodes.add(node);node.isConnected=true;let cleanup;if(typeof value.ref==='function')cleanup=value.ref(node);else if(value.ref)value.ref.current=node;return()=>{nodes.delete(node);node.isConnected=false;if(typeof cleanup==='function')cleanup();else if(typeof value.ref==='function')value.ref(null);else if(value.ref?.current===node)value.ref.current=null;};},[value.ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(value.children).filter(React.isValidElement));});return types.get(tag);}
 const env={create:(type,value,...children)=>React.createElement(typeof type==='string'?native(type):type,value,...children)};globalThis[key]=env;
 try{
  const url=new URL('../src/StudioChrome.jsx',import.meta.url);let source=await readFile(url,'utf8');currentSource=source;const imports=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration'),changes=[];
  for(const node of imports){if(node.source.value==='lucide-react'){changes.push({start:node.start,end:node.end,value:'const '+node.specifiers.map(spec=>spec.local.name+'=()=>null').join(',')+';'});continue;}changes.push({start:node.source.start,end:node.source.end,value:JSON.stringify(node.source.value.startsWith('.')?new URL(node.source.value,url).href:pathToFileURL(require.resolve(node.source.value)).href)});}for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+='\nconst create=globalThis['+JSON.stringify(key)+'].create;';const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'}),actual=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#'+serial);
  props={position:{x:180,y:180},scope:{owner:{},isCurrent:()=>permitted,invoker},rootRef:{current:rootNode},onClose:value=>closes.push(value),...Object.fromEntries(['Frame','Select','Edit','Annotate','Properties','Search'].map(name=>['on'+name,()=>calls.push(name)]))};
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(actual.StudioContextMenu,props)):React.createElement(actual.StudioContextMenu,props)));};await render({});
  await run({get nodes(){return [...nodes];},find:predicate=>[...nodes].find(predicate),doc,win,rootNode,invoker,focus,scrolls,calls,closes,render,observers,delivered,listeners,get props(){return props;},retire:()=>{permitted=false;},flush:async()=>{await act(async()=>{const pending=[...frames.values()];frames.clear();for(const callback of pending)callback();});},source:currentSource});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];for(const [name,value]of [['window',old.window],['document',old.document],['requestAnimationFrame',old.raf],['cancelAnimationFrame',old.cancel],['IS_REACT_ACT_ENVIRONMENT',old.act],['ResizeObserver',old.observer]])if(value===undefined)delete globalThis[name];else globalThis[name]=value;}
}
test('actual current context menu preserves original Frame callback effect exactly once',()=>mounted(async f=>{const item=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome');assert.ok(item);await act(async()=>item.props.onClick());assert.deepEqual(f.calls,['Frame']);assert.equal(f.closes.length,1);}));
test('actual menu placement cannot start outside a200x200 viewport',()=>mounted(async f=>{const menu=f.find(node=>node.props.role==='menu');assert.ok(menu);assert.ok(menu.props.style.left>=8,'left safe margin');assert.ok(menu.props.style.top>=8,'top safe margin');}));
test('actual explicit menu open focuses its first action rather than leaving genome keys outside',()=>mounted(async f=>{const item=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome');assert.ok(f.doc.activeElement===item,'literal first-item focus mismatch');}));
test('retained item callback must not invoke after supplied current owner retires',()=>mounted(async f=>{const item=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome'),invoke=item.props.onClick;f.retire();await act(async()=>invoke());assert.deepEqual(f.calls,[]);assert.deepEqual(f.closes,[]);}));

async function key(f,key,extra={}){const counts={prevented:0,stopped:0},menu=f.find(node=>node.props.role==='menu'),event={key,target:f.doc.activeElement,currentTarget:menu,timeStamp:100,preventDefault(){counts.prevented++;},stopPropagation(){counts.stopped++;},...extra};await act(async()=>menu.props.onKeyDown(event));return counts;}
const label=f=>f.doc.activeElement.props?.['aria-label']||text(f.doc.activeElement.props?.children);
test('owned Up/Down/Home/End/typeahead move real item focus and Enter invokes exact current callback once',()=>mounted(async f=>{
 await key(f,'ArrowDown');assert.equal(label(f),'Select bases');await key(f,'End');assert.equal(label(f),'Find gene or locationF3');await key(f,'ArrowDown');assert.equal(label(f),'Close context menu');await key(f,'ArrowUp');assert.equal(label(f),'Find gene or locationF3');await key(f,'Home');assert.equal(label(f),'Close context menu');await key(f,'p',{timeStamp:1000});assert.equal(label(f),'PropertiesN');await key(f,'f',{timeStamp:2000});assert.equal(label(f),'Find gene or locationF3');await key(f,'f',{timeStamp:2100});assert.equal(label(f),'Frame opened DNAHome');assert.ok(f.scrolls.length>=7);await key(f,'Enter');await key(f,'Enter');assert.deepEqual(f.calls,['Frame']);assert.equal(f.closes.length,1);assert.ok(f.closes[0].expectedPosition===f.props.position);assert.equal(f.closes[0].reason,'command');
}));
test('IME, modified and already-owned menu keys neither navigate nor invoke; Space uses actual focused item',()=>mounted(async f=>{
 const before=f.focus.length;for(const extra of [{defaultPrevented:true},{isComposing:true},{nativeEvent:{isComposing:true}},{keyCode:229},{metaKey:true},{ctrlKey:true},{altKey:true}]){const log=await key(f,'ArrowDown',extra);assert.deepEqual(log,{prevented:0,stopped:0});}assert.equal(f.focus.length,before);assert.deepEqual(f.calls,[]);await key(f,'ArrowDown');await key(f,' ');assert.deepEqual(f.calls,['Select']);assert.equal(f.closes.length,1);
}));
test('Escape returns to literal current invoker after close commit; Tab closes without stealing subsequent focus',async()=>{
 await mounted(async f=>{await key(f,'Escape');assert.equal(f.closes[0].reason,'escape');await f.render({position:null});await f.flush();assert.ok(f.doc.activeElement===f.invoker,'owned literal return mismatch');});
 await mounted(async f=>{const result=await key(f,'Tab');assert.equal(result.prevented,0);assert.equal(f.closes[0].reason,'tab');assert.deepEqual(f.calls,[]);await f.render({position:null});await f.flush();assert.equal(f.focus.filter(value=>value==='invoker').length,0);});
});
test('position and owner ABA retire captured item, Close and keyboard handlers',()=>mounted(async f=>{
 const initial=f.props.position,scope=f.props.scope,item=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome'),close=f.find(node=>node.props['aria-label']==='Close context menu'),menu=f.find(node=>node.props.role==='menu'),oldKey=menu.props.onKeyDown,old=[item.props.onClick,close.props.onClick,()=>oldKey({key:'ArrowDown',target:item,preventDefault(){throw Error('stale prevented');}})];
 await f.render({position:{x:90,y:90}});await f.render({position:initial});for(const invoke of old)await act(async()=>invoke());assert.deepEqual(f.calls,[]);assert.deepEqual(f.closes,[]);const held=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;await f.render({scope:{owner:{},isCurrent:()=>true,invoker:f.invoker}});await f.render({scope});await act(async()=>held());assert.deepEqual(f.calls,[]);assert.deepEqual(f.closes,[]);
}));
test('reentrant invocation is once-only and close metadata cannot erase a queued replacement',()=>mounted(async f=>{
 let invoke,parentPosition=f.props.position;const original=parentPosition,replacement={x:40,y:40};await f.render({onFrame:()=>{f.calls.push('Frame');invoke();parentPosition=replacement;},onClose:request=>{f.closes.push(request);if(parentPosition===request.expectedPosition)parentPosition=null;}});invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;await act(async()=>invoke());assert.deepEqual(f.calls,['Frame']);assert.equal(f.closes.length,1);assert.ok(f.closes[0].expectedPosition===original);assert.ok(parentPosition===replacement,'replacement-safe adapter contract');
}));
test('supplied null root denies callbacks before parent render and supplied invalid scope never grants legacy authority',()=>mounted(async f=>{
 const invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;f.props.rootRef.current=null;await act(async()=>invoke());assert.deepEqual(f.calls,[]);assert.deepEqual(f.closes,[]);await f.render({scope:null});const held=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;await act(async()=>held());assert.deepEqual(f.calls,[]);
}));
test('reentrant currentness reader cannot substitute a foreign root during admission',()=>mounted(async f=>{
 const real=f.props.rootRef.current;await f.render({scope:{...f.props.scope,isCurrent:()=>{f.props.rootRef.current=null;return true;}}});const invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;await act(async()=>invoke());assert.deepEqual(f.calls,[]);assert.deepEqual(f.closes,[]);f.props.rootRef.current=real;
}));
test('legacy omitted scope preserves original no-argument close callback',()=>mounted(async f=>{
 await f.render({scope:undefined});const close=f.find(node=>node.props['aria-label']==='Close context menu');await act(async()=>close.props.onClick());assert.equal(f.closes.length,1);assert.equal(f.closes[0],undefined);assert.deepEqual(f.calls,[]);
}));
test('actual unmount retires retained command and close handlers',async()=>{
 let item,close,calls,closes;await mounted(async f=>{item=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;close=f.find(node=>node.props['aria-label']==='Close context menu').props.onClick;calls=f.calls;closes=f.closes;});item();close();assert.deepEqual(calls,[]);assert.deepEqual(closes,[]);
});
test('measured content and viewport changes re-clamp while superseded observers are inert',()=>mounted(async f=>{
 const old=f.observers.at(-1);f.win.innerWidth=500;f.win.innerHeight=600;await act(async()=>{for(const callback of f.listeners.get('resize')||[])callback();});await act(async()=>f.observers.at(-1).fn());const menu=f.find(node=>node.props.role==='menu');assert.equal(menu.props.style.left,180);assert.equal(menu.props.style.top,172);assert.equal(menu.props.style.maxWidth,484);assert.equal(menu.props.style.maxHeight,584);assert.equal(old.closed,true);await f.render({position:null});assert.equal(f.nodes.length,0);await act(async()=>old.fn());assert.equal(f.nodes.length,0);
}));
test('root retirement and re-entry cannot revive a captured popup callback',()=>mounted(async f=>{
 const root=f.props.rootRef.current,held=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;f.props.rootRef.current=null;await f.render({});f.props.rootRef.current=root;await f.render({});await act(async()=>held());assert.deepEqual(f.calls,[]);const current=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;await act(async()=>current());assert.deepEqual(f.calls,['Frame']);
}));
test('StrictMode wrapper preserves owned return and disposes every focus/size listener',async()=>{
 let held;await mounted(async f=>{held=f;await key(f,'Escape');await f.render({position:null});await f.flush();assert.ok(f.doc.activeElement===f.invoker);},{strict:true});assert.equal([...held.listeners.values()].reduce((sum,set)=>sum+set.size,0),0);assert.equal(held.observers.every(observer=>observer.closed),true);
});
test('new current focus or owner revocation defeats an already queued return',async()=>{
 for(const reason of ['focus','owner'])await mounted(async f=>{await key(f,'Escape');await f.render({position:null});if(reason==='owner')f.retire();else{f.doc.activeElement={isConnected:true};for(const callback of f.listeners.get('focusin')||[])callback({target:f.doc.activeElement});}await f.flush();assert.equal(f.focus.filter(value=>value==='invoker').length,0);});
});
test('actual stylesheet minimum cannot override measured small-viewport containment',()=>mounted(async f=>{
 const menu=f.find(node=>node.props.role==='menu'),box=menu.getBoundingClientRect();assert.ok(box.left>=8&&box.right<=f.win.innerWidth-8,'CSS-constrained menu must fit actual available width');
}));
test('throwing trusted callback still closes only its own popup and preserves the original throw',()=>mounted(async f=>{
 const failure=new Error('SIMULATED callback failure');await f.render({onFrame:()=>{f.calls.push('Frame');throw failure;}});const invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;assert.throws(invoke,error=>error===failure);assert.deepEqual(f.calls,['Frame']);assert.equal(f.closes.length,1);assert.ok(f.closes[0].expectedPosition===f.props.position);const close=f.find(node=>node.props['aria-label']==='Close context menu').props.onClick;close();assert.equal(f.closes.length,1);
}));
test('focus return rechecks root identity after the external lifetime reader',()=>mounted(async f=>{
 let swap=false;const real=f.props.rootRef.current,foreign={...real};await f.render({scope:{...f.props.scope,isCurrent:()=>{if(swap)f.props.rootRef.current=foreign;return true;}}});await key(f,'Escape');await f.render({position:null});swap=true;await f.flush();assert.equal(f.focus.filter(value=>value==='invoker').length,0,'external lifetime callback cannot substitute a different root');
}));
test('a secondary close callback error does not replace the original trusted action error',()=>mounted(async f=>{
 const actionError=new Error('SIMULATED original action'),closeError=new Error('SIMULATED close');await f.render({onFrame:()=>{throw actionError;},onClose:request=>{f.closes.push(request);throw closeError;}});const invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children)==='Frame opened DNAHome').props.onClick;assert.throws(invoke,error=>error===actionError);assert.equal(f.closes.length,1);
}));

test('shared action metadata leaves unavailable original action focusable with its exact visible reason',()=>mounted(async f=>{
 await f.render({readAction:id=>id==='frame'?{enabled:false,disabledReason:'Recorded reference has no frame extent.'}:{enabled:true}});
 const frame=f.find(node=>node.props.role==='menuitem'&&text(node.props.children).startsWith('Frame opened DNA'));
 assert.equal(frame.props['aria-disabled'],true);assert.equal(frame.disabled,false);
 const reason=f.find(node=>node.props.id===frame.props['aria-describedby']);assert.ok(reason);assert.equal(text(reason.props.children),'Recorded reference has no frame extent.');
 frame.props.onClick();assert.deepEqual(f.calls,[]);assert.equal(f.closes.length,0);
}));
test('literal old action rechecks shared availability and popup authority before executing',()=>mounted(async f=>{
 let allowed=true;const reads=[];await f.render({readAction:id=>{reads.push(id);return {enabled:allowed,disabledReason:'Wait for current source.'};}});
 const frame=f.find(node=>node.props.role==='menuitem'&&text(node.props.children).startsWith('Frame opened DNA')),invoke=frame.props.onClick;
 allowed=false;invoke();assert.deepEqual(f.calls,[]);assert.equal(f.closes.length,0);assert.ok(reads.includes('frame'));
 allowed=true;invoke();assert.deepEqual(f.calls,['Frame']);assert.equal(f.closes.length,1);
}));
test('supplied absent or throwing shared metadata fails closed without replacing callback semantics',()=>mounted(async f=>{
 for(const readAction of [()=>null,()=>{throw Error('SIMULATED reader');}]){
  await f.render({readAction});const frame=f.find(node=>node.props.role==='menuitem'&&text(node.props.children).startsWith('Frame opened DNA'));frame.props.onClick();assert.deepEqual(f.calls,[]);assert.equal(f.closes.length,0);
 }
}));
test('availability reader cannot retire the popup and then authorize its captured action',()=>mounted(async f=>{
 let retire=false;await f.render({readAction:()=>{if(retire)f.retire();return {enabled:true};}});const invoke=f.find(node=>node.props.role==='menuitem'&&text(node.props.children).startsWith('Frame opened DNA')).props.onClick;retire=true;invoke();assert.deepEqual(f.calls,[]);assert.equal(f.closes.length,0);
}));

