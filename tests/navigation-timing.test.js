import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationTimingRecorder} from '../shared/navigation-timing.js';

const metadata={lodFrom:'chromosome',lodTo:'sequence',intervalSize:1000,device:'desktop-reference',network:'controlled-fast',source:'ucsc-reference'};
function fixture(options={}){let time=0;const recorder=createNavigationTimingRecorder({now:()=>time,maxSamples:4,...options}),owner=recorder.activate();return {recorder,owner,at(value){time=value;},begin:extra=>recorder.begin(owner,{...metadata,...extra}),read:()=>recorder.snapshot(owner)};}

test('separate stages and exact fake-clock durations retain unavailable missing stages',()=>{
 const f=fixture(),handle=f.begin();f.at(2);f.recorder.mark(handle,'cache-lookup-start');f.at(3);f.recorder.mark(handle,'cache-lookup-end');f.recorder.cacheOutcome(handle,'miss');
 f.at(5);f.recorder.mark(handle,'request-queued');f.at(10);f.recorder.mark(handle,'network-start');f.at(20);f.recorder.mark(handle,'network-end');f.at(22);f.recorder.mark(handle,'decode-start');f.at(25);f.recorder.mark(handle,'decode-end');
 f.at(30);f.recorder.mark(handle,'exact-bases');f.at(32);f.recorder.mark(handle,'base-picking-ready');f.at(35);f.recorder.mark(handle,'critical-frame-start');f.at(39);f.recorder.mark(handle,'critical-frame-end');f.at(45);f.recorder.mark(handle,'enabled-layers-complete');f.recorder.finalize(handle);
 const sample=f.read().samples[0];assert.equal(sample.status,'completed');assert.equal(sample.segments.cache,'cold');assert.deepEqual(sample.durations,{cacheLookup:1,queue:5,network:10,decode:3,firstExactBases:30,basePicking:32,criticalFrame:4,enabledLayers:45});
 const warm=f.begin();f.recorder.cacheOutcome(warm,'hit');assert.equal(f.read().samples[1].durations.network,null);assert.equal(f.read().samples[1].stages['network-start'],null);assert.equal(f.read().samples[1].segments.cache,'warm');
});
test('cancellation and obsolete completion remain separate from successful latency',()=>{
 const f=fixture(),handle=f.begin();f.at(10);assert.equal(f.recorder.retire(handle,'cancelled'),true);assert.equal(f.recorder.mark(handle,'exact-bases'),false);assert.equal(f.recorder.obsoleteCompletion(handle),true);
 const snapshot=f.read();assert.equal(snapshot.samples[0].status,'cancelled');assert.equal(snapshot.samples[0].durations.firstExactBases,null);assert.equal(snapshot.counters.cancelled,1);assert.equal(snapshot.counters.obsoleteCompletions,1);
});
test('owner ABA cannot reactivate old handles or expose previous owner samples',()=>{
 const f=fixture(),old=f.begin(),oldOwner=f.owner;f.recorder.retire(old,'obsolete');const next=f.recorder.activate(),current=f.recorder.begin(next,metadata);
 assert.equal(f.recorder.mark(old,'exact-bases'),false);assert.equal(f.recorder.obsoleteCompletion(old),false);assert.equal(f.recorder.snapshot(oldOwner).status,'unavailable');assert.equal(f.recorder.snapshot(next).samples.length,1);
 const third=f.recorder.activate();assert.equal(f.recorder.begin(oldOwner,metadata),null);assert.equal(f.recorder.mark(current,'exact-bases'),false);assert.equal(f.recorder.snapshot(third).samples.length,0);
});
test('same-owner source ABA retires only original intent and counts its late completion',()=>{
 const f=fixture(),first=f.begin();f.recorder.retire(first,'obsolete');const middle=f.begin({source:'hub-reference'});f.recorder.retire(middle,'obsolete');const returning=f.begin();
 assert.equal(f.recorder.mark(first,'exact-bases'),false);assert.equal(f.recorder.mark(returning,'exact-bases'),true);assert.equal(f.recorder.obsoleteCompletion(first),true);assert.equal(f.read().samples[2].durations.firstExactBases,0);
});
test('exact finite metadata refuses private payload, arbitrary keys and accessor coercion',()=>{
 const f=fixture();let touched=false;const invalid=[{sequence:'ACGT'},{workspaceId:'private'},{source:'https://private.example'},{device:'unique-machine'},{intervalSize:NaN},{intervalSize:0},{intervalSize:Infinity},{sample:'HG00096'}];
 for(const extra of invalid)assert.equal(f.begin(extra),null);
 const payload={...metadata};Object.defineProperty(payload,'source',{enumerable:true,get(){touched=true;return 'ucsc-reference';}});assert.equal(f.recorder.begin(f.owner,payload),null);assert.equal(touched,false);
 assert.equal(JSON.stringify(f.read()).includes('private'),false);assert.equal(f.read().samples.length,0);
});
test('completed-only eviction and active-cap refusal expose exact counts, never hide first slow sample',()=>{
 const f=fixture({maxSamples:2}),slow=f.begin(),second=f.begin();assert.equal(f.begin(),null);assert.equal(f.read().counters.refusedIntents,1);
 f.recorder.mark(second,'enabled-layers-complete');f.recorder.finalize(second);const third=f.begin();assert.ok(third);assert.equal(f.recorder.mark(second,'exact-bases'),false);assert.equal(f.recorder.mark(slow,'exact-bases'),true);
 assert.equal(f.read().counters.droppedSamples,1);assert.equal(f.read().recordingComplete,false);assert.equal(f.read().samples.length,2);
});
test('duplicate/order/invalid-clock stages do not manufacture durations or zero values',()=>{
 const f=fixture(),handle=f.begin();assert.equal(f.recorder.mark(handle,'network-end'),false);f.at(10);assert.equal(f.recorder.mark(handle,'network-start'),true);assert.equal(f.recorder.mark(handle,'network-start'),false);f.at(9);assert.equal(f.recorder.mark(handle,'network-end'),false);
 assert.equal(f.read().samples[0].durations.network,null);assert.equal(f.read().counters.clockFailures,1);assert.equal(f.recorder.mark(handle,'arbitrary-stage'),false);
});
test('observer throw and reentrant retirement cannot alter collector ownership or recurse',()=>{
 let f,handle,calls=0;f=fixture({onRecord:()=>{calls++;if(handle)f.recorder.retire(handle,'obsolete');throw Error('observer only');}});handle=f.begin();f.at(1);f.recorder.mark(handle,'exact-bases');
 assert.equal(f.read().samples[0].status,'retired');assert.equal(f.read().counters.observerFailures,2);assert.equal(calls,2);assert.equal(f.read().counters.suppressedNotifications,1);
});
test('retained sample snapshots are frozen data-only and observer cannot mutate segments',()=>{
 const f=fixture(),handle=f.begin(),sample=f.read().samples[0];assert.ok(Object.isFrozen(sample));assert.ok(Object.isFrozen(sample.stages));assert.throws(()=>{sample.segments.source='private';});
 f.at(5);f.recorder.mark(handle,'exact-bases');assert.equal(sample.stages['exact-bases'],null);assert.equal(f.read().samples[0].stages['exact-bases'],5);assert.equal(Object.hasOwn(sample,'owner'),false);
});
test('long-task support is declared unavailable unless separately observed, never fabricated',()=>{
 const f=fixture();assert.equal(f.read().longTasks.status,'unavailable');assert.equal(f.read().longTasks.count,null);f.recorder.dispose();assert.equal(f.recorder.snapshot(f.owner).status,'unavailable');assert.equal(f.begin(),null);
});
test('async observer rejection is contained and cannot charge a replacement owner',async()=>{
 let reject;const promise=new Promise((_,no)=>{reject=no;});const f=fixture({onRecord:()=>promise});f.begin();const next=f.recorder.activate();reject(Error('observer only'));await Promise.resolve();await Promise.resolve();
 assert.equal(f.recorder.snapshot(next).counters.observerFailures,0);assert.equal(f.recorder.snapshot(next).samples.length,0);
});
test('throwing metadata proxy is refused without exposing or interrupting caller data',()=>{
 const f=fixture();const proxy=new Proxy({}, {ownKeys(){throw Error('private');}});assert.equal(f.recorder.begin(f.owner,proxy),null);assert.equal(f.read().counters.refusedIntents,1);
});
test('reentrant owner rotation cannot revive the record returned by begin',()=>{
 let recorder,next,first=true;recorder=createNavigationTimingRecorder({now:()=>0,maxSamples:2,onRecord:()=>{if(first){first=false;next=recorder.activate();}}});
 const owner=recorder.activate(),handle=recorder.begin(owner,metadata);assert.equal(recorder.mark(handle,'exact-bases'),false);assert.equal(recorder.snapshot(next).samples.length,0);assert.equal(recorder.snapshot(owner).status,'unavailable');
});
test('same-owner async observer rejection is retained as delivery uncertainty',async()=>{
 const f=fixture({onRecord:()=>Promise.reject(Error('observer only'))});f.begin();await Promise.resolve();await Promise.resolve();assert.equal(f.read().counters.observerFailures,1);assert.equal(f.read().recordingComplete,false);
});
test('enabled-layer completion does not suppress later actual bases picking or frame milestones',()=>{
 const f=fixture(),handle=f.begin();f.at(5);assert.equal(f.recorder.mark(handle,'enabled-layers-complete'),true);
 f.at(10);assert.equal(f.recorder.mark(handle,'exact-bases'),true);f.at(12);assert.equal(f.recorder.mark(handle,'base-picking-ready'),true);
 f.at(13);assert.equal(f.recorder.mark(handle,'critical-frame-start'),true);f.at(15);assert.equal(f.recorder.mark(handle,'critical-frame-end'),true);
 const live=f.read().samples[0];assert.equal(live.status,'active');assert.equal(live.durations.enabledLayers,5);assert.equal(live.durations.firstExactBases,10);assert.equal(live.durations.basePicking,12);assert.equal(live.durations.criticalFrame,2);
 f.at(16);assert.equal(f.recorder.finalize(handle),true);const ended=f.read().samples[0];assert.equal(ended.status,'completed');assert.equal(ended.endedAtMs,16);assert.deepEqual(ended.stages,live.stages);assert.equal(f.recorder.mark(handle,'network-start'),false);
});
test('explicit finalization never fills missing stage values or invents readiness',()=>{
 const f=fixture(),handle=f.begin();f.at(3);f.recorder.finalize(handle);const sample=f.read().samples[0];
 assert.equal(sample.status,'completed');assert.equal(sample.durations.firstExactBases,null);assert.equal(sample.durations.enabledLayers,null);assert.equal(sample.stages['base-picking-ready'],null);assert.equal(f.recorder.finalize(handle),false);
});
