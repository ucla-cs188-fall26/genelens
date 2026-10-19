import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
// Actual production hooks and handlers; only DOM presentation is replaced.
let source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');const end=source.indexOf('  return endPhaseRender(phaseRender,<section');assert.ok(end>0);source=source.slice(0,end)+'  inspection={annotate,label,changeAnnotationLabel};return null;\n}\nexport let inspection;';source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
// Bounded mocked-request completion, not a product/network latency assertion.
async function annotationCompletion(pending){let timer;try{return await Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Inline annotation harness did not settle')),30000);})]);}finally{clearTimeout(timer);}}
async function fixture(){const oldStorage=globalThis.localStorage,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT,storage=new Map();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};const canvas={width:20,height:20},root=createRoot(canvas),requests=[],errors=[];let closed=false,props={state:{genome:'custom',chrom:'x',start:100,sequence:'ACGT',sequenceRevision:{id:'one'},annotations:[]},range:{start:1,end:3},recoveryKey:'workspace:user',annotationColor:'#123456',onAnnotate:async payload=>{requests.push(payload);},onError:error=>errors.push(error)};await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(editor.default,props)));};await render({});return {requests,errors,get props(){return props;},get current(){return editor.inspection;},render,change:async value=>act(async()=>editor.inspection.changeAnnotationLabel({target:{value}})),async close(){if(closed)return;closed=true;await act(async()=>root.unmount());if(oldStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=oldStorage;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}};}

test('mounted inline annotation owned ACK clears original label and preserves captured payload',{timeout:60000},async()=>{
 const f=await fixture();try{await f.change('  Original  ');await act(async()=>f.current.annotate());assert.deepEqual(f.requests,[{start:1,end:3,label:'Original',color:'#123456',strand:'+'}]);assert.equal(f.current.label,'');assert.deepEqual(f.errors,[]);}finally{await f.close();}
});

test('mounted inline held ACK cannot clear newer text or same-value ABA draft',{timeout:60000},async()=>{
 for(const next of ['New draft','Original']){const f=await fixture(),gate=deferred();try{await f.change('Original');await f.render({onAnnotate:payload=>{f.requests.push(payload);return gate.promise;}});let pending;await act(async()=>{pending=f.current.annotate();});await f.change('Away');await f.change(next);await act(async()=>{gate.resolve();await annotationCompletion(pending);});assert.equal(f.current.label,next);assert.equal(f.requests[0].label,'Original');assert.deepEqual(f.errors,[]);}finally{gate.resolve();await f.close();}}
});

test('mounted inline changed lifetime source range strand or replay-readonly owns later ACK and error presentation',{timeout:60000},async()=>{
 for(const context of ['owner','source','range','strand','readonly'])for(const rejected of [false,true]){const f=await fixture(),gate=deferred();try{await f.change('Original');await f.render({onAnnotate:()=>gate.promise});let pending;await act(async()=>{pending=f.current.annotate();});if(context==='owner')await f.render({recoveryKey:'different-workspace:user'});if(context==='source')await f.render({state:{...f.props.state,chrom:'other',sequenceRevision:{id:'two'}}});if(context==='range')await f.render({range:{start:0,end:1}});if(context==='strand')await f.render({strand:'-'});if(context==='readonly')await f.render({readOnly:true});await act(async()=>{if(rejected)gate.reject(Error('Old annotation failed'));else gate.resolve();await annotationCompletion(pending);});assert.equal(f.current.label,'Original',context);assert.deepEqual(f.errors,[],context);}finally{gate.resolve();await f.close();}}
});

test('mounted inline current annotation failure is visible while a newer label suppresses stale error',{timeout:60000},async()=>{
 for(const changed of [false,true]){const f=await fixture(),gate=deferred();try{await f.change('Original');await f.render({onAnnotate:()=>gate.promise});let pending;await act(async()=>{pending=f.current.annotate();});if(changed)await f.change('New draft');await act(async()=>{gate.reject(Error('Annotation save failed'));await annotationCompletion(pending);});assert.deepEqual(f.errors,changed?[]:['Annotation save failed']);assert.equal(f.current.label,changed?'New draft':'Original');}finally{gate.resolve();await f.close();}}
});

test('mounted inline unmount invalidates late annotation errors without publishing to parent',{timeout:60000},async()=>{
 const f=await fixture(),gate=deferred();try{await f.change('Original');await f.render({onAnnotate:()=>gate.promise});let pending;await act(async()=>{pending=f.current.annotate();});await f.close();gate.reject(Error('Old unmounted save failed'));await annotationCompletion(pending);assert.deepEqual(f.errors,[]);}finally{gate.resolve();await f.close();}
});

test('mounted inline retained callback cannot adopt same-turn input intent before rerender',{timeout:60000},async()=>{
 const f=await fixture();try{await f.change('Original');const old=f.current.annotate;await act(async()=>{f.current.changeAnnotationLabel({target:{value:'New draft'}});await old();});assert.equal(f.current.label,'New draft');assert.equal(f.requests[0].label,'Original');}finally{await f.close();}
});
