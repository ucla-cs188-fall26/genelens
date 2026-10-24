import {useEffect,useInsertionEffect,useMemo,useRef} from 'react';

// Optional demand only: visible publication and scientific coverage stay owned
// by the viewport/store. No speculative result is ever published to the scene.
export function useReferencePrefetch({governed,resources,config,scope,storeOwner,sourceKey,chrom,tilePlan,chromosomes,eligible,intent,isCurrent}){
 const previous=useRef(null),active=useRef(null),committed=useRef(null);
 const channel=config?.foregroundDemand,enabled=config?.enabled===true,blocked=config?.blocked??null;
 const token=useMemo(()=>({}),[scope,sourceKey,chrom,tilePlan?.key,eligible,enabled,blocked,channel,intent]);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useEffect(()=>{
  const before=previous.current,owner=storeOwner.current;
  const valid=governed&&resources&&enabled&&!blocked&&eligible&&tilePlan&&owner?.scope===scope&&typeof channel?.getSnapshot==='function'&&typeof channel?.subscribe==='function';
  const now=valid?{scope,sourceKey,chrom,start:tilePlan.start,end:tilePlan.end}:null;previous.current=now;
  if(!now)return;
  const width=now.end-now.start,direction=before&&before.scope===scope&&before.sourceKey===sourceKey&&before.chrom===chrom&&before.end-before.start===width&&Math.abs(now.start-before.start)<=width?Math.sign(now.start-before.start):0;
  const extent=chromosomes.find(record=>record.name===chrom)?.size;
  if(!direction||!Number.isSafeInteger(extent)||extent<=0)return;
  const length=Math.min(width,100000),start=direction>0?now.end:Math.max(0,now.start-length),end=direction>0?Math.min(extent,now.end+length):now.start;
  if(end<=start)return;
  const controller=new AbortController();let dead=false,consumed=false,visibleReady=false,timer=null,lease=null;
  const current=()=>!dead&&!consumed&&committed.current===token&&storeOwner.current===owner&&(!isCurrent||isCurrent())&&(!intent||intent.isCurrent());
  const retire=()=>{consumed=true;if(timer!==null){clearTimeout(timer);timer=null;}controller.abort();lease?.release();};
  const pressured=()=>{try{return channel.getSnapshot().blocked!==false;}catch{return true;}};
  const arm=()=>{
   if(!current()||!visibleReady||pressured()||timer!==null||lease)return;
   timer=setTimeout(()=>{
    timer=null;if(!current()||pressured()){retire();return;}
    try{
     lease=owner.store.acquire({source:JSON.parse(sourceKey),chrom,start,end,consumerId:'viewport-prefetch',generation:{},purpose:'prefetch',signal:controller.signal,onUpdate:value=>{const resource=value.resourceState;if(resource?.status==='refused'||resource?.status==='waiting'&&resource.waitingFor!=='confirmation')retire();}});
     if(consumed){lease.release();return;}
     lease.ready.then(()=>retire(),()=>retire());
    }catch{retire();}
   },80);
  };
  const control={ready(coverage){
   if(!current()||coverage.status!=='ready'||coverage.start!==now.start||coverage.end!==now.end)return;
   // Remember readiness only, not another scientific payload/snapshot owner.
   visibleReady=true;arm();
  }};
  active.current=control;
  const unsubscribe=channel.subscribe(()=>{if(pressured()){if(timer!==null||lease)retire();}else arm();});
  return()=>{dead=true;retire();unsubscribe();if(active.current===control)active.current=null;};
 },[token]);
 return coverage=>active.current?.ready(coverage);
}
