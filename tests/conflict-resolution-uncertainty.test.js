import test from 'node:test';
import assert from 'node:assert/strict';
import {preservedConflictCommands} from './helpers/preserved-conflict-commands.js';
import {createConflictResolutionAttempts} from '../src/conflict-resolution-attempts.js';
async function issue(f,commands,mode){if(mode==='keep-current')return commands.resolvePreservedConflict(f.conflict,mode);const prepared=commands.preparePreservedConflict(f.conflict,{isReviewCurrent:()=>true});assert.equal(prepared.prepared,true,prepared.reason);return commands.applyPreparedConflict(prepared.receipt);}
for(const mode of ['apply-reviewed','keep-current'])test(`actual ${mode} unknown transport retains original attempt across modal remount`,()=>preservedConflictCommands(async f=>{
 const conflictAttempts=createConflictResolutionAttempts();f.error=Error('response lost');await issue(f,f.commands({conflictAttempts}),mode);assert.equal(f.calls.length,1);f.modal.intent();f.error=null;
 const reopened=f.commands({conflictAttempts}),prepared=reopened.preparePreservedConflict(structuredClone(f.conflict),{isReviewCurrent:()=>true});
 assert.equal(prepared.prepared,false,'stale open metadata must not permit a fresh application after unknown outcome');await reopened.resolvePreservedConflict(f.conflict,'keep-current');assert.equal(f.calls.length,1);
}));
test('actual held Apply blocks reopened Keep while preserving original issued request',()=>preservedConflictCommands(async f=>{
 const conflictAttempts=createConflictResolutionAttempts();let release;f.wait=new Promise(resolve=>release=resolve);const first=issue(f,f.commands({conflictAttempts}),'apply-reviewed');await Promise.resolve();await Promise.resolve();
 try{assert.equal(f.calls.length,1);f.modal.intent();const reopened=f.commands({conflictAttempts});const second=reopened.resolvePreservedConflict(f.conflict,'keep-current');assert.equal(f.calls.length,1,'remount must not issue a conflicting second choice');release();await second;}finally{release();await first;}
}));

test('actual canonical receipt adoption confirms the exact original attempt without resubmission',()=>preservedConflictCommands(async f=>{
 const conflictAttempts=createConflictResolutionAttempts();f.error=Error('response lost');await issue(f,f.commands({conflictAttempts}),'apply-reviewed');f.error=null;
 const edit=f.canonical({id:'original-resolution-edit',type:'edit',payload:{start:2,end:5,sequence:'TT',conflictId:f.conflict.id}}),resolution=f.canonical({id:'original-resolution',type:'conflictResolution',payload:{id:f.conflict.id,resolution:'apply-reviewed',parentRevision:0}});
 f.workRef.current={...f.workRef.current,conflicts:[{...f.conflict,status:'resolved',resolution:'apply-reviewed',resolvedBy:'actor',resolutionReceipt:{schema:1,actor:'actor',requestRevision:1,resolution:'apply-reviewed',editEventId:edit.id,resolutionEventId:resolution.id}}]};
 const current=f.commands({conflictAttempts});assert.equal(current.reconcileConflictAttempts(),true);assert.equal(current.readConflictAttempt(f.conflict).phase,'confirmed');assert.equal(f.calls.length,1);
}));
test('late original completion cannot adopt into a retired owner or release the uncertainty barrier',()=>preservedConflictCommands(async f=>{
 const conflictAttempts=createConflictResolutionAttempts();let release;f.wait=new Promise(resolve=>release=resolve);const original=issue(f,f.commands({conflictAttempts}),'keep-current');await Promise.resolve();f.interaction=false;release();await original;assert.equal(f.accepted.length,0);assert.equal(conflictAttempts.read({workspaceId:'A',actor:'actor',conflict:f.conflict}).phase,'unconfirmed');assert.equal(f.calls.length,1);
}));
