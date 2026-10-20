import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState,applyAction} from '../shared/model.js';
import {restoreComputationManifest} from '../shared/analysis-run.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';

const label=node=>text(node).replace(/\s+/g,' ').trim();
const button=(f,name)=>{const item=f.find(node=>node.type==='button'&&label(node)===name);assert.ok(item,name);return item;};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
let serial=0;
const source=()=>applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'original',start:0,sequence:'ACGTACGT'}});

async function pretrained(run){
 const prior={window:globalThis.window,storage:globalThis.localStorage,navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')},values=new Map(),tails=new Map();
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,callback){const pending=(tails.get(name)||Promise.resolve()).catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,pending);return pending.finally(()=>{if(tails.get(name)===pending)tails.delete(name);});}}}});
 const id='pretrained-intent-'+(++serial),state=source(),errors=[],exports=[],requests=[],gates=[],runs=[{id:'old-A',action:'pretrained',status:'completed',createdAt:1}],snapshot={...runs[0],output:{text:'Original A',mode:'chat'}};
 const services={api:async(path,body)=>{requests.push({path,body});if(path.endsWith('/pretrained-generate'))return {text:'New B',mode:body.mode};if(path.endsWith('/old-A')){const gate=deferred();gates.push(gate);return gate.promise;}throw Error('Unexpected controlled request '+path);},download:(name,data)=>exports.push({name,data}),workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models:[],computations:runs})};
 try{await mountedProviderUI('TrainingPanel.jsx',{userId:'actor',work:{id,state},onError:message=>errors.push(message),onCreate(){assert.fail('No DNA application');}},services,async parent=>{
  const props=()=>parent.find(node=>node.props.action==='pretrained'&&node.props.onRestore).props;
  await mountedProviderUI('RecoveredComputationRuns.jsx',props(),services,async child=>run({parent,child,props,gates,snapshot,errors,exports,requests}));
 });}finally{gates.forEach(gate=>gate.resolve(snapshot));await Promise.allSettled([...tails.values()]);if(prior.window===undefined)delete globalThis.window;else globalThis.window=prior.window;if(prior.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior.storage;if(prior.navigator)Object.defineProperty(globalThis,'navigator',prior.navigator);else delete globalThis.navigator;}
}

test('actual pretrained history initial GET cannot overwrite a newer completed response; independent export survives',async()=>{
 await pretrained(async f=>{
  let old,exporting;await f.child.act(async()=>{old=button(f.child,'Inspect recorded output').props.onClick();exporting=button(f.child,'Export immutable run').props.onClick();});assert.equal(f.gates.length,2);
  await f.parent.act(async()=>{const run=button(f.parent,'Run pretrained model');assert.equal(run.props.disabled,false);await run.props.onClick();});
  f.gates.forEach(gate=>gate.resolve(f.snapshot));await f.child.act(async()=>{await old;await exporting;});
  assert.ok(f.parent.find(node=>node.props.result?.text==='New B'));assert.equal(f.parent.find(node=>node.props.result?.text==='Original A'),undefined);assert.deepEqual(JSON.parse(f.exports[0].data),f.snapshot);assert.deepEqual(f.errors,[]);
 });
});

test('actual pretrained clear, prompt and mode ABA retire an earlier history GET without reviving its result',async()=>{
 for(const action of ['clear','prompt','mode','actor','replay'])await pretrained(async f=>{
  await f.parent.act(async()=>button(f.parent,'Run pretrained model').props.onClick());
  let pending;await f.child.act(async()=>{pending=button(f.child,'Inspect recorded output').props.onClick();});
  if(action==='clear')await f.parent.act(async()=>button(f.parent,'Clear pretrained conversation').props.onClick());
  if(action==='prompt'){const prompt=()=>f.parent.find(node=>node.props.id==='pretrained-prompt');const original=prompt().props.value;await f.parent.act(async()=>prompt().props.onChange({target:{value:'Different prompt'}}));await f.parent.act(async()=>prompt().props.onChange({target:{value:original}}));}
  if(action==='mode'){const mode=()=>f.parent.find(node=>node.props.id==='pretrained-mode');await f.parent.act(async()=>mode().props.onChange({target:{value:'base'}}));await f.parent.act(async()=>mode().props.onChange({target:{value:'chat'}}));}
  if(action==='actor')await f.parent.render({userId:'different-actor'});
  if(action==='replay')await f.parent.render({readOnly:true,replaySnapshot:{key:'historical'}});
  if(action!=='replay')await f.child.render(f.props());
  f.gates[0].resolve(f.snapshot);await f.child.act(async()=>pending);assert.equal(f.parent.find(node=>node.props.result?.text==='Original A'),undefined);assert.deepEqual(f.errors,[]);
 });
});

