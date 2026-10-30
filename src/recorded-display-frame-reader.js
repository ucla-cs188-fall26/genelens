import {isOwnedRecordedInspectionPublisher} from './owned-recorded-inspection-publisher.js';
const weak=value=>value&&typeof value==='object'?new WeakRef(value):value;
const same=(held,value)=>held instanceof WeakRef?held.deref()===value:Object.is(held,value);

// UI currency only. Workspace/preview objects are weak references here; this
// selector cannot register a source or keep an old biological body after ACK.
export function createRecordedDisplayFrameReader({publisher,readWorkspace,readHistory,readPreview,readLocalBrowse,readGeneration,readResumeDisplay=()=>null}){
 if(!isOwnedRecordedInspectionPublisher(publisher)||[readWorkspace,readHistory,readPreview,readLocalBrowse,readGeneration,readResumeDisplay].some(read=>typeof read!=='function'))throw TypeError('Actual publisher and committed App selectors required.');
 const workspaceId=publisher.workspaceId;let previous=null;
 return ()=>{
  if(!publisher.isCurrent())return null;
  const workspace=readWorkspace(),historyIndex=readHistory(),preview=readPreview(),local=readLocalBrowse(),generation=readGeneration(),resumeDisplay=readResumeDisplay();
  const hasNavigationPreview=preview?.workspaceId===workspaceId,hasLocalBrowse=local?.workspaceId===workspaceId,navigationDisplay=hasNavigationPreview?preview.recordedDisplay:null,recordedLocation=hasLocalBrowse?local.recordedLocation:null;
  if(!previous||!same(previous.workspace,workspace)||!same(previous.preview,preview)||!same(previous.local,local)||previous.historyIndex!==historyIndex||previous.generation!==generation||previous.navigationDisplay!==navigationDisplay||previous.recordedLocation!==recordedLocation||previous.resumeDisplay!==resumeDisplay){
   previous={workspace:weak(workspace),preview:weak(preview),local:weak(local),historyIndex,generation,navigationDisplay,recordedLocation,resumeDisplay,key:Symbol('recorded display pose')};
  }
  return {key:previous.key,workspace,historyIndex,hasNavigationPreview,navigationDisplay,hasLocalBrowse,recordedLocation,resumeDisplay};
 };
}
