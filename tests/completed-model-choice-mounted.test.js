import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

const record=(id,hash='a')=>({id,status:'complete',createdAt:1,completedAt:2,baseModel:'Recorded base',manifest:{modelVersion:'Recorded base + LoRA',inputHash:hash.repeat(64),inputs:{name:'NOT A MODEL NAME',pairs:[{function:'private function',dna:'ACGT'},{function:'other',dna:'TGCA'}],validationPairs:[]}},metrics:{steps:20,pairs:2,validationPairs:0,baseModelRevision:'revision-'+id}});
async function fixture(run,{historical=null}={}){
 const prior={storage:globalThis.localStorage,window:globalThis.window},storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.window=new EventTarget();
 let models=[record('model-A'),record('model-B','b'),{...record('not-complete'),status:'failed'}];const posts=[],exports=[],errors=[],raw=' {"unknown":9007199254740993,"pairs":[]} ';
 try{
  await mountedProviderUI('TrainingPanel.jsx',{actorId:'choice-actor',userId:'choice-actor',work:{id:'model-choice',state:{...initialState(),...(historical?{models:[historical]}:{})}},readOnly:!!historical,replaySnapshot:historical?{key:'past',revision:0,at:1}:null,onError:error=>errors.push(error),onCreate:()=>assert.fail('No candidate creation')},{initialFields:{modelId:'model-A',config:raw},api:async(path,body)=>{if(body!==undefined)posts.push({path,body});return [];},download:(name,value)=>exports.push({name,value}),workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models,computations:[]})},async f=>{
   const selector=()=>f.find(node=>node.type==='select'&&node.props['aria-label']==='Trained model'),metadata=()=>f.find(node=>node.props['aria-label']==='Selected completed model metadata');
   await f.act(async()=>f.find(node=>node.type==='button'&&text(node).trim()==='Generate').props.onClick());
   await run({...f,selector,metadata,posts,exports,errors,raw,storage,replaceModels:async next=>{models=next;await f.render({});}});
  });
 }finally{if(prior.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior.storage;if(prior.window===undefined)delete globalThis.window;else globalThis.window=prior.window;}
}

test('actual chooser distinguishes same-date/same-steps original IDs and selected metadata follows exact current record without Run',()=>fixture(async f=>{
 const options=f.selector().children.filter(node=>node?.type==='option'&&node.props.value);assert.deepEqual(options.map(node=>node.props.value),['model-A','model-B']);assert.ok(options.every(node=>text(node).includes(node.props.value)));
 assert.ok(f.metadata(),'Selected original metadata is visible');assert.match(text(f.metadata()),/revision-model-A/);assert.ok(text(f.metadata()).includes('a'.repeat(64)));assert.doesNotMatch(text(f.metadata()),/NOT A MODEL NAME|private function/);
 await f.act(async()=>f.selector().props.onChange({target:{value:'model-B'}}));assert.equal(f.selector().props.value,'model-B');assert.match(text(f.metadata()),/revision-model-B/);assert.ok(text(f.metadata()).includes('b'.repeat(64)));assert.equal(text(f.metadata()).includes('a'.repeat(64)),false);
 await f.act(async()=>f.find(node=>node.type==='button'&&text(node).trim()==='Train').props.onClick());
 const exportButton=f.find(node=>node.type==='button'&&text(node).trim()==='Export dataset');await f.act(async()=>exportButton.props.onClick());assert.deepEqual(f.exports,[{name:'function-dna-dataset.json',value:f.raw}]);assert.deepEqual(f.posts,[]);assert.deepEqual(f.errors,[]);
}));

for(const restore of [false,true])test(`retained Generate admission is retired by current model source replacement${restore?' and A→B→A return':''}`,()=>fixture(async f=>{
 const retained=f.find(node=>node.type==='button'&&text(node).trim()==='Generate DNA').props.onClick;await f.replaceModels([]);if(restore)await f.replaceModels([record('model-A')]);const before=[...f.storage];await f.act(async()=>retained());assert.deepEqual(f.posts,[]);assert.deepEqual(f.errors,[],'a retired callback must stop before preparing or reporting a fresh scientific submission');assert.deepEqual([...f.storage],before);
}));

test('optional model metadata remains unknown without disabling a unique completed model',()=>fixture(async f=>{
 await f.replaceModels([{id:'model-A',status:'complete'}]);assert.match(text(f.metadata()),/Unavailable/);assert.equal(f.find(node=>node.type==='button'&&text(node).trim()==='Generate DNA').props.disabled,false);assert.deepEqual(f.posts,[]);
}));

test('current replacement/missing/duplicate records never retain obsolete selected metadata or invent unknown counts',()=>fixture(async f=>{
 await f.replaceModels([{id:'model-A',status:'complete',createdAt:1}]);assert.match(text(f.metadata()),/Unavailable/);assert.doesNotMatch(text(f.metadata()),/revision-model-A|Invalid Date/);
 await f.replaceModels([{id:'model-A',status:'complete',metrics:{pairs:0,validationPairs:0,steps:0}}]);assert.match(text(f.metadata()),/Training pairs:\s+0/);assert.match(text(f.metadata()),/Validation pairs:\s+0/);
 await f.replaceModels([]);assert.match(text(f.metadata()),/unavailable/i);assert.doesNotMatch(text(f.metadata()),/revision-model-A/);
 await f.replaceModels([record('model-A'),record('model-A','b')]);assert.match(text(f.metadata()),/ambiguous/i);assert.deepEqual(f.posts,[]);
 const snapshot=[record('model-A')];await f.replaceModels(snapshot);snapshot[0].metrics.baseModelRevision='newly-recorded-revision';await f.render({});assert.match(text(f.metadata()),/newly-recorded-revision/,'Current recorded metadata is not a cross-render cached authority');
}));

test('historical chooser describes only immutable snapshot metadata and remains disabled',()=>fixture(async f=>{
 assert.equal(f.selector().props.disabled,true);assert.equal(f.selector().props.value,'historic-model');assert.match(text(f.metadata()),/historic-model/);assert.ok(text(f.metadata()).includes('c'.repeat(64)));assert.doesNotMatch(text(f.metadata()),/model-A|model-B/);assert.deepEqual(f.posts,[]);
},{historical:record('historic-model','c')}));

for(const missing of [[],[{...record('model-A'),status:'failed'}],[record('model-A'),record('model-A','b')]])test(`Generate availability agrees with current selected completed-model metadata (${missing.length===2?'ambiguous':missing.length?'failed':'missing'})`,()=>fixture(async f=>{
 const generate=()=>f.find(node=>node.type==='button'&&text(node).trim()==='Generate DNA');assert.equal(generate().props.disabled,false,'current unique completed model is initially available under original guards');
 await f.replaceModels(missing);assert.match(text(f.metadata()),missing.length===2?/ambiguous/i:/unavailable/i);assert.equal(f.selector().props.value,'model-A','the draft ID is preserved, not silently replaced');assert.deepEqual(f.posts,[]);assert.deepEqual(f.errors,[]);
 assert.equal(generate().props.disabled,true,'unavailable/ambiguous completed-model metadata must not coexist with an enabled new Generate action');
 await f.replaceModels([record('model-A')]);assert.equal(generate().props.disabled,false,'a fresh uniquely completed record restores readiness without changing the selected draft');assert.deepEqual(f.posts,[]);
}));
