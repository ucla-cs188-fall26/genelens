import {errorMonitor} from 'node:events';

const SCHEMA='biolens-server-socket-lifecycle/1';
const methods=new Set(['GET','POST','HEAD','PUT','PATCH','DELETE','OPTIONS']);
function routeClass(raw){
 if(typeof raw!=='string'||raw.length>8192)return 'other';
 const path=raw.split('?',1)[0];
 const exact={'/api/health':'health','/api/auth/guest':'auth-guest','/api/auth/me':'auth-me','/api/workspaces':'workspace-collection','/api/organisms':'organisms','/api/alphafold/config':'af3-declaration'};
 if(Object.hasOwn(exact,path))return exact[path];
 if(/^\/api\/workspaces\/[^/]+$/.test(path))return 'workspace-read';
 const match=path.match(/^\/api\/workspaces\/[^/]+\/(events|models|structure-evidence|computation-policies|alphafold\/jobs|alphafold\/similarity)$/);
 if(match)return {'events':'workspace-events','models':'workspace-models','structure-evidence':'structure-evidence','computation-policies':'computation-policies','alphafold/jobs':'af3-jobs','alphafold/similarity':'similarity-jobs'}[match[1]];
 return path.startsWith('/api/')?'other-api':'static-or-other';
}
const errorCodes=new Set(['ECONNRESET','EPIPE','ETIMEDOUT','ECONNABORTED','ECONNREFUSED','ENOTCONN','EADDRINUSE','EACCES','ABORT_ERR','ERR_STREAM_PREMATURE_CLOSE','ERR_HTTP_REQUEST_TIMEOUT','ERR_SOCKET_CLOSED','ERR_STREAM_DESTROYED']);
const codeOf=error=>errorCodes.has(error?.code)?error.code:'OTHER';

