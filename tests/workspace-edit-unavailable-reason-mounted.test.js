import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),tree=parse(source,{sourceType:'module',plugins:['jsx']});let context;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.name==='useWorkspaceCommands')context=node.arguments[0].properties.find(item=>item.key?.name==='context')?.value;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}visit(tree);assert.ok(context);
const expression=name=>{const value=context.properties.find(item=>item.key?.name===name)?.value;return value?source.slice(value.start,value.end):'undefined';};
const actualContext=Function('input','with(input){return {canEdit:('+expression('canEdit')+'),editUnavailableReason:('+expression('editUnavailableReason')+'),readOnly:readOnlyProject,replaying:historyIndex!==null};}');

for(const scenario of [{name:'busy',busy:true,navigationPreview:null,reason:'Wait for the current operation to finish before editing.'},{name:'navigation',busy:false,navigationPreview:{pending:true},reason:'Wait for the current sequence navigation to finish before editing.'}])test('actual App '+scenario.name+' reason reaches the guarded menu without suggesting an editable copy',async()=>{
 const owner={},calls=[],handlers={'edit.dna':()=>calls.push('edit')};let current={ownerToken:owner,...actualContext({readOnlyProject:false,historyIndex:null,...scenario})};
 const commands={resolve:id=>resolveWorkspaceCommand(id,current,handlers),invoke:id=>dispatchWorkspaceCommand(id,{expectedOwner:owner,readContext:()=>current,readHandlers:()=>handlers})};
 await mountedChrome('WorkspaceCommandButton',{commandId:'edit.dna',commands},async f=>{
  const button=f.env.nativeNodes().find(node=>node.tag==='button'),reason=f.env.nativeNodes().find(node=>node.props.id===button.props['aria-describedby']);assert.equal(button.props['aria-disabled'],true);assert.equal(chromeText(reason),scenario.reason);assert.doesNotMatch(chromeText(reason),/Return to live|editable copy/);await act(async()=>button.props.onClick());assert.deepEqual(calls,[]);
  current={ownerToken:owner,...actualContext({readOnlyProject:true,historyIndex:null,busy:false,navigationPreview:null})};await act(async()=>button.props.onClick());assert.deepEqual(calls,[],'reason changes never grant permission to a retained command');
  current={ownerToken:owner,...actualContext({readOnlyProject:false,historyIndex:null,busy:false,navigationPreview:null})};await f.render({});const ready=f.env.nativeNodes().find(node=>node.tag==='button');assert.equal(ready.props['aria-disabled'],false);await act(async()=>ready.props.onClick());assert.deepEqual(calls,['edit'],'original ready action is unchanged');
 });
});
test('explicit transient text cannot change existing edit eligibility or overwrite read-only/replay guidance',()=>{
 const handlers={'edit.dna':()=>{}},wait='Wait for the current operation to finish before editing.';
 for(const readOnly of [false,true])for(const replaying of [false,true])for(const canEdit of [false,true,undefined]){
  const original=resolveWorkspaceCommand('edit.dna',{readOnly,replaying,canEdit},handlers),qualified=resolveWorkspaceCommand('edit.dna',{readOnly,replaying,canEdit,editUnavailableReason:wait},handlers);assert.equal(qualified.enabled,original.enabled);if(readOnly||replaying)assert.equal(qualified.disabledReason,original.disabledReason);
 }
 assert.equal(resolveWorkspaceCommand('edit.dna',{canEdit:true,editUnavailableReason:wait},handlers).disabledReason,null);
 assert.equal(resolveWorkspaceCommand('edit.dna',{canEdit:false,editUnavailableReason:'   '},handlers).disabledReason,resolveWorkspaceCommand('edit.dna',{canEdit:false},handlers).disabledReason);
});
