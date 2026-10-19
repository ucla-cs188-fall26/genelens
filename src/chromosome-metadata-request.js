import {api} from './api.js';

export const CHROMOSOME_METADATA_READ_TIMEOUT=20000;
const aborted=()=>Object.assign(Error('Chromosome metadata read was retired.'),{name:'AbortError'});
/** GET observation only. Aborting is requested, not physical I/O certification. */
export function createChromosomeMetadataRequest({request=api,setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=CHROMOSOME_METADATA_READ_TIMEOUT}={}){
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>CHROMOSOME_METADATA_READ_TIMEOUT)throw Error('Invalid chromosome metadata observation deadline.');
 return async function readChromosomeMetadata(url,{signal}={}){
  const match=typeof url==='string'&&/^\/genome\/([\w.-]{1,80})\/chromosomes$/.exec(url);
  if(!match||['.','..'].includes(match[1]))throw Error('An exact chromosome metadata GET path is required.');
  if(signal&&(typeof signal.aborted!=='boolean'||typeof signal.addEventListener!=='function'||typeof signal.removeEventListener!=='function'))throw Error('A valid metadata read retirement signal is required.');
  if(signal?.aborted)throw aborted();
  const controller=new AbortController();let timer,settled=false,onAbort;
  const canceled=new Promise((_,reject)=>{onAbort=()=>{if(settled)return;reject(aborted());controller.abort();};signal?.addEventListener('abort',onAbort,{once:true});});
  let expire;
  const deadline=new Promise((_,reject)=>{expire=()=>{if(settled)return;reject(Object.assign(Error(`Chromosome metadata remains unconfirmed after ${timeoutMs/1000} seconds. Retry this metadata read explicitly; working DNA and local preparations are retained.`),{name:'ChromosomeMetadataReadTimeout'}));controller.abort();};});
  try{
   timer=setTimer(expire,timeoutMs);
   if(signal?.aborted)onAbort();
   return await Promise.race([Promise.resolve().then(()=>{if(controller.signal.aborted)throw aborted();return request(url,undefined,{signal:controller.signal});}),deadline,canceled]);
  }finally{settled=true;clearTimer(timer);signal?.removeEventListener('abort',onAbort);}
 };
}
