import {createEditorDraftEncoder,decodeEditorDraftSync} from './editor-draft-codec.js';
import {recordPhaseTrigger} from './phase-diagnostic.js';
// Optional fixed labels only. Even a malformed diagnostic host cannot change
// retention, errors, ownership checks or the synchronous persistence ordering.
function retentionPhase(label){try{recordPhaseTrigger(globalThis.window,label);}catch{}}
function codecObserver(){try{return globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true?retentionPhase:undefined;}catch{return undefined;}}
export const editorLifetimeIdentity=(owner,locusIdentity)=>JSON.stringify([owner,locusIdentity]);
export const editorOperationCurrent=(lifetime,generation,currentLifetime,currentGeneration)=>lifetime===currentLifetime&&generation===currentGeneration;
export const editorRetentionAllowsSubmission=receipt=>receipt?.blocked===false;

/** One owner/key per controller. Never migrate, overwrite corrupt raw, or remove
 * another controller's newer write. Failures retain the complete in-memory draft. */
export function createEditorDraftStorage({storage,key,strand='+',source}){
 const backend=()=>typeof storage==='function'?storage():storage;
 const encoder=createEditorDraftEncoder();
 let raw=null,ownedRaw=null,draft=null,blocked=false,message='',memoryOnly=false,version=0;
 try{raw=key?backend().getItem(key):null;if(raw!==null){const decoded=decodeEditorDraftSync(raw,{strand});if(decoded.status==='ready'){if(source&&decoded.draft.journal&&['genome','chrom','start'].some(field=>source[field]!==decoded.draft.journal.source[field])){blocked=true;message='Persisted draft belongs to a different source locus.';}else{draft=decoded.draft;ownedRaw=raw;}}else{blocked=true;message=decoded.reason;}}}catch(error){blocked=true;message=`Recovery storage cannot be read: ${error.message}`;}
 const status=()=>({raw,draft,blocked,memoryOnly,message,version});
 return {status,
  isCurrentEmpty(){
   if(blocked||memoryOnly||draft||raw!==null||!key)return false;
   try{return backend().getItem(key)===null;}catch{return false;}
  },
  captureCurrent(){
   if(blocked||memoryOnly||!draft||!key)return null;
   try{if(backend().getItem(key)!==raw||ownedRaw!==raw)return null;return {version,draft:structuredClone(draft)};}catch{return null;}
  },
  retain(next){
   if(blocked)return status();draft=next;version++;
   try{if(!key)throw new Error('No recovery owner is available.');retentionPhase('editor-storage-read-begin');const current=backend().getItem(key);if(current!==raw){raw=current;blocked=true;throw new Error('Another recovery snapshot replaced this owner’s stored value; it will not be overwritten');}retentionPhase('editor-storage-read-end');retentionPhase('editor-codec-begin');const encoded=encoder.encode(next,{strand,observe:codecObserver()});retentionPhase('editor-codec-end');retentionPhase('editor-storage-write-begin');backend().setItem(key,encoded);retentionPhase('editor-storage-write-end');raw=encoded;ownedRaw=encoded;memoryOnly=false;message='';}
   catch(error){memoryOnly=true;message=`Local recovery is memory-only: ${error.message}. Export this draft before closing.`;}
   return status();
  },
  clear(expectedVersion=version){
   if(blocked||expectedVersion!==version)return false;
   try{if(key&&ownedRaw!==null&&backend().getItem(key)===ownedRaw){backend().removeItem(key);raw=null;ownedRaw=null;}else if(key&&backend().getItem(key)!==null)return false;encoder.reset();draft=null;memoryOnly=false;message='';return true;}
   catch(error){message=`Recovery cleanup failed: ${error.message}`;return false;}
  },
  discard(){
   try{if(key&&backend().getItem(key)!==raw){message='Recovery storage changed. Reload before discarding a different snapshot.';return false;}if(key)backend().removeItem(key);raw=null;ownedRaw=null;encoder.reset();draft=null;blocked=false;memoryOnly=false;message='';return true;}
   catch(error){message=`Recovery snapshot could not be discarded: ${error.message}`;return false;}
  },
 };
}
