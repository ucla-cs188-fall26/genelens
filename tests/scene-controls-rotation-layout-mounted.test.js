import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

test('scene controls use the same compact view-level groups without rotation UI',async()=>{
 await mountedChrome('WorkspaceViewFooter',{chromosomeSpan:96,sceneLevel:'sequence',geneView:false,span:96,showInputSettings:true,onDetail(){}},async({all})=>{
  const group=all.find(node=>node.props?.role==='group'&&node.props['aria-label']==='View level');assert.ok(group);assert.match(chromeText(group),/Molecule/);assert.match(chromeText(group),/Genomic context/);
  assert.equal(all.some(node=>node.props?.className==='rotate-control'||node.props?.['aria-label']==='Rotate DNA'),false);
 });
});
