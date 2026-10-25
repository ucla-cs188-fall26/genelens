import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangementShelf} from '../shared/arrangement-shelf.js';
import {searchWorkspaceCommands,resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {createWorkspaceMenuCommandHandlers} from '../shared/workspace-menu-commands.js';
const routes={orbit:'view.tool.orbit',select:'view.tool.select',pin:'annotate.pin',highlight:'annotate.highlight',text:'annotate.text',draw:'annotate.draw',dock:'view.dock.toggle',collection:'view.collection',properties:'view.properties',history:'history.open',frame:'view.frame'};

test('every hidden shelf tool remains searchable by its actual displayed shelf label',()=>{
 for(const row of arrangementShelf)assert.ok(searchWorkspaceCommands(row.label).some(command=>command.id===routes[row.id]),`${row.label} must resolve its exact existing Menu route`);
});
test('all eleven hidden tool Menu routes retain actual callbacks and central reasons',()=>{
 const calls=[],callbacks={onChooseTool:tool=>calls.push(tool),onToggleDock:()=>calls.push('dock'),onToggleCollection:()=>calls.push('collection'),onToggleProperties:()=>calls.push('properties'),onActivatePanel:panel=>calls.push(panel),onFrame:()=>calls.push('frame')},handlers=createWorkspaceMenuCommandHandlers(callbacks);
 for(const [tool,id] of Object.entries(routes)){
  const command=resolveWorkspaceCommand(id,{canEdit:true,commandState:{[id]:{enabled:false,reason:'Current context blocks this tool.'}}},handlers);
  assert.ok(command,id);assert.equal(command.enabled,false,id);assert.equal(command.disabledReason,'Current context blocks this tool.',id);
  assert.equal(calls.length,0,'reading hidden tool availability must not invoke its callback');
  assert.equal(typeof handlers[id],'function',tool);
 }
});
