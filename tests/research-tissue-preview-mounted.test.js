import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

async function fixture(run,{allowExplicitRun=false}={}){
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const actor='tissue-parent-user',workspaceId=`tissue-parent-preview-${allowExplicitRun}`,raw='{ "patient":{"budget":1500,"candidate_genes":[{"gene":"G1","prior":0.5}]},"config":{"budget":2000.5},"unknown":900719925474099312345 }',requests=[],exports=[],records=[];
 activateWorkspaceFieldActor(actor);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:tissue','input',null),raw);
 const props={workspaceId,actorId:actor,state:{...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'},onRecord(...args){if(!allowExplicitRun)throw Error('Readonly preparation must not record science');records.push(args);},onError:error=>{throw error;}};
 const services={initialFields:{kind:'tissue'},api:(path,body)=>{requests.push({path,body});if(body!==undefined){if(!allowExplicitRun)throw Error('Preview cannot submit');return Promise.resolve({status:'ok',method:'exact',metrics:{}});}return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(){}}};
 try{await mountedProviderUI('ResearchPanel.jsx',props,services,async f=>{
  await run({...f,raw,requests,exports,records});
 });}finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}

test('actual ResearchPanel routes tissue original input into actual owned preview and preserves raw export without Run',()=>fixture(async f=>{
  const preview=f.find(n=>n.type?.name==='TissuePreparationPreview');assert.ok(preview,'actual tissue readonly route must exist');assert.equal(preview.props.input,f.raw);assert.equal(preview.props.sourceContext.actorId,f.props().actorId);assert.equal(preview.props.sourceContext.kind,'tissue');
  const editor=f.find(n=>n.type==='textarea'&&n.props.id==='research-input');assert.equal(editor.props.value,f.raw);
  await f.act(async()=>preview.props.onExport(f.raw));assert.deepEqual(f.exports,[['tissue-input.json',f.raw]]);assert.ok(f.requests.every(r=>r.body===undefined));
  for(const label of ['Rare-disease reanalysis','Tissue & depth design','Adaptive nanopore sampling'])assert.ok(f.find(n=>n.type==='button'&&text(n).includes(label)),label);
}));

test('actual Research tissue numeric edits deny same-turn dirty Run then send exact effective override once',()=>fixture(async f=>{
 const nodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(f.state.tissueTree);return out;};
 const budget=()=>nodes().find(n=>n.props?.['data-tissue-field']==='budget'),run=()=>f.find(n=>n.type==='button'&&n.props.className==='primary run-solver');
 assert.ok(budget(),'actual child field must mount');assert.equal(run().props.disabled,false);const oldRun=run().props.onClick;
 await f.act(async()=>{budget().props.onChange({target:{value:'1e-'}});await oldRun();});assert.equal(f.requests.filter(r=>r.body!==undefined).length,0);assert.deepEqual(f.records,[]);assert.equal(run().props.disabled,true);
 await f.act(async()=>budget().props.onChange({target:{value:'2000.125'}}));await f.act(async()=>{const node=budget();node.props.onKeyDown({key:'Enter',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});});
 const expected=f.raw.replace('"budget":2000.5','"budget":2000.125');assert.equal(f.find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,expected);assert.equal(run().props.disabled,false);
 await f.act(async()=>run().props.onClick());const posts=f.requests.filter(r=>r.body!==undefined);assert.equal(posts.length,1);assert.ok(posts[0].path.endsWith('/research/tissue'));assert.deepEqual(posts[0].body.input,JSON.parse(expected));assert.equal(posts[0].body.input.patient.budget,1500);assert.equal(posts[0].body.computation.trigger,'user');assert.equal(f.records.length,1);assert.equal(f.records[0][1].manifest.id,posts[0].body.runId);
},{allowExplicitRun:true}));
test('actual Research candidate provider binds original private input write and refuses same-turn ABA',()=>fixture(async f=>{
 const preview=()=>f.find(node=>node.type?.name==='TissuePreparationPreview');
 assert.equal(typeof preview().props.readInputReceipt,'function');assert.equal(typeof preview().props.writeCandidateInput,'function');
 const receipt=preview().props.readInputReceipt(f.raw);assert.ok(receipt);
 const entry=workspaceFieldStore.acquire(f.props().workspaceId,'research:tool:tissue','input',null),write=preview().props.writeCandidateInput;
 await f.act(async()=>{workspaceFieldStore.set(entry,'{"foreign":true}');workspaceFieldStore.set(entry,f.raw);assert.equal(write(f.raw+' ',receipt).accepted,false);});
 const current=preview().props.readInputReceipt(f.raw),next=f.raw.replace('"prior":0.5','"prior":0.4');let answer;
 await f.act(async()=>{answer=preview().props.writeCandidateInput(next,current);});assert.equal(answer.accepted,true);assert.equal(workspaceFieldStore.receiptCurrent(answer.receipt),true);assert.equal(f.find(node=>node.type==='textarea'&&node.props.id==='research-input').props.value,next);
 assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
test('actual composed candidate prepares exact input and preserves original newRun ownership',()=>fixture(async f=>{
 const nodes=()=>{const out=[];function visit(node){if(!node||typeof node!=='object')return;out.push(node);for(const child of [node.props?.children].flat(Infinity))visit(child);}visit(f.state.tissueTree);return out;};
 const button=label=>nodes().find(node=>node.type==='button'&&(node.props?.['aria-label']===label||node.props.children===label)),field=key=>nodes().find(node=>node.props?.['data-tissue-candidate-field']===key),run=()=>f.find(node=>node.type==='button'&&node.props.className==='primary run-solver');
 const oldRun=run().props.onClick;await f.act(async()=>button('Inspect candidate row 1').props.onClick());
 await f.act(async()=>{field('min_reads').props.onChange({target:{value:'1e-'}});await oldRun();});assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
 const node=field('min_reads');await f.act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));
 await f.act(async()=>field('prior').props.onChange({target:{value:'0.4'}}));await f.act(async()=>field('prior').props.onBlur());
 const expected=f.raw.replace('"prior":0.5','"prior":0.4');assert.equal(f.find(node=>node.type==='textarea'&&node.props.id==='research-input').props.value,expected);
 await f.act(async()=>oldRun());assert.equal(f.requests.filter(row=>row.body!==undefined).length,0,'old unissued handler cannot borrow new input owner');
 await f.act(async()=>run().props.onClick());const posts=f.requests.filter(row=>row.body!==undefined);assert.equal(posts.length,1);assert.deepEqual(posts[0].body.input,JSON.parse(expected));assert.equal(posts[0].body.computation.trigger,'user');assert.equal(f.records.length,1);
},{allowExplicitRun:true}));
test('actual candidate provider role ABA cannot revive old write or notify callbacks',()=>fixture(async f=>{
 const preview=()=>f.find(node=>node.type?.name==='TissuePreparationPreview'),old=preview().props,receipt=old.readInputReceipt(f.raw);
 await f.render({mutationsAllowed:false});assert.equal(old.writeCandidateInput(f.raw+' ',receipt).accepted,false);assert.equal(old.onCandidateInputIntent(receipt),false);assert.equal(preview().props.readInputReceipt(f.raw),null);
 await f.render({mutationsAllowed:true});assert.equal(old.writeCandidateInput(f.raw+' ',receipt).accepted,false,'role restoration does not restore literal old provider owner');assert.ok(preview().props.readInputReceipt(f.raw));assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
test('actual candidate provider actor ABA retires old authority and restores only original actor input',()=>fixture(async f=>{
 const preview=()=>f.find(node=>node.type?.name==='TissuePreparationPreview'),old=preview().props,receipt=old.readInputReceipt(f.raw);
 await f.act(async()=>activateWorkspaceFieldActor(null));await f.act(async()=>activateWorkspaceFieldActor('tissue-parent-B'));await f.render({actorId:'tissue-parent-B'});
 assert.equal(old.writeCandidateInput(f.raw+' ',receipt).accepted,false);const b=f.find(node=>node.type==='textarea'&&node.props.id==='research-input').props.value;assert.notEqual(b,f.raw);assert.ok(preview().props.readInputReceipt(b));
 await f.act(async()=>activateWorkspaceFieldActor('tissue-parent-user'));await f.render({actorId:'tissue-parent-user'});assert.equal(old.writeCandidateInput(f.raw+' ',receipt).accepted,false);assert.equal(f.find(node=>node.type==='textarea'&&node.props.id==='research-input').props.value,f.raw);
 const current=preview().props.readInputReceipt(f.raw),next=f.raw.replace('"prior":0.5','"prior":0.45');let answer;await f.act(async()=>{answer=preview().props.writeCandidateInput(next,current);});assert.equal(answer.accepted,true);assert.equal(workspaceFieldStore.receiptCurrent(answer.receipt),true);assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
