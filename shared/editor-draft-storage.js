import {encodeEditorDraftSync,decodeEditorDraftSync} from './editor-draft-codec.js';
export const editorLifetimeIdentity=(owner,locusIdentity)=>JSON.stringify([owner,locusIdentity]);
export const editorOperationCurrent=(lifetime,generation,currentLifetime,currentGeneration)=>lifetime===currentLifetime&&generation===currentGeneration;
export const editorRetentionAllowsSubmission=receipt=>receipt?.blocked===false;

/** One owner/key per controller. Never migrate, overwrite corrupt raw, or remove
 * another controller's newer write. Failures retain the complete in-memory draft. */
export function createEditorDraftStorage({storage,key,strand='+',source}){
 const backend=()=>typeof storage==='function'?storage():storage;
 let raw=null,ownedRaw=null,draft=null,blocked=false,message='',memoryOnly=false,version=0;
 try{raw=key?backend().getItem(key):null;if(raw!==null){const decoded=decodeEditorDraftSync(raw,{strand});if(decoded.status==='ready'){if(source&&decoded.draft.journal&&['genome','chrom','start'].some(field=>source[field]!==decoded.draft.journal.source[field])){blocked=true;message='Persisted draft belongs to a different source locus.';}else{draft=decoded.draft;ownedRaw=raw;}}else{blocked=true;message=decoded.reason;}}}catch(error){blocked=true;message=`Recovery storage cannot be read: ${error.message}`;}
 const status=()=>({raw,draft,blocked,memoryOnly,message,version});
 return {status,
  retain(next){
   if(blocked)return status();draft=next;version++;
   try{if(!key)throw new Error('No recovery owner is available.');const current=backend().getItem(key);if(current!==raw){raw=current;blocked=true;throw new Error('Another recovery snapshot replaced this owner’s stored value; it will not be overwritten');}const encoded=encodeEditorDraftSync(next,{strand});backend().setItem(key,encoded);raw=encoded;ownedRaw=encoded;memoryOnly=false;message='';}
   catch(error){memoryOnly=true;message=`Local recovery is memory-only: ${error.message}. Export this draft before closing.`;}
   return status();
  },
  clear(expectedVersion=version){
   if(blocked||expectedVersion!==version)return false;
   try{if(key&&ownedRaw!==null&&backend().getItem(key)===ownedRaw){backend().removeItem(key);raw=null;ownedRaw=null;}else if(key&&backend().getItem(key)!==null)return false;draft=null;memoryOnly=false;message='';return true;}
   catch(error){message=`Recovery cleanup failed: ${error.message}`;return false;}
  },
  discard(){
   try{if(key&&backend().getItem(key)!==raw){message='Recovery storage changed. Reload before discarding a different snapshot.';return false;}if(key)backend().removeItem(key);raw=null;ownedRaw=null;draft=null;blocked=false;memoryOnly=false;message='';return true;}
   catch(error){message=`Recovery snapshot could not be discarded: ${error.message}`;return false;}
  },
 };
}
