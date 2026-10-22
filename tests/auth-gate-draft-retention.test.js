import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

// Mount the real endpoint component, capturing JSX rather than requiring WebGL/DOM.
// This proves scoped draft durability across an auth-style unmount, not caret continuity.
const require=createRequire(import.meta.url),file=new URL('../src/AnnotationIntervalFields.jsx',import.meta.url);
let source=await readFile(file,'utf8');
assert.ok(source.includes('return <form'));
source=source.replace("from 'react'",`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from '(\.\.?\/[^']+\.js)'/g,(_,relative)=>`from '${new URL(relative,file).href}'`).replace('return <form','capture(<form').replace('</form>;','</form>);return null;');
const {code}=await transform('let capture;export function setup(fn){capture=fn;}\n'+source,{loader:'jsx',format:'esm'});
const component=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('auth gate unmount retains same-owner unsaved endpoint draft against a fresh head without leaking it to another actor',async()=>{
 const actorScope=createVerifiedToolActor("u");
 const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,values=new Map();let tree,calls=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const canvas={width:20,height:20},root=createRoot(canvas),props={annotation:{id:'auth-a',kind:'highlight',start:2,end:8},state:{genome:'custom',chrom:'A',start:0,sequence:'ACGT'.repeat(5),sequenceRevision:{id:'before-auth'}},workspaceId:'auth-gate-draft-fixture',userId:'u',isLive:true,onSave:()=>{calls++;}};
 component.setup(value=>{tree=value;});
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const result=visit(child);if(result)return result;}return null;}return visit(tree);};
 const render=async p=>{actorScope.activate(p?.userId??null);await act(async()=>root.render(p?React.createElement(component.default,p):null));};
 const first=()=>find(n=>n.props?.['aria-label']==='First base of annotation auth-a');
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render(props);await act(async()=>first().props.onChange({target:{value:'4'}}));await render(null);
  const fresh={...props,state:{...props.state,sequence:'TCGT'+'ACGT'.repeat(4),sequenceRevision:{id:'fresh-head'}}};
  await render(fresh);assert.equal(first().props.value,'4');assert.ok(find(n=>n.type==='button'&&n.props.children==='Apply reviewed endpoint draft'));assert.equal(calls,0);
  await render({...fresh,userId:'different-account'});assert.equal(first().props.value,'3');
  await render(fresh);assert.equal(first().props.value,'4');assert.equal(calls,0);
 }finally{await act(async()=>root.unmount());actorScope.retire();if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
