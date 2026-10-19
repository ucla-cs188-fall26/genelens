import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceAnnotationCommands} from '../src/workspace-annotation-commands.js';
const require=createRequire(import.meta.url),url=new URL('../src/SequenceTracks.jsx',import.meta.url);
let source=await readFile(url,'utf8');source=source.replace('  return (','  captured = (');const end=source.lastIndexOf('\n}');assert.ok(end>0);source=source.slice(0,end)+'\n  return null;'+source.slice(end)+'\nexport let captured;';
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
async function fixture(run){
 const oldWindow=globalThis.window,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),events=[],ranges=[],selected=[],editSequences=[],captures=new Set(),selectionIntent=createSelectionIntent();
 let state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'working',start:1000,sequence:'ACGT'.repeat(8),source:'SIMULATED',tracks:[]}}),work={id:'A',owner:'u',state,events:[],revision:0};
 const options={workspaceId:'A',userId:'u',historyIndex:null,readOnly:false,interactionMode:'highlight',strand:'+'};let data={...state,tracks:[]};const view={center:1016,span:32};
 const currentTarget={getBoundingClientRect:()=>({left:0,width:1000}),setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id)};
 const pointer=(offset,id=1)=>({pointerId:id,button:0,buttons:1,clientX:144+offset/32*836,target:{dataset:{base:'A'}},currentTarget,preventDefault(){}});
 const render=async()=>{
  const noop=()=>{},action=async(type,payload)=>{const event={id:'real-model-'+events.length,type,payload,revision:work.revision+1,userId:options.userId};events.push(event);work={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:event.revision};return event;};
  const {selectRange,selectFeature}=createWorkspaceAnnotationCommands({historyIndex:options.historyIndex,state,work,user:{id:options.userId},activeStrand:options.strand,interactionMode:options.interactionMode,color:'#ffcc00',range:{start:0,end:0},annotation:'',annotationFormIntent:{current:0},selectionIntent,captureModalSession:()=>({}),isCurrentModalSession:()=>true,shownView:view,socket:{current:null},workRef:{current:work},statusIdentity:{current:{userId:options.userId,workspaceId:options.workspaceId}},committedDraftAcceptance:{current:{historyIndex:options.historyIndex}},loadGeneration:{current:0},action,setSelected:value=>selected.push(value),setPropertiesOpen:noop,setRange:value=>ranges.push(value),setEditSequence:value=>editSequences.push(value),setNoteEditor:noop,setNotice:noop,setNumericPinBoundary:noop,setInteractionMode:noop,setContextMenu:noop,setLensOpen:noop,setFocusToken:noop,setAnnotation:noop});
  await act(async()=>root.render(React.createElement(module.default,{...options,state,view,data,onSelect:selectFeature,onHover:noop,onRange:selectRange,selectedRange:{start:0,end:0},peers:[]})));
 };
 const svg=()=>nodes(module.captured).find(node=>node.type==='svg'),event=async(name,offset=6,id=1)=>{await act(async()=>svg().props[name]?.(pointer(offset,id)));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({options,view,events,ranges,selected,editSequences,captures,render,event,svg,pointer,get state(){return state;},get data(){return data;},replace(next){state=next;data={...next,tracks:[]};work={...work,id:options.workspaceId,state:next};},setData(next){data=next;},window:globalThis.window});}
 finally{await act(async()=>root.unmount());if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}
test('actual SVG compatible drag through actual annotation commands preserves exactly one model annotation',{timeout:30000},async()=>fixture(async f=>{await f.event('onPointerDown',2);await f.event('onPointerMove',6);await f.event('onPointerUp',6);assert.equal(f.events.filter(event=>event.type==='annotation').length,1);assert.deepEqual(f.events.find(event=>event.type==='annotation').payload,{kind:'highlight',start:2,end:7,label:'Highlight',strand:'+',color:'#ffcc00'});}));
test('actual SVG original biological anchor cannot become a new-revision durable highlight after accepted insertion/load',{timeout:30000},async()=>{
 for(const type of ['edit','load'])await fixture(async f=>{await f.event('onPointerDown',2);const next=applyAction(f.state,{id:'accepted-remote',type,payload:type==='edit'?{start:0,end:0,sequence:'GG'}:{genome:'custom',chrom:'replacement',start:2000,sequence:'T'.repeat(32),source:'SIMULATED',tracks:[]}});f.replace(next);await f.render();await f.event('onPointerMove',6);await f.event('onPointerUp',6);assert.equal(f.events.length,0,'No final annotation or selection may be issued against replacement source');});
});
test('actual SVG owner and replay ABA transitions retire held drag even after returning to original context',{timeout:30000},async()=>{
 for(const field of ['workspaceId','userId','historyIndex','strand','interactionMode','readOnly'])await fixture(async f=>{await f.event('onPointerDown',2);const original=f.options[field];f.options[field]=field==='historyIndex'?3:field==='readOnly'?true:field==='strand'?'-':field==='interactionMode'?'orbit':'B';await f.render();f.options[field]=original;await f.render();await f.event('onPointerUp',6);assert.equal(f.events.length,0,'Retired '+field+' drag cannot revive after ABA');});
});
test('actual SVG view-only changes preserve owner while wrong pointer cannot finish or cancel it',{timeout:30000},async()=>fixture(async f=>{await f.event('onPointerDown',2);await f.event('onPointerUp',6,99);await f.event('onPointerCancel',6,99);await f.event('onLostPointerCapture',6,99);f.view.center=1017;await f.render();await f.event('onPointerUp',6,1);assert.equal(f.events.filter(event=>event.type==='annotation').length,1);assert.equal(f.events.find(event=>event.type==='annotation').payload.start,2);}));
test('actual SVG pointer cancel, lost capture and window blur retire without final mutation',{timeout:30000},async()=>{
 for(const cause of ['onPointerCancel','onLostPointerCapture','blur'])await fixture(async f=>{await f.event('onPointerDown',2);if(cause==='blur')await act(async()=>f.window.dispatchEvent(new Event('blur')));else await f.event(cause,6);await f.event('onPointerUp',6);assert.equal(f.events.length,0);});
});
test('actual SVG explicit read-only render cannot dispatch durable highlights',{timeout:30000},async()=>fixture(async f=>{f.options.readOnly=true;await f.render();await f.event('onPointerDown',2);await f.event('onPointerUp',6);assert.equal(f.events.length,0);}));

