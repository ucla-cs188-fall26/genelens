import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {prepareReferenceStreamRootReceiver} from '../src/reference-stream-presentation-receiver.js';
import {prepareReferenceStreamOpenControl,updateReferenceStreamOpenControl,retireReferenceStreamOpenControl,createReferenceStreamOpenGate} from '../src/reference-stream-open-control.js';
import {prepareReferenceStreamPresentation,readReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {createReferenceSequenceStore,retainReferenceCoverageBacking,readReferenceSequenceCoverage,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},capacity={readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve={readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi};
const resources={nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
async function fixture(run){const previous=globalThis.fetch,token={},governor=createEvidenceResourceGovernor({capacity,foregroundReserve});let current=true,store,source;const ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken:token,isCurrent:()=>current,capacity,foregroundReserve});
 try{globalThis.fetch=async url=>{const q=new URL(url,'http://fixture');return new Response(JSON.stringify({genome:'hg38',chrom:q.searchParams.get('chrom'),start:Number(q.searchParams.get('start')),end:Number(q.searchParams.get('end')),sequence:'ACGT'.repeat(4),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});};
 store=createReferenceSequenceStore({actorId:'actor',sessionToken:token,isCurrent:()=>current,resources:{ledger,...resources},request:fetchReferenceRegion});const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'viewport',generation:{},purpose:'visible-sequence'};source=store.acquire(query);await source.ready;await run({store,source,query,governor,ledger,retire(){current=false;store.dispose();ledger.dispose();governor.dispose();}});
 }finally{source?.release();store?.dispose();ledger.dispose();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}}


async function sourceControl(f){const root=await prepareReferenceStreamPresentation(f.source.coverage()),receiver=await prepareReferenceStreamRootReceiver(root),cell=await receiver.prepareRoot(root);return {root,receiver,cell};}
function handlers(extra={}){const effects={loads:[],clear:0,receiptClear:0,stop:0,errors:[]},auth={};return {effects,value:{statusIdentity:{current:{userId:'actor'}},workRef:{current:{id:'workspace'}},authIdentity:{current:auth},loadGeneration:{current:1},stopFollowing(){effects.stop++;},loadRegion(...args){effects.loads.push(args);},setStream(value){assert.equal(value,null);effects.clear++;},publishStreamReceipt(value){assert.equal(value,null);effects.receiptClear++;},fail(message){effects.errors.push(message);},...extra}};}
test('genuine P Open control and retired child gate use exact original header without routing stale A to B',()=>fixture(async f=>{
 let source,a,b,gate;try{
  source=await sourceControl(f);await assert.rejects(prepareReferenceStreamOpenControl({cell:{},receiver:source.receiver}),{name:'AbortError'});
  a=await prepareReferenceStreamOpenControl(source);const first=handlers();updateReferenceStreamOpenControl(a,{enabled:true,span:25,handlers:first.value});gate=createReferenceStreamOpenGate(a);
  assert.deepEqual(Object.keys(a),['invoke']);assert.equal(await gate.invoke(),true);assert.deepEqual(first.effects.loads,[['hg38','chr1',0,16,25]]);assert.equal(first.effects.clear,1);assert.equal(first.effects.receiptClear,1);
  gate.retire();assert.equal(gate.invoke(),false);retireReferenceStreamOpenControl(a);a=null;
  b=await prepareReferenceStreamOpenControl(source);const second=handlers();updateReferenceStreamOpenControl(b,{enabled:true,span:11,handlers:second.value});assert.equal(gate.invoke(),false);assert.deepEqual(second.effects.loads,[]);assert.equal(await b.invoke(),true);
  updateReferenceStreamOpenControl(b,{enabled:false,span:11,handlers:second.value});assert.equal(b.invoke(),false,'history/navigation disabled context cannot issue');assert.equal(second.effects.loads.length,1);
 }finally{gate?.retire();retireReferenceStreamOpenControl(a);retireReferenceStreamOpenControl(b);source?.receiver.close();source?.receiver.acknowledgeAppUnmount();source?.root.abandon();}
}));
test('active Open invocation keeps its admitted P loan through retirement until actual local aliases clear',()=>fixture(async f=>{
 let source,control,resolve;const pending=new Promise(done=>resolve=done);
 try{
  source=await sourceControl(f);control=await prepareReferenceStreamOpenControl(source);const state=handlers({loadRegion:()=>pending});updateReferenceStreamOpenControl(control,{enabled:true,span:16,handlers:state.value});
  const invocation=control.invoke();assert.ok(invocation instanceof Promise);assert.equal(control.invoke(),false,'one in-flight command per port');
  retireReferenceStreamOpenControl(control);assert.equal(control.invoke(),false);source.receiver.close();source.receiver.acknowledgeAppUnmount();f.source.release();f.retire();
  state.value.statusIdentity.current={userId:'other'};state.value.workRef.current={id:'other'};state.value.authIdentity.current={};state.value.loadGeneration.current++;
  assert.ok(f.governor.diagnostics().used.retainedBytes>0,'in-flight original headers and callback borrow remain funded after source retirement');
  resolve();await invocation;assert.deepEqual(state.effects.errors,[]);assert.equal(state.effects.clear,0);assert.equal(state.effects.receiptClear,0);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{resolve();retireReferenceStreamOpenControl(control);source?.receiver.close();source?.receiver.acknowledgeAppUnmount();source?.root.abandon();}
}));
test('current delegated load failure remains visible while stale auth completion cannot announce an error',()=>fixture(async f=>{
 let source,control;try{
  source=await sourceControl(f);control=await prepareReferenceStreamOpenControl(source);const current=handlers({loadRegion:async()=>{throw Error('delegated load failure');}});updateReferenceStreamOpenControl(control,{enabled:true,span:16,handlers:current.value});assert.equal(await control.invoke(),false);assert.deepEqual(current.effects.errors,['delegated load failure']);
  const stale=handlers();stale.value.loadRegion=async()=>{stale.value.authIdentity.current={};throw Error('obsolete failure');};updateReferenceStreamOpenControl(control,{enabled:true,span:16,handlers:stale.value});assert.equal(await control.invoke(),false);assert.deepEqual(stale.effects.errors,[]);
 }finally{retireReferenceStreamOpenControl(control);source?.receiver.close();source?.receiver.acknowledgeAppUnmount();source?.root.abandon();}
}));

test('actual Note child clears its forwarding gate on detach while producer and future B remain independent',()=>fixture(async f=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {transformSync}=createRequire(import.meta.url)('esbuild'),url=new URL('../src/ReferenceStreamNote.jsx',import.meta.url);
 let code=transformSync(await readFile(url,'utf8'),{loader:'jsx',jsxFactory:'__h',format:'esm'}).code;
 code=code.replace(/from (["'])([^"']+)\1/g,(_all,quote,spec)=>'from '+quote+(spec.startsWith('.')?new URL(spec,url).href:import.meta.resolve(spec))+quote);
 const host=`import React from ${JSON.stringify(import.meta.resolve('react'))};export const buttons=[];function __h(type,props,...children){if(typeof type!=='string')return React.createElement(type,props,...children);const dom={...props,children};if(type==='button')buttons.push(dom);return React.createElement('group',{name:type,userData:{dom}},...children.filter(value=>React.isValidElement(value)));}`;
 const module=await import('data:text/javascript;base64,'+Buffer.from(host+code).toString('base64'));extend({Group});
 const canvas={width:20,height:20},mounted=createRoot(canvas);let source,a,b;
 try{
  await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  source=await sourceControl(f);a=await prepareReferenceStreamOpenControl(source);const first=handlers();updateReferenceStreamOpenControl(a,{enabled:true,span:16,handlers:first.value});
  const render=async(control,visible=true)=>{await act(async()=>mounted.render(React.createElement(module.default,{visible,disabled:false,control})));};
  await render(a);const old=module.buttons.filter(row=>!row.disabled&&typeof row.onClick==='function').at(-1);assert.ok(old);assert.equal(await old.onClick(),true);assert.equal(first.effects.loads.length,1);
  await render(a,false);assert.equal(old.onClick(),false,'unmounted Note old DOM callback has no producer pointer');assert.equal(await a.invoke(),true,'other subscriber remains active');
  b=await prepareReferenceStreamOpenControl(source);const second=handlers();updateReferenceStreamOpenControl(b,{enabled:true,span:8,handlers:second.value});retireReferenceStreamOpenControl(a);a=null;
  await render(b);const current=module.buttons.filter(row=>!row.disabled&&typeof row.onClick==='function').at(-1);assert.notEqual(current,old);assert.equal(old.onClick(),false);assert.equal(second.effects.loads.length,0);assert.equal(await current.onClick(),true);assert.equal(second.effects.loads.length,1);
  retireReferenceStreamOpenControl(b);b=null;source.receiver.close();source.receiver.acknowledgeAppUnmount();f.source.release();f.retire();assert.deepEqual(f.governor.diagnostics().used,zero,'producer clears P/callback aliases before refund despite retained old/current UI props');assert.equal(current.onClick(),false);assert.equal(old.onClick(),false);
 }finally{await act(async()=>mounted.unmount());retireReferenceStreamOpenControl(a);retireReferenceStreamOpenControl(b);source?.receiver.close();source?.receiver.acknowledgeAppUnmount();source?.root.abandon();globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
}));
