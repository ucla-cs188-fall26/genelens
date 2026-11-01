import {useReferenceStreamPublication} from '../src/use-reference-stream-publication.js';
import {actualReferenceMolecularCaller} from './helpers/reference-molecular-caller.js';
import {initialState} from '../shared/model.js';
import {useReferenceMolecularControl} from '../src/use-reference-molecular-control.js';
import {prepareReferenceMolecularControl} from '../src/reference-molecular-control.js';
import {createSequenceBaseLookup} from '../shared/sequence-navigation.js';
import {prepareReferenceStreamRootReceiver} from '../src/reference-stream-presentation-receiver.js';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,reconciler,_roots,context} from '@react-three/fiber';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
// Test-only observation of the actual original constructor return. No injected
// store/provider and no production hook option: the executed hook is otherwise
// the original module, including its real governed store and provider.
const observedStores=[];let observedReadyPreparations=0;
let observedSource=readFileSync(new URL('../src/use-reference-viewport.js',import.meta.url),'utf8');
observedSource=observedSource.replace('createReferenceSequenceStore,scopeReferenceSequenceCoverage','createReferenceSequenceStore as originalCreateReferenceSequenceStore,scopeReferenceSequenceCoverage');
let observedPublication=readFileSync(new URL('../src/reference-viewport-publication.js',import.meta.url),'utf8');
observedPublication=observedPublication.replace("import {prepareReferenceStreamPresentation}","import {prepareReferenceStreamPresentation as originalPrepareReferenceStreamPresentation}");
observedPublication=observedPublication.replace("from 'react'",`from '${import.meta.resolve('react')}'`).replace(/from '(\.[^']+)'/g,(_,path)=>`from '${new URL(path,new URL('../src/reference-viewport-publication.js',import.meta.url)).href}'`);
observedPublication+='\nexport function installPreparationObserver(observer){globalPreparationObserver=observer;}let globalPreparationObserver;function prepareReferenceStreamPresentation(coverage,options){globalPreparationObserver?.(coverage.status);return originalPrepareReferenceStreamPresentation(coverage,options); }';
const observedPublicationURL='data:text/javascript;base64,'+Buffer.from(observedPublication).toString('base64');
let observedAcquisition=readFileSync(new URL('../src/reference-viewport-acquisition.js',import.meta.url),'utf8');
observedAcquisition=observedAcquisition.replace("from './reference-viewport-publication.js'",`from '${observedPublicationURL}'`).replace(/from '(\.[^']+)'/g,(_,path)=>`from '${new URL(path,new URL('../src/reference-viewport-acquisition.js',import.meta.url)).href}'`);
const observedAcquisitionURL='data:text/javascript;base64,'+Buffer.from(observedAcquisition).toString('base64');
observedSource=observedSource.replace("from './reference-viewport-acquisition.js'",`from '${observedAcquisitionURL}'`);
observedSource=observedSource.replace("from 'react'",`from '${import.meta.resolve('react')}'`);
observedSource=observedSource.replace(/from '(\.[^']+)'/g,(_,path)=>`from '${new URL(path,new URL('../src/use-reference-viewport.js',import.meta.url)).href}'`);
observedSource+=`\nexport {installPreparationObserver} from '${observedPublicationURL}';`;
observedSource+='\nexport function installStoreObserver(observer){ globalStoreObserver=observer; }\nlet globalStoreObserver;function createReferenceSequenceStore(options){const store=originalCreateReferenceSequenceStore(options);globalStoreObserver?.(store);return store;}';
const observedHook=await import('data:text/javascript;base64,'+Buffer.from(observedSource).toString('base64'));
observedHook.installStoreObserver(store=>observedStores.push(store));observedHook.installPreparationObserver(status=>{if(status==="ready")observedReadyPreparations++;});
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const policy=Object.freeze({capacity:Object.freeze({readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi}),foregroundReserve:Object.freeze({readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi}),nativeReservation:Object.freeze({readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi}),storeReservation:Object.freeze({...zero,retainedBytes:32*Mi,rowSlots:8192}),priorityByPurpose:Object.freeze({'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'}),serverClassByPurpose:Object.freeze({'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'})});
async function fixture(run,options={}){
 const original={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,hadAct:Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const governor=createEvidenceResourceGovernor({capacity:options.capacity??policy.capacity,foregroundReserve:options.foregroundReserve??policy.foregroundReserve}),ledgers=[],timers=new Map(),requests=[],streams=[],errors=[],loading=[],pending=[];let serial=0,root,props,blocker,strictChild,childStore,publication;
 const makeResources=(actorId,sessionToken)=>{const ledger=createGovernedEvidenceResourceLedger({governor,actorId,sessionToken,isCurrent:()=>props?.actorId===actorId&&props?.sessionToken===sessionToken,capacity:policy.capacity,foregroundReserve:policy.foregroundReserve});ledgers.push(ledger);return Object.freeze({...policy,ledger});};
 const sessionToken={};props={actorId:'actor-A',sessionToken,isCurrent:()=>true,work:{id:'work'},state:{genome:'hg38',chrom:'chr1',start:200000,end:200004,sequence:'ACGT',browsingReference:true},view:{center:50000,span:100000},sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,tileCache:{current:new Map()},evidenceContextOwner:'source-intent',setChromosomeAssembly(){},setChromosomes(){},setMetadataStatus(){},setStream:value=>streams.push(value),setLoadingTiles:value=>loading.push(value),fail:value=>errors.push(value)};
 Object.assign(props,options.presentation??{});
 props.resources=options.pending?options.pendingValue:makeResources(props.actorId,sessionToken);
 if(options.block&&props.resources)blocker=props.resources.ledger.request({key:'owned-reader-blocker',subscriber:{},priority:'foreground',reservation:{...zero,readers:3}});
 const flush=async()=>{await act(async()=>{for(let i=0;i<100;i++)await Promise.resolve();});};
 function Harness(){publication=options.mainPublication?useReferenceStreamPublication({actorId:props.actorId}):null;(options.observeStore?observedHook.useReferenceViewport:useReferenceViewport)(publication?{...props,prepareStreamPresentation:publication.prepare,publishStreamReceipt:publication.publish}:props);options.observePublication?.(publication);return options.child&&!options.strictChild?React.createElement(options.child):null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement(Harness));if(strictChild)reconciler.updateContainer(React.createElement(context.Provider,{value:childStore},React.createElement(options.child)),strictChild,null,()=>{});});};
 const fire=async()=>{const entry=timers.entries().next().value;assert.ok(entry,'original80ms viewport timer exists');timers.delete(entry[0]);let job;await act(async()=>{job=Promise.resolve(entry[1]());job.catch(()=>{});pending.push(job);for(let i=0;i<60;i++)await Promise.resolve();});return {pending:job};};
 const regionRequests=()=>requests.filter(request=>request.url.pathname==='/api/region');
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(fn,delay,...args)=>{if(delay!==80)return original.setTimeout(fn,delay,...args);const id=++serial;timers.set(id,()=>fn(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||original.clearTimeout(id);
  globalThis.fetch=async(input,fetchOptions={})=>{const url=new URL(input,'http://fixture');if(url.pathname.endsWith('/chromosomes'))return new Response(JSON.stringify([{name:'chr1',size:1000000}]),{headers:{'content-type':'application/json'}});
   assert.equal(url.pathname,'/api/region');assert.ok(fetchOptions.method===undefined||fetchOptions.method==='GET');const request={url,signal:fetchOptions.signal,cancels:0};requests.push(request);
   if(options.failRegion?.())return new Response(JSON.stringify({error:'Reference temporarily unavailable'}),{status:503,headers:{'content-type':'application/json'}});
   const value=()=>{const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return {genome:url.searchParams.get('genome'),chrom:url.searchParams.get('chrom'),start,end,sequence:(options.base??'N').repeat(end-start),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'};};
   if(!options.held)return new Response(JSON.stringify(value()),{headers:{'content-type':'application/json'}});
   const body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancelled=true;request.cancels++;return new Promise(resolve=>request.finishCancel=resolve);}});request.body=body;request.respond=()=>{request.controller.enqueue(new TextEncoder().encode(JSON.stringify(value())));request.controller.close();request.closed=true;};return new Response(body,{headers:{'content-type':'application/json'}});
  };
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});if(options.strictChild){childStore=_roots.get(canvas).store;const report=error=>{throw error;};strictChild=reconciler.createContainer(childStore,1,null,true,null,'',report,report,report,null);}await render({});
  await run({get publication(){return publication;},get store(){return observedStores.at(-1);},get props(){return props;},get latest(){return streams.filter(Boolean).at(-1);},governor,requests:regionRequests,streams,errors,loading,timers,makeResources,render,flush,fire,blocker});
 }finally{
  try{if(strictChild)await act(async()=>reconciler.updateContainer(null,strictChild,null,()=>{}));if(root)await act(async()=>root.unmount());await options.cleanup?.();for(const request of regionRequests()){request.finishCancel?.();if(request.body&&!request.closed&&!request.cancelled){request.controller.close();request.closed=true;}}await act(async()=>{blocker?.release();blocker?.finish();await Promise.allSettled(pending);for(let i=0;i<100;i++)await Promise.resolve();});for(const ledger of ledgers)ledger.dispose();assert.deepEqual(governor.diagnostics().used,zero);governor.dispose();assert.equal(timers.size,0);}
  finally{globalThis.fetch=original.fetch;globalThis.setTimeout=original.setTimeout;globalThis.clearTimeout=original.clearTimeout;if(original.hadAct)globalThis.IS_REACT_ACT_ENVIRONMENT=original.act;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}
 }
}


