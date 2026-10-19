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

export function useWorkspaceSocket({work,user,socket,workRef,followingRef,viewRef,accept,setOnline,setPeers,setWork,setLocalBrowse,setView,fail}){
  useEffect(() => {
    if (!work?.id || !user) return;
    let stopped = false,
      retry;
    function connect() {
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket?workspace=${work.id}`,
      );
      socket.current = ws;
      ws.onopen = () => setOnline(true);
      ws.onmessage = (e) => {
        if (stopped || workRef.current?.id !== work.id) return;
        try {
          const m = JSON.parse(e.data);
          if (m.type === "sync") accept(m.workspace);
          if (m.type === "presence") setPeers(m.peers);
          if (m.type === "members")
            setWork((w) => ({ ...w, members: m.members }));
          if (m.type === "event") {
            const w = workRef.current;
            if (!w || w.id !== work.id) return;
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
            } else if (m.revision > w.revision)
              api("/workspaces/" + work.id)
                .then(accept)
                .catch((e) => fail(e.message));
          }
        } catch (err) {
          fail(err.message);
        }
      };
      ws.onclose = () => {
        setOnline(false);
        if (!stopped) retry = setTimeout(connect, 1500);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.current?.close();
      setPeers([]);
    };
  }, [work?.id, user?.id]);
}
