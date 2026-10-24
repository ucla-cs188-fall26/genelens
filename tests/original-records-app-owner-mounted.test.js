import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useRef,useState,useInsertionEffect,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {initialState,applyAction} from '../shared/model.js';
import {useOriginalRecordsScope} from '../src/use-original-records-scope.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');

// Optional source-path override lets an isolated test read a root-owned frozen
// App before cherry-pick. No transformed App source or manufactured junction.
async function mounted(run){
 const source=await readFile(process.env.BIOLENS_TEST_APP_SOURCE||new URL('../src/App.jsx',import.meta.url),'utf8'),tree=parse(source,{sourceType:'module',plugins:['jsx']}).program;
 const app=tree.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
 assert.ok(tree.body.some(node=>node.type==='ImportDeclaration'&&node.source.value==='./use-original-records-scope.js'&&node.specifiers.some(item=>item.local.name==='useOriginalRecordsScope')),'actual hook import');
 const names=node=>!node?[]:node.type==='Identifier'?[node.name]:node.type==='ArrayPattern'?node.elements.flatMap(names):node.type==='ObjectPattern'?node.properties.flatMap(prop=>names(prop.value)):[];
 const declaration=name=>{const matches=app.body.body.filter(node=>node.type==='VariableDeclaration').flatMap(node=>node.declarations.filter(item=>names(item.id).includes(name)));assert.equal(matches.length,1,'actual App declarator '+name);return 'const '+source.slice(matches[0].start,matches[0].end)+';';};
 const effects=app.body.body.filter(node=>node.type==='ExpressionStatement'&&node.expression.type==='CallExpression'&&node.expression.callee.name==='useInsertionEffect'&&source.slice(node.start,node.end).includes('committedOriginalSelection.current='));assert.equal(effects.length,1,'actual committed selection effect');
 const find=(node,predicate,result=[])=>{if(!node||typeof node!=='object')return result;if(predicate(node))result.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&key!=='tokens'){if(Array.isArray(value))value.forEach(child=>find(child,predicate,result));else if(value&&typeof value==='object')find(value,predicate,result);}return result;};
 const inspector=find(app,node=>node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceInspector');assert.equal(inspector.length,1);const attribute=inspector[0].attributes.find(node=>node.name?.name==='originalRecordsScope');assert.ok(attribute?.value?.expression,'actual Inspector scope prop');
 const actual=['selected','range','editSequence','interactionMode','numericPinBoundary','selectionIntent','setSelected','workspaceRoot','surfaceSession','surfaceGeneration','surfaceActor','surfaceWorkspace','originalsOwner','committedOriginalSelection'].map(declaration).join('\n')+'\n'+source.slice(effects[0].start,effects[0].end)+'\n'+declaration('originalRecordsScope');
 const track={id:'source',source:'SIMULATED',sourceVersion:'v1',type:'bigWig',features:[]},state=applyAction(initialState(),{type:'track',payload:track}),work={id:'work',initial:state,state,revision:0,events:[]},session={phase:'verified',userId:'actor'};
 let current,root;const env={React,useState,useMemo,useRef,useInsertionEffect,useLayoutEffect,createSelectionIntent,useOriginalRecordsScope,user:{id:'actor'},work,historyIndex:null,authIdentity:{current:session},statusIdentity:{current:{userId:'actor'}},workRef:{current:work},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},capture:value=>{current=value;}};
 const View=Function('env',`return function ActualAppOriginals(){with(env){const {work,user,historyIndex}=env;${actual}\nuseLayoutEffect(()=>capture({scope:originalRecordsScope,inspectorScope:${source.slice(attribute.value.expression.start,attribute.value.expression.end)},selected,setSelected,setRange,selectionIntent}));return null;}}`)(env);
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const records=Array.from({length:201},(_,id)=>({id:String(id),source:null})),selected={id:'foreign-recorded-summary',details:{aggregation:{originalFeatures:records}}};
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=()=>act(async()=>root.render(React.createElement(View)));await render();await act(async()=>current.setSelected(selected));
  const append=(type,payload)=>{const live=env.workRef.current,event={id:'event-'+(live.revision+1),type,payload};env.workRef.current={...live,state:applyAction(live.state,event),events:[...live.events,event],revision:live.revision+1};return env.workRef.current;};
  await run({env,records,selected,track,render,append,get current(){return current;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual App prop uses same scope and neutral view/scale ACK preserves original selection owner',()=>mounted(async f=>{
 const old=f.current.scope;assert.ok(old===f.current.inspectorScope,'literal Inspector scope identity');assert.equal(old.isCurrent(f.selected,f.records),true);f.append('view',{center:12});f.append('track',{...f.track,scaleLock:[-4,8],features:[{id:'materialized'}]});assert.equal(old.isCurrent(f.selected,f.records),true);f.env.work=f.env.workRef.current;await f.render();assert.ok(f.current.scope.owner===old.owner,'neutral ACK owner identity');assert.equal(f.current.scope.isCurrent(f.selected,f.records),true);
}));
test('actual wrapped App setter invalidates selection ABA before commit; old scope never revives',()=>mounted(async f=>{
 const old=f.current.scope;await act(async()=>{f.current.setSelected({id:'other'});f.current.setSelected(f.selected);assert.equal(old.isCurrent(f.selected,f.records),false);});assert.equal(old.isCurrent(f.selected,f.records),false);await f.render();assert.notEqual(f.current.scope.owner,old.owner);assert.equal(f.current.scope.isCurrent(f.selected,f.records),true);
}));
test('actual App session/load/work/history guards revoke captured scopes before React render',()=>mounted(async f=>{
 const old=f.current.scope,session=f.env.authIdentity.current;f.env.authIdentity.current={phase:'verified',userId:'actor'};assert.equal(old.isCurrent(f.selected,f.records),false);await f.render();assert.equal(old.isCurrent(f.selected,f.records),false);let scope=f.current.scope;assert.equal(scope.isCurrent(f.selected,f.records),true);
 f.env.loadGeneration.current++;assert.equal(scope.isCurrent(f.selected,f.records),false);await f.render();scope=f.current.scope;f.env.workRef.current={...f.env.work,id:'foreign'};assert.equal(scope.isCurrent(f.selected,f.records),false);f.env.workRef.current=f.env.work;f.env.committedDraftAcceptance.current.historyIndex=0;assert.equal(scope.isCurrent(f.selected,f.records),false);f.env.historyIndex=0;await f.render();assert.equal(scope.isCurrent(f.selected,f.records),false);scope=f.current.scope;assert.equal(scope.isCurrent(f.selected,f.records),true);await f.unmount();assert.equal(scope.isCurrent(f.selected,f.records),false);assert.notEqual(f.env.authIdentity.current,session);
}));
test('actual App scope detects uncommitted canonical source ABA independently of selected provenance',()=>mounted(async f=>{
 const old=f.current.scope;f.append('track',{...f.track,sourceVersion:'v2'});f.append('track',f.track);assert.equal(old.isCurrent(f.selected,f.records),false);f.env.work=f.env.workRef.current;await f.render();assert.notEqual(f.current.scope.owner,old.owner);assert.equal(f.current.scope.isCurrent(f.selected,f.records),true);
}));
