import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedHighlight,deferred} from './helpers/highlight-controller.js';
import {createViewerWheelController} from '../src/viewer-wheel-controller.js';
import {createWheelGestureSession} from '../shared/navigation-wheel.js';

test('timed-out highlight navigation keeps failed placement but releases ordinary camera wheel',async()=>{
 const gate=deferred();let activate,load;
 await mountedHighlight(async f=>{
  await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);
  await f.tick(20000);assert.match(f.status(),/unconfirmed|not saved/i);
  let view={center:110,span:100};const owner={},session=createWheelGestureSession(),frames=[];
  const context={owner,enabled:true,blocked:false,current:()=>true,view,level:'sequence',preferences:{owner,profile:'mouse',direction:'system',current:()=>true,session},readProjection:()=>[{coordinate:60,x:-1},{coordinate:160,x:1}],readAnchor:()=>110,applyView:next=>{view=next;context.view=next;}};
  const controller=createViewerWheelController({element:f.canvas,readContext:()=>context,ownsEvent:()=>true,scheduleFrame:callback=>{frames.push(callback);return frames.length;},cancelFrame(){}});
  try{
   await f.wheel(-120);for(const callback of frames.splice(0))callback();assert.ok(view.span<100,'actual camera controller receives inward wheel despite failed highlight');
   const inward=view.span;await f.wheel(120);for(const callback of frames.splice(0))callback();assert.ok(view.span>inward,'outward camera wheel remains available too');
   await act(async()=>{activate?.(++load.current);gate.resolve();await gate.promise;});await f.render();
   assert.match(f.status(),/unconfirmed|not saved/i,'late navigation does not confirm or submit failed placement');
   await f.pointer('pointerup',0,3.05);assert.equal(f.requests.length,0);assert.equal(f.document.annotations.length,0);
  }finally{controller.dispose();}
 },{level:'genome',actionFactory:({env,loadGeneration})=>{load=loadGeneration;env.frameWorkingDNA=(patch,options)=>{activate=options.onActivated;return gate.promise;};return {};}});
});

