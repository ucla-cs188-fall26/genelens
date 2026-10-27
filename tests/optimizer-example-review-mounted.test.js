import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {initialState} from '../shared/model.js';
import {tools,examples} from '../shared/examples.js';
import {syntheticPopulationExample} from '../shared/population-readiness.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

async function fixture(kind,run){
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const workspaceId='example-review-'+kind,actor='example-review-actor',raw='{ "privateUnknown":900719925474099312345, "manual":true }',requests=[],exports=[],intents=[];
 activateWorkspaceFieldActor(actor);
 const entry=workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,'input',raw);workspaceFieldStore.set(entry,raw);
 workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'SIMULATED'},onError(){},onInputIntent:()=>intents.push(true)},
 {initialFields:{kind},api:(path,body)=>{requests.push({path,body});return path==='/ancestry/classifier'?Promise.reject(Error('Metadata deliberately unavailable')):Promise.resolve([]);},download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>run({...f,raw,requests,exports,intents,currentRaw:()=>workspaceFieldStore.value(entry),userIntent:()=>workspaceFieldStore.draftIntent(entry),readCurrentRaw:()=>workspaceFieldStore.value(workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,'input',raw)),writeRaw:value=>workspaceFieldStore.set(entry,value)}));
 }finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
const button=(f,label)=>f.find(node=>node.type==='button'&&text(node)===label);
test('actual all18 examples require explicit review and cancel preserves exact imported bytes',async()=>{
 for(const [kind] of tools)await fixture(kind,async f=>{
   const request=button(f,'Replace with example')||button(f,'Reset example')||button(f,'Load synthetic population example');assert.ok(request,kind);
   const checklist=f.find(node=>node.props?.['aria-label']==='Mode preparation checklist');assert.ok(checklist,kind+' actual checklist');assert.match(text(checklist),/not.*validated/i);
   const count=f.requests.length;await f.act(async()=>request.props.onClick());
   assert.equal(f.currentRaw(),f.raw,kind+' preview cannot replace raw input');assert.equal(f.intents.length,0);assert.equal(f.requests.length,count);
   const review=f.find(node=>node.props?.['aria-label']==='Example replacement review');assert.ok(review);
   assert.match(text(review),kind==='ancestry-classifier'?/empty.*configuration/i:/synthetic|demo/i);
   await f.act(async()=>button(f,'Cancel replacement').props.onClick());assert.equal(f.currentRaw(),f.raw);
   assert.equal(f.find(node=>node.props?.['aria-label']==='Example replacement review'),undefined);
   await f.act(async()=>button(f,'Replace with example').props.onClick());
   await f.act(async()=>button(f,'Export input before replacement').props.onClick());assert.equal(f.exports.at(-1)[1],f.raw);
   const confirm=button(f,'Confirm replacement').props.onClick;
   await f.act(async()=>{confirm();confirm();});
   assert.deepEqual(JSON.parse(f.currentRaw()),kind==='population-crispr'?syntheticPopulationExample(examples[kind]):examples[kind],kind+' preserves original mode-specific replacement');
   assert.equal(f.intents.length,1);assert.equal(f.userIntent(),'user-edit',kind+' explicit confirmed example is a deliberate input choice');assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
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
test('actual example notification reentrancy cannot confer replacement on a retired actor',()=>fixture('assembly',async f=>{
 await f.render({onInputIntent:()=>activateWorkspaceFieldActor(null)});
 await f.act(async()=>button(f,'Replace with example').props.onClick());
 await f.act(async()=>button(f,'Confirm replacement').props.onClick());
 assert.equal(f.currentRaw(),undefined,'retired actor cannot inspect original private entry');
 await f.act(async()=>activateWorkspaceFieldActor('example-review-actor'));assert.equal(f.readCurrentRaw(),f.raw);
 assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
test('literal example confirmation after unmount is inert',async()=>{
 let confirm,read;await fixture('assembly',async f=>{await f.act(async()=>button(f,'Replace with example').props.onClick());confirm=button(f,'Confirm replacement').props.onClick;read=f.currentRaw;});
 const before=read();confirm();assert.equal(read(),before);
});
test('actual store same-turn raw A to B to A cannot revive the original review',()=>fixture('assembly',async f=>{
 await f.act(async()=>button(f,'Replace with example').props.onClick());const old=button(f,'Confirm replacement').props.onClick;
 await f.act(async()=>{f.writeRaw('{"external":true}');f.writeRaw(f.raw);old();});
 assert.equal(f.currentRaw(),f.raw,'original raw equality cannot restore retired field authority');
 assert.equal(f.intents.length,0);assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
test('actual parent permission revocation at confirmation notification blocks replacement',()=>fixture('assembly',async f=>{
 await f.render({onInputIntent:()=>{f.renderSync({mutationsAllowed:false});assert.equal(button(f,'Replace with example').props.disabled,true,'actual permission-revoked render committed before returning');}});
 await f.act(async()=>button(f,'Replace with example').props.onClick());
 await f.act(async()=>button(f,'Confirm replacement').props.onClick());
 assert.equal(f.currentRaw(),f.raw);assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));
for(const failure of ['throw','reject'])test('actual notification '+failure+' retains original input and reports fixed local failure',()=>fixture('assembly',async f=>{
 await f.render({onInputIntent:()=>{if(failure==='throw')throw Error('private failure');return Promise.reject(Error('private failure'));}});
 await f.act(async()=>button(f,'Replace with example').props.onClick());
 await f.act(async()=>button(f,'Confirm replacement').props.onClick());
 assert.equal(f.currentRaw(),f.raw);assert.match(text(f.state.tree),/notification failed.*Original input was retained/);assert.ok(!text(f.state.tree).includes('private failure'));
}));
test('ordinary synchronous notification keeps confirmation synchronous',()=>fixture('assembly',async f=>{
 await f.act(async()=>button(f,'Replace with example').props.onClick());const confirm=button(f,'Confirm replacement').props.onClick;
 await f.act(async()=>{confirm();assert.deepEqual(JSON.parse(f.currentRaw()),examples.assembly);});
}));
test('held notification cannot consume a newer independent review',()=>fixture('assembly',async f=>{
 let release,pending;await f.render({onInputIntent:()=>new Promise(resolve=>{release=resolve;})});
 await f.act(async()=>button(f,'Replace with example').props.onClick());const confirm=button(f,'Confirm replacement').props.onClick;
 await f.act(async()=>{pending=confirm();});assert.equal(f.currentRaw(),f.raw);
 await f.act(async()=>button(f,'Replace with example').props.onClick());
 await f.act(async()=>{release();await pending;});assert.equal(f.currentRaw(),f.raw);assert.ok(button(f,'Confirm replacement'));
}));
for(const retirement of ['readonly','source','raw precommit','actor ABA'])test('actual example confirmation retires on '+retirement,()=>fixture('assembly',async f=>{
 await f.act(async()=>button(f,'Replace with example').props.onClick());const old=button(f,'Confirm replacement').props.onClick;
 if(retirement==='readonly')await f.render({readOnly:true});
 if(retirement==='source')await f.render({state:{...f.props().state,chrom:'other-source'}});
 if(retirement==='raw precommit')await f.act(async()=>{f.writeRaw('{"changed":1}');old();});
 if(retirement==='actor ABA')await f.act(async()=>{activateWorkspaceFieldActor(null);activateWorkspaceFieldActor('other');activateWorkspaceFieldActor('example-review-actor');});
 const before=f.currentRaw(),count=f.intents.length;await f.act(async()=>old());
 assert.equal(f.currentRaw(),before);assert.equal(f.intents.length,count);assert.equal(f.requests.filter(row=>row.body!==undefined).length,0);
}));

