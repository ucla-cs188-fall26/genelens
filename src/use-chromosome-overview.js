import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {api} from './api.js';
import {loadOwnedChromosomeOverview} from './owned-chromosome-overview.js';
export {readOwnedChromosomeOverview} from './owned-chromosome-overview.js';

import {validateChromosomeOverview} from './chromosome-overview-validation.js';
export {validateChromosomeOverview};

// Explicit read-only GET retry. No polling, navigation or scientific mutation.
// `available` is an already-loaded overview of this same chromosome (the atlas
// copy); it stands in for a read that has not completed yet.
export function useChromosomeOverview({genome,chrom,size,enabled,ownerKey,request=api,publicationScope,available=null}){
  const owner=useMemo(()=>({}),[genome,chrom,size,ownerKey,request,publicationScope===null,publicationScope?.ledger,publicationScope?.actorId,publicationScope?.sessionToken]),committed=useRef(null),flight=useRef(null);
  const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  const retire=token=>{token.status='retired';token.controller.abort();token.source?.retire();if(flight.current===token)flight.current=null;};
  // Visibility is not source identity. A ready admitted chromosome source stays
  // owned across narrow/wide zoom; actual source/context changes still retire it.
  useEffect(()=>()=>{const token=flight.current;if(token?.owner===owner)retire(token);},[owner]);
  useEffect(()=>{
    const prior=flight.current;
    if(!enabled){if(prior?.owner===owner&&prior.status!=='ready')retire(prior);return;}
    if(prior?.owner===owner&&prior.status!=='retired'&&(!available||prior.status==='ready'))return;
    if(available){if(prior?.owner===owner&&prior.status!=='ready')retire(prior);return;}
    const controller=new AbortController(),token={owner,status:'pending',source:null,controller};flight.current=token;
    const current=()=>committed.current===owner&&flight.current===token&&token.status==='pending';
    const sourceCurrent=()=>committed.current===owner&&flight.current===token&&token.status!=='retired';
    setSnapshot({owner,status:'pending'});
    if(publicationScope===null)return;
    Promise.resolve().then(async()=>{if(!current())return;if(publicationScope){const source=await loadOwnedChromosomeOverview({scope:publicationScope,genome,chrom,size,isCurrent:sourceCurrent,signal:controller.signal});if(!sourceCurrent()){source.retire();return;}token.source=source;return source.overview;}return request(`/genome/${encodeURIComponent(genome)}/chromosome-overview?`+new URLSearchParams({chrom}));}).then(value=>{
      if(!current())return;const overview=validateChromosomeOverview(value,{genome,chrom,size});token.status='ready';setSnapshot({owner,status:'ready',overview});
    }).catch(error=>{if(current()){token.status='failed';setSnapshot({owner,status:'failed',error:typeof error?.message==='string'?error.message.slice(0,2000):'Gene annotation read failed.'});}});
  },[owner,epoch,enabled,!!available]);
  const retry=()=>{
    const token=flight.current;
    if(!enabled||committed.current!==owner||token?.owner!==owner||token.status!=='failed')return;
    retire(token);setSnapshot({owner,status:'pending'});setEpoch(value=>value+1);
  };
  const own=snapshot?.owner===owner&&snapshot.status==='ready'?snapshot.overview:null,retained=own||available;
  const current=!enabled?null:own?snapshot:available?{status:'ready',overview:available}:snapshot?.owner===owner?snapshot:null;
  // `retained` stays readable while disabled so the atlas can show it at once.
  return {status:!enabled?'disabled':current?.status||'pending',loading:enabled&&(!current||current.status==='pending'),overview:current?.status==='ready'?current.overview:null,error:current?.error||null,retry,retained};
}
