import {Worker} from 'node:worker_threads';
import {applicationLineage} from '../shared/application-lineage.js';

// This identity is deliberately not reconstructible from a provider JSON body.
const outcomes = new WeakMap();
export function localSolverOutcome(value) { return value && typeof value === 'object' ? outcomes.get(value) : undefined; }

export function createLocalSolverExecutor({createWorker=()=>new Worker(new URL('./solver-worker.js',import.meta.url)),timeoutMs=35000}={}) {
  let active=0;
  return async function executeSolver(kind,input) {
    if(active>=2) {
      const error=Object.assign(new Error('Two solver jobs are running. Try again shortly.'),{status:429});
      outcomes.set(error,'failed'); throw error;
    }
    active++;
    let worker,timer,result,failure,stopped=false;
    const executionApplication=applicationLineage();
    try {
      worker=createWorker();
      result=await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(new Error('Solver time limit exceeded; reduce the problem size.')),timeoutMs);
        worker.once('message',message=>message.error?reject(new Error(message.error)):resolve(message.result));
        worker.once('error',reject);
        worker.once('exit',code=>reject(new Error(`Solver worker exited before returning a result (${code}).`)));
        worker.postMessage({kind,input});
      });
    } catch(error) { failure=error; }
    finally {
      clearTimeout(timer);
      try { if(worker)await worker.terminate(); stopped=true; }
      catch(error) { failure ||= error; }
      active--;
    }
    if(failure) {
      if(stopped)outcomes.set(failure,'failed');
      throw failure;
    }
    const output={...result,executionApplication,executionState:'completed'};
    outcomes.set(output,'completed');
    return output;
  };
}
export const executeSolver=createLocalSolverExecutor();
