import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const css=await readFile(new URL('../src/v5.css',import.meta.url),'utf8');
const source=await readFile(new URL('../src/ImmersiveToggles.jsx',import.meta.url),'utf8');
const hidden=css.slice(css.indexOf('Immersive shows only the scene'));

test('every immersive group has a toggle and hides until opened',()=>{
 for(const id of ['menu','tools','view','location','info']){
  assert.ok(source.includes("['"+id+"',"),id);
  assert.ok(hidden.includes(`:not([data-immersive-open~="${id}"])`),id);
 }
});

test('failures and viewer-opened surfaces are never hidden by a closed group',()=>{
 for(const surface of ['.toast','.notice','.inspector','.studio-bottom-dock','.scene-sequence-lens','.saved-workspace-read-status','.workspace-quiet-status','[role="dialog"]'])assert.ok(!hidden.includes(surface),surface);
});

test('menu and tools start open while secondary groups remain closed',()=>{
 assert.match(source,/useState\(\(\)=>new Set\(\['menu','tools'\]\)\)/);
 assert.doesNotMatch(source,/new Set\([^)]*'view'/);
});
