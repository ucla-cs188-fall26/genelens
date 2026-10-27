import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value?.props?text(value.props.children):'';
async function fixture(run,{models=[],historical=false,post=null,computations=[],mutationsAllowed=true}={}){
 const id=++serial,key='__modelsChooser'+id,actorId='SIMULATED-model-actor-'+id,actor=createVerifiedToolActor(actorId),host=createMountedNativeHost(),requests=[],writes=[],errors=[],downloads=[],focuses=[],storage=new Map();
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,window:globalThis.window,storage:globalThis.localStorage,navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')},tails=new Map();
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,callback){const next=(tails.get(name)||Promise.resolve()).catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,next);return next.finally(()=>{if(tails.get(name)===next)tails.delete(name);});}}}});
 const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[]}}),work={id:'SIMULATED-models-'+id,state,structureEvidence:[]},before=structuredClone(work);
 let root,Panel,request=null,onAdmitted=null,currentActor=actorId,currentWork=work;const owner={};
 function Admission({children,request}){useLayoutEffect(()=>{const callback=onAdmitted;onAdmitted=null;callback?.();},[request]);return children;}
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const api=async(path,body)=>{requests.push({path,body});if(body!==undefined){writes.push({path,body});if(post)return post(path,body);throw Error('No computation authorized in task-choice fixture');}if(path.endsWith('/models'))return models;if(path.endsWith('/computation-policies'))return {policies:[],runs:computations};return [];};
 const service=createWorkspaceJobService({request:api,schedule:()=>({}),unschedule(){}});
 function Native({tag,...props}){useLayoutEffect(()=>{const ref=props.ref;if(!ref)return;const node=host.nodes.find(node=>node.props.ref===ref);assert.ok(node,'actual native field ref mounted');node.isConnected=true;node.disabled=props.disabled;node.focus=()=>focuses.push(node.props.id||node.props['aria-label']||node.props['data-scientific-destination']);const release=typeof ref==='function'?ref(node):(ref.current=node,undefined);return()=>{node.isConnected=false;if(typeof release==='function')release();else if(typeof ref==='function')ref(null);else ref.current=null;};});return host.create(tag,props);}
 const native=(type,props,...children)=>React.createElement(typeof type==='string'?Native:type,typeof type==='string'?{...props,tag:type}:props,...children);
 globalThis[key]={api,native,download:(...args)=>downloads.push(args),workspaceJobs:service,useWorkspaceJobs:workspace=>useSyncExternalStore(listener=>service.subscribe(workspace,listener),()=>service.snapshot(workspace))};
 async function compile(url){let source=await readFile(url,'utf8'),changes=[];for(const node of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){
  const path=node.source.value;let replacement;
  if(path==='lucide-react')replacement=node.specifiers.map(item=>`const ${item.local.name}=()=>null;`).join('');
  else if(path==='./api.js')replacement=`const {api,download}=globalThis[${JSON.stringify(key)}];`;
  else if(path==='./use-workspace-jobs.js')replacement=`const {workspaceJobs,useWorkspaceJobs}=globalThis[${JSON.stringify(key)}];`;
  else if(path.endsWith('.jsx')&&!['./TrainingDatasetPreview.jsx','./JobMonitoringControls.jsx','./ToolDraftStatus.jsx','./LegacyToolDraftRecovery.jsx','./RecoveredComputationRuns.jsx','./GenerationRecoveryQuarantines.jsx'].includes(path))replacement=node.specifiers.map(item=>`const ${item.local.name}=()=>null;`).join('');
  if(replacement!==undefined){changes.push({start:node.start,end:node.end,value:replacement});continue;}
  const target=path.startsWith('.')?new URL(path,url):null,href=target?(path.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:node.source.start,end:node.source.end,value:JSON.stringify(href)});
 }for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'})).code).toString('base64');}
 try{
  Panel=(await import(await compile(new URL('../src/TrainingPanel.jsx',import.meta.url)))).default;const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async()=>act(async()=>root.render(React.createElement(Admission,{request},React.createElement(ScientificDestinationProvider,{request,owner,open:true,panel:'training'},React.createElement(Panel,{work:currentWork,userId:currentActor,readOnly:historical,mutationsAllowed,replaySnapshot:historical?{key:'SIMULATED-past',revision:0,at:1}:null,onError:error=>errors.push(error),onCreate(){throw Error('No DNA creation authorized');}})))));
  const button=label=>host.nodes.find(node=>node.tag==='button'&&text(node.props.children).replace(/\s+/g,' ').trim()===label),field=id=>host.nodes.find(node=>node.props.id===id);
  if(computations.length)await service.refresh(work.id);
  await render();await run({snapshot:()=>service.snapshot(work.id),button,field,named:label=>host.nodes.find(node=>node.props['aria-label']===label),nodes:()=>host.nodes,requests,writes,errors,downloads,focuses,work,before,act,render,text:()=>host.nodes.map(node=>text(node.props.children)).join('\n'),refreshModels:async value=>{models=value;await act(async()=>service.refresh(work.id));},changeSource:async()=>{currentWork={...work,state:{...work.state,chrom:'SIMULATED-other-source'}};await render();},switchActor:async next=>{await act(async()=>{actor.activate(null);root.render(null);});request=null;currentActor=next;actor.activate(next);await render();},arrive:async(id,current=()=>true,afterAdmission=null)=>{request={id,token:{},isCurrent:current};onAdmitted=afterAdmission;await render();},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());service.dispose();actor.retire();await Promise.allSettled([...tails.values()]);if(prior.navigator)Object.defineProperty(globalThis,'navigator',prior.navigator);else delete globalThis.navigator;delete globalThis[key];for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,window:prior.window,localStorage:prior.storage}))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
}

