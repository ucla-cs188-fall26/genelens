// Pure metadata bytes-in bridge. No fetch, files, FASTQ reader, URL input or
// donor/call/rights/independence authority. Root must retain actual source bytes.
import {createHash} from 'node:crypto';
import {IGSR_EXACT_CANDIDATES} from './igsr-candidate-request-plan.mjs';
export const SGDP_INDEX_COMMIT='c61334fead2ed63e77aaa0a9855c04a21ea4ee3f';
export const SGDP_INDEX_PATH='data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index';
export const SGDP_LIBRARY_IDS=Object.freeze(IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId).filter(id=>!/^HGDP\d{5}$/.test(id)).sort());
if(SGDP_LIBRARY_IDS.length!==11||new Set(SGDP_LIBRARY_IDS).size!==11)throw Error('SGDP library metadata: original exact11 candidate scope changed');
export const SGDP_INDEX_HEADER=Object.freeze(['#ENA_FILE_PATH','MD5SUM','RUN_ID','STUDY_ID','STUDY_NAME','CENTER_NAME','SUBMISSION_ID','SUBMISSION_DATE','SAMPLE_ID','SAMPLE_NAME','POPULATION','EXPERIMENT_ID','INSTRUMENT_PLATFORM','INSTRUMENT_MODEL','LIBRARY_NAME','RUN_NAME','LIBRARY_LAYOUT','PAIRED_FASTQ','READ_COUNT','BASE_COUNT','ANALYSIS_GROUP']);
export const SGDP_INDEX_LIMITS=Object.freeze({bytes:1048576,rows:5000,columns:21,lineBytes:16384,preambleLines:64,outputBytes:1048576});
const reject=code=>{throw Error('SGDP library metadata: '+code);};
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
/** The supplied pin validates byte identity, not the caller's authority to
 * assert a donor bridge. ROOT_REVIEWED_METADATA still confers no cohort GO. */
export function parseSGDPLibraryIndex(bytes,pin){
 if(!pin||!['SIMULATED','ROOT_REVIEWED_METADATA'].includes(pin.evidenceMode)||pin.commit!==SGDP_INDEX_COMMIT||pin.repository!=='igsr/1000Genomes_data_indexes'||pin.path!==SGDP_INDEX_PATH||!/^[a-f0-9]{64}$/.test(pin.sha256||'')||!Number.isSafeInteger(pin.byteLength))reject('immutable-source-pin');
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>SGDP_INDEX_LIMITS.bytes||bytes.byteLength!==pin.byteLength)reject('byte-bound');
 const raw=Buffer.from(bytes),sha256=createHash('sha256').update(raw).digest('hex');if(sha256!==pin.sha256)reject('sha256');
 let text;try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);}catch{reject('utf8');}
 if(text.charCodeAt(0)===0xfeff||text.includes('\0'))reject('bom-or-nul');
 const lines=text.split('\n');if(lines.at(-1)==='')lines.pop();
 if(lines.length>SGDP_INDEX_LIMITS.rows+SGDP_INDEX_LIMITS.preambleLines+1)reject('row-bound');
 for(let i=0;i<lines.length;i++){if(Buffer.byteLength(lines[i])>SGDP_INDEX_LIMITS.lineBytes)reject('line-bound');if(lines[i].endsWith('\r'))lines[i]=lines[i].slice(0,-1);if(lines[i].includes('\r')||!lines[i])reject('line-format');}
 let headerIndex=0;while(lines[headerIndex]?.startsWith('##')){if(++headerIndex>SGDP_INDEX_LIMITS.preambleLines)reject('preamble-bound');}
 const header=lines[headerIndex]?.split('\t')||[];
 if(header.length!==SGDP_INDEX_LIMITS.columns||new Set(header).size!==header.length||header.some((name,index)=>name!==SGDP_INDEX_HEADER[index]))reject('exact-unique-header');
 if(lines.length-headerIndex-1>SGDP_INDEX_LIMITS.rows)reject('row-bound');
 const targets=new Map(SGDP_LIBRARY_IDS.map(id=>[id,{libraryName:id,matchedTechnicalRows:0,pairs:new Map(),unresolvedRows:[]}]));
 for(let index=headerIndex+1;index<lines.length;index++){
  const cells=lines[index].split('\t');if(cells.length!==SGDP_INDEX_LIMITS.columns)reject('column-count');
  const row=Object.fromEntries(header.map((key,i)=>[key,cells[i]])),target=targets.get(row.LIBRARY_NAME);if(!target)continue;
  target.matchedTechnicalRows++;
  const valid=/^SAM(?:EA|N|D)\d+$/.test(row.SAMPLE_NAME)&&/^(?:ERS|SRS|DRS)\d+$/.test(row.SAMPLE_ID)&&/^(?:ERR|SRR|DRR)\d+$/.test(row.RUN_ID)&&/^(?:ERX|SRX|DRX)\d+$/.test(row.EXPERIMENT_ID);
  if(!valid){target.unresolvedRows.push({sourceLine:index+1,sampleName:row.SAMPLE_NAME,sampleId:row.SAMPLE_ID,reason:'Exact archival accession fields are missing or unsupported; no alias substitution.'});continue;}
  const key=JSON.stringify([row.SAMPLE_NAME,row.SAMPLE_ID]);let pair=target.pairs.get(key);
  if(!pair){pair={biosampleAccession:row.SAMPLE_NAME,archivalSampleAccession:row.SAMPLE_ID,sourceFields:{biosample:'SAMPLE_NAME',archivalSample:'SAMPLE_ID',library:'LIBRARY_NAME'},sourceLines:[],runIds:new Set(),experimentIds:new Set()};target.pairs.set(key,pair);}
  pair.sourceLines.push(index+1);pair.runIds.add(row.RUN_ID);pair.experimentIds.add(row.EXPERIMENT_ID);
 }
 const libraries=[...targets.values()].map(target=>{
  const bridges=[...target.pairs.values()].map(pair=>({...pair,runIds:[...pair.runIds].sort(),experimentIds:[...pair.experimentIds].sort()}));
  const status=bridges.length>1?'conflict':target.unresolvedRows.length||bridges.length===0?'unresolved':'metadata-bridge';
  return {libraryName:target.libraryName,status,matchedTechnicalRows:target.matchedTechnicalRows,bridges,unresolvedRows:target.unresolvedRows,reason:status==='conflict'?'One literal library has incompatible accession pairs; no donor merge.':status==='unresolved'?'Literal library absent or accession evidence incomplete; no alias substitution.':'Exact technical library-to-accession metadata only; not donor eligibility or independence.'};
 });
 const result={schema:'biolens-sgdp-library-metadata-bridge/1',source:{evidenceMode:pin.evidenceMode,repository:pin.repository,path:SGDP_INDEX_PATH,commit:SGDP_INDEX_COMMIT,sha256,byteLength:raw.byteLength,headerLine:headerIndex+1,dataRows:lines.length-headerIndex-1,contentBindingOnly:true,sourceOriginVerified:false,provenanceMeaning:'Caller-supplied descriptor and raw digest verify content binding only; remote origin is not independently authenticated by this parser.'},libraries,claims:{sourceAuthenticity:false,donorIdentity:false,independence:false,eligibility:false,rights:false,genotypes:false,fit:false,cohortAdmission:false}};
 if(Buffer.byteLength(JSON.stringify(result))>SGDP_INDEX_LIMITS.outputBytes)reject('output-bound');return freeze(result);
}
