import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const calls=[],timers=new Map();let next=0,available=true,fail=false;
 const service=createWorkspaceJobService({canDiscover:actor=>available&&actor==='A',request:async(url,body)=>{
  assert.equal(body,undefined);calls.push(url);if(fail)throw Error('offline');
  return url.endsWith('/computation-policies')?{runs:[]}:[];
 },schedule:(fn,wait)=>{timers.set(++next,{fn,wait});return next;},unschedule:id=>timers.delete(id)});
 return {service,calls,timers,setAvailable:value=>{available=value;},setFailure:value=>{fail=value;},async ready(id){await service.ensure(id);await settle();},async tick(){const [id,timer]=timers.entries().next().value;timers.delete(id);timer.fn();await settle();}};
}
test('only explicit verified current owner arms idle discovery; cached workspaces do not fan out',async()=>{
 const f=fixture();try{
  f.service.watchWorkspace('unbound','A');assert.equal(f.calls.length,0);
  f.service.bindActor('A');f.setAvailable(false);f.service.watchWorkspace('unverified','A');assert.equal(f.calls.length,0);
  f.setAvailable(true);f.service.watchWorkspace('current','A');await f.ready('current');assert.equal(f.timers.size,1);
  for(let index=0;index<40;index++)await f.service.ensure(`cached-${index}`);
  assert.equal(f.timers.size,1,'no32-entry idle timer fanout');
  const [handle,{fn:current}]=f.timers.entries().next().value,count=f.calls.length;
  f.service.watchWorkspace('foreign','B');assert.equal(f.timers.size,1,'unauthorized request cannot retire valid owner');
  f.setAvailable(false);f.timers.delete(handle);current();await settle();assert.equal(f.calls.length,count);assert.equal(f.timers.size,0);
  assert.equal(f.service.diagnostics().monitors,0);
 }finally{f.service.dispose();}
});

test('strict expected-actor predicate rejects foreign IDs and rapid same-actor epoch retires held responses',async()=>{
 const store=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:()=>null,setItem(){}})});
 assert.equal(store.actorAvailable('A'),false);store.activateActor('A');
 assert.equal(store.actorAvailable('A'),true);assert.equal(store.actorAvailable('B'),false);assert.equal(store.actorAvailable(null),false);
 const timers=new Map();let release,old=true,next=0;
 const held=new Promise(resolve=>{release=resolve;});
 const service=createWorkspaceJobService({canDiscover:actor=>store.actorAvailable(actor),request:async url=>{
  const original=old;if(original)await held;
  return url.endsWith('/computation-policies')?{runs:[]}:url.endsWith('/alphafold/jobs')&&original?[{id:'retired-A-job',status:'running'}]:[];
 },schedule:(fn,wait)=>{timers.set(++next,{fn,wait});return next;},unschedule:id=>timers.delete(id)});
 try{
  service.bindActor('A',store.actorVersion());service.watchWorkspace('same','A');const pending=service.ensure('same');
  store.activateActor(null);store.activateActor('A');old=false;
  service.bindActor('A',store.actorVersion());service.watchWorkspace('same','A');await service.ensure('same');
  const current=service.snapshot('same');release();await pending;
  assert.equal(service.snapshot('same'),current);assert.deepEqual(current.jobs,[]);assert.equal(timers.size,1);assert.equal([...timers.values()][0].wait,60000);
 }finally{release();service.dispose();}
});
test('retired timers and cleanup cannot remove replacement owner across workspace or actor ABA',async()=>{
 const f=fixture();try{
  f.service.bindActor('A');const retireA=f.service.watchWorkspace('a','A');await f.ready('a');const old=[...f.timers.values()][0].fn;
  f.service.watchWorkspace('b','A');await f.ready('b');const replacement=[...f.timers.values()][0].fn;
  const count=f.calls.length;retireA();old();await settle();assert.equal(f.calls.length,count);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].fn,replacement);
  f.service.bindActor(null);f.service.bindActor('A');f.service.watchWorkspace('b','A');await f.ready('b');
  const current=[...f.timers.values()][0].fn;replacement();await settle();assert.equal([...f.timers.values()][0].fn,current);
  const finalCount=f.calls.length;f.service.dispose();current();await settle();assert.equal(f.calls.length,finalCount);
 }finally{f.service.dispose();}
});
test('idle discovery retains existing bounded error backoff and explicit pause/resume',async()=>{
 const f=fixture();try{
  f.service.bindActor('A');f.service.watchWorkspace('current','A');await f.ready('current');assert.equal([...f.timers.values()][0].wait,60000);
  f.setFailure(true);await f.tick();assert.equal([...f.timers.values()][0].wait,10000);
  await f.tick();assert.equal([...f.timers.values()][0].wait,20000);
  await f.tick();await f.tick();await f.tick();assert.equal(f.timers.size,0);assert.equal(f.service.snapshot('current').status,'paused');
  f.service.stop('current');f.setFailure(false);await f.service.refresh('current');assert.equal(f.timers.size,0);
  await f.service.resumeWorkspace('current');assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].wait,60000);
 }finally{f.service.dispose();}
});
