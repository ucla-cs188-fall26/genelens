import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {inputHash} from '../shared/analysis-run.js';
import {generationRawHash} from '../server/generation-recovery-contract.js';

test('actual durable raw inspector exports exact actor-owned content without reset or computation and retires late other-account reads',async()=>{
 const raw='UNREADABLE ORIGINAL',ledger=[],id='quarantine-original-id',receipt={schema:1,kind:'generation-journal-quarantine',id,actorId:'actor',workspaceId:'workspace',rawSha256:generationRawHash(raw),ledgerSha256:await inputHash(ledger),archivedAt:'2026-10-20T00:00:00.000Z',missingProvenance:true,unknownRunIds:[]},item={raw,ledger,receipt},exports=[],calls=[];
 let delay=false,release;
 const api=async(path,body)=>{calls.push({path,body});assert.equal(body,undefined);if(path.endsWith('/generation-recovery-state'))return {schema:1,actorId:'actor',workspaceId:'workspace',quarantines:[receipt]};if(delay)return new Promise(resolve=>release=()=>resolve(item));return item;};
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{workspaceId:'workspace',userId:'actor'},{api,download:(name,data)=>exports.push({name,data})},async f=>{
  const button=name=>f.find(node=>node.type==='button'&&text(node)===name);
  await f.act(async()=>button('Refresh durable quarantine inventory').props.onClick());await f.act(async()=>button('Inspect preserved unreadable recovery').props.onClick());
  assert.ok(text(f.state.tree).includes(raw));assert.match(text(f.state.tree),/Missing client provenance has not been reconstructed/);
  button('Export preserved unreadable recovery and receipt').props.onClick();assert.deepEqual(JSON.parse(exports[0].data),item);
  delay=true;let pending;await f.act(async()=>{pending=button('Inspect preserved unreadable recovery').props.onClick();});await f.render({userId:'different-actor'});release();await f.act(async()=>pending);
  assert.equal(text(f.state.tree).includes(raw),false,'Old actor content must not appear under the new account');assert.equal(button('Export preserved unreadable recovery and receipt'),undefined);
  await f.render({readOnly:true});assert.equal(f.state.tree,null);assert.equal(calls.some(call=>call.body!==undefined),false);
 });
});

test('actual computation history shows archived original preparation and keeps export/read callbacks scoped',async()=>{
 const archive={preparation:{manifest:{id:'original-run-id',source:{assembly:'custom',contig:'original-A',sequence:'ACGT'},inputs:{function:'original objective'}}},receipt:{provenance:'client-preparation-recorded-not-reference-certified'}},snapshot={id:'original-run-id',userId:'actor',workspaceId:'workspace',action:'generation',provider:'local-generation',status:'completed',recoveryArchive:archive},runs=[{id:snapshot.id,action:'generation',status:'completed',createdAt:1}],exports=[],errors=[],restored=[];
 let release,delay=false;
 await mountedProviderUI('RecoveredComputationRuns.jsx',{workspaceId:'workspace',actorId:'actor',action:'generation',onError:message=>errors.push(message),onRestore:value=>restored.push(value)},{api:async()=>delay?new Promise(resolve=>release=()=>resolve(snapshot)):snapshot,download:(name,data)=>exports.push({name,data}),useWorkspaceJobs:()=>({computations:runs}),workspaceJobs:{async refresh(){}}},async f=>{
  const button=name=>f.find(node=>node.type==='button'&&text(node)===name);
  await f.act(async()=>button('Check archived original preparation').props.onClick());assert.ok(text(f.state.tree).includes('original-A'));assert.ok(text(f.state.tree).includes('original objective'));assert.match(text(f.state.tree),/not reference certification or biological validation/);
  button('Export archived original preparation and receipt').props.onClick();assert.deepEqual(JSON.parse(exports[0].data),archive);
  delay=true;let pending;await f.act(async()=>{pending=button('Check archived original preparation').props.onClick();});await f.render({actorId:'different-actor'});release();await f.act(async()=>pending);
  assert.equal(text(f.state.tree).includes('original objective'),false);assert.equal(button('Export archived original preparation and receipt'),undefined);assert.deepEqual(errors,[]);assert.deepEqual(restored,[]);
 });
});
