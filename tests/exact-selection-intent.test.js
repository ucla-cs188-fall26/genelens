import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionIntent} from '../shared/selection-intent.js';

test('pending target notification retires old intent before observers and survives neutral tool changes',()=>{
 const intent=createSelectionIntent(),scope={},before=intent.capture(),empty=intent.getSelectionSnapshot(scope);assert.ok(empty===intent.getSelectionSnapshot(scope));let calls=0;
 const stop=intent.subscribeSelections(scope,()=>{calls++;assert.equal(intent.isCurrent(before),false);});
 const ticket=intent.beginSelection(scope,'interval-set','original');assert.equal(calls,1);const snapshot=intent.getSelectionSnapshot(scope);assert.ok(snapshot===intent.getSelectionSnapshot(scope));assert.ok(Object.isFrozen(snapshot));assert.ok(Object.isFrozen(snapshot[0]));
 intent.wrap(()=>{})('orbit');assert.ok(intent.getSelectionSnapshot(scope)===snapshot,'mode/selection generation changes cannot pretend an issued flight ended');assert.equal(intent.beginSelection(scope,'contiguous','duplicate-pending'),null);assert.equal(calls,1);
 stop();assert.equal(intent.settleSelection(ticket,'acknowledged'),true);assert.equal(calls,1,'observer cleanup is literal and no old listener is called');assert.deepEqual(intent.getSelectionSnapshot(scope),[]);
});

test('old ACK only removes its ticket and cannot clear a newer pending target',()=>{
 const intent=createSelectionIntent(),scope={},old=intent.beginSelection(scope,'interval-set','old');intent.settleSelection(old,'unconfirmed');const current=intent.beginSelection(scope,'contiguous','current');assert.equal(intent.getSelectionSnapshot(scope).length,2);
 intent.settleSelection(old,'acknowledged');assert.deepEqual(intent.getSelectionSnapshot(scope).map(row=>[row.operationId,row.phase]),[['current','pending']]);intent.settleSelection(old,'acknowledged');assert.equal(intent.getSelectionSnapshot(scope).length,1);intent.settleSelection(current,'acknowledged');assert.deepEqual(intent.getSelectionSnapshot(scope),[]);
});

test('confirmed contiguous settlement clears only earlier unconfirmed records in the same scope',()=>{
 const intent=createSelectionIntent(),scope={},other={},old=intent.beginSelection(scope,'interval-set','old');intent.settleSelection(old,'unconfirmed');const next=intent.beginSelection(scope,'contiguous','new'),foreign=intent.beginSelection(other,'interval-set','foreign');intent.settleSelection(next,'confirmed-contiguous');assert.deepEqual(intent.getSelectionSnapshot(scope),[]);assert.equal(intent.getSelectionSnapshot(other)[0].ticket,foreign);
 const earlier=intent.beginSelection(scope,'contiguous','earlier');intent.settleSelection(earlier,'unconfirmed');const later=intent.beginSelection(scope,'interval-set','later');intent.settleSelection(earlier,'confirmed-contiguous');assert.equal(intent.getSelectionSnapshot(scope)[0].ticket,later,'an old confirmed receipt must not erase a newer pending request');
});

test('bounded uncertainty marker allows explicit confirmed recovery after repeated unconfirmed outcomes',()=>{
 const intent=createSelectionIntent(),scope={};for(let index=1;index<=8;index++){const ticket=intent.beginSelection(scope,'contiguous','failed-'+index);assert.ok(ticket);assert.ok(intent.getSelectionSnapshot(scope).length<=2);intent.settleSelection(ticket,'unconfirmed');const snapshot=intent.getSelectionSnapshot(scope);assert.equal(snapshot.length,1);assert.equal(snapshot[0].count,index);}
 const recovery=intent.beginSelection(scope,'contiguous','explicit-new-target');assert.ok(recovery,'a hard failure count cannot permanently trap the user');assert.equal(intent.getSelectionSnapshot(scope).length,2);intent.settleSelection(recovery,'confirmed-contiguous');assert.deepEqual(intent.getSelectionSnapshot(scope),[]);assert.deepEqual(intent.getSelectionSnapshot({}),[],'fresh actor/session scope does not inherit an old fence');
});
