import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {isOwnedRecordedInspectionPublisher} from './owned-recorded-inspection-publisher.js';

// Completion is a request to present the actual protected private member, never
// permission supplied by the callback manifest/result. Newer input/Inspect intent
// narrows this pending request; it cannot revoke an already captured App artifact.
export function createOwnedPrivateAppInspection({publisher,owner,readIntent,isCurrent,onError=()=>{}}){
 if(!isOwnedRecordedInspectionPublisher(publisher)||!owner||typeof owner!=='object'||!Object.isFrozen(owner)||Reflect.ownKeys(owner).length||typeof readIntent!=='function'||typeof isCurrent!=='function'||typeof onError!=='function')throw TypeError('Original publisher and fixed committed App intent owner required.');
 let pending=null;
 async function inspectPrivate(manifest,result){
  if(!manifest||typeof manifest!=='object'||!publisher.isCurrent())return false;
  const workspaceId=publisher.workspaceId,panel=publisher.panel,kind=store.inspectDeclaredField(workspaceId,panel,'kind')?.value;
  if(typeof kind!=='string'||!kind)return false;
  const sourcePanel=`${panel}:tool:${kind}`;
  if(store.inspectDeclaredField(workspaceId,sourcePanel,'runManifest')?.value!==manifest||store.inspectDeclaredField(workspaceId,sourcePanel,'result')?.value!==result)return false;
  let intent;try{intent=readIntent();}catch{return false;}if(typeof intent!=='symbol')return false;
  const controller=new AbortController();let revoked=false,prepared=null,committed=false;
  const current=()=>{if(revoked||controller.signal.aborted||pending!==controller)return false;try{if(isCurrent()===true&&publisher.isCurrent()&&readIntent()===intent&&isCurrent()===true&&readIntent()===intent&&!controller.signal.aborted&&pending===controller)return true;}catch{}revoked=true;return false;};
  let allowed=false;try{allowed=isCurrent()===true&&publisher.isCurrent();}catch{}if(!allowed)return false;const previous=pending;pending=controller;previous?.abort();if(!current()){if(pending===controller)pending=null;return false;}
  // Opaque receipt only: do not keep the old biological selection packet across
  // an asynchronous grant wait. The store validates both receipt and revision.
  const previousReceipt=store.recordedSelection()?.receipt??null;
  try{
   const preparing=publisher.preparePrivate(kind,{owner,isCurrent:current,signal:controller.signal});manifest=null;result=null;prepared=await preparing;
   if(!current()||prepared.value?.manifest?.workspaceId!==workspaceId)return false;
   const published=prepared.commitApp(previousReceipt);if(!published)return false;committed=true;
   return current()&&store.recordedSelection()?.receipt===published.receipt;
  }catch(error){if(current())try{onError(error);}catch{}return false;}
  finally{manifest=null;result=null;if(!committed)prepared?.cancel();prepared=null;if(pending===controller)pending=null;}
 }
 Object.defineProperty(inspectPrivate,'cancelPending',{value:()=>pending?.abort()});return Object.freeze(inspectPrivate);
}
