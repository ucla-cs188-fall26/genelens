import test from 'node:test';import assert from 'node:assert/strict';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';import {initialState} from '../shared/model.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {patchGuideDatasetField} from '../shared/guide-dataset-fields.js';
async function fixture(kind,run){
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const actor='guide-parent-actor',workspaceId='guide-parent-'+kind,raw='{ "maxGuides":96, "privateUnknown":900719925474099312345, "targets":["a"], "candidates":[] }',requests=[],intents=[];
 activateWorkspaceFieldActor(actor);const entry=workspaceFieldStore.acquire(workspaceId,'optimization:tool:'+kind,'input',raw);workspaceFieldStore.set(entry,raw);workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'optimization','ownership:'+kind,{}),{$dataset:'user-supplied'});
 try{await mountedProviderUI('OptimizationPanel.jsx',{workspaceId,annotationUserId:actor,state:{...initialState(),sequence:'AACCGG',reference:'AACCGG',genome:'custom',chrom:'SIMULATED'},selection:{start:0,end:6},onError(){},onInputIntent:()=>intents.push(true)},
 {initialFields:{kind},api:(path,body)=>{requests.push({path,body});return Promise.resolve([]);},download(){},useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>run({...f,raw,requests,intents,read:()=>workspaceFieldStore.value(entry),write:value=>workspaceFieldStore.set(entry,value),form:()=>f.find(node=>node.type?.name==='GuidePreparationFields'),datasetForm:()=>f.find(node=>node.type?.name==='GuideDatasetFields')}));
 }finally{activateWorkspaceFieldActor(null);if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr'])test(`${kind} actual parent guide form updates exact private input without a solver request`,()=>fixture(kind,async f=>{
 const form=f.form();assert.ok(form);assert.equal(form.props.readOnly,false);assert.equal(form.props.inputScope.isCurrent(),true);const next=f.raw.replace('"maxGuides":96','"maxGuides":7');await f.act(async()=>form.props.onChange(next,()=>true));assert.equal(f.read(),next);assert.equal(f.intents.length,1);assert.equal(f.requests.filter(request=>request.body!==undefined).length,0);
}));
test('actual original private receipt detects same-turn raw ABA before a React update',()=>fixture('crispr',async f=>{
 const old=f.form().props;await f.act(async()=>{f.write('{"external":true}');f.write(f.raw);await old.onChange('{"maxGuides":7}',()=>true);});assert.equal(f.read(),f.raw);assert.equal(f.intents.length,0);assert.equal(f.requests.length,0);
}));
test('actual notification permission retirement cannot confer guide input mutation',()=>fixture('crispr',async f=>{
 await f.render({onInputIntent:()=>f.renderSync({mutationsAllowed:false})});const old=f.form().props;await f.act(async()=>old.onChange('{"maxGuides":7}',()=>true));assert.equal(f.read(),f.raw);assert.equal(f.requests.length,0);assert.equal(f.form().props.readOnly,true);
}));
test('held notification cannot update a later original field receipt',()=>fixture('crispr',async f=>{
 let release,pending;await f.render({onInputIntent:()=>new Promise(resolve=>{release=resolve;})});const old=f.form().props;await f.act(async()=>{pending=old.onChange('{"maxGuides":7}',()=>true);});await f.act(async()=>{f.write('{"external":true}');f.write(f.raw);release();await pending;});assert.equal(f.read(),f.raw);assert.equal(f.requests.length,0);
}));
for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr'])test(`${kind} actual dataset form shares original receipt and updates only target coverage without Run`,()=>fixture(kind,async f=>{
 const original=f.datasetForm().props;assert.equal(original.inputScope,f.form().props.inputScope);const patch=patchGuideDatasetField(f.raw,kind,'targets',0,'coverage','3');assert.equal(patch.ok,true);await f.act(async()=>original.onChange(patch.text,()=>true));assert.equal(f.read(),patch.text);assert.equal(JSON.parse(f.read()).targets[0].coverage,3);assert.ok(f.read().includes('900719925474099312345'));assert.equal(f.intents.length,1);assert.equal(f.requests.length,0);
}));
