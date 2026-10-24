import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {generationHistoryFixture} from './helpers/generation-history-fixture.js';
import {dispatchComputation} from '../server/computation-policy.js';

const label=node=>text(node).replace(/\s+/g,' ').trim();
const button=(f,name)=>{const node=f.find(item=>item.type==='button'&&label(item)===name);assert.ok(node,name);return node;};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function coupledHistory(run){
 const f=await generationHistoryFixture(),previous={storage:globalThis.localStorage,window:globalThis.window,navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')},tails=new Map(),errors=[],exports=[],ledger=[f.snapshot],requests=[],historyGates=[];
 const models=[{id:f.input.modelId,status:'complete',createdAt:1,metrics:{steps:1}}],work={id:f.identity.workspaceId,state:{...f.original,models},computationRuns:ledger};let gated=false,providers=0;
 const locks={request(name,callback){const pending=(tails.get(name)||Promise.resolve()).catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,pending);return pending.finally(()=>{if(tails.get(name)===pending)tails.delete(name);});}};
 globalThis.localStorage=f.storage;globalThis.window=new EventTarget();Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks}});
 const api=async(path,body)=>{
  requests.push({path,body});
  if(path.endsWith('/generate')){const {computation,...input}=body;return dispatchComputation({workspace:work,userId:f.identity.userId,action:'generation',provider:'local-generation',input,authorization:computation,persist:async()=>{},execute:async()=>{providers++;return {sequence:'GGTT',limitations:'Controlled inference, not biological validation.'};}});}
  const record=ledger.find(item=>path.endsWith('/'+item.id));assert.ok(record,'Only known immutable ledger IDs may be read');
  if(gated&&record.id===f.snapshot.id){const gate=deferred();historyGates.push(gate);return gate.promise;}
  return structuredClone(record);
 };
 const jobs={ensure(){},async refresh(){return {computations:ledger};}},services={api,download:(name,data)=>exports.push({name,data}),useWorkspaceJobs:()=>({models,computations:ledger}),workspaceJobs:jobs};
 try{await mountedProviderUI('TrainingPanel.jsx',{work,userId:f.identity.userId,onError:message=>errors.push(message),onCreate(){assert.fail('History inspection must not apply/create DNA');}},services,async parent=>{
  await parent.act(async()=>parent.find(node=>node.type==='button'&&text(node).trim()==='Generate').props.onClick());
  await parent.act(async()=>{await Promise.resolve();await Promise.allSettled([...tails.values()]);});
  const childProps=()=>parent.find(node=>node.props.action==='generation'&&typeof node.props.onRestore==='function').props;
  await mountedProviderUI('RecoveredComputationRuns.jsx',childProps(),services,async child=>run({f,parent,child,childProps,ledger,errors,exports,requests,historyGates,gate:()=>{gated=true;},ungate:()=>{gated=false;},providers:()=>providers}));
 });}
 finally{for(const gate of historyGates)gate.resolve(f.snapshot);await Promise.allSettled([...tails.values()]);if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;if(previous.window===undefined)delete globalThis.window;else globalThis.window=previous.window;if(previous.navigator)Object.defineProperty(globalThis,'navigator',previous.navigator);else delete globalThis.navigator;}
}

