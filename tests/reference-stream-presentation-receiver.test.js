import {prepareReferenceViewportRepublisher} from '../src/reference-republication-control.js';
import {prepareReferenceStreamPresentation,readReferenceStreamPresentationRoot,readReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import React,{act,useState,useLayoutEffect,useRef,Suspense,startTransition} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {prepareReferenceStreamReceiver,prepareReferenceStreamRootReceiver,isReferenceStreamPublication,abandonReferenceStreamPublication} from '../src/reference-stream-presentation-receiver.js';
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

extend({Group});
test('metadata-only Main port releases the P pool after actual body ACK while keeping header bookkeeping paid',()=>fixture(async f=>{
 let a,b,receiver,frame,raw,header;
 try{
  a=await prepareReferenceStreamPresentation(f.source.coverage());receiver=await prepareReferenceStreamRootReceiver(a);const first=await receiver.prepareMetadataRoot(a);
  header=receiver.readMetadata(first);assert.equal(header.genome,'hg38');assert.equal(header.chrom,'chr1');assert.equal(header.sequence,undefined);assert.equal(header.referenceCoverage,undefined);assert.equal(receiver.readApp(first),null);assert.equal(JSON.stringify(header).includes('ACGT'),false);
  assert.equal(Object.isFrozen(header),true);assert.equal(readReferenceStreamPresentation(header),null);assert.equal(readReferenceSequenceCoverage(header,{genome:'hg38',chrom:'chr1',actorId:'actor'}),null);
  frame=receiver.captureFrame(first,Symbol('actual first Scene'));raw=frame.value;assert.equal(raw.sequence,'ACGT'.repeat(4));
  b=await prepareReferenceStreamPresentation(f.source.coverage());await receiver.prepareMetadataRoot(b);receiver.close();f.source.release();f.retire();
  assert.equal(raw.sequence,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>=resources.storeReservation.retainedBytes);
  raw=null;frame.release();frame=null;
  assert.equal(f.store.stats().reservedSnapshotBytes,0,'header-only ancestor no longer holds a full source snapshot');
  assert.ok(f.governor.diagnostics().used.retainedBytes>0,'actual header alias still has its metadata pin');assert.ok(f.governor.diagnostics().used.retainedBytes<resources.storeReservation.retainedBytes,'full pool was released after actual raw body ACK');
  header=null;assert.equal(receiver.acknowledgeAppReplacement(first),true);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{raw=null;header=null;frame?.release();a?.abandon();b?.abandon();receiver?.close();receiver?.acknowledgeAppUnmount();}
}));
test('current receipt exposes only the exact consumed constructor root and independent child holds survive old App cleanup',()=>fixture(async f=>{
 let a,b,receiver,child,raw;
 try{
  a=await prepareReferenceStreamPresentation(f.source.coverage());receiver=await prepareReferenceStreamRootReceiver(a);const first=await receiver.prepareRoot(a);
  assert.equal(a.value,null,'producer root completed publication before Main reads its identity');assert.equal(receiver.readRoot(first),a);assert.equal(receiver.readRoot({...first}),null);assert.equal(readReferenceStreamPresentationRoot({...a}),null);
  child=await readReferenceStreamPresentationRoot(receiver.readRoot(first)).prepareCapture('child',Symbol('actual Automatic input'));raw=child.value;
  b=await prepareReferenceStreamPresentation(f.source.coverage());const next=await receiver.prepareRoot(b);
  assert.equal(receiver.readRoot(first),null,'old intent cannot retrieve a new or stale root');assert.equal(receiver.readRoot(next),b);assert.equal(raw.sequence,'ACGT'.repeat(4));assert.equal(child.isCurrent(),true);
  receiver.close();receiver.acknowledgeAppUnmount();assert.equal(receiver.readRoot(next),null);assert.equal(b.isCurrent(),false,'cleared App/root identity does not preserve the unused B body');
  f.source.release();f.retire();assert.equal(raw.sequence,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  raw=null;child.release();child=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{raw=null;child?.release();a?.abandon();b?.abandon();receiver?.close();receiver?.acknowledgeAppUnmount();}
}));
async function canvasRoot(){const canvas={width:20,height:20};const root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});return root;}
test('actual opaque App queue plus separately mounted Canvas keep retired P until each raw consumer ACK',()=>fixture(async f=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let receiver,appRoot,sceneRoot,dispatch,appGroup,sceneGroup,frameA,frameB,frameC,unblock;let blocked=true;const suspended=new Promise(resolve=>unblock=resolve);
 function AppConsumer({initial}){const [cell,setCell]=useState(initial),ref=useRef();dispatch=setCell;if(blocked&&cell!==initial)throw suspended;useLayoutEffect(()=>{receiver.commit(cell);appGroup=ref.current;appGroup.userData.region=receiver.read(cell);return()=>{appGroup.userData.region=null;receiver.acknowledgeAppReplacement(cell);};},[cell]);return React.createElement('group',{ref});}
 function CanvasConsumer({frame}){const ref=useRef();useLayoutEffect(()=>{sceneGroup=ref.current;sceneGroup.userData.region=frame.value;return()=>{sceneGroup.userData.region=null;frame.release();};},[frame]);return React.createElement('group',{ref});}
 try{
  receiver=await prepareReferenceStreamReceiver(f.source.coverage());const a=await receiver.prepare(f.source.coverage());frameA=receiver.captureFrame(a,Symbol('Canvas A'));assert.ok(frameA);
  appRoot=await canvasRoot();sceneRoot=await canvasRoot();await act(async()=>{appRoot.render(React.createElement(Suspense,{fallback:null},React.createElement(AppConsumer,{initial:a})));sceneRoot.render(React.createElement(CanvasConsumer,{frame:frameA}));});
  let rawA=sceneGroup.userData.region;assert.equal(appGroup.userData.region,rawA);
  const b=await receiver.prepare(f.source.coverage());frameB=receiver.captureFrame(b,Symbol('never-mounted B'));await act(async()=>startTransition(()=>dispatch(receiver.queue.action(b))));assert.equal(appGroup.userData.region,rawA,'suspended B preserves actual App A');
  const c=await receiver.prepare(f.source.coverage());frameC=receiver.captureFrame(c,Symbol('C'));blocked=false;unblock();await act(async()=>dispatch(receiver.queue.action(c)));assert.notEqual(appGroup.userData.region,rawA);assert.equal(sceneGroup.userData.region,rawA,'independent Canvas still holds A');frameB.release();frameB=null;
  receiver.close();f.source.release();f.retire();assert.equal(receiver.read(c),null);assert.equal(sceneGroup.userData.region.sequence,'ACGT'.repeat(4));
  rawA=null;await act(async()=>sceneRoot.unmount());sceneRoot=null;frameA=null;frameC.release();frameC=null;
  assert.equal(appGroup.userData.region.sequence,'ACGT'.repeat(4));assert.ok(f.governor.diagnostics().used.retainedBytes>=resources.storeReservation.retainedBytes,'closing queue/disposing Canvas cannot refund actual old App raw region');
  await act(async()=>appRoot.unmount());appRoot=null;assert.equal(appGroup.userData.region,null);assert.equal(receiver.acknowledgeAppUnmount(),true);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{blocked=false;unblock();if(sceneRoot)await act(async()=>sceneRoot.unmount());if(appRoot)await act(async()=>appRoot.unmount());frameA?.release();frameB?.release();frameC?.release();receiver?.close();receiver?.acknowledgeAppUnmount();globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}));
test('never-mounted opaque cells clear without borrowing another actor/store or releasing future port',()=>fixture(async f=>{
 let receiver;try{receiver=await prepareReferenceStreamReceiver(f.source.coverage());await assert.rejects(prepareReferenceStreamReceiver(f.source.coverage()),/already exists/);const a=await receiver.prepare(f.source.coverage()),b=await receiver.prepare(f.source.coverage());assert.equal(receiver.read(a),null);assert.equal(receiver.commit(a),false);assert.equal(receiver.acknowledgeAppUnmount(),false);await assert.rejects(receiver.prepare({...f.source.coverage()}),/retired/);assert.ok(receiver.queue.isLatest(b));receiver.close();assert.equal(receiver.acknowledgeAppUnmount(),true);f.source.release();f.retire();assert.deepEqual(f.governor.diagnostics().used,zero);}finally{receiver?.close();receiver?.acknowledgeAppUnmount();}
}));
test('latest pending preparation abort settles under blocked capacity without losing physical source or future receiver',()=>fixture(async f=>{
 let receiver,next,cell,blocker;try{
  receiver=await prepareReferenceStreamReceiver(f.source.coverage());const before=f.governor.diagnostics().used.retainedBytes,snapshotBefore=f.store.stats().reservedSnapshotBytes,{capacity,used}=f.ledger.diagnostics();blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;
  const pending=receiver.prepare(f.source.coverage()),rejected=assert.rejects(pending,{name:'AbortError'});await new Promise(setImmediate);assert.equal(f.store.stats().reservedSnapshotBytes,snapshotBefore+64);receiver.cancelPending();await rejected;assert.equal(f.store.stats().reservedSnapshotBytes,snapshotBefore);assert.equal(f.governor.diagnostics().used.retainedBytes,before);
  blocker.release();blocker.finish();blocker=null;cell=await receiver.prepare(f.source.coverage());assert.ok(receiver.queue.isLatest(cell));receiver.close();receiver.acknowledgeAppUnmount();next=await prepareReferenceStreamReceiver(f.source.coverage());receiver.close();receiver.acknowledgeAppUnmount();const future=await next.prepare(f.source.coverage());assert.ok(next.queue.isLatest(future));next.close();next.acknowledgeAppUnmount();f.source.release();f.retire();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{blocker?.release();blocker?.finish();receiver?.close();receiver?.acknowledgeAppUnmount();next?.close();next?.acknowledgeAppUnmount();}
}));

test('old App commit cannot clear a future published reference frame or its independent physical hold',()=>fixture(async f=>{
 let receiver,frameA,frameB;
 try{
  receiver=await prepareReferenceStreamReceiver(f.source.coverage());
  const a=await receiver.prepare(f.source.coverage());frameA=receiver.captureFrame(a,Symbol('A'));
  assert.equal(receiver.commit(a),true);const rawA=receiver.read(a);assert.ok(rawA);
  const b=await receiver.prepare(f.source.coverage());frameB=receiver.captureFrame(b,Symbol('future B'));
  const rawB=frameB.value;assert.ok(rawB);assert.notEqual(rawB,rawA);
  assert.equal(receiver.commit(a),false,'old layout cannot acknowledge a later published cell');
  assert.equal(receiver.queue.isLatest(b),true);assert.equal(frameB.value,rawB);
  assert.equal(receiver.commit(b),true);assert.equal(receiver.read(b),rawB);
  receiver.close();f.source.release();f.retire();
  frameA.release();frameA=null;receiver.acknowledgeAppUnmount();
  assert.ok(f.governor.diagnostics().used.retainedBytes>0,'future B physical frame survives old A and all App cleanup');
  frameB.release();frameB=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{frameA?.release();frameB?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}
}));

test('exact old App replacement ACK releases only its exposed port while future and Canvas hold remain',()=>fixture(async f=>{
 let receiver,frameA,frameB;
 try{
  receiver=await prepareReferenceStreamReceiver(f.source.coverage());
  const a=await receiver.prepare(f.source.coverage());frameA=receiver.captureFrame(a,Symbol('App replacement old Canvas'));
  receiver.commit(a);assert.ok(receiver.read(a));
  assert.equal(receiver.acknowledgeAppReplacement(a),false,'current App alias cannot be treated as replaced');
  const b=await receiver.prepare(f.source.coverage());frameB=receiver.captureFrame(b,Symbol('future Canvas'));
  receiver.commit(b);assert.ok(receiver.read(b));
  assert.equal(receiver.acknowledgeAppReplacement(a),true);assert.equal(receiver.acknowledgeAppReplacement(a),false);assert.equal(receiver.read(a),null);
  assert.equal(receiver.acknowledgeAppReplacement(b),false);assert.ok(receiver.read(b));
  receiver.close();f.source.release();f.retire();receiver.acknowledgeAppUnmount();
  frameB.release();frameB=null;assert.ok(f.governor.diagnostics().used.retainedBytes>0,'actual old Canvas still holds independently of replaced App');
  frameA.release();frameA=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{frameA?.release();frameB?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}
}));



test('exact prepared-root intake rejects clones/duplicate intake and obsolete cleanup cannot discard future receipt',()=>fixture(async f=>{
 let receiver,a,b;
 try{
  a=await prepareReferenceStreamPresentation(f.source.coverage());assert.equal(readReferenceStreamPresentationRoot({...a}),null);
  await assert.rejects(prepareReferenceStreamRootReceiver({...a}),{name:'AbortError'});assert.ok(a.value);
  receiver=await prepareReferenceStreamRootReceiver(a);const ca=await receiver.prepareRoot(a);assert.equal(isReferenceStreamPublication(ca,a),true);
  await assert.rejects(receiver.prepareRoot(a),{name:'AbortError'});assert.equal(isReferenceStreamPublication(ca,a),true,'duplicate consumed root cannot retire accepted A');
  b=await prepareReferenceStreamPresentation(f.source.coverage());const cb=await receiver.prepareRoot(b);
  assert.equal(abandonReferenceStreamPublication(cb,a),false);assert.equal(isReferenceStreamPublication(cb,b),true);
  abandonReferenceStreamPublication(ca,a);assert.equal(isReferenceStreamPublication(cb,b),true);
  receiver.close();receiver.acknowledgeAppUnmount();f.source.release();f.retire();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{receiver?.close();receiver?.acknowledgeAppUnmount();a?.abandon();b?.abandon();}
}));

test('prepared root physically survives receiver-control wait and actual source retirement until rejected intake cleanup',()=>fixture(async f=>{
 let root,blocker;
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());
  const {capacity,used}=f.ledger.diagnostics();blocker=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:{...zero,transientBytes:capacity.transientBytes-used.transientBytes}});await blocker.ready;
  const pending=prepareReferenceStreamRootReceiver(root),rejected=assert.rejects(pending,{name:'AbortError'});
  await new Promise(setImmediate);assert.ok(root.value);f.source.release();f.retire();
  await rejected;assert.equal(root.value,null);blocker.release();blocker.finish();blocker=null;
  assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{blocker?.release();blocker?.finish();root?.abandon();}
}));


test('producer completion identity cannot clear a future same-query demand',()=>fixture(async f=>{
 let root,control;const identity={},contextRef={current:{identity,isCurrent:()=>true}},storeRef={current:{store:f.store}},dispatch=()=>{},rebuildStore=()=>{},onIdle=()=>{};
 try{
  root=await prepareReferenceStreamPresentation(f.source.coverage());control=await prepareReferenceViewportRepublisher(root,{identity,contextRef,storeRef,dispatch,rebuildStore,onIdle});
  assert.equal(control.request(),true);const first=control.pending();assert.ok(first&&Object.isFrozen(first));assert.equal(control.request(),false);
  assert.equal(control.settle({...first}),false);assert.equal(control.request(),false,'copied completion identity has no authority');
  assert.equal(control.settle(first),true);assert.equal(control.request(),true);const future=control.pending();assert.notEqual(future,first);
  assert.equal(control.settle(first),false);assert.equal(control.request(),false,'late old completion cannot admit a duplicate future demand');
  assert.equal(control.settle(future),true);f.retire();assert.equal(control.request(),false);assert.equal(control.pending(),null);
 }finally{control?.retire();root?.abandon();}
}));


test('old header field ACK does not refund receiver control or either actual Canvas body early',()=>fixture(async f=>{
 let a,b,receiver,firstFrame,secondFrame,rawA,rawB;let released=0;const notice=()=>released++;
 try{
  a=await prepareReferenceStreamPresentation(f.source.coverage());receiver=await prepareReferenceStreamRootReceiver(a);assert.equal(receiver.onReleased(notice),true);
  const first=await receiver.prepareMetadataRoot(a);receiver.commit(first);const headerA=receiver.readMetadata(first);firstFrame=await receiver.prepareFrame(first,Symbol('old actual Canvas'));rawA=firstFrame.value;
  b=await prepareReferenceStreamPresentation(f.source.coverage());const next=await receiver.prepareMetadataRoot(b);receiver.commit(next);const headerB=receiver.readMetadata(next);secondFrame=await receiver.prepareFrame(next,Symbol('new actual Canvas'));rawB=secondFrame.value;
  assert.equal(receiver.acknowledgeAppReplacement(first),true);assert.equal(headerA.genome,undefined);assert.equal(headerB.genome,'hg38');assert.equal(receiver.metadataPortCount(),1);assert.equal(rawA.sequence,'ACGT'.repeat(4));
  receiver.close();receiver.acknowledgeAppUnmount();f.retire();assert.equal(released,0,'private receiver callback/maps remain paid while either Canvas loan exists');
  rawA=null;firstFrame.release();firstFrame=null;assert.equal(released,0);assert.equal(rawB.sequence,'ACGT'.repeat(4));
  rawB=null;secondFrame.release();secondFrame=null;assert.equal(released,1);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{rawA=null;rawB=null;firstFrame?.release();secondFrame?.release();receiver?.close();receiver?.acknowledgeAppUnmount();a?.abandon();b?.abandon();}
}));
