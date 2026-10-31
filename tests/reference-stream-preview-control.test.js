import {referenceViewportRegion} from '../shared/reference-viewport-region.js';
import {prepareReferenceStreamPresentation,readReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {createReferenceSequenceStore,retainReferenceCoverageBacking,readReferenceSequenceCoverage,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import React,{act} from 'react';
import {createRoot,extend,reconciler,_roots,context} from '@react-three/fiber';
import {prepareReferenceStreamRootReceiver} from '../src/reference-stream-presentation-receiver.js';
import {prepareReferenceStreamPreviewControl} from '../src/reference-stream-preview-control.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},capacity={readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve={readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi};
const resources={nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
async function fixture(run){const previous=globalThis.fetch,token={},governor=createEvidenceResourceGovernor({capacity,foregroundReserve});let current=true,store,source;const ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken:token,isCurrent:()=>current,capacity,foregroundReserve});
 try{globalThis.fetch=async url=>{const q=new URL(url,'http://fixture');return new Response(JSON.stringify({genome:'hg38',chrom:q.searchParams.get('chrom'),start:Number(q.searchParams.get('start')),end:Number(q.searchParams.get('end')),sequence:'ACGT'.repeat(4),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});};
 store=createReferenceSequenceStore({actorId:'actor',sessionToken:token,isCurrent:()=>current,resources:{ledger,...resources},request:fetchReferenceRegion});const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'viewport',generation:{},purpose:'visible-sequence'};source=store.acquire(query);await source.ready;await run({store,source,query,governor,ledger,retire(){current=false;store.dispose();ledger.dispose();governor.dispose();}});
 }finally{source?.release();store?.dispose();ledger.dispose();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}}

test('actual preview prepays original excerpt and DOM copies; late A cleanup cannot erase B',()=>fixture(async f=>{
 const root=await prepareReferenceStreamPresentation(f.source.coverage()),receiver=await prepareReferenceStreamRootReceiver(root);
 let a,b,clearA,clearB;
 try{
  const cell=await receiver.prepareRoot(root),source={cell,receiver},before={...f.governor.diagnostics().used};
  a=await prepareReferenceStreamPreviewControl(source,{center:8,span:16,strand:'+'});
  const expected=estimateEvidenceEnvelope({intentUnits:2*('hg38'.length+'chr1'.length)+2048,aliasCount:160}).retainedCost;
  const after=f.governor.diagnostics().used;for(const key of Object.keys(zero))assert.equal(after[key]-before[key],expected[key]);
  const label={textContent:''},input={value:''};clearA=a.attach(label,input);
  assert.equal(input.value,'ACGT'.repeat(4));assert.equal(label.textContent,'hg38 chr1:1–16 · + strand · Read-only');
  b=await prepareReferenceStreamPreviewControl(source,{center:8,span:4,strand:'-'});clearB=b.attach(label,input);
  assert.equal(input.value,'GTAC');clearA();clearA=null;assert.equal(input.value,'GTAC');assert.match(label.textContent,/7–10 · - strand/);
  clearB();clearB=null;assert.equal(input.value,'');assert.equal(label.textContent,'');
 }finally{clearA?.();clearB?.();a?.release();b?.release();root.abandon();receiver.close();receiver.acknowledgeAppUnmount();}
}));

test('failed real text clear holds the source debit through retirement until successful explicit cleanup',()=>fixture(async f=>{
 const root=await prepareReferenceStreamPresentation(f.source.coverage()),receiver=await prepareReferenceStreamRootReceiver(root);
 let control,cleanup,failClear=false,text='';
 try{
  const cell=await receiver.prepareRoot(root);control=await prepareReferenceStreamPreviewControl({cell,receiver},{center:8,span:16});
  const input={get value(){return text;},set value(value){if(failClear&&value==='')throw Error('DOM clear failed');text=value;}},label={textContent:''};
  cleanup=control.attach(label,input);failClear=true;root.release();receiver.close();receiver.acknowledgeAppUnmount();f.source.release();f.retire();
  assert.equal(text,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.equal(control.release(),false);
  failClear=false;assert.equal(control.release(),true);assert.equal(text,'');assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{failClear=false;cleanup?.();control?.release();root.abandon();receiver.close();receiver.acknowledgeAppUnmount();}
}));

test('P-only retirement cancels a preview waiting on its actual governed grant before the blocker is released',()=>fixture(async f=>{
 const root=await prepareReferenceStreamPresentation(f.source.coverage()),receiver=await prepareReferenceStreamRootReceiver(root);
 let blocker,pending,outcome='pending',returned;
 try{
  const cell=await receiver.prepareRoot(root),diagnostic=f.ledger.diagnostics();
  blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:diagnostic.capacity.transientBytes-diagnostic.used.transientBytes}});await blocker.ready;
  pending=prepareReferenceStreamPreviewControl({cell,receiver},{center:8,span:16}).then(value=>{returned=value;outcome='resolved';},error=>{assert.equal(error.name,'AbortError');outcome='rejected';});
  await new Promise(setImmediate);assert.equal(outcome,'pending');
  root.release();await new Promise(setImmediate);
  assert.equal(outcome,'rejected','actual P-only cancellation must settle while resource blocker remains held');
 }finally{blocker?.release();blocker?.finish();await pending;returned?.release();root.abandon();receiver.close();receiver.acknowledgeAppUnmount();}
}));

