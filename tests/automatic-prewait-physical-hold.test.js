import test from 'node:test';
import assert from 'node:assert/strict';
import {retainOwnedAutomaticOutput,retainOwnedAutomaticSelection,prepareOwnedAutomaticConsumers} from '../src/owned-automatic-output-worker.js';
import {automaticOutputSourceFixture as fixture,automaticOutputInput as input,automaticOutputZero as zero} from './helpers/owned-automatic-output-source-fixture.js';
const acquire=(kind,root,signal)=>kind==='selection'?retainOwnedAutomaticSelection(root,root.result.motifs.hits[0],{signal,isSelectionCurrent:()=>true}):kind==='consumers'?prepareOwnedAutomaticConsumers(root,{signal}):retainOwnedAutomaticOutput(root,{signal});
async function blockRows(f){const capacity=f.ledger.diagnostics().capacity,used=f.governor.diagnostics().used;const ticket=f.ledger.request({key:f.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:0,retainedBytes:0,rowSlots:capacity.rowSlots-used.rowSlots,keySlots:0}});await ticket.ready;assert.equal(ticket.snapshot().status,'admitted');return ticket;}
function finish(ticket){ticket.release();ticket.finish();}
for(const kind of ['output','consumers','selection'])test(`queued ${kind} captures exact original backing before its wrapper grant`,()=>fixture(async f=>{
 await f.boundary.dispatch({id:1,key:'queued-'+kind,input:input(),isCandidateCurrent:()=>true});const root=(await f.receive()).output,blocker=await blockRows(f),cancel=new AbortController();let pending;
 try{
  pending=acquire(kind,root,cancel.signal);pending.catch(()=>{});root.release();assert.equal(root.isCurrent(),false);
  assert.ok(f.governor.diagnostics().used.retainedBytes>0,'pending acquisition must physically retain the original after the last public root releases');
  f.owner.abort();assert.ok(f.governor.diagnostics().used.retainedBytes>0,'permission retirement cannot refund a still-captured pending alias synchronously');
  await assert.rejects(pending,error=>error.name==='AbortError');pending=null;assert.equal(f.governor.diagnostics().used.retainedBytes,0,'cleared pending aliases acknowledge their own exact source');
 }finally{cancel.abort();await pending?.catch(()=>{});root.release();finish(blocker);}
 assert.deepEqual(f.governor.diagnostics().used,zero);
}));
test('old cancelled queued selection cleanup preserves an independently committed successor',()=>fixture(async f=>{
 await f.boundary.dispatch({id:1,key:'old',input:input(),isCandidateCurrent:()=>true});const old=(await f.receive()).output,next=f.next();await f.boundary.dispatch({id:2,key:'new',input:input(),isCandidateCurrent:()=>true});const successor=(await next).output,successorRetained=f.governor.diagnostics().used.retainedBytes;let blocker,pending;const cancel=new AbortController();
 try{
  blocker=await blockRows(f);pending=acquire('selection',old,cancel.signal);pending.catch(()=>{});old.release();cancel.abort();await assert.rejects(pending,error=>error.name==='AbortError');pending=null;
  assert.equal(successor.isCurrent(),true);assert.equal(successor.result.motifs.hits[0].name,'EcoRI');assert.ok(f.governor.diagnostics().used.retainedBytes>0);assert.ok(f.governor.diagnostics().used.retainedBytes<successorRetained);
  finish(blocker);blocker=null;const held=await retainOwnedAutomaticOutput(successor);assert.equal(held.result,successor.result);old.release();assert.equal(held.isCurrent(),true);successor.release();held.release();assert.deepEqual(f.governor.diagnostics().used,zero);
 }finally{cancel.abort();await pending?.catch(()=>{});if(blocker)finish(blocker);old.release();successor.release();}
}));
