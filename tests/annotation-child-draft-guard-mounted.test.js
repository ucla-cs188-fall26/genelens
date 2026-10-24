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
