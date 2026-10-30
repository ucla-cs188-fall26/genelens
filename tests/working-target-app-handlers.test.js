import {declaredSourceVersion} from '../shared/local-layer-state.js';
import test from 'node:test';
import {retireDocumentOpenRead} from '../src/document-open-read.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction,mapSelectionAfterEdit} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {captureWorkingTarget,advanceWorkingTarget,resolveWorkingTarget} from '../shared/working-target.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const transport=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8');
const navigation=await readFile(new URL('../src/workspace-navigation.js',import.meta.url),'utf8');
const science=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8');
const listSource=await readFile(new URL('../src/workspace-list-controller.js',import.meta.url),'utf8');
const navExtract=(start,end)=>navigation.slice(navigation.indexOf(start),navigation.indexOf(end,navigation.indexOf(start)));
// Preserve actual ordinary-navigation cancellation in the extracted fixture,
// including its private original map rather than substituting a no-op guard.
const navigationLifecycle=navExtract('const dispatchByController=','// Only original controller').replace(/^export /gm,'');
assert.ok(navigationLifecycle.includes('function retirePreparedNavigation'));
const bodies=navigationLifecycle+transport.slice(transport.indexOf('  function accept(w) {'),transport.indexOf('  function action('))+listSource.slice(listSource.indexOf('  async function fetchWorkspaceList('),listSource.indexOf('  async function refreshList()'))+navExtract('  function previewNavigation(','  async function loadRegion(')+science.slice(science.indexOf('  async function focusAnalysisResult('),science.indexOf('  const inspectionSession='))+navExtract('  function frameWorkingDNA(','  function frameOpenedDNA()');
function fixture(chosenRange={start:2,end:4}){
 const initial=initialState(),load={id:'load',type:'load',revision:1,userId:'u',payload:{genome:'hg38',chrom:'chrA',start:1000,sequence:'ACGTACGTACGT',source:'UCSC'}};
 let work={id:'work',owner:'u',initial,state:applyAction(initial,load),events:[load],revision:1},range={...chosenRange},selected={kind:'Selection',start:1000+range.start,end:1000+range.end},notice;const actions=[];
 // This legacy extracted navigation fixture uses the optional no-auth factory contract; exact auth lifetimes are covered by the real factory tests.
 const env={authIdentity:undefined,declaredSourceVersion,retireDocumentOpenRead,documentOpenRead:{current:null},work,user:{id:'u'},state:work.state,range,selected,historyIndex:null,draftPending:false,workingTargets:{current:new Map()},workRef:{current:work},committedDraftAcceptance:{current:{historyIndex:null}},statusIdentity:{current:{workspaceId:'work',userId:'u'}},loadGeneration:{current:1},navigationPreviewRef:{current:null},viewRef:{current:work.state.view},viewDirty:{current:false},gestureSamples:{current:[]},viewTimer:{current:null},recoveryJournal:{acknowledgeResolutions:()=>false},viewAcknowledged:()=>false,applyAction,mapSelectionAfterEdit,browsingState,captureWorkingTarget,advanceWorkingTarget,resolveWorkingTarget,resolveResultNavigation:()=>({kind:'local-frame',view:{center:1006,span:36}})};
 // Original target-mapping fixtures model ordinary accepted ACKs, with no native
 // source producer. The real producer/transport composition has its own tests.
 env.publicationOwner=undefined;
 for(const name of ['setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setLensOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setRecoveryCount','setMenuOpen','invalidateModalOwner'])env[name]=()=>{};
 env.setRange=value=>{range=typeof value==='function'?value(range):value;};env.setSelected=value=>{selected=typeof value==='function'?value(selected):value;};env.setNotice=value=>{notice=value;};env.fail=message=>{throw Error(message);};env.action=(...args)=>{actions.push(args);return Promise.resolve();};env.setBusy=()=>{};
 env.readCommittedDraftAcceptance=()=>env.committedDraftAcceptance.current;env.readCommittedHistory=()=>env.committedDraftAcceptance.current.historyIndex;const keys=Object.keys(env),handlers=new Function(...keys,bodies+';return {accept,previewNavigation,finishNavigation,restoreWorkingTarget,focusAnalysisResult};')(...keys.map(key=>env[key]));
 function append(type,payload,userId='remote'){const previous=work,entry={id:'event'+(work.revision+1),type,payload,userId,revision:work.revision+1};work={...work,state:applyAction(work.state,entry),events:[...work.events,entry],revision:entry.revision};handlers.accept(work);return {previous,next:work};}
 return {env,handlers,append,actions,get range(){return range;},get selected(){return selected;},get work(){return work;},get notice(){return notice;},setRange:value=>{range=value;}};
}
test('actual App capture→accepted remote edit→return navigation restores mapped target not stale cached range',()=>{
 const f=fixture(),h=f.handlers;h.previewNavigation(1,{genome:'hg38',chrom:'chrB',start:0,end:100},'browse');f.append('browse',{genome:'hg38',chrom:'chrB',start:0,end:100},'u');
 f.append('edit',{start:0,end:0,sequence:'AAA'});assert.deepEqual(f.range,{start:5,end:7});
 f.append('browse',{genome:'hg38',chrom:'chrA',start:1000,end:1015},'u');const dna=f.work.state.sequence;h.finishNavigation(1);
 assert.deepEqual(f.range,{start:5,end:7});assert.equal(f.selected.start,1005);assert.equal(f.work.state.sequence,dna);
 h.accept(f.work);h.finishNavigation(1);assert.deepEqual(f.range,{start:5,end:7},'Same ACK must not transform twice');
});
test('actual App analysis local-frame path shares mapped cache restoration and own ACK does not double-map current caret',async()=>{
 const f=fixture(),h=f.handlers;h.previewNavigation(1,{genome:'hg38',chrom:'chrB',start:0,end:100},'browse');f.setRange({start:5,end:7});
 f.append('edit',{start:0,end:0,sequence:'AAA'},'u');assert.deepEqual(f.range,{start:5,end:7});
 // Model the fresh rendered reference-browsing closure, not the old local A closure.
 f.env.state.browsingReference=true;
 await h.focusAnalysisResult({}, {}, {});assert.deepEqual(f.range,{start:5,end:7});assert.equal(f.selected.start,1005);
});
test('actual App cache restore clears invalid target explicitly and refuses historical or different-account handoff',()=>{
 const f=fixture(),h=f.handlers;h.previewNavigation(1,{genome:'hg38',chrom:'chrB',start:0,end:100},'browse');
 f.append('edit',{start:2,end:4,sequence:''});h.restoreWorkingTarget();assert.deepEqual(f.range,{start:0,end:0});assert.equal(f.selected,null);assert.match(f.notice,/deleted|replaced/);
 const another=fixture();another.handlers.previewNavigation(1,{genome:'hg38',chrom:'chrB',start:0,end:100},'browse');another.setRange({start:8,end:9});another.env.committedDraftAcceptance.current.historyIndex=1;another.handlers.restoreWorkingTarget();assert.deepEqual(another.range,{start:8,end:9});
 another.env.committedDraftAcceptance.current.historyIndex=null;another.env.statusIdentity.current.userId='other';another.handlers.restoreWorkingTarget();assert.equal(another.selected,null);assert.match(another.notice,/different user/);
});
test('actual App restore refuses editable bounding range for disjoint replacement and leaves accepted DNA untouched',()=>{
 const f=fixture({start:2,end:8}),h=f.handlers;h.previewNavigation(1,{genome:'hg38',chrom:'chrB',start:0,end:100},'browse');f.append('edit',{start:4,end:6,sequence:'TTT'});const dna=f.work.state.sequence;
 h.restoreWorkingTarget();assert.deepEqual(f.range,{start:0,end:0});assert.equal(f.selected,null);assert.match(f.notice,/disjoint/);assert.equal(f.work.state.sequence,dna);assert.deepEqual(f.actions,[],'Restoration must not create a guessed edit or selection operation');
});
