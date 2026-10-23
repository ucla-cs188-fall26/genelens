import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';

const snapshot={status:'current',models:[{id:'m',baseModel:'Model',status:'training'}],jobs:[{id:'j',input:{name:'Protein'},status:'running',cancellation:{status:'unknown'}}],similarity:[{id:'s',status:'PENDING'}],computations:[{id:'c',action:'research',status:'unconfirmed'}]};
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
function services(ledger){return {useWorkspaceJobs:()=>snapshot,workspaceJobs:{refresh:id=>ledger.push(['refresh',id]),stop:id=>ledger.push(['stop',id]),resumeWorkspace:id=>ledger.push(['resume',id])}};}
test('actual Activity leaf shows four live lists, opens exact original and separates explicit monitor/cancel actions',async()=>{
 const ledger=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a',onOpenOriginal:ref=>ledger.push(['open',ref]),onRequestCancellation:ref=>ledger.push(['cancel',ref]),canCancel:ref=>ref.kind==='models'},{...services(ledger)},async f=>{
  assert.match(text(f.state.tree),/Live workspace activity/);assert.match(text(f.state.tree),/unconfirmed/);assert.match(text(f.state.tree).replace(/\s+/g,' '),/Cancellation: unknown/);assert.equal(ledger.length,0);
  const original=button(f,'Open original Model');await f.act(async()=>original.props.onClick({currentTarget:original}));assert.deepEqual(ledger.pop(),['open',{kind:'models',id:'m'}]);
  await f.act(async()=>button(f,'Stop monitoring').props.onClick());assert.deepEqual(ledger.pop(),['stop','w']);
  await f.act(async()=>button(f,'Request cancellation of Model').props.onClick());assert.deepEqual(ledger.pop(),['cancel',{kind:'models',id:'m'}]);
  await f.act(async()=>button(f,'Refresh activity').props.onClick());await f.act(async()=>button(f,'Resume monitoring').props.onClick());assert.deepEqual(ledger,[['refresh','w'],['resume','w']]);
 });
});
test('literal retired workspace callbacks and readonly mutation callbacks cannot issue actions',async()=>{
 const ledger=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a',onOpenOriginal:ref=>ledger.push(['open',ref]),onRequestCancellation:ref=>ledger.push(['cancel',ref]),canCancel:()=>true},services(ledger),async f=>{
  const refresh=button(f,'Refresh activity').props.onClick,cancel=button(f,'Request cancellation of Model').props.onClick;
  await f.render({workspaceId:'other'});await f.render({workspaceId:'w'});
  await f.act(async()=>{refresh();cancel();});assert.deepEqual(ledger,[]);
  await f.render({readOnly:true});assert.equal(button(f,'Request cancellation of Model'),undefined);
  assert.ok(button(f,'Open original Model'));assert.match(text(f.state.tree),/Live workspace activity/);
 });
});
test('verified actor retirement and unmount reject literal actions; held old completion cannot publish into new owner',async()=>{
 const ledger=[];let release,retired;
 const held=new Promise(resolve=>release=resolve),service=services(ledger);
 service.workspaceJobs.refresh=id=>{ledger.push(['refresh',id]);return held;};
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a'},service,async f=>{
  retired=button(f,'Stop monitoring').props.onClick;let pending;
  await f.act(async()=>{pending=button(f,'Refresh activity').props.onClick();});
  await f.act(async()=>activateWorkspaceFieldActor(null));
  assert.match(text(f.state.tree),/Verified account unavailable/);assert.equal(button(f,'Open original Model'),undefined);
  await f.act(async()=>{retired();activateWorkspaceFieldActor('a');});
  await f.act(async()=>{retired();release();await pending;});
  assert.deepEqual(ledger,[['refresh','w']]);assert.doesNotMatch(text(f.state.tree),/Requested action finished/);
  retired=button(f,'Stop monitoring').props.onClick;
 });
 await retired();assert.deepEqual(ledger,[['refresh','w']]);
});
test('changed cancellation capability retires literal callback; readonly still opens immutable original identity',async()=>{
 const ledger=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a',canCancel:()=>true,onRequestCancellation:ref=>ledger.push(ref),onOpenOriginal:ref=>ledger.push(ref)},services(ledger),async f=>{
  const cancel=button(f,'Request cancellation of Model').props.onClick;
  await f.render({canCancel:()=>false});await f.act(async()=>cancel());assert.deepEqual(ledger,[]);
  await f.render({readOnly:true});const original=button(f,'Open original Model');await f.act(async()=>original.props.onClick({currentTarget:original}));assert.deepEqual(ledger,[{kind:'models',id:'m'}]);
 });
});
