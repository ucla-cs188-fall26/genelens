import {materializeVcfRegion,prepareImportedGenotypeAnalysis,prepareCompactVariantRequest} from '../shared/vcf-materialization.js';
const cache=new Map();let cacheBytes=0;
const jobs=new Map();let jobBytes=0;
const MAX_JOBS=8,MAX_JOB_BYTES=32_000_000;
const regionKey=payload=>JSON.stringify([payload.track.id,payload.track.vcfDataset.sourceSha256,payload.track.vcfDataset.context,payload.track.vcfDataset.parserVersion,payload.range]);
const sameDataset=(a,b)=>a.schema===b.schema&&a.sourceVersion===b.sourceVersion&&a.sourceChunks.length===b.sourceChunks.length&&a.sourceChunks.every((chunk,index)=>chunk===b.sourceChunks[index])&&JSON.stringify(a.options)===JSON.stringify(b.options)&&JSON.stringify(a.samples)===JSON.stringify(b.samples)&&JSON.stringify(a.contigs)===JSON.stringify(b.contigs)&&a.variantCount===b.variantCount&&a.recordCount===b.recordCount;
export function vcfSourceWork(operation,payload,{signal}={}){
 if(operation!=='vcf-region')return executeVcfSourceWork(operation,payload,{signal});
 if(signal?.aborted)return Promise.reject(new DOMException('Cancelled','AbortError'));
 if(payload.track.assembly!==payload.track.vcfDataset.options.assembly||payload.range.genome!==payload.track.assembly)return Promise.reject(Error('Compact VCF track/source/range assembly differs.'));
 const key=regionKey(payload),dataset=payload.track.vcfDataset;
 let job=[...(jobs.get(key)||[])].find(item=>!item.controller.signal.aborted&&sameDataset(item.dataset,dataset));
 if(!job){
  const bytes=new TextEncoder().encode(JSON.stringify(dataset)).length;
  const count=[...jobs.values()].reduce((n,list)=>n+list.size,0);
  if(count>=MAX_JOBS||bytes>MAX_JOB_BYTES-jobBytes)return Promise.reject(Error('Compact VCF region processing budget is busy; retry this source.'));
  const controller=new AbortController();job={dataset:structuredClone(dataset),controller,consumers:new Set(),bytes};
  if(!jobs.has(key))jobs.set(key,new Set());jobs.get(key).add(job);jobBytes+=bytes;
  job.promise=executeVcfSourceWork(operation,payload,{signal:controller.signal}).then(result=>({features:result.features,status:result.status,sourceRecordCount:result.sourceRecordCount,materializedRange:result.materializedRange,localQuery:result.localQuery}));
  job.promise.finally(()=>{jobs.get(key)?.delete(job);if(!jobs.get(key)?.size)jobs.delete(key);jobBytes-=bytes;}).catch(()=>{});
 }
 return new Promise((resolve,reject)=>{
  const consumer={},finish=(error,result)=>{if(!job.consumers.delete(consumer))return;signal?.removeEventListener('abort',abort);error?reject(error):resolve({...payload.track,...result});};
  const abort=()=>{finish(new DOMException('Cancelled','AbortError'));if(!job.consumers.size)job.controller.abort();};
  job.consumers.add(consumer);signal?.addEventListener('abort',abort,{once:true});
  job.promise.then(result=>finish(null,result),error=>finish(error));
 });
}
async function executeVcfSourceWork(operation,payload,{signal}={}){
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(operation==='vcf-region'&&(payload.track.assembly!==payload.track.vcfDataset.options.assembly||payload.range.genome!==payload.track.assembly))throw new Error('Compact VCF track/source/range assembly differs.');
 // Region keys use crypto source/context identity and immutable parser version,
 // not the legacy noncryptographic record fingerprint.
 const key=operation==='vcf-region'?regionKey(payload):null;
 if(key&&cache.has(key)){const saved=cache.get(key);if(sameDataset(saved.dataset,payload.track.vcfDataset))return {...payload.track,...saved.scientific};}
 const result=typeof Worker==='undefined'?await (operation==='vcf-region'?materializeVcfRegion(payload.track,payload.range):operation==='variant-request'?prepareCompactVariantRequest(payload.input):prepareImportedGenotypeAnalysis(payload.input)):await new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./import-worker.js',import.meta.url),{type:'module'}),id=crypto.randomUUID();let timer;
  const finish=(error,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(value);};
  const abort=()=>finish(new DOMException('Cancelled','AbortError'));
  signal?.addEventListener('abort',abort,{once:true});worker.onmessage=({data})=>{if(data.id===id)finish(data.error?Error(data.error):null,data.result);};worker.onerror=event=>finish(Error(event.message||'Source materialization failed.'));timer=setTimeout(()=>finish(Error('Genotype source processing timed out.')),30000);worker.postMessage({id,operation,...payload});
 });
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(key&&JSON.stringify(result.features).length<=4000000){const {features,status,sourceRecordCount,materializedRange,localQuery}=result;const bytes=new TextEncoder().encode(JSON.stringify([payload.track.vcfDataset,features,localQuery])).length;if(bytes<=32_000_000){cacheBytes-=cache.get(key)?.bytes||0;cache.set(key,{bytes,dataset:structuredClone(payload.track.vcfDataset),scientific:{features,status,sourceRecordCount,materializedRange,localQuery}});cacheBytes+=bytes;while(cache.size>8||cacheBytes>32_000_000){const oldest=cache.keys().next().value;cacheBytes-=cache.get(oldest).bytes;cache.delete(oldest);}}}
 return result;
}
