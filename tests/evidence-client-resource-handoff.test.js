import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';

const intent={id:'alias',catalogId:'catalog',sourceTrack:'provider',assembly:'hg38',source:'UCSC',sourceVersion:'v1'};
const options={intent,assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}};
async function fixture(run,{version='v1',extra=false}={}){
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const response=evidenceWireResponse(url,{sourceVersion:version,features:[{id:'row',start:1,end:4,value:0}]},{sourceTrack:'provider'});
  if(!extra)return response;
  return new Response(await response.text()+'{}\n',{headers:response.headers});
 };
 try{await run();}finally{globalThis.fetch=original;}
}

test('actual client forwards immutable decoder allocation and cleanup receipts before ready publication',()=>fixture(async()=>{
 const order=[];let terminal;
 const result=await fetchEvidenceProgress({...options,
  onPage(value,allocation){order.push('page');assert.ok(Object.isFrozen(value));assert.ok(Object.isFrozen(allocation));assert.equal(allocation.rows,1);assert.ok(allocation.frameBytes>0);},
  onRoot(){order.push('root');},
  onValidatedTerminal(value,allocation){order.push('terminal');terminal=value;assert.ok(Object.isFrozen(value));assert.equal(allocation.rows,1);},
  onReaderCleanup(receipt){order.push('cleanup');assert.deepEqual(receipt,{status:'confirmed',reason:'clean-eof'});},
 });
 order.push('ready');assert.deepEqual(order,['page','root','terminal','cleanup','ready']);
 assert.equal(result.features,terminal.features);assert.equal(result.id,'alias');assert.equal(result.status,'ready');
}));

test('requested version refusal cannot transfer a mismatched page or terminal',()=>fixture(async()=>{
 let pages=0,terminals=0,roots=0;const cleanup=[];
 await assert.rejects(fetchEvidenceProgress({...options,onPage(){pages++;},onValidatedTerminal(){terminals++;},onRoot(){roots++;},onReaderCleanup:value=>cleanup.push(value)}),/version differs/);
 assert.deepEqual([pages,terminals,roots],[0,0,0]);assert.equal(cleanup.length,1);assert.equal(cleanup[0].status,'confirmed');
},{version:'v2'}));

test('terminal allocation is not ready authority when an extra frame follows',()=>fixture(async()=>{
 let terminals=0;const cleanup=[];
 const result=await fetchEvidenceProgress({...options,onValidatedTerminal(){terminals++;},onReaderCleanup:value=>cleanup.push(value)});
 assert.equal(terminals,1);assert.equal(result.status,'partial');assert.equal(result.completeness.complete,false);assert.equal(cleanup.length,1);
},{extra:true}));

test('allocation refusal preserves partial root and cleanup observer failure stays sanitized',()=>fixture(async()=>{
 const diagnostics=[];
 const result=await fetchEvidenceProgress({...options,onValidatedTerminal(){throw Error('controlled quota refusal');},onReaderCleanup(){return Promise.reject(Error('private observer payload'));},onCleanupObserverFailure:value=>diagnostics.push(value)});
 await Promise.resolve();assert.equal(result.status,'partial');assert.equal(result.completeness.complete,false);
 assert.deepEqual(diagnostics,[{code:'CLEANUP_OBSERVER_FAILED'}]);
}));
