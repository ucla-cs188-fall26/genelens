import test from 'node:test';
import assert from 'node:assert/strict';
import {retryAfterMilliseconds,isRetryableEvidenceTransport,retryEvidenceTransport,abortableEvidenceDelay} from '../shared/evidence-transport-retry.js';
import {api} from '../src/api.js';

test('Retry-After supports seconds and dates with finite bounded delays',()=>{
  assert.equal(retryAfterMilliseconds('2'),2000);assert.equal(retryAfterMilliseconds('999999'),30000);
  assert.equal(retryAfterMilliseconds('Thu, 01 Jan 1970 00:00:04 GMT',1000),3000);
  assert.equal(retryAfterMilliseconds('Thu, 01 Jan 1970 00:00:00 GMT',1000),0);
  for(const value of [null,'','not a date'])assert.equal(retryAfterMilliseconds(value),null);
});
test('only transport failures and eligible HTTP statuses retry, never abort or invalid data',()=>{
  for(const status of [429,500,502,503,504])assert.equal(isRetryableEvidenceTransport({status}),true);
  for(const status of [400,401,403,404,409,422,501,505])assert.equal(isRetryableEvidenceTransport({status}),false);
  assert.equal(isRetryableEvidenceTransport({transportFailure:true}),true);
  assert.equal(isRetryableEvidenceTransport({name:'AbortError',transportFailure:true}),false);
  assert.equal(isRetryableEvidenceTransport(new Error('Invalid evidence record list')),false);
});
test('retry budget is three attempts, preserves Retry-After and returns only successful result',async()=>{
  let count=0;const waits=[],states=[];
  const result=await retryEvidenceTransport(async()=>{if(++count<3)throw {status:503,retryAfterMs:2000};return 'page';},{wait:async delay=>waits.push(delay),onRetry:value=>states.push(value)});
  assert.equal(result,'page');assert.equal(count,3);assert.deepEqual(waits,[2000,2000]);assert.deepEqual(states.map(value=>value.attempt),[2,3]);
  count=0;await assert.rejects(retryEvidenceTransport(async()=>{count++;throw Error('bad data');},{wait:async()=>assert.fail('no retry')}),/bad data/);assert.equal(count,1);
  count=0;await assert.rejects(retryEvidenceTransport(async()=>{count++;throw Object.assign(Error('offline'),{transportFailure:true});},{wait:async()=>{}}),/offline/);assert.equal(count,3);
});
test('abort rejects an outstanding delay and blocks any following attempt',async()=>{
  const controller=new AbortController();let attempts=0;
  const pending=retryEvidenceTransport(async()=>{attempts++;throw {status:503};},{signal:controller.signal,onRetry:()=>controller.abort()});
  await assert.rejects(pending,{name:'AbortError'});assert.equal(attempts,1);
  const waiting=abortableEvidenceDelay(30000,controller.signal);await assert.rejects(waiting,{name:'AbortError'});
});
test('API annotates transport failure, preserves non-JSON HTTP error status, and never retries itself',async()=>{
  const original=globalThis.fetch;let calls=0;
  try{
    globalThis.fetch=async()=>{calls++;return {ok:false,status:503,headers:{get:()=> '3'},json:async()=>{throw SyntaxError('HTML');}};};
    await assert.rejects(api('/track'),error=>error.status===503&&error.retryAfterMs===3000);assert.equal(calls,1);
    globalThis.fetch=async()=>({ok:true,json:async()=>{throw SyntaxError('bad success JSON');}});
    await assert.rejects(api('/track'),error=>error instanceof SyntaxError&&!error.transportFailure&&!error.status);
    globalThis.fetch=async()=>({ok:true,json:async()=>{throw TypeError('body stream terminated');}});
    await assert.rejects(api('/track'),error=>error.name==='TypeError'&&error.transportFailure===true);
    globalThis.fetch=async()=>{throw TypeError('offline');};await assert.rejects(api('/track'),error=>error.transportFailure===true);
    globalThis.fetch=async()=>{throw new DOMException('cancel','AbortError');};await assert.rejects(api('/track'),error=>error.name==='AbortError'&&!error.transportFailure);
  }finally{globalThis.fetch=original;}
});
