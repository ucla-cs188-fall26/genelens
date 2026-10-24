import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequiredReferenceTiming} from '../shared/reference-required-timing.js';

const token=()=>Object.freeze({});
function fixture(groups,cacheOnly=false){
 const owner=token(),plan=token(),known=new Map(),descriptor=Object.freeze({kind:'visible-sequence-required-set',complete:true,cacheOnly,groups});let live=true;
 known.set(plan,descriptor);const aggregator=createRequiredReferenceTiming({readPlan:value=>live?known.get(value):null,isCurrent:value=>live&&value===owner,maxNavigations:4,maxRequests:48});
 const handle=aggregator.begin(owner,plan);return {aggregator,handle,owner,plan,retire(){live=false;},read:()=>aggregator.snapshot(handle)};
}
const alternative=(physical,early=0)=>Object.freeze({token:physical,early});
const group=(...alternatives)=>Object.freeze({alternatives:Object.freeze(alternatives),selected:null});
const emit=(f,physical,events)=>{for(const [stage,time] of events)assert.equal(f.aggregator.observe(f.handle,physical,stage,time),true,stage);};

test('two essential physical requests preserve independent admission network and decode windows',()=>{
 const a=token(),b=token(),f=fixture([group(alternative(a)),group(alternative(b))]);
 emit(f,a,[['request-queued',0],['request-admitted',2],['network-start',3],['network-end',8],['decode-start',9],['decode-end',10],['selected',11]]);
 emit(f,b,[['request-queued',1],['request-admitted',4],['network-start',5],['network-end',20],['decode-start',21],['decode-end',22],['selected',23]]);
 const value=f.read();assert.equal(value.status,'complete');assert.deepEqual(value.windows,{admission:{start:0,end:4,duration:4},network:{start:3,end:20,duration:17},decode:{start:9,end:22,duration:13}});assert.equal(value.requiredRequests,2);assert.equal(value.selectedGroups,2);assert.equal(JSON.stringify(value).includes('token'),false);
});
test('cache-only plan has no fabricated zero network stages and cached+missing needs only actual missing token',()=>{
 const cached=fixture([],true);assert.equal(cached.read().status,'complete');assert.equal(cached.read().windows.network,null);
 const physical=token(),f=fixture([group(alternative(physical))]);emit(f,physical,[['network-start',5],['network-end',8],['decode-start',9],['decode-end',10],['selected',11]]);assert.equal(f.read().windows.admission,null);assert.equal(f.read().windows.network.duration,3);
});
test('already-started join leaves queue/network unknown while future decode remains measurable',()=>{
 const physical=token(),f=fixture([group(alternative(physical,3))]);emit(f,physical,[['network-end',20],['decode-start',21],['decode-end',24],['selected',25]]);
 const value=f.read();assert.equal(value.windows.admission,null);assert.equal(value.windows.network,null);assert.equal(value.windows.decode.duration,3);assert.equal(value.earlyUnknownRequests,1);
});
test('known alternative winner does not silently erase aborted physical work',()=>{
 const a=token(),b=token(),f=fixture([group(alternative(a),alternative(b))]);emit(f,a,[['network-start',1],['retired',5]]);emit(f,b,[['network-start',2],['network-end',7],['decode-start',8],['decode-end',9],['selected',10]]);
 const value=f.read();assert.equal(value.selectedGroups,1);assert.equal(value.retiredRequests,1);assert.equal(value.windows.network,null);assert.equal(value.recordingComplete,false);
});
test('unknown/replacement token and duplicate/nonfinite/contradictory event cannot finish sealed dependencies',()=>{
 const physical=token();
 for(const mutate of [f=>f.aggregator.observe(f.handle,token(),'selected',1),f=>{f.aggregator.observe(f.handle,physical,'network-start',2);return f.aggregator.observe(f.handle,physical,'network-start',2);},f=>f.aggregator.observe(f.handle,physical,'network-start',NaN),f=>{f.aggregator.observe(f.handle,physical,'network-start',5);return f.aggregator.observe(f.handle,physical,'network-end',4);}]){
  const f=fixture([group(alternative(physical))]);assert.equal(mutate(f),false);assert.equal(f.read().recordingComplete,false);assert.notEqual(f.read().status,'complete');
 }
});
test('retiring one navigation cannot complete another and owner/plan ABA stays retired',()=>{
 const physical=token(),f=fixture([group(alternative(physical))]),second=f.aggregator.begin(f.owner,f.plan);
 f.aggregator.retire(f.handle);assert.equal(f.aggregator.observe(f.handle,physical,'selected',1),false);assert.equal(f.aggregator.snapshot(second).selectedGroups,0);
 f.retire();assert.equal(f.aggregator.observe(second,physical,'selected',2),false);assert.equal(f.aggregator.snapshot(second).status,'unavailable');
});
test('unbranded/nonessential/oversize plans and unconfigured authority are refused without scientific actions',()=>{
 assert.throws(()=>createRequiredReferenceTiming({}),/current/);
 const owner=token(),aggregator=createRequiredReferenceTiming({readPlan:()=>({kind:'prefetch',complete:true,cacheOnly:true,groups:[]}),isCurrent:()=>true});assert.equal(aggregator.begin(owner,token()),null);
 const huge=fixture([group(...Array.from({length:49},()=>alternative(token())))]);assert.equal(huge.handle,null);
});
