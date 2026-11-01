// A React ref cleanup precedes some host removals. Keep the existing paid
// owner until Three actually detaches it, or this same host commits a successor.
export function acknowledgeDetachedObservation(object,token,readCurrent,acknowledge){
 if(!object||!token||typeof acknowledge!=='function')return;
 let done=false;
 const finish=()=>{
  if(done)return;const current=readCurrent();
  if(current?.object===object&&current.token===token){done=true;object.removeEventListener('removed',finish);return;}
  if(object.parent&&!(current?.object===object&&current.token!==token))return;
  done=true;object.removeEventListener('removed',finish);acknowledge(token);
 };
 object.addEventListener('removed',finish);queueMicrotask(finish);
}
