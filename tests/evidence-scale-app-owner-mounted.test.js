import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useRef,useState,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {initialState,applyAction,replay} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {useWorkspaceEvidenceScaleSettings} from '../src/use-workspace-evidence-scale-settings.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');

// Actual App declaration/function extraction, controlled host only. This does
// not establish native focus, event delivery, or provider retrieval behavior.
async function mounted(run){
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const app=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(n=>n.type==='ExportDefaultDeclaration').declaration;
 const statement=id=>{const found=app.body.body.filter(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id?.name===id));assert.equal(found.length,1,'actual App declaration '+id);return source.slice(found[0].start,found[0].end);};
 const fn=id=>{const found=app.body.body.filter(n=>n.type==='FunctionDeclaration'&&n.id.name===id);assert.equal(found.length,1);return source.slice(found[0].start,found[0].end);};
 const commit=app.body.body.find(n=>n.type==='ExpressionStatement'&&source.slice(n.start,n.end).startsWith('useLayoutEffect(()=>{committedSettingsSourceOwner.current='));assert.ok(commit);
 const code=['inspectionDocument','state','scientificTaskOwner','commandGeneration','isCommandOwnerCurrent','commandSession','settingsSourceOwner','settingsSourceGuard','committedSettingsSourceOwner','settingsDestinationLatest'].map(statement).join('\n')+'\n'+source.slice(commit.start,commit.end)+'\n'+statement('evidenceScaleSettings')+'\n'+fn('openSettingsDestination');
 assert.match(source,/scaleSettingsCatalog=\{evidenceScaleSettings.catalog\}/,'same catalog reaches actual Sidebar');
 assert.match(source,/context:\{evidenceScaleSettingsCatalog:evidenceScaleSettings.catalog/,'same catalog reaches command context');
 const handler=app.body.body.find(n=>n.type==='ExpressionStatement'&&source.slice(n.start,n.end).startsWith('commandHandlers[EVIDENCE_SCALE_SETTINGS_HANDLER]='));assert.ok(handler);assert.match(source.slice(handler.start,handler.end),/currentEvidenceScaleTarget\(metadata.command.id,metadata.context.evidenceScaleSettingsCatalog\)/);
 const track={id:'SIMULATED-fetched',label:'SIMULATED fetched signal',kind:'signal',type:'bigWig',source:'UCSC',assembly:'hg38',sourceTrack:'SIMULATED-provider',sourceVersion:'SIMULATED-1',units:'SIMULATED counts',features:[]};
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT'.repeat(20),source:'SIMULATED',tracks:[]}});
 const work={id:'SIMULATED-scale-App',initial,state:initial,revision:0,events:[]},session={phase:'verified'},reference={token:{},isCurrent:()=>true};let root,current;
 const env={React,useMemo,useRef,useState,useLayoutEffect,useWorkspaceEvidenceScaleSettings,createSettingsSourceGuard,declaredSourceVersion,initialState,replay,browsingState,user:{id:'actor'},work,layout:'studio',historyIndex:null,navigationPreview:null,localBrowse:null,viewerProject:false,referenceIntent:reference,trackData:{tracks:[track]},authIdentity:{current:session},statusIdentity:{current:{userId:'actor'}},workRef:{current:work},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},setContextMenu(){},setAutomationOpen(){},setMenuOpen(value){env.menuOpen=value;},setModal(){},capture:value=>{current=value;}};
 const View=Function('environment',`return function ActualAppScale(){with(environment){const {user,work,layout,historyIndex,navigationPreview,localBrowse,viewerProject,referenceIntent,trackData}=environment;${code}\nuseLayoutEffect(()=>capture({catalog:evidenceScaleSettings.catalog,request:settingsDestinationRequest,openSettingsDestination}));return null;}}`)(env);
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();
  await run({env,track,work,render,get current(){return current;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual App scale claim uses fetched membership and actual request owns collection arrival',()=>mounted(async f=>{
 const catalog=f.current.catalog;assert.equal(catalog.isCurrent(),true);assert.equal(f.work.state.tracks.length,0);assert.equal(catalog.rows.length,4);
 const target=catalog.rows.find(row=>row.control==='minimum');
 await act(async()=>f.current.openSettingsDestination(target.id,'collection',()=>!!currentEvidenceScaleTarget(target.id,catalog)));
 assert.equal(f.env.menuOpen,true);assert.equal(f.current.request.id,target.id);assert.equal(f.current.request.isCurrent(),true);assert.equal(f.work.revision,0);
 f.env.referenceIntent={token:{},isCurrent:()=>true};await f.render();assert.equal(catalog.isCurrent(),false);assert.equal(f.current.request.isCurrent(),false);
}));

test('actual App scale requests reject source event ABA, history, actor and unmount retirement',()=>mounted(async f=>{
 let catalog=f.current.catalog;const row=catalog.rows[0];await act(async()=>f.current.openSettingsDestination(row.id,'collection',()=>!!currentEvidenceScaleTarget(row.id,catalog)));const request=f.current.request;
 const first={id:'source-A',type:'track',revision:1,payload:f.track},second={id:'source-B',type:'track',revision:2,payload:{...f.track,sourceVersion:'SIMULATED-2'}};
 const third={id:'source-A-return',type:'track',revision:3,payload:f.track},state=applyAction(applyAction(applyAction(f.work.state,first),second),third);f.env.workRef.current={...f.work,state,revision:3,events:[first,second,third]};assert.equal(request.isCurrent(),false);assert.equal(catalog.isCurrent(),false);
 f.env.workRef.current=f.work;f.env.historyIndex=0;f.env.committedDraftAcceptance.current.historyIndex=0;await f.render();assert.equal(catalog.isCurrent(),false);
 catalog=f.current.catalog;f.env.authIdentity.current={phase:'verified'};assert.equal(catalog.isCurrent(),false);await f.render();catalog=f.current.catalog;await f.unmount();assert.equal(catalog.isCurrent(),false);
}));
