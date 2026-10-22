import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {locusSketchAnnotationPayload} from '../shared/sketch-annotation-payload.js';
import {retainedHighlightAction} from './helpers/retained-highlight-action.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {makeSketchPreparation} from '../shared/sketch-preparation-draft.js';
const require=createRequire(import.meta.url);
async function component(name,opening,closing){
 const url=new URL('../src/'+name+'.jsx',import.meta.url);let source=await readFile(url,'utf8');assert.ok(source.includes(opening));source=source.replace(opening,opening.replace('return ','capture('));assert.ok(closing.test(source));source=source.replace(closing,match=>match.replace(';',' );return null;'));
 source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
 const {code}=await transform('let capture;export function setup(fn){capture=fn;}\n'+source,{loader:'jsx',format:'esm'});return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const numeric=await component('NumericSketchTools','return <details>',/<\/details>;/),overlay=await component('AnnotationOverlay','return <div className=',/<\/div>;\r?\n}/);
function find(tree,predicate){if(!tree||typeof tree!=='object')return null;if(predicate(tree))return tree;for(const child of [tree.props?.children].flat(Infinity)){const result=find(child,predicate);if(result)return result;}return null;}
let fixtureSerial=0;
async function fixture(module,run){
 const actorScope=createVerifiedToolActor("u");
 const globals={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,CustomEvent:globalThis.CustomEvent,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.CustomEvent=class extends Event{constructor(type,options){super(type);this.detail=options.detail;}};
 const values=new Map();let denyStorage=false;globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>{if(denyStorage)throw Error('SIMULATED local quota failure');values.set(key,String(value));},removeItem:key=>values.delete(key)};
 globalThis.document={querySelector:()=>({dispatchEvent:event=>{event.detail.snapshot={quaternion:[0,0,0,1]};}})};
 const canvas={width:20,height:20},root=createRoot(canvas),pending=[],calls=[],errors=[];let tree,unmounted=false,renderKey=0,writeRecord;
 let state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'A'.repeat(20),source:'SIMULATED'}});
 let props={workspaceId:'sketch-'+(++fixtureSerial),userId:'u',historyIndex:null,state,view:{center:110,span:20},range:{start:2,end:8},strand:'+',shape:'pen',color:'#66dfb1',active:true,anchor:{genome:'custom',chrom:'A',sceneLevel:'sequence',center:110,span:20},sourceRevision:state.sequenceRevision.id,onError:error=>errors.push(error),onCreate:(payload,{operationId})=>{calls.push(payload);const event={id:operationId,userId:props.userId,...(module===numeric?{type:'annotation',payload:locusSketchAnnotationPayload(payload,props.strand)}:{type:'freeformAnnotation',payload})};state=applyAction(state,event);return new Promise((resolve,reject)=>pending.push({resolve:()=>resolve(event),reject,event}));}};
 module.setup(value=>{tree=value;});const target={getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}};
 function FieldHost(input){const [,set]=useWorkspaceField(JSON.stringify([input.userId,input.workspaceId]),'sketch-preparation:'+(module===numeric?'numeric-points':'viewport-note'),'input',null);writeRecord=set;return React.createElement(module.default,input);}
 const render=async patch=>{props={...props,...patch};actorScope.activate(props.userId);await act(async()=>root.render(React.createElement(FieldHost,{...props,key:renderKey})));const svg=find(tree,node=>node.type==='svg');if(svg)svg.props.ref.current=target;};
 const lookup=predicate=>find(tree,predicate),event={button:0,detail:1,pointerId:1,clientX:20,clientY:20,currentTarget:target,preventDefault(){},stopPropagation(){}};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,lookup,calls,pending,errors,event,values,denyStorage:value=>{denyStorage=value;},writeRecord:value=>writeRecord(value),remount:async()=>{renderKey++;await render({});},get state(){return state;},get props(){return props;},unmount:async()=>{await act(async()=>root.unmount());unmounted=true;}});}
 finally{if(!unmounted)await act(async()=>root.unmount());actorScope.retire();for(const [key,value]of Object.entries(globals)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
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
  await act(async()=>f.pending[0].reject(Error('Original rejected')));assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,true,'Unknown original submission stays recovery-locked');await submitNumeric(f);assert.equal(f.calls.length,1,'No fresh ID for the same unconfirmed preparation');await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.onChange({target:{value:'-2, 0; 2, 0'}}));await submitNumeric(f);assert.equal(f.calls.length,2,'Deliberately changed recipe can create a separate operation');await act(async()=>f.pending[1].resolve());assert.equal(f.calls.length,2,'ACK never automatically creates another sketch');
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
 await f.render({userId:'other'});assert.equal(f.lookup(node=>node.type==='textarea'),null);await f.render({userId:'u'});assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Original draft');await act(async()=>f.pending[0].reject(Error('Old presentation failure')));assert.deepEqual(f.errors,[]);assert.equal(f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.disabled,true,'Original ID remains authoritative after unknown failure');assert.equal(f.lookup(node=>node.type==='textarea').props.value,'Original draft');await saveNote(f);assert.equal(f.calls.length,1);
}));

