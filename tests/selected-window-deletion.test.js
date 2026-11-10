import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const scene=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
const molecule=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');

test('selected-window deletion uses the guarded canonical delete command after a visible scene preview',()=>{
  assert.match(app,/onDeleteSelection:typeof deleteSelectedWindow==='function'\?deleteSelectedWindow:undefined/);
  assert.match(app,/range\.end<=range\.start/);
  assert.match(app,/selected\?\.kind==='Selection'\?sceneTypingTarget/);
  assert.match(app,/setSelectionDeletion\(preview\)/);
  assert.match(app,/await applyEdit\('delete'\)/);
  assert.match(app,/accepted\.state\.sequence===expectedSequence/);
  assert.match(app,/setSelected\(null\);setRange\(\{start:boundary,end:boundary\}\);setEditSequence\(''\);setLensOpen\(false\);setSelectionWindowHidden\(true\)/);
  assert.match(app,/if\(selected\?\.kind==='Selection'\)setSelectionWindowHidden\(false\)/);
  assert.match(app,/selectedRange=\{selectionWindowHidden\?null:range\}/);
  assert.match(app,/selectionDeletion=\{selectionDeletion\}/);
  assert.match(scene,/if\(deleting\)return null/);
  assert.match(molecule,/point\.index<selectionDeletion\.start/);
  assert.match(molecule,/point\.index>=selectionDeletion\.end/);
  assert.match(molecule,/deletionMovingFlank\.current\.position\.x=deletionFlanks\.shift\*eased/);
  assert.match(molecule,/presentationCount=\{points\.length\}/);
  assert.match(molecule,/72\/Math\.max\(1,presentationCount\)/);
  assert.doesNotMatch(molecule,/selectionDeletion.*#ff6b5f/);
});
