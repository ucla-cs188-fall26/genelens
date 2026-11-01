import {workspaceSourceReservation} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {validateChromosomeOverview} from './chromosome-overview-validation.js';

const sources=new WeakMap(),shapeKeys=['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits','maxOwnStringKeys','maxOwnKeyUnits','maxDepth'];
const abort=()=>new DOMException('Chromosome overview source retired.','AbortError');
const unavailable=()=>Error('Owned chromosome overview source is unavailable.');
function finish(ticket){if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(state==='admitted'||state==='retiring')ticket.finish();}
function wait(promise,signal){if(signal.aborted){Promise.resolve(promise).catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function shapeOf(response){
 const text=response.headers.get('x-biolens-overview-shape');if(typeof text!=='string'||text.length>1024)throw unavailable();const value=JSON.parse(text);
 if(!value||Object.keys(value).length!==shapeKeys.length||shapeKeys.some(key=>!Object.hasOwn(value,key)||!Number.isSafeInteger(value[key])||value[key]<0)||value.bytes<1||value.maxDepth<1)throw unavailable();return Object.freeze(value);
}
/** Only the native GET/JSON constructor below can publish an overview. No
 * caller object, clone, header alone or matching identifier grants provenance. */
export async function loadOwnedChromosomeOverview({scope,genome,chrom,size,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}){
 if(!scope?.ledger?.owns(scope)||typeof isCurrent!=='function'||typeof genome!=='string'||typeof chrom!=='string'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Exact overview resource scope and bounded scheduler required.');
 let alive=true,record=null,transport,sourceTicket,metadata,pin,reader,stream,confirmed=false,transportStarted=false;
 const controller=new AbortController(),stop=()=>{controller.abort();if(record)retire();};signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{try{return alive&&!controller.signal.aborted&&scope.ledger.owns(scope)&&isCurrent()===true&&!controller.signal.aborted;}catch{return false;}};
 const check=()=>{if(!current())throw abort();};
 const drop=()=>{if(!record||--record.references)return;record.pin.release();record.metadata.release();sources.delete(record.overview);record.overview=null;};
 function retire(){if(!alive)return;alive=false;controller.abort();signal?.removeEventListener('abort',stop);if(record){record.retirement.abort();drop();}}
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:genome.length+chrom.length,aliasCount:4});
  transport=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...envelope.reservation,readers:1}});
  await wait(transport.ready,controller.signal);check();metadata=transport.retain({token:{},cost:envelope.retainedCost});
  transportStarted=true;
  // Await native fetch settlement: a cancelled observer never refunds an
  // unconfirmed physical transport merely because its logical owner retired.
  const response=await fetch('/api/genome/'+encodeURIComponent(genome)+'/chromosome-overview?'+new URLSearchParams({chrom}),{signal:controller.signal});
  stream=response.body;check();if(!response.ok)throw Object.assign(Error('Chromosome overview request failed.'),{status:response.status});
  const shape=shapeOf(response),cost=workspaceSourceReservation(shape);
  sourceTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});
  await wait(sourceTicket.ready,controller.signal);check();const buffer=new Uint8Array(shape.bytes);let used=0;reader=stream.getReader();
  for(;;){check();const next=await wait(reader.read(),controller.signal);check();if(next.done){confirmed=true;break;}if(!(next.value instanceof Uint8Array)||next.value.byteLength>shape.bytes-used)throw unavailable();buffer.set(next.value,used);used+=next.value.byteLength;}
  if(used!==shape.bytes)throw unavailable();const overview=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));check();
  validateChromosomeOverview(overview,{genome,chrom,size});check();
  const frames=[{value:overview,keys:Reflect.ownKeys(overview),index:0}];let steps=0;
  while(frames.length){check();if(++steps>=workQuantum){steps=0;await wait(schedule(),controller.signal);check();}const frame=frames.at(-1);if(frame.index===frame.keys.length){Object.freeze(frame.value);frames.pop();continue;}const value=frame.value[frame.keys[frame.index++]];if(value&&typeof value==='object')frames.push({value,keys:Reflect.ownKeys(value),index:0});}
  check();pin=sourceTicket.retain({token:{},cost:cost.retained});
  record={overview,scope,shape,pin,metadata,visualIdentity:Object.freeze({}),references:1,retirement:new AbortController(),current,drop};pin=null;metadata=null;sources.set(overview,record);
  return Object.freeze({overview,retire,isCurrent:()=>current()});
 }catch(error){retire();throw error;}
 finally{
  pin?.release();metadata?.release();
  if(stream&&!confirmed){try{await (reader?reader.cancel():stream.cancel());confirmed=true;}catch{}}
  if(reader)try{reader.releaseLock();}catch{confirmed=false;}
  if(confirmed||!transportStarted||!stream){finish(sourceTicket);finish(transport);}else{sourceTicket?.release();transport?.release();}
  if(!record)signal?.removeEventListener('abort',stop);
 }
}
export function readOwnedChromosomeOverview(overview,scope){
 const record=sources.get(overview);
 function current(){if(!record||record.retirement.signal.aborted)return false;if(!record.current()){record.retirement.abort();return false;}return true;}
 if(!record||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!current())return null;
 const bounds=Object.freeze({maxOwnStringKeys:record.shape.maxOwnStringKeys,maxOwnKeyUnits:record.shape.maxOwnKeyUnits,maxOwnSymbols:0});
 return Object.freeze({visualIdentity:record.visualIdentity,sourceCompleteness:overview.sourceCompleteness??null,displayCompleteness:overview.displayCompleteness??null,sourceVersion:overview.sourceVersion??null,versionStatus:overview.versionStatus??'unverified',sourceVersionMeaning:overview.sourceVersionMeaning??null,immutableSnapshot:false,isCurrent:current,counts:record.shape,async acquire({signal}={}){
  if(!current()||signal?.aborted)throw abort();const cost=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1}),ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});let pin;
  try{await wait(ticket.ready,signal?AbortSignal.any([signal,record.retirement.signal]):record.retirement.signal);if(!current())throw abort();pin=ticket.retain({token:{},cost:cost.retainedCost});record.references++;let released=false;
   return Object.freeze({genes:overview.genes,track:overview.track,sourceVersion:overview.sourceVersion,genome:overview.genome,chrom:overview.chrom,counts:record.shape,enumerationBounds:bounds,retirementSignal:record.retirement.signal,isCurrent:()=>!released&&current(),release(){if(released)return;released=true;pin.release();record.drop();}});
  }finally{finish(ticket);}
 }});
}
