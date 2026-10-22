import test from 'node:test';
import assert from 'node:assert/strict';
import {createProviderStartBroker} from '../server/provider-start-broker.js';
function clock(){let now=10000,id=0;const timers=new Map();return {now:()=>now,setTimer:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;},clearTimer:id=>timers.delete(id),async advance(ms=0){const end=now+ms;for(let i=0;i<2000;i++){for(let j=0;j<20;j++)await Promise.resolve();const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next){now=end;return;}timers.delete(next[0]);now=next[1].at;next[1].fn();}throw Error('Clock task bound exceeded.');}};}
function fixture(){const time=clock(),broker=createProviderStartBroker({...time}),starts=[];return {time,broker,starts,add(key,kind,principal='a',hold=null){return broker.acquire({key,kind,principal},async context=>{const permit=await context.startAttempt();starts.push({key,kind:permit.kind,at:time.now()});if(hold)await hold(context);permit.release();return key;});}};}
test('internal P1/P2/P3/P4/completion/P5 order stays inside one fair account share',async()=>{
 const f=fixture();try{for(const kind of ['prefetch','completion','analysis','evidence','structure','foreground'])f.add(kind,kind);f.add('other','analysis','b');await f.time.advance(6300);assert.deepEqual(f.starts.map(x=>x.key),['foreground','other','structure','evidence','analysis','completion','prefetch']);for(let i=1;i<f.starts.length;i++)assert.equal(f.starts[i].at-f.starts[i-1].at,1050);}finally{f.broker.dispose();}
});
test('shared class promotion/demotion is live per subscriber and cannot duplicate a resource',async()=>{
 const f=fixture();try{let runs=0;const low=f.broker.acquire({key:'shared',kind:'analysis',principal:'a'},async context=>{runs++;const permit=await context.startAttempt();f.starts.push({key:'shared',kind:permit.kind});permit.release();return 'shared';});const high=f.add('shared','structure','b');high.release();await assert.rejects(high.ready,{name:'AbortError'});f.add('chosen','evidence');await f.time.advance(1050);assert.deepEqual(f.starts.map(x=>x.key),['chosen','shared']);assert.equal(f.starts[1].kind,'analysis');assert.equal(await low.ready,'shared');assert.equal(runs,1);}finally{f.broker.dispose();}
});
test('continuous structure work cannot starve aged chosen evidence or analysis',async()=>{
 const f=fixture();try{f.add('old-analysis','analysis');f.add('old-evidence','evidence');for(let i=0;i<24;i++)f.add('structure'+i,'structure');await f.time.advance(16800);const keys=f.starts.map(x=>x.key);assert.ok(keys.indexOf('old-analysis')>=0&&keys.indexOf('old-analysis')<=8);assert.ok(keys.includes('old-evidence'));}finally{f.broker.dispose();}
});
test('another principal and shared promotion cannot reset aged lower-class debt',async()=>{
 const f=fixture();try{f.add('aged','analysis');for(let i=0;i<18;i++){f.add('a'+i,'structure');f.add('b'+i,'foreground','b');}const duplicate=f.add('a0','foreground','b');duplicate.release();await assert.rejects(duplicate.ready,{name:'AbortError'});await f.time.advance(16800);assert.ok(f.starts.slice(0,17).some(x=>x.key==='aged'));}finally{f.broker.dispose();}
});
test('aged completion gets a bounded opportunity without displacing all newly queued DNA',async()=>{
 const f=fixture();try{f.add('completion','completion');for(let i=0;i<24;i++)f.add('DNA'+i,'foreground');await f.time.advance(12600);assert.equal(f.starts[8].key,'completion');assert.equal(f.starts[9].kind,'foreground');assert.equal(f.starts.filter(x=>x.kind==='foreground').length,12);}finally{f.broker.dispose();}
});

test('every new class counts against the existing five-background transport reservation',async()=>{
 const f=fixture(),held=[];try{for(const [i,kind]of ['structure','evidence','analysis','completion','background','structure'].entries())f.add('held'+i,kind,'a',()=>new Promise(resolve=>held.push(resolve)));await f.time.advance(6300);assert.equal(f.broker.stats().active,5);assert.equal(f.broker.stats().backgroundActive,5);assert.equal(f.starts.length,5);f.add('visible','foreground','a',()=>new Promise(resolve=>held.push(resolve)));await f.time.advance();assert.equal(f.starts.at(-1).key,'visible');assert.equal(f.broker.stats().active,6);assert.throws(()=>f.add('spoof',0),/class|required/);}finally{for(const resolve of held)resolve();f.broker.dispose();await f.time.advance(1050);}
});
