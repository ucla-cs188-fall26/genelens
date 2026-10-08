import {test} from "node:test";
import assert from "node:assert/strict";
import {projectSignal,isSignalTrack,signalMaximum,normalizedSignal} from "../src/track-projection.js";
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
  assert.equal(projected[0].value,6);
  assert.equal(projected[0].name,"finite peak");
  assert.equal(projected[0].details.aggregation.originalFeatures.length,4);
});
test("zero signal remains zero and missing or unbounded signals never create invalid heights",()=>{
  const features=Array.from({length:400},(_,index)=>({start:index/4,end:(index+1)/4,value:0}));
  assert(projectSignal(features,0,100,140).every(feature=>feature.value===0));
  assert.equal(normalizedSignal(0,signalMaximum(features)),0);
  for(const value of [undefined,NaN,Infinity,-Infinity])assert.equal(normalizedSignal(value,NaN),0);
  assert.equal(signalMaximum([{value:Infinity},{value:2},{value:NaN}]),2);
  assert.equal(normalizedSignal(1,2),.5);
});
