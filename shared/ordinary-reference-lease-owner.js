const retired=()=>new DOMException('Ordinary reference generation retired.','AbortError');
const current=predicate=>{try{return predicate()===true;}catch{return false;}};
function requestShape(identity){
 if(typeof identity!=='string')throw TypeError('Serialized ordinary request identity required.');
 let request;try{request=JSON.parse(identity);}catch{throw TypeError('Serialized ordinary request identity required.');}
 if(!request||typeof request!=='object'||Array.isArray(request)||!Object.hasOwn(request,'models')||!Array.isArray(request.models)||request.models.some(model=>typeof model!=='string'))throw TypeError('Complete serialized ordinary models required.');
 const models=request.models,context=[];
 for(const key of Object.keys(request))if(key!=='models'){
  const value=request[key];
  if(value!==null&&!['string','number','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))throw TypeError('Primitive original ordinary request context required.');
  context.push([key,value]);
 }
 const counts=new Map();for(const model of models)counts.set(model,(counts.get(model)||0)+1);
 return {context,counts};
}
function extendsShape(previous,next){return previous.context.length===next.context.length&&previous.context.every(([key,value],index)=>key===next.context[index][0]&&Object.is(value,next.context[index][1]))&&[...previous.counts].every(([key,count])=>(next.counts.get(key)||0)>=count);}
const stableJSONEnvironment=()=>!Object.getOwnPropertyDescriptor(Object.prototype,'toJSON')&&!Object.getOwnPropertyDescriptor(Array.prototype,'toJSON')&&Object.getPrototypeOf(Object.prototype)===null&&Object.getPrototypeOf(Array.prototype)===Object.prototype;

// Physical ownership only. Generations capture their own predicates and abortable
// waits; canceling an obsolete computation never aborts a transferred transport.
export function createOrdinaryReferenceLeaseOwner(){
 let session=null,generation=null;
 const leaseEntries=new WeakMap();
 const release=entry=>{if(!entry.live)return;entry.live=false;for(const waiter of [...entry.waiters])waiter.cancel();entry.controller.abort();entry.lease.release();entry.value=null;entry.error=null;};
 function dispose(){generation?.cancel();generation=null;if(session){for(const entry of session.entries.values())release(entry);session.entries.clear();session=null;}}
 function open({identity,isCurrent,acquire,query,intervals}){
  generation?.cancel();
  const previous=session;
  let nextShape,oldShape;try{nextShape=requestShape(identity);if(previous)oldShape=requestShape(previous.identity);}catch(error){dispose();throw error;}
  const transferable=stableJSONEnvironment();
  if(previous&&(!previous.transferable||!transferable||!extendsShape(oldShape,nextShape)||!current(previous.isCurrent)||!current(isCurrent)))dispose();
  if(!current(isCurrent))throw retired();
  if(!session)session={identity,isCurrent,transferable,entries:new Map()};
  else{session.identity=identity;session.isCurrent=isCurrent;session.transferable=transferable;}
  const captured=session,controller=new AbortController(),used=new Set(),waiters=new Set();let live=true;
  const owns=()=>live&&!controller.signal.aborted&&session===captured&&current(isCurrent)&&[...used].every(entry=>entry.live&&current(entry.isCurrent));
  const result={
   isCurrent:owns,
   cancel(){if(!live)return;live=false;controller.abort();for(const waiter of [...waiters])waiter.cancel();used.clear();},
   fail(){
    const failed=[...used];
    result.cancel();
    for(const entry of failed){release(entry);for(const [key,value]of captured.entries)if(value===entry)captured.entries.delete(key);}
   },
   ready(lease){
    const entry=leaseEntries.get(lease);
    if(!entry||!entry.live||!owns())return Promise.reject(retired());
    if(entry.settled)return entry.error?Promise.reject(entry.error):Promise.resolve(entry.value);
    return new Promise((resolve,reject)=>{
     const waiter={settle(value,error){entry.waiters.delete(waiter);waiters.delete(waiter);if(error)reject(error);else resolve(value);},cancel(){waiter.settle(null,retired());}};
     entry.waiters.add(waiter);waiters.add(waiter);
    });
   },
   acquire(interval){
    if(!owns())throw retired();
    const key=interval.start+':'+interval.end;
    let entry=captured.entries.get(key);
    if(entry&&(!entry.live||!current(entry.isCurrent))){release(entry);captured.entries.delete(key);entry=null;}
    if(!entry){
     const physicalController=new AbortController();let lease;
     try{lease=acquire({...query,start:interval.start,end:interval.end,generation:physicalController,signal:physicalController.signal});}
     catch(error){physicalController.abort();throw error;}
     entry={lease,controller:physicalController,isCurrent,live:true,start:interval.start,end:interval.end,waiters:new Set(),settled:false,value:null,error:null};
     leaseEntries.set(lease,entry);
     const observed=entry;
     Promise.resolve(lease.ready).then(value=>{if(!observed.live)return;observed.settled=true;observed.value=value;for(const waiter of [...observed.waiters])waiter.settle(value,null);},error=>{if(!observed.live)return;observed.settled=true;observed.error=error;for(const waiter of [...observed.waiters])waiter.settle(null,error);});
     if(!owns()||!current(entry.isCurrent)){release(entry);throw retired();}
     captured.entries.set(key,entry);
     // acquire has completed the actual store preflight and synchronously joined
     // overlapping pending tasks. Only now can the old consumers be released.
     for(const [oldKey,old]of captured.entries)if(old!==entry&&old.start>=entry.start&&old.end<=entry.end){release(old);captured.entries.delete(oldKey);}
    }
    used.add(entry);return entry.lease;
   }
  };
  // Growth implies retained old intervals remain required. This also prevents
  // accidental retention if an inconsistent caller supplies another interval set.
  for(const [key,entry]of captured.entries)if(!intervals.some(interval=>interval.start<=entry.start&&interval.end>=entry.end)){release(entry);captured.entries.delete(key);}
  generation=result;return result;
 }
 return Object.freeze({open,dispose});
}
