import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {actualJsxCompiler} from './actual-jsx-module.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../../src/workspace-field-owner.js';

// The old permission-only adapter directly invoked the exported component and
// suppressed effects. This cohort mounts the REAL wrapper+child+permission hook:
// legitimate readonly inventory hydration is not a forbidden scientific write.
const symbol=Symbol.for('biolens.policy-viewer.fixture'),nodes=new Set();
function Host({tag,children,...props}){
 const ref=useRef({});
 useLayoutEffect(()=>{Object.assign(ref.current,{tag,props:{...props,children}});nodes.add(ref.current);return()=>nodes.delete(ref.current);});
 return React.createElement(React.Fragment,null,children);
}
const native=(tag,props,...children)=>React.createElement(typeof tag==='string'?Host:tag,typeof tag==='string'?{...props,tag}:props,...children);
const require=createRequire(import.meta.url),reactURL=pathToFileURL(require.resolve('react')).href;
const data=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
globalThis[symbol]={native};
const proxy=data(`import React from ${JSON.stringify(reactURL)};export * from ${JSON.stringify(reactURL)};export default {...React,createElement:globalThis[Symbol.for('biolens.policy-viewer.fixture')].native};`);
const aliases=new Map([
 [new URL('../../src/api.js',import.meta.url).href,data(`export const api=(...args)=>globalThis[Symbol.for('biolens.policy-viewer.fixture')].api(...args);`)],
 [new URL('../../shared/analysis-run.js',import.meta.url).href,data(`export {canonicalInput} from ${JSON.stringify(new URL('../../shared/analysis-run.js',import.meta.url).href)};export const inputHash=()=>Promise.resolve('a'.repeat(64));`)],
]);
const compiled=await actualJsxCompiler({aliases})(new URL('../../src/ComputationPolicyControls.jsx',import.meta.url));
const Component=(await import(data(Buffer.from(compiled.split(',')[1],'base64').toString().split(JSON.stringify(reactURL)).join(JSON.stringify(proxy))))).default;
const text=value=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):value==null?'':String(value);

export async function assertPolicyViewerCallbacks(actions){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 activateWorkspaceFieldActor('permission-viewer');
 const writes=[],requests=[],reads=[],errors=[],root=createRoot({width:20,height:20});
 globalThis[symbol].api=async(url,body)=>{
  if(body!==undefined){requests.push([url,body]);return {};}
  reads.push(url);
  assert.equal(url,'/workspaces/viewer-source/computation-policies','only the declared readonly inventory is allowed');
  return {policies:[{id:'policy',name:'viewer policy',action:'optimization',provider:'local-test',enabled:true,expiresAt:Date.now()+60000,inputHash:'a'.repeat(64),maxRuns:1}]};
 };
 const snapshot=()=>[...nodes].filter(node=>['input','select'].includes(node.tag)).map(node=>({tag:node.tag,value:node.props.value,checked:node.props.checked}));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Component,{workspaceId:'viewer-source',action:'optimization',provider:'local-test',input:{sequence:'ACGT'},readOnly:false,mutationsAllowed:false,consentGranted:true,onAuthorization(){},onError:value=>errors.push(value)})));
  const before=snapshot(),storeBefore=workspaceFieldStore.diagnostics();
  for(const action of actions){
   const button=[...nodes].find(node=>node.tag==='button'&&text(node.props.children).trim()===action);
   assert.ok(button,action+' exists');assert.equal(button.props.disabled,true,action);
   await act(async()=>button.props.onClick());
  }
  assert.deepEqual(requests,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  assert.deepEqual(reads,['/workspaces/viewer-source/computation-policies']);
  assert.deepEqual(snapshot(),before,'blocked callbacks do not clear or replace actual transient policy fields');
  assert.deepEqual(workspaceFieldStore.diagnostics(),storeBefore,'viewer callbacks do not mutate owned drafts');
 }finally{await act(async()=>root.unmount());activateWorkspaceFieldActor(null);globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
