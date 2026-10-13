import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWindowSizes,normalizeArrangement,initialLayoutPreferences,splitPresentation,mergeArrangement} from '../shared/layout-preferences.js';
test('layout window preferences preserve finite dimensions and bound keys without coercion',()=>{
 assert.deepEqual(normalizeWindowSizes({tools:{width:900,height:450},properties:{width:900,height:300},'sequence-lens':{width:400},'dialog:annotations':{height:260},unknown:{width:300},history:{width:'500',height:NaN}}),{tools:{width:900,height:450},properties:{width:600,height:300},'sequence-lens':{width:400},'dialog:annotations':{height:260}});
 assert.equal(Object.keys(normalizeWindowSizes(Object.fromEntries(Array.from({length:40},(_,index)=>[`dialog:case-${index}`,{width:300,height:200}])))).length,32);
 assert.deepEqual(splitPresentation({windowSizes:{history:{width:500,height:300}},center:12}),[{windowSizes:{history:{width:500,height:300}}},{center:12}]);
});
test('production arrangement merge synchronizes legacy widths without losing unrelated windows or heights',()=>{
 const previous={panelWidths:{tools:650,inspector:300},windowSizes:{tools:{width:650,height:400},properties:{width:300,height:350},history:{width:500,height:420}}},snapshot=structuredClone(previous);
 const updated=mergeArrangement(previous,{panelWidths:{tools:750}});assert.deepEqual(updated.windowSizes,{tools:{width:750,height:400},properties:{width:300,height:350},history:{width:500,height:420}});assert.equal(updated.panelWidths.inspector,300);assert.deepEqual(previous,snapshot);
 const full=mergeArrangement(previous,{windowSizes:{...previous.windowSizes,tools:{width:800,height:500}}});assert.equal(full.panelWidths.tools,800);assert.equal(full.panelWidths.inspector,300);assert.equal(full.windowSizes.history.height,420);
 const reset=mergeArrangement(previous,{windowSizes:{},panelWidths:{tools:650,inspector:290}});assert.deepEqual(reset.windowSizes,{});assert.deepEqual(reset.panelWidths,{tools:650,inspector:290});assert.deepEqual(previous,snapshot);
});
test('legacy widths migrate once per layout; partial patches and explicit resets do not erase other sizes',()=>{
 const prefs=initialLayoutPreferences({layout:'studio',arrangements:{studio:{panelWidths:{tools:700,inspector:350}},immersive:{windowSizes:{history:{width:450,height:320}}}}});
 assert.deepEqual(prefs.arrangements.studio.windowSizes,{tools:{width:700},properties:{width:350}});assert.deepEqual(prefs.arrangements.immersive.windowSizes,{history:{width:450,height:320}});
 assert.deepEqual(normalizeArrangement({panelWidths:{tools:650}}),{panelWidths:{tools:650}});
 const reset=normalizeArrangement({windowSizes:{},panelWidths:{tools:650,inspector:290}});assert.deepEqual(reset.windowSizes,{});assert.deepEqual(initialLayoutPreferences({arrangements:{studio:reset}}).arrangements.studio.windowSizes,{});
 const edited=normalizeArrangement({windowSizes:{tools:{width:800,height:450},history:{width:500,height:360}},panelWidths:{tools:600}});assert.equal(edited.windowSizes.tools.height,450);assert.equal(edited.panelWidths.tools,800);assert.equal(edited.windowSizes.history.height,360);
});