test('actual Models task choice is explicit while all original field controllers and local drafts stay mounted',()=>fixture(async f=>{
 const prompt=f.field('pretrained-prompt'),config=f.field('training-config');assert.ok(prompt);assert.ok(config);assert.equal(f.writes.length,0);
 const header=()=>f.nodes().find(node=>node.props['data-model-heading-task']),context=()=>text(f.named('Model task context').props.children).trim();assert.match(text(header().props.children),/PRETRAINED LANGUAGE MODEL/);assert.equal(context(),'No training required');assert.doesNotMatch(text(header().props.children),/135M|LoRA|SmolLM2/);
 assert.ok(f.button('Use pretrained'),'explicit task choice is missing');assert.ok(f.button('Train'));assert.ok(f.button('Generate'));
 const reads=structuredClone(f.requests);await f.act(async()=>f.button('Train').props.onClick());assert.ok(f.field('pretrained-prompt')===prompt);assert.ok(f.field('training-config')===config);assert.equal(context(),'Dataset and training settings');assert.match(text(header().props.children),/FUNCTION → DNA TRAINING/);await f.act(async()=>f.button('Generate').props.onClick());assert.equal(context(),'Choose a completed model');assert.match(text(header().props.children),/UNAPPLIED DNA CANDIDATE/);assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
}));
test('actual Models header uses only the unique selected recorded base and removes it when metadata becomes unavailable or ambiguous',()=>fixture(async f=>{
 await f.arrive('models.generate');const context=()=>text(f.named('Model task context').props.children).trim();assert.equal(context(),'Recorded base: Recorded custom base');assert.doesNotMatch(context(),/SmolLM2|135M|LoRA/);await f.refreshModels([]);assert.equal(context(),'Selected model unavailable');await f.refreshModels([{id:'recorded-model',status:'complete',baseModel:'First source'},{id:'recorded-model',status:'complete',baseModel:'Other source'}]);assert.equal(context(),'Selected model is ambiguous');assert.deepEqual(f.writes,[]);assert.deepEqual(f.work,f.before);
},{models:[{id:'recorded-model',status:'complete',baseModel:'Recorded custom base'}]}));

test('actual train command keeps original field focus and identifies its selected task without new computation',()=>fixture(async f=>{
 await f.arrive('models.train');assert.deepEqual(f.focuses,['training-config']);assert.equal(f.writes.length,0);
 assert.equal(f.button('Train')?.props['aria-pressed'],true,'actual command lacks a visible selected-task state');
}));

