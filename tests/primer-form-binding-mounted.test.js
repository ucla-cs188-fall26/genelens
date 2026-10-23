import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {useWorkspaceToolField} from '../src/use-workspace-field.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(run){
 const prior={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},actor=createVerifiedToolActor('primer-roundtrip'),host=createMountedNativeHost(),key='__primerRoundtrip'+(++serial),requests=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]=host.create;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/primers','No Run/Apply/provider call');const body=JSON.parse(options.body);requests.push(body);return {ok:true,json:async()=>[{id:'candidate-'+requests.length,forward:'ACGT',reverse:'TGCA',targets:['selected-target']}]};};
 let root,current;
 try{
  const url=new URL('../src/PrimerPreparationFields.jsx',import.meta.url);
  let source=await readFile(url,'utf8');source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href));
  const {code}=await transform(`const native=globalThis[${JSON.stringify(key)}];\n`+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),Fields=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  const state={sequence:'ACGT'.repeat(100),start:1000,genome:'custom',chrom:'SIMULATED',source:'SIMULATED',sequenceRevision:{id:'r1'}},owner={};
  function Probe(){
   const [input,setInput]=useWorkspaceToolField('primer-roundtrip-'+serial,'optimization','primer','input','{"step":5,"unknown":9007199254740993,"duplicate":1,"duplicate":2}');
   const sourceContext={genome:state.genome,chrom:state.chrom,start:state.start,source:state.source,sourceVersion:null,sequenceRevision:'r1',workingSequence:state.sequence,selection:{start:50,end:60},strand:'-'};
   const binding=useAnalysisBinding({workspaceId:'primer-roundtrip-'+serial,kind:'primer',state,selection:{start:50,end:60},input,setInput,primerPresentation:{writer:setInput,owner,sourceContext}});
   current={input,binding,setInput};return React.createElement(Fields,{kind:'primer',input,owner,sourceContext:{...sourceContext,ownership:binding.ownership},presentationContext:binding.primerPresentationContext,presentationReceipt:binding.readPrimerPresentationReceipt(input),onChange:(text,metadata)=>binding.edit(text,false,metadata)});
  }
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Probe)));
  await run({get current(){return current;},requests,field:key=>host.snapshot().children.find(node=>node.props['data-primer-field']===key),change:async(key,value)=>{const field=host.snapshot().children.find(node=>node.props['data-primer-field']===key);await act(async()=>field.props.onChange({target:{value}}));}});
 }finally{if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];if(prior.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=prior.fetch;if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}
}

test('real structured form regenerates linked candidates while preserving raw advanced tokens and full template/selected target',()=>fixture(async f=>{
 assert.equal(f.requests.length,1);assert.ok(f.current.input.includes('"unknown":9007199254740993,"duplicate":1,"duplicate":2'));
 await f.change('step','7');assert.equal(f.requests.length,2);assert.equal(f.requests[1].step,7);assert.equal(f.requests[1].sequence.length,400);assert.deepEqual(f.requests[1].targets,[{id:'selected-target',start:50,end:60}]);
 assert.ok(f.current.input.includes('"unknown":9007199254740993,"duplicate":1,"duplicate":2'));assert.equal('length'in JSON.parse(f.current.input),false);assert.equal(JSON.parse(f.current.input).candidates[0].id,'candidate-2');
}));
test('real form parameter edits do not unpin imported omissions or manual sequence/target/candidate fields',async()=>{
 for(const pin of ['imported','sequence','targets','candidates'])await fixture(async f=>{
  const supplied=pin==='imported'?'{"unknown":9007199254740993,"step":5}':f.current.input;
  let text=supplied;
  if(pin!=='imported'){
   const value=pin==='sequence'?'MANUAL':pin==='targets'?['manual']:[{id:'manual'}];
   // Explicit advanced edit models existing manual ownership, not a mock binding.
   const parsed=JSON.parse(supplied);parsed[pin]=value;text=JSON.stringify(parsed).replace('"unknown":9007199254740992','"unknown":9007199254740993');
  }
  await act(async()=>f.current.binding.edit(text,pin==='imported'));const before=JSON.parse(f.current.input),calls=f.requests.length;
  await f.change('tmTolerance','9');assert.equal(f.requests.length,calls);assert.ok(f.current.input.includes('9007199254740993'));
  for(const key of ['sequence','targets','candidates'])assert.deepEqual(JSON.parse(f.current.input)[key],before[key],pin+' '+key);
 });
});

for(const [unfinished,key,valid,value]of [['-','tmMax','step','7'],['.','gcMax','length','21']])test(`unfinished ${key} draft survives unrelated explicit ${valid} acknowledgement and real candidate regeneration`,()=>fixture(async f=>{
 assert.equal(f.requests.length,1);await f.change(key,unfinished);assert.equal(f.field(key).props.value,unfinished);assert.equal(f.requests.length,1,'invalid local draft does not generate');
 await f.change(valid,value);assert.equal(f.requests.length,2);assert.equal(JSON.parse(f.current.input)[valid],Number(value));assert.equal(JSON.parse(f.current.input).candidates[0].id,'candidate-2');assert.ok(f.current.input.includes('"unknown":9007199254740993,"duplicate":1,"duplicate":2'));assert.equal(f.field(key).props.value,unfinished,'different valid field and linked candidate receipts do not erase unfinished draft');
}));

test('unrelated explicit Advanced JSON replacement still retires unfinished local presentation draft',()=>fixture(async f=>{
 await f.change('tmMax','-');assert.equal(f.field('tmMax').props.value,'-');await act(async()=>f.current.binding.edit('{"step":9,"tmMax":67,"manualSource":"SIMULATED external JSON"}',true));assert.equal(f.field('tmMax').props.value,'67');assert.equal(JSON.parse(f.current.input).manualSource,'SIMULATED external JSON');
}));
test('unmarked actual input A→B→A before React commit retires retained display lineage',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');assert.equal(f.field('tmMax').props.value,'-');const original=f.current.input;
 await act(async()=>{f.current.setInput('{"external":"SIMULATED replacement"}');f.current.setInput(original);});assert.equal(f.current.input,original);assert.equal(f.field('tmMax').props.value,'');
}));
test('unmarked actual ownership A→B→A before React commit retires retained display lineage',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');assert.equal(f.field('tmMax').props.value,'-');const original=f.current.binding.ownership,entry=workspaceFieldStore.acquire('primer-roundtrip-'+serial,'optimization','ownership:primer',{});
 await act(async()=>{workspaceFieldStore.set(entry,{...original,external:'user-supplied'});workspaceFieldStore.set(entry,original);});assert.deepEqual(f.current.binding.ownership,original);assert.equal(f.field('tmMax').props.value,'');
}));
