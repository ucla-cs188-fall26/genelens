import {canonicalInput} from '../shared/analysis-run.js';
import {createRecoveryEntry} from '../shared/recovery-journal.js';

// Transient delivery ownership only. Every caller has already retained the
// original bounded request and performed its own current-owner admission.
// No new journal, retry, cancellation right or acknowledgment is created here.
const active=new Map();
function originalIdentity(request){
 const entry=createRecoveryEntry(request);
 return {key:entry.key,signature:canonicalInput(entry.request)};
}
export function dispatchRecoveryOperation(request,send){
 if(typeof send!=='function')throw Error('An original operation sender is required.');
 // Normalize to the existing retained schema: compact is transport-only, while
 // actor/workspace/id/revision/type/payload must match the original exactly.
 const {key,signature}=originalIdentity(request);
 const current=active.get(key);
 if(current){
  if(current.signature!==signature)throw Error('An active operation ID cannot be reused for different content.');
  return current.promise;
 }
 let resolve,reject;
 const result=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const record={signature,promise:null};
 record.promise=result.finally(()=>{if(active.get(key)===record)active.delete(key);});
 // Register before calling send, including a synchronous/reentrant sender.
 active.set(key,record);
 try{Promise.resolve(send()).then(resolve,reject);}catch(error){reject(error);}
 return record.promise;
}
