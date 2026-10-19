import {open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {inspectTechnicalCrosswalk,TECHNICAL_LIMITS} from './inspect-technical-crosswalk.mjs';

// Local, fixed-input metadata inspection only. No network, acquisition, writes,
// filtering, donor adjudication, genotype access or model training.
const rawPath='D:/BioLens-Verification-Archive/technical-crosswalk-acquisition-v1/sequence.index.tsv';
const authorityUrl=new URL('./technical-crosswalk-root-reviewed-authority-v1.json',import.meta.url);
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].map(String).join(':');

async function boundedRead(path,limit){
 const handle=await open(path,'r');
 try{
  const before=await handle.stat({bigint:true});
  if(!before.isFile()||before.size>BigInt(limit))throw Error('Input type/byte bound failed: '+path);
  // Read through the already inspected handle; reject growth rather than using
  // an unbounded readFile after a path-only size check.
  const bytes=Buffer.alloc(Number(before.size)),extra=Buffer.alloc(1);let offset=0;
  while(offset<bytes.length){const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);if(!bytesRead)throw Error('Input shrank while reading');offset+=bytesRead;}
  if((await handle.read(extra,0,1,offset)).bytesRead)throw Error('Input grew while reading');
  if(identity(before)!==identity(await handle.stat({bigint:true})))throw Error('Input identity changed while reading');
  return bytes;
 }finally{await handle.close();}
}

export async function inspectReviewedCapture(){
 const authorityBytes=await boundedRead(authorityUrl,16384);
 const authority=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(authorityBytes));
 if(authority.evidenceMode!=='ROOT_REVIEWED_METADATA'||authority.review?.sourceRowsAccepted!==false||authority.review?.inspectorExecution!=='NOT_EXECUTED')throw Error('Exact root-reviewed inspection-only authority required');
 const raw=await boundedRead(rawPath,TECHNICAL_LIMITS.rawBytes);
 const result=inspectTechnicalCrosswalk(raw,authority);
 const sources=[
  ['inspector',new URL('./inspect-technical-crosswalk.mjs',import.meta.url)],
  ['entry',new URL(import.meta.url)],
  ['authority',authorityUrl]
 ];
 const sourcePins=[];
 for(const [role,url] of sources){const bytes=await boundedRead(url,65536);sourcePins.push({role,path:fileURLToPath(url),bytes:bytes.length,sha256:sha256(bytes)});}
 const report={
  status:'INSPECTED_TECHNICAL_METADATA_ONLY',
  input:{path:rawPath,bytes:raw.length,sha256:sha256(raw)},
  sourcePins,
  limitations:[
   'Local fixed captured bytes only; no network or acquisition performed.',
   'Technical run/sample metadata does not prove biological donor identity or independence.',
   'No permission, eligibility, candidate filtering, genotypes, kinship, cohort seal or model-fit decision.',
   'Original acquisition/proposal/authority are not rewritten; this is a separate derived receipt.',
   'Bounded local reads are not certification of physical I/O cancellation or adversarial concurrent filesystem changes.'
  ],
  result
 };
 const text=JSON.stringify(report,null,2)+'\n';
 if(Buffer.byteLength(text)>TECHNICAL_LIMITS.outputBytes)throw Error('Final receipt exceeds unchanged output bound');
 return text;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 if(process.argv.length!==3||process.argv[2]!=='--inspect-reviewed-metadata')throw Error('Explicit --inspect-reviewed-metadata required');
 process.stdout.write(await inspectReviewedCapture());
}
