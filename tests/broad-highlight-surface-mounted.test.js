import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountedHighlight} from './helpers/highlight-controller.js';

// Former surface-local assertions now exercise the actual single DOM owner.
test('mounted broad highlight retains snapped project gesture across ordinary rerender and emits captured source context',{timeout:60000},()=>mountedHighlight(async f=>{
 await f.pointer('pointerdown',-5.05);await f.render();await f.pointer('pointermove',3.05);await f.pointer('pointerup',3.05);assert.equal(f.requests.length,1);const anchor=f.requests[0].payload.anchor;assert.deepEqual([anchor.start,anchor.end],[5,13]);assert.equal(anchor.domain,'project');assert.equal(anchor.contig,'local');assert.equal(f.document.start,100);assert.equal(f.releases,1);
 const source=await readFile(new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url),'utf8'),start=source.indexOf('function ReferenceHighlightSurface('),end=source.indexOf('export function Chromosomes(',start),body=source.slice(start,end);assert.match(body,/userData=\{\{highlightSurface:/);assert.doesNotMatch(body,/setPointerCapture|onPointerDown|gesture\.current/);
}));

test('mounted broad owner cancels source/workspace changes and Escape without saving old coordinate gesture',{timeout:60000},async()=>{
 for(const change of ['revision','workspace','escape'])await mountedHighlight(async f=>{await f.pointer('pointerdown',-5.05);if(change==='revision')await f.transition({edit:{start:0,end:1,sequence:'T'}});if(change==='workspace')await f.transition({workspaceId:'different'});if(change==='escape')await f.escape();await f.pointer('pointerup',3.05);assert.deepEqual(f.requests,[]);assert.equal(f.releases,1);assert.equal(f.captured,0);});
});
