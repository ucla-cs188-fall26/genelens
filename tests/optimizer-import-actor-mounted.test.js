import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

for(const panelImport of [false,true])for(const pending of [false,true])test(`actual ${panelImport?'ancestry panel':'optimizer JSON'} import retires ${pending?'pending old error':'retained old entry'} after actor replacement`,async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};const actor='import-actor-'+panelImport+'-'+pending,errors=[],intents=[],kind=panelImport?'ancestry':'knockout';let reads=0;
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:'shared-import-work',annotationUserId:actor,state:initialState(),onInputIntent:()=>intents.push('intent'),onError:message=>errors.push(message)},{initialFields:{kind},api:async(_path,body)=>{assert.equal(body,undefined,'Import never runs science');return {runs:[]};},download(){throw Error('Import must not download');},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const label=f.find(node=>node.type==='label'&&text(node).trim()===(panelImport?'Import reference frequency panel':'Import JSON'));assert.ok(label);const handler=label.children.find(node=>node?.type==='input').props.onChange,slow=deferred(),event={target:{files:[{size:64,text(){reads++;return slow.promise;}}],value:'selected-file'}};let operation;if(pending)operation=handler(event);
  await f.act(async()=>activateWorkspaceFieldActor('replacement-import-actor'));if(pending){slow.reject(new Error('Private old actor parser/read error'));await f.act(async()=>operation);}else{slow.resolve('{}');await f.act(async()=>handler(event));}
  assert.deepEqual(errors,[],'Old file errors must not be delivered after actor replacement');assert.equal(reads,pending?1:0,'Retained old entry must not read a new file');assert.equal(intents.length,pending&&!panelImport?1:0,'Retired entry must not announce a new input intent');
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});

test('actual current viewer retains explicit local JSON import and exact unknown bytes without a job',async()=>{
 const prior=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};const raw=' \n{"genes":["A"],"pathways":[],"unknown":900719925474099312345,"same":1,"same":2}\n ',errors=[];
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId:'viewer-local-import',annotationUserId:'viewer-local-import',state:initialState(),mutationsAllowed:false,onError:message=>errors.push(message)},{initialFields:{kind:'knockout'},api:async(_path,body)=>{assert.equal(body,undefined);return {runs:[]};},download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const label=f.find(node=>node.type==='label'&&text(node).trim()==='Import JSON'),input=label.children.find(node=>node?.type==='input');assert.equal(input.props.disabled,false);await f.act(async()=>input.props.onChange({target:{files:[{size:raw.length,text:async()=>raw}]}}));const editor=f.find(node=>node.props.id==='solver-input');assert.ok(editor);assert.equal(editor.props.value,raw);assert.deepEqual(errors,[]);
 });}finally{activateWorkspaceFieldActor(null);if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
