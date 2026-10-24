import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
function fixture(){
 const data=new Map(),storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const store=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});store.activateActor('A');
 return {store,storage,entry:store.acquire('w','research:tool:tissue','input','original')};
}
test('legacy set remains undefined and new write returns only its own original receipt',()=>{
 const {store,entry}=fixture();assert.equal(store.set(entry,'legacy'),undefined);
 const old=store.receipt(entry),receipt=store.setWithReceipt(entry,'next');assert.equal(store.value(entry),'next');assert.equal(store.receiptCurrent(old),false);assert.equal(store.receiptCurrent(receipt),true);assert.deepEqual(Object.keys(receipt),[]);
 store.activateActor(null);assert.equal(store.setWithReceipt(entry,'forbidden'),null);
});
test('reentrant updater ABA cannot return newer write as original capture',()=>{
 const {store,entry}=fixture();let nested;
 const own=store.setWithReceipt(entry,()=>{nested=store.setWithReceipt(entry,'interleaved');return 'outer';});
 assert.notEqual(own,nested);assert.equal(store.receiptCurrent(own),false);assert.equal(store.receiptCurrent(nested),true);assert.equal(store.value(entry),'outer','original updater/write order is unchanged');
});
test('reentrant listeners raw A B A preserve original write ordering and retire own receipt',()=>{
 const {store,entry}=fixture();let nesting=false,latest;
 store.subscribe(entry,()=>{if(nesting)return;nesting=true;store.set(entry,'B');latest=store.setWithReceipt(entry,'A');});
 const own=store.setWithReceipt(entry,'A');assert.equal(store.value(entry),'A');assert.equal(store.receiptCurrent(own),false);assert.equal(store.receiptCurrent(latest),true);
});
test('persist actor ABA cannot bless a new actor generation with the original token',()=>{
 const {store,storage,entry}=fixture();let active=false;storage.setItem=()=>{if(active)return;active=true;store.activateActor('B');store.activateActor('A');store.acquire('w','research:tool:tissue','input','reopened');};
 const own=store.setWithReceipt(entry,'original write');assert.equal(store.receiptCurrent(own),false);
});
