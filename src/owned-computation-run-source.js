import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {workspaceSourceReservation} from './owned-workspace-publication.js';

const sources=new WeakMap(),freeze=Object.freeze,own=Object.getOwnPropertyDescriptor,keys=Reflect.ownKeys,parse=JSON.parse,apply=Reflect.apply;
const bodyOf=own(Response.prototype,'body').get,getReader=ReadableStream.prototype.getReader,read=ReadableStreamDefaultReader.prototype.read,cancel=ReadableStreamDefaultReader.prototype.cancel,cancelStream=ReadableStream.prototype.cancel,unlock=ReadableStreamDefaultReader.prototype.releaseLock;
const header='x-biolens-computation-run-shape',abort=()=>new DOMException('Original computation run source retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original native computation run source is unavailable.'),{name:'UnpreparableInputError'});
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring'||status==='released')ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function shapeOf(response){const text=response.headers.get(header);if(typeof text!=='string'||text.length>1024)throw unavailable();const value=parse(text),fields=['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits','maxOwnStringKeys','maxOwnKeyUnits','maxDepth'];if(!value||keys(value).length!==fields.length)throw unavailable();for(const field of fields)if(!Number.isSafeInteger(value[field])||value[field]<0)throw unavailable();if(value.bytes<1||value.maxDepth<1)throw unavailable();return freeze(value);}

/** The native authorized original-run GET is the ONLY constructor. Shape
 * headers, caller JSON, run IDs and server physical leases cannot register data.
 * This handles body ownership, not later reconstructed manifests or panel JSON. */
export async function readNativeComputationRun({workspaceId,runId,scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||typeof runId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(runId)||typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048)throw TypeError('Captured original computation run endpoint and bounded scheduler required.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native run cancellation signal required.');
 if(!scope?.ledger?.owns(scope))throw unavailable();
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=scope.ledger.owns(scope)&&isCurrent()===true&&!controller.signal.aborted&&scope.ledger.owns(scope);if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 const envelope=estimateEvidenceEnvelope({intentUnits:workspaceId.length+runId.length,aliasCount:4});let transport,ticket,metadata,pin,response,stream,reader,confirmed=false,buffer,text,snapshot,transferred=false;
 try{
  transport=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...envelope.reservation,readers:1}});await wait(transport.ready,controller.signal);check();metadata=transport.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  // Await the ACTUAL native fetch settlement, including abort cleanup. Racing a
  // caller signal must not refund a still-running transport.
  response=await fetch(`/api/workspaces/${workspaceId}/computation-runs/${runId}`,{method:'GET',headers:{'X-BioLens-Owned-Source':'computation-run-v1'},signal:controller.signal});stream=apply(bodyOf,response,[]);check();
  if(!response.ok)throw Object.assign(Error('Original computation run request failed.'),{status:response.status});
  const shape=shapeOf(response),cost=workspaceSourceReservation(shape);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,controller.signal);check();
  buffer=new Uint8Array(shape.bytes);reader=apply(getReader,stream,[]);let used=0;
  for(;;){check();const chunk=await wait(apply(read,reader,[]),controller.signal);check();if(chunk.done){confirmed=true;break;}if(!(chunk.value instanceof Uint8Array)||chunk.value.byteLength>shape.bytes-used)throw unavailable();buffer.set(chunk.value,used);used+=chunk.value.byteLength;}
  if(used!==shape.bytes)throw unavailable();text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);buffer=null;check();snapshot=parse(text);text=null;check();
  if(!snapshot||own(snapshot,'id')?.value!==runId||own(snapshot,'workspaceId')?.value!==workspaceId||own(snapshot,'userId')?.value!==scope.actorId)throw unavailable();
  // The authorized server constructor describes its exact serialized bytes.
  // Freeze the native tree cooperatively; this is not a caller DTO registrar.
  const frames=[{value:snapshot,keys:keys(snapshot),index:0}];let steps=0;
  while(frames.length){check();if(++steps>=workQuantum){steps=0;await wait(schedule(freeze({phase:'native-computation-run-freeze'})),controller.signal);check();}const frame=frames.at(-1);if(frame.index===frame.keys.length){freeze(frame.value);frames.pop();continue;}const value=own(frame.value,frame.keys[frame.index++])?.value;if(value&&typeof value==='object')frames.push({value,keys:keys(value),index:0});}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});
  const record={snapshot,scope,shape,controller,current,pin,metadata,released:false,references:1,drop(){if(--record.references)return;record.released=true;controller.abort();sources.delete(record.snapshot);record.snapshot=null;snapshot=null;pin.release();metadata.release();signal?.removeEventListener('abort',stop);}};sources.set(snapshot,record);
  let rootReleased=false;
  transferred=true;return freeze({get snapshot(){return rootReleased?null:record.snapshot;},counts:shape,retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&!record.released&&current(),release(){if(rootReleased)return;rootReleased=true;record.drop();}});
 }finally{
  buffer=null;text=null;if(!transferred){snapshot=null;pin?.release();metadata?.release();signal?.removeEventListener('abort',stop);}
  ticket?.release();transport?.release();
  if(!confirmed&&stream){try{await apply(reader?cancel:cancelStream,reader??stream,[]);confirmed=true;}catch{}}
  if(reader)try{apply(unlock,reader,[]);}catch{confirmed=false;}
  if(confirmed||!stream){finish(ticket);finish(transport);}
 }
}

export function readOwnedComputationRunSource(snapshot,scope){
 const record=snapshot&&typeof snapshot==='object'?sources.get(snapshot):null;
 if(!record||record.released||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 return freeze({counts:record.shape,isCurrent:()=>!record.released&&record.current(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native source cancellation signal required.');
  if(record.released||!record.current())throw abort();record.references++;let ticket,pin,transferred=false;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(record.released||!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const output=releasablePayloadHandle({snapshot:record.snapshot},{counts:record.shape,retirementSignal:record.controller.signal},()=>!record.released&&record.current(),()=>{pin.release();record.drop();});transferred=true;return output;}finally{finish(ticket);if(!transferred){pin?.release();record.drop();}}
 }});
}

