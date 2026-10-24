import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const flush=async()=>{for(let i=0;i<160;i++)await Promise.resolve();};
async function fixture(run,{pending=false,v1=false,held=false,browsing=false}={}){
 const previous={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},policy=evidenceRuntimePolicy(v1?'desktop-wire-logical-v1':'desktop-wire-logical-v2-selected'),scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.reference,governor,isCurrent:()=>true}),requests=[],outputs=[];let current,root;
 let props={...scope,isCurrent:()=>true,work:{id:'workspace'},scientificOwner:{isCurrent:()=>true},state:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),reference:'N'.repeat(20),sequenceRevision:{id:'load-A'}},view:{center:30,span:10},sceneLevel:'chromosome',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,evidenceContextOwner:'source-intent',resources:pending?null:{...policy.reference,ledger},dependencyScope:{workspaceId:'workspace',isCurrent:()=>true},tileCache:{current:new Map()},setChromosomeAssembly(){},setChromosomes(){},setStream(){},setLoadingTiles(){},setMetadataStatus(){},fail(){}};
 if(browsing)props.state={...props.state,browsingReference:true};
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement(Harness));await flush();});};
 function Harness(){current=useReferenceViewport(props);outputs.push(current);return null;}
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=async(raw,{signal}={})=>{const url=new URL(raw,'http://fixture');if(url.pathname.endsWith('/chromosomes'))return new Response(JSON.stringify([{name:'chr1',size:1000000}]),{headers:{'content-type':'application/json'}});const request={url,signal};requests.push(request);const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));if(held)return new Response(new ReadableStream({cancel(){request.cancelled=true;return new Promise(resolve=>request.finishCancel=resolve);}}),{headers:{'content-type':'application/json'}});return new Response(JSON.stringify({genome:url.searchParams.get('genome'),chrom:url.searchParams.get('chrom'),start,end,sequence:'N'.repeat(end-start),source:'UCSC',sourceVersion:'v1',tracks:[],warnings:[]}),{headers:{'content-type':'application/json'}});};
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({requests,outputs,render,governor,get current(){return current;},get props(){return props;},resources:{...policy.reference,ledger}});
 }finally{if(root)await act(async()=>root.unmount());for(const request of requests)request.finishCancel?.();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);globalThis.fetch=previous.fetch;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
}
const input=access=>({genome:'hg38',chrom:'chr1',source:access.source,start:0,end:16,consumerId:'flank',generation:{},purpose:'transcript-flank'});

test('paired access holds the same physical store and read lease while full scientific owner retires',()=>fixture(async f=>{
 let science=true,read=true;const readOwner={isCurrent:()=>read};
 await f.render({accessMode:'paired',readOwner,scientificOwner:{isCurrent:()=>science}});
 const pair=f.current;assert.deepEqual(Object.keys(pair).sort(),['read','scientific']);
 assert.equal(pair.read.isCurrent(),true);assert.equal(pair.scientific.isCurrent(),true);
 const lease=pair.read.acquire(input(pair.read));try{
  await lease.ready;const count=f.requests.length;science=false;
  assert.equal(pair.scientific.isCurrent(),false);assert.equal(pair.read.isCurrent(),true);
  await f.render({scientificOwner:{isCurrent:()=>true}});
  assert.equal(f.current.read,pair.read);assert.notEqual(f.current.scientific,pair.scientific);
  const warm=f.current.scientific.acquire(input(f.current.scientific));await warm.ready;warm.release();assert.equal(f.requests.length,count);
  read=false;assert.equal(pair.read.isCurrent(),false);assert.throws(()=>pair.read.acquire(input(pair.read)),/retired/);
 }finally{lease.release();}
}));

test('paired read requires explicit owner and keeps pending capabilities explicit',()=>fixture(async f=>{
 await f.render({accessMode:'paired'});assert.equal(f.current.read,null);assert.equal(f.current.scientific,null);
 await f.render({resources:f.resources});assert.equal(f.current.read,null);assert.equal(typeof f.current.scientific?.acquire,'function');
},{pending:true}));

test('actual owned working-project access becomes available after commit and preserves exact offscreen flank coordinates',()=>fixture(async f=>{
 assert.equal(f.outputs[0],null,'uncommitted or pending store has explicit null access');assert.equal(typeof f.current?.acquire,'function');const access=f.current;assert.equal(access.isCurrent(),true);assert.equal(f.requests.length,0,'access publication does not issue DNA IO');
 const lease=access.acquire(input(access));try{assert.equal((await lease.ready).status,'ready');const coverage=lease.coverage();assert.ok(readReferenceSequenceCoverage(coverage,{actorId:'actor',genome:'hg38',chrom:'chr1'}));assert.equal(coverage.start,0);assert.equal(coverage.end,16);assert.equal(coverage.sequence,'N'.repeat(16));assert.equal(f.requests[0].url.searchParams.get('start'),'0');assert.equal(f.requests[0].url.searchParams.get('end'),'16');}finally{lease.release();}
 await f.render({view:{center:600,span:900},work:{id:'workspace'}});assert.equal(f.current,access,'neutral view and equivalent workspace wrappers preserve access');
}));

test('actual pending resources return null then publish access without an unrelated user rerender',()=>fixture(async f=>{
 assert.equal(f.current,null);assert.equal(f.requests.length,0);await f.render({resources:f.resources});assert.equal(typeof f.current?.acquire,'function');assert.equal(f.outputs.at(-1),f.current);
},{pending:true}));

