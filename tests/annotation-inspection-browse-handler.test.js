import {retireDocumentOpenRead} from '../src/document-open-read.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {captureWorkingTarget} from '../shared/working-target.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const navigation=await readFile(new URL('../src/workspace-navigation.js',import.meta.url),'utf8');
const navExtract=(start,end)=>navigation.slice(navigation.indexOf(start),navigation.indexOf(end,navigation.indexOf(start)));
const navigationLifecycle=navExtract('const dispatchByController=','// Only original controller').replace(/^export /gm,'');
assert.ok(navigationLifecycle.includes('function retirePreparedNavigation'));
const bodies=navigationLifecycle+navExtract('  function previewNavigation(','  async function loadRegion(')+extract('  async function browseInspectedReference(){','  function openLens(')+navExtract('  async function navigate(','  async function organismChange(');
const names=['historyIndex','statusIdentity','readCommittedDraftAcceptance','annotationInspection','state','work','workRef','user','selected','range','workingTargets','setMatches','setSearch','loadGeneration','navigationPreviewRef','setNavigationPreview','viewRef','setView','setStream','setSelected','setHover','setLensOpen','setRange','viewDirty','setLocalBrowse','setBusy','viewTimer','gestureSamples','action','applyAction','browsingState','fail'];
const compile=new Function('captureWorkingTarget','retireDocumentOpenRead','documentOpenRead',...names,bodies+';return browseInspectedReference;');
const make=(...args)=>{const env=Object.fromEntries(names.map((name,index)=>[name,args[index]]));env.statusIdentity={current:{userId:env.user.id,workspaceId:env.work.id}};env.readCommittedDraftAcceptance=()=>({historyIndex:env.historyIndex});return compile(captureWorkingTarget,retireDocumentOpenRead,{current:null},...names.map(name=>env[name]));};
test('actual inspector browse/navigation handlers preserve newer ordinary selection or dismissal while awaiting durable browse',async()=>{
 for(const replacement of [{id:'ordinary',kind:'Gene'},null]){
  const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'construct',start:100,sequence:'ACGT',source:'SIMULATED'}}),work={id:'work',owner:'u',state,events:[],revision:0};
  let selection={id:'saved',kind:'Annotation'},release;const writes=[],errors=[];
  const setSelected=createSelectionIntent().wrap(value=>{selection=value;writes.push(value);});
  const env={historyIndex:null,annotationInspection:{status:'active',referenceTarget:{assembly:'hg19',contig:'chr11',start:500,end:520}},state,work,workRef:{current:work},user:{id:'u'},selected:selection,range:{start:0,end:1},workingTargets:{current:new Map()},loadGeneration:{current:4},navigationPreviewRef:{current:null},viewRef:{current:state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},setSelected,applyAction,browsingState,fail:message=>errors.push(message)};
  for(const name of ['setMatches','setSearch','setNavigationPreview','setView','setStream','setHover','setLensOpen','setRange','setLocalBrowse','setBusy'])env[name]=()=>{};
  env.action=(type,payload)=>new Promise(resolve=>{release=()=>{env.workRef.current={...work,state:applyAction(state,{type,payload})};resolve();};});
  const pending=make(...names.map(name=>env[name]))();assert.equal(typeof release,'function');assert.equal(writes.length,0,'Preview must not clear inspected selection');
  setSelected(replacement);release();await pending;
  assert.equal(selection,replacement);assert.equal(writes.length,1,'No post-await selection restoration or Search result replacement');assert.deepEqual(errors,[]);
 }
});
test('actual inspector browse failure or superseded owner generation cannot restore captured selection',async()=>{
 for(const mode of ['failure','owner-switch']){
  const state=initialState(),work={id:'work',owner:'u',state,events:[],revision:0};let selection={id:'old'},release,reject;
  const env={historyIndex:null,annotationInspection:{status:'active',referenceTarget:{assembly:'hg19',contig:'chr11',start:500,end:520}},state,work,workRef:{current:work},user:{id:'u'},selected:selection,range:{start:0,end:0},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewRef:{current:state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},applyAction,browsingState,fail:()=>{}};
  for(const name of ['setMatches','setSearch','setNavigationPreview','setView','setStream','setHover','setLensOpen','setRange','setLocalBrowse','setBusy'])env[name]=()=>{};
  env.setSelected=value=>{selection=value;};env.action=()=>new Promise((yes,no)=>{release=yes;reject=no;});
  const pending=make(...names.map(name=>env[name]))();selection=null;
  if(mode==='failure')reject(Error('Offline'));else{env.workRef.current={...work,id:'other'};env.loadGeneration.current++;release();}
  await pending;assert.equal(selection,null);
 }
});
