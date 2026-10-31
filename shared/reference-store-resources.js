import {estimateEvidenceEnvelope} from './evidence-projection-policy.js';
import {observeReferenceTiming,referenceTimingNow} from './reference-timing-observer.js';
import {recordReferenceStoreCause,referenceStoreDiagnosticEnabled} from './reference-store-cause-diagnostic.js';
const presentationRootRetirementAliases=12;
const fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const priorities={'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'};
const classes={'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'};
const abort=()=>new DOMException('Reference delivery retired.','AbortError');
const qualified=()=>Object.assign(Error('Reference transport lacks an exact prefunded body handoff.'),{name:'ReferenceQualificationError'});
let diagnosticSignals,diagnosticHosts;
function bindDiagnosticSignal(host,signal,ids){
 try{
 diagnosticSignals??=new WeakMap();diagnosticHosts??=new WeakSet();
 diagnosticSignals.set(signal,{host:new WeakRef(host),ids});
 if(!diagnosticHosts.has(host)){
  diagnosticHosts.add(host);
  Object.defineProperty(host,'__BIOLENS_REFERENCE_DELIVERY_BINDINGS__',{configurable:true,value:Object.freeze({forSignal(value){const binding=diagnosticSignals.get(value);return binding?.host.deref()===host?Object.freeze({...binding.ids}):null;}})});
 }
 }catch{/* Optional readonly diagnostics cannot interrupt native delivery. */}
}
function vector(value){if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==5)throw TypeError('Exact reference resource vector required.');return Object.freeze(Object.fromEntries(fields.map(key=>{const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!Object.hasOwn(d,'value')||!Number.isSafeInteger(d.value)||d.value<0)throw TypeError('Exact reference resource vector required.');return [key,d.value];})));}
function mapping(input,expected){if(!input||Reflect.ownKeys(input).length!==4)throw TypeError('Finite reference demand mapping required.');for(const key of Object.keys(expected)){const d=Object.getOwnPropertyDescriptor(input,key);if(!d||!Object.hasOwn(d,'value')||d.value!==expected[key])throw TypeError('Reference demand mapping differs from trusted finite purposes.');}return Object.freeze({...expected});}

let presentationControls;
export const isReferencePresentationControl=value=>!!value&&presentationControls?.has(value)===true;
function presentationControl(pin,state){let held=pin;pin=null;const output=Object.freeze({isCurrent:()=>!!held&&state.live,release(){if(!held)return;const own=held;held=null;state.busy=false;own.release();}});(presentationControls??=new WeakMap()).set(output,state);return output;}

