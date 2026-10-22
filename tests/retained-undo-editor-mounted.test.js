import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';

for(const strand of ['+','-'])test(`${strand}: issued pending edit shortcut captures its exact retained typing group instead of disappearing`,()=>mountedUndoEditor(strand,async f=>{
 let release,undoCalls=0,provider=null;const issued=[],targets=[];
 const held=new Promise(resolve=>{release=resolve;});
 const registerUndoTargetProvider=(read,owner)=>{const value={read,owner};provider=value;return()=>{if(provider===value)provider=null;};};
 await f.render({acknowledgedRevision:1,registerUndoTargetProvider,onUndo:()=>{
  undoCalls++;assert.ok(provider,'current committed editor supplies original retained operation evidence');
  targets.push(provider.read({closeTransaction:true}));
  return {status:'waiting-for-target',message:'Undo requested; waiting for original edit acknowledgment.'};
 },onEdit:async(payload,options)=>{issued.push({payload,options});await held;return {};}});
 try{
  f.input().setSelectionRange(f.nativeDisplayOffset(0),f.nativeDisplayOffset(1));
  await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(issued.length,1,'actual retained edit has issued and its acknowledgment remains held');
  const key=f.event({key:'z',metaKey:true});await act(async()=>f.input().props.onKeyDown(key));
  assert.equal(key.defaultPrevented,true);
  assert.equal(undoCalls,1,'recognized shortcut while saving must hand off an exact intent, not vanish');
  assert.deepEqual(targets[0].targetOperationIds,[issued[0].options.operationId]);
  assert.equal(targets[0].transactionId,issued[0].payload.transactionId);
  assert.equal(targets[0].baselineRevision,1);
  assert.equal(targets[0].display.strand,strand);
  assert.match(f.summary(),/undo requested.*waiting/i);
  assert.equal(issued.length,1,'no speculative inverse/edit submission while target acknowledgment unknown');
 }finally{release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
}));

test('literal provider retires on committed replacement/unmount and changed raw storage cannot supply evidence',()=>mountedUndoEditor('+',async f=>{
 let provider,release;const held=new Promise(resolve=>{release=resolve;});
 const registerUndoTargetProvider=(read,owner)=>{const record={read,owner};provider=record;return()=>{if(provider===record)provider=null;};};
 await f.render({registerUndoTargetProvider,onEdit:async()=>held});
 try{
  f.input().setSelectionRange(f.nativeDisplayOffset(0),f.nativeDisplayOffset(1));await act(async()=>{f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}}));await new Promise(resolve=>setImmediate(resolve));});
  const original=provider.read;assert.ok(original());
  await f.render({userId:'actor-B',recoveryKey:'actor-B'});assert.equal(original(),null);
  await f.render({userId:'select-all-actor',recoveryKey:'select-all-+'});assert.equal(original(),null,'ABA cannot revive literal old provider');
  const current=provider.read;const key=[...f.storage.keys()][0];f.storage.set(key,'foreign replacement');assert.equal(current(),null);
  await f.unmount();assert.equal(current(),null);
 }finally{release();await act(async()=>new Promise(resolve=>setImmediate(resolve)));}
}));
