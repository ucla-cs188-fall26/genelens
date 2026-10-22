import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {workspaceMenuRoutes,createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {workspaceCommands} from '../shared/workspace-command-registry.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

// Actual dialog/buttons/modal hooks and command authority; native output hosts
// do not emulate modal focus, details default actions or browser hit testing.
test('actual Menu common/destination buttons dispatch once through current command authority and deny retired clicks',async()=>{
 const calls=[],session={},props={actorId:'a',workspaceId:'w',sessionToken:session,verified:true,current:true,context:{canEdit:true},handlers:Object.fromEntries(['workspace.open','edit.dna','edit.undo','tracks.open','annotations.open','workspace.status','commands.open','settings.open','view.scene-controls','view.evidence-controls','account.open','share.open'].map(id=>[id,()=>calls.push(id)])),onClose:()=>calls.push('close')};
 let live;
 await mountedChrome('WorkspaceMenuDialog',props,async({all,render})=>{
  assert.equal(all.find(node=>node.props.role==='dialog').props['aria-label'],'Workspace menu');
  const common=all.find(node=>node.props['aria-label']==='Common workspace actions');assert.ok(common);
  const buttons=all.filter(node=>node.type==='button'&&typeof node.props['aria-disabled']==='boolean');assert.equal(buttons.length,12);
  for(const button of buttons){assert.equal(button.props['aria-disabled'],false);button.props.onClick();}
  assert.equal(calls.length,12);assert.equal(new Set(calls).size,12);
  const old=buttons.find(button=>chromeText(button)==='Edit DNA directly');assert.ok(old);
  // Real committed reader revocation, not a permissive fake invoke.
  live.current=false;old.props.onClick();assert.equal(calls.length,12);
  const next=await render({actorId:'b',sessionToken:{},current:true});old.props.onClick();assert.equal(calls.length,12,'old opaque-owner invocation is retired');
  assert.ok(next.some(node=>node.props['aria-label']==='Close dialog'));
 },{useProps:p=>{live=p;return {...p,commands:useWorkspaceCommands({...p,isCurrent:()=>p.current})};}});
});

test('actual Menu capture dismisses only a contained native disclosure and preserves IME',()=>mountedChrome('WorkspaceMenuDialog',{commands:{resolve:id=>({id,enabled:true,label:id}),invoke:()=>{}},onClose:()=>{}},({all})=>{
 const content=all.find(node=>node.props.className==='workspace-menu-content');let focused=0,prevented=0,stopped=0;
 const details={open:true,querySelector:()=>({focus(){focused++;}})},event={key:'Escape',target:{closest:()=>details},currentTarget:{contains:()=>true},preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 content.props.onKeyDownCapture({...event,isComposing:true});assert.equal(details.open,true);
 content.props.onKeyDownCapture(event);assert.equal(details.open,false);assert.deepEqual([focused,prevented,stopped],[1,1,1]);
 details.open=true;content.props.onKeyDownCapture({...event,currentTarget:{contains:()=>false}});assert.equal(details.open,true);
}));

test('actual nested shared Menubar retains every rendered route, dynamic peer arguments and current viewer denial',async()=>{
 const calls=[],callbacks=Object.fromEntries(workspaceMenuRoutes.map(row=>[row.prop,(...args)=>calls.push([row.prop,...args])])),handlers=createWorkspaceMenuCommandHandlers(callbacks),known=new Set(workspaceCommands.map(row=>row.id));
 const props={actorId:'a',workspaceId:'w',sessionToken:{},verified:true,current:true,context:{canEdit:true},handlers,onClose:()=>{}};
 await mountedChrome('WorkspaceMenuDialog',props,async({all,render})=>{
  assert.deepEqual(all.filter(node=>node.type==='summary').map(chromeText),['File','Edit','View','Tools','Annotate','Help']);
  const entries=all.filter(node=>node.type==='button'&&node.props['data-workspace-command']);assert.ok(entries.length>40);
  for(const entry of entries){const id=entry.props['data-workspace-command'];assert.ok(known.has(id),id);assert.equal(entry.props['aria-disabled'],false,id);entry.props.onClick({preventDefault(){},stopPropagation(){}});}
  assert.equal(calls.length,entries.length,'each actual nested menu button delegates once');
  assert.deepEqual(calls.filter(call=>call[0]==='onFollow'),[['onFollow','peer-1'],['onFollow','peer-2']]);
  assert.deepEqual(calls.filter(call=>call[0]==='onActivatePanel'),[['onActivatePanel','history'],['onActivatePanel','analysis'],['onActivatePanel','training'],['onActivatePanel','alphafold'],['onActivatePanel','research']]);
  const viewed=await render({context:{canEdit:false,readOnly:true,replaying:true}}),edit=viewed.filter(node=>node.type==='button'&&['edit.dna','edit.undo','edit.redo','annotate.pin','annotate.highlight','annotate.text','annotate.draw','annotate.view-sketch'].includes(node.props['data-workspace-command']));assert.equal(edit.length,8);
  const before=calls.length;for(const entry of edit){assert.equal(entry.props['aria-disabled'],true);assert.ok(entry.props['aria-describedby']);entry.props.onClick({preventDefault(){},stopPropagation(){}});}assert.equal(calls.length,before);
 },{components:['WorkspaceMenubar'],useProps:(p,{WorkspaceMenubar})=>{const commands=useWorkspaceCommands({...p,isCurrent:()=>p.current}),nav=['analysis','training','alphafold','research'].map(id=>[id,()=>null,id]);return {...p,commands,children:React.createElement(WorkspaceMenubar,{...bindWorkspaceMenuCommands(commands.invoke),resolveCommand:commands.resolve,readCommand:commands.readCommand,peers:[{user:{id:'a',name:'self'}},{user:{id:'peer-1',name:'Same name'}},{user:{id:'peer-2',name:'Same name'}}],userId:'a',nav,activeStrand:'+',theme:'dark',conflictCount:0})};}});
});

test('appearance settings resolve to an actual owned surface rather than an unwired searchable group',()=>{
 for(const id of ['settings.appearance','settings.appearance.theme','settings.appearance.motion']){
  assert.equal(settingsDestinationPanel(id),'workspace-menu',id);
  assert.ok(workspaceCommands.some(command=>command.id===id),id);
 }
});

test('actual existing theme and motion buttons expose exact settings targets without changing appearance on arrival',async()=>{
 const calls=[],commands={resolve:id=>({id,enabled:true,label:id}),readCommand:id=>({id,enabled:true}),invoke:id=>calls.push(id)};
 await mountedChrome('WorkspaceMenuDialog',{commands,onClose:()=>{}},({all})=>{
  const theme=all.find(node=>node.props['data-workspace-command']==='view.theme'),motion=all.find(node=>node.props['data-workspace-command']==='view.motion');assert.ok(theme);assert.ok(motion);
  assert.equal(chromeText(theme),'Light theme');assert.equal(chromeText(motion),'Reduce motion');assert.deepEqual(calls,[]);
  assert.equal(theme.props['data-settings-control'],'settings.appearance.theme');assert.equal(motion.props['data-settings-control'],'settings.appearance.motion');
  theme.props.onClick({preventDefault(){},stopPropagation(){}});motion.props.onClick({preventDefault(){},stopPropagation(){}});assert.deepEqual(calls,['view.theme','view.motion']);
 },{components:['WorkspaceMenubar'],useProps:(p,{WorkspaceMenubar})=>({...p,children:React.createElement(WorkspaceMenubar,{...bindWorkspaceMenuCommands(commands.invoke),resolveCommand:commands.resolve,readCommand:commands.readCommand,peers:[],nav:[],activeStrand:'+',theme:'dark',reducedMotion:false})})});
});
