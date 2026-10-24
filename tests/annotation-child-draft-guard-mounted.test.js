import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url);
async function load(name,tag){
 const file=new URL(`../src/${name}.jsx`,import.meta.url);
 let source=await readFile(file,'utf8');
 source=source.replace(/from (["'])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`)
 .replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace(`return <${tag}`,`capture(<${tag}`).replace(`</${tag}>;`,`</${tag}>);return null;`);
 const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'});
 return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
const note=await load('AnchoredNoteEditor','section'),endpoint=await load('AnnotationIntervalFields','form');
const managerFile=new URL('../src/AnnotationManager.jsx',import.meta.url);
const managerSource=await readFile(managerFile,'utf8');
const managerBody=managerSource.slice(managerSource.indexOf('export function AnnotationManager('))
 .replace('return <section className="annotation-manager"','return renderChildren(<section className="annotation-manager"')
 .replace(/<\/section>;\r?\n}/,'</section>);\n}');
const managerCode=await transform(`import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {restoredAnnotationTarget} from ${JSON.stringify(new URL('../shared/annotation-restoration.js',import.meta.url).href)};
let AnchoredNoteEditor,AnnotationIntervalFields,capture;
const annotationCoordinates=()=>'';
export function setup(fn,note,end){capture=fn;AnchoredNoteEditor=note;AnnotationIntervalFields=end;}
function renderChildren(tree){capture(tree);const children=[];function visit(n){if(!n||typeof n!=='object')return;if(n.type===AnchoredNoteEditor||n.type===AnnotationIntervalFields){children.push(n);return;}for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return React.createElement(React.Fragment,null,...children);}
${managerBody}`,{loader:'jsx',format:'esm'});
const manager=await import(`data:text/javascript;base64,${Buffer.from(managerCode.code).toString('base64')}`);
let serial=0;
async function fixture(kind,run){
 const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;
 const actor=createVerifiedToolActor('u'),values=new Map(),pending=[];
 let denied=false,tree,guard;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:k=>{if(denied)throw Error('Storage blocked');return values.get(k)??null;},setItem:(k,v)=>{if(denied)throw Error('Storage blocked');values.set(k,v);},removeItem:k=>{if(denied)throw Error('Storage blocked');values.delete(k);}};
 const module=kind==='note'?note:endpoint,Component=kind==='note'?module.AnchoredNoteEditor:module.default;
 module.setup(value=>{tree=value;});
 let props={workspaceId:`guards-${++serial}`,userId:'u',annotation:{id:'a',kind:'highlight',label:'Original',start:20,end:30},state:{genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(100),sequenceRevision:{id:'r1'}},isLive:true,compact:true,onSave:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),registerDraftGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const nodes=()=>{const result=[];function visit(n){if(!n||typeof n!=='object')return;result.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return result;};
 const render=async patch=>{props={...props,...patch};actor.activate(props.userId);await act(async()=>root.render(React.createElement(Component,props)));};
 const input=()=>nodes().find(n=>n.props?.['aria-label']===(kind==='note'?'Rename annotation a':'First base of annotation a'));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({get guard(){return guard;},input,nodes,render,pending,values,deny(){denied=true;},get props(){return props;},save:()=>act(async()=>{if(kind==='note')input().props.onBlur();else nodes().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});})});
 }finally{await act(async()=>root.unmount());actor.retire();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}
for(const kind of ['note','endpoint']){
 test(`${kind} actual child guard is immediately dirty, pending and retired without private values`,()=>fixture(kind,async f=>{
  assert.equal(typeof f.guard,'function');const read=f.guard;assert.deepEqual(read(),{status:'clean'});
  await act(async()=>{f.input().props.onChange({target:{value:kind==='note'?'Private draft':'22'}});assert.deepEqual(read(),{status:'dirty'});});
  await f.save();assert.deepEqual(read(),{status:'pending'});
  await act(async()=>f.pending[0].reject(Error('Offline')));assert.deepEqual(read(),{status:'dirty'});
  await f.render({workspaceId:'replacement'});assert.deepEqual(read(),{status:'unavailable'});
 }));
 test(`${kind} actual child reports conflict instead of clean when canonical target changes`,()=>fixture(kind,async f=>{
  assert.equal(typeof f.guard,'function');await act(async()=>f.input().props.onChange({target:{value:kind==='note'?'Local':'22'}}));
  await f.render({annotation:{...f.props.annotation,label:'Remote',start:40,end:50}});assert.deepEqual(f.guard(),{status:'conflict'});
 }));
}
test('note storage failure denies clean without disclosing original text',()=>fixture('note',async f=>{
 assert.equal(typeof f.guard,'function');f.deny();await act(async()=>f.input().props.onChange({target:{value:'Private text'}}));assert.deepEqual(f.guard(),{status:'storage-failed'});
}));

for(const kind of ['note','endpoint'])test(`${kind} readonly retained raw field remains keyboard copyable without allowing writes`,()=>fixture(kind,async f=>{
 await act(async()=>f.input().props.onChange({target:{value:kind==='note'?'Retained private raw':'22'}}));
 await f.render({readOnly:true});const input=f.input();
 assert.notEqual(input.props.disabled,true,'readonly retained draft must remain keyboard focusable');assert.equal(input.props.readOnly,true);
 assert.equal(input.props.value,kind==='note'?'Retained private raw':'22');
 await act(async()=>input.props.onChange({target:{value:'Forbidden replacement'}}));
 assert.equal(f.input().props.value,kind==='note'?'Retained private raw':'22');assert.equal(f.pending.length,0);
}));

test('explicit leave-unattached acknowledgment permits clean close without rewriting unknown bytes',()=>fixture('note',async f=>{
 const raw='Opaque original legacy text';f.values.set('biolens:annotation-draft:a',raw);
 await f.render({workspaceId:'legacy-review'});assert.deepEqual(f.guard(),{status:'unknown'});
 const action=f.nodes().find(n=>n.type==='button'&&n.props.children==='Leave legacy draft unattached (retain original)');assert.ok(action);
 await act(async()=>action.props.onClick());assert.deepEqual(f.guard(),{status:'clean'});
 assert.equal(f.values.get('biolens:annotation-draft:a'),raw);assert.equal(f.pending.length,0);
 f.values.set('biolens:annotation-draft:a','Different unknown bytes');assert.deepEqual(f.guard(),{status:'unknown'});
}));

test('leave-unattached cannot acknowledge unknown bytes changed after the displayed review',()=>fixture('note',async f=>{
 f.values.set('biolens:annotation-draft:a','Displayed original');await f.render({workspaceId:'legacy-changed-review'});
 const action=f.nodes().find(n=>n.type==='button'&&n.props.children==='Leave legacy draft unattached (retain original)');assert.ok(action);
 f.values.set('biolens:annotation-draft:a','Never displayed replacement');
 await act(async()=>action.props.onClick());assert.deepEqual(f.guard(),{status:'unknown'});
 assert.equal(f.values.get('biolens:annotation-draft:a'),'Never displayed replacement');assert.equal(f.pending.length,0);
 await act(async()=>f.nodes().find(n=>n.type==='button'&&n.props.children==='Refresh retained legacy review').props.onClick());
 assert.equal(f.nodes().find(n=>n.props?.['aria-label']==='Legacy annotation draft preview').props.value,'Never displayed replacement');assert.deepEqual(f.guard(),{status:'unknown'});
 await act(async()=>f.nodes().find(n=>n.type==='button'&&n.props.children==='Leave legacy draft unattached (retain original)').props.onClick());assert.deepEqual(f.guard(),{status:'clean'});assert.equal(f.pending.length,0);
}));

test('composed actual manager and children retain immediate raw, held save, conflict and endpoint drafts',async()=>{
 const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,actor=createVerifiedToolActor('u');
 const values=new Map(),pending=[],calls=[];let managerTree,noteTree,endTree;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 manager.setup(t=>{managerTree=t;},note.AnchoredNoteEditor,endpoint.default);note.setup(t=>{noteTree=t;});endpoint.setup(t=>{endTree=t;});
 const walk=tree=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const button=(tree,label)=>walk(tree).find(n=>n.type==='button'&&n.props.children===label);
 const noteInput=()=>walk(noteTree).find(n=>n.props?.['aria-label']==='Rename annotation a');
 const first=()=>walk(endTree).find(n=>n.props?.['aria-label']==='First base of annotation a');
 let state={genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(100),sequenceRevision:{id:'r1'},view:{strand:'+'},annotations:[{id:'a',kind:'highlight',label:'Original',start:20,end:30},{id:'b',kind:'pin',label:'Second',start:5,end:5}],deletedAnnotations:[]};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const render=()=>act(async()=>root.render(React.createElement(manager.AnnotationManager,{state,workspaceId:'composed-guards',userId:'u',range:{start:1,end:2},onFocus(){},onAction:(...args)=>{calls.push(args);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await act(async()=>button(managerTree,'Edit details').props.onClick());
  const close=()=>button(managerTree,'Close details').props.onClick();
  await act(async()=>{noteInput().props.onChange({target:{value:'Private raw'}});close();});
  assert.ok(button(managerTree,'Close details'));assert.equal(noteInput().props.value,'Private raw');assert.equal(calls.length,0);
  const original=state.annotations[0];state={...state,annotations:[state.annotations[1]],deletedAnnotations:[original]};await render();
  assert.equal(walk(managerTree).filter(n=>n.type===note.AnchoredNoteEditor).length,1,'deleted hidden row retains actual mounted note');assert.equal(noteInput().props.value,'Private raw');
  const toggle=()=>walk(managerTree).find(n=>n.props?.type==='checkbox');
  await act(async()=>toggle().props.onChange({target:{checked:true}}));await act(async()=>toggle().props.onChange({target:{checked:false}}));
  assert.equal(walk(managerTree).filter(n=>n.type===note.AnchoredNoteEditor).length,1);assert.equal(noteInput().props.value,'Private raw');
  state={...state,annotations:[original,state.annotations[0]],deletedAnnotations:[]};await render();
  await act(async()=>walk(managerTree).find(n=>n.props?.['aria-label']==='Search annotations').props.onChange({target:{value:'Absent'}}));assert.equal(noteInput().props.value,'Private raw');
  await act(async()=>noteInput().props.onBlur());assert.equal(calls.length,1);
  await act(async()=>close());assert.ok(button(managerTree,'Close details'));
  await act(async()=>pending[0].reject(Error('Offline')));
  state={...state,annotations:[{...state.annotations[0],label:'Remote'},state.annotations[1]]};await render();
  await act(async()=>close());assert.ok(button(managerTree,'Close details'));
  await act(async()=>button(noteTree,'Discard local annotation draft').props.onClick());assert.equal(noteInput().props.value,'Remote');
  await act(async()=>{first().props.onChange({target:{value:''}});close();});assert.ok(button(managerTree,'Close details'));assert.equal(first().props.value,'');
  const oldEndpointSave=walk(managerTree).find(n=>n.type===endpoint.default).props.onSave,retainedState=state;
  state={...state,annotations:[],deletedAnnotations:[]};await render();
  assert.equal(walk(managerTree).filter(n=>n.type===endpoint.default).length,1,'missing canonical row retains endpoint component');
  assert.equal(first().props.value,'');assert.equal(first().props.readOnly,true);assert.notEqual(first().props.disabled,true);
  await assert.rejects(oldEndpointSave({id:'a',anchor:{start:1,end:2}}),/no longer editable/);assert.equal(calls.length,1);
  state=retainedState;await render();
  await act(async()=>button(endTree,'Discard endpoint draft').props.onClick());await act(async()=>close());assert.equal(button(managerTree,'Close details'),undefined);
  assert.equal(calls.length,1,'Close/switch/filter/discard never dispatches a new operation');
 }finally{await act(async()=>root.unmount());actor.retire();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
