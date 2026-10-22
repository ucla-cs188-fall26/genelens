import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useRef,useLayoutEffect,useEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {initialState,applyAction} from '../shared/model.js';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {profileSettingsId} from '../shared/profile-settings.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const {parse}=createRequire(import.meta.url)('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),app=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const statement=id=>{const rows=app.body.body.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id?.name===id));assert.equal(rows.length,1,id);return source.slice(rows[0].start,rows[0].end);};
const committed=app.body.body.filter(node=>node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useLayoutEffect'&&source.slice(node.start,node.end).startsWith('useLayoutEffect(()=>{committedSettingsSourceOwner.current='));assert.equal(committed.length,1);
const actual=['scientificTaskOwner','commandGeneration','isCommandOwnerCurrent','commandSession','settingsSourceOwner','settingsSourceGuard','committedSettingsSourceOwner'].map(statement).join('\n')+'\n'+source.slice(committed[0].start,committed[0].end)+'\n'+['profileCatalogOwner','profileCatalog'].map(statement).join('\n');
const library=await loadJasparVertebrates(),id=profileSettingsId(library.sha256,library.motifs[75].id);

// Source-pinned-by-AST actual App declaration/callback composition. Publisher is
// a controlled passive child; actual Jaspar publisher is tested separately.
// No full App/browser/auth transport/source loading or native focus claim.
async function mounted(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,current;const earlyAttempts=[];
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-owner',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),work={id:'w',owner:'a',state,events:[],revision:0},session={phase:'verified'};
 const env={useMemo,useRef,useLayoutEffect,useProfileSettingsCatalog,createSettingsSourceGuard,declaredSourceVersion,user:{id:'a'},work,state,layout:'studio',historyIndex:null,authIdentity:{current:session},statusIdentity:{current:{userId:'a'}},workRef:{current:work},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},capture:value=>{current=value;}};
 function Publisher({channel,readAdmitted}){useLayoutEffect(()=>{const admitted=readAdmitted(),release=channel.claim({status:'ready',library,rowTargetsReady:false});earlyAttempts.push({admitted,release});return release;},[channel]);useEffect(()=>channel.claim({status:'ready',library,rowTargetsReady:false}),[channel]);return null;}
 env.React=React;env.Publisher=Publisher;
 const View=Function('environment',`return function ActualAppClaims(){with(environment){const {user,work,state,layout,historyIndex}=environment;${actual}\nuseLayoutEffect(()=>capture(profileCatalog));return React.createElement(Publisher,{channel:profileCatalog.channel,readAdmitted:()=>committedSettingsSourceOwner.current===settingsSourceOwner});}};`)(env);
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(View)));await render();assert.ok(current.catalog?.isCurrent());
  const f={env,work,session,earlyAttempts,render,get current(){return current;},resolve:()=>resolveWorkspaceCommand(id,{profileSettingsCatalog:current.catalog},{}),append:(document,event)=>({...document,state:applyAction(document.state,event),revision:document.revision+1,events:[...document.events,event]}),replace:document=>{env.work=document;env.state=document.state;env.workRef.current=document;},unmount:async()=>{await act(async()=>root.unmount());root=null;}};await run(f);
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual App layout admission precedes passive ready publication even when an earlier child-layout claim was denied',()=>mounted(async f=>{
 assert.equal(f.earlyAttempts[0].admitted,false,'controlled child layout runs before actual parent source admission');assert.ok(f.current.catalog.isCurrent(),'first ready passive publication cannot be lost');assert.equal(f.current.catalog.library,library);const current=f.current.catalog;await act(async()=>f.earlyAttempts[0].release());assert.equal(f.current.catalog,current,'denied early release cannot clear admitted ready claim');assert.ok(f.resolve());
}));

test('actual App guard preserves harmless view delivery but synchronously rejects source edit/ABA before render',()=>mounted(async f=>{
 const original=f.current.catalog,oldChannel=f.current.channel,view=f.append(f.work,{id:'view-1',type:'view',payload:{center:40,span:40}});f.replace(view);assert.equal(original.isCurrent(),true);await f.render();assert.equal(f.current.catalog,original);assert.ok(f.resolve());
 const edited=f.append(view,{id:'edit-1',type:'edit',payload:{start:2,end:3,sequence:'T'}}),returned=f.append(edited,{id:'edit-2',type:'edit',payload:{start:2,end:3,sequence:'G'}});assert.equal(returned.state.sequence,f.work.state.sequence);f.replace(returned);assert.equal(original.isCurrent(),false,'source-event ABA cannot revive the old immutable source');assert.equal(f.resolve(),null);await f.render();assert.ok(f.resolve());const latest=f.current.catalog;await act(async()=>oldChannel.claim({status:'failed',library:null}));assert.equal(f.current.catalog,latest);assert.equal(original.isCurrent(),false);
}));

test('actual App account/session ABA, workspace and history owners retire previous catalog claims',()=>mounted(async f=>{
 const original=f.current.catalog;f.env.authIdentity.current={phase:'verified'};assert.equal(original.isCurrent(),false);await f.render();assert.ok(f.resolve());f.env.authIdentity.current=f.session;await f.render();assert.ok(f.resolve());assert.equal(original.isCurrent(),false);
 const sessionClaim=f.current.catalog;f.env.user={id:'b'};f.env.statusIdentity.current={userId:'b'};assert.equal(sessionClaim.isCurrent(),false);await f.render();assert.ok(f.resolve());
 const actorClaim=f.current.catalog;f.replace({...f.env.work,id:'w2'});assert.equal(actorClaim.isCurrent(),false);await f.render();assert.ok(f.resolve());const workspaceClaim=f.current.catalog;f.env.historyIndex=3;f.env.committedDraftAcceptance.current.historyIndex=3;assert.equal(workspaceClaim.isCurrent(),false);await f.render();assert.ok(f.resolve());
}));

test('actual App layout ABA and document-load generation cannot borrow a retired publication; unmount retires',()=>mounted(async f=>{
 const original=f.current.catalog,oldChannel=f.current.channel;f.env.layout='immersive';await f.render();assert.ok(f.resolve());assert.equal(original.isCurrent(),false);f.env.layout='studio';await f.render();assert.ok(f.resolve());assert.equal(original.isCurrent(),false);const latest=f.current.catalog;await act(async()=>oldChannel.claim({status:'failed',library:null}));assert.equal(f.current.catalog,latest);
 f.env.loadGeneration.current++;assert.equal(latest.isCurrent(),false);await f.render();assert.ok(f.resolve());const last=f.current.catalog;await f.unmount();assert.equal(last.isCurrent(),false);
}));
