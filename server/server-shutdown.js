/** One process owner; a deadline is an uncertainty exit, not a durability proof. */
export function createServerShutdown({server,peers,save,stopWorkers,drainBackground=async()=>{},clearHeartbeat=()=>{},schedule=setTimeout,cancel=clearTimeout,exit=code=>process.exit(code),report=error=>console.error('Shutdown incomplete:',error),deadlineMs=10000}){
 let stopping=false,flight,unretiredHandlerUncertainty=false,unfinishedResponses=0;
 const diagnostic=error=>{try{report(error);}catch{/* Diagnostics cannot prevent owned cleanup. */}};
 const isStopping=()=>stopping;
 function admission(req,res,next){
  if(stopping){res.statusCode=503;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:'Server is shutting down. Unsaved requests must be retried after restart.'}));return;}
  unfinishedResponses++;
  let retired=false;
  const retire=()=>{
   if(retired)return;
   retired=true;
   if(!res.writableFinished)unretiredHandlerUncertainty=true;
   unfinishedResponses--;
   res.off('finish',retire);res.off('close',retire);
  };
  res.once('finish',retire);res.once('close',retire);
  next();
 }
 function start(){
  if(flight)return flight;
  stopping=true;
  let finish;
  flight=new Promise(resolve=>{finish=resolve;});
  let completed=false;
  const done=code=>{if(completed)return;completed=true;finish(code);exit(code);};
  // Referenced timer installed before any dependency, including synchronous ones.
  const timer=schedule(()=>{try{server.closeAllConnections?.();}catch(error){diagnostic(error);}diagnostic(new Error('Shutdown deadline expired; durability and worker cleanup are uncertain.'));done(1);},deadlineMs);
  const attempt=async task=>{try{await task();return true;}catch(error){diagnostic(error);return false;}};
  void (async()=>{
   let closeResolve;
   const closed=new Promise(resolve=>{closeResolve=resolve;});
   const closeStarted=await attempt(()=>{server.close(error=>closeResolve(!error));});
   if(!closeStarted)closeResolve(false);
   const heartbeat=await attempt(clearHeartbeat);
   let peersClosed=true;
   for(const peer of peers.values())if(!await attempt(()=>peer.socket.close()))peersClosed=false;
   // Worker cleanup must still run when request/background drain never settles.
   const workers=attempt(stopWorkers);
   // Snapshot background work only after all admitted HTTP handlers have retired;
   // an arm request may schedule its activation while its save is still pending.
   const http=await closed;
   if(completed)return;
   const [background,worker]=await Promise.all([attempt(drainBackground),workers]);
   if(completed)return;
   // In-flight HTTP work may have registered a worker after the first sweep.
   const finalWorkers=await attempt(stopWorkers);
   if(completed)return;
   if(unretiredHandlerUncertainty||unfinishedResponses>0){
    diagnostic(new Error('An admitted response closed prematurely; async handler completion and durability remain uncertain. Final capture skipped.'));
    cancel(timer);done(1);return;
   }
   const persisted=await attempt(()=>save({}));
   if(completed)return;
   cancel(timer);
   done(http&&background&&worker&&finalWorkers&&persisted&&heartbeat&&peersClosed?0:1);
  })().catch(error=>{diagnostic(error);if(!completed){cancel(timer);done(1);}});
  return flight;
 }
 return {start,isStopping,admission};
}
