import {materializeVcfRegion,prepareImportedGenotypeAnalysis,prepareCompactVariantRequest} from '../shared/vcf-materialization.js';
const cache=new Map();
export async function vcfSourceWork(operation,payload,{signal}={}){
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(operation==='vcf-region'&&(payload.track.assembly!==payload.track.vcfDataset.options.assembly||payload.range.genome!==payload.track.assembly))throw new Error('Compact VCF track/source/range assembly differs.');
 // Region keys use crypto source/context identity and immutable parser version,
 // not the legacy noncryptographic record fingerprint.
 const key=operation==='vcf-region'?JSON.stringify([payload.track.id,payload.track.vcfDataset.sourceSha256,payload.track.vcfDataset.context,payload.track.vcfDataset.parserVersion,payload.range]):null;
 if(key&&cache.has(key)){const saved=cache.get(key),dataset=payload.track.vcfDataset;if(saved.dataset.sourceChunks.length===dataset.sourceChunks.length&&saved.dataset.sourceChunks.every((chunk,index)=>chunk===dataset.sourceChunks[index])&&JSON.stringify(saved.dataset.options)===JSON.stringify(dataset.options)&&JSON.stringify(saved.dataset.samples)===JSON.stringify(dataset.samples)&&JSON.stringify(saved.dataset.contigs)===JSON.stringify(dataset.contigs)&&saved.dataset.variantCount===dataset.variantCount&&saved.dataset.recordCount===dataset.recordCount)return {...payload.track,...saved.scientific};}
 const result=typeof Worker==='undefined'?await (operation==='vcf-region'?materializeVcfRegion(payload.track,payload.range):operation==='variant-request'?prepareCompactVariantRequest(payload.input):prepareImportedGenotypeAnalysis(payload.input)):await new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./import-worker.js',import.meta.url),{type:'module'}),id=crypto.randomUUID();let timer;
  const finish=(error,value)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(value);};
  const abort=()=>finish(new DOMException('Cancelled','AbortError'));
  signal?.addEventListener('abort',abort,{once:true});worker.onmessage=({data})=>{if(data.id===id)finish(data.error?Error(data.error):null,data.result);};worker.onerror=event=>finish(Error(event.message||'Source materialization failed.'));timer=setTimeout(()=>finish(Error('Genotype source processing timed out.')),30000);worker.postMessage({id,operation,...payload});
 });
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
 if(key&&JSON.stringify(result.features).length<=4000000){const {features,status,sourceRecordCount,materializedRange}=result;cache.set(key,{dataset:structuredClone(payload.track.vcfDataset),scientific:{features,status,sourceRecordCount,materializedRange}});while(cache.size>8)cache.delete(cache.keys().next().value);}
 return result;
}
