import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidenceSharedReader} from '../src/evidence-shared-reader.js';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';

test('actual client early ownership refusal confirms no native allocation and refunds admitted ticket',async()=>{
 const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
 const reservation={readers:1,transientBytes:8192,retainedBytes:65536,rowSlots:256,keySlots:1024};
 const sessionToken={};let live=true,fetches=0;
 const ledger=createEvidenceResourceLedger({actorId:'a',sessionToken,isCurrent:()=>live,capacity:reservation,foregroundReserve:zero});
 const old=globalThis.fetch;globalThis.fetch=()=>{fetches++;assert.fail('retired preflight must never fetch');};
 const factory=createEvidenceSharedReader({actorId:'a',sessionToken,isCurrent:()=>live,resourceLedger:ledger,resourcePolicy:{reservation,priority:'evidence'},
  request:options=>{live=false;return fetchEvidenceProgress(options);}});
 try{
  const lease=factory.acquire({intent:{id:'genes',catalogId:'catalog',sourceTrack:'provider',assembly:'hg38',source:'UCSC',kind:'genes'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}});
  await assert.rejects(lease.ready,{name:'AbortError'});
  for(let index=0;index<30;index++)await Promise.resolve();
  assert.equal(fetches,0);assert.deepEqual(ledger.diagnostics().used,zero,'no body/native reader existed; admitted reservation must finish');
 }finally{factory.dispose();ledger.dispose();globalThis.fetch=old;}
});
