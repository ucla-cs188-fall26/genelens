import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('viewport help contraction is DOM-owned and scoped to typed note editor, not modes or genomic tools',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
 assert.match(app,/interactionMode === "view-sketch" && <div className="annotation-help annotation-help--viewport">/);
 assert.match(css,/\.studio-app \.browser-card:has\(\.freeform-note-editor\) \.annotation-help--viewport\s*\{\s*display:none;\s*\}/);
 const selector=css.match(/([^{}]+):has\(\.freeform-note-editor\)([^{}]+)\{[^{}]*display:none;[^{}]*\}/);assert.ok(selector);assert.match(selector[2],/\.annotation-help--viewport\s*$/);assert.doesNotMatch(selector[0],/\.studio-toolrail|\.studio-menubar|\.exact-tools/);
 assert.match(app,/interactionMode === "draw" && <div className="annotation-help">/);assert.match(app,/<ExactTools\b[\s\S]*?\bstate=\{state\} range=\{range\} strand=\{activeStrand\} mode=\{interactionMode\}/);
});
