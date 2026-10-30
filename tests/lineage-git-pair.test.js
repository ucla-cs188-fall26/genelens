import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildLineage} from '../server/build-lineage.js';
import {buildLineageAsync} from '../server/build-lineage-async.js';
import {readLineageGitPair} from '../server/lineage-git-pair.js';

const inputs={roots:['src'],files:['package.json']};
test('combined successful lookup preserves scoped status and revision on status failure',async()=>{
 const root=path.resolve('SIMULATED-lineage'),calls=[],marks=[];
 const result=await readLineageGitPair(root,async(...args)=>{calls.push(args);if(args[0]==='status')throw Error('SIMULATED status failure');return root+'\nSIMULATED-head';},inputs,stage=>marks.push(stage));
 assert.deepEqual(result,{revision:'SIMULATED-head',sourceDirty:null});
 assert.deepEqual(calls,[['rev-parse','--show-toplevel','--verify','HEAD'],['status','--porcelain','--','src','package.json']]);
 assert.deepEqual(marks,['git-root-end','git-head-end']);
});
test('combined partial failure falls back to original ordered root and HEAD behavior',async()=>{
 const root=path.resolve('SIMULATED-lineage'),calls=[],marks=[];
 const result=await readLineageGitPair(root,async(...args)=>{calls.push(args);if(args.length===2&&args[1]==='--show-toplevel')return root;const failure=Error('SIMULATED unborn');failure.stdout=root+'\n';throw failure;},inputs,stage=>marks.push(stage));
 assert.deepEqual(result,{revision:null,sourceDirty:null});
 assert.deepEqual(calls,[['rev-parse','--show-toplevel','--verify','HEAD'],['rev-parse','--show-toplevel'],['rev-parse','HEAD']]);
 assert.deepEqual(marks,['git-root-end']);
});
test('root mismatch never publishes combined parent HEAD or requests status',async()=>{
 const calls=[];
 const result=await readLineageGitPair(path.resolve('SIMULATED-child'),async(...args)=>{calls.push(args);return path.resolve('SIMULATED-parent')+'\nSIMULATED-head';},inputs);
 assert.deepEqual(result,{revision:null,sourceDirty:null});assert.equal(calls.length,1);
});
test('combined parser preserves internal newline in repository identity',async()=>{
 const root=path.resolve('SIMULATED\nlineage');
 const result=await readLineageGitPair(root,async(...args)=>args[0]==='status'?'':root+'\nSIMULATED-head',inputs);
 assert.deepEqual(result,{revision:'SIMULATED-head',sourceDirty:false});
});
test('actual temporary Git repositories retain original complete lineage for clean, dirty, nested, unborn, detached and worktree cases',async()=>{
 const temporary=await mkdtemp(path.join(tmpdir(),'biolens-git-pair-'));
 const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
 async function fixture(root){await mkdir(path.join(root,'src'),{recursive:true});await writeFile(path.join(root,'package.json'),'{"name":"SIMULATED-lineage","version":"1.2.3"}\n');await writeFile(path.join(root,'src','sample.js'),Buffer.from([0,10,255,13,65]));}
 async function same(root,label){const original=buildLineage(root),candidate=await buildLineageAsync(root);assert.deepEqual(candidate,original,label);return candidate;}
 try{
  const repo=path.join(temporary,'repository with spaces');await fixture(repo);git(repo,'init');git(repo,'config','user.name','SIMULATED');git(repo,'config','user.email','simulated@example.invalid');
  const unborn=await same(repo,'unborn');assert.equal(unborn.revision,null);assert.equal(unborn.sourceDirty,null);
  git(repo,'add','.');git(repo,'commit','-m','SIMULATED initial');const clean=await same(repo,'clean');assert.equal(clean.sourceDirty,false);assert.ok(clean.revision);
  await writeFile(path.join(repo,'src','sample.js'),'SIMULATED scoped dirty\n');assert.equal((await same(repo,'scoped dirty')).sourceDirty,true);
  git(repo,'checkout','--','src/sample.js');await writeFile(path.join(repo,'outside.txt'),'SIMULATED outside scope');assert.equal((await same(repo,'unscoped dirty')).sourceDirty,false);
  const nested=path.join(repo,'nested');await fixture(nested);const parent=await same(nested,'parent repository mismatch');assert.equal(parent.revision,null);assert.equal(parent.sourceDirty,null);
  git(repo,'checkout','--detach','HEAD');assert.equal((await same(repo,'detached')).revision,clean.revision);
  const linked=path.join(temporary,'linked worktree');git(repo,'worktree','add','--detach',linked,'HEAD');assert.equal((await same(linked,'linked worktree')).revision,clean.revision);
  git(repo,'worktree','remove',linked);
  const plain=path.join(temporary,'not repository');await fixture(plain);const absent=await same(plain,'not repository');assert.equal(absent.revision,null);assert.equal(absent.sourceDirty,null);
 }finally{await rm(temporary,{recursive:true,force:true});}
});
