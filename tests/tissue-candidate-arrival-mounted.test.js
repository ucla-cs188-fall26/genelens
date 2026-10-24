import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const require=createRequire(import.meta.url);let serial=0;

async function fixture(run){
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,host:globalThis.__tissueArrivalHost,storage:globalThis.localStorage},values=new Map();
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const actor=createVerifiedToolActor('arrival-actor'),nodes=new Set(),scrolls=[],focuses=[],writes=[];
 const state={hidden:false,beforeAttach:null,onScroll:null},doc={activeElement:{tag:'body'},defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible'})}};
 function Host({tag,ref:attach,...props}){
  const local=useRef(null);if(!local.current)local.current={tag,isConnected:true,ownerDocument:doc,closest:()=>null,getClientRects:()=>state.hidden?[]:[{width:180,height:28}],scrollIntoView(options){scrolls.push({node:this,options});state.onScroll?.();},focus(options){focuses.push({node:this,options});doc.activeElement=this;},setSelectionRange(){throw Error('Arrival must not change selection');}};
  const node=local.current;node.props=props;node.disabled=props.disabled;
  useLayoutEffect(()=>{nodes.add(node);node.isConnected=true;state.beforeAttach?.(node);const cleanup=typeof attach==='function'?attach(node):undefined;return()=>{nodes.delete(node);node.isConnected=false;if(typeof cleanup==='function')cleanup();else if(typeof attach==='function')attach(null);};},[attach]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 }
 const create=(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children);
 globalThis.__tissueArrivalHost={create};const file=new URL('../src/TissuePreparationPreview.jsx',import.meta.url);
 let source=await readFile(file,'utf8');source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href)};`);
 const {code}=await transform('const native=globalThis.__tissueArrivalHost.create;\n'+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#arrival-'+(++serial));
 const raw='{"candidate_genes":[{"gene":"A","prior":0.1},{"gene":"B","prior":0.2}],"expression":[]}',entry=workspaceFieldStore.acquire('arrival-'+serial,'research:tool:tissue','input',raw),owner={};
 let props={input:raw,owner,sourceContext:{actorId:'arrival-actor',workspaceId:'arrival-'+serial,kind:'tissue',source:'scenario'},onChange:value=>{writes.push(value);return true;},readInputReceipt:expected=>expected===workspaceFieldStore.value(entry)?workspaceFieldStore.receipt(entry):null,isInputReceiptCurrent:receipt=>workspaceFieldStore.receiptCurrent(receipt),writeCandidateInput(){throw Error('Inspection cannot write');}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 const content=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):'';
 const button=label=>[...nodes].find(node=>node.tag==='button'&&(node.props['aria-label']===label||content(node.props.children)===label)),gene=()=>[...nodes].find(node=>node.props['data-tissue-candidate-field']==='gene');
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};
 const click=async label=>{const node=button(label);assert.ok(node,label);doc.activeElement=node;await act(async()=>node.props.onClick({currentTarget:node}));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({raw,owner,state,doc,nodes,scrolls,focuses,writes,button,gene,render,click,actor,rawABA:()=>{workspaceFieldStore.set(entry,'{"external":true}');workspaceFieldStore.set(entry,raw);},props:()=>props});}
 finally{await act(async()=>root.unmount());actor.retire();if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;if(previous.host===undefined)delete globalThis.__tissueArrivalHost;else globalThis.__tissueArrivalHost=previous.host;if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;}
}

test('actual Tissue literal Inspect reveals and focuses only its gene field once without writes',()=>fixture(async f=>{
 await f.click('Inspect candidate row 1');assert.equal(f.scrolls.length,1);assert.equal(f.focuses.length,1);assert.equal(f.focuses[0].node,f.gene());assert.equal(f.doc.activeElement,f.gene());assert.deepEqual(f.scrolls[0].options,{block:'nearest',inline:'nearest'});assert.deepEqual(f.focuses[0].options,{preventScroll:true});assert.equal(f.gene().props.value,'A');
 await f.render({onExport(){}});assert.equal(f.focuses.length,1);assert.deepEqual(f.writes,[]);
}));
test('hidden first arrival is cancelled and cannot focus on a later reveal or reopen',()=>fixture(async f=>{
 f.state.hidden=true;await f.click('Inspect candidate row 1');assert.equal(f.focuses.length,0);f.state.hidden=false;await f.render({onExport(){}});assert.equal(f.focuses.length,0,'hidden request cannot wait for another task reveal');await f.click('Inspect candidate row 2');assert.equal(f.focuses.length,1);assert.equal(f.gene().props.value,'B');
}));
test('newer focus before the first committed arrival wins without a delayed retry',()=>fixture(async f=>{
 const newer={tag:'newer-control'};f.state.beforeAttach=node=>{if(node.props['data-tissue-candidate-field']==='gene')f.doc.activeElement=newer;};await f.click('Inspect candidate row 1');assert.equal(f.focuses.length,0);assert.equal(f.doc.activeElement,newer);f.state.beforeAttach=null;await f.render({onExport(){}});assert.equal(f.focuses.length,0);await f.click('Inspect candidate row 2');assert.equal(f.focuses.length,1);
}));
test('native scroll reentrancy retires actual actor before focus and old callbacks cannot borrow ABA',()=>fixture(async f=>{
 const old=f.button('Inspect candidate row 1').props.onClick;f.state.onScroll=()=>activateWorkspaceFieldActor(null);await f.click('Inspect candidate row 1');assert.equal(f.scrolls.length,1);assert.equal(f.focuses.length,0);f.state.onScroll=null;f.actor.activate('arrival-actor');await f.render({owner:{}});await act(async()=>old({currentTarget:f.button('Inspect candidate row 1')}));assert.equal(f.focuses.length,0);await f.click('Inspect candidate row 1');assert.equal(f.focuses.length,1);assert.deepEqual(f.writes,[]);
}));
test('owner replacement and unmount make literal old Inspect inert',async()=>{
 let old,opener,focuses;await fixture(async f=>{old=f.button('Inspect candidate row 1').props.onClick;opener=f.button('Inspect candidate row 1');focuses=f.focuses;await f.render({owner:{}});await act(async()=>old({currentTarget:opener}));assert.equal(focuses.length,0);await f.click('Inspect candidate row 2');assert.equal(focuses.length,1);});old({currentTarget:opener});assert.equal(focuses.length,1);
});
test('raw input receipt retirement during native reveal cancels focus without reviving the request',()=>fixture(async f=>{
 f.state.onScroll=f.rawABA;await f.click('Inspect candidate row 1');assert.equal(f.scrolls.length,1);assert.equal(f.focuses.length,0);f.state.onScroll=null;await f.render({onExport(){}});assert.equal(f.focuses.length,0);await f.click('Inspect candidate row 2');assert.equal(f.focuses.length,1);assert.equal(f.gene().props.value,'B');assert.deepEqual(f.writes,[]);
}));
test('explicit readonly inspection can reveal its copyable field without granting write authority',()=>fixture(async f=>{
 await f.render({readOnly:true,readInputReceipt:()=>null,isInputReceiptCurrent:()=>false});await f.click('Inspect candidate row 1');assert.equal(f.scrolls.length,1);assert.equal(f.focuses.length,1);assert.equal(f.gene().props.readOnly,true);assert.equal(f.gene().props.disabled,undefined);assert.deepEqual(f.writes,[]);
}));