async function tool(action,run){
 const workspaceId='tool-history-'+(++serial),kind=action==='optimization'?'motif':'rare',file=action==='optimization'?'OptimizationPanel.jsx':'ResearchPanel.jsx',state=source(),errors=[],inspected=[],recorded=[],exports=[],reads=[],manifests=[],requests=[];
 const runs=['old-A','old-B'].map(id=>({id,action,status:'completed',createdAt:1})),snapshots=Object.fromEntries(runs.map(record=>[record.id,{...record,workspaceId,userId:'actor',provider:action==='optimization'?'local-optimizer':'local-research',input:{kind,input:{sequence:'ACGTACGT',pattern:'AC',marker:record.id}},output:{status:'completed',marker:record.id,metrics:{}}}]));
 let holdReads=true,holdManifests=false,notices=0;
 const services={initialFields:{kind},api:async(path,body)=>{requests.push({path,body});if(path==='/research/artifacts')return [];if(path.endsWith('/computation-policies'))return {runs:[]};const record=runs.find(record=>path.endsWith('/'+record.id));if(record){if(holdReads){const gate=deferred();reads.push({id:record.id,...gate});return gate.promise;}return snapshots[record.id];}if(path.startsWith('/optimize/')||path.includes('/research/'))return {status:'completed',marker:'new-run',metrics:{}};throw Error('Unexpected controlled request '+path);},restoreComputationManifest:async record=>{const actual=await restoreComputationManifest(record);if(holdManifests){const gate=deferred();manifests.push({id:record.id,...gate});await gate.promise;}return actual;},download:(name,data)=>exports.push({name,data}),workspaceJobs:{async refresh(){}},useWorkspaceJobs:()=>({computations:runs})};
 const props={state,workspaceId,workspaceRevision:1,historyToken:{eventCount:1,headEventId:'source'},annotationUserId:'actor',actorId:'actor',onError:message=>errors.push(message),onRecord:async(...args)=>{recorded.push(args);},onInputIntent:()=>{notices++;},onInspectRun:(manifest,result)=>inspected.push({manifest,result})};
 await mountedProviderUI(file,props,services,async parent=>{
  const childProps=()=>parent.find(node=>node.props.action===action&&node.props.onRestore).props;
  await mountedProviderUI('RecoveredComputationRuns.jsx',childProps(),services,async child=>run({parent,child,childProps,snapshots,reads,manifests,inspected,recorded,errors,exports,requests,notices:()=>notices,kind,choices:action==='optimization'?tools:researchProjects,runName:action==='optimization'?'Run optimization':'Run research model',readNow:()=>{holdReads=false;},holdManifests:()=>{holdManifests=true;}}));
 });
}

