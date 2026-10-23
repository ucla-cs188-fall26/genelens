import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

const snapshot={status:'current',models:[{id:'m',baseModel:'Model',status:'training'}],jobs:[{id:'j',input:{name:'Protein'},status:'running',cancellation:{status:'unknown'}}],similarity:[{id:'s',status:'PENDING'}],computations:[{id:'c',action:'research',status:'unconfirmed'}]};
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node)===name);
function services(ledger){return {useWorkspaceJobs:()=>snapshot,workspaceJobs:{refresh:id=>ledger.push(['refresh',id]),stop:id=>ledger.push(['stop',id]),resumeWorkspace:id=>ledger.push(['resume',id])}};}
test('actual Activity leaf shows four live lists, opens exact original and separates explicit monitor/cancel actions',async()=>{
 const ledger=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a',onOpenOriginal:ref=>ledger.push(['open',ref]),onRequestCancellation:ref=>ledger.push(['cancel',ref]),canCancel:ref=>ref.kind==='models'},{...services(ledger)},async f=>{
  assert.match(text(f.state.tree),/Live workspace activity/);assert.match(text(f.state.tree),/unconfirmed/);assert.match(text(f.state.tree),/Cancellation: unknown/);assert.equal(ledger.length,0);
  await f.act(async()=>button(f,'Open original Model').props.onClick());assert.deepEqual(ledger.pop(),['open',{kind:'models',id:'m'}]);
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
