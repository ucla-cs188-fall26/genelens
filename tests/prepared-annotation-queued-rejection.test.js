import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createPreparedAnnotationSubmitter} from '../src/prepared-annotation-submit.js';
import {createOperationIssueTicket,isNeverIssuedFailure} from '../shared/never-issued-operation.js';
import * as recoveryJournal from '../src/recovery-journal.js';
import {withRecoveryStorage} from './helpers/retained-highlight-action.js';

const url=new URL('../src/workspace-transport.js',import.meta.url),source=await readFile(url,'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import * as recoveryJournal from './recovery-journal.js';",'').replace("import {isSyncPaused} from './sync-pause.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL(path,url).href)}`).replace('  function accept(w) {','  const {api,recoveryJournal,isSyncPaused}=environment;\n  function accept(w) {');
const transportModule=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));

test('authorized queued project annotation retains its original ID on actual server load/restore rejection',{timeout:20000},()=>withRecoveryStorage(async()=>{
 for(const changedType of ['load','restore']){
  let release;const gate=new Promise(resolve=>{release=resolve;}),requests=[],noop=()=>{};
  const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGTACGT',source:'SIMULATED'}});
  const original={id:'A',owner:'u',roles:{u:'owner'},state,initial:structuredClone(state),events:[],revision:0},workRef={current:original},server=structuredClone(original);
  const input={user:{id:'u'},historyIndex:null,readCommittedHistory:()=>null,browsingReference:false,workRef,statusIdentity:{current:{userId:'u',workspaceId:'A'}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:gate},recoveryRetry:{current:null}};
  for(const key of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal','fail'])input[key]=noop;
  const routes=[];installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize:noop,workspace:()=>server,save:async()=>{},data:structuredClone,broadcast:noop});
  const handler=routes.find(route=>route.path.endsWith('/events')).handlers.at(-1);
  transportModule.setup({recoveryJournal,isSyncPaused:()=>false,api:async(_path,body)=>{
   requests.push(structuredClone(body));const res={statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;}};
   await handler({body,params:{id:'A'},auth:{userId:'u',user:{id:'u',name:'User'}}},res);
   if(res.statusCode!==200)throw Object.assign(Error(res.body.error),{status:res.statusCode});return res.body;
  }});
  const {action}=transportModule.createWorkspaceTransport(input),submit=createPreparedAnnotationSubmitter({...input,work:original,action,readJournalEntries:()=>recoveryJournal.list({workspaceId:'A',userId:'u'})});
  const operationId='queued-'+changedType,identity={operationId,userId:'u',workspaceId:'A',type:'annotation'},ticket=createOperationIssueTicket(identity),payload={start:1,end:3,label:'Original'};
  const pending=submit('annotation',payload,operationId,ticket),rejected=assert.rejects(pending,error=>error.status===409&&!isNeverIssuedFailure(error,identity));
  try{
   // Authoritative later source replacement lands after invocation, before queue dispatch.
   const event={id:'replacement',type:changedType,payload:changedType==='load'?{genome:'custom',chrom:'A',start:100,sequence:'ACGTACGT',source:'SIMULATED'}:{state:structuredClone(state)},revision:1,userId:'u'};server.state=applyAction(server.state,event);server.events.push(event);server.revision=1;workRef.current={...original,state:server.state,events:[event],revision:1};release();await rejected;
   assert.equal(requests.length,1);assert.equal(requests[0].revision,0);assert.equal(requests[0].id,operationId);assert.deepEqual(requests[0].payload,payload);
   const entry=recoveryJournal.list({workspaceId:'A',userId:'u'}).find(item=>item.request.id===operationId);assert.ok(entry);assert.equal(entry.status,'conflict');assert.equal(entry.request.revision,0);assert.deepEqual(entry.request.payload,payload);
   assert.equal(server.events.length,1);assert.equal(server.state.annotations.length,0);assert.equal(server.state.sequence,'ACGTACGT');assert.equal(input.submittedActions.current.pending,0);
  }finally{release();await input.queue.current.catch(()=>{});}
 }
}));
