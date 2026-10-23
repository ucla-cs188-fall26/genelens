import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
test('actual original inspector opens exact owned snapshot without fetch and exports complete original',async()=>{
 const original={id:'j',status:'completed',input:{sequence:'ACGT'},results:{answer:42}},exports=[],requests=[];
 await mountedProviderUI('ActivityOriginalInspector.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},selection:{kind:'jobs',id:'j'},request:path=>requests.push(path),exportText:(name,raw)=>exports.push(JSON.parse(raw))},{useWorkspaceJobs:()=>({jobs:[original]})},async f=>{
  assert.match(text(f.state.tree),/Live workspace original job observation/);assert.match(text(f.state.tree),/jobs.*j/);
  await f.act(async()=>button(f,'Export full original record').props.onClick());assert.deepEqual(exports,[original]);assert.deepEqual(requests,[]);
  const retired=button(f,'Export full original record').props.onClick;
  await f.act(async()=>activateWorkspaceFieldActor(null));assert.doesNotMatch(text(f.state.tree),/ACGT/);
  await f.act(async()=>{retired();activateWorkspaceFieldActor('a');});assert.equal(exports.length,1);
 });
});
test('held original GET is retired by scope replacement and never displays old private output',async()=>{
 let release;const held=new Promise(resolve=>release=resolve),summary={id:'run',workspaceId:'w',userId:'a',action:'research',provider:'local-research'};
 await mountedProviderUI('ActivityOriginalInspector.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},selection:{kind:'computations',id:'run'},request:()=>held,exportText:()=>assert.fail('old export')},{useWorkspaceJobs:()=>({computations:[summary]})},async f=>{
  assert.match(text(f.state.tree),/Loading original/);await f.render({scopeOwner:{},selection:null});
  await f.act(async()=>release({...summary,output:{secret:'OLD-PRIVATE'}}));
  assert.doesNotMatch(text(f.state.tree),/OLD-PRIVATE/);assert.equal(button(f,'Export full original record'),undefined);
 });
});
test('actual StrictMode rehearsal permits fresh capture and same-ID source/session replacement retires literal export',async()=>{
 let snapshot={jobs:[{id:'same',status:'completed',source:'SOURCE-A',input:{sequence:'AAAA'}}]};const exports=[];
 await mountedProviderUI('ActivityOriginalInspector.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},selection:{kind:'jobs',id:'same'},exportText:(name,raw)=>exports.push(JSON.parse(raw))},{strictMode:true,useWorkspaceJobs:()=>snapshot},async f=>{
  const exportA=button(f,'Export full original record').props.onClick;
  await f.act(async()=>exportA());assert.equal(exports[0].source,'SOURCE-A');
  snapshot={jobs:[{id:'same',status:'completed',source:'SOURCE-B',input:{sequence:'BBBB'}}]};
  await f.render({scopeOwner:{}});await f.act(async()=>exportA());assert.equal(exports.length,1);
  await f.act(async()=>button(f,'Export full original record').props.onClick());assert.equal(exports[1].source,'SOURCE-B');
  const exportB=button(f,'Export full original record').props.onClick;
  await f.act(async()=>{activateWorkspaceFieldActor(null);});await f.act(async()=>activateWorkspaceFieldActor('a'));
  await f.act(async()=>exportB());assert.equal(exports.length,2);
  await f.act(async()=>button(f,'Export full original record').props.onClick());assert.equal(exports.length,3);
 });
});
test('explicit fresh same-ID selection recaptures, ordinary monitor arrival stays frozen',async()=>{
 let snapshot={jobs:[{id:'same',status:'running',results:{value:'FIRST'}}]};const exports=[];
 await mountedProviderUI('ActivityOriginalInspector.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},selection:{kind:'jobs',id:'same'},exportText:(name,raw)=>exports.push(JSON.parse(raw))},{useWorkspaceJobs:()=>snapshot},async f=>{
  const oldExport=button(f,'Export full original record').props.onClick;
  snapshot={jobs:[{id:'same',status:'completed',results:{value:'SECOND'}}]};await f.render({});
  await f.act(async()=>button(f,'Export full original record').props.onClick());assert.equal(exports[0].results.value,'FIRST');
  await f.render({selection:{kind:'jobs',id:'same'}});
  await f.act(async()=>oldExport());assert.equal(exports.length,1);
  await f.act(async()=>button(f,'Export full original record').props.onClick());assert.equal(exports[1].results.value,'SECOND');
 });
});
