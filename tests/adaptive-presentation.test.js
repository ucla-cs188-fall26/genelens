import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeContextCards,interactionEnvelope,initialRenderLoad,observeRenderLoad,presentationBudgets} from '../shared/adaptive-presentation.js';
const bounds={left:0,top:0,right:1000,bottom:800};
test('context cards avoid existing panels and each other while retaining pinned user placement',()=>{
 const result=placeContextCards([{id:'a',width:200,height:120,anchor:{x:400,y:300},saved:{left:50,top:50}},{id:'b',width:200,height:120,anchor:{x:400,y:300}},{id:'c',width:200,height:120,anchor:{x:400,y:300}}],bounds,[{left:800,top:0,width:200,height:800}]);
 assert.equal(result.overlapCount,0);assert.deepEqual([result.cards[0].left,result.cards[0].top],[50,50]);
 assert(result.cards.every(card=>card.left>=0&&card.top>=0&&card.left+card.width<=1000&&card.top+card.height<=800));
});
test('small viewport never silently omits cards and reports unavoidable collision count',()=>{
 const result=placeContextCards([{id:'a',width:300,height:200},{id:'b',width:300,height:200}],{left:0,top:0,right:150,bottom:100});
 assert.equal(result.cards.length,2);assert.equal(result.overlapCount,1);assert.equal(result.cards[0].width,150);
});
test('clamping near viewport edge must not cover selectable chromosome anchor',()=>{
 const {cards:[card]}=placeContextCards([{id:'chr1',width:288,height:160,anchor:{x:307,y:500}}],{left:60,top:40,right:1400,bottom:900});
 assert.ok(card.left>=323||card.left+card.width<=291||card.top>=516||card.top+card.height<=484);
 const saved=placeContextCards([{id:'user',width:288,height:160,anchor:{x:307,y:500},saved:{left:200,top:450}}],bounds).cards[0];
 assert.equal(saved.left,200);assert.equal(saved.top,450,'deliberate user placements remain authoritative');
});
test('a new card also protects existing pinned anchor hit regions',()=>{
 const prior={left:0,top:0,width:200,height:100,anchor:{x:550,y:400}};
 const {cards:[card]}=placeContextCards([{id:'new',width:220,height:120,anchor:{x:400,y:400}}],bounds,[prior]);
 assert.ok(card.left>=574||card.left+card.width<=526||card.top>=424||card.top+card.height<=376);
});
test('projected primary DNA envelope remains selectable beside an evidence card',()=>{
 const limits={left:60,top:40,right:1400,bottom:840};
 const envelope=interactionEnvelope([{x:80,y:300,z:.9},{x:1350,y:510,z:.9}],limits);
 const {cards:[card]}=placeContextCards([{id:'evidence',width:288,height:220,anchor:{x:720,y:605}}],limits,[envelope]);
 assert.ok(card.left>=envelope.left+envelope.width||card.left+card.width<=envelope.left||card.top>=envelope.top+envelope.height||card.top+card.height<=envelope.top);
 assert.equal(interactionEnvelope([{x:0,y:0,z:2}],limits),null);
});
test('measured load uses hysteresis and dwell, ignores idle gaps, never touches scientific state',()=>{
 let state=initialRenderLoad(),now=0;
 assert.equal(observeRenderLoad(state,{frameMs:9000,now:0,active:false}),state);
 const window=ms=>{for(let i=0;i<30;i++){now+=ms;state=observeRenderLoad(state,{frameMs:ms,now,active:true});}};
 window(50);assert.equal(state.tier,'full');window(50);assert.equal(state.tier,'balanced');
 window(50);window(50);assert.equal(state.tier,'balanced');
 now+=5000;window(50);assert.equal(state.tier,'reduced');
 now+=5000;window(16);window(16);assert.equal(state.tier,'reduced');window(16);assert.equal(state.tier,'balanced');
 assert.equal(presentationBudgets.reduced.evidenceBins,48);assert.equal('threshold' in state,false);
});
