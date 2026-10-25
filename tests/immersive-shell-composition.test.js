import test from 'node:test';
import React from 'react';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),rows=[];
function walk(node,parent){if(!node||typeof node!=='object')return;if(node.type)rows.push({node,parent});for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,node));else if(value&&typeof value==='object')walk(value,node);}walk(parse(source,{sourceType:'module',plugins:['jsx']}));
const elements=name=>rows.filter(({node})=>node.type==='JSXOpeningElement'&&node.name.name===name).map(row=>row.node),attribute=(node,key)=>node.attributes.find(item=>item.name?.name===key),slice=node=>source.slice(node.start,node.end);

test('actual App declares Menu and Frame primary routes while keeping exactly one original GenomeSearch',()=>{
 assert.equal(elements('GenomeSearch').length,1);const search=elements('GenomeSearch')[0];assert.equal(attribute(search,'value').value.expression.name,'search');assert.equal(attribute(search,'onSubmit').value.expression.name,'searchGenome');assert.equal(attribute(search,'onNavigate').value.expression.name,'navigate');
 for(const id of ['workspace.menu','view.frame']){const button=rows.find(({node})=>node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceCommandButton'&&attribute(node,'commandId')?.value.value===id)?.node;assert.ok(button,'actual shared-command primary '+id);assert.ok(attribute(button,'commands').value.expression.name==='workspaceCommands');}
});

test('the SAME actual shared menubar is routed inline in Studio or into the owned Immersive menu, never cloned',()=>{
 assert.equal(elements('WorkspaceMenubar').length,1);const declaration=rows.find(({node})=>node.type==='VariableDeclarator'&&node.id.name==='workspaceMenubar')?.node;assert.ok(declaration,'shared actual menu element has one authority');assert.equal(declaration.init.openingElement.name.name,'WorkspaceMenubar');assert.ok(elements('WorkspaceMenuDialog').length===1);assert.ok(source.includes("layout==='studio'&&workspaceMenubar"));assert.ok(source.includes('>{workspaceMenubar}</WorkspaceMenuDialog>'));
});

test('actual inline scene bars remain Studio-only, while the same controls stay available in the real Scene controls dialog',()=>{
 for(const name of ['sceneControlToolbar','sceneControlFooter','sceneControlContext']){
  const expressions=rows.filter(({node,parent})=>node.type==='JSXExpressionContainer'&&parent?.type==='JSXElement'&&parent.children.includes(node)&&slice(node.expression).includes(name)&&!slice(node.expression).includes('<'));assert.equal(expressions.length,name==='sceneControlToolbar'?2:1,name);if(name==='sceneControlToolbar'){const optional=expressions.find(row=>row.parent.openingElement.attributes.some(item=>item.name?.name==='className'&&item.value?.value==='optional-tool-shelf'));assert.ok(optional,'second expression belongs only to explicitly pinned optional shelf');assert.match(slice(optional.node.expression),/React\.cloneElement\(sceneControlToolbar,\{visibleToolIds:presentation\.shelfPins,shelfOnly:true\}\)/);}const evaluate=Function('layout','modal',name,'React','presentation','return ('+slice(expressions[0].node.expression)+');'),original=React.createElement('controlled-scene-element',{onMode:()=>{}}),presentation={shelfPins:['orbit']},inline=evaluate('studio',null,original,React,presentation);assert.ok(inline);assert.equal(evaluate('immersive',null,original,React,presentation),false,name+' is not resting Immersive chrome');assert.equal(evaluate('studio','scene-controls',original,React,presentation),false);if(name==='sceneControlToolbar'){assert.equal(inline.type,original.type);assert.equal(inline.props.onMode,original.props.onMode);assert.equal(inline.props.visibleToolIds,presentation.shelfPins);}else assert.equal(inline,original);
 }
 const dialog=elements('SceneControlsDialog')[0];for(const [prop,variable]of [['toolbar','sceneControlToolbar'],['footer','sceneControlFooter'],['context','sceneControlContext']])assert.equal(attribute(dialog,prop).value.expression.name,variable);
});

test('Menu and Settings are real guarded registry destinations, not fake execution or another genome query owner',()=>{
 for(const id of ['workspace.menu','settings.open']){const descriptor=resolveWorkspaceCommand(id);assert.ok(descriptor,id);assert.equal(descriptor.enabled,false,'unwired commands fail closed');}
});
