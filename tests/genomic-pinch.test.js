import test from 'node:test';
import assert from 'node:assert/strict';
import {pinchContacts,genomicPinchView,chromosomePinchCoordinate,chromosomePinchRayCoordinate,ATLAS_PINCH_DEPTH,boundGenomicPinchView,PINCH_CONTROL_CLEANUP,withPinchControlCleanup} from '../shared/genomic-pinch.js';
import {releaseLayoutPointer} from '../shared/layout-preferences.js';
test('two real contact coordinates yield midpoint and Euclidean separation, invalid/extra contacts refuse',()=>{
 assert.deepEqual(pinchContacts([{clientX:10,clientY:20},{clientX:16,clientY:28}]),{distance:10,clientX:13,clientY:24});
 for(const points of [[],[{clientX:0,clientY:0}],Array(3).fill({clientX:0,clientY:0}),[{clientX:0,clientY:0},{clientX:NaN,clientY:2}],Array(2).fill({clientX:0,clientY:0})])assert.equal(pinchContacts(points),null);
});
test('controls cleanup capability is synchronous, reentrant and restored even when dispatch throws',()=>{
 const control={};let scientificEnds=0;
 const end=()=>{if(control[PINCH_CONTROL_CLEANUP]!==true)scientificEnds++;};
 assert.throws(()=>withPinchControlCleanup(control,()=>{end();withPinchControlCleanup(control,end);assert.equal(control[PINCH_CONTROL_CLEANUP],true);throw Error('listener');}),/listener/);
 assert.equal(Object.hasOwn(control,PINCH_CONTROL_CLEANUP),false);assert.equal(scientificEnds,0);end();assert.equal(scientificEnds,1);
 control[PINCH_CONTROL_CLEANUP]='prior';withPinchControlCleanup(control,end);assert.equal(control[PINCH_CONTROL_CLEANUP],'prior');
});
test('atlas uses actual rendered chromosome axis, never the oversized picking collider; all navigation modes share bounds',()=>{
 const chromosome={size:1000000,height:1,axisCenter:1};
 assert.equal(chromosomePinchCoordinate(chromosome,1.25),250000);
 assert.equal(chromosomePinchCoordinate(chromosome,1.5),0);
 assert.equal(chromosomePinchCoordinate(chromosome,.5),1000000);
 assert.deepEqual(boundGenomicPinchView({center:-50,span:100},{start:1000,end:2000}),{center:1050,span:100});
 assert.deepEqual(boundGenomicPinchView({center:3000,span:100},{start:1000,end:2000}),{center:1950,span:100});
});
test('atlas pinch maps a canonical source plane independently of hit surface depth and parent translation',()=>{
 const chromosome={size:8000000,height:1.5,axisCenter:.75,anchorDepth:ATLAS_PINCH_DEPTH};
 const origin=[-7,2,32],direction=[0,(1.125-2)/(32-ATLAS_PINCH_DEPTH),-1];
 const anchor=chromosomePinchRayCoordinate(chromosome,origin,direction);
 assert.equal(anchor,2000000);
 for(const hitDepth of [-.85,.24,.2675]){
  const hitY=origin[1]+(hitDepth-origin[2])/direction[2]*direction[1];
  assert.notEqual(chromosomePinchCoordinate(chromosome,hitY),anchor,'Surface hit y would shift the biological coordinate');
  assert.equal(chromosomePinchRayCoordinate(chromosome,origin,direction),anchor);
 }
 assert.equal(chromosomePinchRayCoordinate({...chromosome,axisCenter:0},[origin[0],origin[1]-.75,origin[2]],direction),anchor,'Centered gene-band parent maps the same coordinate');
 for(const [o,d] of [[[0,0,0],[0,0,0]],[[0,0,0],[0,0,-1]],[[0,NaN,1],[0,0,-1]]])assert.equal(chromosomePinchRayCoordinate(chromosome,o,d),null);
});
test('span clamps preserve focus and private controls cleanup cannot release physical layout contacts',()=>{
 const view=genomicPinchView({distance:10,span:12,anchor:200,strand:'-'},10000,5);
 assert.equal(view.span,12);assert.equal(view.center-5*view.span/22,200);
 const contacts=new Set([1,2]);
 assert.equal(releaseLayoutPointer(contacts,{type:'pointercancel',pointerId:1,biolensControlCleanup:true}),false);assert.equal(contacts.size,2);
 releaseLayoutPointer(contacts,{type:'pointerup',pointerId:1,buttons:0});assert.equal(contacts.size,1);
 releaseLayoutPointer(contacts,{type:'pointercancel',pointerId:2});assert.equal(contacts.size,0);
 const strict=new Set([3]);releaseLayoutPointer(strict,{type:'pointercancel',pointerId:3,biolensControlCleanup:'true'});assert.equal(strict.size,0);
});
test('absolute pinch view retains captured genomic focus at projected midpoint for both strands without accumulating stale React deltas',()=>{
 for(const strand of ['+','-']){
  const initial={distance:100,span:220,anchor:1000,strand};
  for(const distance of [50,150,200])for(const localX of [-7,0,8]){
   const view=genomicPinchView(initial,distance,localX),coordinate=view.center+localX*(strand==='-'?-1:1)*view.span/22;
   assert.ok(Math.abs(coordinate-1000)<1e-9);assert.equal(view.span,220*100/distance);
   assert.deepEqual(genomicPinchView(initial,distance,localX),view);
  }
 }
 assert.equal(genomicPinchView({distance:0,span:20,anchor:3},40,0),null);
 assert.equal(genomicPinchView({distance:10,span:20,anchor:3},40,Infinity),null);
});