for(const action of ['optimization','research']){
 test(`actual ${action} initial history GET retires for newer run and input/tool ABA`,async()=>{
  for(const boundary of ['run','input','kind','actor','replay'])await tool(action,async f=>{
   let old;await f.child.act(async()=>{old=button(f.child,'Inspect recorded output').props.onClick();});assert.equal(f.reads.length,1);assert.equal(f.notices(),1,'Actual click notifies once before its first GET');
   if(boundary==='run')await f.parent.act(async()=>{const run=button(f.parent,f.runName);assert.equal(run.props.disabled,false);await run.props.onClick();});
   if(boundary==='input'){const input=()=>f.parent.find(node=>node.type==='textarea');const original=input().props.value;await f.parent.act(async()=>input().props.onChange({target:{value:'{"marker":"new input"}'}}));await f.parent.act(async()=>input().props.onChange({target:{value:original}}));}
   if(boundary==='kind'){const other=action==='optimization'?f.choices.find(([id])=>id==='codon'):f.choices.find(([id])=>id!==f.kind);await f.parent.act(async()=>button(f.parent,other[1]).props.onClick());await f.parent.act(async()=>button(f.parent,f.choices.find(([id])=>id===f.kind)[1]).props.onClick());}
   if(boundary==='actor')await f.parent.render({annotationUserId:'other',actorId:'other'});
   if(boundary==='replay')await f.parent.render({readOnly:true,replayRevision:1});
   f.reads[0].resolve(f.snapshots[f.reads[0].id]);await f.child.act(async()=>old);
   assert.equal(f.inspected.some(item=>item.result.marker==='old-B'),false);assert.equal(f.inspected.some(item=>item.result.marker==='old-A'),false);assert.deepEqual(f.errors,[]);
   if(boundary==='run'){
    const newer=f.inspected.find(item=>item.result.marker==='new-run');assert.ok(newer,'Actual successful newer computation publishes its result');assert.equal(newer.manifest.status,'completed');assert.notEqual(newer.manifest.id,'old-A');assert.notEqual(newer.manifest.id,'old-B');
    assert.equal(f.recorded.length,1);assert.equal(f.recorded[0][1].manifest.id,newer.manifest.id);assert.equal(f.recorded[0][1].result.marker,'new-run');
    const exporting=f.parent.find(node=>node.type==='button'&&node.props['aria-label']===(action==='optimization'?'Export solution':'Export research result'));assert.ok(exporting);exporting.props.onClick();const displayed=JSON.parse(f.exports.at(-1).data);assert.equal(displayed.result.marker,'new-run');assert.equal(displayed.manifest.id,newer.manifest.id);
    const submitted=f.requests.find(item=>item.path.startsWith('/optimize/')||item.body&&item.path.includes('/research/'));assert.ok(submitted);if(action==='optimization'){assert.equal(submitted.body.computation.requestId,newer.manifest.id);assert.equal(submitted.body.computation.invocation.workspaceRevision,1);assert.equal(submitted.body.computation.invocation.headEventId,'source');}
   }
  });
 });

 test(`actual ${action} rechecks reverse inspections after real manifest restoration and normally publishes newest original`,async()=>{
  await tool(action,async f=>{
   f.readNow();const controls=f.child.all(node=>node.type==='button'&&label(node)==='Inspect recorded output');let first,second;
   await f.child.act(async()=>controls[1].props.onClick());assert.deepEqual(f.inspected.map(item=>item.result.marker),['old-A'],'Normal original inspection remains usable');f.inspected.length=0;f.holdManifests();
   await f.child.act(async()=>{first=controls[1].props.onClick();await Promise.resolve();});
   // The wrapper gates completion only AFTER the real manifest hash/source
   // restoration, never substitutes a fabricated ownership outcome.
   for(let turn=0;!f.manifests.length&&turn<100;turn++)await f.child.act(async()=>{await new Promise(resolve=>setImmediate(resolve));});assert.equal(f.manifests.length,1,'First real manifest restoration reached its controlled completion gate');
   await f.child.act(async()=>{second=controls[0].props.onClick();});
   for(let turn=0;f.manifests.length<2&&turn<100;turn++)await f.child.act(async()=>{await new Promise(resolve=>setImmediate(resolve));});assert.equal(f.manifests.length,2,'Second real manifest restoration reached its controlled completion gate');
   f.manifests.find(item=>item.id==='old-B').resolve();await f.child.act(async()=>second);f.manifests.find(item=>item.id==='old-A').resolve();await f.child.act(async()=>first);
   assert.deepEqual(f.inspected.map(item=>item.result.marker),['old-B']);assert.equal(f.inspected[0].manifest.id,'old-B');assert.equal(f.inspected[0].manifest.inputs.marker,'old-B');assert.equal(f.notices(),3,'Each deliberate history click notifies once, including the already-inspected A to B flow');assert.deepEqual(f.errors,[]);
   const exporting=f.parent.find(node=>node.type==='button'&&node.props['aria-label']===(action==='optimization'?'Export solution':'Export research result'));assert.ok(exporting);exporting.props.onClick();assert.equal(JSON.parse(f.exports[0].data).manifest.id,'old-B');
  });
 });
}
