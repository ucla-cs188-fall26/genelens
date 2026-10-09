import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {startTraining,cancelTraining} from '../server/training.js';
import {alphaFoldConfig,cancelAlphaFoldJob,pollAlphaFoldJob} from '../server/alphafold.js';
import {reconcileComputationJob} from '../server/computation-policy.js';

test('AF3 cancellation requires declared capability and exact backend; ambiguous cancellation never resubmits',async()=>{
  const oldUrl=process.env.BIOLENS_AF3_URL,oldFlag=process.env.BIOLENS_AF3_CANCEL_SUPPORTED;
  process.env.BIOLENS_AF3_URL='http://127.0.0.1:9909';delete process.env.BIOLENS_AF3_CANCEL_SUPPORTED;
  const job={id:'local',remoteId:'original-remote',status:'running',backendKey:crypto.createHash('sha256').update(process.env.BIOLENS_AF3_URL).digest('hex')},workspace={id:'w',alphafoldJobs:[job],computationRuns:[{id:'run',jobId:'local',status:'submitted'}]};
  let calls=0,saves=0;
  const persist=async()=>{saves++;reconcileComputationJob(workspace,job);};
  try{
    assert.equal(alphaFoldConfig().cancellationSupported,false);
    await assert.rejects(cancelAlphaFoldJob(workspace,job.id,persist),/not declared/);
    process.env.BIOLENS_AF3_CANCEL_SUPPORTED='true';
    process.env.BIOLENS_AF3_URL='http://127.0.0.1:9910';await assert.rejects(cancelAlphaFoldJob(workspace,job.id,persist),/original/);
    process.env.BIOLENS_AF3_URL='http://127.0.0.1:9909';
    const fetcher=async(url,options)=>{calls++;assert.ok(saves>0);assert.equal(url,'http://127.0.0.1:9909/jobs/original-remote/cancel');assert.equal(options.method,'POST');throw new Error('timeout');};
    await Promise.all([cancelAlphaFoldJob(workspace,job.id,persist,fetcher),cancelAlphaFoldJob(workspace,job.id,persist,fetcher)]);
    assert.equal(calls,1);assert.equal(job.status,'running');assert.equal(job.cancellation.status,'unknown');assert.equal(workspace.computationRuns[0].status,'submitted');
    await cancelAlphaFoldJob(workspace,job.id,persist,fetcher);assert.equal(calls,1);
    await pollAlphaFoldJob(workspace,job.id,persist,async()=>Response.json({status:'cancelled'}));
    assert.equal(job.status,'cancelled');assert.equal(job.cancellation.status,'confirmed');assert.equal(workspace.computationRuns[0].status,'cancelled');
    const racing={...job,id:'race',remoteId:'race-remote',status:'running',cancellation:null,lastPolledAt:0};workspace.alphafoldJobs.push(racing);
    let releasePoll;const poll=pollAlphaFoldJob(workspace,racing.id,async()=>{},()=>new Promise(resolve=>releasePoll=resolve));
    await cancelAlphaFoldJob(workspace,racing.id,async()=>{},async()=>Response.json({status:'cancelled'}));
    releasePoll(Response.json({status:'running'}));await poll;assert.equal(racing.status,'cancelled');
  }finally{if(oldUrl===undefined)delete process.env.BIOLENS_AF3_URL;else process.env.BIOLENS_AF3_URL=oldUrl;if(oldFlag===undefined)delete process.env.BIOLENS_AF3_CANCEL_SUPPORTED;else process.env.BIOLENS_AF3_CANCEL_SUPPORTED=oldFlag;}
});

test('local cancellation persists intent before terminating only its owned process; confirmation requires exit',async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-cancel-'));let control,rejectRun,resolveDone;
  const completed=new Promise(resolve=>resolveDone=resolve),child={pid:12345};
  const job=await startTraining(crypto.randomUUID(),{pairs:[{function:'one',dna:'ACGT'},{function:'two',dna:'TGCA'}]},resolveDone,undefined,{directory,processJob:(_command,_dir,_config,_progress,_timeout,value)=>{control=value;control.child=child;return new Promise((_resolve,reject)=>rejectRun=reject);}});
  await assert.rejects(cancelTraining('another-workspace',job.id),/not found/);
  let saved=false,stops=0;
  await assert.rejects(cancelTraining(job.workspaceId,job.id,async()=>{throw new Error('disk full');},async()=>{stops++;}),/disk full/);
  assert.equal(stops,0);assert.equal(job.status,'loading');assert.equal(control.cancelRequested,false);
  const result=await cancelTraining(job.workspaceId,job.id,async snapshot=>{assert.equal(snapshot.status,'cancelling');saved=true;},async target=>{assert.equal(saved,true);assert.equal(target,child);stops++;});
  assert.equal(result.status,'cancelling');assert.equal(result.cancellation.status,'requested');
  await cancelTraining(job.workspaceId,job.id,async()=>{},async()=>{stops++;});assert.equal(stops,1);
  rejectRun(Object.assign(new Error('Owned process exited'),{cancelled:true}));
  const terminal=await completed;assert.equal(terminal.status,'cancelled');assert.equal(terminal.manifest.status,'cancelled');assert.equal(terminal.cancellation.status,'confirmed');
  assert.deepEqual(terminal.statusHistory.map(entry=>entry.status),['loading','cancelling','cancelled']);
});
