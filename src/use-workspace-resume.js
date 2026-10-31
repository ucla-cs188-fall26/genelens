import {useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {readLocal,splitPresentation} from '../shared/layout-preferences.js';
import {resumePresentationPolicy,recoverResumeTarget} from '../shared/session-resume.js';

export function useWorkspaceResume({userId,work,historyIndex,view,range,selected,localBrowse,unresolvedResume,resumedWorkspace,viewRef,setView,setRange,setSelected,setLocalBrowse,setUnresolvedResume,setNotice,reloadWriterRef}){
  // Retire an older debounce at the new position's actual commit, before
  // passive effect cleanup. Render attempts which never commit cannot revoke it.
  const position=useMemo(()=>Object.freeze({}),[userId,work?.id,work?.revision,view,range,selected,historyIndex,localBrowse,unresolvedResume]);
  const committedPosition=useRef(null),documentReload=useRef(null);
  useLayoutEffect(()=>{committedPosition.current=position;return()=>{if(committedPosition.current===position)committedPosition.current=null;};},[position]);
  useLayoutEffect(()=>{if(!reloadWriterRef)return;const retire=()=>{const token={};documentReload.current=token;return()=>{if(documentReload.current===token)documentReload.current=null;};};reloadWriterRef.current=retire;return()=>{if(reloadWriterRef.current===retire)reloadWriterRef.current=null;};},[reloadWriterRef]);
  // Publish a newly opened workspace immediately. Caret/selection changes use
  // the existing debounced position save below, not a synchronous duplicate
  // write of this unchanged workspace identifier on every key event.
  useEffect(()=>{
    if(!userId||!work?.id||historyIndex!==null||documentReload.current!==null)return;
    try{localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:work.id}));}
    catch{setNotice('Session position cannot be saved locally on this device.');}
  },[userId,work?.id,historyIndex]);
  useEffect(() => {
    if (!userId || !work?.id || historyIndex !== null) return;
    const key=`biolens:resume:${userId}`;
    if(resumedWorkspace.current?.userId!==userId||resumedWorkspace.current?.workspaceId!==work.id){
      resumedWorkspace.current={userId,workspaceId:work.id};
      const saved=readLocal(`${key}:${work.id}`);
      setUnresolvedResume(null);
      if(saved){
        const restore=resumePresentationPolicy(saved,work,userId);
        const recovered=recoverResumeTarget(saved,work);
        if(restore.browse&&'browseLocation' in saved)setLocalBrowse({workspaceId:work.id,location:saved.browseLocation});
        if(restore.view&&recovered.status==='resolved'&&saved.view){viewRef.current={...viewRef.current,...recovered.view};setView(viewRef.current);}
        if(restore.browse&&recovered.status==='resolved'){if(recovered.range)setRange(recovered.range);setSelected(recovered.selected);}
        else if(recovered.status==='unresolved'&&(saved.selected||saved.range||saved.unresolvedTarget))setUnresolvedResume({workspaceId:work.id,...recovered});
      }
    }
    let active=true;
    const timer=setTimeout(()=>{
      if(!active||committedPosition.current!==position||documentReload.current!==null)return;
      try{
        localStorage.setItem(key,JSON.stringify({workspaceId:work.id}));
        localStorage.setItem(`${key}:${work.id}`,JSON.stringify({revision:work.revision,sequenceRevision:work.state.sequenceRevision?.id||'initial',genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,browseLocation:localBrowse?.workspaceId===work.id?localBrowse.location:work.state.browseLocation,view:splitPresentation(viewRef.current)[1],range,selected,unresolvedTarget:unresolvedResume?.workspaceId===work.id?unresolvedResume:null}));
      }catch{setNotice('Session position cannot be saved locally on this device.');}
    },250);
    return()=>{active=false;clearTimeout(timer);};
  },[userId,work?.id,work?.revision,view,range,selected,historyIndex,localBrowse,unresolvedResume]);
}
