import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url),file=new URL('../src/NanoporePreparation.jsx',import.meta.url);
let source=await readFile(file,'utf8');
source=source.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,file).href}'`)
 .replace('return <section','capture(<section').replace(/<\/section>;\r?\n}/,'</section>);return null;\n}');
const {code}=await transform(`let capture;export function setup(fn){capture=fn;}\n${source}`,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const original='{ "config":{"genome_size":100,"prefix":800,"seed":null},"hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":10,"end":20,"prior":0.3},{"kind":"inversion","start":40,"end":50,"prior":0.2,"unknown":900719925474099312345}],"truth":2,"policy":"sv_information","vendor":{"x":1,"x":2} }';
async function fixture(run,{input=original}={}){
 const actor=createVerifiedToolActor('nano-user'),oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,changes=[],exports=[];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let tree,guard;module.setup(value=>{tree=value;});
 let props={input,owner:{},sourceContext:{actorId:'nano-user',workspaceId:'w',kind:'nanopore',strand:'+'},onExport:value=>exports.push(value),registerPreparationGuard:read=>{guard=read;return()=>{if(guard===read)guard=null;};}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 props.onChange=text=>{changes.push(text);props={...props,input:text};root.render(React.createElement(module.default,props));return true;};
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(tree);return out;};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 const action=value=>nodes().find(n=>n.props?.['data-nanopore-action']===value),field=key=>nodes().find(n=>n.props?.['data-nanopore-field']===key);
 const key=(name,id)=>{const node=field(id);return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}};};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({original:input,changes,exports,nodes,render,action,field,key,activate:actor.activate,revoke:()=>activateWorkspaceFieldActor(null),get props(){return props;},get guard(){return guard;}});}
 finally{await act(async()=>root.unmount());actor.retire();if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}
test('actual nanopore config retains partial draft, fractional prefix and raw unknowns without default seed',()=>fixture(async f=>{
 assert.equal(f.guard().status,'ready');assert.equal(f.field('seed').props.readOnly,true);
 await act(async()=>{f.field('prefix').props.onChange({target:{value:'1e-'}});assert.equal(f.guard().status,'blocked');});assert.deepEqual(f.changes,[]);
 await act(async()=>f.field('prefix').props.onKeyDown(f.key('Escape','prefix')));assert.equal(f.field('prefix').props.value,'800');assert.equal(f.guard().status,'ready');
 await act(async()=>f.field('prefix').props.onChange({target:{value:'800.5'}}));await act(async()=>f.field('prefix').props.onKeyDown(f.key('Enter','prefix')));
 assert.equal(f.changes.at(-1),f.original.replace('"prefix":800','"prefix":800.5'));assert.equal(JSON.parse(f.changes.at(-1)).config.seed,null);
}));
test('actual nanopore deletion requires explicit review and preserves chosen original truth occurrence',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');assert.ok(f.action('confirm-delete'));
 await act(async()=>f.action('confirm-delete').props.onClick());assert.equal(f.changes.length,1);const next=JSON.parse(f.changes[0]);assert.equal(next.truth,1);assert.equal(next.hypotheses[1].kind,'inversion');assert.ok(f.changes[0].includes('"unknown":900719925474099312345'));assert.ok(f.changes[0].includes('"vendor":{"x":1,"x":2}'));
 await act(async()=>f.action('delete:1').props.onClick());assert.equal(f.changes.length,1);assert.equal(f.action('confirm-delete'),undefined);assert.ok(f.nodes().some(n=>n.props?.role==='status'&&String(n.props.children).includes('Choose another evaluator truth')));
}));
test('actual nanopore add is explicit kind/target/truth with omitted optional fields retained',()=>fixture(async f=>{
 await act(async()=>f.action('add').props.onClick());assert.deepEqual(f.changes,[]);assert.equal(f.guard().status,'blocked');
 const set=async(key,value)=>act(async()=>f.field(key).props.onChange({target:{value}}));
 await set('$new:kind','deletion');await set('$new:target','3-5');await act(async()=>f.action('confirm-add').props.onClick());assert.deepEqual(f.changes,[]);
 await set('$new:explicitTruth','0');await act(async()=>f.action('confirm-add').props.onClick());const value=JSON.parse(f.changes.at(-1));assert.deepEqual(value.hypotheses,[{kind:'deletion',start:2,end:5}]);assert.equal(value.truth,0);assert.deepEqual(value.config,{genome_size:100});
},{input:'{"config":{"genome_size":100},"vendor":1}'}));
test('actual nanopore row/deletion/export callbacks retire across raw source and actor ABA',()=>fixture(async f=>{
 await act(async()=>f.action('delete:0').props.onClick());const oldConfirm=f.action('confirm-delete').props.onClick,oldExport=f.action('export').props.onClick;
 await f.render({owner:{},input:f.original.replace('"truth":2','"truth":1')});await act(async()=>{oldConfirm();oldExport();});assert.deepEqual(f.changes,[]);assert.deepEqual(f.exports,[]);
 const oldField=f.field('prefix').props.onChange;await act(async()=>{f.revoke();oldField({target:{value:'999'}});});f.activate('other');assert.equal(f.nodes().some(n=>n.props?.['data-nanopore-row']),false);f.activate('nano-user');await act(async()=>oldField({target:{value:'999'}}));assert.deepEqual(f.changes,[]);
}));