test('actual mounted numeric and viewport submissions recover committed lost ACK with original journal ID after remount',{timeout:30000},async()=>{
 for(const module of [numeric,overlay])await fixture(module,async f=>{
  const requests=[],workspaceId=f.props.workspaceId,workRef={current:{id:workspaceId,state:f.props.state}},controller=retainedHighlightAction({requests,workRef,statusIdentity:{current:{userId:'u',workspaceId}},loadGeneration:{current:0},navigationPreviewRef:{current:null}});
  await f.render({onCreate:(payload,{operationId,issueTicket})=>controller.action(module===numeric?'annotation':'freeformAnnotation',module===numeric?locusSketchAnnotationPayload(payload,f.props.strand):payload,false,null,operationId,issueTicket),readSubmissionEvidence:()=>({workspaceId,events:workRef.current.events,journalEntries:controller.journal()}),submissionVersion:0});
  if(module===numeric)await submitNumeric(f);else{await note(f,'Original lost ACK');await saveNote(f);}
  assert.equal(requests.length,1);assert.equal(controller.journal().length,1);const operationId=requests[0].id;assert.equal(controller.server.events.length,1);assert.equal(controller.server.state.sequence,'A'.repeat(20));
  await f.remount();if(module===numeric){assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,true);await submitNumeric(f);}else{assert.equal(f.lookup(node=>node.props?.['aria-label']==='Freeform annotation text').props.value,'Original lost ACK');assert.equal(f.lookup(node=>node.type==='button'&&node.props.children==='Save note').props.disabled,true);await saveNote(f);}
  assert.equal(requests.length,1,'No fresh ID or second POST after lost ACK/remount');assert.equal(controller.journal()[0].request.id,operationId);
  await act(async()=>{const result=await controller.recover();assert.equal(result.status,'saved');});await f.render({submissionVersion:workRef.current.revision});
  assert.equal(controller.journal().length,0);assert.equal(controller.server.events.length,1);assert.deepEqual(controller.sent.map(item=>item.id),[operationId,operationId]);assert.equal(module===numeric?controller.server.state.annotations.length:controller.server.state.freeformAnnotations.length,1);assert.equal(requests.length,1);
 });
});

test('numeric preparation retains raw text across remount and source review without style-only confirmation',{timeout:30000},()=>fixture(numeric,async f=>{
 await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.onChange({target:{value:'-3, 0; 3, 0'}}));await f.remount();assert.equal(f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.value,'-3, 0; 3, 0');
 await f.render({range:{start:8,end:12}});await submitNumeric(f);assert.equal(f.calls.length,0);await act(async()=>f.lookup(node=>node.type==='button'&&node.props.children==='Use these points at the current target').props.onClick());await f.render({shape:'arrow',color:'#ff0000'});assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,false);await submitNumeric(f);assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].anchor,{start:8,end:12});assert.equal(f.calls[0].style.color,'#ff0000');await act(async()=>f.pending[0].resolve());
}));

