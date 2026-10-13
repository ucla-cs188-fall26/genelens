import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';
import {optimizationExecutionContext} from '../shared/optimization-source.js';
import {reserveComputation,dispatchComputation,computationInputHash} from '../server/computation-policy.js';
import {createAutomaticPolicyService} from '../server/automatic-policy-service.js';
import {armAutomaticPolicy} from '../server/automatic-computation-policy.js';
import {restoreComputationManifest} from '../shared/analysis-run.js';

function fixture(){const initial=initialState(),work={id:'work',owner:'u',members:['u'],initial,state:structuredClone(initial),revision:0,events:[]};function add(type,payload){const event={id:crypto.randomUUID(),revision:work.revision+1,type,payload};work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;return event;}add('load',{genome:'custom',chrom:'A',start:100,sequence:'ATGAAA',source:'SIMULATED',tracks:[]});return {work,add};}
const capture=(work,sourceLinked=true)=>captureOptimizationInvocation({workspaceId:work.id,workspaceRevision:work.revision,state:work.state,historyToken:{eventCount:work.events.length,headEventId:work.events.at(-1)?.id??null},sourceLinked});
const input={kind:'motif',input:{sequence:'ATGAAA',pattern:'ATG'}};
test('real reservation retains authoritative original A and distinct dispatch B without changing scientific input hash',async()=>{
 const {work,add}=fixture(),invocation=capture(work);add('load',{genome:'custom',chrom:'B',start:800,sequence:'ATGAAA',source:'SIMULATED',tracks:[]});const dispatchContext=optimizationExecutionContext(work.state);
 const {run}=reserveComputation(work,'u',{action:'optimization',provider:'local-optimizer',input,context:dispatchContext,authorization:{requestId:'source-race-1',invocation}});assert.equal(run.inputHash,computationInputHash(input));assert.equal(run.invocation.context.chrom,'A');assert.equal(run.invocation.verification,'authoritative-workspace-history');assert.equal(run.dispatchContext.chrom,'B');
 const restored=await restoreComputationManifest({...run,status:'completed',output:{hits:[]}});assert.equal(restored.source.contig,'A');assert.equal(restored.source.start0,100);assert.equal(restored.dispatchContext.chrom,'B');assert.deepEqual(restored.inputs,input.input);
});
test('invalid original context rejects before reservation, persistence or scientific execution',async()=>{
 const {work}=fixture(),invocation=capture(work);invocation.context.chrom='forged';let persisted=0,executed=0;
 await assert.rejects(dispatchComputation({workspace:work,userId:'u',action:'optimization',provider:'local-optimizer',input,context:optimizationExecutionContext(work.state),invocation,authorization:{requestId:'forged-source'},persist:async()=>persisted++,execute:async()=>{executed++;return {hits:[]};}}),error=>error.status===409);
 assert.equal(persisted,0);assert.equal(executed,0);assert.equal(work.computationRuns,undefined);
});
test('duplicate identity cannot retarget original invocation or retrofit a legacy run, but exact retries reuse it',()=>{
 const {work,add}=fixture(),original=capture(work),args={action:'optimization',provider:'local-optimizer',input,context:optimizationExecutionContext(work.state),invocation:original,authorization:{requestId:'same-request'}};
 const {run}=reserveComputation(work,'u',args);add('load',{genome:'custom',chrom:'B',start:800,sequence:'ATGAAA',source:'SIMULATED',tracks:[]});assert.throws(()=>reserveComputation(work,'u',{...args,invocation:capture(work)}),/different original invocation/);
 assert.equal(reserveComputation(work,'u',args).run,run);assert.equal(work.computationRuns.length,1);
 const legacy=fixture().work;reserveComputation(legacy,'u',{...args,invocation:null});assert.throws(()=>reserveComputation(legacy,'u',{...args,invocation:capture(legacy)}),/cannot be retargeted/);assert.equal(legacy.computationRuns.length,1);
});
test('armed exact-input optimization retains source A across later edits and records current dispatch B',async()=>{
 const {work,add}=fixture();let executed=0;const service=createAutomaticPolicyService({getUser:()=>({id:'u'}),solve:async()=>{executed++;return {hits:[],status:'completed'};},persist:async()=>{}});
 const source={genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,sequenceRevision:work.state.sequenceRevision.id};
 const policy=await service.arm(work,'u',{mode:'automatic-exact-once',name:'Declared one shot',action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000,context:{workspaceId:work.id,source}});
 add('load',{genome:'custom',chrom:'B',start:800,sequence:'CCCCCC',source:'SIMULATED',tracks:[]});await service.wait();assert.equal(executed,1);assert.equal(policy.activation.invocation.context.chrom,'A');assert.equal(work.computationRuns[0].invocation.context.chrom,'A');assert.equal(work.computationRuns[0].dispatchContext.chrom,'B');
 const restored=await restoreComputationManifest(work.computationRuns[0]);assert.equal(restored.source.contig,'A');assert.equal(restored.source.sequence,'ATGAAA');await service.recover(work);assert.equal(executed,1);
});
test('manual full-map invocation remains supported while automatic provenance budget cannot be bypassed',async()=>{
 const {work}=fixture();work.state.sequence='A'.repeat(100000);work.state.reference=work.state.sequence;work.state.start=0;work.state.sequenceRevision={id:'mapped',reference:{assembly:'custom',contig:'A',domain:'project-source',start:0,length:100000},segments:Array.from({length:10000},(_,index)=>({id:`segment-${index}`,offset:0,length:10,referenceStart:index*10,orientation:'+'}))};work.initial=structuredClone(work.state);work.events=[];work.revision=0;
 const invocation=capture(work),largeInput={kind:'motif',input:{sequence:work.state.sequence,pattern:'AAA'}};assert.ok(JSON.stringify(invocation).length>524288);
 await assert.rejects(armAutomaticPolicy({workspace:work,userId:'u',maxContextBytes:524288,body:{name:'Bounded automatic',action:'optimization',provider:'local-optimizer',input:largeInput,inputHash:computationInputHash(largeInput),invocation,context:null,consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000},persist:async()=>{throw Error('Invalid authorization must not persist');}}),/original invocation exceeds the 512 KB/);assert.equal(work.computationPolicies,undefined);
 const {run}=reserveComputation(work,'u',{action:'optimization',provider:'local-optimizer',input:largeInput,invocation,context:optimizationExecutionContext(work.state),authorization:{requestId:'full-manual-map'}});assert.equal(run.invocation.context.sequenceRevision.segments.length,10000);
});
