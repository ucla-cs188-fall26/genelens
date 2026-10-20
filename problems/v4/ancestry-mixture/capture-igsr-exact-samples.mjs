// Explicit metadata observation only. No cohort/model authority or retries.
import {mkdir,open,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {IGSR_EXACT_IDS,readIgsrExactSample} from './read-igsr-exact-sample.mjs';

const ROOT='D:/BioLens-Verification-Archive';
async function publish(file,bytes){
 const handle=await open(file,'wx',0o600);
 try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
}

export async function captureIgsrExactSamples(name,{fetchImpl}={}){
 if(typeof name!=='string'||!/^igsr-exact-[a-zA-Z0-9-]{1,80}(?![\s\S])/.test(name))throw Error('An explicit fresh igsr-exact capture name is required');
 if(typeof fetchImpl!=='function')throw Error('Explicit metadata transport is required');
 // Resolve the existing archive before creating only our fixed metadata child.
 // This is ordinary artifact publication, not a trusted execution-path proof.
 const archive=await realpath(ROOT),parent=path.join(archive,'metadata');
 await mkdir(parent,{recursive:true});
 const resolvedParent=await realpath(parent);
 if(path.relative(archive,resolvedParent)!=='metadata')throw Error('Metadata output parent resolves outside the intended archive child');
 const directory=path.join(resolvedParent,name);await mkdir(directory);
 const results=[];
 for(const id of IGSR_EXACT_IDS){
  let observation,error=null;
  try{observation=await readIgsrExactSample(id,{fetchImpl});}
  catch(failure){observation=failure.observation??null;error=String(failure.message??'Metadata observation failed').slice(0,2000);}
  let receipt;
  if(observation){
   const {rawBytes,...provenance}=observation,rawFile=id+'.raw';
   await publish(path.join(directory,rawFile),rawBytes);
   receipt={...provenance,rawFile,error};
  }else receipt={requestedId:id,error,scientificAcceptance:false};
  const bytes=Buffer.from(JSON.stringify(receipt,null,2)+'\n');
  if(bytes.length>131072)throw Error('Metadata observation receipt exceeds its publication bound');
  await publish(path.join(directory,id+'.json'),bytes);
  results.push({requestedId:id,parsed:!!observation?.metadata,error,rawBytes:observation?.retainedBytes??0,sha256:observation?.sha256??null});
 }
 const summary={schema:'biolens-igsr-exact-metadata-capture/1',directory,results,scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false,fitApproved:false};
 await publish(path.join(directory,'summary.json'),Buffer.from(JSON.stringify(summary,null,2)+'\n'));
 return summary;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3)throw Error('Usage: node capture-igsr-exact-samples.mjs igsr-exact-<fresh-name>');
 const summary=await captureIgsrExactSamples(process.argv[2],{fetchImpl:fetch});
 process.stdout.write(JSON.stringify(summary,null,2)+'\n');
 if(summary.results.some(result=>!result.parsed))process.exitCode=1;
}
