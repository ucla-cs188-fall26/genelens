/** Data-only counts from the existing current inventory, never a combined total. */
export function recoveryInventorySummary({queued=[],unknown=[],serverConflicts,privateReady=true,hasUnrecognized=false,journalError='',storageStatus}){
 const readable=privateReady&&(!storageStatus?.state||['ready','saved'].includes(storageStatus.state)),originalsComplete=readable&&!hasUnrecognized&&!journalError;
 let serverCount=null;
 if(privateReady&&Array.isArray(serverConflicts)){
  let count=0,valid=true;for(const conflict of serverConflicts){if(!conflict||!['open','resolved'].includes(conflict.status)){valid=false;break;}if(conflict.status==='open')count++;}if(valid)serverCount=count;
 }
 return {state:!privateReady?'unavailable':originalsComplete&&serverCount!==null?'ready':'partial',originalsComplete,queuedCount:privateReady&&!journalError?queued.length:null,unknownCount:originalsComplete?unknown.length:null,serverCount};
}