test('actual initial history GET intent cannot replace newer generatedB; independent originalA export still completes',async()=>{
 await coupledHistory(async f=>{
  await f.parent.act(async()=>f.parent.find(node=>node.type==='textarea'&&node.props['aria-label']==='Desired function').props.onChange({target:{value:'Newer deliberate B'}}));
  f.gate();let inspect,exporting;
  await f.child.act(async()=>{inspect=button(f.child,'Inspect recorded output').props.onClick();exporting=button(f.child,'Export immutable run').props.onClick();});assert.equal(f.historyGates.length,2);
  // Same committed source/input owner: only the newer Generate intent retires
  // the history request, not a later input edit or account change.
  await f.parent.act(async()=>{const generate=button(f.parent,'Generate DNA');assert.equal(generate.props.disabled,false);await generate.props.onClick();});assert.equal(f.providers(),1);
  const newest=f.ledger.at(-1);assert.notEqual(newest.id,f.f.snapshot.id);assert.equal(newest.input.function,'Newer deliberate B');
  f.historyGates[0].resolve(structuredClone(f.f.snapshot));f.historyGates[1].resolve(structuredClone(f.f.snapshot));await f.child.act(async()=>{await inspect;await exporting;});
  assert.equal(text(f.parent.find(node=>node.type==='pre'&&node.props.className==='sequence-result')),'GGTT');
  button(f.parent,'Export proposal and run inputs').props.onClick();const proposal=JSON.parse(f.exports.at(-1).data);assert.equal(proposal.manifest.id,newest.id);assert.equal(proposal.manifest.inputs.function,'Newer deliberate B');
  const original=f.exports.find(item=>item.name===`biolens-run-${f.f.snapshot.id}.json`);assert.ok(original);assert.deepEqual(JSON.parse(original.data),f.f.snapshot);assert.deepEqual(f.errors,[]);
  assert.equal(f.requests.filter(request=>request.path.endsWith('/'+f.f.snapshot.id)).length,3,'Mount reconciliation plus two actual initial history GETs; retired restore never begins a second GET');
 });
});

test('actual original history GET is retired across actor or replay context before restoration',async()=>{
 for(const change of ['actor','replay'])await coupledHistory(async f=>{
  f.gate();let pending;await f.child.act(async()=>{pending=button(f.child,'Inspect recorded output').props.onClick();});
  if(change==='actor')await f.parent.render({userId:'different-actor'});else await f.parent.render({readOnly:true,replaySnapshot:{key:'history-replay'}});
  await f.child.render(f.childProps());f.historyGates[0].resolve(structuredClone(f.f.snapshot));await f.child.act(async()=>pending);
  assert.equal(f.exports.length,0);assert.equal(f.providers(),0);assert.deepEqual(f.errors,[]);assert.equal(f.child.find(node=>node.props['aria-label']==='Archived original generation preparation'),undefined);
 });
});

test('reverse A/B archive visual inspections retain newest B and suppress stale errors while exports remain independent',async()=>{
 const gates=new Map(),errors=[],exports=[],runs=['original-A','original-B'].map(id=>({id,action:'generation',status:'completed',createdAt:1})),snapshots=Object.fromEntries(runs.map(run=>[run.id,{...run,userId:'actor',workspaceId:'work',provider:'local-generation',recoveryArchive:{preparation:{manifest:{id:run.id,source:{contig:run.id}}},receipt:{}}}]));
 await mountedProviderUI('RecoveredComputationRuns.jsx',{workspaceId:'work',actorId:'actor',action:'generation',onRestore(){assert.fail('Preparation inspection is not output restoration');},onError:message=>errors.push(message)},{api:path=>{const gate=deferred();gates.set(path.split('/').at(-1),gate);return gate.promise;},download:(name,data)=>exports.push({name,data}),useWorkspaceJobs:()=>({computations:runs}),workspaceJobs:{async refresh(){}}},async f=>{
  const checks=f.all(node=>node.type==='button'&&label(node)==='Check archived original preparation');assert.equal(checks.length,2);let old,newest;
  // Rows are newest-first: B is index0, A is index1.
  await f.act(async()=>{old=checks[1].props.onClick();newest=checks[0].props.onClick();});gates.get('original-B').resolve(snapshots['original-B']);await f.act(async()=>newest);gates.get('original-A').resolve(snapshots['original-A']);await f.act(async()=>old);
  const inspection=f.find(node=>node.props['aria-label']==='Archived original generation preparation');assert.ok(text(inspection).includes('original-B'));assert.equal(text(inspection).includes('original-A'),false);button(f,'Export archived original preparation and receipt').props.onClick();assert.equal(JSON.parse(exports[0].data).preparation.manifest.id,'original-B');assert.deepEqual(errors,[]);
  await f.act(async()=>{old=checks[1].props.onClick();newest=checks[0].props.onClick();});gates.get('original-B').resolve(snapshots['original-B']);await f.act(async()=>newest);gates.get('original-A').reject(Error('Retired original-A read failed'));await f.act(async()=>old);assert.deepEqual(errors,[]);assert.ok(text(f.find(node=>node.props['aria-label']==='Archived original generation preparation')).includes('original-B'));
 });
});
