import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(extra={}){
 const calls=[],timers=new Set(),scheduled=[];
 const service=createWorkspaceJobService({request:async(url,body)=>{assert.equal(body,undefined);calls.push(url);return url.endsWith('/computation-policies')?{runs:[]}:url.endsWith('/jobs')?[{id:'saved-job',status:'running'}]:url.endsWith('/jobs/saved-job')?{id:'saved-job',status:'running'}:[];},schedule:fn=>{timers.add(fn);scheduled.push(fn);return fn;},unschedule:fn=>timers.delete(fn),...extra});
 return {service,calls,timers,scheduled};
}

test('replay resumes other previously monitored workspaces once, preserving explicit stop and terminal dormancy',async()=>{
 const f=fixture();try{
  f.service.bindActor('actor');await f.service.ensure('a');await f.service.ensure('b');await f.service.ensure('paused');f.service.stop('paused');
  const before=f.calls.length;f.service.suspend();f.service.suspend();assert.equal(f.timers.size,0);
  await f.service.refresh('a');assert.equal(f.calls.length,before);
  f.service.resume();f.service.resume();await f.service.refresh('a');await settle();
  assert.equal(f.calls.filter(u=>u==='/workspaces/b/models').length,2);assert.equal(f.calls.filter(u=>u==='/workspaces/paused/models').length,1);
  assert.equal(f.service.snapshot('b').status,'current');assert.equal(f.service.snapshot('paused').monitoringPaused,true);assert.equal(f.timers.size,2);
 }finally{f.service.dispose()}
 const dormant=fixture({request:async u=>u.endsWith('/computation-policies')?{runs:[]}:[]});try{await dormant.service.ensure('done');dormant.service.suspend();dormant.service.resume();await settle();assert.equal(dormant.service.diagnostics().monitors,0)}finally{dormant.service.dispose()}
});

test('retired queued callbacks cannot recreate entries across actor A to B to A or disposal',async()=>{
 const f=fixture();try{f.service.bindActor('A');await f.service.ensure('old');const callback=f.scheduled[0];f.service.suspend();f.service.bindActor('B');f.service.bindActor('A');f.service.resume();const before=f.calls.length;callback();await settle();assert.equal(f.calls.length,before);assert.equal(f.service.diagnostics().workspaces,0);f.service.dispose();callback();f.service.resume();await settle();assert.equal(f.calls.length,before)}finally{f.service.dispose()}
});

test('a canceled callback cannot clear or dispatch the replacement timer on the same retained entry',async()=>{
 const f=fixture();try{
  await f.service.ensure('a');const old=f.scheduled.at(-1);f.service.stop('a');await f.service.resumeWorkspace('a');const current=f.scheduled.at(-1);
  assert.notEqual(old,current);assert.equal(f.timers.size,1);const before=f.calls.length;
  old();await settle();assert.equal(f.calls.length,before);assert.equal(f.timers.has(current),true);assert.equal(f.service.diagnostics().monitors,1);
  f.timers.delete(current);current();await settle();assert.ok(f.calls.length>before);assert.equal(f.service.diagnostics().monitors,1);assert.equal(f.timers.size,1);
 }finally{f.service.dispose()}
});

test('null and primitive records in any status family retain the entire prior snapshot without rejection',async()=>{
 for(const field of ['models','jobs','similarity','computations'])for(const malformed of [null,7,'invalid',[],{id:'invalid',status:7}]){
  let bad=false;const timers=new Set();const service=createWorkspaceJobService({request:async url=>{
   const family=url.endsWith('/computation-policies')?'computations':url.endsWith('/models')?'models':url.endsWith('/similarity')?'similarity':'jobs';
   const value=bad && family===field?[malformed]:[{id:family,status:'running'}];return family==='computations'?{runs:value}:value;
  },schedule:fn=>{timers.add(fn);return fn;},unschedule:fn=>timers.delete(fn)});
  try{await service.ensure('a');const previous=service.snapshot('a');bad=true;await assert.doesNotReject(service.refresh('a'));const next=service.snapshot('a');
   for(const key of ['models','jobs','similarity','computations'])assert.equal(next[key],previous[key],`${field} must retain ${key}`);
   assert.equal(next.status,'retrying');assert.match(next.error,/invalid status lists/);assert.equal(timers.size,1);
  }finally{service.dispose()}
 }
 const service=createWorkspaceJobService({request:async url=>url.endsWith('/computation-policies')?{runs:[{id:'unknown',status:'FUTURE_PROVIDER_STATUS'}]}:url.endsWith('/models')?[{id:'legacy-metadata',extra:'retained'}]:[]});
 try{await service.ensure('a');assert.equal(service.snapshot('a').status,'current');assert.equal(service.snapshot('a').models[0].extra,'retained');assert.equal(service.snapshot('a').computations[0].status,'FUTURE_PROVIDER_STATUS')}finally{service.dispose()}
});

test('malformed computation ledger retains identities and bounded retry; valid empty can clear it',async()=>{
 let malformed=false,empty=false;const calls=[],timers=[];
 const service=createWorkspaceJobService({request:async(url,body)=>{assert.equal(body,undefined);calls.push(url);return url.endsWith('/computation-policies')?(malformed?{}:{runs:empty?[]:[{id:'original',status:'running'}]}):[];},schedule:fn=>{timers.push(fn);return fn;},unschedule:fn=>{const n=timers.indexOf(fn);if(n>=0)timers.splice(n,1)}});
 try{await service.ensure('a');malformed=true;await service.refresh('a');for(let i=0;i<4;i++){const timer=timers.shift();assert.ok(timer);timer();await settle()}
  assert.equal(service.snapshot('a').computations[0].id,'original');assert.equal(service.snapshot('a').status,'paused');assert.match(service.snapshot('a').error,/invalid status lists/);assert.equal(timers.length,0);
  malformed=false;empty=true;await service.refresh('a');assert.deepEqual(service.snapshot('a').computations,[]);assert.equal(service.snapshot('a').status,'current');assert.equal(timers.length,0);
 }finally{service.dispose()}
});

test('held retired actor responses neither publish nor schedule into a new same-ID entry',{timeout:2000},async()=>{
 let release;const barrier=new Promise(resolve=>{release=resolve});let held=true;const timers=new Set();
 const service=createWorkspaceJobService({request:async url=>{if(held)await barrier;return url.endsWith('/computation-policies')?{runs:[]}:url.endsWith('/jobs')?[{id:held?'old':'new',status:'running'}]:[];},schedule:fn=>{timers.add(fn);return fn;},unschedule:fn=>timers.delete(fn)});
 service.bindActor('A');const old=service.ensure('same');let notifications=0;
 try{service.suspend();service.bindActor('B');held=false;service.resume();await service.refresh('same');const off=service.subscribe('same',()=>notifications++);try{service.bindActor('A');const before=notifications;release();await old;await settle();assert.equal(notifications,before);assert.equal(service.diagnostics().monitors,0)}finally{off()}}
 finally{release();await old;service.dispose()}
});
