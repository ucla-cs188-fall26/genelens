// Explicit interpreter selection and evidence only; no installs, retry, timeout,
// test filtering, thresholds or build commands. Root schedules actual execution.
import path from 'node:path';
import {readFile,lstat,mkdir,open,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {resolveBrowserPython} from './resolve-browser-python.mjs';

export const UNIT_COMMAND=Object.freeze(['--test','tests/*.test.js']);
const ARCHIVE='D:/BioLens-Verification-Archive',ENV_KEYS=['BIOLENS_PYTHON','TEMP','TMP'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function requireFullUnitScript(manifest){if(manifest?.scripts?.test!=='node --test tests/*.test.js')throw Error('Reviewed full npm test script changed; refusing altered selection');}
export async function withUnitEnvironment(python,temp,run){
 const prior=Object.fromEntries(ENV_KEYS.map(key=>[key,Object.hasOwn(process.env,key)?process.env[key]:undefined]));
 try{process.env.BIOLENS_PYTHON=python;process.env.TEMP=temp;process.env.TMP=temp;return await run();}
 finally{for(const key of ENV_KEYS){if(prior[key]===undefined)delete process.env[key];else process.env[key]=prior[key];}}
}
async function noReparseAncestors(target){
 for(let current=target;;current=path.dirname(current)){
  try{if((await lstat(current)).isSymbolicLink())throw Error('Reparse evidence path');}catch(error){if(error.code!=='ENOENT')throw error;}
  if(path.dirname(current)===current)break;
 }
}
export async function launchNode(command,args,{cwd,env,log},spawnChild=spawn){
 const child=spawnChild(command,args,{cwd,env,windowsHide:true,shell:false,stdio:['ignore',log.fd,log.fd]});
 // A spawn error precedes close. Keep the log descriptor held until close,
 // rather than publishing/closing while the child's stdio is still settling.
 return await new Promise((resolve,reject)=>{let failure;child.once('error',error=>{failure??=error;});child.once('close',(exitCode,signal)=>failure?reject(failure):resolve({exitCode,signal}));});
}
// Non-CLI overrides are synthetic test seams only: they neither establish root
// authority nor certify an executable's contents. CLI always uses fixed D root.
export async function runUnitVerification({repository,pythonExecutable,output},{archiveRoot=ARCHIVE,launch=launchNode}={}){
 if(typeof repository!=='string'||!path.isAbsolute(repository)||typeof output!=='string'||!path.isAbsolute(output))throw Error('Absolute repository and fresh evidence output required');
 const repo=path.resolve(repository),destination=path.resolve(output),archive=path.resolve(archiveRoot),relative=path.relative(archive,destination);
 if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Fresh output must be beneath the evidence archive');
 const python=await resolveBrowserPython(pythonExecutable); // Never choose py, PATH Python or a local venv fallback.
 const packageBytes=await readFile(path.join(repo,'package.json'));requireFullUnitScript(JSON.parse(packageBytes));
 const selectedPython=await lstat(python),nodeBytes=await readFile(process.execPath),startedAt=new Date().toISOString();
 await noReparseAncestors(destination);await mkdir(destination); // Exclusive; existing output is never reused.
 const temp=path.join(destination,'temp');await mkdir(temp);
 const logPath=path.join(destination,'test.log'),log=await open(logPath,'wx'),before=Object.fromEntries(ENV_KEYS.map(key=>[key,process.env[key]??null]));
 const receipt={schema:'biolens-explicit-python-unit-verification/1',acceptanceEligible:false,repository:repo,startedAt,python:{path:python,bytes:selectedPython.size,selection:'explicit BIOLENS_PYTHON; interpreter not executed or version-certified by launcher'},node:{path:process.execPath,version:process.version,sha256:sha(nodeBytes)},command:{executable:process.execPath,args:[...UNIT_COMMAND],npmScript:'node --test tests/*.test.js'},packageSha256:sha(packageBytes),sourceIdentityScope:'Package manifest only; repository commit and full source tree require independent caller verification.',log:logPath,temp,callerEnvironment:before,exitCode:null,signal:null,passed:false};
 let primary;
 try{Object.assign(receipt,await withUnitEnvironment(python,temp,()=>launch(process.execPath,[...UNIT_COMMAND],{cwd:repo,env:{...process.env},log})));receipt.passed=receipt.exitCode===0&&receipt.signal===null;}
 catch(error){primary=error;receipt.error=String(error?.message||error).slice(0,2048);}
 finally{
  try{await log.close();}catch(error){if(!primary)primary=error;}receipt.finishedAt=new Date().toISOString();receipt.environmentRestored=ENV_KEYS.every(key=>(process.env[key]??null)===before[key]);
  if(primary){receipt.error=String(primary?.message||primary).slice(0,2048);receipt.passed=false;}
  if(!receipt.environmentRestored)receipt.passed=false;
  try{await writeFile(path.join(destination,'result.json'),JSON.stringify(receipt,null,2),{flag:'wx'});}catch(error){if(!primary)primary=error;}
 }
 if(primary)throw primary;
 if(!receipt.passed||!receipt.environmentRestored)throw Error('Full unit verification failed; original evidence retained at '+destination);
 return receipt;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 try{const {values}=parseArgs({options:{repository:{type:'string'},'python-executable':{type:'string'},output:{type:'string'}},strict:true,allowPositionals:false});await runUnitVerification({repository:values.repository,pythonExecutable:values['python-executable'],output:values.output});}
 catch(error){console.error(String(error?.message||error));process.exitCode=1;}
}
