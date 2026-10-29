import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {settleOriginalTerminalStatus} from '../src/use-history-inspection-intent.js';
import {workspaceFieldStore,activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {codonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
const app=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8'),research=await readFile(new URL('../src/ResearchPanel.jsx',import.meta.url),'utf8'),optimization=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8');
function body(source,start,end){const first=source.indexOf(start),last=source.indexOf(end,first);assert.ok(first>=0&&last>first);return source.slice(first,last);}
function boundary(){const session=createModalSession(modalOwnerKey('u','A')),errors=[],env={user:{id:'u'},work:{id:'A'},statusIdentity:{current:{userId:'u'}},workRef:{current:{id:'A'}},isCurrentModalSession:token=>session.isCurrent(token),fail:message=>errors.push(message)};
 const onError=Function('env',`with(env){${body(app,'  function scientificToolError(','  async function focusAnalysisResult(')};return scientificToolError;}`)(env);return {env,session,errors,onError};}

test('actual scientific error callback preserves current errors and excludes stale actor/workspace/optional presentation token',async()=>{
 const f=boundary(),token=f.session.capture();f.onError('current',token);f.onError('current unscoped');f.session.intent();f.onError('obsolete source',token);f.env.workRef.current={id:'B'};f.onError('old A');f.env.workRef.current={id:'A'};f.env.statusIdentity.current={userId:null};f.onError('auth gate');f.env.statusIdentity.current={userId:'v'};f.onError('other actor');assert.deepEqual(f.errors,['current','current unscoped']);
 const composition=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.match(composition,/onError=\{scientificToolError\} onCreateSequence=/);
});

test('actual deferred research/optimization run catches preserve current failure but cannot surface under newer owner/input/tool',async()=>{
 for(const [source,end] of [[research,'  const prefix ='],[optimization,'  async function useClassifierGenotypes(']])for(const change of ['current','workspace','actor','input','tool']){
  const f=boundary(),writes=[],requests=[];let reject,toolCurrent=true,activeManifest=null,recoveredRecord=null;
  const response=new Promise((_,no)=>{reject=no;});
  activateWorkspaceFieldActor('u');const inspectionEntry=workspaceFieldStore.acquire('A',source===research?'research':'optimization','recordInspection',null);assert.equal(workspaceFieldStore.value(inspectionEntry),null);
  const env={workspaceFieldStore,inspectionEntry,preparationReady:()=>true,mutationBlocked:false,busy:false,binding:{preparing:false,ownership:{}},kind:'codon',input:'{}',runManifest:null,workspaceId:'A',workspaceRevision:1,historyToken:null,state:{genome:'custom',chrom:'A',start:0,sequence:'ACGT'},authorization:{trigger:'user'},capturePermission:()=>()=>true,unresolvedRunBlocksSubmission:()=>false,
   onInputIntent:()=>{f.session.intent();return f.session.capture();},historyIntent:{capture:()=>{const token=f.session.capture();return()=>f.session.isCurrent(token)&&f.env.workRef.current.id==='A'&&f.env.statusIdentity.current.userId==='u'&&toolCurrent;},captureOwner:()=>()=>f.env.workRef.current.id==='A'&&f.env.statusIdentity.current.userId==='u'&&toolCurrent},settleOriginalTerminalStatus,onError:f.onError,findOutstandingAnalysis:async()=>null,verifiedOptimizationSource:()=>false,isSyntheticPopulation:()=>false,captureOptimizationInvocation:()=>null,createAnalysisRun:async()=>({id:'original-run',status:'running'}),
   api:(...args)=>{requests.push(args);return response;},workspaceJobs:{refresh:()=>{}},activeTool:{current:{matches:()=>toolCurrent}},onInspectRun:()=>assert.fail('Failed run cannot publish successful inspection'),onRecord:()=>assert.fail('Failed response cannot be recorded as success'),reconcileAnalysisFailure:async()=>recoveredRecord={status:'failed',id:'original-run'},
   setBusy:value=>writes.push(['busy',value]),setResult:value=>writes.push(['result',value]),setRunManifest:value=>{activeManifest=typeof value==='function'?value(activeManifest):value;writes.push(['manifest',activeManifest]);},setReadIndex:()=>{},setResultInput:()=>{},setResultSource:()=>{},setCancelPending:()=>{},setArtifacts:()=>{}};
  // Mirror current action-owner retirement; do not grant another actor/workspace
  // a generic compatibility predicate. Input-only changes retain original owner.
  env.ownsDispatch=()=>f.env.workRef.current.id==='A'&&f.env.statusIdentity.current.userId==='u'&&toolCurrent;
  env.codonEligibility=codonOptimizerEligibility(JSON.parse(env.input));
  const run=Function('env',`with(env){${body(source,'  async function run()',end)};return run;}`)(env),pending=run();
  for(let i=0;i<5&&!requests.length;i++)await Promise.resolve();assert.equal(requests.length,1);
  if(change==='workspace')f.env.workRef.current={id:'B'};if(change==='actor')f.env.statusIdentity.current={userId:'v'};if(change==='input')f.session.intent();if(change==='tool')toolCurrent=false;
  reject(Error('Deferred scientific failure'));await pending;assert.deepEqual(f.errors,change==='current'?['Deferred scientific failure']:[]);assert.deepEqual(recoveredRecord,{status:'failed',id:'original-run'},'Canonical original failed identity is still reconciled independently of active presentation');
  assert.equal(activeManifest.id,'original-run');assert.equal(activeManifest.status,['current','input'].includes(change)?'failed':'running','Only the same owner may settle the exact original terminal status; retired owners cannot write into the new lifetime');assert.equal(writes.some(([kind,value])=>kind==='result'&&value!=null),false);assert.deepEqual(writes.at(-1),['busy',false]);
 }
});

test.after(()=>activateWorkspaceFieldActor(null));
