import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
let serial=0;
const raw='{ "config":{"genome_size":100,"prefix":800},"hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":10,"end":20},{"kind":"inversion","start":40,"end":50}],"truth":2,"policy":"sv_information","unknown":900719925474099312345 }';
async function fixture(run,{allowRun=false,input=raw}={}){
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const actorId='nano-parent-user',workspaceId=`nano-parent-${++serial}`,requests=[],exports=[],records=[];
 activateWorkspaceFieldActor(actorId);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:nanopore','input',null),input);
 const props={actorId,workspaceId,state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'},onRecord(...args){if(!allowRun)throw Error('Preparation cannot record');records.push(args);},onError:error=>{throw error;}};
 const services={initialFields:{kind:'nanopore'},api:(path,body)=>{requests.push({path,body});if(body!==undefined){if(!allowRun)throw Error('Preparation cannot submit');return Promise.resolve({status:'ok',metrics:{},trace:[],reads:[],breakpoint_coverage:[],hypotheses:[],synthetic_reference:{length:100,sequence_available:false}});}return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(){}}};
 try{await mountedProviderUI('ResearchPanel.jsx',props,services,async f=>{
  const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(f.state.nanoporeTree);return out;};
  await run({...f,raw:input,requests,exports,records,nodes,field:key=>nodes().find(n=>n.props?.['data-nanopore-field']===key),action:key=>nodes().find(n=>n.props?.['data-nanopore-action']===key)});
 });}finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
test('actual Research nanopore route mounts owned full preparation and keeps original raw export without Run',()=>fixture(async f=>{
 const child=f.find(n=>n.type?.name==='NanoporePreparation');assert.ok(child,'actual nanopore structured route required');assert.equal(child.props.input,f.raw);assert.equal(child.props.sourceContext.kind,'nanopore');assert.ok(f.field('prefix'),'actual child body must mount');
 await f.act(async()=>f.action('export').props.onClick());assert.deepEqual(f.exports,[['nanopore-input.json',f.raw]]);assert.ok(f.requests.every(r=>r.body===undefined));
 for(const label of ['Rare-disease reanalysis','Tissue & depth design','Adaptive nanopore sampling'])assert.ok(f.find(n=>n.type==='button'&&text(n).includes(label)));
}));
test('actual Research nanopore new Run waits for raw fields and explicit truth-preserving review',()=>fixture(async f=>{
 assert.ok(f.field('prefix'),'real child must mount');const run=()=>f.find(n=>n.type==='button'&&n.props.className==='primary run-solver'),oldRun=run().props.onClick;
 await f.act(async()=>{f.field('prefix').props.onChange({target:{value:'1e-'}});await oldRun();});assert.equal(f.requests.filter(r=>r.body!==undefined).length,0);assert.equal(run().props.disabled,true);
 await f.act(async()=>f.field('prefix').props.onChange({target:{value:'800.5'}}));await f.act(async()=>{const node=f.field('prefix');node.props.onKeyDown({key:'Enter',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});});
 await f.act(async()=>f.action('delete:0').props.onClick());assert.equal(f.requests.filter(r=>r.body!==undefined).length,0);assert.equal(run().props.disabled,true);await f.act(async()=>f.action('confirm-delete').props.onClick());assert.equal(run().props.disabled,false);
 await f.act(async()=>oldRun());assert.equal(f.requests.filter(r=>r.body!==undefined).length,0,'old unissued input cannot borrow new prepared input');
 const input=f.find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,value=JSON.parse(input);assert.equal(value.truth,1);assert.equal(value.hypotheses[1].kind,'inversion');assert.equal(value.config.prefix,800.5);assert.ok(input.includes('"unknown":900719925474099312345'));
 await f.act(async()=>run().props.onClick());const posts=f.requests.filter(r=>r.body!==undefined);assert.equal(posts.length,1);assert.ok(posts[0].path.endsWith('/research/nanopore'));assert.deepEqual(posts[0].body.input,value);assert.equal(posts[0].body.computation.trigger,'user');assert.equal(f.records.length,1);assert.equal(f.records[0][1].manifest.id,posts[0].body.runId);
},{allowRun:true}));

test('actual Research local new-set truth Enter and Escape keep the pending addition and original Run blocked',()=>fixture(async f=>{
 const run=()=>f.find(n=>n.type==='button'&&n.props.className==='primary run-solver'),heldRun=run().props.onClick;
 await f.act(async()=>f.action('add').props.onClick());for(const [key,value] of [['kind','deletion'],['target','3-5'],['explicitTruth','0']])await f.act(async()=>f.field('$new:'+key).props.onChange({target:{value}}));
 let node=f.field('$new:explicitTruth');assert.equal(typeof node.props.onKeyDown,'function');await f.act(async()=>{node.props.onKeyDown({key:'Enter',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});await heldRun();});assert.equal(run().props.disabled,true);assert.ok(f.action('confirm-add'));assert.equal(f.find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,f.raw);
 await f.act(async()=>f.field('$new:explicitTruth').props.onChange({target:{value:'-'}}));node=f.field('$new:explicitTruth');await f.act(async()=>{node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});await heldRun();});assert.equal(f.field('$new:explicitTruth').props.value,'0');assert.ok(f.action('confirm-add'));assert.equal(run().props.disabled,true);assert.ok(f.requests.every(request=>request.body===undefined));assert.deepEqual(f.records,[]);
 await f.act(async()=>f.action('cancel-add').props.onClick());assert.equal(f.action('confirm-add'),undefined);assert.equal(f.find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,f.raw);assert.ok(f.requests.every(request=>request.body===undefined));
},{input:'{ "config":{"genome_size":100},"hypotheses":[],"unknown":900719925474099312345 }'}));
