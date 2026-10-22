import test from 'node:test';
import assert from 'node:assert/strict';
import {overlaySettingsSnapshot} from '../shared/overlay-settings.js';
import {resolveWorkspaceCommand,searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
for(const enabled of [false,true])test(`exact overlay descriptor preserves actual ${enabled} checked state during readonly arrival discovery`,()=>{
 const state={overlays:{genes:enabled},tracks:[]},before=structuredClone(state),catalog={workspaceId:'SIMULATED-checked',state,isCurrent:()=>true},id=overlaySettingsSnapshot(catalog.workspaceId,state).rows[0].id,calls=[],handlers={'settings.layers.overlay':()=>calls.push('No implicit action'),'workspace.menu':()=>{}},context={overlaySettingsCatalog:catalog,readOnly:true,replaying:true,canEdit:false};
 const resolved=resolveWorkspaceCommand(id,context,handlers);assert.ok(resolved?.enabled,'settings discovery remains inspection, not mutation authority');assert.equal(resolved.checked,enabled,'same current overlay boolean must reach actual descriptor');
 const searched=searchWorkspaceCommands('Genes & transcripts',context,handlers);assert.equal(searched.length,1);assert.equal(searched[0].checked,enabled);assert.deepEqual(calls,[]);assert.deepEqual(state,before);
 assert.equal(resolveWorkspaceCommand(id,{...context,commandState:{[id]:{checked:!enabled}}},handlers).checked,!enabled,'explicit central checked declaration keeps precedence');
 assert.equal(resolveWorkspaceCommand('workspace.menu',context,handlers).checked,null,'undeclared static default remains null');
});