test('numeric local validation and persistence failure issue no request and preserve editable preparation',{timeout:30000},()=>fixture(numeric,async f=>{
 await f.render({range:{start:2,end:2}});await submitNumeric(f);assert.equal(f.calls.length,0);await f.render({range:{start:2,end:8}});
 f.denyStorage(true);await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.onChange({target:{value:'-4, 0; 4, 0'}}));await submitNumeric(f);assert.equal(f.calls.length,0);assert.equal(f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.value,'-4, 0; 4, 0');
 f.denyStorage(false);await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.onChange({target:{value:'-5, 0; 5, 0'}}));await submitNumeric(f);assert.equal(f.calls.length,1);await act(async()=>f.pending[0].resolve());
}));

async function stroke(f){await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerDown(f.event));await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerMove({...f.event,clientX:65,clientY:45}));}
const preparedPoints=f=>JSON.parse(f.lookup(node=>node.props?.['aria-label']==='Prepared viewport stroke data').props.value).points;
test('unissued viewport stroke preserves every point on quota failure and explicit original save does not relocate',{timeout:30000},()=>fixture(overlay,async f=>{
 f.denyStorage(true);await stroke(f);await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerUp({...f.event,clientX:65,clientY:45}));assert.equal(f.calls.length,0);const points=preparedPoints(f);assert.deepEqual(points,[[.2,.2],[.65,.45]]);
 await f.render({anchor:{...f.props.anchor,center:800,span:400}});assert.deepEqual(preparedPoints(f),points);f.denyStorage(false);await act(async()=>{void f.lookup(node=>node.type==='button'&&node.props.children==='Save original stroke').props.onClick();});assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].points,points);assert.equal(f.calls[0].anchor.center,110);await act(async()=>f.pending[0].resolve());assert.equal(f.state.freeformAnnotations.length,1);
}));

test('cancel source retirement and unmount retain original stroke without submission; newer preparation wins',{timeout:30000},async()=>{
 for(const cause of ['onPointerCancel','onLostPointerCapture','source','unmount'])await fixture(overlay,async f=>{
  await stroke(f);
  if(cause==='source')await f.render({sourceRevision:'new-source',anchor:{...f.props.anchor,chrom:'B'}});else if(cause==='unmount')await f.remount();else await act(async()=>f.lookup(node=>node.type==='svg').props[cause](f.event));
  assert.equal(f.calls.length,0);assert.deepEqual(preparedPoints(f),[[.2,.2],[.65,.45]]);assert.equal(JSON.parse(f.lookup(node=>node.props?.['aria-label']==='Prepared viewport stroke data').props.value).anchor.chrom,'A');
 });
 await fixture(overlay,async f=>{await stroke(f);const replacement={draftId:'newer-preparation',generation:0,variant:'stroke',points:[[.8,.8],[.9,.9]],anchor:{...f.props.anchor},color:f.props.color};await act(async()=>f.writeRecord(value=>makeSketchPreparation({workspaceId:f.props.workspaceId,userId:'u'},'viewport-note',replacement,value.submissions)));await f.remount();assert.deepEqual(preparedPoints(f),replacement.points);assert.equal(f.calls.length,0);});
});

test('ordinary clicks leave no blocking stroke seed and native double-click sequence opens only a typed preparation',{timeout:30000},()=>fixture(overlay,async f=>{
 await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerDown(f.event));await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerMove({...f.event,clientX:f.event.clientX+2,clientY:f.event.clientY+1}));await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerUp({...f.event,clientX:f.event.clientX+2,clientY:f.event.clientY+1}));assert.equal(f.lookup(node=>node.props?.['aria-label']==='Prepared viewport stroke data'),null);assert.equal(f.calls.length,0);
 await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerDown({...f.event,detail:2,clientX:21}));await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerUp({...f.event,detail:2,clientX:21}));await act(async()=>f.lookup(node=>node.type==='svg').props.onDoubleClick({...f.event,detail:2,clientX:21}));assert.ok(f.lookup(node=>node.props?.['aria-label']==='Freeform annotation text'));assert.equal(f.calls.length,0);
}));

