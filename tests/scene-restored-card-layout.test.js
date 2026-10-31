import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeContextCards} from '../shared/adaptive-presentation.js';
// Numeric-only original native P diagnostics; no actor, workspace or source DTO.
const layouts=JSON.parse(readFileSync(new URL('./fixtures/scene-restored-card-layout.json',import.meta.url),'utf8'));
const overlap=(a,b)=>Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
function inputs(value,protectedUI){const [selected,pin]=value.cards;return {card:{id:'1',width:pin.offsetWidth,height:pin.offsetHeight,anchor:pin.anchor},prior:{left:selected.rect.left-value.bounds.rect.left,top:selected.rect.top-value.bounds.rect.top,width:selected.rect.width,height:selected.rect.height,anchor:selected.anchor,protectedUI}};}
for(const value of layouts)test(value.layout+' exact native P two-card inputs protect existing card without changing manual placement',()=>{
 const {card,prior}=inputs(value,true),obstacles=[prior,value.protectedEnvelope,...value.obstacles];
 const legacy=placeContextCards([card],value.bounds,[{...prior,protectedUI:false},...obstacles.slice(1)]).cards[0];
 assert.deepEqual([legacy.left,legacy.top],value.layout==='studio'?[468.71875,89]:[60,558]);
 const next=placeContextCards([card],value.bounds,obstacles).cards[0];
 assert.equal(overlap(next,prior),0);assert.deepEqual([next.left,next.top],value.layout==='studio'?[468.71875,89]:[468.71875,135]);
 // Original anchor-first priority and honest remaining envelope collision stay.
 const anchor={left:card.anchor.x-24,top:card.anchor.y-24,width:48,height:48};assert.equal(overlap(next,anchor),0);assert.equal(next.occluded,true);assert.ok(overlap(next,value.protectedEnvelope)>0);
 const manual=placeContextCards([{...card,saved:{left:60,top:558}}],value.bounds,obstacles).cards[0];assert.deepEqual([manual.left,manual.top],[60,558]);assert.equal(manual.placement,'user');
 if(value.layout==='studio')assert.deepEqual(next,legacy);else assert.ok(overlap(legacy,prior)>0);
});
