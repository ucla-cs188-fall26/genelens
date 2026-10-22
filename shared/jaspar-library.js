export const JASPAR_LIBRARY={id:'jaspar-core-vertebrates-2026',version:'2026',label:'JASPAR 2026 CORE vertebrates (1,019 profiles)',taxon:'vertebrates',count:1019,assemblies:['hg19','hg38'],license:'CC BY 4.0',source:'https://jaspar.elixir.no/download/data/2026/CORE/JASPAR2026_CORE_vertebrates_non-redundant_pfms_jaspar.txt',meaning:'Curated regulatory binding profiles. Only explicitly selected models are scanned; predicted sequence matches are not evidence of binding in a sample.'};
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
export function loadJasparVertebrates(){
  if(!cached)cached=(async()=>{
    const {default:data}=await import('./jaspar-vertebrates-2026-data.js');
    const bytes=Uint8Array.from(atob(data.gzipBase64),character=>character.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buffer=await new Response(stream).arrayBuffer();
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(value=>value.toString(16).padStart(2,'0')).join('');
    if(digest!==data.sha256||buffer.byteLength!==data.byteLength)throw new Error('Pinned JASPAR collection checksum mismatch.');
    const motifs=parseJaspar(new TextDecoder().decode(buffer));
    if(motifs.length!==data.count)throw new Error('Pinned JASPAR collection is incomplete.');
    const library={...JASPAR_LIBRARY,motifs,sha256:data.sha256,retrievedAt:data.retrievedAt};
    verifiedCatalogs.set(library,Object.freeze({sha256:data.sha256,motifs,rows:Object.freeze(motifs.map(motif=>Object.freeze({original:motif,id:motif.id,name:motif.name,width:motif.width,supported:motif.supported,version:motif.version})))}));
    return library;
  })().catch(error=>{cached=null;throw error;});
  return cached;
}
