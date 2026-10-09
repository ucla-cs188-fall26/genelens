import crypto from 'node:crypto';
import { lookupAlphaFold } from './alphafold.js';
import { parseStructureCoordinates } from '../shared/structure-coordinates.js';

const cached=new Map(),pending=new Map();let cacheBytes=0;
const maxFileBytes=8_000_000,maxCacheBytes=32_000_000;
const fail=(message,status=502)=>{throw Object.assign(new Error(message),{status});};
export async function lookupAlphaFoldCoordinates(accession,entryId,fetcher=fetch) {
  if(typeof entryId!=='string'||entryId.length>100||!/^AF-[A-Z0-9-]+-F[1-9][0-9]*$/.test(entryId))fail('Choose a returned AlphaFold database entry identity.',400);
  const records=await lookupAlphaFold(accession,fetcher),record=records.find(item=>item.entryId===entryId);
  if(!record)fail('Structure entry is not in the accession metadata response.',404);
  let url;try{url=new URL(record.cifUrl);}catch{fail('The database entry has no valid mmCIF file URL.',404);}
  if(url.origin!=='https://alphafold.ebi.ac.uk'||url.username||url.password||url.search||url.hash||!new RegExp(`^/files/${entryId}-model_v[0-9]+\\.cif$`).test(url.pathname))fail('Structure file is not an allowed fixed-origin AlphaFold entry.',400);
  const key=url.href,hit=cached.get(key);
  if(hit&&Date.now()-hit.at<300000)return structuredClone(hit.value);
  if(pending.has(key))return structuredClone(await pending.get(key));
  const operation=(async()=>{
    let response;try{response=await fetcher(key,{headers:{Accept:'text/plain','User-Agent':'BioLens/1.0'},redirect:'error',signal:AbortSignal.timeout(15000)});}catch{fail('Structure file retrieval failed or timed out.');}
    if(!response.ok)fail(`Structure file returned HTTP ${response.status}.`,response.status===404?404:502);
    if(Number(response.headers.get('content-length'))>maxFileBytes)fail('Structure file exceeds 8 MB.');
    if(!response.body)fail('Structure response body is unavailable.');
    const reader=response.body.getReader(),chunks=[];let bytes=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxFileBytes){await reader.cancel();fail('Structure file exceeds 8 MB.');}chunks.push(value);}}finally{reader.releaseLock();}
    const buffer=Buffer.concat(chunks),sha256=crypto.createHash('sha256').update(buffer).digest('hex');
    let coordinateMap;try{coordinateMap=parseStructureCoordinates(buffer.toString('utf8'));}catch(error){fail('Structure parse failed: '+error.message);}
    const provenance={provider:'AlphaFold Protein Structure Database',url:key,sha256,bytes,fetchedAt:new Date().toISOString(),entryId,accession:String(accession).toUpperCase(),metadataVersion:record.latestVersion??record.modelCreatedDate??null,contentType:response.headers.get('content-type'),coordinates:'predicted model coordinates, not measured molecular conformation'};
    coordinateMap.provenance=provenance;
    const result={entryId,accession:provenance.accession,coordinateMap,provenance};
    const size=Buffer.byteLength(JSON.stringify(result));
    const current=cached.get(key);
    if(current){cached.delete(key);cacheBytes-=current.bytes;}
    if(size<=maxCacheBytes){while(cached.size>=20||cacheBytes+size>maxCacheBytes){const oldest=cached.keys().next().value;cacheBytes-=cached.get(oldest).bytes;cached.delete(oldest);}cached.set(key,{at:Date.now(),bytes:size,value:result});cacheBytes+=size;}
    return result;
  })();
  pending.set(key,operation);try{return structuredClone(await operation);}finally{pending.delete(key);}
}
