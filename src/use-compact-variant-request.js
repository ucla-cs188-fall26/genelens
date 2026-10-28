import {useEffect,useState,useMemo} from 'react';
import {prepareVariantRequest} from '../shared/variant-consequences.js';
import {vcfSourceWork} from './vcf-source-worker.js';
export function useCompactVariantRequest(tracks,overlays,state,sample,owner){
 const active=tracks.filter(track=>track.enabled!==false&&track.visible!==false&&overlays[track.id]!==false&&overlays[track.kind]!==false);
 const compact=active.some(track=>track.vcfDataset);
 const key=JSON.stringify([owner,sample,state.genome,state.chrom,state.start,state.reference.length,active.map(track=>[track.id,track.sourceVersion,track.vcfDataset?.sourceSha256,track.vcfDataset?.context,track.vcfDataset?.parserVersion])]);
 const [completed,setCompleted]=useState(null);
 // Parent readiness registration publishes on reader identity changes. Keep an
 // unchanged unavailable/loading scope stable instead of manufacturing a new
 // analysis input on every parent publication. This never certifies absence.
 const placeholder=useMemo(()=>{
  if(!compact)return null;
  const prepared=prepareVariantRequest(state,[],sample);
  return sample?{...prepared,reason:'Whole-chromosome compact VCF phase membership is loading; absence is not established.'}:prepared;
 },[compact,key,state.reference,sample,owner]);
 useEffect(()=>{
  if(!compact||!sample)return;let cancelled=false;const controller=new AbortController();
  const snapshot={genome:state.genome,chrom:state.chrom,start:state.start,reference:state.reference};
  vcfSourceWork('variant-request',{input:{tracks:active,overlays:{},state:snapshot,sample}},{signal:controller.signal}).then(result=>{if(!cancelled)setCompleted({key,reference:snapshot.reference,result});}).catch(error=>{if(!cancelled)setCompleted({key,reference:snapshot.reference,result:{...prepareVariantRequest(snapshot,[],sample),reason:error.message}});});
  return()=>{cancelled=true;controller.abort();};
 },[key,compact,state.reference]);
 if(!compact)return null;
 if(!sample)return placeholder;
 return completed?.key===key&&completed.reference===state.reference?completed.result:placeholder;
}
