import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const v4=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
const studio=await readFile(new URL('../src/studio.css',import.meta.url),'utf8');
const spec2=await readFile(new URL('../src/spec2.css',import.meta.url),'utf8');
const selector='.studio-app.layout-immersive .browser-layout > .inspector.open';
// All involved selectors use class specificity (including classes inside
// :has); no IDs, :where or selector-list maximum enters this comparison.
const specificity=value=>(value.match(/\.[\w-]+/g)||[]).length;
test('immersive inspector clearance beats later base and narrow studio rules without a z-index bump',()=>{
 const rule=v4.match(/\.studio-app\.layout-immersive \.browser-layout > \.inspector\.open\s*\{([^}]+)\}/);
 assert.ok(rule);assert.match(rule[1],/top:90px/);assert.doesNotMatch(rule[1],/z-index|display|height|bottom|overflow/);
 for(const base of ['.studio-app .browser-layout > .inspector','.studio-app .browser-layout > .inspector.open']){
  assert.ok(studio.includes(base));assert.ok(specificity(selector)>specificity(base));
 }
 const toolbar=v4.match(/\.studio-app\.layout-immersive \.viewer-toolbar\s*\{([^}]+)\}/)[1];
 assert.match(toolbar,/top:46px/);assert.match(studio,/\.studio-app \.viewer-toolbar\s*\{[^}]*height: 33px/);
 assert.ok(90>46+33,'Intended inspector begins below the complete toolbar');
});
test('purposeful exact-tools split wins while narrow inspector retains scrolling, bottom and size caps',()=>{
 const split='.spec2-app.has-properties:has(.exact-tools) .browser-layout > .inspector.open';
 assert.ok(spec2.includes(split));assert.ok(specificity(split)>specificity(selector));
 assert.match(spec2,/top: calc\(50% \+ 8px\); bottom: 16px;[\s\S]*?max-height: none; overflow: auto/);
 assert.match(studio,/\.studio-app \.browser-layout > \.inspector\.open \{[^}]*top: 80px;[^}]*max-height: 70%/);
 assert.match(studio,/\.studio-app \.browser-layout > \.inspector \{[^}]*bottom: 16px;[\s\S]*?overflow-y: auto/);
 assert.match(v4,/\.browser-layout > \.inspector\.open \{\s*top:calc\(var\(--above-dock-midpoint\) \+ 8px\); bottom:calc\(var\(--sequence-dock-reserved-height\)/);
});
