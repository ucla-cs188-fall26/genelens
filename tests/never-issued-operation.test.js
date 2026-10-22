import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createOperationIssueTicket,createNeverIssuedFailure,isNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';
import {initialState} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';

const identity=()=>({operationId:crypto.randomUUID(),userId:'u',workspaceId:'A',type:'annotation'});
const source=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import * as recoveryJournal from './recovery-journal.js';",'').replace("import {isSyncPaused} from './sync-pause.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  function accept(w) {','  const {api,recoveryJournal,isSyncPaused}=environment;\n  function accept(w) {');
const {createWorkspaceTransport,setup:setupRaw}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
// No intent reservation exists in these issue-proof fixtures; journal failures
// and all original HTTP/permission observations remain independently injected.
const setup=value=>{value.recoveryJournal.admitDirectRequest=()=>({status:'ready'});setupRaw(value);};
function fixture({historyIndex=null,entries=[],enqueueFailure=false,apiFailure=false,listFailure=false,queue=Promise.resolve()}={}){
 const work={id:'A',owner:'u',state:initialState(),revision:0,events:[]},calls=[];
 const refs={workRef:{current:work},statusIdentity:{current:{userId:'u',workspaceId:'A'}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:work.state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:queue},recoveryRetry:{current:null}};
 setup({isSyncPaused:()=>false,api:async()=>{calls.push('HTTP');if(apiFailure)throw Object.assign(Error('API failed'),{status:500});return {}},recoveryJournal:{list:()=>{if(listFailure)throw Error('Storage unreadable');return entries},enqueue:request=>{calls.push('enqueue');entries.push({request});if(enqueueFailure)throw Error('Storage attempt failed');return {request}},remove:()=>{},update:()=>{},acknowledgeResolutions:()=>0}});
 const options={...refs,user:{id:'u'},historyIndex,browsingReference:false};
 for(const name of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal','fail'])options[name]=()=>{};
 return {...createWorkspaceTransport(options),refs,calls,entries};
}

test('never-issued proof requires opaque fresh ticket, exact identity and authoritative journal absence',()=>{
 const id=identity(),ticket=createOperationIssueTicket(id),proof=createNeverIssuedFailure('Local pre-call retirement',{ticket,identity:id,readJournalEntries:()=>[]});
 assert.equal(isNeverIssuedFailure(proof,id),true);
 for(const field of ['operationId','userId','workspaceId','type'])assert.equal(isNeverIssuedFailure(proof,{...id,[field]:'other'}),false);
 for(const copied of [{...proof,neverIssued:true},JSON.parse(JSON.stringify(proof)),Object.assign(Error(proof.message),{neverIssued:true}),{cause:proof}])assert.equal(isNeverIssuedFailure(copied,id),false);
 const second=createNeverIssuedFailure('Already consumed',{ticket,identity:id,readJournalEntries:()=>[]});assert.equal(isNeverIssuedFailure(second,id),false);
 markOperationJournalAttempt(ticket,id);assert.equal(isNeverIssuedFailure(proof,id),false);
 const dispatchedTicket=createOperationIssueTicket(id),beforeDispatch=createNeverIssuedFailure('Pre-call',{ticket:dispatchedTicket,identity:id,readJournalEntries:()=>[]});assert.equal(isNeverIssuedFailure(beforeDispatch,id),true);markOperationDispatch(dispatchedTicket,id);assert.equal(isNeverIssuedFailure(beforeDispatch,id),false);
});

test('retained original, unreadable journal, absent ticket and irreversible phases cannot certify non-issuance',()=>{
 const id=identity();
 for(const readJournalEntries of [()=>[{request:{id:id.operationId,workspaceId:'A',userId:'u',type:'annotation'}}],()=>{throw Error('Unavailable')},()=>null,()=>[{}],()=>[{request:{}}]]){
  const error=createNeverIssuedFailure('Guard',{ticket:createOperationIssueTicket(id),identity:id,readJournalEntries});assert.equal(isNeverIssuedFailure(error,id),false);
 }
 assert.equal(isNeverIssuedFailure(createNeverIssuedFailure('Reload absence',{identity:id,readJournalEntries:()=>[]}),id),false);
 for(const transition of [markOperationJournalAttempt,markOperationDispatch]){const ticket=createOperationIssueTicket(id);transition(ticket,id);assert.equal(isNeverIssuedFailure(createNeverIssuedFailure('Too late',{ticket,identity:id,readJournalEntries:()=>[]}),id),false)}
});

test('actual transport explicit pre-journal historical guard brands only fresh nonretained operation',async()=>{
 for(const retained of [false,true]){const id=identity(),entries=retained?[{request:{id:id.operationId,workspaceId:'A',userId:'u',type:'annotation'}}]:[],f=fixture({historyIndex:1,entries});let failure;
  try{await f.action('annotation',{start:0,end:1},false,null,id.operationId,createOperationIssueTicket(id))}catch(error){failure=error}
  assert.ok(failure);assert.equal(isNeverIssuedFailure(failure,id),!retained);assert.deepEqual(f.calls,[]);
 }
 const id=identity(),f=fixture({historyIndex:1,listFailure:true});await assert.rejects(f.action('annotation',{},false,null,id.operationId,createOperationIssueTicket(id)),error=>!isNeverIssuedFailure(error,id));
});

test('actual queued actor retirement is never-issued but journal-attempt and HTTP failures remain unknown',{timeout:2000},async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve});const id=identity(),f=fixture({queue:gate});
 const pending=f.action('annotation',{start:0,end:1},false,null,id.operationId,createOperationIssueTicket(id));const checked=assert.rejects(pending,error=>isNeverIssuedFailure(error,id));
 try{f.refs.statusIdentity.current.userId='other';release();await checked;assert.deepEqual(f.calls,[])}finally{release();await pending.catch(()=>{})}
 for(const mode of ['journal','HTTP']){const scope=identity(),g=fixture({enqueueFailure:mode==='journal',apiFailure:mode==='HTTP'});await assert.rejects(g.action('annotation',{start:0,end:1},false,null,scope.operationId,createOperationIssueTicket(scope)),error=>!isNeverIssuedFailure(error,scope));assert.equal(g.entries[0].request.id,scope.operationId);assert.equal(g.calls.includes('HTTP'),mode==='HTTP')}
});
