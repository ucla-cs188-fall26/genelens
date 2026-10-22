import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useEditFeedback} from '../src/use-edit-feedback.js';
import {createEditDescriptor} from '../shared/edit-operation-descriptor.js';
import {undoSource} from '../shared/retained-undo.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';

const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
walk(createRequire(import.meta.url)('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']}));
function declaration(name){const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));assert.equal(matches.length,1,`actual App declares ${name} once`);return app.slice(matches[0].start,matches[0].end);}
function attribute(component,name){const matches=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name===component);assert.equal(matches.length,1);const attr=matches[0].attributes.find(item=>item.type==='JSXAttribute'&&item.name.name===name);assert.ok(attr,`${component} has ${name}`);return app.slice(attr.value.expression.start,attr.value.expression.end);}

test('actual App declarations bind original draft delegate and hide pair on ACK-cleared pointer and all presentation gates',async()=>{
 const feedbackDeclaration=declaration('editFeedback'),pairDeclaration=declaration('intendedEdit');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state={genome:'custom',chrom:'x',start:0,sequence:'AAAA',source:'SIMULATED'},work={id:'work',state,events:[],revision:1};
 const auth={phase:'verified',userId:'actor'};let captured,acceptCalls=0;
 const env={useEditFeedback,useLayoutEffect,undoLifetime:{workspaceId:'work',userId:'actor',auth,generation:1,historyIndex:null,sourceEvent:null},workRef:{current:work},statusIdentity:{current:{userId:'actor'}},authIdentity:{current:auth},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},canDispatchWorkspaceRecovery:()=>true,
  authPhase:'verified',historyIndex:null,readOnlyProject:false,browsingOutsideProject:false,state,work,user:{id:'actor'},localDraft:null,
  onEditorDraft:draft=>{acceptCalls++;env.localDraft=draft;return true;},capture:value=>{captured=value;}};
 const View=Function('env',`return function View(){with(env){${feedbackDeclaration};${pairDeclaration};useLayoutEffect(()=>capture({editFeedback,intendedEdit}));return null;}}`)(env);
 const root=createRoot({width:20,height:20}),render=()=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  const descriptor=createEditDescriptor({operationId:'edit',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:'initial'},beforeSequence:'AAAA',splice:{start:1,end:2,sequence:'T'},strand:'+',draftGeneration:1});
  const draft={owner:'work',genome:'custom',chrom:'x',start:0,sequence:'ATAA',operationId:'edit',editDescriptor:descriptor};
  await act(async()=>{captured.editFeedback.publish(descriptor);assert.equal(captured.editFeedback.acceptDraft(draft),true);});
  await render();assert.equal(acceptCalls,1);assert.equal(captured.intendedEdit,captured.editFeedback.intendedEdit);assert.equal(captured.intendedEdit.draft,draft);
  for(const patch of [{authPhase:'pending'},{historyIndex:0},{readOnlyProject:true},{browsingOutsideProject:true},{state:{...state,browsingReference:true}}]){
   const original=Object.fromEntries(Object.keys(patch).map(key=>[key,env[key]]));Object.assign(env,patch);await render();assert.equal(captured.intendedEdit,null);Object.assign(env,original);await render();
  }
  env.localDraft={...draft};await render();assert.equal(captured.intendedEdit,null,'serialized-equal but different accepted draft pointer cannot pair');
  env.localDraft=draft;await render();assert.ok(captured.intendedEdit);
  const saved={...descriptor,persistence:{state:'saved',revision:2}};await act(async()=>captured.editFeedback.publish(saved));
  env.localDraft=null;await render();assert.equal(captured.intendedEdit,null,'actual ACK effect may bypass acceptDraft(null)');assert.equal(captured.editFeedback.descriptor,saved);
  const retired=captured.editFeedback;env.undoLifetime={...env.undoLifetime};await render();
  assert.equal(retired.acceptDraft(draft),false);assert.equal(captured.intendedEdit,null);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('actual App uses one pair for scene and dock and routes editor/advanced draft callbacks through owned hook',()=>{
 assert.equal(attribute('GenomeScene','intendedEdit'),'intendedEdit');assert.equal(attribute('WorkspaceSequenceDock','intendedEdit'),'intendedEdit');
 for(const component of ['WorkspaceSequenceLens','WorkspaceSequenceDock'])assert.equal(attribute(component,'onEditorDraft'),'editFeedback.acceptDraft');
 const commands=nodes.find(node=>node.type==='CallExpression'&&node.callee.name==='createWorkspaceDraftCommands');
 assert.ok(commands);const property=commands.arguments[0].properties.find(item=>item.key.name==='onEditorDraft');
 assert.equal(app.slice(property.value.start,property.value.end),'editFeedback.acceptDraft');
});

test('actual App initializes reference browsing before evaluating a nonempty intended pair',()=>{
 const position=name=>{
  const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));
  assert.equal(matches.length,1);return matches[0];
 };
 assert.ok(position('browsingOutsideProject').end<position('intendedEdit').start,
  'a real accepted pair reaches the browse guard during render, not after commit');
});

test('actual WorkspaceSequenceDock forwards exact pair to actual SequenceTracks element in both layouts',async()=>{
 const data=body=>'data:text/javascript;base64,'+Buffer.from(body).toString('base64');
 const aliases=new Map([
  ['InlineSequenceEditor.jsx','export default "test-editor";'],
  ['SequenceTracks.jsx','export default "test-tracks";'],
  ['AnchoredSequenceLens.jsx','export default "test-lens";'],
 ].map(([name,body])=>[new URL(`../src/${name}`,import.meta.url).href,data(body)]));
 const module=await import(await actualJsxCompiler({aliases})(new URL('../src/WorkspaceSequenceSurfaces.jsx',import.meta.url)));
 const all=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(all)];
 const pair={descriptor:{operationId:'exact'},draft:{sequence:'ATAA'},context:{verified:true}};
 for(const layout of ['studio','immersive']){
  const tree=module.WorkspaceSequenceDock({layout,intendedEdit:pair,state:{sequence:'AAAA'},range:{start:0,end:1},workspaceId:'work',historyIndex:null,dockOpen:true,editorDockOpen:true,tracksVisible:true,activeStrand:'+',shownView:{center:2,span:4},peers:[]});
  const tracks=all(tree).find(node=>node.type==='test-tracks');assert.ok(tracks);assert.equal(tracks.props.intendedEdit,pair);
 }
});