test('retained old SVG cancellation/release callbacks cannot retire a new same-pointer gesture',{timeout:30000},async()=>fixture(async f=>{
 await f.event('onPointerDown',2);const old=f.svg().props;f.options.strand='-';await f.render();f.options.strand='+';await f.render();await f.event('onPointerDown',3);await act(async()=>{old.onPointerCancel(f.pointer(6));old.onLostPointerCapture(f.pointer(6));old.onPointerUp(f.pointer(6));});await f.event('onPointerUp',6);assert.equal(f.events.filter(event=>event.type==='annotation').length,1);assert.equal(f.events.find(event=>event.type==='annotation').payload.start,3);
}));

test('actual SVG paints canonical working bases instead of overlapping streamed reference',{timeout:30000},async()=>fixture(async f=>{
 const state=applyAction(initialState(),{id:'SIMULATED_REFERENCE_WORKING',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(8),source:'SIMULATED'}});f.replace(state);f.setData({...state,start:968,end:1032,sequence:'G'.repeat(64)});await f.render();const base=nodes(f.svg()).find(node=>node.props?.['data-base']&&node.key==='1000');assert.ok(base);assert.equal(base.props.children,'A');await f.event('onPointerDown',2);await f.event('onPointerUp',6);assert.equal(f.events.filter(event=>event.type==='annotation').length,1);assert.equal(f.events.find(event=>event.type==='annotation').payload.start,2);
}));

test('actual SVG reference-only drag invokes actual feature selection with absolute source context, never working offsets',{timeout:30000},async()=>fixture(async f=>{
 const state=applyAction(initialState(),{id:'SIMULATED_REFERENCE_WORKING',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(8),source:'SIMULATED'}});f.replace(state);f.setData({...state,start:968,end:1032,sequence:'G'.repeat(64),sourceVersion:'SIMULATED_VERSION'});f.view.center=984;await f.render();await f.event('onPointerDown',2);await f.event('onPointerUp',6);
 assert.equal(f.events.length,1);assert.equal(f.events[0].type,'selection');assert.deepEqual(f.events[0].payload.sourceContext,{domain:'reference',genome:'hg38',chrom:'chr1',start:970,end:975,sourceVersion:'SIMULATED_VERSION',inspectionOnly:true});assert.equal(f.ranges.length,0);assert.equal(f.editSequences.length,0);assert.equal(f.selected.at(-1).domain,'reference');assert.deepEqual([f.selected.at(-1).start,f.selected.at(-1).end],[970,975]);assert.equal(f.state.sequence,'ACGT'.repeat(8));assert.equal(f.events.some(event=>['annotation','edit','load'].includes(event.type)),false);
}));

test('actual SVG cross-domain release reports refusal instead of clamping into working DNA',{timeout:30000},async()=>fixture(async f=>{
 const state=applyAction(initialState(),{id:'SIMULATED_REFERENCE_WORKING',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT'.repeat(8),source:'SIMULATED'}});f.replace(state);f.setData({...state,start:968,end:1032,sequence:'G'.repeat(64)});f.view.center=1000;await f.render();await f.event('onPointerDown',18);await f.event('onPointerUp',6);assert.equal(f.events.length,0);const status=nodes(module.captured).find(node=>node.props?.role==='status');assert.match(status.props.children,/crosses working DNA and reference/);
}));

test('actual SVG displayed-source replacement retires captured drag',{timeout:30000},async()=>fixture(async f=>{
 await f.event('onPointerDown',2);f.setData({...f.data,sourceVersion:'different-display-source'});await f.render();await f.event('onPointerUp',6);assert.equal(f.events.length,0);
}));
