import {usePreparedDownload} from './use-prepared-download.js';
import {prepareOwnedRecordedDownload} from './owned-recorded-download.js';
import {prepareOwnedEditableToolInputExport} from './owned-tool-input-export.js';
import {createDownloadLinkConsumer} from './download-link-consumer.js';
import {prepareOwnedPrivateRunDownload} from './owned-private-run-download.js';

export function useRecordedRunDownload({owner,policy,isCurrent,readInspection,onError}){
 const downloads=usePreparedDownload({owner,policy,isCurrent,onError});
 return {waiting:downloads.waiting,exportRecorded(value,publisher,artifact,name){
  if(!value||!publisher||!isCurrent()||readInspection()!==value)return false;
  return downloads.run(({signal,isCurrent:ownerCurrent})=>prepareOwnedRecordedDownload(value,{scope:publisher.scope,artifact,name,signal,isCurrent:()=>ownerCurrent()&&readInspection()===value}));
 },exportPrivate({workspaceId,panel,kind,publisher,name}){
  if(!publisher||!isCurrent()||readInspection())return false;
  return downloads.run(({signal,isCurrent:ownerCurrent})=>prepareOwnedPrivateRunDownload({workspaceId,panel,kind,scope:publisher.scope,name,signal,isCurrent:()=>ownerCurrent()&&!readInspection()}));
 },exportEditable({workspaceId,panel,kind,receipt,publisher,isInputCurrent=()=>true}){
  if(!publisher||!isCurrent()||!isInputCurrent())return false;
  return downloads.run(async({signal,isCurrent:ownerCurrent})=>{
   const packet=await prepareOwnedEditableToolInputExport({workspaceId,panel,kind,receipt,scope:publisher.scope,signal,isCurrent:()=>ownerCurrent()&&isInputCurrent()});
   return createDownloadLinkConsumer(packet,packet.name);
  });
 }};
}
