import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, stat } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import os from 'node:os';
import { initialState } from '../shared/model.js';
import { createWorkspacePersistence } from '../server/workspace-persistence.js';
import {startupDiagnosticArgs} from './helpers/startup-diagnostic-args.js';
import {startupFixtureObservation} from './helpers/startup-fixture-observation.js';
async function startFixture(t,status) {
  const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-startup-')),file=path.join(directory,'workspaces.json');
  await writeFile(file,JSON.stringify({users:{},sessions:{},workspaces:{fixture:{id:'fixture',revision:0,events:[],state:initialState(),alphafoldJobs:[{id:'job',status}],proteinSearchJobs:[{id:'search',status}]}}}));
  const before=await stat(file);
  // Let the server atomically obtain a free port. A guessed port can belong to
  // another local service, whose health response may never arrive.
  const child=spawn(process.execPath,startupDiagnosticArgs(['server/index.js'],process.env),{env:{...process.env,PORT:'0',BIOLENS_DATA:directory},stdio:'pipe'});
  const observation=startupFixtureObservation({enabled:process.env.BIOLENS_SERVER_STARTUP_DIAGNOSTIC==='1',pid:child.pid,status});
  let errors='';child.stderr.on('data',chunk=>{errors+=chunk;observation.feed(chunk);});
  t.after(async()=>{if(child.pid&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}});
  const port=await new Promise((resolve,reject)=>{
    let output='';
    const finish=(error,port,outcome)=>{clearTimeout(timer);child.stdout.off('data',data);child.off('error',failed);child.off('exit',exited);observation.finish(outcome);error?reject(error):resolve(port);};
    const data=chunk=>{output+=chunk;const match=output.match(/BioLens server listening on http:\/\/[^\s:]+:(\d+)/);if(match)finish(null,Number(match[1]),'listening');};
    const failed=error=>finish(error,undefined,'spawn-error'),exited=(code,signal)=>finish(new Error(`Server exited before listening (${code??signal}): ${errors}`),undefined,'early-exit');
    const timer=setTimeout(()=>finish(new Error(`Server did not start: ${errors}`),undefined,'timeout'),5000);
    child.stdout.on('data',data);child.once('error',failed);child.once('exit',exited);
  });
  assert.ok((await fetch(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(2000)})).ok);
  return {file,before};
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
