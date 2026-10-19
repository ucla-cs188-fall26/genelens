import {createHash} from 'node:crypto';
import {createGunzip} from 'node:zlib';
import {Readable} from 'node:stream';
import {mkdir,open} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve,win32} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';

export const METADATA_URL='https://storage.googleapis.com/gcp-public-data--gnomad/release/3.1.2/vcf/genomes/gnomad.genomes.v3.1.2.hgdp_1kg_subset_sample_meta.tsv.bgz';
export const OUTPUT_DIRECTORY='D:\\BioLens-Verification-Archive\\gnomad-sample-metadata-v1';
export const RAW_LIMIT=8*1024*1024,INFLATE_LIMIT=64*1024*1024,SUMMARY_LIMIT=2*1024*1024;
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export function summarizeMetadata(text){
  const lines=text.trimEnd().split(/\r?\n/),headers=lines.shift().split('\t');
  if(new Set(headers).size!==headers.length)throw Error('Duplicate metadata column names.');
  // These are sample-level fields; forbid accidental genotype table inputs.
  if(headers.some(header=>/^(GT|AD|PL|GQ|DP|locus|alleles|CHROM|POS)$/i.test(header)))throw Error('Genotype/variant columns are outside metadata scope.');
  const pick=names=>names.find(name=>headers.includes(name))??null;
  const schema={sample:pick(['s','sample','Sample']),project:pick(['hgdp_tgp_meta.project','project','Project']),population:pick(['hgdp_tgp_meta.population','population','Population']),highQuality:pick(['high_quality']),related:pick(['relatedness_inference.related']),relatedSamples:pick(['relatedness_inference.related_samples'])};
  const fields=Object.values(schema).filter(Boolean),counts={rows:0,hgdpRows:0,nativeLabelRows:0,nativeHighQualityUnrelatedFlagFalse:0,nativeQualityOrRelatednessUnknown:0};
  const native=[],populations={};
  const bool=value=>value==='true'?true:value==='false'?false:null;
  for(const line of lines){
    if(!line)continue;
    const values=line.split('\t');if(values.length!==headers.length)throw Error('Metadata row width differs from header.');
    const row=Object.fromEntries(fields.map(field=>[field,values[headers.indexOf(field)]]));counts.rows++;
    if(!schema.project||row[schema.project]!=='HGDP')continue;counts.hgdpRows++;
    const population=(row[schema.population]||'').toLowerCase().replace(/[^a-z]/g,'');
    if(!['pima','maya','mayan','colombian','surui','karitiana'].includes(population))continue;
    counts.nativeLabelRows++;populations[population]=(populations[population]||0)+1;
    const highQuality=bool(row[schema.highQuality]),related=bool(row[schema.related]);
    if(highQuality===true&&related===false)counts.nativeHighQualityUnrelatedFlagFalse++;
    if(highQuality===null||related===null)counts.nativeQualityOrRelatednessUnknown++;
    native.push(row);
  }
  return {headers,schema,counts,populations,native,
    limitations:['Source annotation flags are not BioLens independent split eligibility.','Canonical HGDP/SGDP/library aliases and cross-cohort relatedness still require validation.','No genotype QC, frozen23770 callability, allele mapping, or protocol seal was performed.'],
    missingRequiredFields:Object.entries(schema).filter(([key,value])=>key!=='relatedSamples'&&!value).map(([key])=>key)};
}

