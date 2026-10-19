import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceReadLeases} from '../server/workspace-read-leases.js';
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Harness deadline')),10000);})]);}finally{clearTimeout(timer);}}

test('pending opens are invalidated before attachment; close once and writer priority are per physical path',{timeout:20000},async()=>{
 const leases=createWorkspaceReadLeases(),lease=leases.reserve('A'),intent=leases.beginWrite('A');let closes=0;
 try{
  assert.equal(lease.invalidated,true);assert.equal(leases.reserve('A'),null);assert.equal(leases.blocked('A'),leases.blocked('A'));
  const other=leases.reserve('B');await other.attach({close:async()=>{}});await other.close();
  await lease.attach({close:async()=>{closes++;}});await bounded(intent.quiesce());await lease.close();assert.equal(closes,1);
 }finally{lease.failedOpen();intent.release();}
 const fresh=leases.reserve('A');await fresh.attach({close:async()=>{}});await fresh.close();
});

test('writer waits for actual close; failed close stays tracked across subsequent writer attempts',{timeout:20000},async()=>{
 const leases=createWorkspaceReadLeases(),release=deferred(),entered=deferred(),lease=leases.reserve('A');let closes=0;
 await lease.attach({close:async()=>{closes++;entered.resolve();await release.promise;throw Error('uncertain close');}});
 const intent=leases.beginWrite('A');let waiting;
 try{waiting=intent.quiesce();waiting.catch(()=>{});await bounded(entered.promise);assert.equal(leases.reserve('A'),null);}
 finally{release.resolve();await assert.rejects(bounded(waiting),/uncertain close/);intent.release();}
 const retry=leases.beginWrite('A');try{await assert.rejects(bounded(retry.quiesce()),/uncertain close/);assert.equal(closes,1);}finally{retry.release();}
});

test('missing pending open has a finite writer coordination ceiling and late handle is still closed',{timeout:20000},async()=>{
 const leases=createWorkspaceReadLeases(),lease=leases.reserve('A'),intent=leases.beginWrite('A');let closes=0;
 try{await assert.rejects(bounded(intent.quiesce()),/coordination deadline/);}
 finally{await lease.attach({close:async()=>{closes++;}});await lease.close();intent.release();}
 assert.equal(closes,1);
});
