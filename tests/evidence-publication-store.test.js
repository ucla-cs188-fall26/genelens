import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedFixture,zeroResource} from './helpers/evidence-owned-fixture.js';
const library=()=>import('../src/evidence-publication-store.js');
const initialSnapshot=()=>Object.freeze({id:'initial',tracks:Object.freeze([])});
test('captured connection capabilities reject wrong and disconnected ACKs across same-token reconnection',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()}),token={};
 const old=store.connect(token),permit=await store.acquirePublication(),receipt=permit.publish(f.fund('next'));let committed=false;receipt.committed.then(()=>committed=true);
 assert.equal(store.commit(store.getSnapshot(),{}),false);assert.equal(committed,false);
 old.disconnect();const current=store.connect(token);assert.equal(old.commit(store.getSnapshot()),false);
 old.disconnect();assert.equal(current.commit(store.getSnapshot()),true);await receipt.committed;assert.equal(committed,true);
 assert.equal(old.commit(store.getSnapshot()),false);current.disconnect();store.dispose();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);
});
test('payload-less permits preserve FIFO, waiting abort and unused release without silently building snapshots',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()}),order=[];
 const first=await store.acquirePublication(),controller=new AbortController();
 const second=store.acquirePublication({signal:controller.signal}),third=store.acquirePublication().then(permit=>{order.push('third');return permit;}),fourth=store.acquirePublication().then(permit=>{order.push('fourth');return permit;});
 controller.abort();await assert.rejects(second,{name:'AbortError'});first.release();first.release();
 const p3=await third;assert.deepEqual(order,['third']);p3.release();const p4=await fourth;assert.deepEqual(order,['third','fourth']);p4.release();
 assert.equal(store.diagnostics().waitingPublishers,0);assert.deepEqual(f.ledger.diagnostics().used,zeroResource);store.dispose();
});
test('failed publish keeps caller ownership and unused permit; published release cannot refund uncommitted payload',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),foreign=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()}),permit=await store.acquirePublication(),data=f.fund('own'),other=foreign.fund('foreign');
 assert.throws(()=>permit.publish({snapshot:data.snapshot,ownership:other.ownership}));
 assert.throws(()=>permit.publish({snapshot:{id:'mutable'},ownership:data.ownership}));
 assert.equal(f.ledger.diagnostics().used.retainedBytes,100);const retained=data.ownership.retain();retained.release();
 const receipt=permit.publish(data);receipt.committed.catch(()=>{});permit.release();assert.equal(f.ledger.diagnostics().used.retainedBytes,100);
 other.ownership.release();store.dispose();await assert.rejects(receipt.committed,{name:'AbortError'});assert.deepEqual(f.ledger.diagnostics().used,zeroResource);
});
test('actor retirement refuses ACK and future permits while native decoder charge survives until captured finish',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()}),connection=store.connect({}),permit=await store.acquirePublication(),receipt=permit.publish(f.fund('pending'));
 receipt.committed.catch(()=>{});
 const ticket=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zeroResource,readers:1}});await ticket.ready;
 f.retire();assert.equal(connection.commit(store.getSnapshot()),false);store.dispose();await assert.rejects(receipt.committed,{name:'AbortError'});
 assert.equal(f.ledger.diagnostics().used.readers,1);assert.throws(()=>store.acquirePublication(),{name:'AbortError'});
 ticket.finish();ticket.release();assert.deepEqual(f.ledger.diagnostics().used,zeroResource);
});

test('one publication visits a self-readded observer once, not again through the live Set',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()});let calls=0,remove;
 const listener=()=>{calls++;if(calls<=2){remove();remove=store.subscribe(listener);}};remove=store.subscribe(listener);
 const permit=await store.acquirePublication(),receipt=permit.publish(f.fund('reentrant'));receipt.committed.catch(()=>{});
 try{assert.equal(calls,1);}finally{remove();store.dispose();}
});
test('new observer registered during notification starts with the next publication, not the current one',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()});let late=0;
 const lateListener=()=>late++;const remove=store.subscribe(()=>store.subscribe(lateListener));
 const permit=await store.acquirePublication(),receipt=permit.publish(f.fund('new-listener'));receipt.committed.catch(()=>{});
 try{assert.equal(late,0);}finally{remove();store.dispose();}
});
test('throwing and asynchronously rejecting observers do not replace publication or leak raw diagnostics',async()=>{
 const {createEvidencePublicationStore}=await library(),f=ownedFixture(),store=createEvidencePublicationStore({...f,initialSnapshot:initialSnapshot()}),connection=store.connect({});let positive=0;
 const one=store.subscribe(()=>{throw Error('private detail');}),two=store.subscribe(()=>Promise.reject(Error('other private detail'))),three=store.subscribe(()=>positive++);
 const permit=await store.acquirePublication(),receipt=permit.publish(f.fund('observers'));await Promise.resolve();await Promise.resolve();
 try{assert.equal(positive,1);assert.equal(store.diagnostics().observerFailures,2);assert.equal(connection.commit(store.getSnapshot()),true);await receipt.committed;assert.equal(JSON.stringify(store.diagnostics()).includes('private'),false);}finally{one();two();three();store.dispose();}
});
