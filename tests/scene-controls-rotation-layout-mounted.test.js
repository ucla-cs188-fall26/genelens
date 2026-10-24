import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

test('actual Rotation field retains its exact value/range/action while scene-dialog CSS reserves a readable label and native slider',async()=>{
 const changes=[],onRotationChange=event=>changes.push(event.target.value);
 await mountedChrome('WorkspaceViewFooter',{chromosomeSpan:96,sceneLevel:'sequence',geneView:false,span:96,rotation:.37,onDetail(){assert.fail('no LOD action');},onRotationChange},async({all})=>{
  const label=all.find(node=>node.type==='label'&&node.props.className==='rotate-control'),range=all.find(node=>node.type==='input'&&node.props['aria-label']==='Rotate DNA');assert.ok(label);assert.match(chromeText(label),/^Rotation/);assert.equal(range.props.type,'range');assert.equal(range.props.value,.37);assert.equal(range.props.min,'-3.14');assert.equal(range.props.max,'3.14');assert.equal(range.props.step,'.01');assert.equal(range.props['data-settings-control'],'settings.navigation.rotation');assert.equal(range.props.onChange,onRotationChange);range.props.onChange({target:{value:'.38'}});assert.deepEqual(changes,['.38']);
  const css=await readFile(new URL('../src/styles.css',import.meta.url),'utf8'),rule=selector=>css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*\\{([^}]+)\\}'))?.[1];
  const footer=rule('.scene-controls-content .view-footer');assert.ok(footer,'dialog footer must wrap controls rather than squeeze the Rotation label');assert.match(footer,/flex-wrap:\s*wrap/);
  const rotation=rule('.studio-app .scene-controls-content .rotate-control');assert.ok(rotation);assert.match(rotation,/display:\s*flex/);assert.match(rotation,/white-space:\s*nowrap/);assert.match(rotation,/flex:\s*0 0 auto/);
  const slider=rule('.scene-controls-content .rotate-control input[type="range"]');assert.ok(slider);assert.match(slider,/width:\s*70px/);assert.match(slider,/display:\s*block/);assert.match(slider,/margin:\s*0/);
 });
});
