import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),postcss=require('postcss'),css=postcss.parse(await readFile(new URL('../src/v4.css',import.meta.url),'utf8')),rules=[];css.walkRules(rule=>{if(rule.selector.includes('viewer-keyboard-hint'))rules.push(rule);});
const display=rule=>rule.nodes.find(item=>item.type==='decl'&&item.prop==='display')?.value;
test('actual hint CSS follows keyboard viewer focus without appearing over a clicked atlas control',()=>{
 assert.ok(rules.some(rule=>rule.selector.includes('.scene:focus-within:not(:has(:is(button,a[href],summary):focus:not(.viewer-keyboard-hint *)))>.viewer-keyboard-hint')&&display(rule)==='block'),'viewer-to-hint control focus retains its common ancestor while unrelated focused controls stay excluded');
 assert.ok(!rules.some(rule=>rule.selector.split(',').some(selector=>selector.trim()==='.scene:focus-within>.viewer-keyboard-hint')&&display(rule)==='block'),'pointer-focused atlas buttons must not reveal an overlay during their click');
 assert.ok(rules.some(rule=>rule.selector.includes('.viewer-keyboard-hint:focus-within')&&display(rule)==='block'),'preserve original direct hint focus support');
});
test('actual hint CSS withholds camera-key cue while native scene text editing owns keyboard',()=>{
 const rule=rules.find(rule=>rule.selector.startsWith('.scene:has(')&&display(rule)==='none');assert.ok(rule,'explicit native editing exclusion');
 for(const selector of ['input:focus','textarea:focus','select:focus','[contenteditable]:not([contenteditable="false"]):focus'])assert.ok(rule.selector.includes(selector),selector);
});
test('default hint remains nonpersistent and the original reset action and description remain unchanged',async()=>{
 assert.equal(display(rules.find(rule=>rule.selector==='.viewer-keyboard-hint')),'none');const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.ok(app.includes('aria-describedby="viewer-keyboard-hint"'));assert.match(app,/id="viewer-keyboard-hint"[\s\S]*?onClick=\{viewerNavigation\.reset\}>Reset navigation view<\/button>/);
});
test('noninteractive hint text lets a first chromosome pointer activation through while Reset remains interactive',()=>{
 const property=(rule,name)=>rule?.nodes.find(item=>item.type==='decl'&&item.prop===name)?.value;
 assert.equal(property(rules.find(rule=>rule.selector==='.viewer-keyboard-hint'),'pointer-events'),'none');assert.equal(property(rules.find(rule=>rule.selector==='.viewer-keyboard-hint button'),'pointer-events'),'auto');
});