test('reference browsing exposes the same owned offscreen dependency capability without viewport DNA',()=>fixture(async f=>{
 const access=f.current;assert.equal(typeof access?.acquire,'function');const lease=access.acquire(input(access));try{assert.equal((await lease.ready).status,'ready');assert.ok(readReferenceSequenceCoverage(lease.coverage(),{actorId:'actor',genome:'hg38',chrom:'chr1'}));assert.equal(f.requests.length,1);}finally{lease.release();}
},{browsing:true}));

test('captured access retirement releases held demand but retains native debit until actual cancel cleanup',()=>fixture(async f=>{
 const access=f.current,lease=access.acquire(input(access));const outcome=lease.ready.then(()=>null,error=>error);await act(async()=>flush());assert.equal(f.requests.length,1);assert.equal(f.governor.diagnostics().used.readers,1);
 await f.render({scientificOwner:{isCurrent:()=>true}});assert.equal(access.isCurrent(),false);assert.equal(f.requests[0].signal.aborted,true);assert.equal(f.requests[0].cancelled,true);assert.equal(f.governor.diagnostics().used.readers,1,'release intent is not native cleanup');assert.equal(readReferenceSequenceCoverage(lease.coverage(),{actorId:'actor',genome:'hg38',chrom:'chr1'}),null);
 await act(async()=>f.requests[0].finishCancel());await act(async()=>flush());assert.equal(f.governor.diagnostics().used.readers,0);assert.match((await outcome).message,/retired/);assert.equal(f.current.isCurrent(),true);
},{held:true}));

test('retired exact load and source/locus ABA never revive old access or accept foreign query fields',()=>fixture(async f=>{
 const a=f.current;assert.equal(typeof a?.acquire,'function');for(const patch of [{chrom:'chr2'},{genome:'hg19'},{source:{...a.source,version:'other'}},{start:0,end:100001},{unexpected:true}])assert.throws(()=>a.acquire({...input(a),...patch}),/source|locus|query|bound|field/i);assert.equal(f.requests.length,0);
 await f.render({state:{...f.props.state,sequenceRevision:{id:'load-B'}}});assert.equal(a.isCurrent(),false);assert.throws(()=>a.acquire(input(a)),/retired|current/i);const b=f.current;await f.render({state:{...f.props.state,sequenceRevision:{id:'load-A'}}});assert.notEqual(f.current,a);assert.notEqual(f.current,b);assert.equal(a.isCurrent(),false);assert.equal(b.isCurrent(),false);
 await f.render({historyIndex:0});assert.equal(f.current,null);
}));

test('canonical working source receipt retires acquisition and branded coverage before React and cannot revive through source ABA',()=>fixture(async f=>{
 const original={...f.props.work,state:f.props.state},workRef={current:original};let receipt=0;
 await f.render({scientificOwner:{isCurrent:()=>workRef.current===original&&receipt===0}});
 const access=f.current,lease=access.acquire(input(access));try{
  await lease.ready;const covered=lease.coverage();assert.ok(readReferenceSequenceCoverage(covered,{actorId:'actor',genome:'hg38',chrom:'chr1'}));const count=f.requests.length;
  workRef.current={...original,state:{...original.state,sequence:'A'.repeat(20)}};receipt++;
  assert.equal(access.isCurrent(),false,'canonical receipt check acts before any React replacement');assert.throws(()=>access.acquire(input(access)),/retired/);assert.equal(readReferenceSequenceCoverage(covered,{actorId:'actor',genome:'hg38',chrom:'chr1'}),null);
  workRef.current=original;receipt++;assert.equal(access.isCurrent(),false,'restoring original source cannot resurrect retired receipt');assert.throws(()=>access.acquire(input(access)),/retired/);
  await f.render({scientificOwner:{isCurrent:()=>workRef.current===original&&receipt===2}});assert.equal(f.current.isCurrent(),true);const reused=f.current.acquire(input(f.current));try{await reused.ready;assert.equal(f.requests.length,count,'scientific owner retirement does not dispose the compatible actor store');}finally{reused.release();}
 }finally{lease.release();}
}));

test('captured source must match actual assembly and exact declared source fields before access publication',()=>fixture(async f=>{
 const source=f.current.source;for(const referenceSource of [{...source,assembly:'hg19'},{...source,version:''},{...source,extra:true}]){await f.render({referenceSource});assert.equal(f.current,null);assert.equal(f.requests.length,0);}await f.render({referenceSource:source});assert.equal(f.current.isCurrent(),true);
}));

for(const v1 of [false,true])test('actual '+(v1?'v1 ordinary':'v2 selected')+' bridge forwards only supported scoped dependency authority',()=>fixture(async f=>{
 const access=f.current;assert.equal(typeof access?.acquire,'function');if(v1){assert.throws(()=>access.acquire({...input(access),dependency:{context:'transcript-tool',token:{},isCurrent:()=>true}}),/context|dependency|captured/i);const lease=access.acquire(input(access));await lease.ready;lease.release();assert.equal(f.requests[0].url.searchParams.has('context'),false);}else{const lease=access.acquire({...input(access),dependency:{context:'transcript-tool',token:{},isCurrent:()=>true}});await lease.ready;lease.release();assert.equal(f.requests[0].url.searchParams.get('context'),'transcript-tool');assert.equal(f.requests[0].url.searchParams.get('workspaceId'),'workspace');}
},{v1}));
