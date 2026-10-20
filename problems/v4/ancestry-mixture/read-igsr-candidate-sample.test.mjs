import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readIgsrCandidateSample,readIgsrExactSample} from './read-igsr-exact-sample.mjs';
import {describeIGSRCandidateRequests,validateIGSRCandidateRequestPlan} from './igsr-candidate-request-plan.mjs';
import {observeIgsrCandidateBatch} from './capture-igsr-candidate-samples.mjs';
const digest=raw=>createHash('sha256').update(raw).digest('hex');
function response(url,raw,{status=404,finalURL=url,headers={}}={}){let index=0;return {url:finalURL,status,ok:status===200,redirected:false,headers:{get:name=>Object.hasOwn(headers,name)?headers[name]:name==='content-type'?'text/plain':name==='content-length'?String(raw.length):null},body:{getReader:()=>({read:async()=>index++?{done:true}:{done:false,value:raw},cancel:async()=>{},releaseLock(){}})}};}

test('candidate literal technical ID retains exact404 bytes without following aliases or changing default2 behavior',async()=>{
  const id='LP6005441-DNA_G07',raw=Buffer.from('Not found; S_Mayan-1 is not followed');let calls=0;
  await assert.rejects(readIgsrCandidateSample(id,{remainingBatchSoftMs:300000,fetchImpl:async(url,options)=>{calls++;assert.equal(url,'https://www.internationalgenome.org/api/beta/sample/'+encodeURIComponent(id));assert.equal(options.redirect,'error');return response(url,raw);}}),error=>{
    assert.equal(error.message,'UNRESOLVED_HTTP_STATUS');assert.deepEqual(error.observation.rawBytes,raw);assert.equal(error.observation.sha256,digest(raw));assert.equal(error.observation.rawIsCompleteBody,true);assert.equal(error.observation.candidateStatus,'UNRESOLVED');assert.equal(error.observation.metadata,null);assert.equal(error.observation.softIoDeadlineMs,20000);return true;
  });
  assert.equal(calls,1);
  await assert.rejects(readIgsrExactSample(id,{fetchImpl:async()=>{calls++;}}),/allowlist/);assert.equal(calls,1);
  for(const foreign of ['HGDP00855','HGDP01012','S_Mayan-1','../HGDP00703','https://example.invalid'])await assert.rejects(readIgsrCandidateSample(foreign,{remainingBatchSoftMs:1,fetchImpl:async()=>{calls++;}}),/allowlist/);
  assert.equal(calls,1);
});
test('candidate canonical-name mismatch remains unresolved complete raw evidence',async()=>{
  const raw=Buffer.from(JSON.stringify({_source:{name:'HGDP00855',biosampleId:null,synonyms:['LP6005441-DNA_G07'],relatedSample:[]}}));let calls=0;
  await assert.rejects(readIgsrCandidateSample('LP6005441-DNA_G07',{remainingBatchSoftMs:1000,fetchImpl:async url=>{calls++;return response(url,raw,{status:200,headers:{'content-type':'application/json'}});}}),error=>{assert.equal(error.message,'UNRESOLVED_METADATA_IDENTITY_OR_SCHEMA');assert.deepEqual(error.observation.rawBytes,raw);assert.equal(error.observation.metadata,null);return true;});assert.equal(calls,1);
});

