import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {buildLineage} from '../server/build-lineage.js';

test('scientific Python dependency manifests participate in application source identity',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-dependency-lineage-'));
  try{
    await fs.mkdir(path.join(root,'ml'));await fs.mkdir(path.join(root,'research'));
    await fs.writeFile(path.join(root,'package.json'),' {"version":"1"}');
    await fs.writeFile(path.join(root,'ml','requirements.txt'),'numpy==1.0\n');
    await fs.writeFile(path.join(root,'research','pyproject.toml'),'[project]\nversion="1"\n');
    const before=buildLineage(root);
    await fs.writeFile(path.join(root,'ml','requirements.txt'),'numpy==2.0\n');
    const mlChanged=buildLineage(root);assert.notEqual(mlChanged.sourceTreeSha256,before.sourceTreeSha256);
    await fs.writeFile(path.join(root,'research','pyproject.toml'),'[project]\nversion="2"\n');
    assert.notEqual(buildLineage(root).sourceTreeSha256,mlChanged.sourceTreeSha256);
  }finally{await fs.rm(root,{recursive:true,force:true});}
});
