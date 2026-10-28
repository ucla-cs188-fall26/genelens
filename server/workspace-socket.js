import {SAVED_WORKSPACE_UNAVAILABLE} from './workspace-durable-reads.js';
import {OWNED_EVENT_PROTOCOL,OWNED_MEMBER_PROTOCOL,acknowledgeOwnedEventNotice} from '../shared/owned-event-notice.js';

/** Cold reads precede ws ownership; no peer exists until durable authorization. */
export function installWorkspaceSocket(server,{isStopping=()=>false,wss,session,getDatabase,getDescriptor,durableReads,allowedOrigin,peers,broadcast,presence,randomUUID}){
 server.on('upgrade',async(req,socket,head)=>{
  if(isStopping()){socket.destroy();return;}
  const controller=new AbortController();let handedOff=false;
  const close=()=>{controller.abort();socket.off('error',error);socket.off('close',close);},error=()=>{controller.abort();socket.destroy();};
  socket.on('error',error);socket.on('close',close);
  const reject=(status,message)=>{if(!socket.destroyed)socket.end(`HTTP/1.1 ${status} ${status===503?'Service Unavailable':'Unauthorized'}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`);};
  try{
   let url;try{url=new URL(req.url,'http://localhost');}catch{socket.destroy();return;}
   if(url.pathname!=='/socket'||!allowedOrigin(req.headers.origin)){reject(401,'Unauthorized');return;}
   const id=url.searchParams.get('workspace'),result=await durableReads.observe(req,id,{signal:controller.signal});
   if(isStopping()){socket.destroy();return;}
   if(socket.destroyed||controller.signal.aborted||!socket.readable||!socket.writable)return;
   if(result.status!==200){reject(result.status===503?503:401,result.status===503?SAVED_WORKSPACE_UNAVAILABLE:'Unauthorized');return;}
   if(!allowedOrigin(req.headers.origin)||!durableReads.admitted(req,result.owner,result.descriptor)||getDescriptor(id)!==result.descriptor){reject(401,'Unauthorized');return;}
   wss.handleUpgrade(req,socket,head,ws=>{
    // ws owns the raw socket synchronously on this callback. Recheck before peer.
    if(isStopping()||controller.signal.aborted||!durableReads.admitted(req,result.owner,result.descriptor)||getDescriptor(id)!==result.descriptor){ws.terminate();return;}
    handedOff=true;socket.off('error',error);socket.off('close',close);
    const peer={id:randomUUID(),socket:ws,userId:result.owner.userId,token:result.owner.token,workspaceId:id,cursor:null,alive:true,ownedNextEvents:url.searchParams.get('source')==='owned-get'&&url.searchParams.get('events')===OWNED_EVENT_PROTOCOL,ownedMemberNotices:url.searchParams.get('source')==='owned-get'&&url.searchParams.get('events')===OWNED_EVENT_PROTOCOL&&url.searchParams.get('members')===OWNED_MEMBER_PROTOCOL,pendingOwnedMembershipNotice:null,latestOwnedMembershipNotice:0,acknowledgedOwnedMembershipNotice:0,pendingOwnedEventNotice:null,acknowledgedOwnedEventRevision:0,latestOwnedEventNotice:null};
    peers.set(peer.id,peer);
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>{peers.delete(peer.id);broadcast(id,{type:'presence',peers:presence(id)});});
    ws.on('pong',()=>{peer.alive=true;});let lastCursor=0;
    ws.on('message',raw=>{try{
     const auth=session(req),live=getDatabase().workspaces[id],descriptor=getDescriptor(id);
     if(!auth||auth.token!==peer.token||auth.userId!==peer.userId||!live?.members.includes(peer.userId)||!descriptor?.memberIds.includes(peer.userId)){ws.terminate();return;}
     const message=JSON.parse(raw);if(acknowledgeOwnedEventNotice(peer,message))return;if(message.type==='cursor'&&Date.now()-lastCursor>50){lastCursor=Date.now();const position=Number(message.position);if(Number.isFinite(position)&&position>=0&&position<=descriptor.sequenceLength){peer.cursor=position;broadcast(id,{type:'presence',peers:presence(id)});}}
    }catch{}});
    // Opted-in clients obtain the full original snapshot through their admitted
    // GET producer. Existing clients retain the original complete sync packet.
    ws.send(JSON.stringify(url.searchParams.get('source')==='owned-get'?{type:'sync',workspaceId:id}:{type:'sync',workspace:result.workspace}));broadcast(id,{type:'presence',peers:presence(id)});
   });
  }catch{if(!handedOff)reject(503,SAVED_WORKSPACE_UNAVAILABLE);else socket.destroy();}
  finally{
   // Failed raw handshakes keep their error guard until close, including end flush.
   if(!handedOff&&socket.destroyed){socket.off('error',error);socket.off('close',close);}
  }
 });
}
