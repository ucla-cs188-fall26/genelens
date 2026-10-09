import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceJobService } from '../src/workspace-jobs.js';

test('job subscribers share one monitor that continues after panels close and never submits', async () => {
  const calls = [], timers = [];
  let complete = false;
  const service = createWorkspaceJobService({ request: async (url, body) => {
    assert.equal(body, undefined); calls.push(url);
    if (url.endsWith('/jobs')) return [{id:'one', status:'running'}];
    if (url.endsWith('/jobs/one')) return {id:'one', status: complete ? 'completed' : 'running'};
    return [];
  }, schedule: fn => { timers.push(fn); return fn; }, unschedule: fn => { const i=timers.indexOf(fn); if(i>=0)timers.splice(i,1); } });
  const unsubscribe1=service.subscribe('a',()=>{}), unsubscribe2=service.subscribe('a',()=>{});
  await Promise.all([service.ensure('a'),service.ensure('a')]);
  assert.equal(calls.length,4); assert.equal(timers.length,1);
  unsubscribe1(); unsubscribe2(); complete=true;
  await timers.shift()();
  // Scheduled callback starts the shared async refresh; allow its promise chain.
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(service.snapshot('a').jobs[0].status,'completed'); assert.equal(timers.length,0);
  assert.equal(calls.filter(url=>url.endsWith('/jobs/one')).length,1);
  service.dispose();
});

test('job completion belongs to original workspace and failures pause after bounded retry', async () => {
  const timers=[];
  const service=createWorkspaceJobService({request:async url=>{ if(url.includes('/a/'))throw new Error('offline'); return []; },schedule:fn=>{timers.push(fn);return fn;},unschedule:()=>{}});
  await service.ensure('a'); await service.ensure('b');
  for(let i=0;i<4;i++){timers.shift()();await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(service.snapshot('a').status,'paused'); assert.equal(service.snapshot('b').status,'current'); assert.equal(timers.length,0);
  service.dispose();
});

test('stopping refresh does not cancel or submit existing remote job', async () => {
  const timers=[];let calls=0;
  const service=createWorkspaceJobService({request:async url=>{calls++;return url.endsWith('/jobs')?[{id:'j',status:'running'}]:[];},schedule:fn=>{timers.push(fn);return fn;},unschedule:fn=>timers.splice(timers.indexOf(fn),1)});
  await service.ensure('a'); service.stopAll();
  assert.equal(timers.length,0); assert.equal(calls,4); assert.equal(service.snapshot('a').jobs[0].status,'running');
  service.dispose();
});

test('malformed status endpoints preserve valid snapshots and never throw from the monitor',async()=>{
  const timers=[];let malformed=false;
  const service=createWorkspaceJobService({request:async url=>malformed?{state:{sequence:'ACGT'}}:(url.endsWith('/jobs')?[{id:'j',status:'completed'}]:[]),schedule:fn=>{timers.push(fn);return fn;},unschedule:()=>{}});
  await service.ensure('a');malformed=true;await service.refresh('a');
  assert.deepEqual(service.snapshot('a').jobs,[{id:'j',status:'completed'}]);
  assert.equal(service.snapshot('a').status,'retrying');assert.match(service.snapshot('a').error,/invalid status lists/);service.dispose();
});

test('replay suspension cannot be undone by a late completion asking for refresh',async()=>{
  let calls=0;const service=createWorkspaceJobService({request:async()=>{calls++;return [];}});
  await service.ensure('a');service.suspend();await service.refresh('a');assert.equal(calls,4);
  service.resume();await service.refresh('a');assert.equal(calls,8);service.dispose();
});
