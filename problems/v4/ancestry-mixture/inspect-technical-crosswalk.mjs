import {createHash} from 'node:crypto';

// Pure bytes-in inspection only. No network, filesystem or dataset acquisition.
export const ACTUAL_TECHNICAL_AUTHORITY=null;
export const TECHNICAL_LIMITS=Object.freeze({rawBytes:1024*1024,rows:5000,columns:64,lineBytes:16384,outputBytes:4*1024*1024,preambleLines:64});
const repository='igsr/1000Genomes_data_indexes';
const path='data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index';
const required=['SAMPLE_ID','SAMPLE_NAME','EXPERIMENT_ID','LIBRARY_NAME','RUN_ID'];
export function inspectTechnicalCrosswalk(bytes,authority=ACTUAL_TECHNICAL_AUTHORITY){
 if(!authority||!['SIMULATED','ROOT_REVIEWED_METADATA'].includes(authority.evidenceMode)||authority.repository!==repository||authority.path!==path||!/^[a-f0-9]{40}$/.test(authority.commit||'')||!/^[a-f0-9]{64}$/.test(authority.sha256||''))throw Error('Reviewed immutable technical authority required');
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>TECHNICAL_LIMITS.rawBytes||bytes.byteLength!==authority.byteLength)throw Error('Exact raw byte bound/length failed');
 // Hash and decode one private snapshot, including for shared-buffer callers.
 const raw=Buffer.from(bytes),digest=createHash('sha256').update(raw).digest('hex');
 if(digest!==authority.sha256)throw Error('Raw SHA256 mismatch');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
 if(text.charCodeAt(0)===0xfeff||text.includes('\0'))throw Error('Unexpected BOM/NUL');
 const lines=text.split('\n');if(lines.at(-1)==='')lines.pop();
 const strip=line=>line.endsWith('\r')?line.slice(0,-1):line;
 let headerIndex=0,tableLayout;
 if(authority.tableLayout!==undefined){
  const layout=authority.tableLayout;
  if(!layout||layout.format!=='igsr-sequence-index-preamble-v1'||layout.headerLine!==23||!Array.isArray(layout.preamble)||layout.preamble.length!==22||layout.preamble.length>TECHNICAL_LIMITS.preambleLines)throw Error('Exact reviewed preamble layout required');
  headerIndex=layout.headerLine-1;
  const preamble=[];
  for(let index=0;index<headerIndex;index++){
   const rawLine=lines[index];
   if(typeof rawLine!=='string'||typeof layout.preamble[index]!=='string'||!layout.preamble[index].startsWith('##')||Buffer.byteLength(rawLine)>TECHNICAL_LIMITS.lineBytes||strip(rawLine).includes('\r')||strip(rawLine)!==layout.preamble[index])throw Error('Exact preamble mismatch at '+(index+1));
   preamble.push({sourceLine:index+1,rawLine});
  }
  tableLayout={format:layout.format,headerLine:layout.headerLine,preamble};
 }
 if(lines.length<=headerIndex||lines.length-headerIndex-1>TECHNICAL_LIMITS.rows)throw Error('Row bound failed');
 if(Buffer.byteLength(lines[headerIndex])>TECHNICAL_LIMITS.lineBytes||strip(lines[headerIndex]).includes('\r'))throw Error('Header line bound/format failed');
 const header=strip(lines[headerIndex]).split('\t');
 if(tableLayout&&header[0]!=='#ENA_FILE_PATH')throw Error('Exact first technical header required');
 if(header.length>TECHNICAL_LIMITS.columns||new Set(header).size!==header.length||header.some(value=>!value)||!Array.isArray(authority.header)||JSON.stringify(header)!==JSON.stringify(authority.header))throw Error('Exact unique header mismatch');
 for(const name of required)if(!header.includes(name))throw Error('Required technical column missing: '+name);
 const rows=[],groups=new Map();let rowOutputBytes=0;
 for(let index=headerIndex+1;index<lines.length;index++){
  const line=strip(lines[index]);if(Buffer.byteLength(line)>TECHNICAL_LIMITS.lineBytes||!line||line.includes('\r'))throw Error('Line bound/format failed at '+(index+1));
  const values=line.split('\t');if(values.length!==header.length)throw Error('Column count failed at '+(index+1));
  const fields=Object.fromEntries(header.map((name,field)=>[name,values[field]]));
  for(const name of required)if(!fields[name]||fields[name]!==fields[name].trim())throw Error('Unresolved technical field at '+(index+1));
  const row={sourceLine:index+1,values,fields};rowOutputBytes+=Buffer.byteLength(JSON.stringify(row))+1;
  if(rowOutputBytes>TECHNICAL_LIMITS.outputBytes)throw Error('Output row bound failed; no truncated result permitted');
  rows.push(row);
  // Multiple technical runs never establish biological independence/equivalence.
  const key=JSON.stringify(required.slice(0,4).map(name=>fields[name]));
  let group=groups.get(key);if(!group){group={sampleId:fields.SAMPLE_ID,sampleName:fields.SAMPLE_NAME,experimentId:fields.EXPERIMENT_ID,libraryName:fields.LIBRARY_NAME,sourceLines:[],runs:[]};groups.set(key,group);}
  group.sourceLines.push(index+1);if(!group.runs.includes(fields.RUN_ID))group.runs.push(fields.RUN_ID);
 }
 const result={kind:'technical-metadata-only',source:{evidenceMode:authority.evidenceMode,repository,path,commit:authority.commit,sha256:digest,byteLength:raw.byteLength,url:`https://raw.githubusercontent.com/${repository}/${authority.commit}/${path}`},header,rows,technicalGroups:[...groups.values()],claims:{donorIdentity:false,independence:false,identicalReads:false,eligibility:false,permission:false,candidateFiltering:false,genotypes:false,modelFit:false}};
 if(tableLayout)result.tableLayout=tableLayout;
 if(Buffer.byteLength(JSON.stringify(result))>TECHNICAL_LIMITS.outputBytes)throw Error('Output bound failed; no truncated result permitted');
 return result;
}
