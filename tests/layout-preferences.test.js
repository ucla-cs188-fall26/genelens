import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayoutPreferences,splitPresentation,releaseLayoutPointer} from '../shared/layout-preferences.js';
import {normalizeArrangement,placedCard,normalizedCardPosition,mayRestoreLayoutFocus,cardPlacementKey} from '../shared/layout-preferences.js';
test('zero-button motion recovers a missed release without cancelling multi-button navigation',()=>{const pointers=new Set([1]);for(const buttons of [1,2,3]){assert.equal(releaseLayoutPointer(pointers,{type:'pointermove',pointerId:1,buttons},3),false);assert.equal(pointers.size,1);}assert.equal(releaseLayoutPointer(pointers,{type:'pointermove',pointerId:1,buttons:0},1),true);assert.equal(pointers.size,0);});
test('card placement identity is scoped by workspace and source locus, not card order',()=>{const record={id:'x',start:1,end:4,genome:'hg38',chrom:'chr1'};assert.equal(cardPlacementKey('a',record),cardPlacementKey('a',{...record,cardIndex:2}));assert.notEqual(cardPlacementKey('a',record),cardPlacementKey('b',record));assert.notEqual(cardPlacementKey('a',record),cardPlacementKey('a',{...record,chrom:'chr2'}));});
test('widths, cards, shelf and focus are independently private presentation preferences',()=>{
  const studio={panelWidths:{inspector:420},cardPositions:{a:{x:.7,y:.2}},shelfOrder:['edit','inspect'],shelfDensity:'compact',lastFocus:{kind:'label',value:'Edit DNA'}};const prefs=initialLayoutPreferences({arrangements:{studio}});assert.equal(prefs.arrangements.studio.panelWidths.inspector,420);assert.deepEqual(prefs.arrangements.immersive.panelWidths,{});assert.equal(prefs.arrangements.immersive.lastFocus,null);assert.deepEqual(splitPresentation({...studio,sequence:'ACGT'})[1],{sequence:'ACGT'});
});
test('saved placements clamp to viewport without overwriting normalized intent',()=>{const position={x:.8,y:.4},bounds={left:10,right:1010,top:20,bottom:820},card=placedCard(position,bounds,200,100);assert.deepEqual(normalizedCardPosition(card.left,card.top,bounds,200,100),position);assert.equal(placedCard(position,{left:0,right:100,top:0,bottom:80},200,100).left,0);assert.deepEqual(position,{x:.8,y:.4});assert.equal(normalizeArrangement({panelWidths:{inspector:9999},cardPositions:{a:{x:-5,y:7}}}).panelWidths.inspector,600);});
test('focus restoration never steals typing, composition, or hidden focus',()=>{for(const options of [{composing:true},{activeTag:'TEXTAREA'},{activeTag:'INPUT'},{activeTag:'SELECT'},{contentEditable:true},{targetVisible:false}])assert.equal(mayRestoreLayoutFocus({targetVisible:true,...options}),false);assert.equal(mayRestoreLayoutFocus({activeTag:'BUTTON',targetVisible:true}),true);});
test('layout defaults migrate existing users but respect explicit preferences',()=>{
  assert.equal(initialLayoutPreferences(null,true).layout,'studio');
  assert.equal(initialLayoutPreferences(null,false).layout,'immersive');
  assert.equal(initialLayoutPreferences({layout:'studio'},false).layout,'studio');
  assert.equal(initialLayoutPreferences({layout:'invalid'},false).layout,'immersive');
});
test('arrangements are separate and presentation commands cannot enter document history',()=>{
  const prefs=initialLayoutPreferences({arrangements:{studio:{dockHeight:40}}});
  assert.equal(prefs.arrangements.studio.dockHeight,40);
  assert.equal(prefs.arrangements.immersive.dockHeight,28);
  assert.deepEqual(splitPresentation({dockHeight:33,pinnedCards:[],center:22}),[{dockHeight:33,pinnedCards:[]},{center:22}]);
});
test('lost capture keeps the layout barrier while the selection pointer remains down',()=>{
  const pointers=new Set([7]);
  assert.equal(releaseLayoutPointer(pointers,{type:'lostpointercapture',pointerId:7,buttons:1}),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'lostpointercapture',pointerId:7,buttons:0},1),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'pointerup',pointerId:7,buttons:1},3),false);assert.equal(pointers.size,1);
  assert.equal(releaseLayoutPointer(pointers,{type:'pointerup',pointerId:7,buttons:0},1),true);assert.equal(pointers.size,0);
  pointers.add(8);assert.equal(releaseLayoutPointer(pointers,{type:'pointercancel',pointerId:8,buttons:1},1),true);assert.equal(pointers.size,0);
});
