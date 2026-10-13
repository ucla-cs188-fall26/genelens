import {useEffect,useState} from 'react';

// Atlas evidence is fetched only while the atlas is mounted. Two workers keep
// chromosome navigation from competing with an assembly-wide request burst.
export function useAtlasGenes(genome,chromosomes){
  const [snapshot,setSnapshot]=useState({genome:null,records:{}});
  const names=chromosomes.map(item=>`${item.name}:${item.size}`).join('\n');
  useEffect(()=>{
    const controller=new AbortController();let stopped=false,next=0;
    setSnapshot({genome,names,records:{}});
    if(genome==='custom')return()=>controller.abort();
    const publish=(chrom,value)=>{if(!stopped)setSnapshot(previous=>({genome,names,records:{...previous.records,[chrom]:value}}));};
    const run=async()=>{
      while(!stopped&&next<chromosomes.length){
        const chromosome=chromosomes[next++];publish(chromosome.name,{status:'loading'});
        try{
          const response=await fetch(`/api/genome/${encodeURIComponent(genome)}/chromosome-overview?${new URLSearchParams({chrom:chromosome.name})}`,{signal:controller.signal});
          const overview=await response.json();
          if(!response.ok)throw new Error(overview.error||'Gene annotation request failed');
          if(overview.genome!==genome||overview.chrom!==chromosome.name||overview.size!==chromosome.size||!Array.isArray(overview.genes))throw new Error('Gene annotation coordinates do not match this chromosome');
          if(!Number.isSafeInteger(overview.size)||overview.size<=0||overview.genes.length>4000||overview.genes.some(gene=>!gene||!Number.isSafeInteger(gene.start)||!Number.isSafeInteger(gene.end)||gene.start<0||gene.end<=gene.start||gene.end>overview.size))throw new Error('Gene annotation contains invalid intervals');
          publish(chromosome.name,{status:'ready',overview});
        }catch(error){if(!stopped)publish(chromosome.name,{status:'unavailable',error:error.message});}
      }
    };
    void run();void run();
    return()=>{stopped=true;controller.abort();};
  },[genome,names]);
  return snapshot.genome===genome&&snapshot.names===names?snapshot.records:{};
}
