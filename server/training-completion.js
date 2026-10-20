/** Retains asynchronous completion ownership without changing job/result identity. */
export function createTrainingCompletionOwner({report=error=>console.error('Training completion failed:',error)}={}){
 const pending=new Set();let failure=null;
 function track(completion){
  let owned;
  owned=Promise.resolve(completion).catch(error=>{failure??=error;try{report(error);}catch{}}).finally(()=>pending.delete(owned));
  pending.add(owned);
 }
 async function wait(){
  while(pending.size)await Promise.all([...pending]);
  if(failure)throw failure;
 }
 return {track,wait};
}