/** Passive optional evidence. No timers, socket writes, timeout settings or kill. */
export function createSocketLifecycleDiagnostic(server,{enabled=false,now=()=>performance.now(),emit=row=>process.stderr.write('[biolens-socket-lifecycle]'+JSON.stringify(row)+'\n'),recordLimit=2048,socketLimit=256,requestLimit=1024}={}){
 if(!enabled)return {snapshot:()=>({enabled:false}),finish:()=>({enabled:false})};
 for(const [value,max]of [[recordLimit,2048],[socketLimit,256],[requestLimit,1024]])if(!Number.isSafeInteger(value)||value<1||value>max)throw Error('Diagnostic bounds may only be reduced.');
 const sockets=new WeakMap(),liveSockets=new Set(),liveRequests=new Set(),serverCleanups=[];
 let socketCount=0,requestCount=0,records=0,droppedRecords=0,overflow=false,sinkFailed=false,invalidEmitted=false,done=false,serverClosed=false,final=null,lastTime=0,start;
 const reasons=new Set();
 try{start=now();}catch{reasons.add('clock-failure');}
 if(typeof start!=='number'||!Number.isFinite(start)){reasons.add('clock-failure');start=0;}
 const common={schema:SCHEMA,diagnosticOnly:true,strictAcceptance:false};
 function write(row){try{if(emit({...common,...row})===false)sinkFailed=true;}catch{sinkFailed=true;}}
 function invalid(reason){reasons.add(reason);if(!invalidEmitted){invalidEmitted=true;write({kind:'invalid',reason});}}
 function clock(){let value;try{value=now()-start;}catch{invalid('clock-failure');return lastTime;}
  if(!Number.isFinite(value)||value<lastTime||value<0){invalid('clock-failure');return lastTime;}lastTime=value;return value;
 }
 function record(event,fields={}){
  if(done)return;
  if(records>=recordLimit){droppedRecords++;overflow=true;invalid('record-cap');return;}
  records++;write({kind:'event',sequence:records,event,elapsedMs:clock(),...fields});
 }
 function listen(target,event,callback,cleanups){
  const guarded=(...args)=>{if(done)return;try{callback(...args);}catch{invalid('observer-failure');}};
  target.on(event,guarded);cleanups.push(()=>target.off(event,guarded));
 }
 const detach=cleanups=>{for(const cleanup of cleanups.splice(0))try{cleanup();}catch{invalid('cleanup-failure');}};
 const finishWhenDrained=()=>{if(serverClosed&&!done&&!liveSockets.size&&!liveRequests.size)finish('server-close');};
 function connection(socket){
  if(sockets.has(socket))return sockets.get(socket);
  if(socketCount>=socketLimit){overflow=true;invalid('socket-cap');return null;}
  const entry={id:++socketCount,cleanups:[]};sockets.set(socket,entry);liveSockets.add(entry);
  record('socket-open',{socketId:entry.id});
  listen(socket,'end',()=>record('socket-end',{socketId:entry.id}),entry.cleanups);
  listen(socket,errorMonitor,error=>record('socket-error',{socketId:entry.id,code:codeOf(error)}),entry.cleanups);
  listen(socket,'close',hadError=>{record('socket-close',{socketId:entry.id,hadError:hadError===true});liveSockets.delete(entry);detach(entry.cleanups);finishWhenDrained();},entry.cleanups);
  return entry;
 }
 function request(req,res){
  const socket=sockets.get(req.socket);
  if(!socket){invalid('unobserved-connection');return;}
  if(requestCount>=requestLimit){overflow=true;invalid('request-cap');return;}
  const entry={id:++requestCount,cleanups:[],finished:false,requestClosed:false,responseClosed:false};liveRequests.add(entry);
  const ids={socketId:socket.id,requestId:entry.id};
  const retire=()=>{if(entry.requestClosed&&entry.responseClosed){liveRequests.delete(entry);detach(entry.cleanups);finishWhenDrained();}};
  record('request-ingress',{...ids,method:methods.has(req.method)?req.method:'OTHER',routeClass:routeClass(req.url)});
  listen(req,'aborted',()=>record('request-aborted',ids),entry.cleanups);
  listen(req,'close',()=>{entry.requestClosed=true;record('request-close',{...ids,complete:req.complete===true});retire();},entry.cleanups);
  listen(req,errorMonitor,error=>record('request-error',{...ids,code:codeOf(error)}),entry.cleanups);
  const status=()=>Number.isInteger(res.statusCode)&&res.statusCode>=100&&res.statusCode<=599?res.statusCode:null;
  listen(res,'finish',()=>{entry.finished=true;record('response-finish',{...ids,status:status()});},entry.cleanups);
  listen(res,errorMonitor,error=>record('response-error',{...ids,code:codeOf(error)}),entry.cleanups);
  listen(res,'close',()=>{entry.responseClosed=true;record('response-close',{...ids,status:status(),finished:entry.finished,writableFinished:res.writableFinished===true});retire();},entry.cleanups);
 }
 function snapshot(){return {...common,enabled:true,accepted:done&&final?.accepted===true,records,droppedRecords,overflow,sinkFailed,reasons:[...reasons],socketsObserved:socketCount,requestsObserved:requestCount,remainingSockets:liveSockets.size,remainingRequests:liveRequests.size};}
 function finish(reason='explicit-stop'){
  if(done)return final;
  const finishReason=['server-close','process-exit','explicit-stop'].includes(reason)?reason:'explicit-stop';
  const elapsedMs=clock();
  if(liveSockets.size||liveRequests.size)reasons.add('incomplete-lifecycle');
  // Snapshot counts before removing observation listeners; removal is not proof
  // that the owned transport itself closed.
  const remainingSockets=liveSockets.size,remainingRequests=liveRequests.size;
  detach(serverCleanups);for(const entry of liveSockets)detach(entry.cleanups);for(const entry of liveRequests)detach(entry.cleanups);
  done=true;
  const captureComplete=!overflow&&reasons.size===0;
  // A summary cannot attest to delivery of its own write. Persist only an
  // unconfirmed observation; an external owned-log/hash audit must admit it.
  const summary={...snapshot(),kind:'summary',finishReason,elapsedMs,remainingSockets,remainingRequests,captureComplete,deliveryConfirmed:false,accepted:false};
  write(summary);
  // This post-write local return is not the persisted evidence authority.
  final={...summary,localResultOnly:true,sinkFailed,accepted:captureComplete&&!sinkFailed};
  return final;
 }
 // Observe ingress before a synchronous application response can finish. Never
 // replace/remove another listener or consume the HTTP body.
 const onConnection=socket=>{try{connection(socket);}catch{invalid('observer-failure');}};
 const onRequest=(req,res)=>{try{request(req,res);}catch{invalid('observer-failure');}};
 server.prependListener('connection',onConnection);server.prependListener('request',onRequest);
 serverCleanups.push(()=>server.off('connection',onConnection),()=>server.off('request',onRequest));
 listen(server,'close',()=>{serverClosed=true;finishWhenDrained();},serverCleanups);
 listen(server,errorMonitor,error=>record('server-error',{code:codeOf(error)}),serverCleanups);
 return {snapshot,finish};
}
