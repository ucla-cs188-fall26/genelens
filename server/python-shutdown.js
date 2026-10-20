/** Observes immediate owned ChildProcess exits, not arbitrary descendants. */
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
