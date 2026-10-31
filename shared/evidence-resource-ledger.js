// Explicit accounting units only. No global owner, runtime capacity defaults,
// provider permission decision, browser-heap claim or automatic payload eviction.
const fields=['readers','transientBytes','retainedBytes','rowSlots','keySlots'];
const zero=()=>Object.fromEntries(fields.map(key=>[key,0]));
const abort=()=>new DOMException('Evidence resource owner retired.','AbortError');
function vector(value){
 if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==fields.length)throw TypeError('Exact nonnegative safe integer resource vector required.');
 const entries=fields.map(key=>{const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor||!Object.hasOwn(descriptor,'value')||!Number.isSafeInteger(descriptor.value)||descriptor.value<0)throw TypeError('Exact nonnegative safe integer resource vector required.');return [key,descriptor.value];});
 return Object.freeze(Object.fromEntries(entries));
}
const same=(left,right)=>fields.every(key=>left[key]===right[key]);
const fits=(used,cost,capacity)=>fields.every(key=>cost[key]<=capacity[key]-used[key]);
function calculate(...terms){const value=terms.reduce((sum,[factor,count])=>sum+factor*count,0);if(!Number.isSafeInteger(value)||value<0)throw RangeError('Resource accounting safe integer overflow.');return value;}

// Proposed conservative wire-scaled accounting calculator, NOT an endorsed
// production capacity/default or estimate of engine object overhead.
export function evidenceReservationFromLimits(limits){
 const {maxFrameBytes:F,maxTotalBytes:T,maxObservedRows:R,maxFinalRows:N}=limits||{};
 if([F,T,R,N].some(value=>!Number.isSafeInteger(value)||value<1))throw TypeError('Positive safe integer wire limits required.');
 return vector({readers:1,transientBytes:calculate([1,T],[51,F]),retainedBytes:calculate([2,T],[2,F]),rowSlots:calculate([4,R],[2,N]),keySlots:calculate([8,T],[8,F])});
}

