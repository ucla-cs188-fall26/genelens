import test from 'node:test';
import assert from 'node:assert/strict';
import {cardHeaderSafeBounds} from '../src/scene-card-header-bounds.js';
import {placeContextCards} from '../shared/adaptive-presentation.js';
const bounds={rect:{left:0,top:82},left:60,top:40,right:970,bottom:350};
// Native C header was x534.55365,y135..167. The card's real header
// inset is13px; both current toolbar bands are in original canvas coordinates.
const target={left:521.55365,top:40,width:288,height:270},header={left:13,top:13,width:262,height:32,bottom:13};
const chrome=[{left:60,top:40,width:730,height:44},{left:60,top:84,width:730,height:58}];
test('actual short-card header counterexample leaves full title and Close below both top bands',()=>{
 const safe=cardHeaderSafeBounds(bounds,target,header,chrome);
 assert.equal(safe.top,148);assert.equal(safe.bottom,bounds.bottom);assert.equal(safe.right,bounds.right);
 const card=placeContextCards([{id:'selected',width:288,height:safe.bottom-safe.top,anchor:{x:665,y:210}}],safe,chrome).cards[0];
 assert.ok(card.top+header.top>=142);assert.ok(card.top+card.height<=bounds.bottom);
 assert.ok(card.height>=header.top+header.height+header.bottom,'title/Close remain in the retained original body scroller');
});
test('unobstructed original placement and absent top chrome keep exact original bounds',()=>{
 assert.equal(cardHeaderSafeBounds(bounds,{...target,top:200},header,chrome),bounds);
 assert.equal(cardHeaderSafeBounds(bounds,target,header,[]),bounds);
 assert.equal(cardHeaderSafeBounds(bounds,{...target,left:800},header,chrome),bounds);
});
test('fallback is derived from original natural target and restores after chrome retires',()=>{
 const first=cardHeaderSafeBounds(bounds,target,header,chrome);
 assert.deepEqual(cardHeaderSafeBounds(bounds,target,header,chrome),first);
 assert.equal(cardHeaderSafeBounds(bounds,target,header,[]),bounds);
});
test('impossibly short space does not hide title or force an invented zero-height card',()=>{
 const small={...bounds,bottom:180};assert.equal(cardHeaderSafeBounds(small,target,header,chrome),small);
});
