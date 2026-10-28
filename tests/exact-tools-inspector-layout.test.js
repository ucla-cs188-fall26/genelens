import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const css=await readFile(new URL('../src/spec2.css',import.meta.url),'utf8');

test('coexisting persistent panels reserve canonical inspector width and disjoint narrow slots',()=>{
 assert.match(css,/\.spec2-app\.has-properties:has\(\.exact-tools\) \.exact-tools \{\s*box-sizing: border-box; min-width: 0;/);
 const start=css.indexOf('@media (min-width: 1101px)'),end=css.indexOf('@media (max-width: 1100px)',start);assert.ok(start>=0&&end>start);const wide=css.slice(start,end);assert.match(wide,/right: calc\(min\(var\(--inspector-width, 290px\), calc\(100% - 70px\)\) \+ 28px\)/);assert.match(wide,/width: min\(285px,/);
 const narrow=css.slice(end);assert.match(narrow,/\.exact-tools \{\s*left: 60px; right: 16px; top: 100px; bottom: calc\(50% \+ 8px\)/);assert.match(narrow,/\.browser-layout > \.inspector\.open \{[\s\S]*?top: calc\(50% \+ 8px\); bottom: 16px/);assert.match(narrow,/width: auto; height: auto; max-height: none; overflow: auto/);assert.match(narrow,/left: 8px; right: 8px; bottom: 102px/);
});

test('panel collision repair does not change ExactTools controlled drafts or close either panel',async()=>{
 const tools=await readFile(new URL('../src/ExactTools.jsx',import.meta.url),'utf8'),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.match(tools,/value=\{text\}/);assert.match(tools,/const text=noteText\?\?localText/);assert.match(app,/<ExactTools\b[\s\S]*?\bstate=\{state\} range=\{range\} strand=\{activeStrand\} mode=\{interactionMode\}/);assert.match(app,/<WorkspaceInspector open=\{inspectorVisible\}/);assert.match(app,/inspectorVisible=ordinarySurfaces\.visible\('inspector',propertiesOpen\)/);assert.match(css,/\.has-properties:has\(\.exact-tools\)/);
 // These source checks are not browser paint/hit/AT proof. Six authored native
 // cases assert actual disjoint DOM rectangles, retained focus/text and clicks.
});
