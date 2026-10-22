import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceSettingsDestinations,workspaceSettingsLeaves,settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {searchWorkspaceCommands,resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {arrangementShelf,shelfSettingId} from '../shared/arrangement-shelf.js';
test('first leaf cohort derives searchable exact targets with full route and ownership metadata',()=>{
 assert.equal(workspaceSettingsLeaves.filter(row=>!row.id.startsWith('settings.automatic.')&&!row.id.startsWith('settings.jaspar.')&&row.id!=='settings.motifs.profile-file').length,48,'original first cohort is retained');assert.equal(workspaceSettingsLeaves.length,72,'24 explicit reveal/control destinations are additive');assert.equal(new Set(workspaceSettingsDestinations.map(row=>row.id)).size,workspaceSettingsDestinations.length);
 for(const leaf of workspaceSettingsLeaves){assert.ok(Object.isFrozen(leaf));for(const key of ['studioRoute','immersiveRoute','focusOwner','pointer','keyboard','permission','scope','persistence'])assert.equal(typeof leaf[key],'string',leaf.id+' '+key);const command=resolveWorkspaceCommand(leaf.id);assert.equal(command.focusTarget,leaf.id);assert.equal(command.enabled,false,'unwired route never pretends to execute');assert.equal(settingsDestinationPanel(leaf.id),leaf.panel);assert.ok(searchWorkspaceCommands(leaf.label).some(row=>row.id===leaf.id));}
 for(const [query,id]of [['log2 threshold','settings.motifs.threshold'],['custom a probability','settings.motifs.background.a'],['ncbi translation table','settings.orfs.code'],['pam position','settings.guides.pam-side'],['spliced template','settings.primers.template'],['properties pixels','settings.layout.properties-width']])assert.ok(searchWorkspaceCommands(query).some(row=>row.id===id),query);
});
test('stable shelf destination IDs do not depend on current ordering or invoke reorder during resolution',()=>{
 for(const item of arrangementShelf)for(const direction of ['earlier','later'])assert.equal(shelfSettingId(item.label,direction),`settings.layout.shelf.${item.id}.${direction}`);
 assert.equal(shelfSettingId('unknown','earlier'),null);assert.equal(shelfSettingId(arrangementShelf[0].label,'delete'),null);
 let calls=0;const id='settings.layout.reset',owner={},handlers={[id]:()=>calls++};searchWorkspaceCommands('reset layout',{},handlers);assert.equal(calls,0);assert.equal(dispatchWorkspaceCommand(id,{expectedOwner:owner,readContext:()=>({ownerToken:owner,readOnly:true,replaying:true}),readHandlers:()=>handlers}).executed,true);assert.equal(calls,1,'only an explicit invocation opens the current setting; it must not execute reset itself');
});