test('original mounted viewport publishes opaque exact-root receipt and old Canvas physical hold survives actor retirement',async()=>{
 let receiver,frame,raw;const receipts=[];
 await fixture(async f=>{
  await f.fire();await f.flush();assert.equal(receipts.length,1);const cell=receipts[0];
  assert.equal(f.streams.some(value=>value?.sequenceStatus==='ready'),false,'ready DNA is not copied into legacy React state');
  frame=receiver.captureFrame(cell,Symbol('actual outer Canvas'));receiver.commit(cell);raw=receiver.read(cell);
  assert.equal(raw.sequence,'N'.repeat(100000));assert.deepEqual(f.errors,[]);
  await f.render({actorId:'actor-B',sessionToken:{},resources:null});await f.flush();
  assert.equal(receiver.read(cell),null);assert.equal(raw.sequence.length,100000);
  receiver.close();receiver.acknowledgeAppUnmount();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'independent raw Canvas remains held after App cleanup');
  raw=null;frame.release();frame=null;
 },{presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){raw=null;frame?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});

test('original mounted viewport abandons genuine constructor root after rejected intake without legacy ready fallback',async()=>{
 let held;
 await fixture(async f=>{
  await f.fire();await f.flush();assert.ok(held);assert.equal(held.value,null);
  assert.deepEqual(f.errors,['intake declined']);assert.equal(f.loading.at(-1),false,'current intake failure settles loading honestly');assert.equal(f.streams.some(value=>value?.sequenceStatus==='ready'),false);
  assert.equal(f.governor.diagnostics().used.retainedBytes,32*Mi,'unused constructor source and metadata released, original cache remains');
 },{presentation:{prepareStreamPresentation:async root=>{held=root;throw Error('intake declined');},publishStreamReceipt:cell=>{if(cell)assert.fail('rejected intake cannot publish');}}});
});

test('original mounted viewport retains obsolete constructor source until delayed intake returns then abandons it',async()=>{
 let held,resume;const gate=new Promise(resolve=>resume=resolve);
 await fixture(async f=>{
  await f.fire();await f.flush();assert.ok(held?.value);
  await f.render({actorId:'actor-B',sessionToken:{},resources:null});await f.flush();
  assert.equal(held.value,null);assert.ok(f.governor.diagnostics().used.retainedBytes>0,'old physical root survives permission retirement while callback is pending');
  await act(async()=>resume());await f.flush();assert.deepEqual(f.errors,[]);
  assert.deepEqual(f.governor.diagnostics().used,zero,'callback rejection clears exact obsolete source before physical refund');
 },{presentation:{prepareStreamPresentation:async(root,options)=>{held=root;await gate;return prepareReferenceStreamRootReceiver(root,options);},publishStreamReceipt:cell=>{if(cell)assert.fail('obsolete root cannot publish');}},cleanup(){resume();}});
});


test('current metadata can demand a new original viewport root after every body port clears',async()=>{
 let receiver;const receipts=[],roots=[];
 await fixture(async f=>{
  await f.fire();await f.flush();assert.equal(receipts.length,1);
  const first=receipts[0],oldRoot=roots[0];receiver.commit(first);
  const header=receiver.readMetadata(first);assert.equal(header.sequence,undefined);
  assert.equal(receiver.acknowledgeUnusedScene(first),true);await f.flush();
  assert.equal(oldRoot.isCurrent(),false,'body permission does not survive final body ACK');
  assert.equal(receiver.readRoot(first),null,'cold metadata cannot masquerade as a body root');
  assert.equal(receiver.readMetadata(first),header,'current header has its independent producer context');
  const requests=f.requests().length;
  await act(async()=>{assert.equal(receiver.requestBody(first),true);});await f.flush();
  assert.equal(receipts.length,2,'original producer publishes a newly constructed root');
  assert.notEqual(roots[1],oldRoot);assert.equal(oldRoot.isCurrent(),false);
  assert.equal(f.requests().length,requests,'paid live viewport cache serves the new original acquisition');
  const next=receipts[1],loan=await receiver.prepareChild(next,Symbol('late consumer'));
  assert.equal(loan.value.sequence,'N'.repeat(100000));loan.release();
  receiver.commit(next);receiver.acknowledgeAppReplacement(first);
  receiver.acknowledgeUnusedScene(next);
 },{presentation:{prepareStreamPresentation:async(root,options)=>{roots.push(root);receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('disposed original viewport cache is reconstructed by the original provider for a late body consumer',async()=>{
 let receiver;const receipts=[],roots=[];
 await fixture(async f=>{
  await f.fire();await f.flush();const first=receipts[0],old=roots[0];receiver.commit(first);
  assert.ok(receiver.readMetadata(first));receiver.acknowledgeUnusedScene(first);await f.flush();
  assert.equal(old.isCurrent(),false);const store=f.store;store.dispose();await f.flush();
  assert.equal(store.stats().disposed,true);assert.equal(store.stats().reservedSnapshotBytes,0);
  const requests=f.requests().length;
  await act(async()=>{assert.equal(receiver.requestBody(first),true);});await f.flush();
  assert.notEqual(f.store,store,'only a disposed store is reconstructed');
  await f.fire();await f.flush();assert.equal(f.requests().length,requests+1,'fresh DNA comes from the original governed provider');
  assert.equal(receipts.length,2);assert.notEqual(roots[1],old);assert.equal(old.isCurrent(),false);
  const loan=await receiver.prepareChild(receipts[1],Symbol('late fresh consumer'));assert.equal(loan.value.sequence,'N'.repeat(100000));loan.release();
  receiver.commit(receipts[1]);receiver.acknowledgeAppReplacement(first);receiver.acknowledgeUnusedScene(receipts[1]);
 },{observeStore:true,presentation:{prepareStreamPresentation:async(root,options)=>{roots.push(root);if(!receiver||!receiver.acceptsRoot(root)){receiver?.close();receiver?.acknowledgeAppUnmount();receiver=await prepareReferenceStreamRootReceiver(root,options);}return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('late old-body cleanup cannot release the newer original viewport publication',async()=>{
 let receiver,oldLoan,newLoan;const receipts=[];
 await fixture(async f=>{
  await f.fire();await f.flush();const first=receipts[0];receiver.commit(first);receiver.readMetadata(first);
  oldLoan=await receiver.prepareFrame(first,Symbol('old Canvas'));
  await act(async()=>{assert.equal(receiver.requestBody(first),true);});await f.flush();
  assert.equal(receipts.length,2);const second=receipts[1];receiver.commit(second);receiver.readMetadata(second);
  newLoan=await receiver.prepareFrame(second,Symbol('new Canvas'));
  receiver.acknowledgeAppReplacement(first);oldLoan.release();oldLoan=null;await f.flush();
  assert.equal(newLoan.isCurrent(),true,'old producer idle cannot cancel the future source consumer');
  assert.equal(newLoan.value.sequence,'N'.repeat(100000));assert.equal(receipts.length,2);assert.deepEqual(f.errors,[]);
  newLoan.release();newLoan=null;
 },{presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){oldLoan?.release();newLoan?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('actual Canvas molecular control preserves original scalar lookup and independently clears old incarnation',async()=>{
 let receiver,firstControl,secondControl;const receipts=[];
 await fixture(async f=>{
  await f.fire();await f.flush();const cell=receipts[0];receiver.commit(cell);receiver.readMetadata(cell);
  const first=await receiver.prepareFrame(cell,Symbol('first molecular Canvas'));
  firstControl=await prepareReferenceMolecularControl(first,cell,{actorId:'actor-A'});
  const point=firstControl.readBase(1234);assert.equal(point.base,'N');assert.equal(point.isCurrent(),true);
  const second=await receiver.prepareFrame(cell,Symbol('second molecular Canvas'));
  secondControl=await prepareReferenceMolecularControl(second,cell,{actorId:'actor-A'});
  let raw=second.value;let original=createSequenceBaseLookup({genome:'hg38',chrom:'chr1',sequence:'',start:0,browsingReference:true},raw,{actorId:'actor-A'});
  for(const coordinate of [NaN,-1,0,1.8,99999,100000]){
   const expected=original(coordinate),actual=secondControl.readBase(coordinate);
   if(expected.isCurrent){assert.equal(actual.isCurrent(),expected.isCurrent());delete expected.isCurrent;delete actual.isCurrent;}
   assert.deepEqual(actual,expected);
  }
  raw=null;original=null;firstControl.release();firstControl=null;assert.equal(point.isCurrent(),false);
  assert.equal(secondControl.readBase(1234).base,'N');
  await f.render({actorId:'actor-B',sessionToken:{},resources:null});await f.flush();
  assert.equal(secondControl.isCurrent(),false);assert.equal(secondControl.readBase(1234),null);
 },{presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){firstControl?.release();secondControl?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('actual molecular child unmount and fresh incarnation use separate admitted controls',async()=>{
 let receiver,record,mounted=true;const receipts=[];
 function Child(){if(!mounted)return null;return React.createElement(Surface);}
 function Surface(){record=useReferenceMolecularControl({receiver,cell:receipts.at(-1),actorId:'actor-A',enabled:!!receiver});return null;}
 await fixture(async f=>{
  await f.fire();await f.flush();await f.render({});await f.flush();
  const old=record.control,point=old.readBase(33);assert.equal(point.base,'N');
  mounted=false;await f.render({});await f.flush();assert.equal(point.isCurrent(),false);
  mounted=true;await f.render({});await f.flush();await f.render({});await f.flush();
  assert.ok(record.control);assert.notEqual(record.control,old);assert.equal(record.control.readBase(33).base,'N');
  assert.equal(old.readBase(33),null);assert.deepEqual(f.errors,[]);
 },{child:Child,presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('original guide helper keeps its physical loan through reentrant control retirement',async()=>{
 let receiver,control;const receipts=[];
 await fixture(async f=>{
  await f.fire();await f.flush();const cell=receipts[0];receiver.commit(cell);receiver.readMetadata(cell);
  const loan=await receiver.prepareFrame(cell,Symbol('guide Canvas'));control=await prepareReferenceMolecularControl(loan,cell,{actorId:'actor-A'});
  const before={...f.governor.diagnostics().used};let checked=false;
  const guide={get sequence(){control.release();assert.deepEqual(f.governor.diagnostics().used,before,'helper local source stays paid until its return');checked=true;return 'NNNN';}};
  const result=control.matchGuide(guide,{site:{start:0,end:4},guide:{start:0,end:4},strand:'+',pam:null});
  assert.equal(result.status,'guide-only');assert.equal(checked,true);assert.equal(control.isCurrent(),false);
  assert.ok(f.governor.diagnostics().used.retainedBytes<before.retainedBytes);assert.equal(control.matchGuide(guide,{}),null);
 },{presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){control?.release();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('actual strict molecular setup replay acquires a fresh port while aborted old preparation settles',async()=>{
 let receiver,record;const receipts=[];let setups=0,cleanups=0;
 function Child(){return receiver?React.createElement(Surface):null;}
 function Surface(){record=useReferenceMolecularControl({receiver,cell:receipts.at(-1),actorId:'actor-A',enabled:true});React.useLayoutEffect(()=>{setups++;return()=>cleanups++;},[]);return null;}
 await fixture(async f=>{
  await f.fire();await f.flush();await f.render({});await f.flush();
  assert.ok(setups>=2&&cleanups>=1,'actual strict-root layout replay happened with the P consumer enabled');
  assert.ok(record?.control,'second setup must not inherit the aborted old-owner promise');
  assert.equal(record.control.readBase(123).base,'N');assert.deepEqual(f.errors,[]);
  const control=record.control;await f.render({view:{center:50000,span:100000}});await f.flush();
  assert.equal(record.control,control,'neutral view keeps the accepted compatible control');
 },{strictChild:true,child:Child,presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});
});


test('actual Molecule caller gets bases and original guide matching from its opaque P receipt',async()=>{
 const {Mounted}=await actualReferenceMolecularCaller();let receiver;const receipts=[];
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true};
 const guide={id:'real-guide',chrom:'chr1',position:8,sequence:'NNNN',strand:'+'},calls=[];state.analyses=[{manifest:{id:'guide-run',scope:'sequence',module:'crispr'},result:{selected:[guide]}}];
 const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
 function Child(){const cell=receipts.at(-1),header=cell?receiver.readMetadata(cell):null;return header?React.createElement(Mounted,{referenceSourceReceipt:{cell,receiver},state,view:{center:16,span:32,reducedMotion:true},data:header,workspaceId:'work',userId:'actor-A',peers:[],onSelect:(...args)=>calls.push(args),onHover(){},onRange(){},selectedRange:{start:0,end:1}}):null;}
 try{await fixture(async f=>{
  await f.fire();await f.flush();await f.render({});await f.flush();
  const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');assert.ok(pairs);
  assert.equal(pairs.props.points.length,32);assert.ok(pairs.props.points.every(point=>point.base==='N'&&point.sequenceStatus==='ready'&&point.isCurrent()));
  const target=nodes(globalThis.__referenceMolecularTree).find(node=>node.type==='group'&&node.props.onClick);assert.ok(target);target.props.onClick({stopPropagation(){},ctrlKey:false});assert.equal(calls.at(-1)[0].details,guide);assert.equal(calls.at(-1)[0].description,'Guide sequence matches; PAM/nuclease geometry and function remain unverified.');
  assert.equal(pairs.props.labels,true);assert.equal(receiver.readMetadata(receipts[0]).sequence,undefined,'Main/Scene data contains no P DNA');
  assert.deepEqual(f.errors,[]);
 },{child:Child,presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
});


test('actual Main publication hook drives metadata-only Molecule props and clears its own producer family on teardown',async()=>{
 const {Mounted}=await actualReferenceMolecularCaller();let current;
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();globalThis.window.performance=performance;
 const collector={enabled:true,operationId:'operation-1',records:[],counts:{},dropped:{},errors:[]};globalThis.window.__BIOLENS_PHASE_DIAGNOSTIC__=collector;
 const markers=()=>collector.records.filter(row=>row.type==='trigger').map(row=>row.label);
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true};
 const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
 function Child(){return current?.stream?React.createElement(Mounted,{referenceSourceReceipt:current.source,state,view:{center:16,span:32,reducedMotion:true},data:current.stream,workspaceId:'work',userId:'actor-A',peers:[],onSelect(){},onHover(){},onRange(){},selectedRange:{start:0,end:1}}):null;}
 try{await fixture(async f=>{
  await f.fire();await f.flush();assert.ok(f.publication.source);assert.equal(f.publication.stream.sequence,undefined);
  const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');assert.ok(pairs);assert.ok(pairs.props.points.every(point=>point.base==='N'&&point.isCurrent()));
  assert.deepEqual([...new Set(markers())],['reference-native-coverage-ready','reference-root-prepared','reference-receipt-enqueue','reference-main-receipt-render','reference-canvas-receipt-render','reference-canvas-frame-requested','reference-canvas-frame-captured','reference-canvas-control-prepared']);
  const source=f.publication.source,requests=f.requests().length,markerCount=markers().length;
  await f.render({view:{center:50000,span:100000}});await f.flush();assert.equal(f.publication.source,source);assert.equal(f.requests().length,requests,'neutral view does not replace source or fetch');
  assert.equal(markers().length,markerCount,'steady alreadycommitted receipt does not announce pending Main state');
  await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.notEqual(f.publication.source,source);assert.equal(markers().filter(label=>label==='reference-main-receipt-render').length,2,'new source can announce pending Main state while original receipt existed before navigation');assert.deepEqual(collector.errors,[]);assert.deepEqual(collector.dropped,{});
  assert.deepEqual(f.errors,[]);
 },{mainPublication:true,child:Child,observePublication:value=>current=value});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
});


test('failed same-query cold provider demand preserves metadata and can retry without duplicate attempts',async()=>{
 let failNext=false;
 await fixture(async f=>{
  await f.fire();await f.flush();const first=f.publication.source,receiver=first.receiver;receiver.readMetadata(first.cell);receiver.acknowledgeUnusedScene(first.cell);await f.flush();
  f.store.dispose();await f.flush();failNext=true;
  await act(async()=>{assert.equal(receiver.requestBody(first.cell),true);assert.equal(receiver.requestBody(first.cell),false,'one same-query attempt is pending');});await f.flush();
  await f.fire();await f.flush();assert.deepEqual(f.errors,['Reference request failed.'],'genuine provider fault retains the original reader message');
  assert.equal(f.publication.source,first,'failure cannot erase the current location header or promote DNA');assert.equal(receiver.readRoot(first.cell),null);
  failNext=false;await act(async()=>{assert.equal(receiver.requestBody(first.cell),true,'completed failure permits a same-query retry');assert.equal(receiver.requestBody(first.cell),false);});await f.flush();
  await f.fire();await f.flush();assert.notEqual(f.publication.source,first);assert.ok(f.publication.source.receiver.readRoot(f.publication.source.cell));assert.equal(f.publication.stream.sequence,undefined);
 },{observeStore:true,mainPublication:true,failRegion:()=>failNext});
});



test('actual Main metadata debit stays bounded across ten source loci after old App and body cleanup',async()=>{
 await fixture(async f=>{
  await f.fire();await f.flush();let source=f.publication.source,header=f.publication.stream;
  source.receiver.acknowledgeUnusedScene(source.cell);await f.flush();const baseline={...f.governor.diagnostics().used};
  for(let locus=1;locus<=10;locus++){
   const oldHeader=header,oldSource=source;
   await f.render({view:{center:50000+locus*80000,span:100000}});await f.flush();
   if(f.timers.size)await f.fire();await f.flush();source=f.publication.source;header=f.publication.stream;
   assert.ok(source&&source!==oldSource,'successor publication: '+JSON.stringify(f.errors));assert.equal(header.genome,'hg38');source.receiver.acknowledgeUnusedScene(source.cell);await f.flush();
   assert.deepEqual(f.governor.diagnostics().used,baseline,'committed replacement cannot accumulate live App metadata debits');
   assert.equal(oldHeader.genome,undefined,'retained old header has severed its owned field cell before refund');
  }
 },{mainPublication:true});
});


test('one actual cold ready delivery constructs one owned presentation before Main publication',async()=>{
 const before=observedReadyPreparations;
 await fixture(async f=>{await f.fire();await f.flush();assert.equal(observedReadyPreparations-before,1,'store onUpdate and ready promise must not cancel/reconstruct the same ready publication');assert.ok(f.publication.source.receiver.readRoot(f.publication.source.cell));assert.deepEqual(f.errors,[]);},{observeStore:true,mainPublication:true});
});


test('ready notification dedupe is local to each real query and chromosome source',async()=>{
 const before=observedReadyPreparations;
 await fixture(async f=>{
  await f.fire();await f.flush();assert.equal(observedReadyPreparations-before,1);const first=f.publication.source;
  await f.render({view:{center:350000,span:100000}});await f.fire();await f.flush();assert.equal(observedReadyPreparations-before,2);assert.notEqual(f.publication.source,first);assert.equal(f.publication.stream.start,300000);
  await f.render({state:{...f.props.state,chrom:'chr2'},chromosomes:[{name:'chr2',size:1000000}]});await f.fire();await f.flush();assert.equal(observedReadyPreparations-before,3);assert.equal(f.publication.stream.chrom,'chr2');assert.deepEqual(f.errors,[]);
 },{observeStore:true,mainPublication:true});
});

// Observe only the existing bounded phase collector while the original producer,
// receiver and actual Canvas control execute; no injected publication source.
test('current reference handoff emits ordered phase seams and retired intake cannot emit later ready seams',async()=>{
 const oldWindow=globalThis.window,host=new EventTarget();host.performance=performance;
 const collector={enabled:true,operationId:'operation-1',records:[],counts:{},dropped:{},errors:[]};host.__BIOLENS_PHASE_DIAGNOSTIC__=collector;globalThis.window=host;
 const labels=()=>collector.records.filter(row=>row.type==='trigger').map(row=>row.label);
 let receiver,record;const receipts=[];
 function Child(){record=useReferenceMolecularControl({receiver,cell:receipts.at(-1),actorId:'actor-A',enabled:!!receiver});return null;}
 try{
  await fixture(async f=>{
   await f.fire();await f.flush();await f.render({});await f.flush();
   assert.ok(record?.control);assert.equal(record.control.readBase(123).base,'N');
   assert.deepEqual(labels(),['reference-native-coverage-ready','reference-root-prepared','reference-receipt-enqueue','reference-canvas-receipt-render','reference-canvas-frame-requested','reference-canvas-frame-captured','reference-canvas-control-prepared']);
   const count=collector.records.length;await f.render({actorId:'actor-B',sessionToken:{},resources:null});await f.flush();
   assert.equal(record.control.readBase(123),null);assert.equal(collector.records.length,count,'retirement cannot announce a new ready handoff');assert.deepEqual(f.errors,[]);
  },{child:Child,presentation:{prepareStreamPresentation:async(root,options)=>{receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){receiver?.close();receiver?.acknowledgeAppUnmount();}});
  collector.records=[];collector.counts={};receiver=null;let resume;const gate=new Promise(resolve=>resume=resolve);
  await fixture(async f=>{
   await f.fire();await f.flush();assert.deepEqual(labels(),['reference-native-coverage-ready','reference-root-prepared']);
   await f.render({actorId:'actor-B',sessionToken:{},resources:null});await act(async()=>resume());await f.flush();
   assert.deepEqual(labels(),['reference-native-coverage-ready','reference-root-prepared'],'obsolete delayed intake cannot enqueue or create a Canvas control');assert.deepEqual(f.errors,[]);
  },{presentation:{prepareStreamPresentation:async(root,options)=>{await gate;return prepareReferenceStreamRootReceiver(root,options);},publishStreamReceipt:cell=>{if(cell)assert.fail('obsolete intake published');}},cleanup(){resume();}});
  assert.deepEqual(collector.errors,[]);assert.deepEqual(collector.dropped,{});
 }finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
});

test('typed ready retains original loading until its genuine held intake publishes',async()=>{
 let receiver,resume,seen=false;const gate=new Promise(resolve=>resume=resolve),receipts=[];
 await fixture(async f=>{await f.fire();await f.flush();assert.equal(seen,true);assert.equal(receipts.length,0);assert.equal(f.loading.at(-1),true,'HTTP ready alone cannot clear loading ahead of admitted publication');await act(async()=>resume());await f.flush();assert.equal(receipts.length,1);assert.equal(f.loading.at(-1),false);assert.deepEqual(f.errors,[]);},{presentation:{prepareStreamPresentation:async(root,options)=>{seen=true;await gate;receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){resume();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});
test('obsolete held typed ready intake cannot clear a newer actor original loading',async()=>{
 let receiver,resume,held=false;const gate=new Promise(resolve=>resume=resolve),options={held:false};
 await fixture(async f=>{await f.fire();await f.flush();assert.equal(held,true);options.held=true;const actor='actor-B',sessionToken={};await f.render({actorId:actor,sessionToken,resources:f.makeResources(actor,sessionToken)});await f.fire();await f.flush();assert.equal(f.loading.at(-1),true);const before=f.loading.length;await act(async()=>resume());await f.flush();assert.equal(f.loading.at(-1),true);assert.equal(f.loading.length,before,'obsolete intake must not enqueue even an equal loading write');},Object.assign(options,{presentation:{prepareStreamPresentation:async(root,options)=>{held=true;await gate;receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)assert.fail('retired intake cannot publish');}},cleanup(){resume();receiver?.close();receiver?.acknowledgeAppUnmount();}}));
});

// Contained zoom now preserves its source; a new scientific intent exercises
// the genuine cached replacement while retaining every loading-order assertion.
test('cached typed ready does not enqueue a separate loading clear ahead of its held replacement cell',async()=>{
 let receiver,resume,prepareCount=0;const gate=new Promise(resolve=>resume=resolve),receipts=[];
 await fixture(async f=>{await f.fire();await f.flush();assert.equal(receipts.length,1);assert.equal(f.loading.at(-1),false);const before=f.loading.length,requests=f.requests().length;await f.render({view:{center:50000,span:20000},intent:{isCurrent:()=>true}});await f.flush();assert.equal(prepareCount,2);assert.equal(f.requests().length,requests,'original admitted cache serves replacement');assert.equal(f.loading.length,before,'no urgent loading-only update before replacement receipt');assert.equal(receipts.length,1);await act(async()=>resume());await f.flush();assert.equal(receipts.length,2);assert.equal(f.loading.at(-1),false);assert.equal(f.loading.length,before+1);},{presentation:{prepareStreamPresentation:async(root,options)=>{prepareCount++;if(prepareCount===2)await gate;receiver??=await prepareReferenceStreamRootReceiver(root,options);return receiver.prepareMetadataRoot(root,options);},publishStreamReceipt:cell=>{if(cell)receipts.push(cell);}},cleanup(){resume();receiver?.close();receiver?.acknowledgeAppUnmount();}});
});

 test('same resident reference slight zoom keeps actual molecular base readiness throughout receipt handoff',async()=>{
  const {Mounted}=await actualReferenceMolecularCaller();let current,visibleView={center:50000,span:32,reducedMotion:true},recording=false;const observations=[];let independent;
  const oldWindow=globalThis.window;globalThis.window=new EventTarget();globalThis.window.performance=performance;
  const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true};
  const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
  function Visible(){const returned=Mounted({referenceSourceReceipt:current.source,state,view:visibleView,data:current.stream,workspaceId:'work',userId:'actor-A',peers:[],onSelect(){},onHover(){},onRange(){},selectedRange:{start:0,end:1}});const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');if(recording&&pairs)observations.push(pairs.props.points.map(point=>({base:point.base,current:point.isCurrent?.()===true,status:point.sequenceStatus})));return returned;}
  function Child(){return current?.stream?React.createElement(Visible):null;}
  try{await fixture(async f=>{
   await f.fire();await f.flush();await f.render({view:{center:50000,span:32}});await f.flush();const before=f.publication.source,requests=f.requests().length;
   const loan=await before.receiver.prepareFrame(before.cell,Symbol('independent retained verification'));independent=await prepareReferenceMolecularControl(loan,before.cell,{actorId:'actor-A'});assert.equal(independent.readBase(50000).base,'A');
   recording=true;visibleView={...visibleView,span:30};await f.render({view:{center:50000,span:30}});await f.flush();
   assert.equal(f.publication.source.cell,before.cell,'contained tiny zoom must retain the current genuine source receipt');assert.equal(f.requests().length,requests,'same verified resident source needs no new GET');assert.equal(independent.isCurrent(),true,'separately held original control remains scientifically current');
   assert.ok(observations.length>0);assert.ok(observations.every(points=>points.every(point=>point.base==='A'&&point.current)),'no intermediate new-cell render may erase verified compatible base colors');assert.deepEqual(f.errors,[]);
  },{base:'A',mainPublication:true,child:Child,observePublication:value=>current=value,cleanup(){independent?.release();}});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
 });


test('overlapping cached reference replacement keeps visible molecular bases through a genuine new cell',async t=>{
 const {Mounted}=await actualReferenceMolecularCaller();let current,recording=false,independent;const observations=[];
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();globalThis.window.performance=performance;
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true},view={center:50000,span:32,reducedMotion:true};
 const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
 function Visible(){const result=Mounted({referenceSourceReceipt:current.source,state,view,data:current.stream,workspaceId:'work',userId:'actor-A',peers:[],onSelect(){},onHover(){},onRange(){},selectedRange:{start:0,end:1}});const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');if(recording&&pairs)observations.push({cell:current.source.cell,points:pairs.props.points.map(point=>({base:point.base,current:point.isCurrent?.()===true,status:point.sequenceStatus}))});return result;}
 function Child(){return current?.stream?React.createElement(Visible):null;}
 try{await fixture(async f=>{
  await f.fire();await f.flush();await f.render({view});await f.flush();const first=f.publication.source,requests=f.requests().length;
  const loan=await first.receiver.prepareFrame(first.cell,Symbol('held original overlap'));independent=await prepareReferenceMolecularControl(loan,first.cell,{actorId:'actor-A'});assert.equal(independent.readBase(50000).base,'A');
  // A genuine new navigation intent requires a new current publication even
  // though its exact coordinate window is already in the original store.
  recording=true;await f.render({view,intent:{isCurrent:()=>true}});await f.flush();
  const next=f.publication.source;assert.notEqual(next.cell,first.cell,'actual original producer minted a replacement cell');assert.equal(f.requests().length,requests,'replacement uses admitted cached source, no provider wait');
  assert.ok(observations.some(row=>row.cell===next.cell&&row.points.every(point=>point.base==='A'&&point.current)),'new control eventually exposes real current bases');
  const gaps=observations.filter(row=>row.points.some(point=>point.base!=='A'||!point.current));
  t.diagnostic(JSON.stringify({renders:observations.length,gaps:gaps.length,gapOnNewCell:gaps.some(row=>row.cell===next.cell),oldControlCurrent:independent.isCurrent(),oldControlReadable:independent.readBase(50000)!==null,allGapsUnloaded:gaps.every(row=>row.points.every(point=>point.status==='unloaded'))}));
  assert.equal(gaps.length,0,'overlapping cached publication replacement must not erase visible base colors while the next Canvas control prepares');
  assert.deepEqual(f.errors,[]);
 },{base:'A',mainPublication:true,child:Child,observePublication:value=>current=value,cleanup(){independent?.release();}});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
});

test('strict overlapping cached reference replacement keeps visible molecular bases through a genuine new cell',async t=>{
 const {Mounted}=await actualReferenceMolecularCaller();let current,recording=false,independent,childKey=0;const observations=[];
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();globalThis.window.performance=performance;
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true},view={center:50000,span:32,reducedMotion:true};
 const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
 function Visible(){const result=Mounted({referenceSourceReceipt:current.source,state,view,data:current.stream,workspaceId:'work',userId:'actor-A',peers:[],onSelect(){},onHover(){},onRange(){},selectedRange:{start:0,end:1}});const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');if(recording&&pairs)observations.push({cell:current.source.cell,points:pairs.props.points.map(point=>({base:point.base,current:point.isCurrent?.()===true,status:point.sequenceStatus}))});return result;}
 function Child(){return current?.stream?React.createElement(Visible,{key:childKey}):null;}
 try{await fixture(async f=>{
  await f.fire();await f.flush();await f.render({view});await f.flush();const first=f.publication.source,requests=f.requests().length;
  const loan=await first.receiver.prepareFrame(first.cell,Symbol('held original overlap'));independent=await prepareReferenceMolecularControl(loan,first.cell,{actorId:'actor-A'});assert.equal(independent.readBase(50000).base,'A');
  // A genuine new navigation intent requires a new current publication even
  // though its exact coordinate window is already in the original store.
  recording=true;await f.render({view,intent:{isCurrent:()=>true}});await f.flush();childKey++;await f.render({});await f.flush();
  const next=f.publication.source;assert.notEqual(next.cell,first.cell,'actual original producer minted a replacement cell');assert.equal(f.requests().length,requests,'replacement uses admitted cached source, no provider wait');
  assert.ok(observations.some(row=>row.cell===next.cell&&row.points.every(point=>point.base==='A'&&point.current)),'new control eventually exposes real current bases');
  const gaps=observations.filter(row=>row.cell===next.cell&&row.points.some(point=>point.base!=='A'||!point.current));
  t.diagnostic(JSON.stringify({renders:observations.length,gaps:gaps.length,gapOnNewCell:gaps.some(row=>row.cell===next.cell),oldControlCurrent:independent.isCurrent(),oldControlReadable:independent.readBase(50000)!==null,allGapsUnloaded:gaps.every(row=>row.points.every(point=>point.status==='unloaded'))}));
  assert.equal(gaps.length,0,'overlapping cached publication replacement must not erase visible base colors while the next Canvas control prepares');
  assert.deepEqual(f.errors,[]);
 },{base:'A',mainPublication:true,strictChild:true,child:Child,observePublication:value=>current=value,cleanup(){independent?.release();}});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
});


test('preprepared molecular replacement cannot survive actual actor retirement',async()=>{
 let current,record,actor='actor-A';function Child(){record=useReferenceMolecularControl({receiver:current?.source?.receiver,cell:current?.source?.cell,actorId:actor,enabled:!!current?.source});return null;}
 await fixture(async f=>{await f.fire();await f.flush();await f.render({view:{center:50000,span:32}});await f.flush();await f.render({intent:{isCurrent:()=>true}});await f.flush();assert.ok(record?.control?.isCurrent());const old=record.control;actor='actor-B';await f.render({actorId:actor,sessionToken:{},resources:null});await f.flush();assert.equal(old.isCurrent(),false);assert.equal(old.readBase(50000),null);assert.ok(!record?.control?.isCurrent());},{base:'A',mainPublication:true,child:Child,observePublication:value=>current=value});
});

test('a prepared replacement abandoned by the actual Canvas releases its unclaimed control',async()=>{
 let current,show=true,firstCell,abandon=false,record;
 function Molecular(){record=useReferenceMolecularControl({receiver:current?.source?.receiver,cell:current?.source?.cell,actorId:'actor-A',enabled:!!current?.source});return null;}
 function Child(){return show?React.createElement(Molecular):null;}
 await fixture(async f=>{await f.fire();await f.flush();await f.render({view:{center:50000,span:32}});await f.flush();firstCell=current.source.cell;assert.ok(record.control.isCurrent());abandon=true;await f.render({intent:{isCurrent:()=>true}});await f.flush();const next=current.source;assert.notEqual(next.cell,firstCell);assert.equal(show,false);assert.equal(next.receiver.wantsMolecularControl(),false);assert.equal(next.receiver.readPreparedMolecularControl(next.cell,'actor-A'),null,'unclaimed incoming Canvas control has no lingering source body alias');assert.deepEqual(f.errors,[]);},{base:'A',mainPublication:true,child:Child,observePublication:value=>{current=value;if(abandon&&value?.source?.cell!==firstCell)show=false;}});
});


test('pending outside reference coverage preserves genuine ready overlap without inventing uncovered bases',async()=>{
 const {Mounted}=await actualReferenceMolecularCaller();let current,view={center:50000,span:72,reducedMotion:true},recording=false,bounds;const observations=[];
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();globalThis.window.performance=performance;
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:200000,sequence:'',reference:'',browsingReference:true};
 const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
 function Child(){const result=Mounted({referenceSourceReceipt:current?.source,state,view,data:current?.stream,workspaceId:'work',userId:'actor-A',peers:[],onSelect(){},onHover(){},onRange(){},selectedRange:{start:0,end:1}});const pairs=nodes(globalThis.__referenceMolecularTree).find(node=>node.type?.name==='BasePairs');if(recording&&pairs)observations.push(pairs.props.points.map(point=>({coord:point.coord,base:point.base,status:point.sequenceStatus,current:point.isCurrent?.()===true})));return result;}
 try{await fixture(async f=>{await f.fire();assert.equal(f.requests().length,1);f.requests()[0].respond();await f.flush();bounds={start:current.stream.start,end:current.stream.end};view={...view,center:bounds.end-36};await f.render({view});await f.flush();assert.equal(f.requests().length,1,'edge view remains inside genuine ready extent');const before=current.source;
  recording=true;view={...view,span:144};await f.render({view});await f.flush();await f.fire();assert.ok(f.requests().some(request=>!request.closed),'actual outside provider request remains pending');
  assert.equal(current.source,before,'pending same-source extent must retain its current original ready publication');
  const latest=observations.at(-1),overlap=latest.filter(point=>point.coord>=bounds.start&&point.coord<bounds.end),outside=latest.filter(point=>point.coord>=bounds.end);assert.ok(overlap.length&&outside.length);assert.ok(overlap.every(point=>point.base==='A'),'old observed overlap colors remain ready');assert.ok(outside.every(point=>point.base===null&&point.status==='unloaded'),'uncovered new coordinates remain honestly unloaded');
  for(const request of f.requests())if(!request.closed&&!request.cancelled)request.respond();await f.flush();assert.deepEqual(f.errors,[]);
 },{base:'A',held:true,mainPublication:true,presentation:{view:{center:50000,span:72}},child:Child,observePublication:value=>current=value});}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;delete globalThis.__referenceMolecularTree;}
});


for(const change of ['chromosome','actor','history'])test('pending overlap retention releases original source on '+change,async()=>{
 let current,record;function Child(){record=useReferenceMolecularControl({receiver:current?.source?.receiver,cell:current?.source?.cell,actorId:'actor-A',enabled:!!current?.source});return null;}
 await fixture(async f=>{await f.fire();f.requests()[0].respond();await f.flush();const end=current.stream.end;await f.render({view:{center:end-36,span:72}});await f.flush();const old=current.source,control=record.control;await f.render({view:{center:end-36,span:144}});await f.flush();await f.fire();assert.equal(current.source,old);assert.equal(control.readBase(end-20).base,'A');
  if(change==='chromosome')await f.render({state:{...f.props.state,chrom:'chr2'},chromosomes:[{name:'chr1',size:1000000},{name:'chr2',size:1000000}]});
  if(change==='actor')await f.render({actorId:'actor-B',sessionToken:{},resources:null});
  if(change==='history')await f.render({historyIndex:0});
  await f.flush();assert.equal(control.isCurrent(),false);assert.equal(control.readBase(end-20),null);assert.equal(old.receiver.readRoot(old.cell),null);
 },{base:'A',held:true,mainPublication:true,presentation:{view:{center:50000,span:72}},child:Child,observePublication:value=>current=value});
});
