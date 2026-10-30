import {retireDocumentOpenRead} from '../src/document-open-read.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const navigation=await readFile(new URL('../src/workspace-navigation.js',import.meta.url),'utf8');
const navigationLifecycle=navigation.slice(navigation.indexOf('const dispatchByController='),navigation.indexOf('// Only original controller')).replace(/^export /gm,'');
assert.ok(navigationLifecycle.includes('function retirePreparedNavigation'));
const body=navigationLifecycle+source.slice(source.indexOf('  function showInspectedProject(){'),source.indexOf('  async function browseInspectedReference(){'))+navigation.slice(navigation.indexOf('  function frameWorkingDNA('),navigation.indexOf('  function frameOpenedDNA()'));
const names=['historyIndex','readCommittedDraftAcceptance','annotationInspection','loadGeneration','viewTimer','gestureSamples','navigationPreviewRef','setNavigationPreview','setBusy','setLocalBrowse','work','workRef','statusIdentity','user','state','restoreWorkingTarget','setStream','setLensOpen','viewRef','viewDirty','setView','action','fail'];
const make=new Function('retireDocumentOpenRead','documentOpenRead',...names,body+';return showInspectedProject;').bind(null,retireDocumentOpenRead,{current:null});
test('actual App annotation local-frame handler uses canonical construct view, supersedes pending B and never changes DNA',()=>{
 const calls=[],work={id:'work',state:{genome:'hg38',chrom:'chrA',start:900000,sequence:'ACGT',view:{center:900002,span:36}}},before=structuredClone(work);
 const loadGeneration={current:4},viewRef={current:{center:50,span:24}},viewDirty={current:false},navigationPreviewRef={current:{state:{chrom:'short-B'}}},gestureSamples={current:[{center:50}]};
 const annotationInspection={status:'active',localTarget:{start:1,end:3,absoluteStart:900001,absoluteEnd:900003}};
 const env={historyIndex:null,readCommittedDraftAcceptance:()=>({historyIndex:null}),annotationInspection,loadGeneration,viewTimer:{current:null},gestureSamples,navigationPreviewRef,work,workRef:{current:work},statusIdentity:{current:{userId:'u'}},user:{id:'u'},state:{browsingReference:true},restoreWorkingTarget:()=>{throw Error('Annotation frame must retain inspected selection');},viewRef,viewDirty};
 for(const name of ['setNavigationPreview','setBusy','setLocalBrowse','setStream','setLensOpen','setView'])env[name]=value=>calls.push([name,value]);
 env.action=(type,payload)=>{calls.push(['action',type,payload]);return Promise.resolve();};env.fail=message=>{throw Error(message);};
 const handler=make(...names.map(name=>env[name])),oldGeneration=loadGeneration.current;
 handler();assert.equal(viewRef.current.center,900002,'Must not clamp against short previously browsed chromosome B');assert.equal(loadGeneration.current,oldGeneration+1);
 assert.equal(navigationPreviewRef.current,null);assert.deepEqual(calls.find(call=>call[0]==='setLocalBrowse')[1],{workspaceId:'work',location:null});
 // The same generation comparison used by pending navigation completion now
 // rejects B; this test invokes the real handoff body, not a copied helper.
 let lateBApplied=false;if(oldGeneration===loadGeneration.current)lateBApplied=true;assert.equal(lateBApplied,false);
 assert.deepEqual(work,before);assert.equal(calls.filter(call=>call[0]==='action').length,1);assert.equal(calls.find(call=>call[0]==='action')[1],'view');
 assert.equal(calls.some(call=>call[0]==='setRange'),false,'Framing disjoint context is not a contiguous DNA selection');
});
test('actual App annotation local-frame handler cannot navigate live workspace from historical inspection',()=>{
 const env={historyIndex:3,annotationInspection:{status:'active',localTarget:{start:0,end:1}}};
 for(const name of names)if(!(name in env))env[name]=()=>{throw Error('Historical handler must not touch live state');};
 make(...names.map(name=>env[name]))();
});
