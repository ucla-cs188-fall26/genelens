import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {buildLineage} from '../server/build-lineage.js';
import {createAnalysisRun,restoreComputationManifest} from '../shared/analysis-run.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {initialState} from '../shared/model.js';

test('source identity is reproducible without Git and changes with code, not user data',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-lineage-'));
  try{
    await fs.mkdir(path.join(root,'src'));await fs.mkdir(path.join(root,'data'));
    await fs.writeFile(path.join(root,'package.json'),JSON.stringify({version:'1.2.3'}));
    await fs.writeFile(path.join(root,'src','example.js'),'export const value=1;');
    const first=buildLineage(root);assert.equal(first.revision,null);assert.equal(first.version,'1.2.3');assert.match(first.sourceTreeSha256,/^[a-f0-9]{64}$/);
    assert.deepEqual(buildLineage(root),first);
    await fs.writeFile(path.join(root,'data','private.json'),'sensitive user data');assert.deepEqual(buildLineage(root),first);
    await fs.writeFile(path.join(root,'src','example.js'),'export const value=2;');assert.notEqual(buildLineage(root).sourceTreeSha256,first.sourceTreeSha256);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('run/export snapshots preserve producer lineage; legacy restore never attributes current build',async()=>{
  const key=Symbol.for('biolens.application-lineage'),previous=globalThis[key];
  try{
    globalThis[key]={name:'BioLens',revision:'producer-a',sourceTreeSha256:'a'.repeat(64)};
    const pending=createAnalysisRun({module:'example',input:{value:1},scope:'scenario'});
    globalThis[key].revision='producer-b';const run=await pending;
    assert.equal(run.application.revision,'producer-a');assert.equal(Object.isFrozen(run.application),true);
    const state=initialState();state.analyses=[{id:run.id,manifest:run}];
    const archive=await createProjectArchive({id:'example',revision:0,state,initial:state,events:[]});
    assert.equal(archive.archive.sections.application.revision,'producer-b');
    assert.equal(archive.archive.sections.results.recorded[0].manifest.application.revision,'producer-a');
    assert.equal(await verifyProjectArchive(archive),true);
    const record={id:'old',action:'research',input:{},status:'completed',createdAt:0,updatedAt:1,output:{}};
    assert.equal((await restoreComputationManifest(record)).application.status,'unknown-legacy-run');
    record.application={revision:'historical'};
    assert.equal((await restoreComputationManifest(record)).application.revision,'historical');
  }finally{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;}
});
