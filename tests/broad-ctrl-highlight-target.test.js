import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedHighlight} from './helpers/highlight-controller.js';

function ctrlDown(canvas,pointerType='mouse',fields={}){
  const event=new Event('pointerdown',{cancelable:true,bubbles:true});
  Object.assign(event,{clientX:500,clientY:400,pointerId:41,pointerType,button:0,buttons:1,ctrlKey:true,...fields});
  let stops=0;const stop=event.stopImmediatePropagation.bind(event);
  event.stopImmediatePropagation=()=>{stops++;stop();};
  canvas.dispatchEvent(event);
  return {event,stops};
}

test('broad highlight Ctrl leaves real canvas target delivery untouched, including first touch',{timeout:60000},async()=>{
  for(const level of ['genome','chromosome'])for(const pointerType of ['mouse','touch']){
    const exact=[];
    await mountedHighlight(async f=>{
      let delivered=0;const receiver=()=>{delivered++;};f.canvas.addEventListener('pointerdown',receiver);
      try{
        let result;await act(async()=>{result=ctrlDown(f.canvas,pointerType);});
        assert.equal(result.event.defaultPrevented,false);
        assert.equal(result.stops,0);
        assert.equal(delivered,1,'capture owner must not steal the renderer target');
        assert.deepEqual(exact,[]);assert.equal(f.requests.length,0);assert.equal(f.captured,0);
      }finally{f.canvas.removeEventListener('pointerdown',receiver);}
    },{level,actionFactory:()=>({onRequestExact:coordinate=>exact.push(coordinate)})});
  }
});

test('sequence highlight Ctrl still requests exact coordinate and consumes the mathematical hit',{timeout:60000},async()=>{
  const exact=[];
  await mountedHighlight(async f=>{
    let result;await act(async()=>{result=ctrlDown(f.canvas);});
    assert.equal(result.event.defaultPrevented,true);assert.equal(result.stops,1);
    assert.deepEqual(exact,[110]);assert.equal(f.requests.length,0);
  },{level:'sequence',origin:100,length:20,actionFactory:()=>({onRequestExact:coordinate=>exact.push(coordinate)})});
});

test('readonly and historical sequence Ctrl navigates without admitting authoring gestures',{timeout:60000},async()=>{
  for(const transition of [{canEdit:false},{isLive:false}])for(const interactionMode of ['inspect','highlight']){
    const exact=[],mutations=[];
    await mountedHighlight(async f=>{
      await f.transition(transition);
      let result;await act(async()=>{result=ctrlDown(f.canvas);});
      assert.equal(result.event.defaultPrevented,true);assert.equal(result.stops,1);
      assert.deepEqual(exact,[110]);assert.equal(f.captured,0);
      await f.pointer('pointerup',0,0,{pointerId:41});
      await f.pointer('pointerdown',0,0);await f.pointer('pointermove',3,0);await f.pointer('pointerup',3,0);
      assert.deepEqual(exact,[110]);assert.deepEqual(mutations,[]);assert.deepEqual(f.requests,[]);assert.equal(f.captured,0);
    },{level:'sequence',origin:100,length:20,interactionMode,enabled:interactionMode==='highlight',actionFactory:()=>({
      onRequestExact:coordinate=>exact.push(coordinate),onRange:(...args)=>mutations.push(['range',...args]),onBoundary:(...args)=>mutations.push(['boundary',...args]),onPinPlace:(...args)=>mutations.push(['pin',...args]),onSketchCreate:(...args)=>mutations.push(['draw',...args]),
    })});
  }
});

test('off-plane sequence Ctrl never falls through to selection pin drawing or highlight',{timeout:60000},async()=>{
  for(const interactionMode of ['inspect','select','pin','draw','highlight'])for(const readonly of [false,true]){
    const exact=[],mutations=[];
    await mountedHighlight(async f=>{
      if(readonly)await f.transition({canEdit:false});
      let result;await act(async()=>{result=ctrlDown(f.canvas,'mouse',{clientX:5000});});
      assert.equal(result.event.defaultPrevented,false);assert.equal(result.stops,0);
      await f.pointer('pointerup',0,0,{pointerId:41});
      assert.deepEqual(exact,[]);assert.deepEqual(mutations,[]);assert.deepEqual(f.requests,[]);assert.equal(f.captured,0);
    },{level:'sequence',origin:100,length:20,interactionMode,enabled:!readonly||interactionMode==='highlight',actionFactory:()=>({
      onRequestExact:coordinate=>exact.push(coordinate),onRange:(...args)=>mutations.push(['range',...args]),onBoundary:(...args)=>mutations.push(['boundary',...args]),onPinPlace:(...args)=>mutations.push(['pin',...args]),onSketchCreate:(...args)=>mutations.push(['draw',...args]),
    })});
  }
});

test('disabled nonreadonly sequence Ctrl remains inactive',{timeout:60000},async()=>{
  const exact=[];
  await mountedHighlight(async f=>{
    let result;await act(async()=>{result=ctrlDown(f.canvas);});
    assert.equal(result.event.defaultPrevented,false);assert.equal(result.stops,0);
    assert.deepEqual(exact,[]);assert.deepEqual(f.requests,[]);assert.equal(f.captured,0);
  },{level:'sequence',origin:100,length:20,interactionMode:'inspect',enabled:false,actionFactory:()=>({onRequestExact:coordinate=>exact.push(coordinate)})});
});
