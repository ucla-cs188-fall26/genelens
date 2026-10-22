import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {AutomaticPresentationContext} from '../src/automatic-result-presentation-context.js';
import {ProfileSettingsCatalogContext} from '../src/profile-settings-catalog-context.js';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {profileSettingsId} from '../shared/profile-settings.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const {parse}=createRequire(import.meta.url)('@babel/parser'),source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),body=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(n=>n.type==='ExportDefaultDeclaration').declaration.body.body;
const gates=body.filter(n=>n.type==='IfStatement'&&n.test.type==='UnaryExpression'&&n.test.argument.name==='presentationVisible');assert.equal(gates.length,1);
const publications=body.filter(n=>n.type==='ExpressionStatement'&&n.expression.type==='CallExpression'&&n.expression.callee.name==='usePublishProfileSettingsCatalog');assert.ok(publications.length<=1);
// Execute the actual parent's publication call (when present) and literal
// visibility return with the actual child. Only diagnostic return transport is
// identity; scientific controller input is the real shipped verified library.
const publisher=publications.length?(await import('../src/use-publish-profile-settings-catalog.js')).usePublishProfileSettingsCatalog:null;
const parentPublished=source.includes('profileCatalogPublished:true');
const ParentBoundary=new Function('React','publish',`return function ParentBoundary({Component,controller,presentationVisible,childProps}){const jasparController=controller,phaseRender=null,endPhaseRender=(_phase,value)=>value;${publications.map(n=>source.slice(n.start,n.end).replace('usePublishProfileSettingsCatalog','publish')).join('\n')}${source.slice(gates[0].start,gates[0].end)}return React.createElement(Component,childProps);}`)(React,publisher);

test('actual AutomaticAnalysis visibility gate cannot retire current verified catalog metadata while original row DOM is absent',async()=>{
 const library=await loadJasparVertebrates(),id=profileSettingsId(library.sha256,library.motifs[75].id),owner={},authority={valid:true},controller={status:'ready',library,error:'',retry(){throw Error('No metadata retry');}},changes=[];let live,last;
 const props={owner,controller,presentationVisible:true,value:[],onChange:value=>changes.push(value),sequenceLength:96};
 const resolve=()=>resolveWorkspaceCommand(id,{profileSettingsCatalog:live.catalog},{});
 await mountedChrome('JasparCollection',props,async({render,all})=>{
  assert.ok(resolve());assert.equal(all.filter(n=>n.type==='input'&&n.props.type==='checkbox').length,40);const claim=live.catalog;
  let rows=await render({presentationVisible:false});assert.equal(rows.filter(n=>n.type==='input'&&n.props.type==='checkbox').length,0,'the actual hidden-parent branch removes row DOM');
  assert.ok(resolve(),'palette must still discover verified matrix while ordinary surface is hidden');assert.equal(claim.isCurrent(),true,'hiding a presentation is not source retirement');
  rows=await render({presentationVisible:true});assert.equal(rows.filter(n=>n.type==='input'&&n.props.type==='checkbox').length,40);assert.ok(resolve());assert.equal(live.catalog,claim,'one parent publisher owns the claim across child replacement');
  await render({presentationVisible:false});authority.valid=false;assert.equal(resolve(),null,'hidden metadata still obeys synchronous source revocation');authority.valid=true;
  await render({owner:{}});await render({owner});assert.equal(claim.isCurrent(),false);assert.ok(resolve());last=live.catalog;assert.deepEqual(changes,[]);
 },{useProps:p=>{live=useProfileSettingsCatalog({owner:p.owner,isCurrent:()=>authority.valid});return {...p,channel:live.channel};},wrap:(Component,p)=>React.createElement(ProfileSettingsCatalogContext.Provider,{value:p.channel},React.createElement(AutomaticPresentationContext.Provider,{value:{jasparController:p.controller,profileCatalogPublished:parentPublished,value:(_key,fallback)=>fallback,set(){},detail:()=>({open:true})}},React.createElement(ParentBoundary,{Component,controller:p.controller,presentationVisible:p.presentationVisible,childProps:p})))});
 assert.equal(last.isCurrent(),false);assert.deepEqual(changes,[]);
});
