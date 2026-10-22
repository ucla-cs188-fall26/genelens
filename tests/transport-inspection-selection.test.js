import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
const url=new URL('../src/workspace-transport.js',import.meta.url),source=await readFile(url,'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import * as recoveryJournal from './recovery-journal.js';",'').replace("import {isSyncPaused} from './sync-pause.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL(path,url).href)}`).replace('  function accept(w) {','  const {api,recoveryJournal,isSyncPaused}=environment;\n  function accept(w) {');
const compiled=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
// Inspection fixture journals have no reserved intent. Actual reservation paths
// are covered with the real journal in workspace-transport-factory.test.js.
const module={...compiled,setup:value=>{value.recoveryJournal.admitDirectRequest=()=>({status:'ready'});compiled.setup(value);}};
async function fixture(run){
 let release;const gate=new Promise(resolve=>{release=resolve;}),requests=[];
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'A'.repeat(20),source:'SIMULATED'}});
 const workRef={current:{id:'A',owner:'u',roles:{u:'owner'},state,initial:state,events:[],revision:0}},noop=()=>{};
 const input={user:{id:'u'},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,workRef,statusIdentity:{current:{userId:'u',workspaceId:'A'}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:gate},recoveryRetry:{current:null}};
 for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal','fail'])input[key]=noop;
 module.setup({isSyncPaused:()=>false,recoveryJournal:{enqueue:request=>({request}),remove:noop,list:()=>[],acknowledgeResolutions:()=>0},api:async(_url,request)=>{requests.push(structuredClone(request));const event={id:request.id,type:request.type,payload:request.payload,revision:workRef.current.revision+1,userId:'u',time:1};return {event,workspace:{...workRef.current,state:applyAction(workRef.current.state,event),events:[...workRef.current.events,event],revision:event.revision}};}});
 const transport=module.createWorkspaceTransport(input);
 try{await run({...transport,workRef,requests,release,input});}finally{release();await input.queue.current.catch(()=>{});}
}

test('actual queued transport preserves validated foreign inspection source across earlier working edit',{timeout:30000},()=>fixture(async f=>{
 const sourceContext={inspectionOnly:true,domain:'reference',genome:'hg19',chrom:'chr1',start:102,end:106,sourceVersion:'v1'};
 const edit=f.action('edit',{start:0,end:0,sequence:'GG'}),selection=f.action('selection',{start:102,end:106,name:'Foreign',sourceContext});f.release();await edit;await selection;
 assert.equal(f.workRef.current.state.sequence,'GG'+'A'.repeat(20));assert.deepEqual(f.requests[1].payload,{start:102,end:106,name:'Foreign',sourceContext});assert.deepEqual(f.workRef.current.state.selection.sourceContext,sourceContext);assert.equal(f.workRef.current.state.selection.start,102);
 assert.equal(f.input.submittedActions.current.pending,0);
}));

test('actual queued transport still transforms local legacy selection and rejects malformed inspection before HTTP',{timeout:30000},async()=>{
 await fixture(async f=>{const edit=f.action('edit',{start:0,end:0,sequence:'GG'}),selection=f.action('selection',{start:102,end:106,name:'Local'});f.release();await edit;await selection;assert.equal(f.requests[1].payload.start,104);assert.equal(f.requests[1].payload.end,108);assert.equal(f.workRef.current.state.selection.start,104);});
 await fixture(async f=>{const edit=f.action('edit',{start:0,end:0,sequence:'GG'}),selection=f.action('selection',{start:102,end:106,sourceContext:{inspectionOnly:true,domain:'reference',genome:'hg19',chrom:'chr1',start:103,end:106,sourceVersion:null}}),failure=assert.rejects(selection,/inspection selection/);f.release();await edit;await failure;assert.equal(f.requests.length,1);assert.equal(f.input.submittedActions.current.pending,0);});
});
