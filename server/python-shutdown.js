/** Observes immediate owned ChildProcess exits, not arbitrary descendants. */
// Separate cleanup bound, never an extension of the inference deadline. A
// timeout means termination is UNCONFIRMED; callers must not report clean exit.
export async function stopOwnedPythonWithDeadline(child,stop,{deadlineMs=5000,setTimeout:schedule=globalThis.setTimeout,clearTimeout:unschedule=globalThis.clearTimeout}={}){
 if(!Number.isSafeInteger(deadlineMs)||deadlineMs<=0)throw new Error('Invalid owned cleanup deadline.');
 if(!child.pid||child.exitCode!==null||child.signalCode!==null)return;
 let onExit,onError,timer;
 const observed=new Promise((resolve,reject)=>{
  onExit=resolve;onError=reject;
  child.once('exit',onExit);child.once('error',onError);
 });
 const deadline=new Promise((resolve,reject)=>{timer=schedule(()=>reject(new Error('Owned Python termination unconfirmed after cleanup deadline.')),deadlineMs);});
 try{
  // Install observation before stop can synchronously emit exit/error. Race
  // the entire stop+exit pair, so a hung kill command is also bounded.
  await Promise.race([deadline,Promise.all([observed,Promise.resolve().then(()=>stop(child))])]);
 }finally{unschedule(timer);child.off('exit',onExit);child.off('error',onError);}
}

export async function stopOwnedPythonAndWait(tracked,stop){
 const snapshot=[...tracked];
 await Promise.all(snapshot.map(async child=>{
  if(!child.pid||child.exitCode!==null||child.signalCode!==null)return;
  let exited,failed;
  const observed=new Promise((resolve,reject)=>{exited=resolve;failed=reject;});
  const onExit=()=>exited(),onError=error=>failed(error);
  child.once('exit',onExit);child.once('error',onError);
  try{
   // Observe before invoking stop: kill may synchronously emit exit/error.
   // Promise.all owns both rejection paths even if stopping fails first.
   await Promise.all([observed,Promise.resolve().then(()=>stop(child))]);
  }finally{child.off('exit',onExit);child.off('error',onError);}
 }));
}