test('actual StrictMode preview child survives effect replay and clears text on replacement/unmount',()=>fixture(async f=>{
 const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const path=new URL('../src/ReferenceStreamPreview.jsx',import.meta.url),{transformSync}=createRequire(import.meta.url)('esbuild');
 let code=transformSync(await readFile(path,'utf8'),{loader:'jsx',jsxFactory:'__h',format:'esm'}).code;
 code=code.replace(/from (["'])([^"']+)\1/g,(_whole,quote,spec)=>'from '+quote+import.meta.resolve(spec)+quote);
 // Only DOM intrinsics are adapted. The original component, refs and layout
 // effect execute in real React/R3F; this is not native DOM/paint acceptance.
 const host=`export const nodes=[];export let setups=0,cleanups=0;function Host({tag,forwardedRef}){const node=React.useMemo(()=>({tag,textContent:'',value:''}),[]);React.useLayoutEffect(()=>{setups++;if(forwardedRef)forwardedRef.current=node;nodes.push(node);return()=>{cleanups++;if(forwardedRef)forwardedRef.current=null;};},[forwardedRef,node]);return React.createElement('group');}function __h(type,props,...children){return typeof type==='string'?React.createElement(Host,{tag:type,forwardedRef:props?.ref}):React.createElement(type,props,...children);}`;
 const module=await import('data:text/javascript;base64,'+Buffer.from(code+host).toString('base64'));extend({Group});
 const canvas={width:20,height:20},mounted=createRoot(canvas),root=await prepareReferenceStreamPresentation(f.source.coverage()),receiver=await prepareReferenceStreamRootReceiver(root);
 let a,b,strictFiber;
 try{
  await mounted.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const store=_roots.get(canvas).store,report=error=>{throw error;};
  // R3F's ordinary public root is not strict at the root level. Create an
  // actual strict React container using its original host reconciler; do not
  // simulate cleanup or infer effect replay from repeated render alone.
  strictFiber=reconciler.createContainer(store,1,null,true,null,'',report,report,report,null);
  const cell=await receiver.prepareRoot(root),source={cell,receiver};
  a=await prepareReferenceStreamPreviewControl(source,{center:8,span:16});
  const render=control=>act(async()=>reconciler.updateContainer(React.createElement(context.Provider,{value:store},React.createElement(module.default,{control,unavailable:'Reference sequence is loading or unavailable at this locus.'})),strictFiber,null,()=>{}));
  await render(a);assert.ok(module.setups>=4&&module.cleanups>=2,'actual strict root layout setup-cleanup-setup occurred');const oldInput=module.nodes.find(node=>node.tag==='textarea'),oldLabel=module.nodes.find(node=>node.tag==='label');assert.equal(oldInput.value,'ACGT'.repeat(4));
  b=await prepareReferenceStreamPreviewControl(source,{center:8,span:4,strand:'-'});await render(b);assert.equal(oldInput.value,'GTAC');a.release();assert.equal(oldInput.value,'GTAC');
  await render(null);assert.equal(oldInput.value,'');assert.equal(oldLabel.textContent,'');assert.equal(a.isCurrent(),false);assert.equal(b.isCurrent(),true,'producer still owns admitted text after DOM attachment cleanup');b.release();assert.equal(b.isCurrent(),false);
  await render(a);assert.equal(oldInput.value,'','old opaque control cannot revive a released child loan');
 }finally{if(strictFiber)await act(async()=>reconciler.updateContainer(null,strictFiber,null,()=>{}));await act(async()=>mounted.unmount());a?.release();b?.release();root.abandon();receiver.close();receiver.acknowledgeAppUnmount();globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
}));