export function createEvidenceResourceLedger({actorId,sessionToken,isCurrent,capacity,foregroundReserve,structureReserve}={}){
 if(typeof actorId!=='string'||!actorId||!sessionToken||typeof sessionToken!=='object'||typeof isCurrent!=='function')throw TypeError('Explicit actor/session resource authority required.');
 const maximum=vector(capacity),reserve=vector(foregroundReserve);
 if(!fits(zero(),reserve,maximum))throw RangeError('Foreground reserve exceeds capacity.');
 const general=vector(Object.fromEntries(fields.map(key=>[key,maximum[key]-reserve[key]])));
 const structureEnabled=structureReserve!==undefined,structure=structureEnabled?vector(structureReserve):zero();
 if(!fits(zero(),structure,general))throw RangeError('Structure reserve exceeds nonforeground capacity.');
 const ordinary=vector(Object.fromEntries(fields.map(key=>[key,general[key]-structure[key]])));
 const used=zero(),resources=new Map(),allResources=new Set(),payloads=new Map(),waiting=[],issuedKeys=new WeakSet();
 let disposed=false,pumping=false;
 const live=()=>{if(disposed)return false;try{return isCurrent()===true&&!disposed;}catch{return false;}};
 const priority=resource=>[...resource.subscribers].some(sub=>sub.live&&sub.priority==='foreground')?'foreground':structureEnabled&&[...resource.subscribers].some(sub=>sub.live&&sub.priority==='structure')?'structure':'evidence';
 const debit=cost=>{for(const key of fields)used[key]+=cost[key];};
 const refund=cost=>{for(const key of fields){if(cost[key]>used[key])throw Error('Resource ledger underflow.');used[key]-=cost[key];}};
 function removeCurrent(resource){if(resources.get(resource.key)===resource)resources.delete(resource.key);}
 function settle(sub,error){if(sub.settled)return;sub.settled=true;if(error)sub.reject(error);else sub.resolve();}
 function pump(){
  if(pumping||disposed)return;
  if(!live()){dispose();return;}
  pumping=true;
  try{
   for(const category of structureEnabled?['foreground','structure','evidence']:['foreground','evidence']){
    const limit=category==='foreground'?maximum:category==='structure'?general:ordinary;let blockedHead=null;
    for(const resource of waiting){
     if(resource.status!=='waiting'||priority(resource)!==category)continue;
     if(blockedHead){
      // An admitted transport may need a zero-reader body constructor before
      // it can finish. Reader FIFO remains intact; such a follower may consume
      // only capacity beyond every currently available quota of the head.
      if(resource.reservation.readers)continue;
      if(!fields.every(key=>{const free=Math.max(0,limit[key]-used[key]);return resource.reservation[key]<=free-Math.min(free,blockedHead.reservation[key]);}))break;
     }else if(!fits(used,resource.reservation,limit)){if(!resource.reservation.readers)break;blockedHead=resource;continue;}
     resource.status='admitted';resource.balance={...resource.reservation};debit(resource.balance);
     for(const sub of resource.subscribers)settle(sub);
    }
   }
   for(let i=waiting.length-1;i>=0;i--)if(waiting[i].status!=='waiting')waiting.splice(i,1);
  }finally{pumping=false;}
 }
 function release(sub){
  if(!sub.live)return;
  sub.live=false;const resource=sub.resource;resource.subscribers.delete(sub);settle(sub,abort());
  if(!resource.subscribers.size){
   const owned=resource.status==='admitted';
   removeCurrent(resource);
   // Native abort intent is not confirmation that decoder buffers are gone.
   // Captured finish remains callable after last subscriber / owner retirement.
   if(owned)resource.status='retiring';
   else if(resource.status!=='retiring'){allResources.delete(resource);resource.status='released';}
   // Retire accounting/identity BEFORE invoking captured owner cancellation.
   try{if(owned)resource.onLastRelease?.();}finally{pump();}
  }else pump();
 }
 function dispose(){
  if(disposed)return;disposed=true;
  let failure;
  for(const resource of [...allResources])for(const sub of [...resource.subscribers])try{release(sub);}catch(error){failure??=error;}
  for(const payload of [...payloads.values()])for(const handle of [...payload.handles])if(!physicalHandles.has(handle))handle.release();
  resources.clear();waiting.length=0;
  if(failure)throw failure;
 }
 function assertLive(){if(!live()){dispose();throw abort();}}
 function releasePayload(payload){
  if(!payload.live||payload.references)return;
  payload.live=false;if(payloads.get(payload.token)===payload)payloads.delete(payload.token);refund(payload.cost);pump();
 }
 // Explicit captured cleanup ownership survives disposal. Default logical
 // handles keep their original owner-disposal semantics and qualifications.
 const physicalHandles=new WeakSet();
 function retain(sub,{token,cost}={},physical=false){
  assertLive();const resource=sub.resource;
  if(!sub.live||resource.status!=='admitted')throw Error('Payload transfer requires admitted resource reservation.');
  if(!token||typeof token!=='object')throw TypeError('Opaque immutable payload token required.');
  const amount=vector(cost);
  if(amount.readers||amount.transientBytes||amount.keySlots)throw Error('Only retained payload/row quota may transfer.');
  let payload=payloads.get(token);
  if(payload){if(!same(payload.cost,amount))throw Error('Conflicting payload cost.');}
  else{
   if(!fits(zero(),amount,resource.balance))throw Error('Payload transfer exceeds reserved quota.');
   for(const key of fields)resource.balance[key]-=amount[key];
   payload={token,cost:amount,references:0,handles:new Set(),live:true};payloads.set(token,payload);
   // Ownership transfer: amount remains in used, not another debit.
  }
  if(!resource.payloads.has(payload)){resource.payloads.add(payload);payload.references++;}
  payload.references++;let released=false;
  const handle={release(){if(released)return;released=true;payload.handles.delete(handle);if(!payload.live)return;payload.references--;releasePayload(payload);}};
  payload.handles.add(handle);if(physical)physicalHandles.add(handle);return handle;
 }
 function request({key,subscriber,priority:category,reservation,onLastRelease}={}){
  assertLive();
  if(!(typeof key==='string'&&key||key&&typeof key==='object'&&issuedKeys.has(key))||!subscriber||typeof subscriber!=='object'||!(category==='foreground'||category==='evidence'||structureEnabled&&category==='structure')||onLastRelease!==undefined&&typeof onLastRelease!=='function')throw TypeError('Explicit canonical resource/subscriber/demand required.');
  const amount=vector(reservation);let resource=resources.get(key);
  if(resource){if(!same(resource.reservation,amount))throw Error('Conflicting canonical resource reservation.');if([...resource.subscribers].some(sub=>sub.live&&sub.identity===subscriber))throw Error('Duplicate resource subscriber identity.');}
  else{
   resource={key,reservation:amount,balance:zero(),onLastRelease,subscribers:new Set(),payloads:new Set(),status:'waiting'};
   resources.set(key,resource);allResources.add(resource);
   if(!fits(zero(),amount,maximum))resource.status='refused';else waiting.push(resource);
  }
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});
  const sub={resource,identity:subscriber,priority:category,live:true,settled:false,resolve,reject};resource.subscribers.add(sub);
  if(resource.status==='refused'){const error=Error('Resource reservation cannot fit explicit total capacity.');error.name='ResourceLimitError';settle(sub,error);}
  else if(resource.status==='admitted')settle(sub);
  pump();
  return {ready,snapshot:()=>({status:sub.live?resource.status:'released',priority:priority(resource),reason:resource.status==='waiting'?'Waiting for explicit resource capacity.':resource.status==='refused'?'Reservation exceeds explicit resource capacity.':null}),release:()=>release(sub),retain:options=>retain(sub,options),retainPhysical:options=>retain(sub,options,true),finish(){
   if(['finished','released'].includes(resource.status))return;
   if(!['admitted','retiring'].includes(resource.status))throw Error('Only an admitted or retiring reader may finish.');
   // This handle closes only its captured resource, even after disposal or key
   // replacement. It grants no new admission/retention authority to stale owner.
   refund(resource.balance);resource.balance=zero();resource.status='finished';removeCurrent(resource);
   for(const payload of resource.payloads){payload.references--;releasePayload(payload);}resource.payloads.clear();
   if(!resource.subscribers.size)allResources.delete(resource);pump();
  }};
 }
 return {request,dispose,
  allocateResourceKey(){assertLive();const token=Object.freeze({});issuedKeys.add(token);return token;},
  // Foreign queries grant no authority and must not retire the captured owner.
  owns(scope){try{return scope?.actorId===actorId&&scope?.sessionToken===sessionToken&&live();}catch{return false;}},
  diagnostics:()=>({used:{...used},capacity:{...maximum},foregroundReserve:{...reserve},resources:resources.size,subscribers:[...allResources].reduce((n,resource)=>n+resource.subscribers.size,0),waiting:waiting.filter(resource=>resource.status==='waiting').length,retiring:[...allResources].filter(resource=>resource.status==='retiring').length,payloads:payloads.size,disposed})};
}
