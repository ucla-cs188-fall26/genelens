import test from 'node:test';
import assert from 'node:assert/strict';
import {secondaryPointerActivation,framingActivation,framingGestureLabel,primaryShortcutModifier} from '../shared/platform-shortcuts.js';
import {navigationHints} from '../shared/navigation-hints.js';
for(const platform of ['MacIntel','MacPPC','iPad'])test(platform+' Control click is secondary while Command framing is deliberate and visible',()=>{
 const secondary={button:0,ctrlKey:true,metaKey:false};assert.equal(secondaryPointerActivation(secondary,platform),true);assert.equal(framingActivation(secondary,platform),false);assert.equal(framingActivation({button:0,metaKey:true},platform),true);assert.equal(framingActivation({button:2,metaKey:true},platform),false);assert.equal(framingActivation({metaKey:true,altKey:true},platform),false);assert.equal(framingGestureLabel(platform),'Command-click');const hints=navigationHints({mode:'inspect',level:'sequence',platform});assert.match(hints.precision,/Command\+click/);assert.match(hints.precision,/Visible Frame and Focus/);assert.match(hints.input,/Control-click is secondary/);assert.match(hints.input,/Native text context/);
});
for(const platform of ['Win32','Linux x86_64',''])test(platform+' retains deliberate Ctrl framing and right secondary click',()=>{
 assert.equal(secondaryPointerActivation({button:0,ctrlKey:true},platform),false);assert.equal(framingActivation({button:0,ctrlKey:true},platform),true);assert.equal(framingActivation({button:2,ctrlKey:true},platform),false);assert.equal(secondaryPointerActivation({button:2},platform),true);assert.equal(framingActivation({button:0,metaKey:true},platform),false);assert.equal(framingGestureLabel(platform),'Ctrl-click');assert.equal(primaryShortcutModifier({ctrlKey:true},platform),true);
});
test('no modifier helper invokes, prevents, submits or fabricates a pointer event',()=>{let calls=0;const event={button:0,ctrlKey:true,preventDefault(){calls++;},stopPropagation(){calls++;}};secondaryPointerActivation(event,'MacIntel');framingActivation(event,'MacIntel');assert.equal(calls,0);assert.deepEqual(Object.keys(event),['button','ctrlKey','preventDefault','stopPropagation']);});
