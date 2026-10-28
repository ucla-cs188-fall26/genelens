import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinateDraftFields,coordinateDraftRange,coordinateInsertionLabel} from '../shared/advanced-coordinate-draft.js';
import {initialLayoutPreferences,mergeArrangement,splitPresentation} from '../shared/layout-preferences.js';
test('human single-base, full interval and insertion boundaries convert once; source offsets remain native',()=>{
 for(const range of [{start:0,end:1},{start:4,end:5},{start:0,end:5}])assert.deepEqual(coordinateDraftRange({...coordinateDraftFields(range,'human'),length:5,convention:'human'}),{status:'ready',range});
 for(const [first,offset]of [['1',0],['3',2],['6',5]])assert.deepEqual(coordinateDraftRange({start:first,end:'-',length:5,convention:'human',mode:'insert'}),{status:'ready',range:{start:offset,end:offset}});
 assert.equal(coordinateDraftRange({start:'6',end:'5',length:5,convention:'human'}).status,'invalid');
 assert.equal(coordinateDraftRange({start:'0',end:'2',length:5,convention:'human'}).status,'invalid');
 assert.deepEqual(coordinateDraftRange({start:'1',end:'-',length:0,convention:'human',mode:'insert'}),{status:'ready',range:{start:0,end:0}});
 assert.match(coordinateInsertionLabel(0,0),/empty/);assert.match(coordinateInsertionLabel(0,5),/before the first/);assert.match(coordinateInsertionLabel(2,5),/between bases 2 and 3/);assert.match(coordinateInsertionLabel(5,5),/after the last/);
});
test('coordinate convention is local presentation with an explicit persisted expert choice',()=>{
 const initial=initialLayoutPreferences(null);assert.equal(initial.arrangements.studio.coordinateConvention,'human');assert.equal(initial.arrangements.immersive.coordinateConvention,'human');
 const saved={...initial,arrangements:{...initial.arrangements,studio:mergeArrangement(initial.arrangements.studio,{coordinateConvention:'internal'})}};
 const restored=initialLayoutPreferences(JSON.parse(JSON.stringify(saved)));assert.equal(restored.arrangements.studio.coordinateConvention,'internal');assert.equal(restored.arrangements.immersive.coordinateConvention,'human');
 assert.deepEqual(splitPresentation({coordinateConvention:'internal',center:15}),[{coordinateConvention:'internal'},{center:15}]);
 assert.equal(mergeArrangement({}, {coordinateConvention:'unexpected'}).coordinateConvention,'human');
});
