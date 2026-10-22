import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordDiagnosticCommit,recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {createOperationIssueTicket,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {initialState} from '../shared/model.js';
function host(){const marks=new Map();return {marks,performance:{now:()=>17,mark:(name,data)=>marks.set(name,data),clearMarks:name=>marks.delete(name)},__BIOLENS_COMMIT_DIAGNOSTIC__:{enabled:true,operationId:'Studio-key-3'}};}
test('inactive diagnostic neither allocates records nor reads clock',()=>{const h={performance:{now:()=>{throw Error('inactive clock read');}}};recordDiagnosticCommit(h,'App');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__,undefined);});
test('commits retain fixed labels, operation and time without supplied content',()=>{const h=host();recordDiagnosticCommit(h,'InlineSequenceEditor','lens');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.records[0].operationId,'Studio-key-3');h.__BIOLENS_COMMIT_DIAGNOSTIC__.operationId='ACGT private data';recordDiagnosticCommit(h,'App','ACGT');const record=h.__BIOLENS_COMMIT_DIAGNOSTIC__.records[1];assert.equal(record.operationId,null);assert.equal(record.instance,'main');assert.equal(JSON.stringify(record).includes('ACGT'),false);});
test('bounded collector evicts corresponding performance marks',()=>{const h=host();for(let i=0;i<1100;i++)recordDiagnosticCommit(h,'GenomeScene');const c=h.__BIOLENS_COMMIT_DIAGNOSTIC__;assert.equal(c.records.length,1000);assert.equal(c.dropped,100);assert.equal(c.count,1100);assert.equal(h.marks.size,1000);});
test('fixed trigger whitelist excludes arbitrary content and caps trigger records',()=>{const h=host();recordDiagnosticTrigger(h,'private DNA');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggers,undefined);for(let i=0;i<1100;i++)recordDiagnosticTrigger(h,'editor-range');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggers.length,1000);assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggersDropped,100);assert.equal(h.marks.size,1000);h.__BIOLENS_COMMIT_DIAGNOSTIC__.enabled=false;recordDiagnosticTrigger(h,'editor-range');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggerCount,1100);});

test('phase-only triggers use no marks, fixed labels, bounded independent counters and disabled no clock',()=>{
 const h={performance:{now:()=>12,mark:()=>{throw Error('No marks permitted');}},__BIOLENS_PHASE_DIAGNOSTIC__:{enabled:true,operationId:'operation-51',records:[],counts:{},dropped:{}}};
 for(let i=0;i<1003;i++)recordDiagnosticTrigger(h,'editor-prepare-begin');
 const c=h.__BIOLENS_PHASE_DIAGNOSTIC__;assert.equal(c.records.length,1000);assert.equal(c.counts.trigger,1003);assert.equal(c.dropped.trigger,3);assert.equal(c.records[0].operationId,'operation-51');assert.equal(c.records[0].type,'trigger');assert.equal(c.errors,undefined);
 recordDiagnosticTrigger(h,'private sequence');assert.equal(c.counts.trigger,1003);
 c.enabled=false;h.performance.now=()=>{throw Error('No clock permitted');};recordDiagnosticTrigger(h,'editor-prepare-end');assert.equal(c.counts.trigger,1003);
});

test('both collectors count once and collector failure cannot interrupt the other or operations',()=>{
 const h=host();h.__BIOLENS_PHASE_DIAGNOSTIC__={enabled:true,operationId:'Immersive-key-0',records:[],counts:{},dropped:{}};
 recordDiagnosticTrigger(h,'action-journal-begin');assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.counts.trigger,1);assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggerCount,1);assert.equal(h.marks.size,1);
 h.__BIOLENS_PHASE_DIAGNOSTIC__.records=Object.freeze([]);recordDiagnosticTrigger(h,'action-journal-end');assert.equal(h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggerCount,2);assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.errors.length,1);
 h.__BIOLENS_PHASE_DIAGNOSTIC__.records=[];h.__BIOLENS_COMMIT_DIAGNOSTIC__.triggers=Object.freeze([]);assert.doesNotThrow(()=>recordDiagnosticTrigger(h,'ack-apply-begin'));assert.equal(h.__BIOLENS_PHASE_DIAGNOSTIC__.records.length,1);
});

test('actual production brackets preserve successful values and propagate throws without a false end',()=>{
 const editor=readFileSync(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8'),transport=readFileSync(new URL('../src/workspace-transport.js',import.meta.url),'utf8');
 const cases=[
  {source:editor,begin:'editor-prepare-begin',end:'editor-prepare-end',parameters:['state','analysisDraft','canonicalPayload','crypto','prepareAnalysisDraft','canonical','canonicalAuthoritative','recoveryJournal','sequenceRevision','operationId'],args:call=>[{...initialState(),sequence:'A',reference:'A'}, {current:{}},{},{randomUUID:()=> 'id'},call,{expected:'A',next:'T'},'A',{current:{operations:[{}]}},sequenceRevision,'id'],tail:'return draft;'},
  {source:transport,begin:'action-journal-begin',end:'action-journal-end',parameters:['type','recoveryJournal','recoveryRequest','setRecoveryCount','workspaceId','user','operationId','request','markOperationJournalAttempt','markOperationDispatch','issueTicket','issueIdentity'],args:call=>{const identity={operationId:'operation',workspaceId:'w',userId:'u',type:'edit'};return ['edit',{enqueue:()=>{call();return {request:{revision:4}};},list:()=>[]},{},()=>{},'w',{id:'u'},'operation',{},markOperationJournalAttempt,markOperationDispatch,createOperationIssueTicket(identity),identity];},tail:''},
  {source:transport,begin:'ack-apply-begin',end:'ack-apply-end',parameters:['type','accept','current','applyAction','r'],args:call=>['edit',value=>value,{state:{},events:[]},call,{event:{time:1},revision:2}],tail:''},
  {source:transport,begin:'ack-workspace-begin',end:'ack-workspace-end',parameters:['type','accept','r'],args:call=>['edit',call,{workspace:{state:{sequence:'ACGT'}}}],tail:''},
  {source:transport,begin:'ack-recovery-begin',end:'ack-recovery-end',parameters:['type','recoveryJournal','recoveryRequest','setRecoveryCount','workspaceId','user'],args:call=>['edit',{remove:call,list:()=>[]},{},()=>{},'w',{id:'u'}],tail:''}
 ];
 for(const item of cases){
  const lines=item.source.split(/\r?\n/),start=lines.findIndex(line=>line.includes(`'${item.begin}'`)),end=lines.findIndex(line=>line.includes(`'${item.end}'`));assert.ok(start>=0&&end>start);
  const fn=new Function('globalThis','recordDiagnosticTrigger',...item.parameters,lines.slice(start,end+1).join('\n')+'\n'+item.tail);
  const labels=[],value={exact:true};const result=fn({window:{}},(_host,label)=>labels.push(label),...item.args(()=>value));assert.deepEqual(labels,[item.begin,item.end]);if(item.tail)assert.equal(result,value);
  labels.length=0;const error=new Error('original');assert.throws(()=>fn({window:{}},(_host,label)=>labels.push(label),...item.args(()=>{throw error;})),actual=>actual===error);assert.deepEqual(labels,[item.begin]);
 }
});
