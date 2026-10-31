import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,OVERVIEW_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {loadOwnedChromosomeOverview,readOwnedChromosomeOverview} from '../src/owned-chromosome-overview.js';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useChromosomeOverview} from '../src/use-chromosome-overview.js';
function fixture(){const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),sessionToken={};let live=true;const ledger=createGovernedEvidenceResourceLedger({actorId:'u',sessionToken,isCurrent:()=>live,governor,...policy.evidence}),scope={ledger,actorId:'u',sessionToken};return {scope,governor,close(){live=false;ledger.dispose();governor.dispose();}};}
function response(value,shape){const text=JSON.stringify(value);return new Response(text,{headers:{[OVERVIEW_SHAPE_HEADER]:JSON.stringify(shape??workspaceJSONShape(text))}});}
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
test('native overview funds reader before fetch and full immutable source before publication; aliases retain debit through retirement',async()=>{
 const f=fixture(),prior=globalThis.fetch;let source,alias,yields=0;
 let details={original:'retained'};for(let i=0;i<100;i++)details={nested:details};
 const original={genome:'hg38',chrom:'chr11',size:10000,genes:Array.from({length:130},(_,i)=>({id:'gene'+i,start:i*10,end:i*10+5,details})),track:{source:'original'},sourceVersion:'v1'};
 try{
  globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/genome/hg38/chromosome-overview?chrom=chr11');assert.ok(options.signal instanceof AbortSignal);assert.equal(f.governor.diagnostics().used.readers,1);return response(original);};
  source=await loadOwnedChromosomeOverview({scope:f.scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true,workQuantum:16,schedule:async()=>{yields++;}});
  assert.deepEqual(source.overview,original);assert.ok(yields>100);assert.ok(Object.isFrozen(source.overview.genes[129].details));assert.equal(f.governor.diagnostics().used.readers,0);
  assert.equal(readOwnedChromosomeOverview(structuredClone(source.overview),f.scope),null);assert.equal(readOwnedChromosomeOverview(source.overview,{...f.scope,sessionToken:{}}),null);
  const descriptor=readOwnedChromosomeOverview(source.overview,f.scope);assert.equal(descriptor.counts.maxDepth,104);alias=await descriptor.acquire();assert.equal(alias.genes,source.overview.genes);assert.equal(alias.track,source.overview.track);
  source.retire();assert.equal(alias.isCurrent(),false);assert.equal(alias.retirementSignal.aborted,true);assert.equal(readOwnedChromosomeOverview(source.overview,f.scope),null);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  alias.release();alias=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{alias?.release();source?.retire();globalThis.fetch=prior;f.close();}
});
test('cancelled overview and inconsistent wire size cannot publish or leak confirmed transport',async()=>{
 const f=fixture(),prior=globalThis.fetch;let fetched=0;
 try{
  globalThis.fetch=async()=>{fetched++;return response({genome:'hg38',chrom:'chr11',genes:[]},{...workspaceJSONShape('{}'),bytes:1});};
  const controller=new AbortController();controller.abort();await assert.rejects(loadOwnedChromosomeOverview({scope:f.scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true,signal:controller.signal}),{name:'AbortError'});assert.equal(fetched,0);
  await assert.rejects(loadOwnedChromosomeOverview({scope:f.scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true}),/unavailable/);assert.equal(fetched,1);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{globalThis.fetch=prior;f.close();}
});
test('published source abort is immediate and cancels a queued alias without waiting for capacity',async()=>{
 const f=fixture(),prior=globalThis.fetch,controller=new AbortController();let source,requests=0,released=0;
 const original=f.scope.ledger,queued=new Promise(()=>{}),ledger={...original,request(args){if(++requests===3)return {ready:queued,snapshot:()=>({status:'waiting'}),release(){released++;},finish(){throw Error('Unadmitted ticket cannot finish');}};return original.request(args);}},scope={...f.scope,ledger};
 try{
  globalThis.fetch=async()=>response({genome:'hg38',chrom:'chr11',size:100,genes:[]});
  source=await loadOwnedChromosomeOverview({scope,genome:'hg38',chrom:'chr11',isCurrent:()=>true,signal:controller.signal});
  const descriptor=readOwnedChromosomeOverview(source.overview,scope),pending=descriptor.acquire();controller.abort();
  const result=await Promise.race([pending.then(()=>false,error=>error.name==='AbortError'),new Promise(resolve=>setTimeout(()=>resolve('still-waiting'),100))]);
  assert.equal(result,true);assert.equal(released,1);assert.equal(readOwnedChromosomeOverview(source.overview,scope),null);assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{source?.retire();globalThis.fetch=prior;f.close();}
});
test('actual owned overview hook keeps ready source current and retires aliases on unmount',async()=>{
 const f=fixture(),prior=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let latest,lease,unmounted=false;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){latest=useChromosomeOverview({genome:'hg38',chrom:'chr11',size:100,enabled:true,ownerKey:'original',publicationScope:f.scope});return null;}
 try{
  globalThis.fetch=async()=>response({genome:'hg38',chrom:'chr11',size:100,genes:[{start:10,end:20}]});
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>{root.render(React.createElement(Harness));});
  for(let step=0;step<20&&latest.status!=='ready';step++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1));});
  assert.equal(latest.status,'ready');const descriptor=readOwnedChromosomeOverview(latest.overview,f.scope);assert.ok(descriptor);lease=await descriptor.acquire();assert.equal(lease.isCurrent(),true,'ready status must not invalidate its own source');
  await act(async()=>root.unmount());unmounted=true;assert.equal(lease.isCurrent(),false);assert.equal(lease.retirementSignal.aborted,true);assert.ok(f.governor.diagnostics().used.retainedBytes>0);
  lease.release();lease=null;assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{if(!unmounted)await act(async()=>root.unmount());lease?.release();globalThis.fetch=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;f.close();}
});

