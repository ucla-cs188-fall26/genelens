import test from 'node:test';
import React from 'react';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),rows=[];
function walk(node,parent){if(!node||typeof node!=='object')return;if(node.type)rows.push({node,parent});for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,node));else if(value&&typeof value==='object')walk(value,node);}walk(parse(source,{sourceType:'module',plugins:['jsx']}));
const elements=name=>rows.filter(({node})=>node.type==='JSXOpeningElement'&&node.name.name===name).map(row=>row.node),attribute=(node,key)=>node.attributes.find(item=>item.name?.name===key),slice=node=>source.slice(node.start,node.end);

// The user restored classic chrome in both layouts. These assertions retain
// the real shared controls and their handlers, rather than compact-only gates.
test('classic App retains one keyed original Search and the original Menu and Frame routes',()=>{
 assert.equal(elements('GenomeSearch').length,1);const search=elements('GenomeSearch')[0];assert.equal(attribute(search,'key').value.value,'workspace-search');assert.equal(attribute(search,'value').value.expression.name,'search');assert.equal(attribute(search,'onSubmit').value.expression.name,'searchGenome');assert.equal(attribute(search,'onNavigate').value.expression.name,'navigate');
 const menu=elements('WorkspaceCommandButton').find(node=>attribute(node,'commandId')?.value.value==='workspace.menu');assert.ok(menu);assert.equal(attribute(menu,'commands').value.expression.name,'workspaceCommands');
 const toolbar=elements('WorkspaceViewportToolbar')[0];assert.equal(attribute(toolbar,'onFrame').value.expression.name,'frameOpenedDNA');assert.equal(attribute(toolbar,'onMode').value.expression.name,'chooseTool');assert.equal(attribute(toolbar,'navigationDisabled').value.expression.type,'BinaryExpression');
});

test('the SAME actual shared menubar is inline in both classic layouts and available in the owned menu',()=>{
 assert.equal(elements('WorkspaceMenubar').length,1);const declaration=rows.find(({node})=>node.type==='VariableDeclarator'&&node.id.name==='workspaceMenubar')?.node;assert.ok(declaration,'shared actual menu element has one authority');assert.equal(declaration.init.openingElement.name.name,'WorkspaceMenubar');assert.equal(elements('WorkspaceMenuDialog').length,1);assert.ok(source.includes('>{workspaceMenubar}</WorkspaceMenuDialog>'));
 const header=rows.find(({node})=>node.type==='JSXElement'&&node.openingElement.name.name==='header'&&attribute(node.openingElement,'className')?.value.value==='topbar').node;
 const inline=header.children.filter(node=>node.type==='JSXExpressionContainer'&&node.expression.name==='workspaceMenubar');assert.equal(inline.length,1,'inline menu has no layout-only gate');
});

test('classic inline scene bars retain the same controls in both layouts and hand off to the owned dialog',()=>{
 for(const name of ['sceneControlToolbar','sceneControlFooter','sceneControlContext']){
  const expressions=rows.filter(({node,parent})=>node.type==='JSXExpressionContainer'&&parent?.type==='JSXElement'&&parent.children.includes(node)&&slice(node.expression).includes(name)&&!slice(node.expression).includes('<'));assert.equal(expressions.length,1,name);
  const evaluate=Function('layout','modal',name,'return ('+slice(expressions[0].node.expression)+');'),original=React.createElement('controlled-scene-element',{onMode:()=>{}});
  for(const layout of ['studio','immersive']){assert.equal(evaluate(layout,null,original),original,name+' retains original handlers in '+layout);assert.equal(evaluate(layout,'scene-controls',original),false,'dialog owns the controls while open');}
 }
 const dialog=elements('SceneControlsDialog')[0];for(const [prop,variable]of [['toolbar','sceneControlToolbar'],['footer','sceneControlFooter'],['context','sceneControlContext']])assert.equal(attribute(dialog,prop).value.expression.name,variable);
 assert.equal(elements('GenomeScene').length,1,'layout restoration does not duplicate the genome renderer');assert.equal(attribute(elements('GenomeScene')[0],'key'),undefined,'layout changes do not add a renderer remount key');
 assert.equal(elements('WorkspaceStatusbar').length,1);assert.equal(elements('WorkspaceQuietStatus').length,0);
});

test('Menu and Settings are real guarded registry destinations, not fake execution or another genome query owner',()=>{
 for(const id of ['workspace.menu','settings.open']){const descriptor=resolveWorkspaceCommand(id);assert.ok(descriptor,id);assert.equal(descriptor.enabled,false,'unwired commands fail closed');}
});
