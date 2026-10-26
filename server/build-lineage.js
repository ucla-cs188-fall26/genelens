import {readFileSync,readdirSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {markStartupStage} from './startup-diagnostic.js';

const defaultRoot=fileURLToPath(new URL('../',import.meta.url));
// Deliberately excludes data, credentials, generated artifacts and user files.
const roots=['src','shared','server','ml','research/src'];
const files=['package.json','package-lock.json','vite.config.js','ml/requirements.txt','research/pyproject.toml'];
export const LINEAGE_INPUTS=Object.freeze({roots:Object.freeze([...roots]),files:Object.freeze([...files])});
export function buildLineage(root=defaultRoot) {
  const entries=[];
  function visit(relative){
    let children;try{children=readdirSync(path.join(root,relative),{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
    for(const child of children){if(child.isSymbolicLink()||child.name==='__pycache__'||child.name==='node_modules')continue;const name=relative+'/'+child.name;if(child.isDirectory())visit(name);else if(/\.(?:js|jsx|mjs|py|css|json)$/.test(name))entries.push(name);}
  }
  roots.forEach(visit);
  for(const file of files){try{statSync(path.join(root,file));entries.push(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
  markStartupStage('walk-end');
  const hash=createHash('sha256');let packageBytes;
  for(const name of entries.sort()){const bytes=readFileSync(path.join(root,name));hash.update(name+'\0'+bytes.length+'\0');hash.update(bytes);if(name==='package.json')packageBytes=bytes;}
  markStartupStage('hash-end');
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore'],windowsHide:true}).trim();
  let revision=null,sourceDirty=null;
  try{
    const gitRoot=git('rev-parse','--show-toplevel');
    markStartupStage('git-root-end');
    if(path.resolve(gitRoot).toLowerCase()===path.resolve(root).toLowerCase()){
      revision=git('rev-parse','HEAD');
      markStartupStage('git-head-end');
      sourceDirty=Boolean(git('status','--porcelain','--',...roots,...files));
      markStartupStage('git-status-end');
    }
  }catch{}
  // Version and manifest identity describe the SAME bytes from this invocation.
  // The fallback preserves the required-manifest error when discovery missed it.
  const version=JSON.parse((packageBytes??readFileSync(path.join(root,'package.json'))).toString('utf8')).version;
  return Object.freeze({name:'BioLens',version,revision,sourceDirty,sourceTreeSha256:hash.digest('hex'),sourceFiles:entries.length,identityScope:'application source and dependency lock; excludes datasets, weights, environment and external providers'});
}