export async function collectBounded(stream,limit){
  const chunks=[];let length=0;
  for await(const chunk of stream){length+=chunk.length;if(length>limit)throw Error(`Metadata exceeds ${limit} byte bound.`);chunks.push(chunk);}
  return Buffer.concat(chunks,length);
}
export function validateOutputPath(value){
  if(typeof value!=='string'||win32.resolve(value).toLowerCase()!==OUTPUT_DIRECTORY.toLowerCase())throw Error('Only the authorized fixed D: metadata output leaf is allowed.');
  return OUTPUT_DIRECTORY;
}
export function decodeMetadata(bytes){return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
export function summaryBytes(value){const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');if(bytes.length>SUMMARY_LIMIT)throw Error('Metadata summary exceeds 2MiB.');return bytes;}
export async function writeExclusiveSynced(filename,bytes){
  const file=await open(filename,'wx');try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}
}
export function validateAncestorRecords(records,includeLeaf=false){
  const expected=['D:\\','D:\\BioLens-Verification-Archive',...(includeLeaf?[OUTPUT_DIRECTORY]:[])];
  if(!Array.isArray(records)||records.length!==expected.length)throw Error('Incomplete output ancestor verification.');
  records.forEach((record,index)=>{if(win32.resolve(record.path).toLowerCase()!==expected[index].toLowerCase()||record.isDirectory!==true||!Number.isInteger(record.attributes)||(record.attributes&1024)!==0)throw Error('Reparse point or invalid output ancestor rejected.');});
}
export async function inflateBounded(raw,limit=INFLATE_LIMIT){return collectBounded(Readable.from([raw]).pipe(createGunzip()),limit);}
async function verifyOutputAncestors(includeLeaf=false){
  // Windows junctions and other reparse types are covered by the filesystem
  // attribute, rather than only Node's symbolic-link classification.
  const script="$ErrorActionPreference='Stop'; $paths=@('D:\\','D:\\BioLens-Verification-Archive'"+(includeLeaf?",'D:\\BioLens-Verification-Archive\\gnomad-sample-metadata-v1'":'')+"); $records=@(foreach($itemPath in $paths){$item=Get-Item -Force -LiteralPath $itemPath; [pscustomobject]@{path=$item.FullName;isDirectory=[bool]$item.PSIsContainer;attributes=[int]$item.Attributes}}); ConvertTo-Json -Compress -InputObject $records";
  const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{timeout:10000,windowsHide:true,maxBuffer:65536});
  validateAncestorRecords(JSON.parse(stdout.trim()),includeLeaf);
}
async function metadataWorker(output){
  await verifyOutputAncestors(true);
  const startedAt=new Date().toISOString();
  const response=await fetch(METADATA_URL,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Error(`Metadata HTTP ${response.status}`);
  const declared=Number(response.headers.get('content-length'));
  if(!Number.isFinite(declared)||declared<=0||declared>RAW_LIMIT){await response.body.cancel();throw Error('Metadata length missing or outside raw bound.');}
  const raw=await collectBounded(response.body,RAW_LIMIT);
  if(raw.length!==declared)throw Error('Metadata transfer length differs from HTTP declaration.');
  const inflated=await inflateBounded(raw);
  const summary=summarizeMetadata(decodeMetadata(inflated));
  const manifest={schema:'biolens-public-sample-metadata-research/1',url:METADATA_URL,startedAt,finishedAt:new Date().toISOString(),httpStatus:response.status,httpHeaders:Object.fromEntries(response.headers),rawBytes:raw.length,rawSha256:sha256(raw),inflatedBytes:inflated.length,inflatedSha256:sha256(inflated),rawLimit:RAW_LIMIT,inflateLimit:INFLATE_LIMIT,...summary};
  const published=summaryBytes(manifest);
  await writeExclusiveSynced(win32.join(output,'source.sample_meta.tsv.bgz'),raw);
  await writeExclusiveSynced(win32.join(output,'metadata-research-summary.json'),published);
  await writeExclusiveSynced(win32.join(output,'completed.json'),summaryBytes({status:'complete',completedAt:new Date().toISOString(),rawSha256:manifest.rawSha256}));
  console.log(JSON.stringify({output,rawBytes:raw.length,rawSha256:manifest.rawSha256,schema:summary.schema,counts:summary.counts,missingRequiredFields:summary.missingRequiredFields},null,2));
}
export async function acquireMetadata(outputDirectory){
  if(process.platform!=='win32')throw Error('Acquisition is restricted to authorized Windows D: output.');
  const output=validateOutputPath(outputDirectory);let worker,created=false;
  // Supervisor remains responsive even if inflate/parse or worker publication
  // stalls. Absolute wall clock covers preflight, transfer, inflate and fsync.
  const watchdog=setTimeout(()=>{worker?.kill('SIGKILL');console.error('Hard120s metadata acquisition limit reached; incomplete marker/partial output retained.');process.exit(124);},120000);
  try{
    await verifyOutputAncestors();await mkdir(output,{recursive:false});created=true;
    await verifyOutputAncestors(true);
    await writeExclusiveSynced(win32.join(output,'failure-or-incomplete.json'),summaryBytes({status:'incomplete-unless-completed-json-exists',startedAt:new Date().toISOString(),url:METADATA_URL,hardWallClockMs:120000}));
    worker=spawn(process.execPath,[fileURLToPath(import.meta.url),'--metadata-worker',output],{stdio:['ignore','inherit','inherit'],windowsHide:true,env:{...process.env,BIOLENS_METADATA_SUPERVISED:'1'}});
    await new Promise((yes,no)=>{worker.once('error',no);worker.once('exit',(code,signal)=>code===0?yes():no(Error(`Metadata worker failed: ${code??signal}`)));});
  }catch(error){
    if(created)await writeExclusiveSynced(win32.join(output,'failed.json'),summaryBytes({status:'failed',error:error.message,finishedAt:new Date().toISOString()})).catch(()=>{});
    throw error;
  }finally{clearTimeout(watchdog);}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const args=process.argv.slice(2);
  if(args.length===2&&args[0]==='--metadata-worker'&&process.env.BIOLENS_METADATA_SUPERVISED==='1'){
    metadataWorker(validateOutputPath(args[1])).catch(error=>{console.error(error.message);process.exitCode=1;});
  }else if(args.length!==3||args[0]!=='--acquire'||args[1]!=='--output-dir'){
    console.log('Prepared only; no network or filesystem acquisition performed. After root GO: node acquire-gnomad-sample-metadata.mjs --acquire --output-dir '+OUTPUT_DIRECTORY);
  }else{
    acquireMetadata(args[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
  }
}
