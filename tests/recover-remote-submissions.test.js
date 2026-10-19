import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {recoverRemoteSubmissions} from '../server/recover-remote-submissions.js';

function fixture(workspaces) {
  const calls=[];
  return {calls,options:{db:{workspaces},save:async scope=>calls.push(['save',scope]),
    observeJobStatus:(run,context)=>calls.push(['run',run,context]),
    observeProviderReplay:(workspace,job,context)=>calls.push(['provider',workspace,job,context])}};
}

test('restart recovery preserves canonical jobs and request identities, observes before one deduplicated save',async()=>{
  const reserved={id:'reserved',requestId:'r1',status:'reserved'};
  const running={id:'running',requestId:'r2',status:'running'};
  const fold={id:'fold',requestId:'r3',status:'submitting'};
  const protein={id:'protein',requestId:'r4',status:'submitting'};
  const a={id:'A',computationRuns:[reserved,running],alphafoldJobs:[fold],proteinSearchJobs:[protein]};
  const b={id:'B',proteinSearchJobs:[{id:'b',status:'submitting'}]};
  const f=fixture({A:a,B:b});const before=Date.now();await recoverRemoteSubmissions(f.options);const after=Date.now();
  assert.deepEqual([reserved.status,running.status,fold.status,protein.status],['unknown','unknown','failed','failed']);
  assert.deepEqual([reserved.requestId,running.requestId,fold.requestId,protein.requestId],['r1','r2','r3','r4']);
  assert.equal(a.computationRuns[0],reserved);assert.equal(a.alphafoldJobs[0],fold);
  for(const job of [reserved,running,fold,protein,b.proteinSearchJobs[0]])assert.ok(job.updatedAt>=before&&job.updatedAt<=after);
  assert.equal(reserved.error,'Server restarted before this computation acknowledged a result. Its original request identity is retained; reconcile recorded/provider outputs before starting another job.');
  assert.equal(fold.error,'BioLens restarted during submission. The job may have reached the backend; check it before retrying.');
  assert.equal(protein.error,'BioLens restarted during protein search submission. Check the remote service before retrying.');
  assert.deepEqual(f.calls.map(c=>c[0]),['run','run','provider','provider','provider','save']);
  assert.equal(f.calls[0][1],reserved);assert.equal(f.calls[2][1],a);assert.equal(f.calls[2][2],fold);
  for(const c of f.calls.slice(0,-1))assert.deepEqual(c.at(-1),{source:'restart-recovery'});
  assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['A','B']}]);
});

test('unaffected statuses and absent families cause no observers, saves or mutations',async()=>{
  const statuses=['unknown','failed','completed','cancelled','running'];
  const a={id:'A',computationRuns:statuses.filter(s=>s!=='running').map(status=>({status})),alphafoldJobs:statuses.map(status=>({status})),proteinSearchJobs:statuses.map(status=>({status}))};
  const f=fixture({A:a,B:{id:'B'}});const original=structuredClone(f.options.db);
  await recoverRemoteSubmissions(f.options);assert.deepEqual(f.options.db,original);assert.deepEqual(f.calls,[]);
});

test('recovery awaits persistence and propagates failure without retry or remote dispatch',{timeout:2000},async()=>{
  const f=fixture({A:{id:'A',computationRuns:[{id:'run',status:'running'}]}});
  let release;const held=new Promise(resolve=>{release=resolve});const failure=new Error('simulated durable save failure');
  let entered=false,settled=false;
  f.options.save=async scope=>{f.calls.push(['save',scope]);entered=true;await held;throw failure};
  const pending=recoverRemoteSubmissions(f.options);const checked=pending.then(()=>{settled=true;throw new Error('Expected failure')},error=>{settled=true;assert.equal(error,failure)});
  try{assert.equal(entered,true);await Promise.resolve();assert.equal(settled,false);assert.equal(f.options.db.workspaces.A.computationRuns[0].status,'unknown')}
  finally{release();await checked}
  assert.equal(f.calls.filter(c=>c[0]==='save').length,1);
});

test('observer failures preserve existing fail-fast ordering without saving or processing later jobs',async()=>{
  const first={id:'first',status:'running'},second={id:'second',status:'reserved'};
  const f=fixture({A:{id:'A',computationRuns:[first,second]}});const failure=new Error('observer failed');
  f.options.observeJobStatus=()=>{throw failure};
  await assert.rejects(recoverRemoteSubmissions(f.options),error=>error===failure);
  assert.equal(first.status,'unknown');assert.equal(second.status,'reserved');assert.deepEqual(f.calls,[]);
});

test('startup awaits reconciliation after init and before constructing HTTP/websocket listeners',async()=>{
  const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8');
  const init=source.indexOf('await init();');
  const recovery=source.indexOf('await recoverRemoteSubmissions({db,save,observeJobStatus,observeProviderReplay});');
  const app=source.indexOf('const app = express()');
  assert.ok(init>=0&&recovery>init&&app>recovery);
  assert.equal(source.match(/await recoverRemoteSubmissions\(/g)?.length,1);
});
