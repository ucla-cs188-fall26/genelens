/** Document recovery only; callers must retain the original operation identity. */
export function retryableRecoveryError(error){
 if(!error||error.syncPaused||error.conflict||error.name==='AbortError')return false;
 const status=error.status;
 return status===undefined||status===null||status===0||status===408||status===429||Number.isInteger(status)&&status>=500&&status<=599;
}
export function createRecoveryRetryController({run,canRun=()=>true,onState=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,delays=[1000,2000,4000]}){
 if(typeof run!=='function'||!Array.isArray(delays)||!delays.length||delays.some(value=>!Number.isFinite(value)||value<0))throw new Error('Invalid recovery retry policy.');
 const policy=[...delays];let generation=0,timer=null,running=false,disposed=false,attempt=0;
 let failureVersion=0,lastFailure=null;
 let current=Object.freeze({status:'idle',attempt:0,nextDelay:null});
 function publish(status,nextDelay=null){current=Object.freeze({status,attempt,nextDelay});try{onState(current);}catch{/* Display callbacks cannot change recovery delivery. */}}
 function allowed(){try{return canRun()===true;}catch{return false;}}
 function invalidate(){generation++;if(timer!==null){clearTimer(timer);timer=null;}running=false;}
 function outcome(value){
  if(value?.status==='saved')return 'idle';
  if(value?.status==='conflict'||value?.conflict||value?.status===409)return 'conflict';
  if(value?.status==='paused'||value?.syncPaused)return 'paused';
  if(value?.status==='waiting-intent')return 'waiting-intent';
  return value?.status==='pending'?(value.retryable===true?'retry':'permanent'):(retryableRecoveryError(value)?'retry':'permanent');
 }
 function schedule(value){
  if(disposed)return current;
  const next=outcome(value);
  if(next!=='retry'){invalidate();publish(next);return current;}
  if(timer!==null||running)return current;
  if(!allowed()){invalidate();publish('paused');return current;}
  if(attempt>=policy.length){publish('exhausted');return current;}
  const token=generation,delay=policy[attempt];
  // Register first so reentrant notifications cannot allocate a second timer.
  timer=setTimer(()=>execute(token),delay);publish('waiting',delay);return current;
 }
 async function execute(token){
  if(disposed||token!==generation)return;
  timer=null;
  if(!allowed()){invalidate();publish('paused');return;}
  running=true;attempt++;publish('retrying');
  // A subscriber may synchronously stop/reset this episode.
  if(disposed||token!==generation)return;
  const observedFailures=failureVersion;
  let result;try{result=await run(attempt);}catch(error){result=error;}
  if(disposed||token!==generation)return;
  if(outcome(result)==='idle'&&failureVersion!==observedFailures)result=lastFailure;
  running=false;schedule(result);
 }
 const notifyFailure=value=>{if(outcome(value)==='retry'){failureVersion++;lastFailure=value;if(current.status==='idle')attempt=0;}return schedule(value);};
 return {
  state:()=>current,notifyFailure,requestRetry:notifyFailure,
  start(value={status:'pending',retryable:true}){if(disposed)return current;invalidate();attempt=0;return schedule(value);},
  stop(){if(disposed)return;invalidate();publish('paused');},
  dispose(){if(disposed)return;invalidate();disposed=true;}
 };
}
