import test from 'node:test';
import assert from 'node:assert/strict';
import {popupPosition} from '../src/scene-popup.js';
test('scene popups prefer an adjacent position and flip away from the right edge',()=>{
  const bounds={left:60,top:40,right:1000,bottom:600,width:288,height:180};
  assert.deepEqual(popupPosition({...bounds,x:300,y:250}),{left:318,top:226,width:288,height:180});
  assert.deepEqual(popupPosition({...bounds,x:950,y:250}),{left:644,top:226,width:288,height:180});
});
test('scene popups clamp measured size above the dock and inside small viewports',()=>{
  assert.deepEqual(popupPosition({x:250,y:400,width:288,height:300,left:60,top:40,right:300,bottom:200}),{left:60,top:40,width:240,height:160});
});
