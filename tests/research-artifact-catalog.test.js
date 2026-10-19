import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {RESEARCH_ARTIFACT_SETS,researchArtifactEntry,researchArtifactUrl} from '../shared/research-artifact-catalog.js';
import {artifactPath,researchArtifacts} from '../server/research.js';

async function removeFixtureDirectory(directory){
 const absolute=path.resolve(directory),parent=path.resolve(os.tmpdir());
 if(path.dirname(absolute)!==parent||!path.basename(absolute).startsWith('biolens-artifact-'))throw Error('Refusing cleanup outside generated artifact fixture leaf.');
 const stat=await fs.lstat(absolute);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Refusing redirected fixture cleanup.');
 await fs.rm(absolute,{recursive:true,force:true});
}

test('publication catalog has unique safe explicit sets/files and honest provenance',()=>{
 const ids=new Set();
 for(const set of RESEARCH_ARTIFACT_SETS){
  assert(!ids.has(set.id));ids.add(set.id);
  assert.match(set.id,/^[a-z0-9-]+$/);assert(set.files.includes(set.manifest));
  assert.equal(new Set(set.files).size,set.files.length);
  for(const name of set.files){assert.match(name,/^[a-z0-9_]+\.(csv|json|png|pdf)$/);assert.equal(researchArtifactEntry(set.id,name).set,set);}
  assert(set.modelVersion&&set.source&&set.limitations);
 }
 assert.equal(researchArtifactEntry('legacy-rare','rare_manifest.json').set.status,'legacy');
 assert.match(researchArtifactUrl(researchArtifactEntry('rare-v4-f6877fd','rare_manifest.json').set,'rare_manifest.json'),/artifact-sets\/rare-v4-f6877fd\//);
});

test('only declared artifacts are resolved; original root URLs stay valid',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-artifact-test-'));
 try{
  await fs.mkdir(path.join(directory,'rare-v4-f6877fd'));
  for(const file of ['rare_manifest.json','rare-v4-f6877fd/rare_manifest.json','rare-v4-f6877fd/rare_benchmarks.csv','secret.json'])await fs.writeFile(path.join(directory,file),'{}');
  const list=await researchArtifacts(directory);
  assert.equal(list.length,3);assert(list.every(file=>file.valueKind==='simulated'));
  const current=list.find(file=>file.setId==='rare-v4-f6877fd');
  assert.equal(current.modelVersion,'cumulative-evidence-review-v2');assert.match(current.manifestUrl,/artifact-sets/);
  const legacy=list.find(file=>file.status==='legacy');assert.equal(legacy.url,'/api/research/artifacts/rare_manifest.json');
  assert.equal(await artifactPath('rare_manifest.json',null,directory),path.join(directory,'rare_manifest.json'));
  for(const name of ['../secret.json','%2e%2e%2fsecret.json','secret.json','rare-v4-f6877fd/rare_manifest.json','C:\\secret.json'])await assert.rejects(artifactPath(name,null,directory));
  await assert.rejects(artifactPath('rare_manifest.json','unknown',directory));
  await assert.rejects(artifactPath('nanopore_manifest.json','rare-v4-f6877fd',directory));
 }finally{await removeFixtureDirectory(directory);}
});

test('junction/symlink artifact-set and redirected ancestor are rejected',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-artifact-link-test-'));
 const outside=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-artifact-outside-'));
 try{
  await fs.writeFile(path.join(outside,'rare_manifest.json'),'{}');
  await fs.symlink(outside,path.join(directory,'rare-v4-f6877fd'),'junction');
  await assert.rejects(artifactPath('rare_manifest.json','rare-v4-f6877fd',directory),/Redirected/);
  await assert.rejects(researchArtifacts(directory),/Redirected/);
  await assert.rejects(artifactPath('rare_manifest.json',null,path.join(directory,'rare-v4-f6877fd')),/Redirected/);
 }finally{
  // Remove only the known link before cleaning our verified, generated leaves.
  await fs.unlink(path.join(directory,'rare-v4-f6877fd')).catch(()=>{});
  await removeFixtureDirectory(directory);await removeFixtureDirectory(outside);
 }
});

test('declared file cannot be a directory',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-artifact-type-test-'));
 try{await fs.mkdir(path.join(directory,'rare_manifest.json'));await assert.rejects(artifactPath('rare_manifest.json',null,directory),/file type/);}
 finally{await removeFixtureDirectory(directory);}
});
