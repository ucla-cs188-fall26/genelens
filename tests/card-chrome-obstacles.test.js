import test from 'node:test';
import assert from 'node:assert/strict';
import {clippedPopupObstacle} from '../src/scene-popup.js';
import {placeContextCards} from '../shared/adaptive-presentation.js';

const bounds={rect:{left:10,top:80},left:60,top:40,right:1400,bottom:840};
test('viewport chrome is clipped and translated into canvas coordinates',()=>{
  assert.deepEqual(clippedPopupObstacle({left:30,top:100,right:800,bottom:190,width:770,height:90},bounds),{left:60,top:40,width:736,height:76});
  assert.equal(clippedPopupObstacle({left:0,top:0,right:0,bottom:0,width:0,height:0},bounds),null);
  assert.equal(clippedPopupObstacle({left:0,top:0,right:100,bottom:30,width:100,height:30},bounds),null);
});
test('automatic comparison card avoids toolbar and context chrome without hiding its handle',()=>{
  const toolbar={left:60,top:40,width:1300,height:38},context={left:60,top:100,width:280,height:180};
  const result=placeContextCards([{id:'comparison',width:288,height:220,anchor:{x:140,y:160}}],bounds,[toolbar,context]);
  assert.equal(result.overlapCount,0);
  const card=result.cards[0];
  for(const obstacle of [toolbar,context])assert.ok(card.left>=obstacle.left+obstacle.width||card.left+card.width<=obstacle.left||card.top>=obstacle.top+obstacle.height||card.top+card.height<=obstacle.top);
});
