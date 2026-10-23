import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const child=(f,name)=>f.find(node=>node.type?.name===name);
test('Activity dialog keeps selection local and retires original callbacks across source/session and actor replacement',async()=>{
 const closes=[];
 await mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},isCurrent:()=>true,onClose:()=>closes.push('close')},{},async f=>{
  const first=child(f,'ActivityPanel').props.onOpenOriginal;
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);
  await f.act(async()=>first({kind:'jobs',id:'same'}));
  assert.deepEqual(child(f,'ActivityOriginalInspector').props.selection,{kind:'jobs',id:'same'});
  const closeOriginal=child(f,'ActivityOriginalInspector').props.onClose,closeDialog=child(f,'Modal').props.onClose;
  await f.render({scopeOwner:{},sessionToken:{}});
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);
  await f.act(async()=>{first({kind:'jobs',id:'old'});closeOriginal();closeDialog();});
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);assert.deepEqual(closes,[]);
  await f.act(async()=>child(f,'ActivityPanel').props.onOpenOriginal({kind:'models',id:'new'}));
  assert.equal(child(f,'ActivityOriginalInspector').props.selection.id,'new');
  const current=child(f,'ActivityPanel').props.onOpenOriginal;
  await f.act(async()=>activateWorkspaceFieldActor(null));
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);
  await f.act(async()=>{activateWorkspaceFieldActor('a');current({kind:'jobs',id:'retired'});});
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);
 });
});
test('dialog delegates recheck actual current root authority before opening or closing without monitor actions',async()=>{
 let admitted=true;const closes=[];
 await mountedProviderUI('WorkspaceActivityDialog.jsx',{workspaceId:'w',actorId:'a',scopeOwner:{},sessionToken:{},readOnly:true,isCurrent:()=>admitted,onClose:()=>closes.push('close')},{},async f=>{
  const panel=child(f,'ActivityPanel');assert.equal(panel.props.readOnly,true);
  assert.equal(panel.props.onRequestCancellation,undefined);
  admitted=false;
  await f.act(async()=>{panel.props.onOpenOriginal({kind:'jobs',id:'j'});child(f,'Modal').props.onClose();});
  assert.equal(child(f,'ActivityOriginalInspector'),undefined);assert.deepEqual(closes,[]);
  admitted=true;await f.act(async()=>child(f,'Modal').props.onClose());assert.deepEqual(closes,['close']);
 });
});
