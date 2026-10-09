import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
// Mount the actual production editor hooks/handlers; replace only DOM output
// with a test export so no browser or fabricated editor implementation is used.
let source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');
source=source.slice(0,source.indexOf('  return endPhaseRender(phaseRender,<section'))+`  inspection={commit,retry,sequence,failed,saving,failureBlocksEditing,retained:draftStorage.status().draft};return null;\n}\nexport let inspection;`;
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

async function fixture(run){
 const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,values=new Map();
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const canvas={width:20,height:20},root=createRoot(canvas),calls=[],errors=[],drafts=[];
 let allowed=false,props={state:{genome:'custom',chrom:'a',start:0,sequence:'ACGT',annotations:[]},range:{start:0,end:0},recoveryKey:'owner',acknowledgedRevision:0,acknowledgedEvents:[],syncPaused:true,canSync:()=>allowed,onError:error=>errors.push(error),onDraft:d=>drafts.push(d)};
 let send=async(payload,options)=>{calls.push({payload,options});const state={...props.state,sequence:props.state.sequence.slice(0,payload.start)+payload.sequence+props.state.sequence.slice(payload.end)},revision=props.acknowledgedRevision+1;await render({state,acknowledgedRevision:revision,acknowledgedEvents:[...props.acknowledgedEvents,{id:options.operationId,type:'edit',payload,revision}]});};
 props.onEdit=(...args)=>send(...args);
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(editor.default,props)));};
 const commit=async(start,end,sequence)=>act(async()=>editor.inspection.commit({start,end,sequence},start+sequence.length));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({render,commit,calls,errors,drafts,values,get props(){return props;},setAllowed:value=>{allowed=value;},setSend:value=>{send=value;}});
 }finally{await act(async()=>root.unmount());if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}

test('paused editor retains repeated typing, replay roundtrip and exact-ID retry after resume',()=>fixture(async f=>{
 await f.commit(0,1,'T');await f.commit(1,2,'G');
 assert.equal(editor.inspection.sequence,'TGGT');assert.equal(editor.inspection.failureBlocksEditing,false);assert.equal(f.calls.length,0);assert.equal(f.drafts.at(-1).sequence,'TGGT');
 const ids=editor.inspection.retained.journal.operations.map(o=>o.id);assert.equal(new Set(ids).size,2);assert.equal(f.values.size,1);
 await f.render({readOnly:true});await act(async()=>editor.inspection.retry());assert.equal(f.calls.length,0);
 await f.render({readOnly:false});assert.equal(editor.inspection.sequence,'TGGT');
 await f.commit(2,3,'A');ids.push(editor.inspection.retained.journal.operations.at(-1).id);assert.equal(f.drafts.at(-1).sequence,'TGAT');
 f.setAllowed(true);await f.render({syncPaused:false});assert.equal(editor.inspection.failureBlocksEditing,true,'explicit retry required after resume');
 await act(async()=>editor.inspection.retry());assert.deepEqual(f.calls.map(c=>c.options.operationId),ids);assert.equal(f.props.state.sequence,'TGAT');assert.equal(editor.inspection.failed,null);assert.equal(f.values.size,0);assert.deepEqual(f.errors,[]);
}));

test('pause after render stops queued dispatch and cannot lose the local chain',()=>fixture(async f=>{
 f.setAllowed(true);await f.render({syncPaused:false});
 await act(async()=>{editor.inspection.commit({start:0,end:1,sequence:'T'},1);f.setAllowed(false);});
 assert.equal(f.calls.length,0);assert.equal(editor.inspection.sequence,'TCGT');assert.equal(editor.inspection.saving,0);
 await f.render({syncPaused:true});await f.commit(1,2,'A');assert.equal(editor.inspection.sequence,'TAGT');
 f.setAllowed(true);await f.render({syncPaused:false});await act(async()=>editor.inspection.retry());assert.equal(f.calls.length,2);assert.equal(f.props.state.sequence,'TAGT');
}));

test('failed journal can extend while paused but conflicting DNA and other owners cannot borrow it',()=>fixture(async f=>{
 f.setAllowed(true);await f.render({syncPaused:false});f.setSend(async()=>{throw new Error('offline');});await f.commit(0,1,'T');assert.equal(editor.inspection.failureBlocksEditing,true);
 f.setAllowed(false);await f.render({syncPaused:true});await f.commit(1,2,'A');assert.equal(editor.inspection.sequence,'TAGT');assert.equal(editor.inspection.retained.journal.operations.length,2);
 await f.render({state:{...f.props.state,sequence:'CCGT'}});assert.equal(editor.inspection.failureBlocksEditing,true);await f.commit(2,3,'A');assert.equal(editor.inspection.sequence,'TAGT');
 await f.render({recoveryKey:'other',state:{...f.props.state,sequence:'GGGG'}});assert.equal(editor.inspection.sequence,'GGGG');assert.equal(editor.inspection.failed,null);assert.equal(f.values.size,1,'previous owner draft stays retained');
}));

test('an in-flight acknowledgment during pause preserves newer local edits and their IDs',()=>fixture(async f=>{
 let resolveSend;
 f.setSend((payload,options)=>{f.calls.push({payload,options});return new Promise(resolve=>{resolveSend=resolve;});});
 f.setAllowed(true);await f.render({syncPaused:false});await f.commit(0,1,'T');assert.equal(f.calls.length,1);
 f.setAllowed(false);await f.render({syncPaused:true});await f.commit(1,2,'A');await f.commit(2,3,'C');
 assert.equal(editor.inspection.sequence,'TACT');assert.equal(editor.inspection.failureBlocksEditing,false);
 const ids=editor.inspection.retained.journal.operations.map(o=>o.id),first=f.calls[0];
 await act(async()=>{await f.render({state:{...f.props.state,sequence:'TCGT'},acknowledgedRevision:1,acknowledgedEvents:[{id:first.options.operationId,type:'edit',payload:first.payload,revision:1}]});resolveSend();});
 assert.equal(editor.inspection.sequence,'TACT');assert.equal(editor.inspection.saving,0);assert.deepEqual(editor.inspection.retained.journal.operations.map(o=>o.id),ids);assert.equal(f.values.size,1);assert.equal(f.calls.length,1);
}));

test('pause during retry stops before the next operation and resumes only the unacknowledged suffix',()=>fixture(async f=>{
 await f.commit(0,1,'T');await f.commit(1,2,'A');const ids=editor.inspection.retained.journal.operations.map(o=>o.id);
 let pauseAfterAck=true;
 f.setSend(async(payload,options)=>{
  f.calls.push({payload,options});
  const revision=f.props.acknowledgedRevision+1,state={...f.props.state,sequence:f.props.state.sequence.slice(0,payload.start)+payload.sequence+f.props.state.sequence.slice(payload.end)};
  await f.render({state,acknowledgedRevision:revision,acknowledgedEvents:[...f.props.acknowledgedEvents,{id:options.operationId,type:'edit',payload,revision}]});
  if(pauseAfterAck)f.setAllowed(false);
 });
 f.setAllowed(true);await f.render({syncPaused:false});await act(async()=>editor.inspection.retry());
 assert.deepEqual(f.calls.map(c=>c.options.operationId),ids.slice(0,1));assert.equal(editor.inspection.sequence,'TAGT');assert.ok(editor.inspection.retained);
 pauseAfterAck=false;f.setAllowed(true);await f.render({syncPaused:false});await act(async()=>editor.inspection.retry());
 assert.deepEqual(f.calls.map(c=>c.options.operationId),ids);assert.equal(f.props.state.sequence,'TAGT');assert.equal(f.values.size,0);
}));
