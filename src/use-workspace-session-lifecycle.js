import {useEffect} from 'react';
import {api} from './api.js';
import {applyAction} from '../shared/model.js';

export function useWorkspaceBootstrap({authController,retireAuthWorkspace,finishAuthSession,setOrganisms,fail}){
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
    };
  }, []);
}

export function useWorkspaceSocket({work,user,socket,workRef,statusIdentity,followingRef,viewRef,accept,setOnline,setPeers,setWork,setLocalBrowse,setView,fail,readSavedWorkspace,loadGeneration,publicationOwner}){
  useEffect(() => {
    if (!work?.id || !user) return;
    let stopped = false,
      retry,effectSocket;
    const actor=user.id,workspaceId=work.id;
    const ownsSession=()=>!stopped&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor;
    const ownsSocket=ws=>ownsSession()&&socket.current===ws&&effectSocket===ws;
    function connect() {
      if(!ownsSession()||effectSocket&&socket.current!==effectSocket)return;
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket?workspace=${work.id}${publicationOwner?'&source=owned-get':''}`,
      );
      socket.current = ws;
      effectSocket=ws;
      setOnline(false);
      ws.onopen = () => {if(ownsSocket(ws))setOnline(true);};
      ws.onmessage = (e) => {
        if (!ownsSocket(ws)) return;
        try {
          const m = JSON.parse(e.data);
          if (m.type === "sync") {
            if((m.workspaceId??m.workspace?.id)!==workspaceId)throw new Error('Socket workspace does not match its connection.');
            if(publicationOwner){
              if(typeof readSavedWorkspace!=='function')throw new Error('The owned saved workspace reader is unavailable.');
              // The socket is an invalidation notice, never a registrar for its
              // arbitrary parsed workspace graph. Actual bytes use the original
              // admitted GET and its unchanged deadline/actor/socket guards.
              void Promise.resolve(readSavedWorkspace({workspaceId,userId:actor,generation:loadGeneration.current,isCurrent:()=>ownsSocket(ws),reason:'socket-sync'})).catch(error=>{if(ownsSocket(ws))fail(error.message);});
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
          if(ownsSocket(ws))fail(err.message);
        }
      };
      ws.onclose = () => {
        if(!ownsSocket(ws))return;
        setOnline(false);
        clearTimeout(retry);retry = setTimeout(connect, 1500);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      const ws=effectSocket;
      if(socket.current===ws){socket.current=null;setPeers([]);}
      ws?.close();
    };
  }, [work?.id, user?.id]);
}
