import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';

const cost={readers:1,transientBytes:10,retainedBytes:10,rowSlots:10,keySlots:10};
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function fixture(){
 const sessionToken={};let current=true;
 const ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>current,capacity:{readers:4,transientBytes:40,retainedBytes:40,rowSlots:40,keySlots:40},foregroundReserve:zero});
 return {ledger,sessionToken,retire(){current=false;}};
}
const request=(ledger,key)=>ledger.request({key,subscriber:{},priority:'evidence',reservation:cost});

test('issued opaque resource identities isolate native tasks but permit captured aliases',async()=>{
 const {ledger}=fixture();
 const first=ledger.allocateResourceKey(),second=ledger.allocateResourceKey();
 assert.ok(Object.isFrozen(first));assert.notEqual(first,second);assert.deepEqual(Reflect.ownKeys(first),[]);
 const a=request(ledger,first),alias=request(ledger,first),b=request(ledger,second);
 await Promise.all([a.ready,alias.ready,b.ready]);
 assert.equal(ledger.diagnostics().used.readers,2);
 a.release();assert.equal(ledger.diagnostics().used.readers,2);
 alias.release();a.finish();b.release();b.finish();
 assert.deepEqual(ledger.diagnostics().used,zero);
});

test('foreign, forged and cloned tokens refuse without charging or retiring valid owner',()=>{
 const {ledger}=fixture(),foreign=fixture().ledger.allocateResourceKey();
 const token=ledger.allocateResourceKey();
 for(const key of [foreign,{},Object.freeze({}),structuredClone(token)])assert.throws(()=>request(ledger,key),TypeError);
 assert.deepEqual(ledger.diagnostics().used,zero);assert.equal(ledger.diagnostics().disposed,false);
 const ticket=request(ledger,'existing-string-key');ticket.release();ticket.finish();
});

test('owns checks exact captured authority without letting foreign queries dispose owner',async()=>{
 const f=fixture(),{ledger,sessionToken}=f;
 assert.equal(ledger.owns({actorId:'actor',sessionToken}),true);
 assert.equal(ledger.owns({actorId:'other',sessionToken}),false);
 assert.equal(ledger.owns({actorId:'actor',sessionToken:{}}),false);
 assert.equal(ledger.owns({get actorId(){throw Error('foreign query');}}),false);
 assert.equal(ledger.diagnostics().disposed,false);
 const ticket=request(ledger,ledger.allocateResourceKey());await ticket.ready;
 f.retire();assert.equal(ledger.owns({actorId:'actor',sessionToken}),false);
 ledger.dispose();assert.equal(ledger.diagnostics().used.readers,1);
 ticket.finish();assert.deepEqual(ledger.diagnostics().used,zero);
 assert.equal(ledger.owns({actorId:'actor',sessionToken}),false);
});
