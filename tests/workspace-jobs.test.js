import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceJobService } from '../src/workspace-jobs.js';

test('explicit monitoring pause survives replay, eviction and reload until deliberate resume', async () => {
  const saved=new Map(),calls=[];
  const options={request:async url=>{calls.push(url);return url.endsWith('/computation-policies')?{runs:[]}:[];},readPaused:id=>saved.get(id),writePaused:(id,value)=>saved.set(id,value),retainedWorkspaces:1};
  const service=createWorkspaceJobService(options);
  service.stop('a');service.suspend();service.resume();
  await service.refresh('a');await service.ensure('a');
  assert.equal(calls.length,0);
  await service.ensure('b');const before=calls.length;
  await service.refresh('a');assert.equal(calls.length,before);
  assert.equal(service.snapshot('a').monitoringPaused,true);
  service.dispose();
  const restored=createWorkspaceJobService(options);
  await restored.ensure('a');assert.equal(calls.length,before);
  await restored.resumeWorkspace('a');assert.equal(calls.length,before+4);
  assert.equal(saved.get('a'),false);assert.equal(restored.snapshot('a').monitoringPaused,false);
  restored.dispose();
});

test('replay suspension alone does not persist a user pause', async () => {
  const writes=[];
  const service=createWorkspaceJobService({request:async url=>url.endsWith('/computation-policies')?{runs:[]}:[],writePaused:(...args)=>writes.push(args)});
  await service.ensure('a');service.suspend();service.resume();await service.refresh('a');
  assert.deepEqual(writes,[]);assert.equal(service.snapshot('a').status,'current');
  service.dispose();
});

