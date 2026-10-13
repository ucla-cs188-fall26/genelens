import {parseImport} from '../shared/import-format.js';
import {verifyProjectArchive} from '../shared/project-archive.js';
export function parseImportInWorker(text,options, {signal,timeoutMs=30000}={}){
  if(signal?.aborted)return Promise.reject(new DOMException('Import cancelled.','AbortError'));
  if(typeof Worker==='undefined')return Promise.resolve().then(async()=>{if(signal?.aborted)throw new DOMException('Import cancelled.','AbortError');const result=parseImport(text,options);if(result.format==='project')await verifyProjectArchive(result.project);return result;});
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./import-worker.js',import.meta.url),{type:'module'}),id=globalThis.crypto.randomUUID();
    let timer;
    const finish=(error,result)=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(result);};
    const abort=()=>finish(new DOMException('Import cancelled.','AbortError'));
    signal?.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>{if(data.id===id)finish(data.error?new Error(data.error):null,data.result);};
    worker.onerror=event=>finish(new Error(event.message||'Import worker failed.'));
    timer=setTimeout(()=>finish(new Error('Import parsing timed out. Reduce the file size.')),Math.max(100,Math.min(120000,timeoutMs)));
    try{worker.postMessage({id,text,options});}catch(error){finish(error);}
  });
}
