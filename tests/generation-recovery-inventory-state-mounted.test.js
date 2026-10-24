import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
const receipt={id:'quarantine-fixture-original',rawSha256:'a'.repeat(64),archivedAt:'2026-10-23T00:00:00.000Z',missingProvenance:true};
const response=(actorId='actor',workspaceId='workspace',quarantines=[])=>({schema:1,actorId,workspaceId,quarantines});
const refresh=f=>f.find(node=>node.type==='button'&&text(node)==='Refresh durable quarantine inventory');

test('unqueried inventory is explicitly unknown and does not assert preserved originals or fetch automatically',async()=>{
 const calls=[];
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:async(...args)=>{calls.push(args);return response();}},async f=>{
  assert.deepEqual(calls,[]);assert.ok(refresh(f));assert.match(text(f.state.tree),/inventory (?:has )?not (?:been )?checked/i);assert.doesNotMatch(text(f.state.tree),/Opaque originals are retained|No durable generation quarantines/);
 });assert.deepEqual(calls,[]);
});

test('held and failed explicit inventory reads never claim a verified empty result or retained originals',async()=>{
 const calls=[];let reject;
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:(path,body)=>{calls.push({path,body});return new Promise((_,fail)=>reject=fail);}},async f=>{
  let pending;await f.act(async()=>{pending=refresh(f).props.onClick();});assert.equal(calls.length,1);assert.equal(calls[0].body,undefined);
  assert.match(text(f.state.tree),/checking.*inventory/i);assert.doesNotMatch(text(f.state.tree),/Opaque originals are retained|No durable generation quarantines/);
  reject(Error('SIMULATED inventory read failure'));await f.act(async()=>pending);
  assert.match(text(f.state.tree),/inventory unavailable/i);assert.match(text(f.state.tree),/SIMULATED inventory read failure/);assert.ok(refresh(f));assert.equal(calls.length,1);assert.doesNotMatch(text(f.state.tree),/Opaque originals are retained|No durable generation quarantines/);
 });
});

test('verified empty and nonempty are distinct scoped inventory receipts, not scientific validity claims',async()=>{
 let items=[];const calls=[];
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:async(path,body)=>{calls.push({path,body});return response('actor','workspace',items);}},async f=>{
  await f.act(async()=>refresh(f).props.onClick());assert.match(text(f.state.tree),/No durable generation quarantines recorded for this account and workspace/);assert.doesNotMatch(text(f.state.tree),/Opaque originals are retained/);
  items=[receipt];await f.act(async()=>refresh(f).props.onClick());assert.match(text(f.state.tree),/1 preserved unreadable generation recovery record/);assert.match(text(f.state.tree),new RegExp(receipt.id));assert.match(text(f.state.tree),/not proof of scientific validity/);assert.doesNotMatch(text(f.state.tree),/No durable generation quarantines/);assert.equal(calls.length,2);assert.ok(calls.every(call=>call.body===undefined));
 });
});

test('actor/workspace ABA, stale completion and readOnly cannot publish another inventory',async()=>{
 const calls=[],releases=[];
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:(path,body)=>{calls.push({path,body});return new Promise(resolve=>releases.push(resolve));}},async f=>{
  let pending;await f.act(async()=>{pending=refresh(f).props.onClick();});await f.render({userId:'other'});await f.render({userId:'actor'});releases.shift()(response('actor','workspace',[receipt]));await f.act(async()=>pending);assert.doesNotMatch(text(f.state.tree),new RegExp(receipt.id));assert.match(text(f.state.tree),/inventory (?:has )?not (?:been )?checked/i);
  await f.act(async()=>{pending=refresh(f).props.onClick();});await f.render({workspaceId:'other-workspace'});releases.shift()(response('actor','workspace',[receipt]));await f.act(async()=>pending);assert.doesNotMatch(text(f.state.tree),new RegExp(receipt.id));
  await f.render({readOnly:true});assert.equal(f.state.tree,null);assert.equal(calls.length,2);
  await f.render({readOnly:false});await f.act(async()=>{pending=refresh(f).props.onClick();});await f.render({userId:null});releases.shift()(response('actor','other-workspace',[receipt]));await f.act(async()=>pending);assert.equal(f.state.tree,null);assert.ok(calls.every(call=>call.body===undefined));
 });
});

test('new owner pending/failure does not re-label retained old-owner records; malformed receipts are unavailable',async()=>{
 let mode='ready',failure;
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:async()=>{if(mode==='ready')return response('actor','workspace',[receipt]);if(mode==='bad')return response('foreign','workspace',[]);return new Promise((_,reject)=>failure=reject);}},async f=>{
  await f.act(async()=>refresh(f).props.onClick());assert.match(text(f.state.tree),new RegExp(receipt.id));await f.render({userId:'other'});mode='pending';let pending;await f.act(async()=>{pending=refresh(f).props.onClick();});assert.doesNotMatch(text(f.state.tree),new RegExp(receipt.id));failure(Error('SIMULATED failed new-owner inventory'));await f.act(async()=>pending);assert.doesNotMatch(text(f.state.tree),new RegExp(receipt.id));
  mode='bad';await f.act(async()=>refresh(f).props.onClick());assert.match(text(f.state.tree),/inventory unavailable/i);assert.doesNotMatch(text(f.state.tree),/No durable generation quarantines/);
 });
});

test('actual unmount retires a held inventory response without any extra request or download',async()=>{
 let release,pending;const calls=[],downloads=[];
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:'actor',workspaceId:'workspace'},{api:(...args)=>{calls.push(args);return new Promise(resolve=>release=resolve);},download:(...args)=>downloads.push(args)},async f=>{await f.act(async()=>{pending=refresh(f).props.onClick();});});
 await act(async()=>{release(response('actor','workspace',[receipt]));await pending;});assert.equal(calls.length,1);assert.deepEqual(downloads,[]);
});

test('retained old-owner and unmounted Refresh callbacks cannot replace current ready state or issue reads',async()=>{
 let actor='actor',old,retired;const calls=[];
 await mountedProviderUI('GenerationRecoveryQuarantines.jsx',{userId:actor,workspaceId:'workspace'},{api:async(path,body)=>{calls.push({path,body});return response(actor,'workspace',actor==='other'?[{...receipt,id:'quarantine-other-original'}]:[]);}},async f=>{
  old=refresh(f).props.onClick;actor='other';await f.render({userId:actor});await f.act(async()=>refresh(f).props.onClick());assert.match(text(f.state.tree),/quarantine-other-original/);const before=text(f.state.tree);await f.act(async()=>old());assert.equal(calls.length,1);assert.equal(text(f.state.tree),before);retired=refresh(f).props.onClick;
 });await act(async()=>retired());assert.equal(calls.length,1);
});
