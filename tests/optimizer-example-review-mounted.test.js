import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {tools,examples} from '../shared/examples.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

async function fixture(kind,run){
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const workspaceId='example-review-'+kind,actor='example-review-actor',raw='{ "privateUnknown":900719925474099312345, "manual":true }',requests=[],exports=[],intents=[];
 activateWorkspaceFieldActor(actor);
 const entry=workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,'input',raw);workspaceFieldStore.set(entry,raw);
 workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'SIMULATED'},onError(){},onInputIntent:()=>intents.push(true)},
 {initialFields:{kind},api:(path,body)=>{requests.push({path,body});return path==='/ancestry/classifier'?Promise.reject(Error('Metadata deliberately unavailable')):Promise.resolve([]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>run({...f,raw,requests,exports,intents,currentRaw:()=>workspaceFieldStore.value(entry)}));
 }finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
const button=(f,label)=>f.find(node=>node.type==='button'&&text(node)===label);
test('actual all18 examples require explicit review and cancel preserves exact imported bytes',async()=>{
 for(const [kind] of tools)await fixture(kind,async f=>{
   const request=button(f,'Replace with example')||button(f,'Reset example')||button(f,'Load synthetic population example');assert.ok(request,kind);
   const count=f.requests.length;await f.act(async()=>request.props.onClick());
   assert.equal(f.currentRaw(),f.raw,kind+' preview cannot replace raw input');assert.equal(f.intents.length,0);assert.equal(f.requests.length,count);
   const review=f.find(node=>node.props?.['aria-label']==='Example replacement review');assert.ok(review);
   assert.match(text(review),kind==='ancestry-classifier'?/empty.*configuration/i:/synthetic|demo/i);
   await f.act(async()=>button(f,'Cancel replacement').props.onClick());assert.equal(f.currentRaw(),f.raw);
   assert.equal(f.find(node=>node.props?.['aria-label']==='Example replacement review'),undefined);
 });
});
test('actual example confirm is one-shot; stale raw-input review cannot borrow a new review',()=>fixture('assembly',async f=>{
 await f.act(async()=>button(f,'Replace with example').props.onClick());const old=button(f,'Confirm replacement').props.onClick;
 const input=f.find(node=>node.type==='textarea'&&node.props?.id==='solver-input');
 await f.act(async()=>input.props.onChange({target:{value:'{"newUnknown":1}'}}));
 await f.act(async()=>old());assert.equal(f.currentRaw(),'{"newUnknown":1}');
 await f.act(async()=>button(f,'Replace with example').props.onClick());const confirm=button(f,'Confirm replacement').props.onClick;
 await f.act(async()=>{confirm();confirm();});assert.deepEqual(JSON.parse(f.currentRaw()),examples.assembly);
 assert.equal(f.intents.length,2,'one manual edit and one explicit replacement intent');
 assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