test('actual overview survives same-source wide narrow wide visibility, but never another chromosome',async()=>{
 const f=fixture(),prior=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let latest,lease,enabled=true,chrom='chr11',reads=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){latest=useChromosomeOverview({genome:'hg38',chrom,size:100,enabled,ownerKey:'same-actor-workspace',publicationScope:f.scope});return null;}
 const render=()=>act(async()=>root.render(React.createElement(Harness)));
 try{
  globalThis.fetch=async url=>{reads++;return response({genome:'hg38',chrom:new URL(url,'http://fixture').searchParams.get('chrom'),size:100,sourceVersion:'SIMULATED-v1',genes:[{start:10,end:20}]});};
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  for(let step=0;step<20&&latest.status!=='ready';step++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1));});
  assert.equal(latest.status,'ready');const original=latest.overview;lease=await readOwnedChromosomeOverview(original,f.scope).acquire();
  enabled=false;await render();assert.equal(latest.status,'disabled');assert.equal(latest.overview,null,'hidden overview is not published as current visible output');assert.equal(lease.isCurrent(),true,'hiding the same source must not discard already admitted genes');
  enabled=true;await render();assert.equal(latest.status,'ready');assert.equal(latest.overview,original);assert.equal(reads,1,'zooming back must reuse the original owned source without another GET');
  enabled=false;await render();chrom='chr12';await render();assert.equal(lease.isCurrent(),false,'another chromosome retires the old source even while hidden');
  enabled=true;await render();for(let step=0;step<20&&latest.status!=='ready';step++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1));});assert.equal(latest.overview.chrom,'chr12');assert.notEqual(latest.overview,original);assert.equal(reads,2);
 }finally{await act(async()=>root.unmount());lease?.release();assert.deepEqual(f.governor.diagnostics().used,zero);globalThis.fetch=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;f.close();}
});

test('hiding an unready overview cancels its actual transport and reopening can retry',async()=>{
 const f=fixture(),prior=globalThis.fetch,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,canvas={width:20,height:20},root=createRoot(canvas);let latest,enabled=true,reads=0,firstSignal;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){latest=useChromosomeOverview({genome:'hg38',chrom:'chr11',size:100,enabled,ownerKey:'original',publicationScope:f.scope});return null;}
 const render=()=>act(async()=>root.render(React.createElement(Harness)));
 try{
  globalThis.fetch=async(_url,{signal})=>{reads++;if(reads===1){firstSignal=signal;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Cancelled original transport','AbortError')),{once:true}));}return response({genome:'hg38',chrom:'chr11',size:100,genes:[{start:10,end:20}]});};
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  for(let step=0;step<20&&!firstSignal;step++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1));});assert.ok(firstSignal);assert.equal(latest.status,'pending');
  enabled=false;await render();assert.equal(firstSignal.aborted,true);assert.equal(latest.overview,null);
  enabled=true;await render();for(let step=0;step<20&&latest.status!=='ready';step++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,1));});assert.equal(latest.status,'ready');assert.equal(reads,2);
 }finally{await act(async()=>root.unmount());assert.deepEqual(f.governor.diagnostics().used,zero);globalThis.fetch=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;f.close();}
});
