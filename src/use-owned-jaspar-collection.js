import {useEffect,useLayoutEffect,useMemo,useState,useCallback} from 'react';
import {prepareOwnedAutomaticJasparFromPort} from './owned-automatic-jaspar-port.js';
// The actual App public backing outlives scoped UI/Worker aliases. These roles
// cover borrowed profiles; original selector/key/clone allocations stay separate.
export function useOwnedJasparCollection(intake,enabled,scope){
 const owner=useMemo(()=>({root:null,app:null,closed:false,status:'pending'}),[intake?.port,intake?.family,intake?.scope,intake?.workspaceId,intake?.owner]);
 const uiOwner=useMemo(()=>({}),[owner,enabled,scope]);
 const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0);
 useLayoutEffect(()=>{owner.closed=false;return()=>{owner.closed=true;const root=owner.root,app=owner.app;owner.root=null;owner.app=null;root?.abandon();app?.release();};},[owner]);
 useLayoutEffect(()=>{owner.uiOwner=uiOwner;return()=>{if(owner.uiOwner===uiOwner)owner.uiOwner=null;};},[owner,uiOwner]);
 useEffect(()=>{
  if(intake===undefined||!enabled||owner.closed||owner.root||!intake.port||!intake.family||!intake.scope)return;
  const controller=new AbortController();let stopped=false,accepted=false;
  owner.status='pending';setSnapshot({owner,status:'pending',error:''});
  prepareOwnedAutomaticJasparFromPort(intake.port.value,{family:intake.family,scope:intake.scope,workspaceId:intake.workspaceId,signal:controller.signal}).then(root=>{
   if(stopped||owner.closed){root.abandon();return;}
   const app=root.claim('app');if(!app||!root.isCurrent()){app?.release();root.abandon();return;}
   accepted=true;owner.status='ready';owner.root=root;owner.app=app;root.completePublication();setSnapshot({owner,status:'ready',error:''});
  },error=>{if(!stopped&&!owner.closed&&error?.name!=='AbortError'){owner.status='failed';setSnapshot({owner,status:'failed',error:typeof error?.message==='string'?error.message.slice(0,2000):'Pinned collection unavailable.'});}});
  return()=>{stopped=true;if(!accepted)controller.abort();};
 },[owner,intake?.port,intake?.family,intake?.scope,intake?.workspaceId,enabled,epoch]);
 useEffect(()=>{const root=owner.root;if(!root)return;const retired=()=>{if(!owner.closed)setSnapshot({owner,status:'pending',error:''});};root.retirementSignal.addEventListener('abort',retired,{once:true});if(root.retirementSignal.aborted)retired();return()=>root.retirementSignal.removeEventListener('abort',retired);},[owner,snapshot?.owner===owner?snapshot?.status:null]);
 const retry=useCallback(()=>{if(!enabled||owner.closed||owner.uiOwner!==uiOwner||owner.root||owner.status!=='failed')return;owner.status='pending';setSnapshot({owner,status:'pending',error:''});setEpoch(value=>value+1);},[owner,enabled,uiOwner]);
 const exact=snapshot?.owner===owner?snapshot:null,library=owner.root?.library||null;
 return {status:!enabled?'disabled':library?'ready':exact?.status||'pending',library:enabled?library:null,error:enabled?exact?.error||'':'',retry,ownedCatalogConsumer:owner.root};
}