// Scheduling metadata only: never a source/output/scientific-data cap.
export function projectionWorkControl({workQuantum=2048,isCurrent=()=>true}={}){
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw Error('Projection work quantum must be a positive safe integer.');
  if(typeof isCurrent!=='function')throw TypeError('Projection current-owner predicate required.');
  let units=0,pending=0;
  function check(){let live=false;try{live=isCurrent()===true;}catch{}if(!live)throw new DOMException('Projection owner retired.','AbortError');}
  function record(phase){pending=0;return Object.freeze({kind:'projection-work',phase,work:units});}
  return {check,step(phase){check();units++;return ++pending>=workQuantum?record(phase):null;},flush(phase){check();return record(phase);}};
}
export function drainProjectionWork(work){let next;do{next=work.next();}while(!next.done);return next.value;}
