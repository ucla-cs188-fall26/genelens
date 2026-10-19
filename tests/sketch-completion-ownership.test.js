import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
const require=createRequire(import.meta.url);
async function component(name,opening,closing){
 const url=new URL('../src/'+name+'.jsx',import.meta.url);let source=await readFile(url,'utf8');assert.ok(source.includes(opening));source=source.replace(opening,opening.replace('return ','capture('));assert.ok(closing.test(source));source=source.replace(closing,match=>match.replace(';',' );return null;'));
 source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
 const {code}=await transform('let capture;export function setup(fn){capture=fn;}\n'+source,{loader:'jsx',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const numeric=await component('NumericSketchTools','return <details>',/<\/details>;/),overlay=await component('AnnotationOverlay','return <div className=',/<\/div>;\r?\n}/);
function find(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const result=find(child,predicate);if(result)return result;}return null;}
async function fixture(module,run){
 const globals={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.CustomEvent=class extends Event{constructor(type,options){super(type);this.detail=options.detail;}};
 globalThis.document={querySelector:()=>({dispatchEvent:event=>{event.detail.snapshot={quaternion:[0,0,0,1]};}})};
 const canvas={width:20,height:20},root=createRoot(canvas),pending=[],calls=[],errors=[];let tree,unmounted=false;
 let state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'A'.repeat(20),source:'SIMULATED'}});
 let props={workspaceId:'A',userId:'u',historyIndex:null,state,view:{center:110,span:20},range:{start:2,end:8},strand:'+',shape:'pen',color:'#66dfb1',active:true,anchor:{genome:'custom',chrom:'A',sceneLevel:'sequence',center:110,span:20},sourceRevision:state.sequenceRevision.id,onError:error=>errors.push(error),onCreate:payload=>{calls.push(payload);const event=module===numeric?{type:'annotation',payload:{kind:'locus-sketch',...payload,start:payload.anchor.start,end:payload.anchor.end,color:payload.style.color}}:{type:'freeformAnnotation',payload};state=applyAction(state,{id:'saved-'+calls.length,...event});return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 module.setup(value=>{tree=value;});const target={getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));const svg=find(tree,node=>node.type==='svg');if(svg)svg.props.ref.current=target;};
 const lookup=predicate=>find(tree,predicate),event={button:0,detail:1,pointerId:1,clientX:20,clientY:20,currentTarget:target,preventDefault(){},stopPropagation(){}};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,lookup,calls,pending,errors,event,get state(){return state;},get props(){return props;},unmount:async()=>{await act(async()=>root.unmount());unmounted=true;}});}
 finally{if(!unmounted)await act(async()=>root.unmount());for(const [key,value]of Object.entries(globals)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
const submitNumeric=f=>act(async()=>{void f.lookup(node=>node.type==='form').props.onSubmit(f.event);});
test('numeric sketch retains original durable payload but suppresses completion over newer owner/replay/source',{timeout:30000},async()=>{
 for(const patch of [{workspaceId:'B'},{userId:'other'},{historyIndex:2,readOnly:true},{strand:'-'},{sourceVersion:'v2',state:{...applyAction(initialState(),{id:'other',type:'load',payload:{genome:'custom',chrom:'B',start:200,sequence:'T'.repeat(20),source:'SIMULATED'}})}}])await fixture(numeric,async f=>{
  await submitNumeric(f);assert.equal(f.calls.length,1);assert.equal(f.state.annotations.length,1);assert.deepEqual(f.calls[0].anchor,{start:2,end:8});await f.render(patch);await act(async()=>f.pending[0].reject(Error('Earlier sketch failed')));assert.deepEqual(f.errors,[]);assert.equal(f.lookup(node=>node.props?.role==='status'&&node.props.children==='Sketch created'),null);
 });
});
test('numeric current errors remain actionable, stale ABA success and unmount errors cannot publish',{timeout:30000},async()=>{
 await fixture(numeric,async f=>{await submitNumeric(f);await act(async()=>f.pending[0].reject(Error('Current failure')));assert.deepEqual(f.errors,['Current failure']);});
 await fixture(numeric,async f=>{await submitNumeric(f);await f.render({readOnly:true});await f.render({readOnly:false});await act(async()=>f.pending[0].resolve());assert.equal(f.lookup(node=>node.props?.children==='Sketch created'),null);await submitNumeric(f);await f.unmount();await act(async()=>f.pending[1].reject(Error('Unmounted')));assert.deepEqual(f.errors,[]);});
});
test('numeric unchanged recipe cannot submit twice through readOnly or replay ABA while pending',{timeout:30000},async()=>{
 for(const replay of [false,true])await fixture(numeric,async f=>{
  await submitNumeric(f);await f.render(replay?{historyIndex:2,readOnly:true}:{readOnly:true});await f.render({historyIndex:null,readOnly:false});
  assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,true);await submitNumeric(f);assert.equal(f.calls.length,1,'Pending original logical recipe cannot create a second operation');
  await act(async()=>f.pending[0].reject(Error('Original rejected')));assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,false);await submitNumeric(f);assert.equal(f.calls.length,2,'Settled original allows existing deliberate create action');await act(async()=>f.pending[1].resolve());assert.equal(f.calls.length,2,'ACK never automatically creates another sketch');
 });
 await fixture(numeric,async f=>{await submitNumeric(f);await f.render({readOnly:true});await f.render({readOnly:false});await submitNumeric(f);assert.equal(f.calls.length,1);await act(async()=>f.pending[0].resolve());assert.equal(f.calls.length,1);assert.equal(f.state.annotations.length,1);});
});
async function note(f,label){await act(async()=>f.lookup(node=>node.type==='svg').props.onDoubleClick(f.event));await act(async()=>f.lookup(node=>node.type==='textarea').props.onChange({target:{value:label}}));}
const saveNote=f=>act(async()=>f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.onClick());
test('viewport ink old ACK cannot clear newer note and original model annotation remains intact',{timeout:30000},()=>fixture(overlay,async f=>{
 await note(f,'Original');await saveNote(f);assert.equal(f.calls.length,1);assert.equal(f.state.freeformAnnotations[0].label,'Original');
 await f.render({active:false});await f.render({active:true});await note(f,'New note');await act(async()=>f.pending[0].resolve());assert.equal(f.lookup(node=>node.type==='textarea').props.value,'New note');assert.deepEqual(f.errors,[]);
 await saveNote(f);assert.equal(f.calls.length,2);await act(async()=>f.pending[1].resolve());assert.equal(f.lookup(node=>node.type==='textarea'),null);assert.deepEqual(f.state.freeformAnnotations.map(item=>item.label),['Original','New note']);
}));
test('viewport ink current failure remains visible but replay/source/unmount retire old error authority',{timeout:30000},async()=>{
 await fixture(overlay,async f=>{await note(f,'Current');await saveNote(f);await act(async()=>f.pending[0].reject(Error('Current ink failure')));assert.deepEqual(f.errors,['Current ink failure']);assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Current');});
 for(const patch of [{active:false,historyIndex:2},{userId:'other'},{sourceRevision:'replacement'}])await fixture(overlay,async f=>{await note(f,'Pending');await saveNote(f);await f.render(patch);await act(async()=>f.pending[0].reject(Error('Old ink failure')));assert.deepEqual(f.errors,[]);assert.equal(f.state.freeformAnnotations.length,1);});
 await fixture(overlay,async f=>{await note(f,'Pending');await saveNote(f);await f.unmount();await act(async()=>f.pending[0].reject(Error('Unmounted ink')));assert.deepEqual(f.errors,[]);});
});

test('camera-only movement preserves held stroke original viewport anchor and current numeric completion',{timeout:30000},async()=>{
 await fixture(overlay,async f=>{const svg=f.lookup(node=>node.type==='svg');await act(async()=>svg.props.onPointerDown(f.event));await f.render({anchor:{...f.props.anchor,center:500,span:200}});await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerMove({...f.event,clientX:60}));await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerUp({...f.event,clientX:60}));assert.equal(f.calls.length,1);assert.equal(f.calls[0].anchor.center,110);assert.equal(f.calls[0].anchor.span,20);assert.equal(f.state.freeformAnnotations[0].anchor.center,110);await act(async()=>f.pending[0].resolve());});
 await fixture(numeric,async f=>{await submitNumeric(f);await f.render({view:{...f.props.view,center:500,span:200}});await act(async()=>f.pending[0].resolve());assert.ok(f.lookup(node=>node.props?.role==='status'&&node.props.children==='Sketch created'));});
});

test('viewport pending note survives inactivity without duplicate save and never leaks to another actor',{timeout:30000},()=>fixture(overlay,async f=>{
 await note(f,'Original draft');await saveNote(f);const save=f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.onClick;
 await f.render({active:false});assert.equal(f.lookup(node=>node.type==='textarea'),null);await f.render({active:true});assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Original draft');assert.equal(f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.disabled,true);await act(async()=>save());await saveNote(f);assert.equal(f.calls.length,1);
 await f.render({userId:'other'});assert.equal(f.lookup(node=>node.type==='textarea'),null);await f.render({userId:'u'});assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Original draft');await act(async()=>f.pending[0].reject(Error('Old presentation failure')));assert.deepEqual(f.errors,[]);assert.equal(f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.disabled,false);assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Original draft');
}));
