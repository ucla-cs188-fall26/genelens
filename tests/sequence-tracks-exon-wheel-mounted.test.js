import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {NavigationPreferencesContext,useNavigationPreferences} from '../src/navigation-preferences.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';

// Complete actual SequenceTracks and its gated child hooks mount through a
// native SVG/DOM host adapter. This is not browser paint/hit-testing/AT proof.
const require=createRequire(import.meta.url);let serial=0;
const HostParent=React.createContext(null);
async function fixture(run){
 const projectionScheduler=createProjectionTestScheduler();
 const actor=createVerifiedToolActor('actor'),wheelFrames=new Map();let wheelFrame=0;
 const keys=['window','IS_REACT_ACT_ENVIRONMENT','__exonHost','requestAnimationFrame','cancelAnimationFrame'],previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),mounted=new Set();let root;
 const Native=forwardRef(function Native({tag,...props},ref){
  const stable=useRef(null);if(!stable.current){const attrs=new Map();stable.current=Object.assign(new EventTarget(),{tagName:tag.toUpperCase(),hidden:false,style:{},getAttribute:key=>attrs.get(key)??null,setAttribute:(key,value)=>attrs.set(key,String(value)),removeAttribute:key=>attrs.delete(key)});}
  const node=stable.current;node.props=props;
  node.parent=React.useContext(HostParent);node.parentElement=node.parent;
  node.matches=selector=>selector==='ul'?tag==='ul':selector==='.exon-omission-details'?props.className==='exon-omission-details':false;
  node.closest=selector=>{for(let current=node;current;current=current.parent)if(current.matches(selector))return current;return null;};
  node.contains=other=>{for(let current=other;current;current=current.parent)if(current===node)return true;return false;};
  node.querySelector=selector=>[...mounted].find(other=>node.contains(other)&&other.tagName===selector.toUpperCase())||null;
  node.getBoundingClientRect=()=>({left:0,top:0,width:1000,height:300});
  node.clientWidth=1000;node.clientHeight=tag==='ul'?220:300;node.scrollHeight=tag==='ul'?400:300;if(node.scrollTop===undefined)node.scrollTop=0;
  useLayoutEffect(()=>{mounted.add(node);return()=>mounted.delete(node);},[]);
  useLayoutEffect(()=>{const cleanup=typeof ref==='function'?ref(node):undefined;if(ref&&typeof ref==='object')ref.current=node;return()=>{if(typeof cleanup==='function')cleanup();else if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);
  return React.createElement(HostParent.Provider,{value:node},...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 globalThis.__exonHost=(tag,props,...children)=>React.createElement(typeof tag==='string'?Native:tag,typeof tag==='string'?{...props,tag}:props,...children);
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=callback=>{const id=++wheelFrame;wheelFrames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>wheelFrames.delete(id);
 try{
  const url=new URL('../src/SequenceTracks.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
  source+='\nconst capture=globalThis.__exonHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'});
  const Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#exon-overflow-'+(++serial))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const exons=Array.from({length:129},(_,index)=>({start:100+index*4,end:102+index*4}));
  const gene={id:'many-exons',name:'Many exon gene',genome:'hg38',chrom:'chrFixture',start:100,end:614,strand:'+',details:{exonStarts:exons.map(exon=>exon.start),exonEnds:exons.map(exon=>exon.end)}};
  const track={id:'gene-source',label:'Declared source',kind:'genes',features:[gene]},state={genome:'hg38',chrom:'chrFixture',start:0,sequence:'A'.repeat(800),annotations:[],overlays:{}},data={genome:state.genome,chrom:state.chrom,start:0,sequence:state.sequence,tracks:[track]},selected=[],zoomed=[];
  let props={projectionScheduler,workspaceId:'working',userId:'actor',state,data,view:{center:400,span:800},peers:[],onSelect:(record,options)=>selected.push({record,options}),onHover(){},onRange(){},onZoom:(...args)=>zoomed.push(args)};
  const original=structuredClone({state,data});
  let currentNavigation;const storage={getItem:()=>null,setItem(){}};function Bound(){const navigation=useNavigationPreferences('actor',{storage});currentNavigation=navigation;return React.createElement(NavigationPreferencesContext.Provider,{value:navigation},React.createElement(Component,props));}
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Bound)));await projectionScheduler.drain();};
  const nodes=()=>[...mounted];
  const text=value=>Array.isArray(value)?value.map(text).join(''):typeof value==='string'||typeof value==='number'?String(value):React.isValidElement(value)?text(value.props.children):'';
  const readable=()=>nodes().filter(node=>['TEXT','TITLE','SPAN','P','SMALL','BUTTON','SUMMARY'].includes(node.tagName)).map(node=>text(node.props.children)).join('\n');
  await render({});await run({render,nodes,readable,selected,zoomed,setProfile:value=>act(async()=>currentNavigation.setProfile(value)),flushWheel:async()=>act(async()=>{const callbacks=[...wheelFrames.values()];wheelFrames.clear();for(const callback of callbacks)callback();}),gene,track,exons,state,data,get props(){return props;}});
  assert.deepEqual({state,data},original,'Presentation must not change scientific annotations or DNA');
 }finally{try{if(root)await act(async()=>root.unmount());}finally{actor.retire();for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}

function wheelAt(container,target,{shiftKey=false,deltaY=40}={}){
 const event=new Event('wheel',{cancelable:true,bubbles:true});
 Object.defineProperties(event,{target:{value:target},shiftKey:{value:shiftKey},deltaY:{value:deltaY},deltaMode:{value:0},clientX:{value:400}});
 container.dispatchEvent(event);
 // Controlled default-scroll surrogate only; this is not browser paint proof.
 if(!event.defaultPrevented){const list=target.closest('ul');if(list)list.scrollTop+=deltaY;}
 return event;
}

test('actual native track listener leaves overflowing exon list wheel to scrolling, not genomic zoom',()=>fixture(async f=>{
 const genes=Array.from({length:8},(_,index)=>({...f.gene,id:'gene-'+index,name:'Gene '+index}));
 await f.render({data:{...f.data,tracks:[{...f.track,features:genes}]}});
 const container=f.nodes().find(node=>node.props.className==='track-scroll');
 const list=f.nodes().find(node=>node.tagName==='UL'&&node.parent?.props.className==='exon-omission-details');
 const button=f.nodes().find(node=>node.tagName==='BUTTON'&&node.parent?.parent===list);
 assert.ok(container&&list&&button);assert.ok(list.scrollHeight>list.clientHeight);assert.equal(list.props.style.maxHeight,220);
 assert.equal(f.nodes().filter(node=>node.tagName==='BUTTON'&&node.parent?.parent===list).length,8);
 const event=wheelAt(container,button);
 assert.equal(event.defaultPrevented,false,'native default scrolling must not be cancelled by genomic zoom listener');
 assert.equal(list.scrollTop,40);assert.deepEqual(f.zoomed,[]);assert.deepEqual(f.selected,[]);
}));

test('outside chart wheel still zooms and Shift retains original non-zoom behavior',()=>fixture(async f=>{
 const container=f.nodes().find(node=>node.props.className==='track-scroll'),svg=f.nodes().find(node=>node.tagName==='SVG');
 const ordinary=wheelAt(container,svg);assert.equal(ordinary.defaultPrevented,true);await f.flushWheel();assert.equal(f.zoomed.length,1);assert.ok(f.zoomed[0][0]>1);
 const shifted=wheelAt(container,svg,{shiftKey:true});assert.equal(shifted.defaultPrevented,false);assert.equal(f.zoomed.length,1);
}));

test('overflow list retains wheel intent at both edges without changing the genomic view',()=>fixture(async f=>{
 const container=f.nodes().find(node=>node.props.className==='track-scroll');
 const list=f.nodes().find(node=>node.tagName==='UL'&&node.parent?.props.className==='exon-omission-details');
 const button=f.nodes().find(node=>node.tagName==='BUTTON'&&node.parent?.parent===list);
 for(const [scrollTop,deltaY]of [[0,-40],[list.scrollHeight-list.clientHeight,40]]){
  list.scrollTop=scrollTop;const event=wheelAt(container,button,{deltaY});
  assert.equal(event.defaultPrevented,false);assert.deepEqual(f.zoomed,[]);
 }
}));

test('HTML list controls retain native wheel without granting foreign genomic navigation',()=>fixture(async f=>{
 const container=f.nodes().find(node=>node.props.className==='track-scroll');
 const list=f.nodes().find(node=>node.tagName==='UL'&&node.parent?.props.className==='exon-omission-details');
 const button=f.nodes().find(node=>node.tagName==='BUTTON'&&node.parent?.parent===list),disclosure=list.parent;
 list.scrollHeight=list.clientHeight;
 assert.equal(wheelAt(container,button).defaultPrevented,false);assert.equal(f.zoomed.length,0);
 list.scrollHeight=400;const priorMatches=disclosure.matches;disclosure.matches=()=>false;
 assert.equal(wheelAt(container,button).defaultPrevented,false);assert.equal(f.zoomed.length,0);
 disclosure.matches=priorMatches;const priorParent=disclosure.parent;disclosure.parent=null;
 assert.equal(wheelAt(container,button).defaultPrevented,false);assert.equal(f.zoomed.length,0);
 disclosure.parent=priorParent;assert.deepEqual(f.selected,[]);
}));


test('zero-motion and pure horizontal 2D wheel do not publish factor-one genomic zooms',()=>fixture(async f=>{
 const container=f.nodes().find(node=>node.props.className==='track-scroll'),svg=f.nodes().find(node=>node.tagName==='SVG');
 for(const deltaX of [0,40]){const event=new Event('wheel',{cancelable:true});Object.defineProperties(event,{target:{value:svg},shiftKey:{value:false},deltaY:{value:0},deltaX:{value:deltaX},deltaMode:{value:0},clientX:{value:400}});container.dispatchEvent(event);assert.equal(event.defaultPrevented,false);assert.deepEqual(f.zoomed,[],'Unsupported horizontal motion must not manufacture a factor-one zoom.');}
}));


test('actual provided 2D absolute-view producer receives horizontal genomic pan without factor-one zoom',()=>fixture(async f=>{
 const navigated=[];await f.render({onNavigateView:next=>navigated.push(next)});
 const container=f.nodes().find(node=>node.props.className==='track-scroll'),svg=f.nodes().find(node=>node.tagName==='SVG');
 const event=new Event('wheel',{cancelable:true});Object.defineProperties(event,{target:{value:svg},deltaX:{value:40},deltaY:{value:0},deltaMode:{value:0},clientX:{value:400}});
 container.dispatchEvent(event);assert.equal(event.defaultPrevented,true);await f.flushWheel();
 assert.equal(navigated.length,1);assert.equal(navigated[0].span,800);assert.ok(navigated[0].center>400);assert.deepEqual(f.zoomed,[]);assert.deepEqual(f.selected,[]);
}));
for(const strand of ['+','-'])test(strand+': actual oriented base, exon, arrow, inverse drag and wheel retain canonical coordinates',()=>fixture(async f=>{
 const ranges=[],navigated=[];await f.render({strand,view:{center:140,span:80},onRange:(...args)=>ranges.push(args),onNavigateView:next=>navigated.push(next)});
 const bases=f.nodes().filter(node=>node.props['data-base']==='true'),first=bases.find(node=>Math.abs(node.props.x-(strand==='-'?974.775:149.225))<.001);assert.ok(first,'canonical base100 has oriented position');assert.equal(first.props.children,strand==='-'?'T':'A');first.props.onClick({ctrlKey:false});assert.equal(f.selected.at(-1).record.name,strand==='-'?'T':'A');assert.equal(f.selected.at(-1).record.start,100);assert.equal(f.selected.at(-1).record.end,101);
 const exon=f.nodes().find(node=>node.props['data-exon']==='true');assert.ok(exon);assert.ok(exon.props.width>0);assert.ok(Math.abs(exon.props.x-(strand==='-'?959.1:144))<.001);
 const arrow=f.nodes().find(node=>node.tagName==='TEXT'&&node.props.children===(strand==='-'?'\u2190':'\u2192'));assert.ok(arrow,'source gene arrow follows displayed orientation');
 const svg=f.nodes().find(node=>node.tagName==='SVG');svg.setPointerCapture=()=>{};svg.hasPointerCapture=()=>false;
 const px=coordinate=>144+(strand==='-'?180-coordinate:coordinate-100)/80*836,pointer=coordinate=>({pointerId:1,button:0,target:{dataset:{base:true}},currentTarget:svg,clientX:px(coordinate),preventDefault(){}});
 await act(async()=>{svg.props.onPointerDown(pointer(100.5));svg.props.onPointerMove(pointer(104.5));svg.props.onPointerUp(pointer(104.5));});assert.deepEqual(ranges.at(-1),[{start:100,end:105},true]);
 const container=f.nodes().find(node=>node.props.className==='track-scroll'),event=new Event('wheel',{cancelable:true});Object.defineProperties(event,{target:{value:svg},deltaX:{value:40},deltaY:{value:0},deltaMode:{value:0},clientX:{value:400}});await act(async()=>container.dispatchEvent(event));await f.flushWheel();assert.equal(navigated.length,1);assert.equal(navigated[0].span,80);assert.ok(strand==='-'?navigated[0].center<140:navigated[0].center>140);
}));


test('actual Trackpad vertical 2D wheel remains native lane input with a provided absolute genomic producer',()=>fixture(async f=>{const navigated=[];await f.render({onNavigateView:next=>navigated.push(next)});await f.setProfile('trackpad');const container=f.nodes().find(node=>node.props.className==='track-scroll'),svg=f.nodes().find(node=>node.tagName==='SVG');const event=wheelAt(container,svg,{deltaY:40});assert.equal(event.defaultPrevented,false);await f.flushWheel();assert.deepEqual(navigated,[]);assert.deepEqual(f.zoomed,[]);}));
