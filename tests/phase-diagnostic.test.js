import test from 'node:test';
import assert from 'node:assert/strict';
import {AUTOMATIC_CACHE_PROTOCOL} from '../shared/automatic-worker-cache-protocol.js';
import {AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {beginPhaseRender,endPhaseRender,recordPhaseCommit,phaseDiagnosticTask,beginWorkerPhase,endWorkerPhase,recordWorkerPhase} from '../shared/phase-diagnostic.js';

function fixture(){let time=0,calls=0;const collector={enabled:true,operationId:'operation-12',records:[],counts:{},dropped:{},errors:[]};return{collector,host:{__BIOLENS_PHASE_DIAGNOSTIC__:collector,performance:{now(){calls++;return ++time;},timeOrigin:10000}},calls:()=>calls};}

test('disabled diagnostics read no clock, preserve element and task identity, and never inspect scientific values',()=>{
  const host={get performance(){throw Error('Clock must not be read');}};
  const element=Object.freeze({type:'actual-element'}),task={get input(){throw Error('No scientific read');}};
  assert.equal(beginPhaseRender(host,'App'),null);assert.equal(endPhaseRender(null,element),element);
  recordPhaseCommit(host,'App');recordWorkerPhase(host,{get phaseDiagnostic(){throw Error('No response read');}});
  assert.equal(phaseDiagnosticTask(host,task),task);assert.equal(beginWorkerPhase(undefined,host),null);assert.equal(endWorkerPhase(null,host),null);
});

test('render body and commit labels are bounded; nested bodies retain separate spans and exact JSX identity',()=>{
  const {host,collector}=fixture(),element={type:'jsx'},outer=beginPhaseRender(host,'App');
  const inner=beginPhaseRender(host,'InlineSequenceEditor','dock');
  assert.equal(endPhaseRender(inner,element),element);assert.equal(endPhaseRender(outer,element),element);
  recordPhaseCommit(host,'App');assert.deepEqual(collector.records.map(r=>[r.type,r.component,r.duration]),[['render','InlineSequenceEditor',1],['render','App',3],['commit','App',undefined]]);
  assert.ok(collector.records.every(r=>r.operationId==='operation-12'));
  const before=collector.records.length;assert.equal(beginPhaseRender(host,'not-allowlisted'),null);recordPhaseCommit(host,'unknown');assert.equal(collector.records.length,before);
  collector.operationId='DO NOT RETAIN DNA';endPhaseRender(beginPhaseRender(host,'BasePairs','untrusted-instance'),element);
  assert.equal(collector.records.at(-1).operationId,null);assert.equal(collector.records.at(-1).instance,'main');
  assert.ok(!JSON.stringify(collector).includes('untrusted-instance'));
});

test('collector retains first1000 per type without scans; late completion after stop reads no clock',()=>{
  const {host,collector,calls}=fixture();
  for(let i=0;i<1010;i++){endPhaseRender(beginPhaseRender(host,'App'),null);recordPhaseCommit(host,'App');}
  assert.equal(collector.records.length,2000);assert.equal(collector.counts.render,1010);assert.equal(collector.dropped.render,10);assert.equal(collector.dropped.commit,10);
  assert.equal(collector.records.filter(r=>r.type==='render').at(-1).index,1000);
  assert.match(collector.retention,/first 1000/);
  const token=beginPhaseRender(host,'App'),before=calls();collector.enabled=false;
  const jsx={};assert.equal(endPhaseRender(token,jsx),jsx);recordPhaseCommit(host,'App');assert.equal(calls(),before);
});

test('worker timing has independent clock origin, request operation and no key/input/result data',()=>{
  const {host,collector}=fixture(),task={id:7,key:'SECRET SCIENTIFIC KEY',input:{sequence:'SECRET DNA'}};
  const decorated=phaseDiagnosticTask(host,task);assert.equal(decorated.input,task.input);assert.equal(decorated.key,task.key);assert.equal(task.phaseDiagnostic,undefined);
  const worker={performance:{timeOrigin:50000,now:(()=>{let t=20;return()=>++t;})()}};
  const timing=endWorkerPhase(beginWorkerPhase(decorated.phaseDiagnostic,worker),worker);
  collector.operationId='operation-13';recordWorkerPhase(host,{id:7,phaseDiagnostic:timing,result:{sequence:'SECRET RESULT'}});
  const record=collector.records[0];assert.equal(record.operationId,'operation-12');assert.equal(record.workerTimeOrigin,50000);assert.equal(record.duration,1);assert.equal(record.mainReceive,1);
  assert.ok(!JSON.stringify(collector.records).includes('SECRET'));
  recordWorkerPhase(host,{id:8,phaseDiagnostic:{...timing,computeEnd:NaN}});assert.equal(collector.records.length,1);
});

test('diagnostic failures are bounded and cannot change returned JSX',()=>{
  const {host,collector}=fixture();host.performance.now=()=>{throw new Error('sensitive text');};
  for(let i=0;i<25;i++)assert.equal(beginPhaseRender(host,'App'),null);
  assert.equal(collector.errors.length,20);assert.equal(collector.errorsDropped,5);assert.ok(!JSON.stringify(collector).includes('sensitive text'));
});

test('actual worker handler preserves disabled response and first-post clone-error fallback',async()=>{
  const source=(await readFile(new URL('../src/automatic-analysis.worker.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'');
  for(const enabled of [false,true]){
    const output=[],result={exact:'scientific-output'};let calls=0;
    const self={performance:{timeOrigin:100,now:()=>{if(!enabled)throw Error('disabled clock read');return ++calls;}},postMessage:response=>output.push(response)};
    vm.runInNewContext(source,{self,runAutomaticAnalysisWork:function*(){return result;},beginWorkerPhase,endWorkerPhase,Map,AUTOMATIC_CACHE_PROTOCOL,AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork});
    self.onmessage({data:{id:2,key:'key',input:{},...(enabled?{phaseDiagnostic:{enabled:true,operationId:'Studio-key-1'}}:{})}});
    assert.equal(output[0].result,result);assert.equal(output[0].key,'key');assert.equal(Boolean(output[0].phaseDiagnostic),enabled);if(!enabled)assert.equal(calls,0);
    let posts=0;self.postMessage=response=>{if(++posts===1)throw new Error('DataCloneError');output.push(response);};
    self.onmessage({data:{id:3,key:'same',input:{}}});
    assert.equal(posts,2);assert.equal(output.at(-1).error,'DataCloneError');assert.equal(output.at(-1).id,3);assert.equal(output.at(-1).result,undefined);
  }
});
