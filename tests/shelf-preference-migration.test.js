import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialLayoutPreferences,normalizeArrangement,splitPresentation} from '../shared/layout-preferences.js';
import {arrangementShelf} from '../shared/arrangement-shelf.js';

test('fresh and reset arrangements use four Studio goals and no Immersive shelf',()=>{
 const fresh=initialLayoutPreferences(null);
 assert.deepEqual(fresh.arrangements.studio.shelfPins,['orbit','select','dock','frame']);
 assert.deepEqual(fresh.arrangements.immersive.shelfPins,[]);
});
test('actual saved Studio preserves eleven legacy tools while explicit empty stays empty',()=>{
 assert.deepEqual(initialLayoutPreferences({arrangements:{studio:{}}}).arrangements.studio.shelfPins,arrangementShelf.map(row=>row.id));
 assert.deepEqual(initialLayoutPreferences({arrangements:{studio:{shelfPins:[]}}}).arrangements.studio.shelfPins,[]);
 assert.deepEqual(initialLayoutPreferences({arrangements:{immersive:{}}}).arrangements.immersive.shelfPins,[]);
});
test('fabricated legacy presentation is not evidence of saved shelf preferences',()=>{
 const fabricated={arrangements:{studio:{dockOpen:true,shelfPins:['draw']}}};
 const fresh=initialLayoutPreferences(fabricated,true,{}, {hasSavedPreferences:false});
 assert.equal(fresh.arrangements.studio.dockOpen,true);
 assert.deepEqual(fresh.arrangements.studio.shelfPins,['orbit','select','dock','frame']);
 assert.deepEqual(fabricated.arrangements.studio.shelfPins,['draw']);
});
test('pins normalize to bounded stable identities and remain private presentation',()=>{
 assert.deepEqual(normalizeArrangement({shelfPins:['draw','draw','unknown','orbit']}).shelfPins,['orbit','draw']);
 assert.deepEqual(normalizeArrangement({shelfPins:null}).shelfPins,[]);
 assert.deepEqual(splitPresentation({shelfPins:[],sequence:'ACGT'}),[{shelfPins:[]},{sequence:'ACGT'}]);
});
