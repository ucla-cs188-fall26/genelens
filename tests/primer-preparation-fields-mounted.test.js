import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {pressNumeric} from './helpers/numeric-keyboard-events.js';

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('primer-fields-actor'),host=createMountedNativeHost(),key='__primerFields'+(++serial);
 globalThis[key]=host.create;
 let root;
 try{
  let source=await readFile(new URL('../src/PrimerPreparationFields.jsx',import.meta.url),'utf8');
  source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,new URL('../src/PrimerPreparationFields.jsx',import.meta.url)).href:pathToFileURL(require.resolve(specifier)).href));
  const {code}=await transform(`const native=globalThis[${JSON.stringify(key)}];\n`+source,{loader:'jsx',format:'esm',jsxFactory:'native'});
  const View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const changes=[],owner={},sourceContext={genome:'custom',chrom:'SIMULATED',start:100,sequenceRevision:'r1',strand:'-'};
  let props={kind:'primer',input:'{ "step":5, "advanced":{"large":9007199254740993}, "candidates":[] }',owner,sourceContext,readOnly:false,onChange:text=>changes.push(text)};
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View,props)));};
  const nodes=()=>host.snapshot().children,field=key=>nodes().find(node=>node.props['data-primer-field']===key),change=async(key,value)=>act(async()=>field(key).props.onChange({target:{value}}));
  await render({});await run({changes,render,nodes,field,change,props:()=>props,actor,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual form preserves incomplete drafts and emits only explicit valid lossless field edits',()=>fixture(async f=>{
 assert.equal(f.changes.length,0);assert.equal(f.field('length').props.value,'');
 await f.change('step','-');assert.equal(f.field('step').props.value,'-');assert.equal(f.changes.length,0);
 assert.ok(f.nodes().some(node=>node.props.role==='alert'));
 await f.change('step','7');assert.equal(f.changes.length,1);assert.equal(f.changes[0],f.props().input.replace('"step":5','"step":7'));
 assert.ok(f.changes[0].includes('9007199254740993'));assert.equal('length'in JSON.parse(f.changes[0]),false);
 assert.ok(f.nodes().every(node=>!['submit'].includes(node.props.type)));assert.equal(f.nodes().some(node=>node.type==='button'),false,'No Run/Apply action');
}));
for(const kind of ['primer','multiplex-pcr'])test(`actual ${kind} invalid numeric Escape restores only that field and keeps valid live publication`,()=>fixture(async f=>{
 await f.render({kind});await f.change('step','7');assert.equal(f.changes.length,1,'Valid changes remain immediate.');await f.render({input:f.changes[0]});await f.change('length','-');await f.change('step','-');
 for(const event of [{key:'Escape',isComposing:true},{key:'Escape',nativeEvent:{isComposing:true}},{key:'Escape',keyCode:229},{key:'Escape',metaKey:true}])assert.deepEqual(await pressNumeric(f.field('step'),event),{prevented:0,stopped:0});
 assert.deepEqual(await pressNumeric(f.field('step'),{key:'Escape'}),{prevented:1,stopped:1});assert.equal(f.field('step').props.value,'7');assert.equal(f.field('length').props.value,'-','Unrelated invalid field stays retained.');assert.equal(f.changes.length,1,'Escape does not publish JSON.');assert.ok(f.props().input.includes('9007199254740993'));
 await f.change('step','-');assert.deepEqual(await pressNumeric(f.field('step'),{key:'Enter'}),{prevented:0,stopped:0},'No new Enter or staged Update contract.');const stale=f.field('step').props.onKeyDown;await f.change('step','--');assert.deepEqual(await pressNumeric(f.field('step'),{key:'Escape'},stale),{prevented:0,stopped:0});assert.equal(f.field('step').props.value,'--');const retained=f.field('step').props.onKeyDown;await act(async()=>f.actor.retire());await pressNumeric(f.field('step'),{key:'Escape'},retained);assert.equal(f.changes.length,1);
}));

test('literal callbacks retire across input/source/owner ABA, permission changes and unmount',()=>fixture(async f=>{
 const original={...f.props()},old=f.field('step').props.onChange;
 await f.render({input:'{"step":2}',owner:{}});await act(async()=>old({target:{value:'9'}}));assert.equal(f.changes.length,0);
 await f.render(original);await act(async()=>old({target:{value:'9'}}));assert.equal(f.changes.length,0,'ABA cannot revive callback');
 const sourceOld=f.field('step').props.onChange;await f.render({sourceContext:{...original.sourceContext,sequenceRevision:'r2'}});await act(async()=>sourceOld({target:{value:'8'}}));assert.equal(f.changes.length,0);
 const precommit=f.field('step').props.onChange;f.props().sourceContext.sequenceRevision='mutated-before-commit';await act(async()=>precommit({target:{value:'8'}}));assert.equal(f.changes.length,0,'Mutable source replacement is rechecked synchronously');
 const allowed=f.field('step').props.onChange;await f.render({readOnly:true});await act(async()=>allowed({target:{value:'8'}}));assert.equal(f.changes.length,0);assert.equal(f.field('step').props.disabled,true);
 await f.render({readOnly:false});const retired=f.field('step').props.onChange;f.actor.retire();await act(async()=>retired({target:{value:'8'}}));assert.equal(f.changes.length,0);
 await f.unmount();await act(async()=>retired({target:{value:'8'}}));assert.equal(f.changes.length,0);
}));

test('advanced invalid JSON remains raw and multiplex solver constraints are distinct',()=>fixture(async f=>{
 await f.render({input:'{"unfinished":',kind:'multiplex-pcr'});assert.equal(f.nodes().some(node=>node.type==='input'),false);assert.ok(f.nodes().some(node=>node.props.role==='alert'));assert.equal(f.changes.length,0);
 await f.render({input:'{"unknown":"manual","pools":2}',kind:'multiplex-pcr'});assert.equal(f.field('pools').props.value,'2');assert.equal(f.field('requireAll').type,'select');
 await f.change('requireAll','true');assert.deepEqual(JSON.parse(f.changes[0]),{unknown:'manual',pools:2,requireAll:true});
 assert.ok(f.nodes().some(node=>node.children.join('').includes('solver constraints')));
}));

test('equivalent parent callback replacement preserves unfinished draft and uses latest committed delegate',()=>fixture(async f=>{
 await f.change('step','-');const latest=[];
 await f.render({onChange:text=>latest.push(text)});assert.equal(f.field('step').props.value,'-');
 await f.change('step','7');assert.equal(latest.length,1);assert.equal(f.changes.length,0);
}));