test('retained numeric points remain keyboard-copyable but cannot change in replay or viewer mode',{timeout:30000},()=>fixture(numeric,async f=>{
 await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.onChange({target:{value:'-3, 0; 3, 0'}}));
 for(const patch of [{historyIndex:3,readOnly:true},{historyIndex:null,readOnly:true}]){
  await f.render(patch);const field=f.lookup(node=>node.props?.['aria-label']==='Locus sketch points');assert.equal(field.props.readOnly,true);assert.notEqual(field.props.disabled,true);assert.equal(field.props.value,'-3, 0; 3, 0');
  await act(async()=>field.props.onChange({target:{value:'wrong'}}));assert.equal(f.lookup(node=>node.props?.['aria-label']==='Locus sketch points').props.value,'-3, 0; 3, 0');assert.equal(f.lookup(node=>node.type==='button'&&node.props.type==='submit').props.disabled,true);assert.equal(f.calls.length,0);
 }
}));

test('edge note editor has bounded border-box scroll layout without relocating biological viewport preparation',{timeout:30000},()=>fixture(overlay,async f=>{
 await act(async()=>f.lookup(node=>node.type==='svg').props.onDoubleClick({...f.event,clientX:99,clientY:99}));
 const editor=f.lookup(node=>node.props?.className==='freeform-note-editor');assert.equal(editor.props.style.boxSizing,'border-box');assert.equal(editor.props.style.width,'min(280px, calc(100% - 16px))');assert.equal(editor.props.style.maxHeight,'min(260px, calc(100% - 16px - var(--viewport-note-bottom-inset, 0px)))');assert.equal(editor.props.style.overflow,'auto');assert.match(editor.props.style.left,/clamp\(8px, 99%/);assert.match(editor.props.style.top,/clamp\(8px, 99%/);assert.ok(find(editor,node=>node.props?.role==='status'),'Status shares the editor scroll owner');assert.equal(f.lookup(node=>node.props?.style?.position==='absolute'&&node.props.style.bottom==='calc(8px + var(--viewport-note-bottom-inset, 0px))'),null,'No later sibling card can cover note controls');
 await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Freeform annotation text').props.onChange({target:{value:'Edge note'}}));await saveNote(f);assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].points,[[.99,.99],[.99,.99]]);assert.equal(f.calls[0].anchor.center,110);await act(async()=>f.pending[0].resolve());
}));

test('actual note editor semantic presence contracts only drawing help and retires on discard or verified save',{timeout:30000},()=>fixture(overlay,async f=>{
 const editor=()=>f.lookup(node=>node.props?.className==='freeform-note-editor');assert.equal(editor(),null);
 await note(f,'Retained note');assert.ok(editor());assert.ok(find(editor(),node=>node.type==='small'&&String(node.props.children).includes('Drawing settings return')));await f.render({active:false,showPreparation:false});assert.equal(editor(),null);await f.render({active:true,showPreparation:true});assert.ok(editor());assert.equal(f.lookup(node=>node.props?.['aria-label']==='Freeform annotation text').props.value,'Retained note');
 await act(async()=>f.lookup(node=>node.type==='button'&&node.props.children==='Discard prepared note').props.onClick());assert.equal(editor(),null);assert.equal(f.calls.length,0);await note(f,'Canceled note');await act(async()=>f.lookup(node=>node.props?.['aria-label']==='Freeform annotation text').props.onKeyDown({key:'Escape',nativeEvent:{},stopPropagation(){},preventDefault(){}}));assert.equal(editor(),null);assert.equal(f.calls.length,0);await note(f,'Saved note');await saveNote(f);await act(async()=>f.pending[0].resolve());assert.equal(editor(),null);assert.equal(f.state.freeformAnnotations.length,1);
 await stroke(f);assert.equal(editor(),null);await act(async()=>f.lookup(node=>node.type==='svg').props.onPointerCancel(f.event));assert.equal(editor(),null);assert.equal(f.calls.length,1);assert.ok(f.lookup(node=>node.props?.['aria-label']==='Prepared viewport stroke data'));
}));
