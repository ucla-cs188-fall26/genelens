import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionIntent,readSelectionIntent} from '../shared/selection-intent.js';
test('private target token is separate from full intent; form writer retires full captures only',()=>{
 const intent=createSelectionIntent(),full=intent.capture(),target=intent.captureTarget(),calls=[];
 assert.equal(readSelectionIntent(target),false);assert.equal(intent.isCurrent(target),false);assert.equal(intent.isTargetCurrent(full),false);assert.equal(intent.isTargetCurrent({...target}),false);
 intent.wrapForm(value=>calls.push(value))('TT');assert.deepEqual(calls,['TT']);assert.equal(intent.isCurrent(full),false);assert.equal(intent.isTargetCurrent(target),true);
 intent.wrap(()=>{})({start:1,end:2});assert.equal(intent.isTargetCurrent(target),false);
});
test('target write receipt permits raw text carry but never relaxes original full receipt after form input',()=>{
 const intent=createSelectionIntent(),writer=intent.wrapWithReceipt(()=>{}),receipt=writer({start:3,end:6});
 assert.equal(intent.isWriteReceiptCurrent(receipt,writer),true);assert.equal(intent.isTargetWriteReceiptCurrent(receipt,writer),true);
 intent.wrapForm(()=>{})('GG');assert.equal(intent.isWriteReceiptCurrent(receipt,writer),false);assert.equal(intent.isTargetWriteReceiptCurrent(receipt,writer),true);
 assert.equal(intent.isTargetWriteReceiptCurrent({...receipt},writer),false);assert.equal(intent.isTargetWriteReceiptCurrent(receipt,intent.wrapWithReceipt(()=>{})),false);
 const move=intent.wrap(()=>{});move({start:1,end:4});move({start:3,end:6});assert.equal(intent.isTargetWriteReceiptCurrent(receipt,writer),false,'equal target ABA never adopts own write');
});
test('generic invalidation and exact selection admission still retire both private target and original full captures',()=>{
 const intent=createSelectionIntent();let full=intent.capture(),target=intent.captureTarget();intent.invalidate();assert.equal(intent.isCurrent(full),false);assert.equal(intent.isTargetCurrent(target),false);
 full=intent.capture();target=intent.captureTarget();assert.ok(intent.beginSelection({},'contiguous','op'));assert.equal(intent.isCurrent(full),false);assert.equal(intent.isTargetCurrent(target),false);
});
