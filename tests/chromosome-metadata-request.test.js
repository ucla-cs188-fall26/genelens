import test from 'node:test';
import assert from 'node:assert/strict';
import {createChromosomeMetadataRequest,CHROMOSOME_METADATA_READ_TIMEOUT} from '../src/chromosome-metadata-request.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function clock(){let serial=0;const timers=new Map();return {timers,setTimer(callback,ms){assert.equal(ms,20000);timers.set(++serial,callback);return serial;},clearTimer(handle){timers.delete(handle);}};}
const tick=async()=>{await Promise.resolve();await Promise.resolve();};
test('metadata factory permits only exact GET endpoint; preabort and invalid path allocate no timer/request',async()=>{
 const c=clock(),calls=[],read=createChromosomeMetadataRequest({...c,request:async(...args)=>{calls.push(args);return [];}}),parent=new AbortController();parent.abort();
 for(const url of ['/workspaces/A','/genome/hg38/region','/genome/../chromosomes','/genome/./chromosomes','https://example.test/genome/hg38/chromosomes','/genome/hg38/chromosomes?refresh=1','/genome/hg38/chromosomes/'])await assert.rejects(read(url),/exact chromosome metadata GET path/);
 await assert.rejects(read('/genome/hg38/chromosomes',{signal:parent.signal}),{name:'AbortError'});assert.equal(c.timers.size,0);assert.equal(calls.length,0);
 const retiring=new AbortController(),pending=read('/genome/hg38/chromosomes',{signal:retiring.signal}),rejected=assert.rejects(pending,{name:'AbortError'});retiring.abort();await rejected;assert.equal(c.timers.size,0);assert.equal(calls.length,0,'Retirement before dispatch microtask must not issue a GET');
 await read('/genome/GCF_000001405.40/chromosomes');assert.equal(calls[0][1],undefined);assert.ok(calls[0][2].signal instanceof AbortSignal);assert.equal(c.timers.size,0);assert.equal(CHROMOSOME_METADATA_READ_TIMEOUT,20000);
});
test('metadata observation timeout aborts request and ignores late completion',async()=>{
 const c=clock(),held=deferred();let signal;const read=createChromosomeMetadataRequest({...c,request:(_url,_body,options)=>{signal=options.signal;return held.promise;}}),pending=read('/genome/hg38/chromosomes'),rejected=assert.rejects(pending,{name:'ChromosomeMetadataReadTimeout'});await tick();c.timers.values().next().value();await rejected;assert.equal(signal.aborted,true);assert.equal(c.timers.size,0);held.resolve([{name:'late',size:1}]);await tick();assert.equal(c.timers.size,0);
});
test('retirement settles even if request ignores abort, removes listener and clears deadline',async()=>{
 const c=clock(),held=deferred(),parent=new AbortController();let added=0,removed=0,signal;const add=parent.signal.addEventListener.bind(parent.signal),remove=parent.signal.removeEventListener.bind(parent.signal);parent.signal.addEventListener=(...args)=>{added++;return add(...args);};parent.signal.removeEventListener=(...args)=>{removed++;return remove(...args);};const read=createChromosomeMetadataRequest({...c,request:(_url,_body,options)=>{signal=options.signal;return held.promise;}}),pending=read('/genome/hg19/chromosomes',{signal:parent.signal}),rejected=assert.rejects(pending,{name:'AbortError'});await tick();parent.abort();await rejected;assert.equal(signal.aborted,true);assert.equal(c.timers.size,0);assert.equal(added,1);assert.equal(removed,1);held.reject(Error('Late ignored request failure'));await tick();
});
test('settled request clears timer; retained old deadline cannot affect a new request',async()=>{
 const c=clock(),held=deferred();let calls=0,newSignal;const read=createChromosomeMetadataRequest({...c,request:(_url,_body,options)=>{calls++;if(calls===1)return Promise.resolve([{name:'chr1',size:100}]);newSignal=options.signal;return held.promise;}});const first=read('/genome/hg38/chromosomes'),old=c.timers.values().next().value();assert.deepEqual(await first,[{name:'chr1',size:100}]);const next=read('/genome/hg19/chromosomes');await tick();old();assert.equal(newSignal.aborted,false);assert.equal(c.timers.size,1);held.resolve([]);await next;assert.equal(c.timers.size,0);
 const error=Error('Current failure'),failed=createChromosomeMetadataRequest({...c,request:async()=>{throw error;}});await assert.rejects(failed('/genome/hg38/chromosomes'),actual=>actual===error);assert.equal(c.timers.size,0);
});
test('default actual api observation includes JSON body parse and late body cannot revive timed-out result',async()=>{
 const previous=globalThis.fetch,c=clock(),body=deferred();let signal;globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/genome/hg38/chromosomes');assert.equal(options.method,'GET');signal=options.signal;return {ok:true,json:()=>body.promise};};
 try{const pending=createChromosomeMetadataRequest(c)('/genome/hg38/chromosomes'),rejected=assert.rejects(pending,{name:'ChromosomeMetadataReadTimeout'});await tick();c.timers.values().next().value();await rejected;assert.equal(signal.aborted,true);assert.equal(c.timers.size,0);body.resolve([]);await tick();}finally{body.resolve([]);globalThis.fetch=previous;}
});
test('invalid deadline and timer-allocation failure fail before metadata dispatch',async()=>{
 for(const timeoutMs of [0,20001,NaN])assert.throws(()=>createChromosomeMetadataRequest({timeoutMs}),/deadline/);let sent=0;const error=Error('timer unavailable'),read=createChromosomeMetadataRequest({setTimer:()=>{throw error;},clearTimer(){},request:async()=>{sent++;return [];}});await assert.rejects(read('/genome/hg38/chromosomes'),actual=>actual===error);assert.equal(sent,0);
});
