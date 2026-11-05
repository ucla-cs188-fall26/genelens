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
test('active foreground demotion drains without aborting a surviving subscriber or minting another slot',async()=>{
 const f=await fixture(),held=new Map();let sharedContext;
 const hold=key=>async context=>{if(key==='shared')sharedContext=context;const permit=await context.startAttempt();f.starts.push({key,kind:permit.kind,at:f.timer.now()});await new Promise(resolve=>held.set(key,resolve));permit.release();return key;};
 for(let i=0;i<5;i++)f.enqueue('bg'+i,'a','background',hold('bg'+i));await f.timer.advance(4200);
 const foreground=f.enqueue('shared','a','foreground',hold('shared')),background=f.enqueue('shared','a','background');await f.timer.advance(1050);assert.equal(f.broker.stats().active,6);
 foreground.release();await assert.rejects(foreground.ready,{name:'AbortError'});assert.equal(sharedContext.signal.aborted,false);assert.equal(f.broker.stats().backgroundActive,6);
 f.enqueue('next-bg','a','background',hold('next-bg'));await f.timer.advance(1050);assert.equal(f.starts.length,6);
 const repromoted=f.enqueue('shared','a','foreground');await f.timer.advance();assert.equal(f.starts.length,6);assert.equal(f.broker.stats().active,6);repromoted.release();await assert.rejects(repromoted.ready,{name:'AbortError'});
 held.get('bg0')();await f.timer.advance(1050);assert.equal(f.starts.length,6,'five live background transports still block another background admission');
 held.get('bg1')();await f.timer.advance();assert.equal(f.starts.at(-1).key,'next-bg');assert.equal(f.broker.stats().active,5);assert.equal(sharedContext.signal.aborted,false);
 held.get('shared')();assert.equal(await background.ready,'shared');for(const complete of held.values())complete();await f.timer.advance();f.broker.dispose();
});
test('each retry reacquires spacing and backoff without duplicate concurrent attempts',async()=>{
 const f=await fixture();const read=f.enqueue('retry','a','foreground',async context=>{for(let i=0;i<3;i++){const permit=await context.startAttempt();f.starts.push({at:f.timer.now(),kind:permit.kind});if(i===0)f.broker.deferUntil(f.timer.now()+5000);permit.release();}return 'done';});
 await f.timer.advance(6050);assert.deepEqual(f.starts.map(s=>s.at),[10000,15000,16050]);assert.equal(await read.ready,'done');assert.equal(f.broker.stats().active,0);f.broker.dispose();
});
test('retry telemetry separates per-attempt queue wait from original demand age',async()=>{
 const events=[],f=await fixture({report:event=>events.push(event)});let complete;
 const read=f.enqueue('retry','a','foreground',async context=>{let permit=await context.startAttempt();await new Promise(resolve=>{complete=resolve;});permit.release();permit=await context.startAttempt();permit.release();return 'done';});
 await f.timer.advance(20000);complete();await f.timer.advance();assert.equal(await read.ready,'done');const starts=events.filter(event=>event.event==='start');assert.equal(starts.length,2);assert.equal(starts[1].waitMs,0);assert.equal(starts[1].demandAgeMs,20000);f.broker.dispose();
});

test('foreground burst starts visible DNA at once behind background spacing, then refills one per spacing',async()=>{
 const f=await fixture({foregroundBurst:4});f.enqueue('bg0');await f.timer.advance();assert.equal(f.starts.length,1);
 for(let i=0;i<6;i++)f.enqueue('DNA'+i,'a','foreground');f.enqueue('bg1');await f.timer.advance();
 assert.deepEqual(f.starts.map(s=>s.key),['bg0','DNA0','DNA1','DNA2'],'three saved tokens start visible tiles without waiting for spacing');assert.ok(f.starts.every(s=>s.at===10000));
 await f.timer.advance(1050);assert.equal(f.starts.at(-1).key,'DNA3');assert.equal(f.starts.at(-1).at,11050,'an empty bucket refills one start per spacing');
 await f.timer.advance(20000);assert.equal(f.starts.at(-1).key,'bg1','background keeps its turn once visible DNA drains');f.broker.dispose();
});
test('foreground burst never raises the long-run start rate',async()=>{
 const f=await fixture({foregroundBurst:4});for(let i=0;i<60;i++)f.enqueue('DNA'+i,'a','foreground');
 await f.timer.advance(21000);assert.equal(f.starts.length,4+20,'four saved starts plus one per elapsed spacing');f.broker.dispose();
});
test('foreground burst never bypasses provider backoff and resumes spaced after it',async()=>{
 const f=await fixture({foregroundBurst:4});f.broker.deferUntil(f.timer.now()+5000);for(let i=0;i<3;i++)f.enqueue('DNA'+i,'a','foreground');
 await f.timer.advance(4999);assert.equal(f.starts.length,0);await f.timer.advance(1);assert.deepEqual(f.starts.map(s=>s.at),[15000]);
 await f.timer.advance(1050);assert.deepEqual(f.starts.map(s=>s.at),[15000,16050],'no burst immediately after a provider backoff');f.broker.dispose();
});
test('ordinary background stays spaced even with saved foreground tokens',async()=>{
 const f=await fixture({foregroundBurst:4});for(let i=0;i<3;i++)f.enqueue('bg'+i);await f.timer.advance(2100);
 assert.deepEqual(f.starts.map(s=>s.at),[10000,11050,12100]);f.broker.dispose();
});
test('configured burst kinds let on-screen track reads skip background spacing; background stays spaced',async()=>{
 const f=await fixture({foregroundBurst:4,burstKinds:['foreground','structure','evidence']});f.enqueue('bg0');await f.timer.advance();
 f.enqueue('genes','a','structure');f.enqueue('conservation','a','evidence');f.enqueue('bg1');f.enqueue('prefetch','a','prefetch');await f.timer.advance();
 assert.deepEqual(f.starts.map(s=>s.key),['bg0','genes','conservation'],'visible structure/evidence reads start at once');
 await f.timer.advance(1050);assert.equal(f.starts.at(-1).key,'bg1');assert.equal(f.starts.at(-1).at,11050,'background waits out the spacing');
 f.broker.dispose();await assert.rejects(fixture({foregroundBurst:4,burstKinds:['visible']}),/Invalid provider broker bound/);
});
