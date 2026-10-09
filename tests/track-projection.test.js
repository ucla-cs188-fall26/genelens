import {test} from "node:test";
import assert from "node:assert/strict";
import {projectSignal,projectIntervals,isSignalTrack,signalMaximum,normalizedSignal,lockedSignalRange,signalScaleLabel} from "../src/track-projection.js";
test('dense intervals summarize the entire viewport instead of slicing its leftmost records',()=>{
 const records=Array.from({length:5000},(_,i)=>({id:String(i),start:i*10,end:i*10+5,name:'source '+i}));
 const bins=projectIntervals(records,0,50000,100);
 assert.equal(bins.length,100);assert.equal(bins.at(-1).end,50000);
 assert.equal(bins.reduce((n,bin)=>n+bin.details.aggregation.count,0),5000);
 assert.equal(bins[0].geometry,'summary');assert.equal(bins.at(-1).details.aggregation.originalFeatures.at(-1).id,'4999');
});
test('declared scale lock survives changing viewport extrema and preserves zero and missing semantics', () => {
  const track = { scaleLock: [-2, 4] };
  assert.equal(signalMaximum([{value:100}], track), 4);
  assert.equal(signalMaximum([{value:.1}], track), 4);
  assert.equal(normalizedSignal(-100, 4, track), -.5);
  assert.equal(normalizedSignal(100, 4, track), 1);
  assert.equal(normalizedSignal(0, 4, track), 0);
  assert.equal(normalizedSignal(null, 4, track), null);
  assert.match(signalScaleLabel(track, 4), /locked/);
  for (const scaleLock of [[4,2],[1,4],[-4,-2],[0,0],[0,Infinity]]) assert.equal(lockedSignalRange({scaleLock}), null);
});
test("dense signal projection spans the complete viewport and retains exact source records",()=>{
  const features=Array.from({length:2000},(_,index)=>({start:index/20,end:(index+1)/20,value:index,name:"feature-"+index}));
  const projected=projectSignal(features,0,100,160);
  assert.equal(projected.length,160);
  assert.equal(projected[0].start,0);
  assert.equal(projected.at(-1).end,100);
  assert.equal(projected.at(-1).value,1999);
  assert.equal(projected.flatMap(feature=>feature.details.aggregation.originalFeatures).length,2000);
  assert.equal(isSignalTrack({type:"bigWig"}),true);
  assert.equal(isSignalTrack({kind:"genes"}),false);
});
test("invalid samples cannot suppress a finite peak in the same bin",()=>{
  const features=[{start:0,end:1,value:NaN},{start:0,end:1,value:6,name:"finite peak"},{start:0,end:1,value:Infinity},{start:0,end:1}];
  const projected=projectSignal(features,0,1,1);
  assert(projected.some(item=>item.value===6&&item.name==='finite peak'));
  assert.equal(projected.flatMap(item=>item.details.aggregation.originalFeatures).length,4);
});
test("zero signal remains zero and missing or unbounded signals never create invalid heights",()=>{
  const features=Array.from({length:400},(_,index)=>({start:index/4,end:(index+1)/4,value:0}));
  assert(projectSignal(features,0,100,140).every(feature=>feature.value===0));
  assert.equal(normalizedSignal(0,signalMaximum(features)),0);
  for(const value of [null,undefined,NaN,Infinity,-Infinity])assert.equal(normalizedSignal(value,NaN),null);
  assert.equal(signalMaximum([{value:Infinity},{value:2},{value:NaN}]),2);
  assert.equal(normalizedSignal(1,2),.5);
});
test('signed signal retains negative extrema and gaps',()=>{
 const features=[{start:0,end:1,value:-5},{start:1,end:2,value:2},{start:4,end:5,value:0},{start:6,end:7,value:null}];
 const result=projectSignal(features,0,8,1);
 assert.equal(result[0].value,-5);assert.equal(result[0].end,2);assert.equal(result[1].start,4);assert.equal(result[2].value,null);
 assert.equal(normalizedSignal(-5,signalMaximum(features)),-1);
});
