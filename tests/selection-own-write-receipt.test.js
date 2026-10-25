import test from 'node:test';
import assert from 'node:assert/strict';
import {createSelectionIntent,readSelectionIntent} from '../shared/selection-intent.js';

test('own selection write receipt exists before original setter and is bound to exact writer without replacing legacy setter semantics',()=>{
 const intent=createSelectionIntent(),original=intent.capture(),calls=[];let inside,writer;
 assert.equal(typeof intent.wrapWithReceipt,'function');writer=intent.wrapWithReceipt((value,receipt)=>{inside=receipt;assert.equal(intent.isWriteReceiptCurrent(receipt,writer),true);assert.equal(readSelectionIntent(original),false);calls.push(value);return 'ignored-existing-setter-return';});
 const range=Object.freeze({start:8,end:10}),receipt=writer(range);assert.equal(receipt,inside);assert.equal(calls[0],range);assert.equal(intent.isWriteReceiptCurrent(receipt,writer),true);assert.equal(intent.isWriteReceiptCurrent({...receipt},writer),false);assert.equal(intent.isWriteReceiptCurrent(intent.capture(),writer),false);
 assert.equal(intent.wrap(()=>{})(range),undefined);assert.equal(intent.isWriteReceiptCurrent(receipt,writer),false);
});
test('original reentrant update retires returned own receipt; it never returns a later generation receipt',()=>{
 const intent=createSelectionIntent();assert.equal(typeof intent.wrapWithReceipt,'function');let inside;const writer=intent.wrapWithReceipt((value,receipt)=>{inside=receipt;intent.wrap(()=>{})(value);});
 const receipt=writer({start:1,end:2});assert.equal(receipt,inside);assert.equal(intent.isWriteReceiptCurrent(receipt,writer),false);
});
test('functional updater is forwarded intact, no updater replay bookkeeping or foreign-writer receipt grant',()=>{
 const intent=createSelectionIntent(),other=createSelectionIntent();assert.equal(typeof intent.wrapWithReceipt,'function');let calls=0,forwarded;
 const updater=previous=>{calls++;return {...previous,start:3};},writer=intent.wrapWithReceipt(value=>forwarded=value),receipt=writer(updater);assert.equal(forwarded,updater);assert.equal(calls,0);assert.equal(intent.isWriteReceiptCurrent(receipt,writer),true);
 const sibling=intent.wrapWithReceipt(()=>{});assert.equal(intent.isWriteReceiptCurrent(receipt,sibling),false);assert.equal(other.isWriteReceiptCurrent(receipt,writer),false);forwarded({start:1,end:2});assert.equal(calls,1);
});
