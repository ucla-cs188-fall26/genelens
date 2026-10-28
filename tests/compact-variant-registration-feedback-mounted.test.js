import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useCallback,useLayoutEffect,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {useNavigationLayerRegistration} from '../src/use-navigation-layer-registration.js';
import {useNavigationLayerProducer} from '../src/use-navigation-layer-producer.js';
import {prepareVariantRequest} from '../shared/variant-consequences.js';
let serial=0;
async function feedback(run,initial={}){
 const key='__compactRegistration'+(++serial),pending=[],priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;let root,observed,reader,renders=0,publications=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]={React,work:(operation,payload,options)=>new Promise((resolve,reject)=>pending.push({operation,payload,options,resolve,reject}))};
 let props={tracks:[],overlays:{},state:{genome:'hg19',chrom:'chr1',start:1000,reference:'AAAA'},sample:'',owner:'workspace-A',...initial};
 try{
  const url=new URL('../src/use-compact-variant-request.js',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import \{([^}]+)\} from 'react';/,`const {$1}=globalThis[${JSON.stringify(key)}].React;`).replace("import {vcfSourceWork} from './vcf-source-worker.js';",`const vcfSourceWork=(...args)=>globalThis[${JSON.stringify(key)}].work(...args);`).replace("'../shared/variant-consequences.js'",JSON.stringify(new URL('../shared/variant-consequences.js',url).href));
  const {useCompactVariantRequest}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  function Parent(){
   assert.ok(++renders<=32,'Compact placeholder changed through actual navigation registration feedback; bounded fixture stops before React185/runaway work.');
   const parentOwner=useMemo(()=>({}),[]),current=useCallback(()=>true,[]),registration=useNavigationLayerRegistration({owner:parentOwner,isCurrent:current});
   // Actual AutomaticAnalysis memo chain: variantRequest -> input -> owner ->
   // original committed producer -> parent publish/cleanup -> parent rerender.
   observed=useCompactVariantRequest(props.tracks,props.overlays,{...props.state},props.sample,props.owner);
   const input=useMemo(()=>({variantRequest:observed}),[observed]),navigationOwner=useMemo(()=>({}),[input]);
   const producer=useNavigationLayerProducer({owner:navigationOwner,planOwner:parentOwner,isCurrent:current,read:()=>({known:true,complete:false,empty:false,layers:[{id:'variants',status:observed?.reason?'pending':'unavailable'}],sample:observed?.scope?.sample})});
   useLayoutEffect(()=>{publications++;return registration.publish(producer);},[registration.publish,producer]);reader=registration.reader;return null;
  }
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Parent)));};await render({});
  await run({render,pending,get request(){return observed;},get reader(){return reader;},get props(){return props;},get renders(){return renders;},get publications(){return publications;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
const track=()=>({id:'compact-source',sourceVersion:'version1',kind:'variants',vcfDataset:{sourceSha256:'hash1',parserVersion:'2',context:{assembly:'hg19'}}});
test('actual import/no-sample navigation registration settles, publishes unavailable scope and starts zero worker jobs',()=>feedback(async f=>{
 assert.equal(f.request,null);await f.render({tracks:[track()]});const request=f.request,count=f.publications;assert.match(request.reason,/Choose an explicit imported sample/);assert.equal(request.scope.sample,'');assert.deepEqual(request.records,[]);assert.equal(f.pending.length,0);assert.equal(f.reader.isCurrent(),true);assert.equal(f.reader.read().complete,false);
 for(let i=0;i<3;i++)await f.render({overlays:{},state:{...f.props.state}});assert.equal(f.request,request);assert.equal(f.publications,count,'unchanged unavailable input must not republish or suppress initial reader publication');assert.ok(f.renders<16);
 await f.render({state:{...f.props.state,reference:'CCCC'}});assert.notEqual(f.request,request,'same-length reference replacement retires placeholder identity');assert.equal(f.pending.length,0);
}));
test('loading placeholder remains stable while actual parent reader receives current sample and stale worker completions stay fenced',()=>feedback(async f=>{
 const first=f.request,count=f.publications;assert.match(first.reason,/loading; absence is not established/);assert.equal(f.pending.length,1);await f.render({state:{...f.props.state},overlays:{}});assert.equal(f.request,first);assert.equal(f.publications,count);assert.equal(f.pending.length,1);
 await f.render({sample:'B',owner:'workspace-B'});const latest=f.request;assert.notEqual(latest,first);assert.equal(latest.scope.sample,'B');assert.equal(f.pending.length,2);assert.equal(f.pending[0].options.signal.aborted,true);
 await act(async()=>f.pending[0].resolve(prepareVariantRequest(f.props.state,[],'A')));assert.equal(f.request,latest);assert.equal(f.reader.read().sample,'B');
 const completed=prepareVariantRequest(f.props.state,[],'B');await act(async()=>f.pending[1].resolve(completed));assert.equal(f.request,completed);assert.equal(f.reader.read().sample,'B');const published=f.publications;await f.render({overlays:{}});assert.equal(f.request,completed);assert.equal(f.publications,published);
},{tracks:[track()],sample:'A'}));
test('reference/source-context replacement, disabled sources and failed pending work preserve scope truth without registration churn',()=>feedback(async f=>{
 const first=f.request;await f.render({state:{...f.props.state,reference:'CCCC'}});const next=f.request;assert.notEqual(next,first);assert.equal(f.pending.length,2);await act(async()=>f.pending[0].resolve(prepareVariantRequest(f.props.state,[],'A')));assert.equal(f.request,next);
 const replacement={...f.props.tracks[0],vcfDataset:{...f.props.tracks[0].vcfDataset,context:{assembly:'hg19',generation:2}}};await f.render({tracks:[replacement]});assert.notEqual(f.request,next);assert.equal(f.pending.length,3);await act(async()=>f.pending[2].reject(Error('SIMULATED immutable-source read failure')));const failed=f.request;assert.equal(failed.reason,'SIMULATED immutable-source read failure');const count=f.publications;await f.render({state:{...f.props.state}});assert.equal(f.request,failed);assert.equal(f.publications,count);
 await f.render({tracks:[{...replacement,enabled:false}]});assert.equal(f.request,null);assert.equal(f.pending.length,3);await act(async()=>f.pending[1].resolve(prepareVariantRequest(f.props.state,[],'A')));assert.equal(f.request,null);
 await f.render({tracks:[replacement],sample:''});assert.match(f.request.reason,/Choose an explicit imported sample/);assert.equal(f.pending.length,3);const retired=f.reader;await f.unmount();assert.equal(retired.isCurrent(),false);
},{tracks:[track()],sample:'A'}));
