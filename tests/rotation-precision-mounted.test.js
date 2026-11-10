import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

test('view-level bar omits rotation slider and precision entry',async()=>{
 await mountedChrome('WorkspaceViewFooter',{chromosomeSpan:1000,sceneLevel:'sequence',span:72,onDetail(){}},async ({all})=>{
  assert.equal(all.some(node=>node.type==='input'&&['Rotate DNA','Rotation in radians'].includes(node.props['aria-label'])),false);
  const text=all.map(chromeText).join(' ');assert.doesNotMatch(text,/Rotation|Precision/);assert.match(text,/View level/);
 });
});

test('App no longer wires rotation state into the view-level bar',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=source.indexOf('const sceneControlFooter=<WorkspaceViewFooter'),end=source.indexOf('/>;',start);assert.ok(start>=0&&end>start);
 const footer=source.slice(start,end);assert.doesNotMatch(footer,/rotationOwner|isRotationCurrent|onRotationChange|rotation=\{/);
});