test('job subscribers share one monitor that continues after panels close and never submits', async () => {
  const calls = [], timers = [];
  let complete = false;
  const service = createWorkspaceJobService({ request: async (url, body) => {
    assert.equal(body, undefined); calls.push(url);
    if (url.endsWith('/jobs')) return [{id:'one', status:'running'}];
    if (url.endsWith('/jobs/one')) return {id:'one', status: complete ? 'completed' : 'running'};
    return url.endsWith('/computation-policies')?{runs:[]}:[];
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
  const service=createWorkspaceJobService({request:async url=>{ if(url.includes('/a/'))throw new Error('offline'); return url.endsWith('/computation-policies')?{runs:[]}:[]; },schedule:fn=>{timers.push(fn);return fn;},unschedule:()=>{}});
  await service.ensure('a'); await service.ensure('b');
  for(let i=0;i<4;i++){timers.shift()();await new Promise(resolve=>setImmediate(resolve));}
  assert.equal(service.snapshot('a').status,'paused'); assert.equal(service.snapshot('b').status,'current'); assert.equal(timers.length,0);
  service.dispose();
});

test('stopping refresh does not cancel or submit existing remote job', async () => {
  const timers=[];let calls=0;
  const service=createWorkspaceJobService({request:async url=>{calls++;return url.endsWith('/jobs')?[{id:'j',status:'running'}]:url.endsWith('/computation-policies')?{runs:[]}:[];},schedule:fn=>{timers.push(fn);return fn;},unschedule:fn=>timers.splice(timers.indexOf(fn),1)});
  await service.ensure('a'); service.stopAll();
  assert.equal(timers.length,0); assert.equal(calls,4); assert.equal(service.snapshot('a').jobs[0].status,'running');
  service.dispose();
});

test('malformed status endpoints preserve valid snapshots and never throw from the monitor',async()=>{
  const timers=[];let malformed=false;
  const service=createWorkspaceJobService({request:async url=>malformed?{state:{sequence:'ACGT'}}:(url.endsWith('/jobs')?[{id:'j',status:'completed'}]:url.endsWith('/computation-policies')?{runs:[]}:[]),schedule:fn=>{timers.push(fn);return fn;},unschedule:()=>{}});
  await service.ensure('a');malformed=true;await service.refresh('a');
  assert.deepEqual(service.snapshot('a').jobs,[{id:'j',status:'completed'}]);
  assert.equal(service.snapshot('a').status,'retrying');assert.match(service.snapshot('a').error,/invalid status lists/);service.dispose();
});

test('replay suspension cannot be undone by a late completion asking for refresh',async()=>{
  let calls=0;const service=createWorkspaceJobService({request:async url=>{calls++;return url.endsWith('/computation-policies')?{runs:[]}:[];}});
  await service.ensure('a');service.suspend();await service.refresh('a');assert.equal(calls,4);
  service.resume();await service.refresh('a');assert.equal(calls,8);service.dispose();
});

test('replay also prevents discovery through ensure for newly encountered workspaces',async()=>{
  let calls=0;const service=createWorkspaceJobService({request:async url=>{calls++;return url.endsWith('/computation-policies')?{runs:[]}:[];}});
  service.suspend();await service.ensure('new');await service.refresh('new');
  assert.equal(calls,0);
  service.resume();await service.refresh('new');assert.equal(calls,4);service.dispose();
});

test('a response arriving after stop retains output without resuming monitoring',async()=>{
  let release;const barrier=new Promise(resolve=>release=resolve),timers=[];
  const service=createWorkspaceJobService({request:async url=>{await barrier;return url.endsWith('/jobs')?[{id:'j',status:'running'}]:url.endsWith('/computation-policies')?{runs:[]}:[];},schedule:fn=>{timers.push(fn);return fn;}});
  const pending=service.ensure('a');service.stop('a');release();await pending;
  assert.equal(service.snapshot('a').status,'paused');
  assert.equal(service.snapshot('a').jobs[0].id,'j');assert.equal(timers.length,0);service.dispose();
});

test('dormant workspace caches remain bounded and evicted jobs rediscover from ledger',async()=>{
  const calls=[];const service=createWorkspaceJobService({retainedWorkspaces:3,request:async url=>{calls.push(url);return url.endsWith('/computation-policies')?{runs:[]}:[];}});
  for(let i=0;i<100;i++)await service.ensure(String(i));
  assert.equal(service.diagnostics().workspaces,3);
  await service.ensure('0');assert.equal(calls.filter(url=>url==='/workspaces/0/models').length,2);
  assert.equal(service.diagnostics().monitors,0);service.dispose();
});

test('cache eviction preserves mounted subscribers and running job monitors',async()=>{
  const timers=new Set();const service=createWorkspaceJobService({retainedWorkspaces:2,request:async url=>url==='/workspaces/running/alphafold/jobs'?[{id:'j',status:'running'}]:url.endsWith('/computation-policies')?{runs:[]}:[],schedule:fn=>{timers.add(fn);return fn;},unschedule:fn=>timers.delete(fn)});
  const unsubscribe=service.subscribe('mounted',()=>{});
  await service.ensure('mounted');const snapshot=service.snapshot('mounted');await service.ensure('running');
  for(let i=0;i<20;i++)await service.ensure(String(i));
  assert.equal(service.snapshot('mounted'),snapshot);
  assert.equal(service.snapshot('running').jobs[0].id,'j');
  assert.equal(service.diagnostics().monitors,1);assert.equal(timers.size,1);
  unsubscribe();service.dispose();assert.equal(timers.size,0);
});

test('disposing a service suppresses late notifications and retries',async()=>{
  let release;const barrier=new Promise(resolve=>release=resolve);let notifications=0,timers=0;
  const service=createWorkspaceJobService({request:async url=>{await barrier;return url.endsWith('/computation-policies')?{runs:[]}:[];},schedule:()=>++timers});
  service.subscribe('a',()=>notifications++);const pending=service.ensure('a');service.dispose();release();await pending;
  assert.equal(notifications,0);assert.equal(timers,0);assert.equal(service.diagnostics().workspaces,0);
});
