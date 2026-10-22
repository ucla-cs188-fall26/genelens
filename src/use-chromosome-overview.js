import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {api} from './api.js';

export function validateChromosomeOverview(value,{genome,chrom,size}){
  const interval=item=>item&&Number.isSafeInteger(item.start)&&Number.isSafeInteger(item.end)&&item.start>=0&&item.end>item.start&&item.end<=value.size;
  if(!value||value.genome!==genome||value.chrom!==chrom||!Number.isSafeInteger(value.size)||value.size<=0||(size!=null&&value.size!==size)||!Array.isArray(value.genes)||value.genes.length>4000||!value.genes.every(interval))throw Error('Gene annotation coordinates do not match this chromosome.');
  const bin=item=>item&&Number.isSafeInteger(item.start)&&Number.isSafeInteger(item.end)&&item.start>=0&&item.end>=item.start&&item.end<=value.size&&Number.isFinite(item.coverage)&&item.coverage>=0&&item.coverage<=1&&(item.start!==item.end||item.coverage===0)&&Number.isSafeInteger(item.geneCount)&&item.geneCount>=0;
  if(value.bins!==undefined&&(!Array.isArray(value.bins)||value.bins.length>4000||!value.bins.every(bin)))throw Error('Gene annotation coverage bins are invalid.');
  if(value.representativeLabels!==undefined&&(!Array.isArray(value.representativeLabels)||value.representativeLabels.length>32||!value.representativeLabels.every(interval)))throw Error('Gene annotation labels are invalid.');
  if(value.warnings!==undefined&&(!Array.isArray(value.warnings)||value.warnings.length>100||value.warnings.some(item=>typeof item!=='string'||item.length>2000)))throw Error('Gene annotation warnings are invalid.');
  return value;
}

// Explicit read-only GET retry. No polling, navigation or scientific mutation.
export function useChromosomeOverview({genome,chrom,size,enabled,ownerKey,request=api}){
  const owner=useMemo(()=>({}),[genome,chrom,size,enabled,ownerKey,request]),committed=useRef(null),flight=useRef(null);
  const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useEffect(()=>{
    if(!enabled)return;
    const token={owner,status:'pending'};flight.current=token;
    const current=()=>committed.current===owner&&flight.current===token&&token.status==='pending';
    setSnapshot({owner,status:'pending'});
    Promise.resolve().then(()=>{if(current())return request(`/genome/${encodeURIComponent(genome)}/chromosome-overview?`+new URLSearchParams({chrom}));}).then(value=>{
      if(!current())return;const overview=validateChromosomeOverview(value,{genome,chrom,size});token.status='ready';setSnapshot({owner,status:'ready',overview});
    }).catch(error=>{if(current()){token.status='failed';setSnapshot({owner,status:'failed',error:typeof error?.message==='string'?error.message.slice(0,2000):'Gene annotation read failed.'});}});
    return()=>{token.status='retired';if(flight.current===token)flight.current=null;};
  },[owner,epoch]);
  const retry=()=>{
    const token=flight.current;
    if(!enabled||committed.current!==owner||token?.owner!==owner||token.status!=='failed')return;
    token.status='retired';setSnapshot({owner,status:'pending'});setEpoch(value=>value+1);
  };
  const current=enabled&&snapshot?.owner===owner?snapshot:null;
  return {status:!enabled?'disabled':current?.status||'pending',loading:enabled&&(!current||current.status==='pending'),overview:current?.status==='ready'?current.overview:null,error:current?.error||null,retry};
}