test('actual active model blocks pretrained execution with the exact current cancellation reason',()=>fixture(async f=>{
 const run=f.button('Run pretrained model');assert.ok(run);assert.equal(run.props.disabled,true);assert.deepEqual(f.writes,[]);
 assert.ok(run.props['aria-describedby'],'disabled computation lacks its current blocking-operation reason');
 assert.match(f.text(),/SIMULATED-cancelling-run.*cancelling|cancelling.*SIMULATED-cancelling-run/);
},{models:[{id:'SIMULATED-cancelling-run',status:'cancelling',createdAt:1}]}));

test('historical Models excludes an actual cached live pretrained ledger and its live inspection/monitor actions',()=>fixture(async f=>{
 assert.equal(f.snapshot().computations.length,1,'real job service contains a live cached computation');
 assert.equal(f.snapshot().computations[0].id,'SIMULATED-live-pretrained');
 const reads=structuredClone(f.requests);assert.deepEqual(f.writes,[]);
 assert.doesNotMatch(f.text(),/SIMULATED-live-pretrained/,'historical view must not expose current pretrained ledger rows');
 assert.equal(f.button('Inspect recorded output'),undefined);
 assert.ok(f.nodes().filter(node=>node.tag==='button'&&['Stop monitoring','Resume monitoring'].includes(text(node.props.children))).every(node=>node.props.disabled===true),'only original disabled historical monitoring controls may remain');
 assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
},{historical:true,computations:[{id:'SIMULATED-live-pretrained',action:'pretrained',status:'completed',createdAt:1}]}));

test('actual three command arrivals reveal only their exact mounted task and manual admission cancels a pending request',()=>fixture(async f=>{
 const reads=structuredClone(f.requests),prompt=f.field('pretrained-prompt'),config=f.field('training-config');
 for(const [id,task,focus]of [['models.train','train','training-config'],['models.generate','generate','Desired function'],['models.pretrained','pretrained','pretrained-prompt']]){
  await f.arrive(id);assert.equal(f.nodes().find(node=>node.props['data-model-task']===task).props.hidden,false);
  assert.equal(f.nodes().filter(node=>node.props['data-model-task']&&node.props.hidden===false).length,1);assert.equal(f.focuses.at(-1),focus);
 }
 const focused=f.focuses.length;await f.arrive('models.generate',()=>true,()=>f.button('Use pretrained').props.onClick());
 assert.equal(f.button('Use pretrained').props['aria-pressed'],true);assert.equal(f.focuses.length,focused);
 await f.arrive('models.train',()=>false);assert.equal(f.button('Use pretrained').props['aria-pressed'],true);assert.equal(f.focuses.length,focused);
 assert.ok(f.field('pretrained-prompt')===prompt);assert.ok(f.field('training-config')===config);assert.deepEqual(f.requests,reads);assert.deepEqual(f.writes,[]);
}));

test('raw dataset bytes, preview page, generation temperature draft and native fields survive actual task transitions',()=>fixture(async f=>{
 const raw=JSON.stringify({steps:1,pairs:Array.from({length:27},(_,i)=>({function:'SIMULATED '+i,dna:'ACGT'})),validationPairs:[]}).replace(/}$/,',"unknown":9007199254740993,"duplicate":1,"duplicate":2}');
 await f.act(async()=>f.button('Train').props.onClick());const config=f.field('training-config');await f.act(async()=>config.props.onChange({target:{value:raw}}));
 const preview=f.named('Training dataset preview');preview.open=true;await f.act(async()=>preview.props.onToggle({target:preview,currentTarget:preview}));
 await f.act(async()=>f.named('Next pairs page').props.onClick());assert.deepEqual(f.nodes().filter(node=>node.props['data-training-row']==='pairs').map(node=>node.props['data-original-ordinal']),[26,27]);
 await f.act(async()=>f.button('Generate').props.onClick());const temperature=f.named('Generation temperature');await f.act(async()=>temperature.props.onChange({target:{value:'0.'}}));
 const reads=structuredClone(f.requests);await f.act(async()=>f.button('Use pretrained').props.onClick());await f.act(async()=>f.button('Train').props.onClick());
 assert.ok(f.field('training-config')===config);assert.equal(config.props.value,raw);assert.equal(preview.open,true);assert.deepEqual(f.nodes().filter(node=>node.props['data-training-row']==='pairs').map(node=>node.props['data-original-ordinal']),[26,27]);
 await f.act(async()=>f.button('Generate').props.onClick());assert.ok(f.named('Generation temperature')===temperature);assert.equal(temperature.props.value,'0.');assert.deepEqual(f.requests,reads);assert.deepEqual(f.writes,[]);assert.deepEqual(f.work,f.before);
}));

