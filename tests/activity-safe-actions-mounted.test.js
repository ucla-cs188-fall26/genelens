import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {activityFocusComposed} from './helpers/activity-focus-composed.js';
const button=(f,name)=>f.find(n=>n.type==='button'&&text(n).trim()===name);

test('transport uncertainty retains original identity, raw error and safe available no-repeat instructions',()=>mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation:{status:{phase:'unconfirmed',selection:{kind:'models',id:'original-model'},message:'SIMULATED socket closed'}}},{},async f=>{
 const copy=text(f.state.tree);assert.match(copy,/original-model/);assert.match(copy,/SIMULATED socket closed/);assert.match(copy,/do not send another cancellation/i);assert.match(copy,/Refresh activity/);assert.match(copy,/Open original/);
}));
test('reopened observed latch message is preserved rather than erased by generic provider formatting',()=>mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation:{status:{phase:'observed',selection:{kind:'models',id:'original-model'},providerStatus:'cancelling',cancellationStatus:'requested',confirmed:false,message:'SIMULATED original request remains latched; no repeat dispatch'}}},{},async f=>{
 const copy=text(f.state.tree);assert.match(copy,/SIMULATED original request remains latched; no repeat dispatch/);assert.match(copy,/does not confirm termination/);assert.match(copy,/Open original/);
}));
test('metadata read without relevant current AF3 jobs is disabled with snapshot-qualified reason, not a silent action',()=>{
 let reads=0;return mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation:{readCapabilities(){reads++;},canReadCapabilities:()=>false,configStatus:{status:'unavailable'}}},{},async f=>{
 const read=button(f,'Read AF3 cancellation capabilities');assert.ok(read);assert.equal(read.props.disabled,true);assert.match(text(f.state.tree),/No eligible recorded AF3 job.*current monitor snapshot/i);assert.equal(reads,0);
 });
});
test('real original inspector remains available while one cancellation request is physically held',()=>{
 let release,pending,calls=0;const held=new Promise(resolve=>release=resolve);
 return activityFocusComposed(async f=>{
  const cancel=f.find('button','Request cancellation of SIMULATED model one');assert.ok(cancel?.isConnected);
  await f.act(async()=>{pending=cancel.props.onClick();});assert.equal(calls,1);
  const open=f.find('button','Open original SIMULATED model one');assert.equal(open.disabled,false);
  await f.click(open);assert.ok(f.section('Original Activity record')?.isConnected);assert.ok(f.nodes.some(n=>n.tagName==='PRE'&&String(n.props.children).includes('SIMULATED-one')));assert.ok(f.document.activeElement===f.find('h2','Live workspace original job observation'));
  assert.equal(f.find('button','Request cancellation of SIMULATED model one').props.disabled,true);assert.equal(calls,1);assert.deepEqual(f.reads,[]);
  await f.click(f.find('button','Close original record'));assert.ok(f.document.activeElement===open);await f.act(async()=>{release();await pending;});assert.equal(calls,1);
 },{props:{cancellation:{canCancel:()=>true,requestCancellation(){calls++;return held;}}}}).finally(()=>release());
});
test('literal metadata click rechecks current relevance before invoking read; predicates do not cause GET',()=>{
 let available=true,reads=0;return mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation:{readCapabilities(){reads++;},canReadCapabilities:()=>available,configStatus:{status:'ready'}}},{},async f=>{
 const read=button(f,'Read AF3 cancellation capabilities');assert.equal(read.props.disabled,false);assert.equal(reads,0);available=false;await f.act(async()=>read.props.onClick());assert.equal(reads,0);available=true;await f.act(async()=>read.props.onClick());assert.equal(reads,1);await f.render({scopeOwner:{}});await f.act(async()=>read.props.onClick());assert.equal(reads,1);
 });
});
