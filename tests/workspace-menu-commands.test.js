import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {workspaceMenuRoutes,resolveWorkspaceMenuCommand,createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
test('immutable route table covers every actual menubar callback and resolves existing registry IDs',async()=>{
 assert.ok(Object.isFrozen(workspaceMenuRoutes));assert.equal(new Set(workspaceMenuRoutes.map(route=>route.id)).size,workspaceMenuRoutes.length);for(const route of workspaceMenuRoutes){assert.ok(Object.isFrozen(route));if(route.args)assert.ok(Object.isFrozen(route.args));assert.ok(resolveWorkspaceCommand(route.id));}
 const actual=new Set(),source=await readFile(new URL('../src/WorkspaceMenubar.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser');
 function calls(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&/^on[A-Z]/.test(node.callee?.name||''))actual.add(node.callee.name);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(calls):calls(value);}
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXAttribute'&&node.name?.name==='onClick'){const expression=node.value?.expression;if(expression?.type==='Identifier')actual.add(expression.name);else calls(expression);}for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}
 const shellOnly=new Map([['workspace.menu','onWorkspaceMenu'],['settings.open','onSettings'],['view.evidence-controls','onEvidenceControls']]);
 assert.deepEqual(workspaceMenuRoutes.filter(route=>shellOnly.has(route.id)).map(route=>[route.id,route.prop]),[...shellOnly]);
 visit(parse(source,{sourceType:'module',plugins:['jsx']}));assert.deepEqual([...actual].sort(),[...new Set(workspaceMenuRoutes.filter(route=>!shellOnly.has(route.id)).map(route=>route.prop))].sort());
 // Exact named partition, not an arbitrary subset of a growing inventory.
 for(const prop of shellOnly.values())assert.equal(actual.has(prop),false);
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),popup=await readFile(new URL('../src/WorkspaceMenuDialog.jsx',import.meta.url),'utf8');
 assert.match(app,/<WorkspaceCommandButton\s+commandId="workspace\.menu"/);
 for(const id of ['settings.open','view.evidence-controls'])assert.ok(popup.includes("'"+id+"'"),id+' actual popup destination');
});
test('resolver retains original references and fixed arguments without executing during registration',()=>{
 const calls=[],callbacks=Object.fromEntries([...new Set(workspaceMenuRoutes.map(route=>route.prop))].map(prop=>[prop,(...args)=>{calls.push({prop,args});return prop;}])) ,handlers=createWorkspaceMenuCommandHandlers(callbacks);assert.deepEqual(calls,[]);
 for(const route of workspaceMenuRoutes){const invocation=['actual-peer-or-event'],target=resolveWorkspaceMenuCommand(callbacks,route.id,invocation);assert.equal(target.handler,callbacks[route.prop]);assert.deepEqual(target.args,route.args||invocation);assert.equal(handlers[route.id]({args:invocation}),route.prop);assert.deepEqual(calls.at(-1),{prop:route.prop,args:route.args||invocation});}
 assert.equal(calls.length,workspaceMenuRoutes.length);assert.equal(resolveWorkspaceMenuCommand({},'view.frame'),null);assert.deepEqual(createWorkspaceMenuCommandHandlers({}),{});
});
test('inverse menu props dispatch exact route once and roundtrip original undo/tool/panel/layout/peer arguments',()=>{
 const effects=[],callbacks={onUndo:value=>effects.push(['undo',value]),onChooseTool:value=>effects.push(['tool',value]),onActivatePanel:value=>effects.push(['panel',value]),onRequestLayout:value=>effects.push(['layout',value]),onFollow:(...args)=>effects.push(['peer',...args]),onFrame:(...args)=>effects.push(['frame',...args])},handlers=createWorkspaceMenuCommandHandlers(callbacks),calls=[];
 const props=bindWorkspaceMenuCommands((id,...args)=>{calls.push([id,args]);return dispatchWorkspaceCommand(id,{args,readContext:()=>({canEdit:true}),readHandlers:()=>handlers});});
 props.onUndo(false);props.onUndo(true);props.onChooseTool('view-sketch');props.onActivatePanel('training');props.onRequestLayout('immersive');const peer={id:'current-peer'};props.onFollow(peer);const event={type:'click'};props.onFrame(event);
 assert.deepEqual(effects,[['undo',false],['undo',true],['tool','view-sketch'],['panel','training'],['layout','immersive'],['peer',peer],['frame',event]]);assert.equal(calls.length,7);assert.equal(calls[5][1][0],peer);assert.equal(calls[6][1][0],event);
 for(const result of [props.onUndo('redo'),props.onChooseTool('unknown'),props.onActivatePanel('unknown'),props.onChooseTool('constructor'),props.onActivatePanel('__proto__'),props.onRequestLayout('unknown')])assert.equal(result.executed,false);assert.equal(calls.length,7);
});
test('guarded inverse dispatch preserves current disabled reason and never submits science to open a tool',()=>{
 let opened=0;const context={canEdit:false,commandState:{'view.frame':{enabled:false,reason:'Verified DNA is loading.'}}},handlers=createWorkspaceMenuCommandHandlers({onEditDNA:()=>{throw Error('Forbidden edit');},onFrame:()=>{throw Error('Disabled frame');},onActivatePanel:()=>opened++,onRun:()=>{throw Error('Must not run science');},onApply:()=>{throw Error('Must not apply sequence');}});
 const props=bindWorkspaceMenuCommands((id,...args)=>dispatchWorkspaceCommand(id,{args,readContext:()=>context,readHandlers:()=>handlers}));assert.equal(props.onFrame().reason,'Verified DNA is loading.');assert.equal(props.onChooseTool('pin').executed,false);assert.equal(props.onActivatePanel('analysis').executed,true);assert.equal(opened,1);assert.equal(Object.keys(handlers).some(id=>/run|apply|submit/.test(id)),false);
});
test('Open conventional browser and toggle dock are distinct intents',()=>{
 assert.equal(resolveWorkspaceCommand('view.dock.toggle')?.label,'Toggle sequence dock');
 const handlers=createWorkspaceMenuCommandHandlers({onToggleDock:()=>{}});
 assert.equal(typeof handlers['view.dock.toggle'],'function');assert.equal(handlers['view.dock'],undefined,'a toggle callback must not impersonate Open');
});

test('Activity is an explicit read-only destination, never an implicit tool run',()=>{
 const calls=[],handlers=createWorkspaceMenuCommandHandlers({onActivity:()=>calls.push('activity'),onActivatePanel:()=>{throw Error('Activity must not open or run a scientific tool');}});
 const route=resolveWorkspaceMenuCommand({onActivity:handlers['activity.open']},'activity.open');
 assert.equal(route?.id,'activity.open');
 const props=bindWorkspaceMenuCommands((id,...args)=>dispatchWorkspaceCommand(id,{args,readContext:()=>({canEdit:false,readOnly:true,replaying:true}),readHandlers:()=>handlers}));
 assert.equal(typeof props.onActivity,'function');
 assert.equal(props.onActivity().executed,true);
 assert.deepEqual(calls,['activity']);
 assert.deepEqual(Object.keys(handlers).sort(),['activity.open','design.open','history.open','models.open','protein.open','research.open']);
});
