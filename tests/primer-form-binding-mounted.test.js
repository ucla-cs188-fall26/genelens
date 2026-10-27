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
import {useOptimizerFragmentBuffer} from '../src/use-optimizer-fragment-buffer.js';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {useWorkspaceToolField} from '../src/use-workspace-field.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {acquireToolField} from '../shared/tool-field-scope.js';

const require=createRequire(import.meta.url);
let serial=0;
async function fixture(run,{buffered=false}={}){
 const prior={fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},actor=createVerifiedToolActor('primer-roundtrip'),host=createMountedNativeHost(),key='__primerRoundtrip'+(++serial),requests=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis[key]=host.create;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/primers','No Run/Apply/provider call');const body=JSON.parse(options.body);requests.push(body);const candidate=[{id:'candidate-'+requests.length,forward:'ACGT',reverse:'TGCA',targets:['selected-target']}],held=heldNext;heldNext=null;return {ok:true,json:async()=>held?held.promise:candidate};};
 let root,current,heldNext=null;
 try{
  const url=new URL('../src/PrimerPreparationFields.jsx',import.meta.url);
  let source=await readFile(url,'utf8');source=source.replace(/from\s+(['"])([^'"]+)\1/g,(_,quote,specifier)=>'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href));
  const {code}=await transform(`const native=globalThis[${JSON.stringify(key)}];\n`+source,{loader:'jsx',format:'esm',jsxFactory:'native'}),Fields=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
  let state={sequence:'ACGT'.repeat(100),start:1000,genome:'custom',chrom:'SIMULATED',source:'SIMULATED',sequenceRevision:{id:'r1'}},owner={};
  function Probe(){
   const [input,setInput]=useWorkspaceToolField('primer-roundtrip-'+serial,'optimization','primer','input','{"step":5,"unknown":9007199254740993,"duplicate":1,"duplicate":2}');
   const sourceContext={genome:state.genome,chrom:state.chrom,start:state.start,source:state.source,sourceVersion:null,sequenceRevision:'r1',workingSequence:state.sequence,selection:{start:50,end:60},strand:'-'};
   const fragmentBuffer=useOptimizerFragmentBuffer({workspaceId:'primer-roundtrip-'+serial,panelScope:'optimization',kind:'primer',input,userId:'primer-roundtrip',epoch:workspaceFieldStore.actorVersion(),sourceContext,enabled:buffered});
   const binding=useAnalysisBinding({workspaceId:'primer-roundtrip-'+serial,kind:'primer',state,selection:{start:50,end:60},input,setInput,primerPresentation:{writer:setInput,owner,sourceContext,fragments:buffered?fragmentBuffer:undefined}});
   current={input,binding,setInput,sourceContext};return React.createElement(Fields,{kind:'primer',input,owner,fragmentBuffer:buffered?fragmentBuffer:undefined,sourceContext:{...sourceContext,ownership:binding.ownership},presentationContext:binding.primerPresentationContext,presentationReceipt:binding.readPrimerPresentationReceipt(input),isPresentationCurrent:binding.isPrimerPresentationCurrent,onChange:(text,metadata)=>binding.edit(text,false,metadata)});
  }
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Probe)));
  const inputEntry=acquireToolField(workspaceFieldStore,'primer-roundtrip-'+serial,'optimization','primer','input','').entry;
  await run({get current(){return current;},requests,actor,inputListenerCount:()=>inputEntry.listeners.size,field:key=>host.snapshot().children.find(node=>node.props['data-primer-field']===key),change:async(key,value)=>{const field=host.snapshot().children.find(node=>node.props['data-primer-field']===key);await act(async()=>field.props.onChange({target:{value}}));},holdNext:()=>{let release;const promise=new Promise(resolve=>release=resolve);heldNext={promise};return release;},renderSource:async patch=>{state={...state,...patch};await act(async()=>root.render(React.createElement(Probe)));},renderOwner:async next=>{owner=next;await act(async()=>root.render(React.createElement(Probe)));},subscribeInput:fn=>workspaceFieldStore.subscribe(inputEntry,fn)});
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
test('exact same-value external store write retires display and literal old callback before render',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');const old=f.field('step').props.onChange,calls=f.requests.length;
 await act(async()=>{f.current.setInput(f.current.input);old({target:{value:'9'}});});assert.equal(JSON.parse(f.current.input).step,7);assert.equal(f.requests.length,calls);assert.equal(f.field('tmMax').props.value,'');
}));
test('held actual candidate receipt preserves unfinished field through clear and ready acknowledgements',()=>fixture(async f=>{
 await f.change('tmMax','-');const release=f.holdNext();await f.change('step','7');assert.equal(f.requests.length,2);assert.deepEqual(JSON.parse(f.current.input).candidates,[]);assert.equal(f.field('tmMax').props.value,'-');
 await act(async()=>release([{id:'SIMULATED-held-ready',forward:'ACGT',reverse:'TGCA'}]));assert.equal(JSON.parse(f.current.input).candidates[0].id,'SIMULATED-held-ready');assert.equal(f.field('tmMax').props.value,'-');
}));
test('source replacement retires display lineage and late prior preparation cannot revive it',()=>fixture(async f=>{
 await f.change('tmMax','-');const release=f.holdNext();await f.change('step','7');await f.renderSource({sequenceRevision:{id:'r2'},sequence:'TGCA'.repeat(100)});assert.equal(f.field('tmMax').props.value,'');const input=f.current.input;
 await act(async()=>release([{id:'SIMULATED-old-source-result'}]));assert.equal(f.current.input,input);assert.equal(f.field('tmMax').props.value,'');
}));
test('explicit relink/manual edit and actor retirement never inherit an old display token',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');await act(async()=>f.current.binding.link());assert.equal(f.field('tmMax').props.value,'');await f.change('tmMax','-');await act(async()=>f.current.binding.edit(f.current.input));assert.equal(f.field('tmMax').props.value,'');
 await f.change('tmMax','-');const old=f.field('step').props.onChange,calls=f.requests.length;await act(async()=>f.actor.retire());await act(async()=>old({target:{value:'9'}}));assert.equal(f.requests.length,calls);
}));
test('reentrant unmarked input replacement cannot borrow an owned publication bracket',()=>fixture(async f=>{
 await f.change('tmMax','-');let once=false;const remove=f.subscribeInput(()=>{if(once)return;once=true;const original=f.current.input;f.current.setInput('{"SIMULATED":"reentrant external"}');f.current.setInput(original);});
 try{await f.change('step','7');assert.equal(once,true);assert.equal(f.field('tmMax').props.value,'');}finally{remove();}
}));
test('owner ABA retires unfinished display and old actions without regenerating unchanged scientific source',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');const old=f.field('step').props.onChange,calls=f.requests.length,owner={};await f.renderOwner(owner);await f.renderOwner({});await f.renderOwner(owner);assert.equal(f.field('tmMax').props.value,'');await act(async()=>old({target:{value:'9'}}));assert.equal(f.requests.length,calls);assert.equal(JSON.parse(f.current.input).step,7);
}));
test('mutable binding source context revocation rejects old carried-field callback before commit',()=>fixture(async f=>{
 await f.change('tmMax','-');await f.change('step','7');const old=f.field('step').props.onChange,calls=f.requests.length;f.current.sourceContext.sequenceRevision='SIMULATED-replaced-before-commit';await act(async()=>old({target:{value:'9'}}));assert.equal(f.requests.length,calls);assert.equal(JSON.parse(f.current.input).step,7);
}));
test('actual input observers do not accumulate on owner changes and fully retire on unmount',async()=>{
 let count,guard,context;await fixture(async f=>{count=f.inputListenerCount;const initial=count();assert.ok(initial>=2,'actual tool-field subscription and lineage observer attached');for(let i=0;i<4;i++){await f.renderOwner({});assert.equal(count(),initial);}guard=f.current.binding.isPrimerPresentationCurrent;context=f.current.binding.primerPresentationContext;assert.equal(guard(context),true);});assert.equal(count(),0);assert.equal(guard(context),false);
});

test('private fragment buffer retains primer raw edits through actual clear and ready candidate publications',()=>fixture(async f=>{await f.change('tmMax','-');await f.change('step','7');assert.equal(JSON.parse(f.current.input).step,7);assert.equal(f.field('tmMax').props.value,'-');const original=f.current.input;await act(async()=>{f.current.setInput(original+' ');f.current.setInput(original);});assert.equal(f.field('tmMax').props.value,'');},{buffered:true}));
