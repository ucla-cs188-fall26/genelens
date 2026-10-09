import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createProjectArchive } from '../shared/project-archive.js';

test('archive import verifies integrity and retains snapshots without restoring provider execution', {timeout:30000}, async()=>{
  // The previous range included fetch-forbidden IRC ports (e.g.6667), on
  // which a healthy listening server can never pass the HTTP readiness probe.
  const dir=await mkdtemp(path.join(os.tmpdir(),'biolens-archive-')),port=60000+Math.floor(Math.random()*4000),base=`http://127.0.0.1:${port}/api`;
  const child=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT:String(port),BIOLENS_DATA:dir},stdio:'pipe'});
  let cookie='',logs='',probeError='';child.stderr.on('data',value=>logs+=value);child.stdout.on('data',value=>logs+=value);
  const request=async(route,body)=>{const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;return {status:response.status,body:await response.json()};};
  try{
    let ready=false;
    for(let i=0;i<100;i++){if(child.exitCode!==null)throw new Error(logs);try{const response=await fetch(base+'/health');if(response.ok){ready=true;break;}probeError=`HTTP ${response.status}`;}catch(error){probeError=`${error.message}: ${error.cause?.message||''}`;}await new Promise(resolve=>setTimeout(resolve,100));}
    assert.equal(ready,true,`${base}: ${probeError}\n${logs}`);
    await request('/auth/guest',{});
    const created=await request('/workspaces',{name:'Archive source'}),work=created.body;
    work.computationRuns=[{id:'historical',status:'submitted',input:{sequence:'ACGT'},output:{jobId:'remote-1'}}];
    work.alphafoldJobs=[{id:'remote-1',status:'running'}];
    work.computationPolicies=[{id:'policy',enabled:true}];
    const bundle=await createProjectArchive(work,{evidence:{tracks:[{id:'partial',status:'partial',features:[{value:0}]}]}});
    const imported=await request('/workspaces/import',bundle);
    assert.equal(imported.status,201,JSON.stringify(imported.body));
    assert.equal(imported.body.archivedSnapshots.sections.results.computations[0].id,'historical');
    assert.equal(imported.body.archivedSnapshots.sections.evidence.displayedSnapshot.tracks[0].features[0].value,0);
    assert.equal(imported.body.alphafoldJobs?.length||0,0);
    assert.equal(imported.body.computationPolicies?.length||0,0);
    assert.equal(imported.body.computationRuns?.length||0,0);
    const tampered=structuredClone(bundle);tampered.archive.sections.results.computations[0].status='completed';
    const rejected=await request('/workspaces/import',tampered);
    assert.equal(rejected.status,400);assert.match(rejected.body.error,/checksum mismatch/);
  }finally{if(child.exitCode===null){const stopped=once(child,'exit');child.kill();await stopped;}}
});
