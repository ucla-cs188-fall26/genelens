function libraryMetadata(){return {id:'jaspar-core-vertebrates-2026',version:'2026',label:'JASPAR 2026 CORE vertebrates (1,019 profiles)',taxon:'vertebrates',count:1019,assemblies:['hg19','hg38'],license:'CC BY 4.0',source:'https://jaspar.elixir.no/download/data/2026/CORE/JASPAR2026_CORE_vertebrates_non-redundant_pfms_jaspar.txt',meaning:'Curated regulatory binding profiles. Only explicitly selected models are scanned; predicted sequence matches are not evidence of binding in a sample.'};}
export const JASPAR_LIBRARY=libraryMetadata();
// Public immutable codeasset inventory, not a caller/data ownership certificate.
export const JASPAR_PINNED_CONSTRUCTION=Object.freeze({count:1019,columns:10542,maxWidth:33,idUnits:8152,nameUnits:5473,byteLength:336314,gzipBytes:95976,base64Units:127968,sha256:'4005b5449ba07d9b58495f51143186e7e3959efd0ad670770fbddf57bf941e8f',gzipSha256:'a541fc99cc45c827e841ec1909a7f21eaa3920e94d104569a75782cc73b20444',retrievedAt:'2026-10-08'});
export function parseJaspar(text){
  const records=[];let record;
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue;
    const header=line.match(/^>(MA\d+\.\d+)\s+(.+)$/);
    if(header){record={id:header[1],name:header[2],version:header[1].split('.')[1],pfm:{},sourceUrl:`https://jaspar.elixir.no/matrix/${header[1]}/`};records.push(record);continue;}
    const row=line.match(/^([ACGT])\s*\[\s*(.*?)\s*\]\s*$/);
    if(!record||!row||record.pfm[row[1]])throw new Error('Malformed JASPAR matrix record.');
    record.pfm[row[1]]=row[2].split(/\s+/).map(Number);
  }
  if(new Set(records.map(record=>record.id)).size!==records.length)throw new Error('Duplicate JASPAR matrix identifiers.');
  for(const record of records){
    const width=record.pfm.A?.length;
    if(!width||!['A','C','G','T'].every(base=>record.pfm[base]?.length===width&&record.pfm[base].every(value=>Number.isFinite(value)&&value>=0)))throw new Error('Invalid JASPAR frequency counts.');
    record.width=width;record.supported=width<=100;
    record.profile=Array.from({length:width},(_,index)=>{const total=['A','C','G','T'].reduce((sum,base)=>sum+record.pfm[base][index],0)+1;return Object.fromEntries(['A','C','G','T'].map(base=>[base,(record.pfm[base][index]+.25)/total]));});
    record.threshold=0;record.pValueThreshold=1e-4;
  }
  return records;
}
let cached;
const verifiedCatalogs=new WeakMap();
/** UI identity provenance only; does not load, parse or evaluate any model. */
export function verifiedJasparCatalog(library){
  const record=library&&verifiedCatalogs.get(library);
  return record&&library.sha256===record.sha256&&library.motifs===record.motifs&&library.motifs.length===record.rows.length?record:null;
}
const digestHex=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
function ownedCatalogDelivery(library,verification){
  return Object.freeze({get library(){return library;},get verification(){return verification;},clear(){const previous=library;library=null;verification=null;if(previous)verifiedCatalogs.delete(previous);}});
}
function pinnedCodeAsset(data){
  const expected={count:JASPAR_PINNED_CONSTRUCTION.count,byteLength:JASPAR_PINNED_CONSTRUCTION.byteLength,sha256:JASPAR_PINNED_CONSTRUCTION.sha256,retrievedAt:JASPAR_PINNED_CONSTRUCTION.retrievedAt,sourceUrl:libraryMetadata().source};
  for(const [key,value]of Object.entries(expected)){const descriptor=Object.getOwnPropertyDescriptor(data,key);if(!descriptor||!Object.hasOwn(descriptor,'value')||descriptor.value!==value)throw new Error('Pinned JASPAR codeasset metadata mismatch.');}
  const descriptor=Object.getOwnPropertyDescriptor(data,'gzipBase64');if(!descriptor||!Object.hasOwn(descriptor,'value')||typeof descriptor.value!=='string'||descriptor.value.length!==JASPAR_PINNED_CONSTRUCTION.base64Units)throw new Error('Pinned JASPAR compressed asset mismatch.');
  return {...expected,gzipBase64:descriptor.value};
}
async function constructJasparCatalog(owned,signal){
  let bytes,stream,buffer,motifs,library,verification,asset;
  const check=()=>{if(owned&&signal?.aborted)throw new DOMException('Pinned JASPAR construction retired.','AbortError');};
  try{
    check();
    const {default:data}=await import('./jaspar-vertebrates-2026-data.js');
    asset=owned?pinnedCodeAsset(data):data;
    bytes=Uint8Array.from(atob(asset.gzipBase64),character=>character.charCodeAt(0));
    if(owned&&(bytes.length!==JASPAR_PINNED_CONSTRUCTION.gzipBytes||await digestHex(bytes)!==JASPAR_PINNED_CONSTRUCTION.gzipSha256))throw new Error('Pinned JASPAR compressed checksum mismatch.');
    check();
    stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    buffer=await new Response(stream).arrayBuffer();
    check();
    const digest=await digestHex(buffer);
    check();
    if(digest!==asset.sha256||buffer.byteLength!==asset.byteLength)throw new Error('Pinned JASPAR collection checksum mismatch.');
    motifs=parseJaspar(new TextDecoder().decode(buffer));
    check();
    if(motifs.length!==asset.count)throw new Error('Pinned JASPAR collection is incomplete.');
    library={...(owned?libraryMetadata():JASPAR_LIBRARY),motifs,sha256:asset.sha256,retrievedAt:asset.retrievedAt};
    verification=Object.freeze({sha256:asset.sha256,motifs,rows:Object.freeze(motifs.map(motif=>Object.freeze({original:motif,id:motif.id,name:motif.name,width:motif.width,supported:motif.supported,version:motif.version})))});
    verifiedCatalogs.set(library,verification);
    // Only the owned branch returns a clearable promise result. Its caller must
    // admit BEFORE invocation; this mechanism itself grants no source identity.
    return owned?ownedCatalogDelivery(library,verification):library;
  }finally{bytes=null;stream=null;buffer=null;motifs=null;library=null;verification=null;asset=null;}
}
export function constructOwnedPinnedJasparCatalog({signal}={}){if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Pinned JASPAR cancellation signal required.');return constructJasparCatalog(true,signal);}
export function loadJasparVertebrates(){
  if(!cached)cached=constructJasparCatalog(false).catch(error=>{cached=null;throw error;});
  return cached;
}