for(const operation of ['pretrained','train'])test(`issued ${operation} request retains its acknowledgement after task switch; old hidden initial handler cannot resubmit`,async()=>{
 let resolve;const gate=new Promise(done=>{resolve=done;});
 await fixture(async f=>{
  if(operation==='train')await f.act(async()=>f.button('Train').props.onClick());
  const label=operation==='train'?'Start supervised fine-tuning':'Run pretrained model',initial=f.button(label).props.onClick;let pending;
  await f.act(async()=>{pending=initial();});assert.equal(f.writes.length,1);const original=structuredClone(f.writes[0]);
  await f.act(async()=>f.button(operation==='train'?'Generate':'Train').props.onClick());await f.act(async()=>initial());assert.equal(f.writes.length,1);
  assert.match(f.text(),operation==='train'?/Supervised training request is pending/:/Pretrained response request is pending/);
  await f.act(async()=>{resolve(operation==='train'?{id:'SIMULATED-training-ack'}:{text:'SIMULATED original pretrained ACK',limitations:'SIMULATED fixture, no inference'});await pending;});
  assert.deepEqual(f.writes,[original]);assert.equal(f.button(operation==='train'?'Generate':'Train').props['aria-pressed'],true,'acknowledgement cannot switch tasks');
  if(operation==='pretrained'){assert.match(f.text(),/SIMULATED original pretrained ACK/);assert.ok(f.button('View pretrained response'));}
  assert.doesNotMatch(text(f.nodes().find(node=>node.props['aria-label']==='Model computation status')?.props.children),/pending/);assert.deepEqual(f.errors,[]);
 },{post:()=>gate});
});

test('issued durable generation retains its exact original identity and candidate after changing task',async()=>{
 let resolve,reached;const gate=new Promise(done=>{resolve=done;}),posted=new Promise(done=>{reached=done;});
 await fixture(async f=>{
  await f.act(async()=>f.button('Generate').props.onClick());let pending;
  await f.act(async()=>{pending=f.button('Generate DNA').props.onClick();await Promise.race([pending,posted]);});
  assert.equal(f.writes.length,1,'actual preparation/lock/dispatch reached');const original=structuredClone(f.writes[0]);assert.ok(original.body.computation.requestId);
  await f.act(async()=>f.button('Train').props.onClick());await f.act(async()=>{resolve({sequence:'GGTT',limitations:'SIMULATED candidate, not biological validation'});await pending;});
  assert.equal(f.button('Train').props['aria-pressed'],true);assert.deepEqual(f.writes,[original]);assert.match(f.text(),/Generation acknowledged/);assert.ok(f.button('View generation preparation and candidate'));
  await f.act(async()=>f.button('View generation preparation and candidate').props.onClick());assert.equal(f.button('Generate').props['aria-pressed'],true);assert.match(f.text(),/GGTT/);assert.deepEqual(f.work,f.before);assert.deepEqual(f.errors,[]);
 },{models:[{id:'SIMULATED-completed',status:'complete',createdAt:1}],post:()=>{reached();return gate;}});
});

