import {OWNED_EVENT_PROTOCOL,OWNED_EVENT_NOTICE,OWNED_MEMBER_PROTOCOL,OWNED_MEMBER_NOTICE} from '../shared/owned-event-notice.js';
import {useEffect} from 'react';
import {api} from './api.js';
import {applyAction} from '../shared/model.js';

export function useWorkspaceBootstrap({authController,retireAuthWorkspace,finishAuthSession,releaseAuthContinuity,setOrganisms,fail}){
  useEffect(() => {
    let dead = false;
    (async () => {
      const handle=authController.current.bootstrap();
      if(!handle.accepted)return;
      const context=retireAuthWorkspace(handle,'bootstrap');
      await finishAuthSession(handle,context,()=>!dead);
    })();
    api('/organisms').then(value=>{if(!dead)setOrganisms(value);}).catch(error=>{if(!dead)fail(error.message);});
    return () => {
      dead = true;
      releaseAuthContinuity?.();
    };
  }, []);
}

export function useWorkspaceSocket({work,user,socket,workRef,statusIdentity,followingRef,viewRef,accept,setOnline,setPeers,setWork,setLocalBrowse,setView,fail,readSavedWorkspace,loadGeneration,publicationOwner}){
  useEffect(() => {
    if (!work?.id || !user) return;
    let stopped = false,
      retry,effectSocket,activeControl,idleCleanup,connection=0;
    const lifetime=new AbortController();
    const actor=user.id,workspaceId=work.id;
    const ownsSession=()=>!stopped&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor;
    const ownsSocket=ws=>ownsSession()&&socket.current===ws&&effectSocket===ws;
    function openSocket(control,serial) {
      if(!ownsSession()||serial!==connection||effectSocket&&socket.current!==effectSocket){control?.retire();return;}
      let ws;try{control?.startTransport();ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket?workspace=${work.id}${publicationOwner?'&source=owned-get':''}${control?'&events='+OWNED_EVENT_PROTOCOL:''}${control?.members?'&members='+OWNED_MEMBER_PROTOCOL:''}`,
      );}catch(error){control?.finishTransport();if(ownsSession()){fail(error.message);clearTimeout(retry);retry=setTimeout(connect,1500);}return;}
      activeControl=control;
      socket.current = ws;
      effectSocket=ws;
      setOnline(false);
      let maximumRevision=0,draining=false,deferredEcho=null;
      const ownedCurrent=()=>!!control&&ownsSocket(ws)&&serial===connection&&control.isCurrent();
      const closeNative=()=>ws.close();
      const acknowledge=()=>{const body=control.acknowledge();if(body&&ownsSocket(ws))ws.send(body);};
      const followEvent=event=>{if(event.userId===followingRef.current){const remote=event.type==='view'?event.payload:null;if(remote){const patch=Object.fromEntries(Object.entries(remote).filter(([key])=>['center','span','camera','rotation','sceneLevel','geneView','strand'].includes(key)));viewRef.current={...viewRef.current,...patch};setView(viewRef.current);}}};
      const recover=reason=>{if(typeof readSavedWorkspace!=='function')throw Error('The owned saved workspace reader is unavailable.');return readSavedWorkspace({workspaceId,userId:actor,generation:loadGeneration.current,isCurrent:ownedCurrent,reason});};
      async function readMembers(){
       const fromRevision=workRef.current.revision;try{while(ownsSocket(ws)){const result=await readSavedWorkspace({workspaceId,userId:actor,generation:loadGeneration.current,isCurrent:()=>ownsSocket(ws),reason:'socket-members',readFollowing:()=>followingRef.current,fromRevision,apply:workspace=>accept(workspace,{preservePresentation:true})});if(!ownsSocket(ws))return;
        if(result?.status!=='available'){if(ownedCurrent())control.retire();return;}
        const head=workRef.current;if(result.workspace!==head){if(head?.revision>result.workspace?.revision&&publicationOwner.readSupport(head))continue;if(ownedCurrent())control.retire();return;}
        if(!publicationOwner.readSupport(head)){if(ownedCurrent())control.retire();return;}if(ownedCurrent()){acknowledge();void drain();}return;
       }}catch(error){if(ownedCurrent()){if(error.name!=='AbortError')fail(error.message);control.retire();}}
      }
      async function drain(){
       if(!ownedCurrent()||draining||deferredEcho)return;draining=true;
       try{while(ownedCurrent()&&!deferredEcho&&workRef.current.revision<maximumRevision){const parent=workRef.current;let produced;
        try{if(!publicationOwner.readSupport(parent)){await recover('socket-event-parent');if(workRef.current===parent)break;continue;}
         const ack=await publicationOwner.readNextEventAction(parent,{isCurrent:()=>ownedCurrent()&&workRef.current===parent,signal:control.signal,readFollowing:()=>followingRef.current});produced=ack.workspace;if(!ownedCurrent()||workRef.current!==parent)continue;accept(produced);followEvent(ack.event);
        }catch(error){if(!ownedCurrent())break;if(workRef.current!==parent)continue;if(error.name!=='AbortError')fail(error.message);await recover(error.unsupportedSourceEvent?'socket-event-unsupported':'socket-event-unavailable');if(workRef.current===parent)break;}
        finally{if(produced)publicationOwner.finishSourceAction(produced);}
       }}catch(error){if(ownedCurrent()&&error.name!=='AbortError')fail(error.message);}finally{draining=false;}
      }
      const resume=()=>{if(!ownedCurrent())return;if(deferredEcho){const head=workRef.current;if(!publicationOwner.readSupport(head)||!head.events.some(event=>event.id===deferredEcho.eventId&&event.type===deferredEcho.eventType&&event.userId===actor&&event.revision===deferredEcho.revision))return;deferredEcho=null;acknowledge();}void drain();};
      const unsubscribe=control?publicationOwner.subscribePublication(resume):()=>{};
      ws.onopen = () => {if(ownsSocket(ws))setOnline(true);};
      ws.onmessage = (e) => {
        if (!ownsSocket(ws)) return;
        try {
          if(control?.members&&typeof e.data==='string'&&e.data.startsWith('{"type":"'+OWNED_MEMBER_NOTICE+'"')){control.parse(e.data);void readMembers();return;}
          if(control&&typeof e.data==='string'&&e.data.startsWith('{"type":"'+OWNED_EVENT_NOTICE+'"')){const notice=control.parse(e.data);maximumRevision=Math.max(maximumRevision,notice.revision);if(notice.echo&&publicationOwner.hasPendingSourceAction(notice.eventId,actor,notice.eventType)){deferredEcho=notice;return;}acknowledge();void drain();return;}
          const m = JSON.parse(e.data);
          if (m.type === "sync") {
            if((m.workspaceId??m.workspace?.id)!==workspaceId)throw new Error('Socket workspace does not match its connection.');
            if(publicationOwner){
              if(typeof readSavedWorkspace!=='function')throw new Error('The owned saved workspace reader is unavailable.');
              // The socket is an invalidation notice, never a registrar for its
              // arbitrary parsed workspace graph. Actual bytes use the original
              // admitted GET and its unchanged deadline/actor/socket guards.
              void Promise.resolve(readSavedWorkspace({workspaceId,userId:actor,generation:loadGeneration.current,isCurrent:()=>ownsSocket(ws),reason:'socket-sync',readFollowing:()=>followingRef.current,fromRevision:workRef.current.revision})).catch(error=>{if(ownsSocket(ws))fail(error.message);});
            }else accept(m.workspace);
          }
          if (m.type === "presence") setPeers(m.peers);
          if (m.type === "members")
            setWork((w) => ownsSocket(ws)&&w?.id===workspaceId?({ ...w, members: m.members }):w);
          if (m.type === "event") {
            const w = workRef.current;
            if (!w || w.id !== work.id) return;
            if(!Number.isSafeInteger(m.revision)||m.revision<1||m.event?.revision!==m.revision||typeof m.event?.id!=='string')throw new Error('Workspace event revision does not match its message.');
            if(w.events.some(event=>event.id===m.event.id))return;
            // An admitted local native typed POST owns its actual ACK producer.
            // Its same-actor socket echo is a notice, not an alternative graph
            // registrar. Failed/lost HTTP replies converge through saved GET in
            // the originating transport catch; no POST is duplicated here.
            if(m.event.userId===actor&&publicationOwner?.hasPendingSourceAction?.(m.event.id,actor,m.event.type))return;
            if (m.revision === w.revision + 1) {
              const next = {
                ...w,
                state: applyAction(w.state, m.event),
                events: [...w.events, m.event],
                revision: m.revision,
                updatedAt: m.event.time,
              };
              accept(next);
              if(m.event.userId===followingRef.current){
                if(m.event.type==='browse')setLocalBrowse({workspaceId:work.id,location:m.event.payload});
                const remote=m.event.type==='view'?m.event.payload:m.event.type==='browse'?m.event.payload.view:null;
                if(remote){const cameraPatch=Object.fromEntries(Object.entries(remote).filter(([key])=>['center','span','camera','rotation','sceneLevel','geneView','strand'].includes(key)));viewRef.current={...viewRef.current,...cameraPatch};setView(viewRef.current);}
              }
            } else if (m.revision > w.revision) {
              if(readSavedWorkspace)void readSavedWorkspace({workspaceId,userId:actor,generation:loadGeneration.current,isCurrent:()=>ownsSocket(ws),reason:'socket-gap'});
              else
              api("/workspaces/" + work.id)
                .then(value=>{if(!ownsSocket(ws))return;if(value?.id!==workspaceId)throw new Error('Workspace refresh does not match its connection.');accept(value);})
                .catch((e) => {if(ownsSocket(ws))fail(e.message);});
            }
          }
        } catch (err) {
          if(control&&typeof e.data==='string'&&(e.data.startsWith('{"type":"'+OWNED_EVENT_NOTICE+'"')||e.data.startsWith('{"type":"'+OWNED_MEMBER_NOTICE+'"')))control.retire();
          if(ownsSocket(ws)&&(!control||err.name!=='AbortError'))fail(err.message);
        }
      };
      ws.onclose = () => {
        unsubscribe();if(control){control.signal.removeEventListener('abort',closeNative);control.finishTransport();}
        if(!ownsSocket(ws))return;
        setOnline(false);
        clearTimeout(retry);
        if(control?.retiredForCapacity()&&typeof publicationOwner.whenForegroundIdle==='function'){idleCleanup?.();idleCleanup=publicationOwner.whenForegroundIdle(()=>{idleCleanup=null;if(ownsSession()&&serial===connection)retry=setTimeout(connect,1500);});}
        else retry = setTimeout(connect, 1500);
      };
      if(control){control.signal.addEventListener('abort',closeNative,{once:true});if(control.signal.aborted)closeNative();}
    }
    function connect(){
     if(!ownsSession()||effectSocket&&socket.current!==effectSocket)return;const serial=++connection;
     if(typeof publicationOwner?.beginEventNoticeControl!=='function'||typeof publicationOwner.readNextEventAction!=='function'||typeof publicationOwner.subscribePublication!=='function'||typeof publicationOwner.readSupport!=='function'){openSocket(null,serial);return;}
     const current=()=>ownsSession()&&serial===connection&&(!effectSocket||socket.current===effectSocket);
     void publicationOwner.beginEventNoticeControl({workspaceId,isCurrent:current,signal:lifetime.signal}).then(control=>{if(!current()){control.retire();return;}openSocket(control,serial);}).catch(error=>{if(!current())return;if(error.name!=='AbortError')fail(error.message);clearTimeout(retry);retry=setTimeout(connect,1500);});
    }
    connect();
    return () => {
      stopped = true;
      idleCleanup?.();
      lifetime.abort();
      clearTimeout(retry);
      const ws=effectSocket;
      if(socket.current===ws){socket.current=null;setPeers([]);}
      if(activeControl)activeControl.retire();else ws?.close();
    };
  }, [work?.id, user?.id]);
}
