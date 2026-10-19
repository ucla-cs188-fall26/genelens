import {createHash} from 'node:crypto';
import {mkdir,open,readdir,lstat} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createGunzip} from 'node:zlib';
import {Readable} from 'node:stream';
import {win32,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const INPUT_DIRECTORY='D:\\BioLens-Verification-Archive\\gnomad-sample-metadata-v1';
export const OUTPUT_DIRECTORY='D:\\BioLens-Verification-Archive\\gnomad-sample-metadata-nested-v1';
export const EXPECTED={rawBytes:3409856,rawSha256:'d5c212dd6534fbaf6deb1110cc70a6e9fd0322b97f27d6f0acde2a3fa6cb52a9',inflatedBytes:11716888,inflatedSha256:'8b80395598420c2b7847557363d34d8d5e6146cf2df40c8c001a5659925f1479',parserSha256:'b9d024617e24db88cc190a611dbfc0c5936a34d5325b98365895d272e9ec5a24',rows:4151};
export const LIMITS={raw:16*1024*1024,inflate:64*1024*1024,json:2*1024*1024,wallClockMs:30000};
// Root must explicitly replace null after source review/GO. CLI flags alone do
// not authorize filesystem reads, output creation, or a worker process.
export const INTERPRETATION_AUTHORITY={kind:'root-approved-local-metadata',output:OUTPUT_DIRECTORY,sourceSha256:EXPECTED.rawSha256};
export function assertInterpretationAuthority(authority=INTERPRETATION_AUTHORITY){if(authority?.kind!=='root-approved-local-metadata'||authority?.output!==OUTPUT_DIRECTORY||authority?.sourceSha256!==EXPECTED.rawSha256)throw Error('Approval None: local metadata interpretation is not authorized.');}
const ORIGINAL_FILES=['completed.json','failure-or-incomplete.json','metadata-research-summary.json','source.sample_meta.tsv.bgz'];
export const ORIGINAL_HASHES={
  'completed.json':'84c1dbeb708f53e47790e557b17d50f71638c96324526a7e7ff892656f9abea9',
  'failure-or-incomplete.json':'3a194326aab876e6833bdaed526ee3182475c2cfdfe7d2142665c6754231810d',
  'metadata-research-summary.json':'4f05becba3781526efa061f2ed0e9eabc4dec77cdce43e604827bd3bef15a2cb',
  'source.sample_meta.tsv.bgz':EXPECTED.rawSha256,
};
export const NATIVE_SOURCE_LABELS=['Pima','Maya','Mayan','Colombian','Surui','Karitiana','pima','maya','mayan','colombian','surui','karitiana'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function validateInterpretationOutput(value){if(typeof value!=='string'||win32.resolve(value).toLowerCase()!==OUTPUT_DIRECTORY.toLowerCase())throw Error('Only fixed separate D: interpretation output allowed.');return OUTPUT_DIRECTORY;}
export async function boundedBytes(stream,limit){let count=0;const chunks=[];for await(const chunk of stream){count+=chunk.length;if(count>limit)throw Error('Local metadata byte bound exceeded.');chunks.push(chunk);}return Buffer.concat(chunks,count);}
export function boundedJson(value){const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');if(bytes.length>LIMITS.json)throw Error('Interpretation JSON exceeds 2MiB.');return bytes;}
export function verifySourceBytes(raw,inflated,expected=EXPECTED){if(raw.length!==expected.rawBytes||digest(raw)!==expected.rawSha256)throw Error('Fixed raw metadata identity mismatch.');if(inflated&&(inflated.length!==expected.inflatedBytes||digest(inflated)!==expected.inflatedSha256))throw Error('Fixed inflated metadata identity mismatch.');}
export function interpretMetadataRows(text,parseRow,expectedRows=EXPECTED.rows){
  const lines=text.split(/\r?\n/);if(lines.at(-1)==='')lines.pop();
  const headers=lines.shift().split('\t'),seen=new Set(),candidateRows=[];
  const counts={rows:0,uniqueSourceIds:0,byProject:{},byPopulation:{},quality:{true:0,false:0,unknown:0},related:{true:0,false:0,unknown:0},jointSourceFlags:{},declaredNativeCandidates:0};
  const add=(table,key)=>{const safe=key===null?'null':JSON.stringify(key);table[safe]=(table[safe]||0)+1;};
  for(const line of lines){
    if(!line)throw Error('Blank metadata row is malformed; cannot skip.');
    const row=parseRow(headers,line.split('\t'));
    if(seen.has(row.sourceSampleId))throw Error(`Duplicate explicit source ID: ${row.sourceSampleId}`);seen.add(row.sourceSampleId);
    counts.rows++;add(counts.byProject,row.project);add(counts.byPopulation,row.population);
    const quality=row.highQuality===null?'unknown':String(row.highQuality),related=row.related===null?'unknown':String(row.related);
    counts.quality[quality]++;counts.related[related]++;add(counts.jointSourceFlags,JSON.stringify([row.project,row.population,quality,related]));
    if(row.project==='HGDP'&&NATIVE_SOURCE_LABELS.includes(row.population)){counts.declaredNativeCandidates++;candidateRows.push(row);}
  }
  counts.uniqueSourceIds=seen.size;if(counts.rows!==expectedRows)throw Error(`Expected ${expectedRows} source rows; found ${counts.rows}.`);
  return {headers,counts,declaredNativeSourceLabels:NATIVE_SOURCE_LABELS,candidateRows,
    interpretation:'Source population labels and source QC/relatedness flags only; not personal ancestry or BioLens donor eligibility.',
    limitations:['Source IDs and opaque technical metadata are not inferred canonical donor aliases.','Relatedness flags do not establish independence under frozen BioLens splits.','No donors filtered by outcomes; all declared HGDP Native candidate rows retained regardless of QC flags.','No genotypes, marker callability, allele mapping, model fitting or protocol seal evaluated.']};
}
async function exclusiveJson(filename,value){const file=await open(filename,'wx');try{await file.writeFile(boundedJson(value));await file.sync();}finally{await file.close();}}
export function createRequestedReadBudget(limit=LIMITS.raw){let requestedBytes=0;return {reserve(size){if(!Number.isSafeInteger(size)||size<0||requestedBytes+size+1>limit)throw Error('Combined requested-read budget exceeded before open.');requestedBytes+=size+1;return size+1;},snapshot(){return {requestedBytes,limit};}};}
export async function readReservedFile(filename,budget,{statFile=lstat,openFile=open}={}){
  const stat=await statFile(filename);if(stat.isSymbolicLink()||!stat.isFile())throw Error('Non-regular or symlink source rejected.');
  const requested=budget.reserve(stat.size); // Reserve S+1 before open/read.
  const file=await openFile(filename,'r');
  try{const buffer=Buffer.alloc(requested);const {bytesRead}=await file.read(buffer,0,requested,0);if(bytesRead!==stat.size)throw Error('Source length changed or short read; no additional reads permitted.');return buffer.subarray(0,bytesRead);}finally{await file.close();}
}
export function verifyOriginalTreeHashes(hashes){if(Object.keys(hashes).length!==ORIGINAL_FILES.length||ORIGINAL_FILES.some(name=>hashes[name]!==ORIGINAL_HASHES[name]))throw Error('Original four-file source pin mismatch.');}
export function stagePaths(includeOutput=false){return ['D:\\','D:\\BioLens-Verification-Archive',INPUT_DIRECTORY,...ORIGINAL_FILES.map(name=>win32.join(INPUT_DIRECTORY,name)),...(includeOutput?[OUTPUT_DIRECTORY]:[])];}
export function validateStagePathRecords(records,includeOutput=false){
  const paths=stagePaths(includeOutput);if(!Array.isArray(records)||records.length!==paths.length)throw Error('Incomplete path verification.');
  records.forEach((record,index)=>{const directory=index<3||includeOutput&&index===paths.length-1;if(win32.resolve(record.path).toLowerCase()!==paths[index].toLowerCase()||record.directory!==directory||!Number.isInteger(record.attributes)||(record.attributes&1024)!==0)throw Error('Symlink/reparse/non-directory input or output rejected.');});
}
async function safePaths(includeOutput){
  const paths=stagePaths(includeOutput);
  const literals=paths.map(path=>"'"+path+"'").join(',');
  const script="$ErrorActionPreference='Stop'; $paths=@("+literals+"); $records=@(foreach($path in $paths){$item=Get-Item -Force -LiteralPath $path; [pscustomobject]@{path=$item.FullName;directory=[bool]$item.PSIsContainer;attributes=[int]$item.Attributes}}); ConvertTo-Json -Compress -InputObject $records";
  const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{timeout:5000,windowsHide:true,maxBuffer:65536});
  validateStagePathRecords(JSON.parse(stdout.trim()),includeOutput);
}
async function originalTree(budget){
  const names=(await readdir(INPUT_DIRECTORY)).sort();if(JSON.stringify(names)!==JSON.stringify(ORIGINAL_FILES))throw Error('Original metadata four-file tree changed.');
  const hashes={};for(const name of names){const bytes=await readReservedFile(win32.join(INPUT_DIRECTORY,name),budget);hashes[name]=digest(bytes);}verifyOriginalTreeHashes(hashes);return hashes;
}
async function interpretationWorker(){
  assertInterpretationAuthority();
  // No network APIs are used. This stage only reads the source-pinned local file.
  globalThis.fetch=()=>{throw Error('Network forbidden in local interpretation stage.');};
  const budget=createRequestedReadBudget();await safePaths(true);const before=await originalTree(budget);
  const parserUrl=new URL('./parse-gnomad-nested-metadata.mjs',import.meta.url),parserBytes=await readReservedFile(fileURLToPath(parserUrl),budget);
  if(digest(parserBytes)!==EXPECTED.parserSha256)throw Error('Parser source pin mismatch.');
  const {parseGnomadNestedMetadataRow}=await import('data:text/javascript;base64,'+parserBytes.toString('base64'));
  await safePaths(true);const raw=await readReservedFile(win32.join(INPUT_DIRECTORY,'source.sample_meta.tsv.bgz'),budget);verifySourceBytes(raw);
  const inflated=await boundedBytes(Readable.from([raw]).pipe(createGunzip()),LIMITS.inflate);verifySourceBytes(raw,inflated);
  const result=interpretMetadataRows(new TextDecoder('utf-8',{fatal:true}).decode(inflated),parseGnomadNestedMetadataRow);
  await safePaths(true);const after=await originalTree(budget);if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Original metadata tree changed during interpretation.');
  await safePaths(true);
  await exclusiveJson(win32.join(OUTPUT_DIRECTORY,'interpretation.json'),{schema:'biolens-local-metadata-interpretation/1',completedAt:new Date().toISOString(),sourceDirectory:INPUT_DIRECTORY,sourceIdentity:EXPECTED,limits:LIMITS,requestedReadBudget:budget.snapshot(),originalTreeHashes:before,...result});
  await exclusiveJson(win32.join(OUTPUT_DIRECTORY,'completed.json'),{status:'complete',completedAt:new Date().toISOString(),rows:result.counts.rows});
  console.log(JSON.stringify({output:OUTPUT_DIRECTORY,counts:result.counts},null,2));
}
export async function runApprovedInterpretation(output){
  assertInterpretationAuthority();
  validateInterpretationOutput(output);if(process.platform!=='win32')throw Error('Authorized D: Windows environment required.');
  let worker,created=false;
  const watchdog=setTimeout(()=>{worker?.kill('SIGKILL');console.error('Hard30s local metadata limit; incomplete markers/partial output retained.');process.exit(124);},LIMITS.wallClockMs);
  try{
    await safePaths(false);await mkdir(OUTPUT_DIRECTORY,{recursive:false});created=true;await safePaths(true);
    await exclusiveJson(win32.join(OUTPUT_DIRECTORY,'failure-or-incomplete.json'),{status:'incomplete-unless-completed-json-exists',startedAt:new Date().toISOString(),limits:LIMITS,sourceIdentity:EXPECTED});
    worker=spawn(process.execPath,[fileURLToPath(import.meta.url),'--interpretation-worker'],{stdio:['ignore','inherit','inherit'],windowsHide:true,env:{...process.env,BIOLENS_LOCAL_METADATA_SUPERVISED:'1'}});
    await new Promise((yes,no)=>{worker.once('error',no);worker.once('exit',(code,signal)=>code===0?yes():no(Error(`Interpretation worker failed: ${code??signal}`)));});
  }catch(error){if(created)await exclusiveJson(win32.join(OUTPUT_DIRECTORY,'failed.json'),{status:'failed',error:error.message}).catch(()=>{});throw error;}
  finally{clearTimeout(watchdog);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const args=process.argv.slice(2);
  if(args.length===1&&args[0]==='--interpretation-worker'&&process.env.BIOLENS_LOCAL_METADATA_SUPERVISED==='1')interpretationWorker().catch(error=>{console.error(error.message);process.exitCode=1;});
  else if(args.length===3&&args[0]==='--interpret-approved'&&args[1]==='--output-dir')runApprovedInterpretation(args[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
  else console.log('Approval: None. Prepared only; no interpretation/network/output. Await root GO before --interpret-approved --output-dir '+OUTPUT_DIRECTORY);
}
