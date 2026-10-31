import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {workspaceSurfaceFamilies} from '../shared/workspace-surface-inventory.js';
import {inventoryWorkspaceControls} from '../problems/v5/build-workspace-control-inventory.mjs';
import {workspaceCommands} from '../shared/workspace-command-registry.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
test('all26 source-audit families retain actual roots and never pretend family-open equals exact parity',async()=>{
 const audit=await readFile(new URL('../specs/v5/biolens-menu-audit-v5.txt',import.meta.url),'utf8'),expected=[...audit.matchAll(/^S(\d\d) /gm)].map(match=>'S'+match[1]);assert.equal(expected.length,26);assert.deepEqual(workspaceSurfaceFamilies.map(row=>row.id),expected);
 for(const family of workspaceSurfaceFamilies){assert.ok(Object.isFrozen(family));assert.ok(family.roots.length);assert.equal(family.status,'OPEN');assert.equal(family.acceptance,false);assert.ok(family.inputScope);assert.ok(family.persistence);for(const file of family.roots)assert.ok((await readFile(new URL('../'+file,import.meta.url))).length,file);}
});
test('actual imported closure, App/context menus, native factories and unresolved components are retained with explicit limits',async()=>{
 const inventory=await inventoryWorkspaceControls();assert.equal(inventory.limits.maxFiles,1024,'declared offline audit bound, not an application resource policy');assert.ok(inventory.sourceFiles.length<=inventory.limits.maxFiles);assert.ok(inventory.totalBytes<=inventory.limits.maxTotalBytes);assert.equal(inventory.acceptance,false);assert.equal(inventory.completeRuntimeParity,false);assert.equal(inventory.families.length,26);assert.ok(inventory.controls.length>100,'actual controls, not26parent rows');
 assert.equal(new Set(inventory.controls.map(row=>row.id)).size,inventory.controls.length);for(const row of inventory.controls){assert.equal(row.acceptance,false);assert.equal(row.status,'OPEN');assert.equal(row.runtimeIdentity.startsWith('OPEN:'),true);assert.match(row.sourceSha256,/^[0-9a-f]{64}$/);assert.ok(Number.isInteger(row.start)&&row.end>row.start);if(row.candidateId)assert.equal(row.registryDeclared,workspaceCommands.some(command=>command.id===row.candidateId));}
 for(const file of ['src/App.jsx','src/StudioChrome.jsx','src/WorkspaceMenubar.jsx','src/WorkspaceViewFooter.jsx','src/settings-destination-context.js','src/OptimizationPanel.jsx','src/ResearchPanel.jsx','src/TrainingPanel.jsx','src/AlphaFoldPanel.jsx'])assert.ok(inventory.sourceFiles.some(row=>row.path===file),file);
 assert.ok(inventory.controls.some(row=>row.file==='src/StudioChrome.jsx'&&row.attributes.role==='"menuitem"'),'actual context-menu controls are source templates too');
 assert.ok(inventory.boundaries.some(row=>row.kind==='native-factory-template'&&row.file==='src/settings-destination-context.js'));assert.ok(inventory.boundaries.some(row=>row.kind==='computed-component-factory'));assert.ok(inventory.boundaries.some(row=>row.kind==='external-module'));assert.ok(inventory.boundaries.some(row=>row.kind==='custom-component-template'));assert.ok(inventory.controls.some(row=>row.dynamicTemplates.length));assert.ok(inventory.exclusions.some(reason=>reason.includes('Imperative DOM')));
 assert.deepEqual(inventory.boundaries.filter(row=>row.kind==='unreadable-root-or-import'),[],'unreadable source cannot be silently treated as inspected');
});
test('dynamic tool/project catalogs retain every original kind without forging current runtime source identity',async()=>{
 const inventory=await inventoryWorkspaceControls();assert.deepEqual(inventory.dynamicDomains.optimizerModes,tools.map(([id,label])=>({id,label})));assert.deepEqual(inventory.dynamicDomains.researchProjects,researchProjects.map(([id,label])=>({id,label})));assert.equal(tools.length,18);assert.equal(researchProjects.length,3);assert.match(inventory.dynamicDomains.tracks,/OPEN.*source/);assert.match(inventory.dynamicDomains.profiles,/OPEN.*SHA/);
 for(const family of inventory.families){assert.ok(family.controlTemplateIds.length,family.id);assert.match(family.coverage,/OPEN/);}
});
test('source caps fail closed rather than returning a truncated successful inventory',async()=>{
 await assert.rejects(inventoryWorkspaceControls({maxFiles:0}),/cap exceeded/);await assert.rejects(inventoryWorkspaceControls({maxSourceBytes:1}),/cap exceeded/);await assert.rejects(inventoryWorkspaceControls({maxTotalBytes:1}),/cap exceeded/);
});
