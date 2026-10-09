export const RESOURCE_SNAPSHOT_EVENT='biolens:resource-snapshot';
/** Explicit opt-in, demand-only counters. Readers must not touch LRU or create entries. */
export function attachResourceSnapshot(host,read){
 if(host?.__BIOLENS_RESOURCE_DIAGNOSTIC__?.enabled!==true)return()=>{};
 const listener=event=>{
  if(host.__BIOLENS_RESOURCE_DIAGNOSTIC__?.enabled!==true)return;
  const detail=event.detail;
  if(!detail||typeof detail.requestId!=='string'||!/^[A-Za-z0-9:_-]{1,100}$/.test(detail.requestId)||typeof detail.expectedOwner!=='string'||detail.expectedOwner.length>128)return;
  try{
   const current=read();if(!current||current.owner!==detail.expectedOwner){detail.snapshot=Object.freeze({status:'unavailable',reason:'Committed owner does not match request'});return;}
   const text=value=>typeof value==='string'&&value.length<=160?value:null;
   const number=value=>Number.isSafeInteger(value)&&value>=0?value:null;
   const counters=(value,keys)=>Object.freeze(Object.fromEntries(keys.map(key=>[key,number(value?.[key])])));
   const evidence=counters(current.readEvidence(),['entries','accountedBytes','maxEntries','maxBytes']);
   const jobValues=current.readJobs(),jobs=Object.freeze({...counters(jobValues,['workspaces','monitors','subscribers','retainedWorkspaces','protectedWorkspaces']),pressure:jobValues?.pressure===true});
   const fieldValues=current.readFields(),fields=Object.freeze({...counters(fieldValues,['entries','bytes','statuses','statusListenerGroups','statusListeners','listeners','maxEntries','maxBytes']),pressure:fieldValues?.pressure===true});
   const automaticScene=counters(current.readAutomaticScene?.(),['subscribers']);
   detail.snapshot=Object.freeze({status:'ready',requestId:detail.requestId,owner:text(current.owner),source:Object.freeze({genome:text(current.genome),chrom:text(current.chrom),start:number(current.start),end:number(current.end)}),view:Object.freeze({center:Number.isFinite(current.center)?current.center:null,span:Number.isFinite(current.span)?current.span:null}),live:current.live===true,evidence,jobs,fields,automaticScene,scope:'Mounted evidence cache, automatic scene publisher listeners and global job/field services; counters only, not browser heap or all subscriptions'});
  }catch{detail.snapshot=Object.freeze({status:'unavailable',reason:'Resource counter reader failed'});}
 };
 host.addEventListener(RESOURCE_SNAPSHOT_EVENT,listener);return()=>host.removeEventListener(RESOURCE_SNAPSHOT_EVENT,listener);
}
