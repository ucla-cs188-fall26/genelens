/** Optional, lossy read-cache persistence ONLY. Never use for user documents,
 * recovery journals or any promise of durable data. Admission includes active
 * payload bytes; one writer owns the queue and failures never reject a read. */
export function createDisposableCacheWrites({write,maxEntries=32,maxBytes=16*1024*1024,report=()=>{}}){
 if(typeof write!=='function'||!Number.isSafeInteger(maxEntries)||maxEntries<1||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('Invalid disposable cache writer policy.');
 const queue=[],waiters=[];let entries=0,bytes=0,running=false;
 const notify=kind=>{try{report(kind);}catch{/* Infrastructure reporting cannot fail a valid read. */}};
 const settle=()=>{if(!entries)for(const resolve of waiters.splice(0))resolve();};
 async function drain(){
  while(queue.length){
   const item=queue.shift();
   try{await write(item.key,item.payload);}catch{notify('failed');}
   finally{entries--;bytes-=item.bytes;}
  }
  running=false;settle();
 }
 return {
  enqueue(key,value){
   if(entries>=maxEntries){notify('dropped');return false;}
   let payload,size;
   try{payload=JSON.stringify(value);if(typeof payload!=='string')throw Error('Invalid cache payload');size=Math.max(payload.length*2,Buffer.byteLength(payload));}
   catch{notify('failed');return false;}
   if(size>maxBytes-bytes){notify('dropped');return false;}
   queue.push({key,payload,bytes:size});entries++;bytes+=size;
   if(!running){running=true;setImmediate(()=>{void drain();});}
   return true;
  },
  snapshot:()=>({entries,bytes,running,maxEntries,maxBytes}),
  // Explicit diagnostic/test lifecycle only, not a durability promise.
  idle:()=>entries?new Promise(resolve=>waiters.push(resolve)):Promise.resolve(),
 };
}