test('current model-list retirement blocks only new generation and preserves an already-issued immutable ACK',async()=>{
 let resolve,reached;const gate=new Promise(done=>{resolve=done;}),posted=new Promise(done=>{reached=done;});
 await fixture(async f=>{
  await f.act(async()=>f.button('Generate').props.onClick());let pending;await f.act(async()=>{pending=f.button('Generate DNA').props.onClick();await Promise.race([pending,posted]);});assert.equal(f.writes.length,1);const original=structuredClone(f.writes[0]);
  await f.refreshModels([]);await f.act(async()=>{resolve({sequence:'GGTT',limitations:'SIMULATED preserved original ACK'});await pending;});
  assert.deepEqual(f.writes,[original]);assert.match(f.text(),/Generation acknowledged/);assert.match(f.text(),/GGTT/);assert.equal(f.button('Generate DNA').props.disabled,true);assert.match(f.text(),/selected completed model is unavailable/);assert.deepEqual(f.errors,[]);assert.deepEqual(f.work,f.before);
 },{models:[{id:'SIMULATED-completed',status:'complete',createdAt:1}],post:()=>{reached();return gate;}});
});

test('actual active run reasons follow loading/training/cancelling snapshots and clear without automatic computation',()=>fixture(async f=>{
 for(const status of ['loading','training','cancelling']){
  await f.refreshModels([{id:'SIMULATED-current-'+status,status,createdAt:1}]);const run=f.button('Run pretrained model');assert.equal(run.props.disabled,true);const description=f.nodes().find(node=>node.props.id===run.props['aria-describedby']);assert.ok(description);assert.match(text(description.props.children),new RegExp('SIMULATED-current-'+status+' is '+status));
  assert.equal(f.button('Start supervised fine-tuning').props.disabled,true);assert.equal(f.button('Generate DNA').props.disabled,true);
 }
 await f.refreshModels([]);assert.equal(f.button('Run pretrained model').props.disabled,false);assert.equal(f.button('Run pretrained model').props['aria-describedby'],undefined);assert.deepEqual(f.writes,[]);
}));

test('actual history command focuses its unavailable pretrained explanation without revealing a live conversation',()=>fixture(async f=>{
 await f.arrive('models.pretrained');assert.deepEqual(f.focuses,['models.pretrained']);assert.equal(f.button('Use pretrained').props['aria-pressed'],true);assert.equal(f.field('pretrained-prompt'),undefined);assert.match(f.text(),/No current conversation is shown or executed in replay/);assert.deepEqual(f.writes,[]);
},{historical:true}));

test('actual null-shell actor replacement and source change reject retained initial scientific callbacks',()=>fixture(async f=>{
 assert.equal(f.button('Run pretrained model').props.disabled,false);const pretrained=f.button('Run pretrained model').props.onClick;await f.act(async()=>f.button('Train').props.onClick());assert.equal(f.button('Start supervised fine-tuning').props.disabled,false);const train=f.button('Start supervised fine-tuning').props.onClick;
 await f.switchActor('SIMULATED-model-other');await f.act(async()=>pretrained());await f.act(async()=>train());assert.deepEqual(f.writes,[]);
 await f.act(async()=>f.button('Generate').props.onClick());assert.equal(f.button('Generate DNA').props.disabled,false);const generate=f.button('Generate DNA').props.onClick;await f.changeSource();await f.act(async()=>generate());assert.deepEqual(f.writes,[]);
 await f.unmount();await f.act(async()=>pretrained());assert.deepEqual(f.writes,[]);
},{models:[{id:'SIMULATED-completed',status:'complete',createdAt:1}]}));

test('actual viewer may choose and inspect every task while current permission reasons and callbacks deny all computations',()=>fixture(async f=>{
 for(const [task,action]of [['Use pretrained','Run pretrained model'],['Train','Start supervised fine-tuning'],['Generate','Generate DNA']]){
  await f.act(async()=>f.button(task).props.onClick());assert.equal(f.button(task).props['aria-pressed'],true);
  const button=f.button(action);assert.equal(button.props.disabled,true);const reason=f.nodes().find(node=>node.props.id===button.props['aria-describedby']);assert.ok(reason);assert.match(text(reason.props.children),/Edit permission is required/);
  await f.act(async()=>button.props.onClick());assert.deepEqual(f.writes,[]);
 }
 assert.deepEqual(f.work,f.before);assert.equal(f.downloads.length,0);
},{mutationsAllowed:false,models:[{id:'SIMULATED-completed',status:'complete',createdAt:1}]}));
