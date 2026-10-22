import test from 'node:test';
import assert from 'node:assert/strict';

function clock(){
 let time=10000,serial=0;const timers=new Map();
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
 return {now:()=>time,setTimer:(fn,delay)=>{const id=++serial;timers.set(id,{fn,at:time+delay});return id;},clearTimer:id=>timers.delete(id),
  async advance(ms=0){const target=time+ms;for(let i=0;i<10000;i++){await flush();const next=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next){time=target;await flush();return;}timers.delete(next[0]);time=next[1].at;next[1].fn();}throw Error('Fake clock did not drain within bound.');}};
}
async function fixture(options={}){
 const {createProviderStartBroker}=await import('../server/provider-start-broker.js');
 const timer=clock(),broker=createProviderStartBroker({...timer,...options}),starts=[];
 const enqueue=(key,principal='a',kind='background',run)=>broker.acquire({key,principal,kind},run||(async context=>{const permit=await context.startAttempt();starts.push({key,principal,kind:permit.kind,at:timer.now()});permit.release();return key;}));
 return {timer,broker,starts,enqueue};
}
test('visible DNA takes next eligible start ahead of twenty same-account background resources',async()=>{
 const f=await fixture();const reads=Array.from({length:20},(_,i)=>f.enqueue('bg'+i));reads.push(f.enqueue('DNA','a','foreground'));
 await f.timer.advance(21000);assert.equal(f.starts[0].key,'DNA');assert.equal(f.starts.length,21);for(let i=1;i<21;i++)assert.equal(f.starts[i].at-f.starts[i-1].at,1050);assert.equal((await Promise.all(reads.map(r=>r.ready))).length,21);f.broker.dispose();
});
test('round-robin shares and a coalesced resource charge only one selected principal turn',async()=>{
 const f=await fixture();for(let i=0;i<8;i++)f.enqueue('a'+i);f.enqueue('shared','a');let duplicates=0;const joined=f.enqueue('shared','b','foreground',async()=>{duplicates++;});f.enqueue('b-next','b');f.enqueue('c','c');
 await f.timer.advance(3150);assert.deepEqual(f.starts.map(s=>s.key),['shared','b-next','c','a0']);assert.equal(duplicates,0);assert.equal(await joined.ready,'shared');f.broker.dispose();
});
test('foreground bursts and aged ordinary background accounting belong to each principal',async()=>{
 const f=await fixture();f.enqueue('aged');for(let i=0;i<12;i++){f.enqueue('fg'+i,'a','foreground');f.enqueue('other'+i,'b','foreground');}
 await f.timer.advance(8400);assert.equal(f.starts.at(-1).key,'aged','other account turns must not reset a foreground burst');assert.equal(f.starts.length,9);f.broker.dispose();
});
test('prefetch cannot consume the aged ordinary-background opportunity',async()=>{
 const f=await fixture();f.enqueue('prefetch','a','prefetch');f.enqueue('ordinary');for(let i=0;i<12;i++)f.enqueue('fg'+i,'a','foreground');
 await f.timer.advance(8400);assert.equal(f.starts.at(-1).key,'ordinary');f.broker.dispose();
});
test('updated global backoff is checked at actual dispatch and never bypassed by foreground',async()=>{
 const f=await fixture();f.enqueue('first');await f.timer.advance();f.enqueue('DNA','a','foreground');f.broker.deferUntil(f.timer.now()+5000);await f.timer.advance(4999);assert.equal(f.starts.length,1);await f.timer.advance(1);assert.equal(f.starts[1].key,'DNA');assert.equal(f.starts[1].at-f.starts[0].at,5000);f.broker.dispose();
});
test('queued promotion and release preserve another subscriber but last release aborts and rejects ignored-abort results',async()=>{
 const f=await fixture();let finish,context;const first=f.enqueue('shared','a','background',async current=>{context=current;const permit=await current.startAttempt();f.starts.push({key:'shared',kind:permit.kind});await new Promise(resolve=>{finish=resolve;});permit.release();return 'obsolete';});
 const second=f.enqueue('shared','a','foreground');first.release();await assert.rejects(first.ready,{name:'AbortError'});await f.timer.advance();assert.equal(f.starts[0].kind,'foreground');assert.equal(context.signal.aborted,false);second.release();await assert.rejects(second.ready,{name:'AbortError'});assert.equal(context.signal.aborted,true);finish();await f.timer.advance();assert.equal(f.broker.stats().tasks,0);f.broker.dispose();
});
test('active capacity reserves next transport for foreground without holding a provider spacing slot',async()=>{
 const f=await fixture();const releases=[];for(let i=0;i<6;i++)f.enqueue('bg'+i,'a','background',async context=>{const permit=await context.startAttempt();f.starts.push({key:'bg'+i,kind:permit.kind});await new Promise(resolve=>releases.push(resolve));permit.release();return i;});
 await f.timer.advance(6300);assert.equal(f.starts.length,5);f.enqueue('DNA','a','foreground',async context=>{const permit=await context.startAttempt();f.starts.push({key:'DNA',kind:permit.kind});await new Promise(resolve=>releases.push(resolve));permit.release();});await f.timer.advance();assert.equal(f.starts.at(-1).key,'DNA');assert.equal(f.broker.stats().active,6);for(const release of releases)release();await f.timer.advance(1050);assert.equal(f.starts.length,7);f.broker.dispose();
});
test('bounded task/subscriber/principal admission fails explicitly without hidden work',async()=>{
 const f=await fixture({maxTasks:2,maxSubscribers:3,maxPrincipals:2});const a=f.enqueue('a'),b=f.enqueue('b','b'),joined=f.enqueue('a','b');assert.throws(()=>f.enqueue('c'),/capacity/i);assert.throws(()=>f.enqueue('a','c'),/capacity/i);assert.equal(f.broker.stats().tasks,2);assert.equal(f.broker.stats().subscribers,3);a.release();await assert.rejects(a.ready,{name:'AbortError'});joined.release();await assert.rejects(joined.ready,{name:'AbortError'});b.release();await assert.rejects(b.ready,{name:'AbortError'});assert.equal(f.broker.stats().tasks,0);assert.throws(()=>f.enqueue('x'.repeat(257)),/bounded/i);f.broker.dispose();
});
