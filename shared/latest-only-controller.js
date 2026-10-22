/** One dispatched task and one replaceable pending task. The transport cannot
 * cancel synchronous computation, so stale completions are consumed, not shown.
 * Transport must echo each task's id. Call reset after replacing a dead worker. */
export function createLatestOnlyController({send,publish,cancel}) {
  let serial=0,latest=null,active=null,pending=null,disposed=false;
  let cancelling=null;
  function retire(){if(active&&cancel&&cancelling!==active.id){cancelling=active.id;try{cancel(active);}catch(error){fail(error);}}}
  function dispatch(task) {
    active=task;cancelling=null;
    try {send(task);} catch(error) {fail(error);}
  }
  function drain(){if(!disposed&&!active&&pending){const task=pending;pending=null;dispatch(task);}}
  function fail(error) {
    if(disposed)return false;
    const task=pending||active;
    active=null;pending=null;
    // A failed transport cannot process its replacement. Surface that latest
    // request as failed rather than leaving it silently pending forever.
    if(task&&task.id===latest)publish({id:task.id,key:task.key,error:error?.message||String(error)});
    return !!task;
  }
  return {
    submit({key,input}) {
      if(disposed)return null;
      const task={id:++serial,key,input};latest=task.id;
      if(active){pending=task;retire();}else dispatch(task);
      return task.id;
    },
    complete(message) {
      if(disposed||!active||message.id!==active.id)return false;
      active=null;
      if(message.id===latest&&!message.cancelled)publish(message);
      drain();return true;
    },
    // Pause/replay invalidates current display and clears queued work. Keep the
    // active transport slot until its response, avoiding accidental overlap.
    invalidate(){latest=null;pending=null;retire();},
    fail,
    reset(){if(disposed)return;latest=null;active=null;pending=null;},
    dispose(){disposed=true;latest=null;active=null;pending=null;},
    snapshot(){return {active:active?.id??null,pending:pending?.id??null,latest,disposed};},
  };
}
