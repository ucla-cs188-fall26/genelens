import {readOwnedCustomGeneOverview} from './owned-custom-gene-overview.js';
import {readOwnedCanonicalCatalogue} from './owned-workspace-canonical-catalogue.js';
const publishedBindings=new WeakMap();
export function readOwnedWorkingGeneStyles(binding,models){const record=publishedBindings.get(binding);if(!record||!Array.isArray(models)||!record.current())return null;const styles=models.map(model=>model&&typeof model==='object'?record.styles.get(model)??null:null);return record.current()?Object.freeze(styles):null;}
const abort=()=>new DOMException('Working gene palette binding retired.','AbortError');
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Error('Working gene palette accounting exceeds safe integer capacity.');return value;};
const sum=(...values)=>integer(values.reduce((a,b)=>a+integer(b),0));
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(value,signal){if(signal.aborted){Promise.resolve(value).catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(value).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const scalar=value=>typeof value==='string'||typeof value==='number'&&Number.isFinite(value);
function modelKey(model){const track=model.transcriptSource?.track??model.track,id=model.sourceRecordId||model.id;return scalar(track)&&scalar(id)?JSON.stringify([track,id]):null;}
/** Presentation colors only. Both immutable source graphs retain their native
 * leases; exact canonical model pointers, never clone/name equality, own styles. */
export async function prepareOwnedWorkingGeneStyleBinding({catalogue,overview,scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Exact working palette source owner required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native working palette cancellation signal required.');
 const canonical=readOwnedCanonicalCatalogue(catalogue,scope),palette=readOwnedCustomGeneOverview(overview,scope);if(!canonical||!palette)throw Error('Original owned working palette sources are unavailable.');
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();let models,genes,ticket,pin,transferred=false,steps=0,live=true;
 const current=()=>{try{return live&&!controller.signal.aborted&&isCurrent()===true&&models?.isCurrent()===true&&genes?.isCurrent()===true;}catch{return false;}},check=()=>{if(!current())throw abort();};
 const step=async()=>{if(++steps>=workQuantum){steps=0;check();await wait(schedule(),controller.signal);check();}};
 try{
  models=await canonical.acquire({signal:controller.signal});genes=await palette.acquire({signal:controller.signal});models.retirementSignal.addEventListener('abort',stop);genes.retirementSignal.addEventListener('abort',stop);if(models.retirementSignal.aborted||genes.retirementSignal.aborted)stop();check();
  const M=integer(canonical.models.length),N=integer(genes.genes.length);let units=0;
  for(const model of canonical.models){await step();const track=model.transcriptSource?.track??model.track,id=model.sourceRecordId||model.id;units=sum(units,typeof track==='string'?track.length:32,typeof id==='string'?id.length:32);}
  const retainedBytes=sum(integer(512*N),integer(256*M),integer(12*units),4096),retainedRows=sum(integer(16*N),integer(8*M),128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:sum(retainedBytes,integer(128*N),integer(64*M)),retainedBytes,rowSlots:sum(retainedRows,integer(4*N),integer(2*M)),keySlots:sum(integer(8*N),integer(4*M),64)}});await wait(ticket.ready,controller.signal);check();
  const byIdentity=new Map();
  for(let index=0;index<N;index++){await step();const gene=genes.genes[index],style=genes.colors[index],key=gene.sourceIdentity;let item=byIdentity.get(key);if(!item){item={style,count:0,expected:gene.fragmentCount,indices:new Set(),invalid:false};byIdentity.set(key,item);}item.count++;if(style!==item.style||!Number.isSafeInteger(gene.fragmentCount)||gene.fragmentCount<1||gene.fragmentCount!==item.expected||!Number.isSafeInteger(gene.fragmentIndex)||gene.fragmentIndex<0||gene.fragmentIndex>=gene.fragmentCount||item.indices.has(gene.fragmentIndex))item.invalid=true;item.indices.add(gene.fragmentIndex);}
  const modelsByIdentity=new Map(),styles=new WeakMap();let matched=0;
  for(const model of canonical.models){await step();const key=modelKey(model);if(key!==null)modelsByIdentity.set(key,modelsByIdentity.has(key)?null:model);}
  for(const [key,model]of modelsByIdentity){await step();const item=byIdentity.get(key);if(model&&item&&!item.invalid&&item.count===item.expected&&item.style?.identity===key){styles.set(model,item.style);matched++;}}
  check();pin=ticket.retain({token:{},cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});finish(ticket);ticket=null;const heldPin=pin;pin=null;
  const result=Object.freeze({matchedModels:matched,isCurrent:current,release(){if(!live)return;live=false;controller.abort();signal?.removeEventListener('abort',stop);heldPin.release();models.retirementSignal.removeEventListener('abort',stop);genes.retirementSignal.removeEventListener('abort',stop);models.release();genes.release();}});publishedBindings.set(result,{current,styles});transferred=true;return result;
 }finally{pin?.release();finish(ticket);if(!transferred){live=false;controller.abort();signal?.removeEventListener('abort',stop);models?.retirementSignal.removeEventListener('abort',stop);genes?.retirementSignal.removeEventListener('abort',stop);models?.release();genes?.release();}}
}
