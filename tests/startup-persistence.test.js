import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, stat } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import os from 'node:os';
import { initialState } from '../shared/model.js';
import { createWorkspacePersistence } from '../server/workspace-persistence.js';
async function startFixture(t,status) {
  const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-startup-')),file=path.join(directory,'workspaces.json');
  await writeFile(file,JSON.stringify({users:{},sessions:{},workspaces:{fixture:{id:'fixture',revision:0,events:[],state:initialState(),alphafoldJobs:[{id:'job',status}],proteinSearchJobs:[{id:'search',status}]}}}));
  const before=await stat(file), port=50000+Math.floor(Math.random()*9000);
  const child=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT:String(port),BIOLENS_DATA:directory},stdio:'pipe'});
  let errors='';child.stderr.on('data',chunk=>errors+=chunk);
  t.after(async()=>{if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}});
  for(let attempt=0;attempt<100;attempt++){
    try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok)return {file,before};}catch{}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw new Error(`Server did not start: ${errors}`);
}
test('clean startup does not rewrite an unchanged database',async t=>{
  const {file,before}=await startFixture(t,'completed');
  assert.equal((await stat(file)).mtimeMs,before.mtimeMs);
});
test('startup still persists interrupted remote submissions before listening',async t=>{
  const {file}=await startFixture(t,'submitting'),database=await createWorkspacePersistence({directory:path.dirname(file)}).load();
  assert.equal(database.workspaces.fixture.alphafoldJobs[0].status,'failed');
  assert.equal(database.workspaces.fixture.proteinSearchJobs[0].status,'failed');
});
