import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),postcss=require('postcss'),css=postcss.parse(await readFile(new URL('../src/v4.css',import.meta.url),'utf8')),rules=[];css.walkRules(rule=>{if(rule.selector.includes('viewer-keyboard-hint'))rules.push(rule);});
const display=rule=>rule.nodes.find(item=>item.type==='decl'&&item.prop==='display')?.value;
test('actual hint CSS preserves common-ancestor focus during region-to-hint-control transition',()=>{
 assert.ok(rules.some(rule=>rule.selector.split(',').some(selector=>selector.trim()==='.scene:focus-within>.viewer-keyboard-hint')&&display(rule)==='block'),'native trace target must not disappear when focus leaves the region for its hint child');
 assert.ok(rules.some(rule=>rule.selector.includes('.viewer-keyboard-hint:focus-within')&&display(rule)==='block'),'preserve original direct hint focus support');
});
test('actual hint CSS withholds camera-key cue while native scene text editing owns keyboard',()=>{
 const rule=rules.find(rule=>rule.selector.startsWith('.scene:has(')&&display(rule)==='none');assert.ok(rule,'explicit native editing exclusion');
 for(const selector of ['input:focus','textarea:focus','select:focus','[contenteditable]:not([contenteditable="false"]):focus'])assert.ok(rule.selector.includes(selector),selector);
});
test('default hint remains nonpersistent and the original reset action and description remain unchanged',async()=>{
 assert.equal(display(rules.find(rule=>rule.selector==='.viewer-keyboard-hint')),'none');const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.ok(app.includes('aria-describedby="viewer-keyboard-hint"'));assert.match(app,/id="viewer-keyboard-hint"[\s\S]*?onClick=\{viewerNavigation\.reset\}>Reset navigation view<\/button>/);
});
