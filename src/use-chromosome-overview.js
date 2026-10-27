import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {api} from './api.js';
import {loadOwnedChromosomeOverview} from './owned-chromosome-overview.js';
export {readOwnedChromosomeOverview} from './owned-chromosome-overview.js';

import {validateChromosomeOverview} from './chromosome-overview-validation.js';
export {validateChromosomeOverview};

// Explicit read-only GET retry. No polling, navigation or scientific mutation.
export function useChromosomeOverview({genome,chrom,size,enabled,ownerKey,request=api,publicationScope}){
  const owner=useMemo(()=>({}),[genome,chrom,size,enabled,ownerKey,request,publicationScope===null,publicationScope?.ledger,publicationScope?.actorId,publicationScope?.sessionToken]),committed=useRef(null),flight=useRef(null);
  const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useEffect(()=>{
    if(!enabled)return;
    const token={owner,status:'pending',source:null},controller=new AbortController();flight.current=token;
    const current=()=>committed.current===owner&&flight.current===token&&token.status==='pending';
    const sourceCurrent=()=>committed.current===owner&&flight.current===token&&token.status!=='retired';
    setSnapshot({owner,status:'pending'});
    if(publicationScope===null)return()=>{token.status='retired';controller.abort();if(flight.current===token)flight.current=null;};
    Promise.resolve().then(async()=>{if(!current())return;if(publicationScope){const source=await loadOwnedChromosomeOverview({scope:publicationScope,genome,chrom,size,isCurrent:sourceCurrent,signal:controller.signal});if(!sourceCurrent()){source.retire();return;}token.source=source;return source.overview;}return request(`/genome/${encodeURIComponent(genome)}/chromosome-overview?`+new URLSearchParams({chrom}));}).then(value=>{
      if(!current())return;const overview=validateChromosomeOverview(value,{genome,chrom,size});token.status='ready';setSnapshot({owner,status:'ready',overview});
    }).catch(error=>{if(current()){token.status='failed';setSnapshot({owner,status:'failed',error:typeof error?.message==='string'?error.message.slice(0,2000):'Gene annotation read failed.'});}});
    return()=>{token.status='retired';controller.abort();token.source?.retire();if(flight.current===token)flight.current=null;};
  },[owner,epoch]);
  const retry=()=>{
    const token=flight.current;
    if(!enabled||committed.current!==owner||token?.owner!==owner||token.status!=='failed')return;
    token.status='retired';setSnapshot({owner,status:'pending'});setEpoch(value=>value+1);
  };
  const current=enabled&&snapshot?.owner===owner?snapshot:null;
  return {status:!enabled?'disabled':current?.status||'pending',loading:enabled&&(!current||current.status==='pending'),overview:current?.status==='ready'?current.overview:null,error:current?.error||null,retry};
}
