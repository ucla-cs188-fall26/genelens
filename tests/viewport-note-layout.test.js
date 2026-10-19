import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {viewportNoteBottomInset} from '../src/viewport-note-layout.js';

const scene={left:0,right:760,top:80,bottom:475};
test('horizontal rail reserves measured clearance; vertical and absent rails do not',()=>{
  assert.equal(viewportNoteBottomInset(scene,{left:8,right:752,top:375,bottom:427}),108);
  assert.equal(viewportNoteBottomInset(scene,{left:8,right:60,top:100,bottom:427}),0);
  assert.equal(viewportNoteBottomInset(scene,null),0);
  assert.equal(viewportNoteBottomInset(scene,{left:8,right:752,top:500,bottom:552}),0);
  assert.equal(viewportNoteBottomInset(scene,{left:8,right:752,top:NaN,bottom:427}),0);
});
test('resize follows current geometry without changing biological coordinates',()=>{
  const rail={left:8,right:752,top:375,bottom:427};
  assert.equal(viewportNoteBottomInset({...scene,bottom:520},rail),153);
  assert.equal(viewportNoteBottomInset(scene,{...rail,top:420,bottom:472}),63);
  assert.deepEqual(scene,{left:0,right:760,top:80,bottom:475});
});
test('both preparation surfaces consume clearance and narrow immersive rail has no opposing top inset',async()=>{
  const source=await readFile(new URL('../src/AnnotationOverlay.jsx',import.meta.url),'utf8');
  assert.match(source,/top: `clamp\(8px,[^\n]+268px - var\(--viewport-note-bottom-inset/);
  assert.match(source,/bottom:'calc\(8px \+ var\(--viewport-note-bottom-inset/);
  assert.match(source,/retired=true;[^\n]+observer\?\.disconnect\(\);window.removeEventListener\('resize',measure\)/);
  assert.match(source,/if\(retired\)return/);
  const css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
  assert.match(css,/@media \(max-width:760px\)\s*\{\s*\.studio-app\.layout-immersive \.studio-toolrail \{ top:auto; \}/);
});
