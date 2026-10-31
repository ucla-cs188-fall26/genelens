import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {workspaceCommands,searchWorkspaceCommands,resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
test('command IDs are immutable unique and actual design/research modes remain individually indexed',()=>{
 assert.equal(new Set(workspaceCommands.map(x=>x.id)).size,workspaceCommands.length);assert.ok(Object.isFrozen(workspaceCommands));
 for(const command of workspaceCommands){assert.ok(Object.isFrozen(command));for(const key of ['id','label','category','path','scope','sideEffect','destination'])assert.equal(typeof command[key],'string');}
 assert.deepEqual(workspaceCommands.filter(x=>x.id.startsWith('design.')&&x.id!=='design.open').map(x=>x.id),tools.map(([id])=>'design.'+id));
 assert.deepEqual(workspaceCommands.filter(x=>x.id.startsWith('research.')&&x.id!=='research.open').map(x=>x.id),researchProjects.map(([id])=>'research.'+id));
});
test('aliases search commands and settings without inventing availability',()=>{
 assert.ok(searchWorkspaceCommands('base pairs').some(x=>x.id==='view.dock'));
 for(const [query,id]of[['fit','view.frame'],['chat','models.pretrained'],['pam','settings.guides'],['fasta','export.fasta'],['primer design','design.primer']])assert.ok(searchWorkspaceCommands(query).some(x=>x.id===id),query);
 assert.ok(searchWorkspaceCommands('').every(x=>!x.enabled&&x.disabledReason));assert.equal(resolveWorkspaceCommand('missing'),null);
});
test('current permissions and adapter-specific reasons are resolved again at dispatch',()=>{
 let context={ownerToken:{},canEdit:true},calls=0;const handlers={'edit.dna':()=>++calls};const owner=context.ownerToken;
 assert.equal(resolveWorkspaceCommand('edit.dna',context,handlers).enabled,true);context={...context,readOnly:true};
 assert.equal(resolveWorkspaceCommand('edit.dna',{},handlers).enabled,false,'missing authority cannot enable mutation commands');assert.equal(resolveWorkspaceCommand('edit.dna',{canEdit:false},handlers).enabled,false);
 assert.equal(dispatchWorkspaceCommand('edit.dna',{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:owner}).executed,false);assert.equal(calls,0);
 assert.equal(resolveWorkspaceCommand('view.frame',{commandState:{'view.frame':{enabled:false,reason:'Wait for verified sequence.'}}},{'view.frame':()=>{}}).disabledReason,'Wait for verified sequence.');
});
test('every actual menubar callback has an explicit stable inventory destination',async()=>{
 const source=await readFile(new URL('../src/WorkspaceMenubar.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),actual=new Set();
 function calls(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.type==='Identifier'&&/^on[A-Z]/.test(node.callee.name))actual.add(node.callee.name);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(calls):calls(value);}
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXAttribute'&&node.name?.name==='onClick'){const expression=node.value?.expression;if(expression?.type==='Identifier')actual.add(expression.name);else calls(expression);}for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}
 visit(parse(source,{sourceType:'module',plugins:['jsx']}));
 const routes={onNew:['workspace.new'],onOpenControls:['workspace.open'],onImport:['workspace.import'],onCopy:['workspace.copy'],onExportWorkspace:['export.workspace'],onExportFasta:['export.fasta'],onExportAnnotations:['export.annotations'],onExportVcf:['export.vcf'],onEditDNA:['edit.dna'],onUndo:['edit.undo','edit.redo'],onConflicts:['recovery.open'],onAdvancedEditor:['edit.advanced'],onActivatePanel:['history.open','design.open','models.open','protein.open','research.open'],onFollow:['collaboration.follow'],onRequestLayout:['layout.studio','layout.immersive'],onCommands:['commands.open'],onArrange:['layout.arrange'],onFrame:['view.frame'],onResetHeadOn:['view.head-on'],onToggleProperties:['view.properties'],onToggleDock:['view.dock.toggle'],onToggleCollection:['view.collection'],onReverseComplement:['view.reverse'],onToggleTheme:['view.theme'],onToggleMotion:['view.motion'],onConventional:['view.conventional'],onImmersive:['layout.reset-immersive'],onFeatures:['view.features'],onSceneControls:['view.scene-controls'],onWorkspaceStatus:['workspace.status'],onToggleAutomatic:['automatic.open'],onSelect:['annotate.select'],onChooseTool:['annotate.pin','annotate.highlight','annotate.text','annotate.draw','annotate.view-sketch'],onHighlightClicks:['annotate.highlight.clicks'],onAnnotations:['annotations.open'],onTutorial:['help.tutorial'],onHints:['help.hints']};
 routes.onActivity=['activity.open']; // Reviewed existing read-only registry destination; never Run/Apply.
 routes.onRenameWorkspace=['workspace.rename']; // Reviewed S20 preparation; Save remains an explicit original action.
 routes.onExportCenter=['export.open']; // Read-only snapshot review; Download remains explicit.
 assert.deepEqual([...actual].sort(),Object.keys(routes).sort(),'new or removed actual menu callbacks require explicit parity review');for(const [callback,ids]of Object.entries(routes))for(const id of ids)assert.ok(resolveWorkspaceCommand(id),callback+' -> '+id);
});
test('opaque owner rejects ABA while same-owner fresh handler executes exactly once',()=>{
 const first={},second={};let context={ownerToken:first},calls=[];let handlers={'view.frame':()=>calls.push('old')};
 context={ownerToken:second};assert.equal(dispatchWorkspaceCommand('view.frame',{expectedOwner:first,readContext:()=>context,readHandlers:()=>handlers}).executed,false);
 context={ownerToken:{}};assert.equal(dispatchWorkspaceCommand('view.frame',{expectedOwner:first,readContext:()=>context,readHandlers:()=>handlers}).executed,false);
 const owner=context.ownerToken;handlers={'view.frame':()=>calls.push('current')};assert.equal(dispatchWorkspaceCommand('view.frame',{expectedOwner:owner,readContext:()=>context,readHandlers:()=>handlers}).executed,true);assert.deepEqual(calls,['current']);
});
test('inspection remains available in replay and no handler is invoked by search or resolution',()=>{
 let calls=0;const context={readOnly:true,replaying:true},handlers={'history.open':()=>++calls};searchWorkspaceCommands('history',context,handlers);assert.equal(resolveWorkspaceCommand('history.open',context,handlers).enabled,true);assert.equal(calls,0);
 assert.equal(dispatchWorkspaceCommand('history.open',{readContext:()=>context,readHandlers:()=>handlers}).executed,true);assert.equal(calls,1);
});
test('two-click preparation command is discoverable and fails closed on unavailable editing authority',()=>{let calls=0;const handlers={'annotate.highlight.clicks':()=>++calls},owner={};let context={ownerToken:owner,canEdit:true};assert.equal(resolveWorkspaceCommand('annotate.highlight.clicks',context,handlers).label,'Highlight by two clicks');assert.ok(searchWorkspaceCommands('click start end',context,handlers).some(command=>command.id==='annotate.highlight.clicks'));assert.equal(dispatchWorkspaceCommand('annotate.highlight.clicks',{expectedOwner:owner,readContext:()=>context,readHandlers:()=>handlers}).executed,true);context={...context,readOnly:true};assert.equal(dispatchWorkspaceCommand('annotate.highlight.clicks',{expectedOwner:owner,readContext:()=>context,readHandlers:()=>handlers}).executed,false);assert.equal(calls,1);});

test('Models remains discoverable by original family names without merging the three explicit tasks',()=>{
 for(const query of ['Models','Training','Inverse design lab'])assert.ok(searchWorkspaceCommands(query).some(command=>command.id==='models.open'),query);
 for(const [id,label]of [['models.pretrained','Use pretrained model'],['models.train','Train model'],['models.generate','Generate candidate']])assert.equal(resolveWorkspaceCommand(id).label,label);
});