test('candidate HTTP200 nonJSON retains bounded error-page bytes without accepting metadata',async()=>{
  const raw=Buffer.from('<html>Temporary upstream error</html>');
  await assert.rejects(readIgsrCandidateSample('HGDP00703',{remainingBatchSoftMs:1000,fetchImpl:async url=>response(url,raw,{status:200,headers:{'content-type':'text/html'}})}),error=>{
    assert.equal(error.message,'UNRESOLVED_CONTENT_TYPE');assert.deepEqual(error.observation.rawBytes,raw);assert.equal(error.observation.rawIsCompleteBody,true);assert.equal(error.observation.metadata,null);return true;
  });
});
test('candidate remaining clock clamps request deadline and refuses nonpositive budgets before fetch',async t=>{
  let calls=0;for(const remainingBatchSoftMs of [undefined,0,-1,1.5,300001])await assert.rejects(readIgsrCandidateSample('HGDP00703',{remainingBatchSoftMs,fetchImpl:async()=>{calls++;}}),/remaining batch/);assert.equal(calls,0);
  t.mock.timers.enable({apis:['setTimeout']});
  try{let signal;const pending=readIgsrCandidateSample('HGDP00703',{remainingBatchSoftMs:25,fetchImpl:async(_url,options)=>{calls++;signal=options.signal;return new Promise(()=>{});}});const rejected=assert.rejects(pending,error=>{assert.equal(error.observation.softIoDeadlineMs,25);assert.equal(error.observation.cancellationCompletionCertified,false);return true;});t.mock.timers.tick(25);await rejected;assert.equal(signal.aborted,true);}finally{t.mock.timers.reset();}
});
test('strict plan-content validator rejects mutation/accessors and returns detached frozen snapshot without sourcebyte claims',()=>{
  const plan=structuredClone(describeIGSRCandidateRequests()),snapshot=validateIGSRCandidateRequestPlan(plan);
  assert.notEqual(snapshot,plan);assert.ok(Object.isFrozen(snapshot.requests[0]));
  for(const mutate of [p=>{p.requests[0].url='https://evil.invalid';},p=>{p.requests[0].sourceSampleId='HGDP00855';},p=>{p.limits.maxRetries=1;},p=>{p.limits.batchSoftDeadlineMs=300001;},p=>{p.metadataPin.sha256='0'.repeat(64);},p=>{p.extra=true;},p=>{Object.defineProperty(p,'status',{enumerable:true,get(){throw Error('Must not execute');}});}]){const changed=structuredClone(plan);mutate(changed);assert.throws(()=>validateIGSRCandidateRequestPlan(changed),/plan-/);}
});
test('actual serial batch stops admitting at soft300s and publishes every unadmitted ID explicitly',async()=>{
  const plan=structuredClone(describeIGSRCandidateRequests()),published=[];let clock=0,calls=0,active=0;
  const summary=await observeIgsrCandidateBatch(plan,{now:()=>clock,fetchImpl:async url=>{calls++;active++;assert.equal(active,1);const result=response(url,Buffer.from('unresolved'));active--;return result;},publishOutcome:async(id,raw,receipt)=>{published.push({id,raw:Uint8Array.from(raw),receipt});if(published.length===1){clock=300000;plan.requests[1].url='https://not-followed.invalid';}}});
  assert.equal(calls,1);assert.equal(published.length,62);assert.equal(summary.results[0].status,'UNRESOLVED');
  assert.ok(summary.results.slice(1).every(row=>!row.admitted&&row.reason==='BATCH_SOFT_DEADLINE'&&row.retainedBytes===0));
  assert.equal(summary.metadataByteGatePassedByCapture,false);assert.equal(summary.scientificAcceptance,false);assert.equal(summary.totalRetainedBytes,Buffer.byteLength('unresolved'));
});
test('actual batch continues bounded unresolved failures in exact frozen order with one GET per ID',async()=>{
  const plan=describeIGSRCandidateRequests(),urls=[],receipts=[];
  const summary=await observeIgsrCandidateBatch(plan,{now:()=>0,fetchImpl:async url=>{urls.push(url);return response(url,Buffer.from('404'));},publishOutcome:async(id,raw,receipt)=>{receipts.push(receipt);assert.equal(raw.length,3);assert.equal(receipt.status,'UNRESOLVED');}});
  assert.deepEqual(urls,plan.requests.map(request=>request.url));assert.equal(new Set(urls).size,62);assert.equal(summary.results.length,62);assert.equal(summary.totalRetainedBytes,186);assert.equal(summary.allRequestsAdmitted,true);assert.ok(receipts.every(row=>row.rightsAssessed===false&&row.independenceAssessed===false));
});
test('actual batch passes remaining25ms into reader then admits no requests after deadline',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  try{
    let clock=0,calls=0;const receipts=[];
    const pending=observeIgsrCandidateBatch(describeIGSRCandidateRequests(),{now:()=>clock,fetchImpl:async url=>{calls++;return calls===1?response(url,Buffer.from('404')):new Promise(()=>{});},publishOutcome:async(_id,_raw,receipt)=>{receipts.push(receipt);clock=receipts.length===1?299975:300000;}});
    for(let turn=0;turn<100&&calls<2;turn++)await Promise.resolve();assert.equal(calls,2);
    t.mock.timers.tick(25);const summary=await pending;
    assert.equal(receipts[1].softIoDeadlineMs,25);assert.equal(receipts[1].status,'UNRESOLVED');assert.equal(calls,2);
    assert.ok(summary.results.slice(2).every(result=>result.status==='UNADMITTED'&&result.reason==='BATCH_SOFT_DEADLINE'));
  }finally{t.mock.timers.reset();}
});
