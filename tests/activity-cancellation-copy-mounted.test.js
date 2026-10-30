import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

test('actual unknown-request message distinguishes the original acknowledgement from refreshed job state',async()=>{
 const cancel=()=>{},canCancel=()=>false,cancellation={requestCancellation:cancel,canCancel,status:{phase:'unconfirmed',selection:{kind:'models',id:'original'},message:'SIMULATED lost acknowledgement'}};
 await mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation},{},async f=>{
  const message=f.find(node=>node.type==='p'&&node.props.role==='status'&&text(node).includes('Original models original'));
  assert.ok(message);assert.match(text(message),/Original cancellation acknowledgement unconfirmed/);assert.match(text(message),/current job status/);assert.match(text(message),/Refreshing job status does not recover the original request acknowledgement/);assert.match(text(message),/Do not send another cancellation/);assert.doesNotMatch(text(message),/a refreshed observation alone does not prove termination/);
  const panel=f.find(node=>node.type?.name==='ActivityPanel');assert.equal(panel.props.onRequestCancellation,cancel);assert.equal(panel.props.canCancel,canCancel);assert.equal(panel.props.canCancel(),false,'copy does not reauthorize the issued request');
 });
});

test('actual confirmed row does not contradict itself while requested and unknown rows keep their caveat',async()=>{
 const models=[{id:'confirmed',baseModel:'Confirmed model',status:'cancelled',cancellation:{status:'confirmed'}},{id:'requested',baseModel:'Requested model',status:'cancelling',cancellation:{status:'requested'}},{id:'unknown',baseModel:'Unknown model',status:'running',cancellation:{status:'unknown'}}],snapshot={status:'current',models,jobs:[],similarity:[],computations:[]},raw=JSON.stringify(models),actions=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'w',actorId:'a'},{useWorkspaceJobs:()=>snapshot,workspaceJobs:{refresh:()=>actions.push('refresh'),stop:()=>actions.push('stop'),resumeWorkspace:()=>actions.push('resume')}},async f=>{
  const row=id=>f.find(node=>node.type==='article'&&new RegExp('Original job\\s+'+id).test(text(node))),confirmed=row('confirmed');assert.ok(confirmed);assert.match(text(confirmed),/Cancellation:\s*confirmed\s*\./);assert.doesNotMatch(text(confirmed),/A request or unknown outcome is not confirmed cancellation/);
  for(const id of ['requested','unknown'])assert.match(text(row(id)),/A request or unknown outcome is not confirmed cancellation/);
  assert.deepEqual(actions,[]);assert.equal(JSON.stringify(models),raw,'original metadata is unchanged');
 });
});

test('actual acknowledged but nonterminal response does not claim its original acknowledgement is missing',async()=>{
 const cancellation={status:{phase:'observed',selection:{kind:'models',id:'original'},providerStatus:'cancelling',cancellationStatus:'requested',confirmed:false}};
 await mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,cancellation},{},async f=>{
  const message=f.find(node=>node.type==='p'&&node.props.role==='status'&&text(node).includes('Original models original'));assert.ok(message);assert.match(text(message),/provider status cancelling; cancellation requested/);assert.match(text(message),/This observation does not confirm termination/);assert.match(text(message),/Do not send another cancellation/);assert.doesNotMatch(text(message),/acknowledgement/);
 });
});
