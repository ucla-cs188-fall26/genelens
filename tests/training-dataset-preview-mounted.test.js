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

const require=createRequire(import.meta.url);let serial=0;
async function fixture(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const actor=createVerifiedToolActor('training-preview'),host=createMountedNativeHost(),key='__trainingPreview'+(++serial),env={native:host.create,builds:0};globalThis[key]=env;
 let root;
 try{
  const url=new URL('../src/TrainingDatasetPreview.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace('inspectTrainingInput,','inspectTrainingInput as originalInspect,');
  source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href));
  const prefix=`const env=globalThis[${JSON.stringify(key)}],native=env.native;function inspectTrainingInput(...args){env.builds++;return originalInspect(...args);}\n`;
  const {code}=await transform(prefix+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),View=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const pair=index=>({function:'Original function '+index,dna:'ACGTN',extra:{index}});
  let props={actorId:'training-preview',config:JSON.stringify({pairs:[pair(0),pair(1)],validationPairs:Array.from({length:1003},(_,index)=>pair(index)),unknown:{keep:'original'}}),owner:{},sourceContext:{workspaceId:'preview-A',history:null},readOnly:false};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View,props)));};
  const nodes=()=>host.snapshot().children,control=name=>nodes().find(node=>node.props['aria-label']===name);
  const toggle=async open=>{const target={open};await act(async()=>control('Training dataset preview').props.onToggle({target,currentTarget:target}));};
  const click=async name=>act(async()=>control(name).props.onClick());
  await render({});await run({render,nodes,control,toggle,click,actor,env,props:()=>props,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual closed preview does zero build; open/unchanged/page work reuses one exact inspection and reaches all1003 validation rows',()=>fixture(async f=>{
 const raw=f.props().config;assert.equal(f.env.builds,0);await f.toggle(true);assert.equal(f.env.builds,1);
 assert.equal(f.nodes().filter(node=>node.props['data-training-row']).length,27);
 await f.render({sourceContext:{...f.props().sourceContext},unrelatedStatus:'saving'});assert.equal(f.env.builds,1);
 for(let page=0;page<40;page++)await f.click('Next validationPairs page');
 assert.equal(f.env.builds,1);assert.deepEqual(f.nodes().filter(node=>node.props['data-training-row']==='validationPairs').map(node=>node.props['data-original-ordinal']),[1001,1002,1003]);
 assert.equal(f.nodes().some(node=>node.type==='pre'),false,'No eager original-row JSON formatting/mount');
 await f.click('Inspect validationPairs row 1003');assert.ok(f.nodes().some(node=>node.type==='pre'&&node.children.join('').includes('Original function 1002')));
 assert.equal(f.props().config,raw);await f.toggle(false);await f.render({config:'{"incomplete":'});assert.equal(f.env.builds,1,'Closed changed input does not rebuild');await f.toggle(true);assert.equal(f.env.builds,2);assert.ok(f.nodes().some(node=>node.props.role==='alert'));
}));

test('literal paging/inspection callbacks retire across owner/config/source ABA and unmount; historical inspection does not mutate',()=>fixture(async f=>{
 await f.toggle(true);const initial={...f.props()},oldNext=f.control('Next validationPairs page').props.onClick,oldInspect=f.control('Inspect validationPairs row 1').props.onClick;
 await f.render({owner:{},sourceContext:{workspaceId:'preview-B'}});await act(async()=>{oldNext();oldInspect();});assert.equal(f.nodes().some(node=>node.type==='pre'),false);
 await f.render(initial);await act(async()=>{oldNext();oldInspect();});assert.equal(f.nodes().some(node=>node.type==='pre'),false,'ABA must not revive captured callback');
 const fresh=f.control('Inspect validationPairs row 1').props.onClick;await f.render({config:'{"pairs":[]}'});await act(async()=>fresh());assert.equal(f.nodes().some(node=>node.type==='pre'),false);
 await f.render({...initial,readOnly:true,owner:{}});await f.click('Next validationPairs page');assert.equal(f.props().config,initial.config,'Read-only history permits inspection, not edits');
 const retired=f.control('Inspect validationPairs row 26').props.onClick;f.actor.retire();await act(async()=>retired());assert.equal(f.nodes().some(node=>node.type==='pre'),false);await f.unmount();await act(async()=>retired());
}));

test('verified actor replacement hides old private input and actor ABA cannot revive literal callbacks',()=>fixture(async f=>{
 await f.toggle(true);const initial={...f.props()},oldInspect=f.control('Inspect validationPairs row 1').props.onClick;
 f.actor.activate('other-training-actor');assert.equal(f.nodes().some(node=>node.props['data-training-row']),false,'Old actor input is not adopted merely because another actor is verified');
 await f.render({actorId:'other-training-actor',owner:{},config:'{"pairs":[{"function":"OTHER","dna":"ACGT"},{"function":"OTHER2","dna":"TGCA"}]}'});
 assert.equal(f.nodes().some(node=>node.children.join('').includes('Original function')),false);
 f.actor.activate('training-preview');await f.render(initial);await act(async()=>oldInspect());assert.equal(f.nodes().some(node=>node.type==='pre'),false);
 const fresh=f.control('Inspect validationPairs row 1').props.onClick;f.props().sourceContext.workspaceId='mutated-before-commit';await act(async()=>fresh());assert.equal(f.nodes().some(node=>node.type==='pre'),false);
}));

test('invalid parsed original rows are inspectable without turning unavailable parsing into zero-results',()=>fixture(async f=>{
 await f.render({config:'{"pairs":[null,{"function":"valid","dna":"ACGT"}]}'});await f.toggle(true);await f.click('Inspect pairs row 1');assert.ok(f.nodes().some(node=>node.type==='pre'&&node.children.join('')==='null'));
 await f.render({config:'{'});assert.ok(f.nodes().some(node=>node.children.join('').includes('No dataset rows evaluated.')));assert.equal(f.nodes().some(node=>node.props['data-training-row']),false);
}));
