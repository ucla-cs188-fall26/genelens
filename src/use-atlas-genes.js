import {loadOwnedChromosomeOverview} from './owned-chromosome-overview.js';
import {useEffect,useState,useMemo,useRef,useLayoutEffect} from 'react';

// Atlas evidence is fetched only while the atlas is active. Two workers keep
// chromosome navigation from competing with an assembly-wide request burst.
// An inactive atlas keeps its loaded records and in-flight reads but starts no
// new ones, so leaving and re-entering the genome view does not refetch.
// `priority` names the chromosome to read next (the one the user is on).
export function useAtlasGenes(genome,chromosomes,{publicationScope,ownerKey,isCurrent,enabled=true,active=true,priority}={}){
  const [snapshot,setSnapshot]=useState({genome:null,records:{}});
  const names=chromosomes.map(item=>`${item.name}:${item.size}`).join('\n');
  const owner=useMemo(()=>({}),[genome,names,publicationScope?.ledger,publicationScope?.actorId,publicationScope?.sessionToken,publicationScope===null,ownerKey,isCurrent,enabled]),committed=useRef(null);
  const schedule=useRef({active,priority,pump:null});schedule.current.active=active;schedule.current.priority=priority;
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useEffect(()=>{
    const controller=new AbortController();let stopped=false,running=0;
    const queue=[...chromosomes],records={},sources=new Set();
    const current=()=>{try{return !stopped&&committed.current===owner&&(!isCurrent||isCurrent()===true);}catch{return false;}};
    setSnapshot({genome,names,owner,records:{}});
    if(!enabled||genome==='custom')return()=>controller.abort();
    const publish=(chrom,value)=>{if(current()){records[chrom]=value;setSnapshot({genome,names,owner,records:{...records}});}};
    const run=async chromosome=>{
        running++;publish(chromosome.name,{status:'loading'});
        try{
          let overview;
          if(publicationScope===null)throw Error('Owned atlas gene publication is unavailable.');
          if(publicationScope){const source=await loadOwnedChromosomeOverview({scope:publicationScope,genome,chrom:chromosome.name,size:chromosome.size,isCurrent:current,signal:controller.signal});if(!current()){source.retire();return;}sources.add(source);overview=source.overview;}else{
          const response=await fetch(`api/genome/${encodeURIComponent(genome)}/chromosome-overview?${new URLSearchParams({chrom:chromosome.name})}`,{signal:controller.signal});
          overview=await response.json();
          if(!response.ok)throw new Error(overview.error||'Gene annotation request failed');
          }
          if(overview.genome!==genome||overview.chrom!==chromosome.name||overview.size!==chromosome.size||!Array.isArray(overview.genes))throw new Error('Gene annotation coordinates do not match this chromosome');
          if(!Number.isSafeInteger(overview.size)||overview.size<=0||overview.genes.length>4000||overview.genes.some(gene=>!gene||!Number.isSafeInteger(gene.start)||!Number.isSafeInteger(gene.end)||gene.start<0||gene.end<=gene.start||gene.end>overview.size))throw new Error('Gene annotation contains invalid intervals');
          publish(chromosome.name,{status:'ready',overview});
        }catch(error){
          if(current()){
            const failed={status:'unavailable',error:error.message,retry:()=>{
              if(!current()||records[chromosome.name]!==failed)return;
              publish(chromosome.name,{status:'loading'});queue.unshift(chromosome);pump(true);
            }};
            publish(chromosome.name,failed);
          }
        }finally{running--;pump();}
    };
    const next=()=>{const index=queue.findIndex(item=>item.name===schedule.current.priority);return queue.splice(index<0?0:index,1)[0];};
    // An explicit retry is a user request, so it runs even while inactive.
    const pump=(requested=false)=>{while(current()&&(schedule.current.active||requested)&&running<2&&queue.length){requested=false;void run(next());}};
    schedule.current.pump=pump;
    pump();
    return()=>{stopped=true;controller.abort();if(schedule.current.pump===pump)schedule.current.pump=null;for(const source of sources)source.retire();sources.clear();};
  },[owner]);
  useEffect(()=>{if(active)schedule.current.pump?.();},[active,owner]);
  return snapshot.owner===owner?snapshot.records:{};
}
