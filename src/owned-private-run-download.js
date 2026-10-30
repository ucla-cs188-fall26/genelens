import {readOwnedPrivateRunConsumerOwner} from './owned-workspace-publication.js';
import {prepareOwnedPrivateRunSource} from './owned-private-run-source.js';
import {prepareOwnedPrivateRunSession} from './owned-recorded-run-session.js';
import {prepareOwnedRecordedDownload} from './owned-recorded-download.js';

// Original protected fields only: no caller manifest/result or App publication.
// Keep permission alive until the actual download consumer clears its aliases.
export async function prepareOwnedPrivateRunDownload({workspaceId,panel,kind,scope,name,isCurrent,signal}={}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original private export owner required.');
 let authority=readOwnedPrivateRunConsumerOwner(scope,workspaceId);
 if(!authority)throw Object.assign(Error('Private result export is unavailable.'),{name:'UnpreparableInputError'});
 let source=null,session=null,consumer=null,transferred=false;
 const current=()=>authority?.isCurrent()===true&&isCurrent()===true;
 try{
  signal=signal?AbortSignal.any([signal,authority.retirementSignal]):authority.retirementSignal;
  source=await prepareOwnedPrivateRunSource({workspaceId,panel,kind,scope,signal,isCurrent:current});
  session=await prepareOwnedPrivateRunSession(source.manifest,source.result,{scope,owner:Object.freeze({}),signal,isCurrent:current});
  consumer=await prepareOwnedRecordedDownload(session.value,{scope,name,artifact:panel==='research'?'research':'solution',signal,isCurrent:current});
  // No store publication follows this export-only session. Its construction
  // scratch is finished; immutable source and link backing remain retained.
  session.completePublication();
  let released=false;
  const output=Object.freeze({isCurrent:()=>!released&&consumer.isCurrent(),mount:anchor=>!released&&consumer.mount(anchor),request:()=>!released&&consumer.request(),release(){
   if(released)return;
   // If link/URL cleanup throws, keep the complete source and permission chain
   // owned for retry. No earlier stage is refunded as a completion substitute.
   consumer.release();consumer=null;session.release();session=null;source.release();source=null;authority.release();authority=null;isCurrent=null;released=true;
  }});
  transferred=true;return output;
 }finally{
  if(!transferred){consumer?.release();session?.release();source?.release();authority?.release();}
 }
}
