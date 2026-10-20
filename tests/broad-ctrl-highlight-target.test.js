import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedHighlight} from './helpers/highlight-controller.js';

function ctrlDown(canvas,pointerType='mouse'){
  const event=new Event('pointerdown',{cancelable:true,bubbles:true});
  Object.assign(event,{clientX:500,clientY:400,pointerId:41,pointerType,button:0,buttons:1,ctrlKey:true});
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
