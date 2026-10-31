import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inventoryWorkspaceControls} from '../problems/v5/build-workspace-control-inventory.mjs';
import {inspectControlEvidence,inspectAppCommandLinks,linkMenu13Controls} from '../problems/v5/build-menu13-control-linkage.mjs';
import {workspaceCommands} from '../shared/workspace-command-registry.js';

test('literal control selectors retain exact scenario/role/source; unrelated text is never execution evidence',()=>{
 const source=`test('current owner refuses stale click',async()=>{const unrelated='Run';await page.getByRole('button',{name:'Run'}).click();await expect(page.getByLabel('GC minimum')).toHaveValue('0.4');});`;
 const rows=inspectControlEvidence(source,'e2e/example.spec.js');assert.equal(rows.length,2);assert.deepEqual(rows.map(r=>r.selector),[{kind:'getByRole',role:'button',value:'Run'},{kind:'getByLabel',value:'GC minimum'}]);
 for(const row of rows){assert.equal(row.test,'current owner refuses stale click');assert.equal(row.status,'SOURCE_SELECTOR_REFERENCE_NOT_EXECUTION');assert.ok(row.expression);assert.match(row.sourceSha256,/^[a-f0-9]{64}$/);}
 assert.deepEqual(inspectControlEvidence(`test('not a control assertion',()=>{const text='Run';const filename='OptimizationPanel.jsx';});`,'tests/unrelated.test.js'),[]);
});

test('ALL original App command adapters retain exact callback/fixed arguments/finite domains, without executing them',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),rows=inspectAppCommandLinks(source);assert.deepEqual(rows.map(r=>r.id),workspaceCommands.map(r=>r.id));assert.ok(rows.every(r=>r.status==='EXACT_ORIGINAL_SOURCE_BINDING'));
 const undo=rows.find(r=>r.id==='edit.undo');assert.equal(undo.menuProp,'onUndo');assert.deepEqual(undo.fixedArguments,[false]);assert.ok(undo.callback.expression.includes('undo'));
 const open=rows.find(r=>r.id==='settings.open');assert.ok(open.callback);assert.equal(open.directBindings.length,0,'menu command is not a member of the settings destination loop merely because its prefix matches');
 for(const id of ['models.train','protein.similarity','design.haplotype','research.rare','settings.orfs.minimum']){const row=rows.find(r=>r.id===id);assert.ok(row.directBindings.length,id);assert.ok(row.directBindings.every(b=>b.file==='src/App.jsx'&&b.line>0&&b.expression));}
});

test('matching dynamic command prefix never certifies an unknown interpolation domain',()=>{
 const unknown=inspectAppCommandLinks('const menuCallbacks={};for(const [id]of unknownRows)commandHandlers[`design.${id}`]=()=>run(id);');assert.equal(unknown.find(r=>r.id==='design.haplotype').status,'UNRESOLVED_DYNAMIC_BINDING');
 const genuine=inspectAppCommandLinks("import {tools}from'../shared/examples.js';const menuCallbacks={};for(const [id]of tools)commandHandlers[`design.${id}`]=()=>run(id);");const entry=genuine.find(r=>r.id==='design.haplotype');assert.equal(entry.status,'EXACT_ORIGINAL_SOURCE_BINDING');assert.equal(entry.directBindings[0].loop[0].domainKind,'actual imported optimizer catalog');assert.ok(entry.directBindings[0].loop[0].domainIds.includes('haplotype'));
});

test('actual native templates retain every required MENU13 dimension and original lazy drawer paths without blanket runtime pass',async()=>{
 const inventory=await inventoryWorkspaceControls(),app=inspectAppCommandLinks(await readFile(new URL('../src/App.jsx',import.meta.url),'utf8')),ledger=linkMenu13Controls(inventory,[],app);
 assert.equal(ledger.controls.length,inventory.controls.length);assert.equal(ledger.families.length,26);assert.equal(ledger.commands.length,workspaceCommands.length);
 for(const row of ledger.controls){for(const field of ['studioRoute','immersiveRoute','focusOwner','enabledReason','pointer','keyboard','inputScope','persistenceEffect'])assert.ok(row.fields[field],row.id+' '+field);assert.equal(row.acceptance,false);assert.deepEqual(row.evidence,[]);assert.ok(row.unknowns.length);}
 const drawer=inventory.componentUses.find(r=>r.file==='src/ScientificToolDrawer.jsx'&&r.component==='OptimizationPanel');assert.equal(drawer.target.file,'src/OptimizationPanel.jsx');assert.match(drawer.target.binding,/React.lazy/);
 const form=ledger.controls.find(r=>r.source.file==='src/OptimizationPanel.jsx'&&r.fields.focusOwner.declarationOwner?.component==='OptimizationPanel');assert.ok(form);assert.ok(form.actualAppComponentRoutes.paths.some(p=>p.some(step=>step.file==='src/ScientificToolDrawer.jsx')),'exact lazy component path retained');
 const menu=ledger.controls.find(r=>r.candidateId==='edit.undo');assert.ok(menu.originalAppCommandBinding);assert.equal(menu.fields.keyboard.native,'Native button Enter/Space activation');assert.ok(menu.fields.pointer.events.onClick);assert.ok(ledger.factoryControls.length);
 const palette=ledger.controls.find(r=>r.source.file==='src/CommandPaletteDialog.jsx'&&r.tag==='input');assert.equal(palette.fields.focusOwner.focusBindings.autoFocus,'true','shorthand autofocus is present true, not absent null');assert.match(palette.fields.focusOwner.nativeTarget,/itself when actually eligible/);assert.equal(palette.fields.focusOwner.declarationOwner.component,'CommandPaletteDialog');
});
