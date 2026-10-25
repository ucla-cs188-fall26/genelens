import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {sameViewportInkRecord,viewportInkPreview,viewportInkLocationAvailability,viewportInkAnchor,inkInspectionScope} from '../shared/viewport-ink-inspection.js';
function original(){return applyAction(initialState(),{id:'ink',userId:'actor',type:'freeformAnnotation',payload:{label:'Recorded note',color:'#aabbcc',points:[[0,1],[1,0]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:100,span:72}}}).freeformAnnotations[0];}

test('canonical model records certify exact clones by recorded schema and points, without tolerances or serialization',()=>{
 const a=original(),b=structuredClone(a);assert.equal(sameViewportInkRecord(a,b),true);
 for(const changed of [{...b,label:'Other'},{...b,author:'Other'},{...b,color:'#abcdef'},{...b,id:'Other'},{...b,points:[[0,1],[1,.00001]]},{...b,anchor:{...b.anchor,center:100.001}},{...b,unknown:'extra'}])assert.equal(sameViewportInkRecord(a,changed),false);
 const unknown={...a,extra:'recorded'};assert.equal(sameViewportInkRecord(unknown,unknown),true);assert.equal(sameViewportInkRecord(unknown,structuredClone(unknown)),false);
});
test('preview preserves point order, all values, and the actual first point of a note',()=>{
 const record=original(),preview=viewportInkPreview(record);assert.equal(preview.ready,true);assert.equal(preview.points,'0,1 1,0');assert.equal(preview.x,0);assert.equal(preview.y,1);assert.equal(preview.label,'Recorded note');
 for(const points of [[],[[0,1]],[[NaN,1],[1,0]],[[0,2],[1,0]],Array(1025).fill([0,0])])assert.equal(viewportInkPreview({...record,points}).ready,false);
 const points=Array.from({length:1024},(_,i)=>[i/1023,1-i/1023]);assert.equal(viewportInkPreview({...record,points}).points,points.map(point=>point.join(',')).join(' '));
});
test('restore metadata uses exactly the original five-field anchor and rejects invalid or incompatible locations',()=>{
 const record=original(),location={genome:'custom',chrom:'local'};assert.deepEqual(viewportInkAnchor(record),record.anchor);assert.equal(viewportInkLocationAvailability(record,location).enabled,true);
 for(const anchor of [null,{...record.anchor,span:11},{...record.anchor,span:5e9+1},{...record.anchor,center:Infinity},{...record.anchor,sceneLevel:'invented'},{...record.anchor,chrom:''}])assert.equal(viewportInkLocationAvailability({...record,anchor},location).enabled,false);
 assert.equal(viewportInkLocationAvailability(record,{...location,chrom:'other'}).enabled,false);assert.equal(viewportInkLocationAvailability(record,{...location,genome:'other'}).enabled,false);assert.equal('camera' in viewportInkAnchor(record),false);
});
test('metadata and preview readers do not execute accessor capabilities or point getters',()=>{
 let reads=0;const scope={};Object.defineProperty(scope,'owner',{get(){reads++;return {};}});Object.defineProperty(scope,'isCurrent',{get(){reads++;return ()=>true;}});assert.deepEqual(inkInspectionScope(scope),{owner:undefined,isCurrent:undefined});
 const record=original();Object.defineProperty(record,'points',{enumerable:true,get(){reads++;return [[0,0],[1,1]];}});assert.equal(viewportInkPreview(record).ready,false);assert.equal(sameViewportInkRecord(record,original()),false);assert.equal(reads,0);
});
