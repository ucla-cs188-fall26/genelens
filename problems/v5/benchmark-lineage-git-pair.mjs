import {execFile} from 'node:child_process';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {readLineageGitPair} from '../../server/lineage-git-pair.js';
import {LINEAGE_INPUTS} from '../../server/build-lineage.js';

// Diagnostic-only, sequential ABBA measurements of real Git processes. No server,
// health test, source-read concurrency, identity scope or deadline is modified.
const root=process.cwd();
async function measure(mode){
 let processes=0;
 const git=(...args)=>{processes++;return new Promise((resolve,reject)=>execFile('git',args,{cwd:root,encoding:'utf8',windowsHide:true},(error,stdout)=>error?reject(error):resolve(stdout.trim())));};
 const started=performance.now();let value;
 if(mode==='combined')value=await readLineageGitPair(root,git,LINEAGE_INPUTS);
 else{
  let revision=null,sourceDirty=null;
  try{const actual=await git('rev-parse','--show-toplevel');if(path.resolve(actual).toLowerCase()===path.resolve(root).toLowerCase()){revision=await git('rev-parse','HEAD');sourceDirty=Boolean(await git('status','--porcelain','--',...LINEAGE_INPUTS.roots,...LINEAGE_INPUTS.files));}}catch{}
  value={revision,sourceDirty};
 }
 return {mode,ms:performance.now()-started,processes,value};
}
const samples=[];let expected;
for(let round=0;round<4;round++)for(const mode of ['separate','combined','combined','separate']){
 const sample=await measure(mode);expected??=sample.value;assert.deepEqual(sample.value,expected);const {value,...safe}=sample;samples.push(safe);
}
const median=values=>{const ordered=[...values].sort((a,b)=>a-b);return(ordered[3]+ordered[4])/2;};
console.log(JSON.stringify({observationOnly:true,conditions:'sequential real Git ABBA; warm uncontrolled filesystem; no startup/full-contention acceptance',equalIdentity:true,samples,medianMs:{separate:median(samples.filter(x=>x.mode==='separate').map(x=>x.ms)),combined:median(samples.filter(x=>x.mode==='combined').map(x=>x.ms))}}));
