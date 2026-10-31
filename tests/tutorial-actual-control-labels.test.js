import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {tutorialSteps} from '../shared/adaptive-tutorial.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('pretrained tutorial route names actual accessible task and existing playground controls, not a training prerequisite',async()=>{
 const app=await read('src/App.jsx'),panel=await read('src/TrainingPanel.jsx'),menu=await read('src/WorkspaceMenubar.jsx'),body=tutorialSteps({level:'advanced',goals:['pretrained']}).map(step=>step.body).join(' ');
 assert.match(app,/\["training", BrainCircuit, "Models"\]/);assert.match(menu,/<StudioMenu label="Tools">/);assert.match(menu,/onActivatePanel\(id\)/);assert.ok(body.includes('Tools > Models'));assert.equal(resolveWorkspaceCommand('models.open').label,'Models');assert.doesNotMatch(body,/Tools > Inverse design lab/);for(const label of ['Pretrained model playground','Pretrained mode','Pretrained model prompt','Run pretrained model']){assert.ok(panel.includes(label));assert.ok(body.includes(label));}assert.match(panel,/no training required/);assert.match(panel,/otherwise CPU/);assert.match(panel,/five-minute limit/);assert.match(panel,/not DNA design validators/);
});

test('annotation tutorial names actual manager recovery controls and keeps view-ink removal separate',async()=>{
 const manager=await read('src/AnnotationManager.jsx'),palette=await read('src/CommandPaletteDialog.jsx'),menu=await read('src/WorkspaceMenubar.jsx'),app=await read('src/App.jsx'),ink=await read('src/ViewportInkList.jsx'),body=tutorialSteps({goals:['annotate']}).map(step=>step.body).join(' ');
 assert.match(menu,/<StudioMenu label="Annotate">/);assert.ok(menu.includes('Search and manage annotations'));assert.equal(resolveWorkspaceCommand('annotations.open').label,'Manage annotations');assert.match(palette,/searchWorkspaceCommands/);assert.ok(palette.includes("'annotations.open'"),'actual palette legacy route resolves the same named destination');for(const label of ['Delete','Include deleted targets and notes','Restore at current selection']){assert.ok(manager.includes(label));assert.ok(body.includes(label));}assert.match(app,/<ViewportInkList\b/);assert.ok(ink.includes('Remove freeform annotation'));assert.ok(body.includes('separate Remove freeform annotation controls'));
});

test('navigation tutorial distinguishes actual pose-reset, working-frame and overview controls',async()=>{
 const toolbar=await read('src/WorkspaceViewportToolbar.jsx'),shelf=await read('src/StudioChrome.jsx'),footer=await read('src/WorkspaceViewFooter.jsx'),body=tutorialSteps({goals:['explore'],level:'intermediate'}).map(step=>step.body).join(' ');
 assert.match(toolbar,/aria-label="Reset to head-on view"/);assert.ok(shelf.includes('Frame opened DNA'));for(const label of ['Chromosome','Genome','Sequence overview','Bases','Helix']){assert.ok(footer.includes(label));assert.ok(body.includes(label));}assert.match(body,/keeping locus and zoom/);assert.match(body,/Frame opened DNA returns to the opened working construct/);
});

test('beginner orientation names the restored layout buttons and original alternative command routes',async()=>{
 const menu=await read('src/WorkspaceMenubar.jsx'),app=await read('src/App.jsx'),step=tutorialSteps({level:'beginner',goals:['explore']}).find(item=>item.id==='orientation');
 assert.ok(menu.includes('label="View"'));for(const label of ['Studio layout','Immersive layout']){assert.ok(menu.includes(label));assert.ok(step.body.includes(label));}
 for(const id of ['layout.studio','layout.immersive'])assert.ok(step.body.includes(resolveWorkspaceCommand(id).label));
 const layout=await read('src/WorkspaceLayoutSwitch.jsx');assert.match(step.body,/Studio \/ Immersive buttons in the top bar/);assert.match(app,/<WorkspaceLayoutSwitch layout=\{layout\}/);assert.match(layout,/aria-label="Workspace layout"/);assert.match(layout,/name==='studio'\?'Studio':'Immersive'/);assert.doesNotMatch(step.body,/open Menu first in Immersive/);
});
