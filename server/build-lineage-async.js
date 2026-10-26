import {readFile,readdir,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {LINEAGE_INPUTS} from './build-lineage.js';
import {markStartupStage} from './startup-diagnostic.js';

// Startup still waits for the complete identity. At most four source buffers are
// read concurrently; hash order and scope match the synchronous archive API.
export async function buildLineageAsync(root=fileURLToPath(new URL('../',import.meta.url))){
 const entries=[];
 async function visit(relative){
  let children;try{children=await readdir(path.join(root,relative),{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
  for(const child of children){if(child.isSymbolicLink()||child.name==='__pycache__'||child.name==='node_modules')continue;const name=relative+'/'+child.name;if(child.isDirectory())await visit(name);else if(/\.(?:js|jsx|mjs|py|css|json)$/.test(name))entries.push(name);}
 }
 for(const relative of LINEAGE_INPUTS.roots)await visit(relative);
 for(const file of LINEAGE_INPUTS.files){try{await stat(path.join(root,file));entries.push(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
 markStartupStage('walk-end');
 const hash=createHash('sha256');let packageBytes;
 entries.sort();
 for(let offset=0;offset<entries.length;offset+=4){
  const names=entries.slice(offset,offset+4),buffers=await Promise.all(names.map(name=>readFile(path.join(root,name))));
  for(let index=0;index<names.length;index++){const name=names[index],bytes=buffers[index];hash.update(name+'\0'+bytes.length+'\0');hash.update(bytes);if(name==='package.json')packageBytes=bytes;}
 }
 markStartupStage('hash-end');
 const git=(...args)=>new Promise((resolve,reject)=>execFile('git',args,{cwd:root,encoding:'utf8',windowsHide:true},(error,stdout)=>error?reject(error):resolve(stdout.trim())));
 let revision=null,sourceDirty=null;
 try{
  const gitRoot=await git('rev-parse','--show-toplevel');markStartupStage('git-root-end');
  if(path.resolve(gitRoot).toLowerCase()===path.resolve(root).toLowerCase()){
   revision=await git('rev-parse','HEAD');markStartupStage('git-head-end');
   sourceDirty=Boolean(await git('status','--porcelain','--',...LINEAGE_INPUTS.roots,...LINEAGE_INPUTS.files));markStartupStage('git-status-end');
  }
 }catch{}
 const version=JSON.parse((packageBytes??await readFile(path.join(root,'package.json'))).toString('utf8')).version;
 return Object.freeze({name:'BioLens',version,revision,sourceDirty,sourceTreeSha256:hash.digest('hex'),sourceFiles:entries.length,identityScope:'application source and dependency lock; excludes datasets, weights, environment and external providers'});
}
