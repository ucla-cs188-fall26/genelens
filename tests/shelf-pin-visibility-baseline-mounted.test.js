import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {arrangementShelf} from '../shared/arrangement-shelf.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';

test('actual arrangement retains all original reorder actions before requiring one exact pin choice per tool',async()=>{
 const writes=[];await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:value=>writes.push(value)},async({env})=>{
  const reorder=env.nativeNodes().filter(node=>node.tag==='button'&&/^Move .* (earlier|later)$/.test(node.props['aria-label']||''));assert.equal(reorder.length,22);assert.deepEqual(writes,[]);
  const pins=env.nativeNodes().filter(node=>node.tag==='input'&&node.props.type==='checkbox');assert.equal(pins.length,arrangementShelf.length,'each of the eleven actual shelf actions needs its own local pin/visibility choice');
 });
});

test('actual shelf executes original callbacks before requiring explicit visible stable IDs',async()=>{
 const calls=[];await mountedChrome('StudioChrome',{mode:'orbit',order:[],density:'comfortable',visibleToolIds:['orbit'],onMode:value=>calls.push(['mode',value]),onDock:()=>calls.push(['dock']),onLayers:()=>calls.push(['layers']),onProperties:()=>calls.push(['properties']),onHistory:()=>calls.push(['history']),onFrame:()=>calls.push(['frame'])},async({env})=>{
  const buttons=env.nativeNodes().filter(node=>node.tag==='button');const orbit=buttons.find(node=>node.props['aria-label']==='Orbit molecule');assert.ok(orbit);assert.equal(orbit.props['data-tooltip'],'Rotate DNA — drag the viewport');assert.equal(orbit.props.title,undefined);await act(async()=>orbit.props.onClick());assert.deepEqual(calls,[['mode','orbit']]);
  assert.deepEqual(buttons.map(node=>node.props['aria-label']),['Orbit molecule'],'explicit one-ID visibility must not silently render all eleven tools');
 },{componentExport:'StudioToolShelf'});
});

test('actual shared Menu pin preparation works but hiding Orbit requires an exact connected Orbit command first',()=>{
 const calls=[],callbacks={onChooseTool:tool=>calls.push(tool)},handlers=createWorkspaceMenuCommandHandlers(callbacks);handlers['annotate.pin']();assert.deepEqual(calls,['pin']);
 assert.ok(resolveWorkspaceCommand('view.tool.orbit',{},handlers),'Orbit needs a real shared searchable Menu route before unpinning can remove its only direct tool control');
 const bound=bindWorkspaceMenuCommands((id,...args)=>({id,args}));assert.deepEqual(bound.onChooseTool('orbit'),{id:'view.tool.orbit',args:[]});
});
