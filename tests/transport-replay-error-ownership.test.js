import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';
import {dispatchRecoveryOperation} from '../src/recovery-operation-dispatch.js';
const source=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8'),start=source.indexOf('  function action('),end=source.indexOf('  return {accept,action};',start);assert.ok(start>=0&&end>start);const body=source.slice(start,end);

test('actual transport suppresses obsolete live view/browse error UI in replay without discarding durable error truth or journals',{timeout:30000},async()=>{
 for(const type of ['view','browse','annotation'])for(const replay of [false,true]){
  const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT',tracks:[]}}),calls=[],history={current:null},workRef={current:{id:'A',owner:'u',roles:{u:'owner'},revision:0,events:[],state}},statusIdentity={current:{workspaceId:'A',userId:'u'}},tracker=createPendingActionIdentities();let reject;
  const env={publicationOwner:null,user:{id:'u'},historyIndex:null,readCommittedHistory:()=>history.current,browsingReference:false,workRef,statusIdentity,loadGeneration:{current:0},navigationPreviewRef:{current:null},gestureSamples:{current:[]},viewTimer:{current:null},viewRef:{current:state.view},viewDirty:{current:false},queue:{current:Promise.resolve()},submittedActions:{current:tracker},recoveryRetry:{current:null},recordDiagnosticTrigger(){},setPendingActions(){},setRecoveryCount(){},isSyncPaused:()=>false,applyAction,
   createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch,dispatchRecoveryOperation,recoveryJournal:{enqueue:request=>({request}),list:()=>[],update:(request,change)=>calls.push(['journal',request.id,change.status])},api:()=>new Promise((_,no)=>{reject=no;}),accept:value=>{workRef.current=value;calls.push(['accept',value]);},fail:message=>calls.push(['fail',message]),setModal:value=>calls.push(['modal',value])};
  // This error-ownership fixture has no pending undo reservation.
  env.recoveryJournal.admitDirectRequest=()=>({status:'ready'});
  const action=Function(...Object.keys(env),body+'\nreturn action;')(...Object.values(env)),payload=type==='annotation'?{kind:'highlight',start:0,end:2,label:'Original'}:type==='browse'?{genome:'hg38',chrom:'chr2',start:0,end:10}:{center:1002},pending=action(type,payload,false,type==='browse'?0:null),rejected=assert.rejects(pending,/Original request failed/);
  for(let turn=0;turn<30&&!reject;turn++)await Promise.resolve();assert.equal(typeof reject,'function');if(replay)history.current=2;const truth={...workRef.current,revision:1};reject(Object.assign(Error('Original request failed'),{status:409,conflict:{id:'original-conflict'},workspace:truth}));await rejected;
  assert.equal(workRef.current,truth,'canonical server truth remains accepted even during replay');assert.equal(calls.some(call=>call[0]==='fail'),!replay||type==='annotation');assert.equal(calls.some(call=>call[0]==='modal'),!replay||type==='annotation');assert.equal(calls.filter(call=>call[0]==='journal').length,type==='annotation'?1:0);assert.equal(tracker.pending,0);assert.equal(tracker.size,0);
 }
});

test('held queue drops only unissued replay-obsolete presentation while preserving durable original request identity',{timeout:30000},async()=>{
 for(const type of ['view','browse','annotation']){
  const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'sequence',sequence:'ACGT',tracks:[]}}),history={current:null},tracker=createPendingActionIdentities(),calls=[];let release;
  const env={publicationOwner:null,user:{id:'u'},historyIndex:null,readCommittedHistory:()=>history.current,browsingReference:false,workRef:{current:{id:'A',owner:'u',revision:0,events:[],state}},statusIdentity:{current:{workspaceId:'A',userId:'u'}},loadGeneration:{current:0},navigationPreviewRef:{current:null},gestureSamples:{current:[]},viewTimer:{current:null},viewRef:{current:state.view},viewDirty:{current:false},queue:{current:new Promise(resolve=>{release=resolve;})},submittedActions:{current:tracker},recoveryRetry:{current:null},recordDiagnosticTrigger(){},setPendingActions(){},setRecoveryCount(){},isSyncPaused:()=>false,applyAction,
   createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch,dispatchRecoveryOperation,recoveryJournal:{enqueue:request=>{calls.push(['journal',request.id]);return {request};},list:()=>[],remove:request=>calls.push(['remove',request.id])},api:async(url,request)=>{calls.push(['HTTP',request.id]);return {revision:0};},accept:()=>assert.fail('no newer ACK in this fixture'),fail:message=>assert.fail(message),setModal:()=>assert.fail('no conflict')};
  env.recoveryJournal.admitDirectRequest=()=>({status:'ready'});
  const action=Function(...Object.keys(env),body+'\nreturn action;')(...Object.values(env)),id='original-'+type,payload=type==='annotation'?{kind:'highlight',start:0,end:2,label:'Original'}:type==='browse'?{genome:'hg38',chrom:'chr2',start:0,end:10}:{center:2},pending=action(type,payload,false,type==='browse'?0:null,id);
  history.current=2;release();await pending;
  assert.deepEqual(calls,type==='annotation'?[['journal',id],['HTTP',id],['remove',id]]:[]);assert.equal(tracker.pending,0);assert.equal(tracker.size,0);
 }
});
