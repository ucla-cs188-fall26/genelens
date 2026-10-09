import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

const nobleHash=bytes=>bytesToHex(sha256(bytes));
const validDigest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);

// No clocks, startup, asynchronous work or retained input on the synchronous path.
export function createEditorDraftHashService(load,{fallback=nobleHash}={}){
  let status='idle',candidate=null,pending=null,busy=false;
  const fail=()=>{candidate=null;status='failed';};
  function start(){
    if(pending)return pending;
    status='pending';
    pending=Promise.resolve().then(load).then(hasher=>{
      for(const bytes of [new Uint8Array(),new TextEncoder().encode('abc'),Uint8Array.from({length:129},(_,i)=>i)]){
        const digest=hasher.init().update(bytes).digest('hex');
        if(!validDigest(digest)||digest!==nobleHash(bytes))throw Error('SHA-256 selftest failed');
      }
      candidate=hasher;status='ready';return true;
    }).catch(()=>{fail();return false;});
    return pending;
  }
  function hash(bytes){
    if(status!=='ready'||busy)return fallback(bytes);
    busy=true;
    try{
      const digest=candidate.init().update(bytes).digest('hex');
      if(!validDigest(digest))throw Error('Invalid SHA-256 digest');
      return digest;
    }catch{fail();return fallback(bytes);}
    finally{busy=false;}
  }
  return Object.freeze({start,hash,status:()=>status});
}

export const editorDraftHash=createEditorDraftHashService(()=>import('./editor-draft-hash-wasm.js').then(module=>module.createDraftHasher()));
