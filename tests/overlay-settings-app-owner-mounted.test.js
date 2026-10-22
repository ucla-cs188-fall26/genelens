import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useRef,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {initialState,applyAction,replay} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {searchWorkspaceCommands,resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {createImportContext,partitionImportedRecords} from '../shared/import-source-context.js';
import {parseImport} from '../shared/import-format.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');
const sources=['one','two'].map((value,index)=>({id:'SIMULATED-source-'+value,label:'SIMULATED identical signal',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider-row',sourceTrack:'SIMULATED-shared-provider',hubUrl:`https://${value}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,sourceVersion:'SIMULATED-version-1',features:[]}));

// Select actual App hooks/callbacks. Missing integration is an explicit source
// capability assertion, NOT evidence that any later lifecycle case was reached.
async function mounted(run){
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),app=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(n=>n.type==='ExportDefaultDeclaration').declaration;
 const statement=id=>{const rows=app.body.body.filter(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id?.name===id));assert.equal(rows.length,1,'actual App declaration: '+id);return source.slice(rows[0].start,rows[0].end);};
 assert.equal(app.body.body.filter(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>d.id?.name==='overlaySettings')).length,1,'actual App must own overlay metadata before lifetime behavior can be tested');
 const {useOverlaySettingsCatalog}=await import('../src/use-overlay-settings-catalog.js');
 const committed=app.body.body.filter(n=>n.type==='ExpressionStatement'&&n.expression?.callee?.name==='useLayoutEffect'&&source.slice(n.start,n.end).startsWith('useLayoutEffect(()=>{committedSettingsSourceOwner.current='));assert.equal(committed.length,1);
 const actual=['inspectionDocument','state','scientificTaskOwner','commandGeneration','isCommandOwnerCurrent','commandSession','settingsSourceOwner','settingsSourceGuard','committedSettingsSourceOwner'].map(statement).join('\n')+'\n'+source.slice(committed[0].start,committed[0].end)+'\n'+['overlaySettingsOwner','overlaySettings'].map(statement).join('\n');
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,current;
 const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'SIMULATED-owner',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),session={phase:'verified'},early=[];
 const append=(work,event)=>{event={...event,revision:work.revision+1};return {...work,state:applyAction(work.state,event),revision:event.revision,events:[...work.events,event]};};
 const work=sources.reduce((work,track,index)=>append(work,{id:'track-'+index,type:'track',payload:track}),{id:'SIMULATED-overlay-document',initial,state:initial,revision:0,events:[]});
 const env={React,useMemo,useRef,useLayoutEffect,useOverlaySettingsCatalog,createSettingsSourceGuard,declaredSourceVersion,initialState,replay,browsingState,user:{id:'a'},work,layout:'studio',historyIndex:null,navigationPreview:null,localBrowse:null,authIdentity:{current:session},statusIdentity:{current:{userId:'a'}},workRef:{current:work},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},capture:value=>{current=value;}};
 function Probe({catalog}){useLayoutEffect(()=>{early.push(catalog?.isCurrent()??false);},[catalog]);return null;}env.Probe=Probe;
 const View=Function('environment',`return function ActualAppOverlay(){with(environment){const {user,work,layout,historyIndex,navigationPreview,localBrowse}=environment;${actual}\nuseLayoutEffect(()=>capture({catalog:overlaySettings.catalog,state,inspectionDocument}));return React.createElement(Probe,{catalog:overlaySettings.catalog});}}`)(env);
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(View)));await render();assert.ok(current.catalog?.isCurrent());
  const f={env,work,session,early,append,render,get current(){return current;},replace:value=>{env.work=value;env.workRef.current=value;},row:key=>current.catalog.rows.find(row=>row.key===key),resolve:id=>resolveWorkspaceCommand(id,{overlaySettingsCatalog:current.catalog},{'settings.layers.overlay':()=>{throw Error('No route invocation in metadata fixture');}}),unmount:async()=>{await act(async()=>root.unmount());root=null;}};await run(f);
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('actual App admits one canonical metadata claim after commit; category and equal-name sources stay distinct',()=>mounted(async f=>{
 assert.equal(f.early[0],false,'child layout cannot borrow uncommitted source authority');const catalog=f.current.catalog;
 assert.equal(catalog.rows.length,7);assert.ok(f.row('genes').role.includes('category'));assert.notEqual(f.row(sources[0].id).id,f.row(sources[1].id).id);
 const rows=searchWorkspaceCommands('SIMULATED identical signal',{overlaySettingsCatalog:catalog},{'settings.layers.overlay':()=>{}});assert.equal(rows.length,2);assert.ok(rows.every(row=>row.enabled));
 await f.render();assert.equal(f.current.catalog,catalog,'unchanged presentation render does not replace authority');
}));
test('actual harmless view/selection deliveries preserve current overlay claim',()=>mounted(async f=>{
 const original=f.current.catalog;let work=f.append(f.work,{id:'view',type:'view',payload:{center:40,span:40}});f.replace(work);assert.equal(original.isCurrent(),true);await f.render();assert.equal(f.current.catalog,original);
 work=f.append(work,{id:'selection',type:'selection',payload:{start:2,end:4}});f.replace(work);assert.equal(original.isCurrent(),true);await f.render();assert.equal(f.current.catalog,original);
}));
test('actual track replacement/removal and batched source ABA retire before render, even when final role returns',()=>mounted(async f=>{
 const original=f.current.catalog,oldRead=original.readTarget,id=f.row(sources[1].id).id,changed={...sources[1],sourceVersion:'SIMULATED-version-2',sourceSample:'SIMULATED-other'};
 let work=f.append(f.work,{id:'replace',type:'track',payload:changed});f.replace(work);assert.equal(original.isCurrent(),false);assert.equal(oldRead(id),null);
 work=f.append(work,{id:'return',type:'track',payload:sources[1]});f.replace(work);assert.equal(original.isCurrent(),false);await f.render();assert.ok(f.current.catalog.isCurrent());assert.ok(f.resolve(id));assert.equal(oldRead(id),null);
 const fresh=f.current.catalog;work=f.append(work,{id:'remove',type:'removeTrack',payload:{id:sources[1].id}});f.replace(work);assert.equal(fresh.isCurrent(),false);await f.render();assert.equal(f.resolve(id),null);
}));
test('actual overlay bit ABA and incomplete event prefixes cannot revive retained target',()=>mounted(async f=>{
 const original=f.current.catalog,id=f.row('genes').id;let work=f.append(f.work,{id:'off',type:'overlay',payload:{key:'genes',enabled:false}});f.replace(work);assert.equal(original.isCurrent(),false);
 work=f.append(work,{id:'on',type:'overlay',payload:{key:'genes',enabled:true}});f.replace(work);assert.equal(original.isCurrent(),false);await f.render();assert.ok(f.current.catalog.readTarget(id));assert.equal(original.readTarget(id),null);
 const fresh=f.current.catalog;f.replace({...work,events:[]});assert.equal(fresh.isCurrent(),false,'no truncated-prefix certification');
}));
test('actual auth/workspace/history/layout/load ABA and unmount retire old catalogs',()=>mounted(async f=>{
 let old=f.current.catalog;f.env.authIdentity.current={phase:'verified'};assert.equal(old.isCurrent(),false);await f.render();f.env.authIdentity.current=f.session;await f.render();assert.equal(old.isCurrent(),false);
 old=f.current.catalog;f.env.user={id:'b'};f.env.statusIdentity.current={userId:'b'};assert.equal(old.isCurrent(),false);await f.render();
 old=f.current.catalog;f.replace({...f.env.work,id:'SIMULATED-other-document'});assert.equal(old.isCurrent(),false);await f.render();
 old=f.current.catalog;f.env.historyIndex=1;f.env.committedDraftAcceptance.current.historyIndex=1;assert.equal(old.isCurrent(),false);await f.render();f.env.historyIndex=null;f.env.committedDraftAcceptance.current.historyIndex=null;await f.render();assert.equal(old.isCurrent(),false);
 old=f.current.catalog;f.env.layout='immersive';await f.render();f.env.layout='studio';await f.render();assert.equal(old.isCurrent(),false);
 old=f.current.catalog;f.env.loadGeneration.current++;assert.equal(old.isCurrent(),false);await f.render();old=f.current.catalog;await f.unmount();assert.equal(old.isCurrent(),false);
}));
test('actual historical and outside-working browsing states never substitute head/fetched overlay sources',()=>mounted(async f=>{
 f.env.historyIndex=1;f.env.committedDraftAcceptance.current.historyIndex=1;await f.render();assert.ok(f.row(sources[0].id));assert.equal(f.row(sources[1].id),undefined,'historical prefix only contains first source');
 f.env.historyIndex=null;f.env.committedDraftAcceptance.current.historyIndex=null;f.env.localBrowse={workspaceId:f.work.id,location:{genome:'hg38',chrom:'chr2',start:100,end:200}};await f.render();assert.equal(f.current.state.browsingReference,true);assert.deepEqual(f.current.state.tracks,[]);assert.equal(f.current.catalog.rows.filter(row=>row.key.startsWith('SIMULATED-source')).length,2,'canonical inspectionDocument preserves saved source controls');
}));
test('actual import producer origin/unresolved metadata, legacy and category+source collision stay honest',()=>mounted(async f=>{
 const text='chr1\t2\t8\tSIMULATED-interval',context=await createImportContext({workspaceId:'SIMULATED-original-import-origin',revision:0,assembly:null,contigs:null,format:'bed',name:'SIMULATED imported',text}),parsed=parseImport(text,{format:context.format,assembly:context.assembly,allowUnresolved:context.coordinatePolicy==='unresolved'}),track=partitionImportedRecords(parsed,context,'SIMULATED-dataset')[0];
 let work=f.append(f.work,{id:'import',type:'track',payload:track});work=f.append(work,{id:'legacy',type:'track',payload:{id:'SIMULATED-legacy',label:'Legacy unknown source',kind:'custom',features:[]}});work=f.append(work,{id:'collision',type:'track',payload:{...sources[0],id:'genes'}});f.replace(work);await f.render();
 assert.equal(f.row(track.id).role[0],'import');assert.ok(JSON.stringify(f.row(track.id).role).includes('SIMULATED-original-import-origin'));assert.match(f.row(track.id).label,/unresolved|unknown|unavailable/i);assert.equal(f.row('SIMULATED-legacy').role[0],'legacy');assert.match(f.row('SIMULATED-legacy').label,/legacy|unavailable/i);assert.equal(f.row('genes').role[0],'category+source');
 const old=f.current.catalog;f.replace({...work,state:{...work.state,tracks:[...work.state.tracks,work.state.tracks.find(t=>t.id===sources[1].id)]}});assert.equal(old.isCurrent(),false);await f.render();assert.match(f.row(sources[1].id).unavailableReason,/ambiguous|multiple/i);
}));