// Private adapter for the actual original store core. No App/default activation.
export function createGovernedReferenceStore(options,createCore){
 const {actorId,sessionToken,isCurrent=()=>true,resources}=options,ledger=resources?.ledger,scope={actorId,sessionToken};
 if(!ledger?.owns?.(scope))throw TypeError('Current explicit reference resource owner required.');
 const native=vector(resources.nativeReservation),storeCost=vector(resources.storeReservation),priority=mapping(resources.priorityByPurpose,priorities),serverClass=mapping(resources.serverClassByPurpose,classes);
 const dependencyScope=options.dependencyScope,workspaceId=dependencyScope?.workspaceId,scopeCurrent=dependencyScope?.isCurrent;
 const predicate=read=>{try{return typeof read==='function'&&read()===true;}catch{return false;}};
 if(dependencyScope!==undefined&&(!resources.structureReserve||typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||!predicate(scopeCurrent)))throw TypeError('Current captured workspace dependency scope and selected resource policy required.');
 const kindOf=consumer=>consumer.dependency?'selected':serverClass[consumer.purpose];
 const consumerCurrent=consumer=>!consumer.released&&(!consumer.dependency||predicate(scopeCurrent)&&predicate(consumer.dependency.isCurrent));
 // Only the PRIVATE original core passes its validated consumer here. Public
 // coverage/receiver options never supply a priority or this consumer identity.
 const presentationPriority=(consumer,child=false)=>{if(!consumer||!consumerCurrent(consumer)||!Object.hasOwn(priority,consumer.purpose))throw abort();return child?'evidence':consumer.dependency?'selected':priority[consumer.purpose];};
 if(native.readers!==1||storeCost.readers||storeCost.transientBytes||storeCost.keySlots)throw TypeError('One native reader and retained-only store envelope required.');
 // Opt-in policy must cover the entire approved C transport profile; a tiny
 // caller estimate cannot silently underfund its fixed decode buffer/workspace.
 if(native.transientBytes<64*1024*1024||native.retainedBytes<2*1024*1024||native.rowSlots<8192||native.keySlots<4*1024*1024)throw TypeError('Reference native policy does not cover the full scoped transport profile.');
 const maxBytes=options.maxBytes??8*1024*1024,maxSnapshots=options.maxSnapshotBytes??8*1024*1024,maxConsumers=options.maxConsumers??64,maxPending=options.maxPending??16;
 for(const bound of [maxBytes,maxSnapshots,maxConsumers,maxPending,options.maxRequestBases??100000])if(!Number.isSafeInteger(bound)||bound<=0)throw TypeError('Invalid original reference store bound.');
 // Each pending canonical task can retain one delivery per physical class.
 // Captured selected scope adds a fourth; legacy callers retain three.
 const deliveryClasses=dependencyScope===undefined?3:4;
 // Preserve the original three/four-class store contract. Typed presentation
 // bookkeeping may use only already declared headroom; it is not a legacy fee.
 // A typed entry without that reserve denies before allocating its new maps.
 const presentationControlRows=maxConsumers*8+8;
 const retainedFloor=2*(maxBytes+maxSnapshots),referenceFloor=maxConsumers*(64+maxPending)+maxConsumers*maxPending+deliveryClasses*maxPending+64+maxPending;
 const presentationFloor=referenceFloor+presentationControlRows,presentationSupported=Number.isSafeInteger(presentationFloor)&&storeCost.rowSlots>=presentationFloor;
 if(!Number.isSafeInteger(retainedFloor)||!Number.isSafeInteger(referenceFloor)||storeCost.retainedBytes<retainedFloor||storeCost.rowSlots<referenceFloor)throw TypeError('Reference store envelope does not cover its original declared budgets.');
 let disposed=false,api,core,envelopePin,envelopeGranted=false,envelopeError,poolReferences=1;
 const dropPool=()=>{if(--poolReferences)return;envelopePin?.release();envelopePin=null;};
 let presentationControlState=null;
 let snapshotWaiters;
 const records=new Map(),consumerErrors=new WeakMap(),dependencyErrors=new WeakMap();
 const trace=(event,record,delivery,cause=null,status=null)=>{if(referenceStoreDiagnosticEnabled(globalThis.window)){const ids=recordReferenceStoreCause(globalThis.window,{event,cause,status,task:record.task,delivery,source:record.task.query.source,start:record.task.query.start,end:record.task.query.end,kind:delivery.kind,winner:delivery.winner===true,subscribers:delivery.subscribers.size});if(event==='delivery-queued'&&ids)bindDiagnosticSignal(globalThis.window,delivery.controller.signal,ids);}};
 const clock=options.timingNow??referenceTimingNow;
 function physical(record,delivery,event){
  const bits={'request-queued':1,'network-start':2,'decode-start':4};
  delivery.timingFlags|=bits[event]??0;
  const recipients=[...record.task.subscribers].filter(consumer=>!consumer.released&&consumer.onPhysicalTiming);
  if(!recipients.length)return;
  let at=null;try{const value=clock();if(Number.isFinite(value)&&value>=0)at=value;}catch{}
  for(const consumer of recipients){
   if(!current(record))break;
   if(!consumer.released)consumer.onPhysicalTiming?.(delivery.token,event,at);
  }
 }
 const live=()=>{try{return !disposed&&ledger.owns(scope)&&isCurrent()===true;}catch{return false;}};
 const envelope=ledger.request({key:ledger.allocateResourceKey(),subscriber:Object.freeze({}),priority:'foreground',reservation:storeCost});
 const envelopeReady=envelope.ready.then(()=>{
  envelopeGranted=true;if(!live()){envelope.release();envelope.finish();throw abort();}
  envelopePin=envelope.retainPhysical({token:Object.freeze({}),cost:storeCost});envelope.finish();
 },error=>{envelopeError=error;throw error;});envelopeReady.catch(()=>{});
 const notify=record=>{for(const consumer of [...record.task.subscribers])api?.notify(consumer);};
 const current=record=>live()&&record.active&&!record.task.cancelled&&record.task.subscribers.size>0;
 const deliveryCurrent=delivery=>current(delivery.record)&&!delivery.retired&&[...delivery.subscribers.keys()].some(consumerCurrent);
 function timing(record,delivery,event){
  physical(record,delivery,event);
  for(const consumer of [...delivery.subscribers.keys()]){
   if(!current(record)||delivery.retired)return;
   if(!consumer.released&&record.task.subscribers.has(consumer))observeReferenceTiming(consumer.onTiming,event);
  }
 }
 function recordFor(task){let record=records.get(task);if(!record){let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});record={task,active:true,deliveries:new Map(),ready,resolve,reject,chosen:null,observed:null,error:null};records.set(task,record);}return record;}
 function finishUnstarted(delivery){if(delivery.granted&&!delivery.started&&!delivery.finished){delivery.finished=true;delivery.head.finish();}}
 function retireDelivery(delivery,cause){
  if(delivery.retired)return;delivery.retired=true;trace('delivery-retired',delivery.record,delivery,cause);if(!delivery.winner)physical(delivery.record,delivery,'retired');
  for(const ticket of delivery.subscribers.values())ticket.release();delivery.subscribers.clear();delivery.controller.abort();finishUnstarted(delivery);
  if(!delivery.winner){delivery.rawPin?.release();delivery.rawPin=null;}
 }
 function releaseBodies(record){for(const delivery of record.deliveries.values()){delivery.rawPin?.release();delivery.rawPin=null;}}
 function failIfExhausted(record){
  if(record.chosen||!current(record))return;
  const available=[...record.deliveries.values()].filter(delivery=>!delivery.retired&&delivery.subscribers.size);
  if(available.length&&available.every(delivery=>delivery.error)){
   record.error=available.find(delivery=>delivery.error.name==='ResourceLimitError')?.error??available[0].error;
   for(const consumer of record.task.subscribers)consumerErrors.set(consumer,record.error);
   record.reject(record.error);notify(record);
  }
 }
 function validateObserved(record,value){
  const version=api.validatePayload(record.task.query,value),sequence=value.sequence.toUpperCase();
  if(record.observed&&(record.observed.sequence!==sequence||record.observed.version!==version)){api.markConflict(record.task.query.key);record.error=Error('Conflicting observed reference deliveries.');record.reject(record.error);throw record.error;}
  record.observed??={sequence,version};
 }
 function startDelivery(record,delivery,delegate){
  if(delivery.startPromise)return;
  delivery.startPromise=(async()=>{
   try{
    await envelopeReady;await delivery.head.ready;delivery.granted=true;
    if(delivery.retired||!current(record)){finishUnstarted(delivery);throw abort();}
    notify(record);
    // User observers can synchronously retire the last consumer. No native
    // callback exists until delegate invocation, so retain the unspent proof.
    if(delivery.retired||!current(record)){finishUnstarted(delivery);throw abort();}
    timing(record,delivery,'request-admitted');
    if(delivery.retired||!current(record)){finishUnstarted(delivery);throw abort();}
    const purpose=[...delivery.subscribers.keys()].find(consumerCurrent)?.purpose;
    if(!purpose)throw abort();
    delivery.started=true;
    trace('delivery-start',record,delivery);
    const value=await delegate({...record.task.query,purpose,...(delivery.kind==='selected'?{dependencyContext:Object.freeze({context:'transcript-tool',workspaceId})}:{}),signal:delivery.controller.signal,isCurrent:()=>deliveryCurrent(delivery),
     onTiming:event=>timing(record,delivery,event),
     onValidatedResult:(body,allocation)=>{
      if(!deliveryCurrent(delivery))throw abort();
      if(delivery.rawValue||!Object.isFrozen(body)||!Number.isSafeInteger(allocation?.frameBytes)||allocation.frameBytes<1||allocation.frameBytes>1024*1024||allocation.rows!==0||allocation.bases!==record.task.query.end-record.task.query.start)throw qualified();
      validateObserved(record,body);
      const ticket=[...delivery.subscribers.values()].find(ticket=>ticket.snapshot().status==='admitted');if(!ticket)throw abort();
      delivery.rawPin=ticket.retain({token:body,cost:{readers:0,transientBytes:0,retainedBytes:2*allocation.frameBytes,rowSlots:0,keySlots:0}});delivery.rawValue=body;
      trace('delivery-validated',record,delivery);
     },
     onReaderCleanup:receipt=>{const status=receipt?.status;trace('delivery-cleanup',record,delivery,null,status);if(status==='confirmed'&&!delivery.finished){delivery.finished=true;delivery.head.finish();notify(record);}}
    });
    if(!deliveryCurrent(delivery))throw abort();
    if(value!==delivery.rawValue||!delivery.rawPin)throw qualified();
    if(record.error)throw record.error;
    if(!record.chosen){record.chosen=delivery;delivery.winner=true;trace('delivery-chosen',record,delivery);physical(record,delivery,'selected');for(const other of record.deliveries.values())retireDelivery(other,'winner-selection');record.resolve(value);}
   }catch(error){
    delivery.error=error;
    if(delivery.kind==='selected'&&!delivery.retired&&current(record)&&error?.name!=='AbortError'&&error?.name!=='ResourceLimitError')for(const consumer of delivery.subscribers.keys())if(consumerCurrent(consumer))dependencyErrors.set(consumer,Object.freeze({status:'failed',reason:'Selected transcript dependency delivery failed.'}));
    if(!delivery.started)finishUnstarted(delivery);
    if(!record.chosen&&current(record)&&error?.name!=='AbortError'){failIfExhausted(record);notify(record);}
   }finally{
    if(!record.chosen||record.chosen!==delivery){delivery.rawPin?.release();delivery.rawPin=null;}
   }
  })();delivery.startPromise.catch(()=>{});
 }
 const hooks={
  dependency(input){const value=input.dependency;if(!dependencyScope||input.purpose!=='transcript-flank'||value?.context!=='transcript-tool'||!value.token||typeof value.token!=='object'||!predicate(value.isCurrent)||!predicate(scopeCurrent))throw TypeError('Current chosen transcript dependency context required.');return Object.freeze({token:value.token,isCurrent:value.isCurrent});},
  timingClock:clock,
  connect(value){api=value;},
  subscribed(task,consumer){
   const record=recordFor(task);record.joins??=new WeakMap();if(consumer.onPhysicalTiming)record.joins.set(consumer,new Map([...record.deliveries.values()].map(value=>[value,value.timingFlags])));if(record.chosen)return;
   const kind=kindOf(consumer);let delivery=record.deliveries.get(kind);
   if(!delivery||delivery.retired){delivery={record,token:Object.freeze({}),timingFlags:0,kind,key:ledger.allocateResourceKey(),subscribers:new Map(),controller:new AbortController(),started:false,granted:false,finished:false,retired:false,rawPin:null};record.deliveries.set(kind,delivery);for(const subscriber of task.subscribers)record.joins.get(subscriber)?.set(delivery,0);trace('delivery-queued',record,delivery);physical(record,delivery,'request-queued');}
   const ticket=ledger.request({key:delivery.key,subscriber:consumer,priority:consumer.dependency?'structure':priority[consumer.purpose],reservation:native,onLastRelease:()=>delivery.controller.abort()});delivery.head??=ticket;delivery.subscribers.set(consumer,ticket);
   // A late coalesced join did not observe the original queue/start window.
   if(!delivery.started)observeReferenceTiming(consumer.onTiming,'request-queued');
   // Combined ready can settle before a released subscriber's continuation.
   // Only an unstarted reservation may finish without a native cleanup receipt.
   ticket.ready.then(()=>{delivery.granted=true;if(delivery.retired||!current(record))finishUnstarted(delivery);notify(record);},error=>{delivery.error=error;failIfExhausted(record);notify(record);});
   notify(record);
   if(record.delegate)startDelivery(record,delivery,record.delegate);
  },
  released(task,consumer){
   const record=records.get(task);if(!record)return;for(const delivery of record.deliveries.values()){const ticket=delivery.subscribers.get(consumer);if(ticket){delivery.subscribers.delete(consumer);ticket.release();if(!delivery.subscribers.size)retireDelivery(delivery,'last-delivery-subscriber');}}
   if(!task.subscribers.size&&!record.chosen)record.reject(abort());
  },
  describeTiming(task,consumer){const record=records.get(task),joins=record?.joins?.get(consumer);if(!record||!joins)return null;return Object.freeze({alternatives:Object.freeze([...record.deliveries.values()].map(delivery=>Object.freeze({token:delivery.token,early:joins.get(delivery)??7}))),selected:record.chosen?.token??null});},
  request(task,delegate){const record=recordFor(task);record.delegate=delegate;for(const delivery of record.deliveries.values())startDelivery(record,delivery,delegate);return record.ready;},
  admitted(task){releaseBodies(recordFor(task));},
  finished(task){const record=records.get(task);if(!record)return;record.active=false;for(const delivery of record.deliveries.values())retireDelivery(delivery,'task-finished');releaseBodies(record);records.delete(task);},
  resourceFailure(task,error){return error?.name==='ResourceLimitError';},
  dependencyState(consumer){return dependencyErrors.get(consumer);},
  resourceState(consumer){
   const error=consumerErrors.get(consumer)??envelopeError;if(error?.name==='ResourceLimitError')return Object.freeze({status:'refused',kind:'capacity',reason:'Reference request cannot fit the explicit resource policy.'});
   if(!envelopePin)return Object.freeze({status:'waiting',kind:'store',reason:'Waiting for reference store resource capacity.'});
   for(const task of consumer.tasks){const record=records.get(task);if(record?.chosen)continue;const delivery=record?.deliveries.get(kindOf(consumer)),ticket=delivery?.subscribers.get(consumer),state=ticket?.snapshot();if(state?.status==='waiting'||state?.status==='refused')return Object.freeze({...state,kind:'reader'});}
   return null;
  },
  presentationSupported:()=>presentationSupported,
  ownsPresentationControl(value){return presentationControls?.get(value)===presentationControlState;},
  async capturePresentationControl({signal}={},consumer){
   if(!presentationSupported)throw Object.assign(Error('Reference presentation bookkeeping is outside the declared store envelope.'),{name:'ResourceLimitError'});
   const plannedPriority=presentationPriority(consumer),reference=new WeakRef(consumer);consumer=null;
   if(!live()||!envelopePin||signal?.aborted)throw abort();
   presentationControlState??={busy:false,live:true};if(presentationControlState.busy)throw Object.assign(Error('Reference presentation receiver already exists.'),{name:'ResourceLimitError'});
   presentationControlState.busy=true;let ticket,pin,accepted=false;const stop=()=>ticket?.release();(snapshotWaiters??=new Set()).add(stop);signal?.addEventListener('abort',stop,{once:true});
   try{const cost=estimateEvidenceEnvelope({intentUnits:0,aliasCount:64});ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:plannedPriority,reservation:cost.reservation});if(signal?.aborted||!live())stop();await ticket.ready;if(signal?.aborted||!live()||!reference.deref()||!consumerCurrent(reference.deref()))throw abort();pin=ticket.retainPhysical({token:Object.freeze({}),cost:cost.retainedCost});const result=presentationControl(pin,presentationControlState);pin=null;accepted=true;return result;}
   finally{signal?.removeEventListener('abort',stop);snapshotWaiters.delete(stop);if(ticket){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}if(!accepted){presentationControlState.busy=false;pin?.release();}}
  },
  async captureSnapshotBacking({signal,stream=false,child=false,retirementControl=false,preview=false}={},consumer){
   if(!presentationSupported)throw Object.assign(Error('Reference presentation bookkeeping is outside the declared store envelope.'),{name:'ResourceLimitError'});
   // Original limit200: excerpt/complement/DOM strings and the two label
   // copies fit this named fixed copy allowance plus both actual source names.
   const renderActor=options.actorId,renderGenome=consumer.query.source.assembly,renderChrom=consumer.query.chrom,metadataSession=options.sessionToken;
   const previewUnits=preview?2*(consumer.query.source.assembly.length+consumer.query.chrom.length)+2048:0;
   const plannedPriority=presentationPriority(consumer,child),reference=new WeakRef(consumer);consumer=null;
   if(!live()||!envelopePin||signal?.aborted)throw abort();
   // Existing fixed store pool is shared, not charged again for the same DNA.
   poolReferences++;let ticket,pin,accepted=false;const stop=()=>ticket?.release();
   signal?.addEventListener('abort',stop,{once:true});(snapshotWaiters??=new Set()).add(stop);
   try{
    const cost=estimateEvidenceEnvelope({intentUnits:previewUnits,aliasCount:stream?128+(retirementControl?presentationRootRetirementAliases:0)+(preview?32:0):4});ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:plannedPriority,reservation:cost.reservation});if(signal?.aborted||!live())stop();await ticket.ready;if(signal?.aborted||!live()||!reference.deref()||!consumerCurrent(reference.deref()))throw abort();
    pin=ticket.retainPhysical({token:Object.freeze({}),cost:cost.retainedCost});let held=true,output;
    if(!stream)output=Object.freeze({release(){if(!held)return;held=false;const own=pin;pin=null;own.release();dropPool();}});
    else{
     let bodyHeld=true,auxiliary=null,producer=null;const producerGrants=new WeakSet();
     const bodyCurrent=()=>held&&bodyHeld&&live()&&!!reference.deref()&&consumerCurrent(reference.deref());
     const releaseBody=()=>{if(!bodyHeld)return;bodyHeld=false;if(auxiliary?.pending)auxiliary.ticket?.release();if(producer?.pending)producer.ticket?.release();dropPool();};
     async function prepareProducerControl({signal}={}){
      if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Reference producer cancellation required.');
      if(!bodyCurrent()||signal?.aborted)throw abort();
      if(producer)throw Object.assign(Error('Reference producer control already has an owner.'),{name:'ResourceLimitError'});
      const entry={ticket:null,pending:true};producer=entry;let producerPin,transferred=false;
      const stop=()=>entry.ticket?.release();signal?.addEventListener('abort',stop,{once:true});snapshotWaiters.add(stop);
      try{
       const cost=estimateEvidenceEnvelope({intentUnits:0,aliasCount:16});entry.ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:plannedPriority,reservation:cost.reservation});if(!bodyCurrent()||signal?.aborted)stop();await entry.ticket.ready;if(!bodyCurrent()||signal?.aborted)throw abort();
       producerPin=entry.ticket.retainPhysical({token:Object.freeze({}),cost:cost.retainedCost});entry.pending=false;let own=producerPin;producerPin=null;
       const control=Object.freeze({isCurrent:()=>!!own&&ledger.owns({actorId:renderActor,sessionToken:metadataSession}),release(){if(!own)return;const pin=own;own=null;pin.release();if(producer===entry)producer=null;}});producerGrants.add(control);transferred=true;return control;
      }finally{
       signal?.removeEventListener('abort',stop);snapshotWaiters.delete(stop);const ticket=entry.ticket;entry.ticket=null;if(ticket){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
       if(!transferred){producerPin?.release();if(producer===entry)producer=null;}
      }
     }
     async function prepareRenderControl({signal,actorId,genome,chrom}={}){
      if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Reference render cancellation required.');
      if(!bodyCurrent()||signal?.aborted||actorId!==renderActor||genome!==renderGenome||chrom!==renderChrom)throw abort();
      if(auxiliary)throw Object.assign(Error('Reference render control already has an owner.'),{name:'ResourceLimitError'});
      // This fixed single pending slot is created under the already admitted
      // stream wrapper. No caller count/priority or unbounded waiter collection.
      const entry={ticket:null,pending:true};auxiliary=entry;let controlPin,transferred=false;
      const stop=()=>entry.ticket?.release();signal?.addEventListener('abort',stop,{once:true});snapshotWaiters.add(stop);
      try{
       const cost=estimateEvidenceEnvelope({intentUnits:2*(actorId.length+genome.length+chrom.length),aliasCount:32});actorId=null;genome=null;chrom=null;
       entry.ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:plannedPriority,reservation:cost.reservation});if(!bodyCurrent()||signal?.aborted)stop();await entry.ticket.ready;if(!bodyCurrent()||signal?.aborted)throw abort();
       controlPin=entry.ticket.retainPhysical({token:Object.freeze({}),cost:cost.retainedCost});entry.pending=false;let own=controlPin;controlPin=null;
       const control=Object.freeze({release(){if(!own)return;const pin=own;own=null;pin.release();if(auxiliary===entry)auxiliary=null;}});transferred=true;return control;
      }finally{
       signal?.removeEventListener('abort',stop);snapshotWaiters.delete(stop);const ticket=entry.ticket;entry.ticket=null;if(ticket){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
       if(!transferred){controlPin?.release();if(auxiliary===entry)auxiliary=null;}
      }
     }
     output=Object.freeze({releaseBody,prepareRenderControl,prepareProducerControl,ownsProducerControl:value=>producerGrants.has(value)&&value.isCurrent(),release(){if(!held)return;held=false;const own=pin;pin=null;own.release();releaseBody();}});
    }
    accepted=true;return output;
   }finally{signal?.removeEventListener('abort',stop);snapshotWaiters.delete(stop);if(ticket){const state=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(state))ticket.finish();}if(!accepted){pin?.release();dropPool();}}
  },
  dispose(){
   if(disposed)return;disposed=true;if(presentationControlState)presentationControlState.live=false;for(const stop of snapshotWaiters??[])stop();for(const record of records.values()){record.active=false;record.reject(abort());for(const delivery of record.deliveries.values())retireDelivery(delivery,'store-disposed');releaseBodies(record);}records.clear();
   envelope.release();dropPool();if(envelopeGranted)envelope.finish();
  }
 };
 try{core=createCore({...options,isCurrent:live},hooks);}catch(error){hooks.dispose();throw error;}
 return core;
}
