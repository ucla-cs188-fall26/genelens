import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const execute=promisify(execFile);
export const bundleFiles=['model-manifest.json','validation.json','numeric-parity.json','classifier.npz','GRCH37.sites','LICENSE'];
const defaultDirectory=fileURLToPath(new URL('./runtime-bundle/',import.meta.url));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function verifyBytes(files){
 const manifest=JSON.parse(files['model-manifest.json']),validation=JSON.parse(files['validation.json']),parity=JSON.parse(files['numeric-parity.json']);
 const model=manifest.model;
 if(!model||!['artifactSha256','validationSha256','paritySha256','markerOrderSha256'].every(key=>/^[a-f0-9]{64}$/.test(model[key])))throw new Error('Invalid declared model digests.');
 for(const [name,key] of [['classifier.npz','artifactSha256'],['validation.json','validationSha256'],['numeric-parity.json','paritySha256']])if(digest(files[name])!==model[key])throw new Error(`${name}: declared digest mismatch.`);
 const markers=files['GRCH37.sites'].toString('utf8').trim().split(/\r?\n/);
 if(markers.length!==23770||new Set(markers).size!==23770||digest(JSON.stringify(markers))!==model.markerOrderSha256)throw new Error('Marker identity/order mismatch.');
 if(validation.validated!==true||parity.numericRuntimeParityVerified!==true||parity.candidateValidationSha256!==model.validationSha256||validation.artifactSha256!==model.artifactSha256||parity.candidateArtifactSha256!==model.artifactSha256||parity.goldArtifactSha256!==validation.goldArtifactSha256||parity.identityReportSha256!==validation.identityReportSha256)throw new Error('Validation/parity hash chain mismatch.');
 return {model,files:Object.fromEntries(bundleFiles.map(name=>[name,{bytes:files[name].length,sha256:digest(files[name])}]))};
}

export async function verifyBundleCheckout(directory=defaultDirectory,{gitRef=null,repository=null}={}){
 const resolved=path.resolve(directory),working={};
 for(const name of bundleFiles){const target=path.join(resolved,name),info=await stat(target);if(!info.isFile()||info.size>8388608)throw new Error(`${name}: unsupported size/type.`);working[name]=await readFile(target);if(working[name].length>8388608)throw new Error(`${name}: byte bound exceeded.`);}
 const result={status:'verified',workingTree:verifyBytes(working),git:null};
 if(gitRef!==null){
  if(typeof gitRef!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(gitRef)||gitRef.includes('..'))throw new Error('Unsupported explicit Git ref.');
  const {stdout}=await execute('git',['rev-parse','--show-toplevel'],{cwd:repository||resolved,encoding:'utf8',windowsHide:true});
  const root=stdout.trim(),relative=path.relative(root,resolved).split(path.sep).join('/');
  if(relative==='..'||relative.startsWith('../')||path.isAbsolute(relative))throw new Error('Bundle is outside the declared Git repository.');
  const committed={};
  for(const name of bundleFiles){const {stdout:bytes}=await execute('git',['show',`${gitRef}:${relative?relative+'/':''}${name}`],{cwd:root,encoding:'buffer',maxBuffer:8388608,windowsHide:true});committed[name]=bytes;}
  result.git={ref:gitRef,...verifyBytes(committed)};
  for(const name of bundleFiles)if(!working[name].equals(committed[name]))throw new Error(`${name}: working-tree bytes differ from Git ${gitRef}; checkout normalization is unsafe.`);
 }
 return result;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);let directory=defaultDirectory,gitRef=null,repository=null;
 try{
  for(let index=0;index<args.length;index++){const flag=args[index];if(flag==='--git-ref'){gitRef=args[index+1]&&!args[index+1].startsWith('--')?args[++index]:'HEAD';continue;}const value=args[++index];if(!value)throw new Error('Missing explicit option value.');if(flag==='--directory')directory=value;else if(flag==='--repository')repository=value;else throw new Error('Unknown option.');}
  console.log(JSON.stringify(await verifyBundleCheckout(directory,{gitRef,repository}),null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
