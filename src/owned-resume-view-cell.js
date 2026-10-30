import {prepareOwnedWorkspaceViewBase,prepareOwnedResumePresentationView,prepareOwnedResumeViewMerge,readOwnedResumeViewSource} from './owned-resume-view-source.js';
const cells=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Controlled resume view retired.','AbortError');
const unavailable=()=>Object.assign(Error('Current view has no authentic controlled source.'),{name:'UnpreparableInputError'});
export function createOwnedResumeViewCell(){const value=freeze({}),record={alive:true,current:null,entries:[]};cells.set(value,record);return freeze({value,release(){if(!record.alive)return;record.alive=false;cells.delete(value);const held=record.entries;record.entries=[];record.current=null;for(const entry of held)entry.child.release();}});}
/** Only exact native member pointers or this cell's previously owned view can
 * participate. The callback is an identity guard, never payload authority. */
export async function prepareOwnedResumeViewCell(value,workspace,family,{scope,signal,isCurrent,readCurrentView,schedule,workQuantum}={}){
 const record=value&&typeof value==='object'?cells.get(value):null;value=null;if(!record?.alive)throw unavailable();if(typeof isCurrent!=='function'||typeof readCurrentView!=='function')throw TypeError('Original controlled view owner required.');
 const options={scope,signal,isCurrent,schedule,workQuantum};let base,restored,merged,child,sourceValue=null,transferred=false;
 const fresh=()=>record.alive&&isCurrent()===true;
 const clearPending=()=>{const held=child,heldMerged=merged,heldRestored=restored,heldBase=base;child=null;merged=null;restored=null;base=null;sourceValue=null;isCurrent=null;readCurrentView=null;family=null;options.isCurrent=null;options.schedule=null;held?.release();heldMerged?.release();heldRestored?.release();heldBase?.release();};
 try{
  const pending=prepareOwnedWorkspaceViewBase(workspace,{...options,isCurrent:fresh});workspace=null;base=await pending;if(!fresh())throw abort();
  let selected=base.value,view=readCurrentView(),previous=record.current;
  if(view!==base.view){if(!previous||view!==previous.child.view)throw unavailable();if(previous.scope===scope&&previous.workspaceId===base.workspaceId){if(!previous.child.isCurrent())throw abort();selected=previous.sourceValue;}}
  view=null;previous=null;
  if(family!==null){restored=await prepareOwnedResumePresentationView(family,{...options,isCurrent:fresh});family=null;merged=await prepareOwnedResumeViewMerge(selected,restored.value,{...options,isCurrent:fresh});sourceValue=merged.value;}else sourceValue=selected;selected=null;child=await readOwnedResumeViewSource(sourceValue,scope).acquire({signal});if(!fresh())throw abort();
  let released=false,committed=false,committedEntry=null;const output=freeze({get view(){return released?null:(child??committedEntry?.child)?.view??null;},isPrepared:()=>!released&&!committed&&fresh()&&child.isPrepared(),commit(){if(released||committed||!fresh()||!child.isCurrent())return false;const entry={scope,workspaceId:child.workspaceId,sourceValue,child};if(!base.completePublication()||restored&&!restored.completePublication()||merged&&!merged.completePublication())return false;record.entries.push(entry);record.current=entry;committedEntry=entry;child=null;committed=true;return true;},release(){if(released)return;released=true;committedEntry=null;clearPending();}});transferred=true;return output;
 }finally{workspace=null;family=null;if(!transferred)clearPending();}
}
// No DTO/current-ref registration. A foreign old pose can remain physically
// held for cleanup but cannot be read as the successor's serializable view.
export function readOwnedResumeViewCell(value,view,scope,workspaceId){const record=value&&typeof value==='object'?cells.get(value):null;value=null;const entry=record?.current,valid=!!record?.alive&&entry?.scope===scope&&entry.workspaceId===workspaceId&&entry.child.isCurrent()&&entry.child.view===view;view=null;if(!valid)return null;const descriptor=readOwnedResumeViewSource(entry.sourceValue,scope);if(!descriptor)return null;
 const current=()=>record.alive&&record.current===entry&&entry.child.isCurrent();return freeze({scope,workspaceId,sourceQualified:false,isCurrent:current,async acquire({signal}={}){if(!current())throw abort();let child=await descriptor.acquire({signal});if(!current()){child.release();throw abort();}return freeze({get view(){return child?.view??null;},workspaceId,scope,sourceQualified:false,isCurrent:()=>!!child&&current()&&child.isCurrent(),release(){const held=child;child=null;held?.release();}});}});
}
