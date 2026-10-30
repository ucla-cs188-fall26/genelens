import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {buildLineage} from '../server/build-lineage.js';
import {buildLineageAsync} from '../server/build-lineage-async.js';

test('asynchronous startup lineage preserves complete synchronous identity across source changes',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-async-lineage-'));
 try{
  for(const dir of ['src/nested','shared','server','ml','research/src','data','src/node_modules'])await fs.mkdir(path.join(root,dir),{recursive:true});
  const inputs={'package.json':'{"version":"1.0"}','package-lock.json':'LOCK\0BYTES','src/nested/z.jsx':'export default "λ";','shared/a.js':'A','server/b.mjs':'B','ml/c.py':'C','research/src/d.py':'D','ml/requirements.txt':'numpy==1','research/pyproject.toml':'[project]','data/ignored.json':'private','src/node_modules/ignored.js':'ignored'};
  for(const [name,bytes]of Object.entries(inputs))await fs.writeFile(path.join(root,name),bytes);
  assert.deepEqual(await buildLineageAsync(root),buildLineage(root));
  const before=await buildLineageAsync(root);assert.equal(before.sourceFiles,9);assert.equal(Object.isFrozen(before),true);
  await fs.writeFile(path.join(root,'src/nested/z.jsx'),'export default "changed";');
  const changed=await buildLineageAsync(root);assert.notEqual(changed.sourceTreeSha256,before.sourceTreeSha256);assert.deepEqual(changed,buildLineage(root));
  await fs.writeFile(path.join(root,'package.json'),'{"version":"2.0"}');
  const updated=await buildLineageAsync(root);assert.equal(updated.version,'2.0');assert.deepEqual(updated,buildLineage(root));
  await fs.unlink(path.join(root,'ml/requirements.txt'));assert.deepEqual(await buildLineageAsync(root),buildLineage(root));
  await fs.writeFile(path.join(root,'package.json'),'invalid');await assert.rejects(buildLineageAsync(root),SyntaxError);assert.throws(()=>buildLineage(root),SyntaxError);
  await fs.unlink(path.join(root,'package.json'));await assert.rejects(buildLineageAsync(root),{code:'ENOENT'});assert.throws(()=>buildLineage(root),{code:'ENOENT'});
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('startup reads at most four buffers concurrently and hashes every occurrence in sorted order',async()=>{
 const key='__lineageAsyncBound',reads=[],commands=[];let active=0,maximum=0;
 globalThis[key]={
  readFile:async name=>{reads.push(name);active++;maximum=Math.max(maximum,active);await new Promise(resolve=>queueMicrotask(resolve));active--;return Buffer.from(name.endsWith('package.json')?'{"version":"bounded"}':name);},
  readdir:async name=>path.relative('/fixture',name)==='src'?Array.from({length:9},(_,i)=>({name:`${8-i}.js`,isSymbolicLink:()=>false,isDirectory:()=>false})):[],
  stat:async name=>{if(!name.endsWith('package.json'))throw Object.assign(Error('missing'),{code:'ENOENT'});},
  execFile:(command,args,options,callback)=>{commands.push({command,args,options});callback(null,args[1]==='--show-toplevel'?'/different-root\nSIMULATED-parent-head':'unused');}
 };
 try{
  const url=new URL('../server/build-lineage-async.js',import.meta.url);
  let source=await fs.readFile(url,'utf8');
  source=source.replace("import {readFile,readdir,stat} from 'node:fs/promises';",`const {readFile,readdir,stat}=globalThis.${key};`).replace("import {execFile} from 'node:child_process';",`const {execFile}=globalThis.${key};`);
  source=source.replace(/from '(\.\/[^']+)'/g,(_,name)=>`from '${new URL(name,url).href}'`);
  const {buildLineageAsync:actual}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const result=await actual('/fixture');
  assert.equal(maximum,4);assert.equal(active,0);assert.equal(reads.length,10);assert.equal(new Set(reads).size,10);assert.equal(result.sourceFiles,10);assert.equal(result.version,'bounded');
  assert.deepEqual(reads.map(name=>path.relative('/fixture',name).replaceAll('\\','/')),['package.json',...Array.from({length:9},(_,i)=>`src/${i}.js`)]);
  assert.equal(commands.length,1);assert.deepEqual(commands[0].args,['rev-parse','--show-toplevel','--verify','HEAD']);assert.equal(commands[0].options.windowsHide,true);assert.equal(result.revision,null);assert.equal(result.sourceDirty,null);
 }finally{delete globalThis[key];}
});
