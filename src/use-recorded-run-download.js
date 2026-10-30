import {usePreparedDownload} from './use-prepared-download.js';
import {prepareOwnedRecordedDownload} from './owned-recorded-download.js';

export function useRecordedRunDownload({owner,policy,isCurrent,readInspection,onError}){
 const downloads=usePreparedDownload({owner,policy,isCurrent,onError});
 return {waiting:downloads.waiting,exportRecorded(value,publisher,artifact,name){
  if(!value||!publisher||!isCurrent()||readInspection()!==value)return false;
  return downloads.run(({signal,isCurrent:ownerCurrent})=>prepareOwnedRecordedDownload(value,{scope:publisher.scope,artifact,name,signal,isCurrent:()=>ownerCurrent()&&readInspection()===value}));
 }};
}
