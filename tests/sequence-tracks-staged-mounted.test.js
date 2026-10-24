import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {projectIntervals,projectSignal,signalMaximum,isSignalTrack} from '../src/track-projection.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';

const require=createRequire(import.meta.url);
function scheduler(){let serial=0;const tasks=new Map();return {schedule:fn=>{tasks.set(++serial,fn);return serial;},cancel:id=>tasks.delete(id),get size(){return tasks.size;},step(){const entry=tasks.entries().next().value;if(entry){tasks.delete(entry[0]);entry[1]();}},async drain(){let count=0;while(tasks.size){assert.ok(++count<10000);await act(async()=>this.step());}}};}
async function mounted(run){
 const prior={window:globalThis.window,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT,__stagedHost:globalThis.__stagedHost},nodes=new Set(),clock=scheduler();let root;
 const Host=forwardRef(function Host({tag,...props},ref){const stable=useRef(null);if(!stable.current)stable.current=Object.assign(new EventTarget(),{tagName:tag,style:{},setAttribute(){},removeAttribute(){},getBoundingClientRect:()=>({left:0,width:1000}),querySelector:()=>null});const node=stable.current;node.props=props;
  useLayoutEffect(()=>{nodes.add(node);return()=>nodes.delete(node);},[]);
  useLayoutEffect(()=>{if(typeof ref==='function')ref(node);else if(ref)ref.current=node;return()=>{if(typeof ref==='function')ref(null);else if(ref)ref.current=null;};},[ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__stagedHost=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{tag,...props}:props,...children);
 try{
  const url=new URL('../src/SequenceTracks.jsx',import.meta.url);let source=await readFile(url,'utf8');source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);source+='\nconst capture=globalThis.__stagedHost;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture',jsxFragment:'React.Fragment'}),Component=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const track={id:'source',kind:'custom',label:'Source',features:[{id:'one',name:'One',start:10,end:20}]},state={genome:'custom',chrom:'construct',start:0,sequence:'A'.repeat(1000),annotations:[],overlays:{}},selected=[];
  let props={workspaceId:'workspace',userId:'A',state,data:{...state,tracks:[track]},view:{center:50,span:100},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){},onZoom(){},projectionScheduler:clock};
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Component,props)));};
  const marks=()=>[...nodes].filter(node=>node.props.className==='track-feature');
  const pending=()=>[...nodes].filter(node=>node.props['data-projection-status']==='pending');
  await render({});await run({clock,render,marks,pending,selected,track,state,nodes,get props(){return props;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());for(const[key,value]of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}

test('actual SequenceTracks exposes pending shells until final projection then retires stale inspection callbacks',()=>mounted(async f=>{
 assert.equal(f.pending().length,1);assert.equal(f.marks().length,0);assert.equal(f.clock.size,1);
 await f.clock.drain();assert.equal(f.pending().length,0);assert.equal(f.marks().length,1);
 const old=f.marks()[0].props.onClick;await act(async()=>old({ctrlKey:false}));assert.equal(f.selected.length,1);
 await f.render({view:{center:550,span:100}});assert.equal(f.pending().length,1);assert.equal(f.marks().length,0);await act(async()=>old({ctrlKey:false}));assert.equal(f.selected.length,1);
 await f.clock.drain();assert.equal(f.marks().length,0);
}));

test('actual unfrozen producer snapshots support hover reuse, source/actor ABA and bounded unmount cleanup',()=>mounted(async f=>{
 assert.equal(Object.isFrozen(f.track),false);await f.clock.drain();assert.equal(f.marks().length,1);
 await f.render({peers:[],selectedRange:{start:1,end:2},onHover(){}});assert.equal(f.clock.size,0);assert.equal(f.marks().length,1);
 const old=f.marks()[0].props.onClick;await f.render({userId:'B'});assert.equal(f.marks().length,0);assert.equal(f.clock.size,1);await f.render({userId:'A'});await act(async()=>old({}));assert.equal(f.selected.length,0);assert.equal(f.clock.size,1);
 await f.unmount();assert.equal(f.clock.size,0);
}));

test('staged complete output equals original projections with exact occurrences and no partial publication',async()=>{
 const {startTrackProjection}=await import('../src/staged-track-projection.js'),clock=scheduler(),publications=[];
 const duplicate={id:'same',start:3,end:7,value:0},features=Array.from({length:160},(_,i)=>({id:'f'+i,start:i,end:i+3,value:i%9?i:null}));features.splice(3,0,duplicate,duplicate);
 const tracks=[{id:'signal',kind:'conservation',features},{id:'intervals',kind:'custom',features}];
 const expected=new Map(tracks.map(track=>{const visible=track.features.filter(feature=>evidenceOverlaps(feature,0,200,undefined)),signal=isSignalTrack(track),projected=signal?projectSignal(visible,0,200,140):projectIntervals(visible,0,200,140,{sourceEnd:undefined});return [track.id,{signal,visible,displayed:projected.length>300?projected.slice(0,300):projected,overflow:Math.max(0,projected.length-300),maximum:signalMaximum(track.features,track)}];}));
 const lease=startTrackProjection({tracks,min:0,max:200,isCurrent:()=>true,scheduler:clock,workQuantum:8,onResult:value=>publications.push(value),onError:error=>{throw error;}});
 assert.equal(publications.length,0);assert.equal(clock.size,1);clock.step();assert.equal(publications.length,0);await clock.drain();assert.equal(publications.length,1);assert.deepEqual(publications[0],expected);assert.equal(publications[0].get('signal').visible[3],duplicate);assert.equal(publications[0].get('signal').visible[4],duplicate);lease.cancel();assert.equal(clock.size,0);
});
