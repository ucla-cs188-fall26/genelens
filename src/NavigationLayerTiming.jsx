import {useLayoutEffect,useRef,useContext,useMemo} from 'react';
import {SceneAnnotationTimingContext} from './scene-annotation-timing-context.js';
import {useThree} from '@react-three/fiber';
import {observeNavigationLayers} from './navigation-layer-observer.js';
function readCommitted(entry,readers,isCommitted,annotationTiming){
 if(!entry||entry.readers!==readers)return null;
 const current=()=>isCommitted()&&readers.isCurrent()&&entry.evidence.isCurrent()
   &&(!entry.genes||entry.genes.isCurrent())
   &&(entry.transcriptCount===0||entry.transcripts?.isCurrent?.()===true)
   &&(!locus||annotationTiming?.reader.isCurrent()===true)
   &&(!membership.freeform||readers.viewportInk?.isCurrent?.()===true);
 const membership=entry.annotationMembership,annotationsKnown=membership.known,annotationLayers=[];
 const locus=membership.locus,locusPlan=locus?annotationTiming?.reader.read():null;
 if(membership.highlight)annotationLayers.push({status:'ready'});
 if(locus)annotationLayers.push({status:locusPlan?.complete?'ready':'pending'});
 if(membership.unknown)annotationLayers.push({status:'pending'});
 const inkPlan=membership.freeform?readers.viewportInk?.read():null;
 if(membership.freeform)annotationLayers.push({status:inkPlan?.complete?'ready':'pending'});
 return {...readers,configuration:entry.configuration,
  representation:{isCurrent:current,ready:entry.evidence.status==='ready'
   &&(!entry.genes||entry.genes.status==='ready')
   &&(entry.transcriptCount===0||entry.transcripts?.status==='ready')},
  annotations:{known:annotationsKnown,complete:annotationsKnown&&annotationLayers.every(layer=>layer.status==='ready'),
   empty:annotationsKnown&&!annotationLayers.length,layers:annotationLayers}};
}
export default function NavigationLayerTiming({measurement,readers,evidence,transcripts,transcriptCount,genes,state}){
 const scene=useThree(value=>value.scene),committed=useRef(null),annotationTiming=useContext(SceneAnnotationTimingContext);
 const annotationPlanIdentity=useMemo(()=>({}),[state.annotations,state.freeformAnnotations]);
 const annotationMembership=useMemo(()=>{
  const value={known:Array.isArray(state.annotations)&&Array.isArray(state.freeformAnnotations),highlight:false,locus:false,unknown:false,freeform:false};
  for(const row of state.annotations||[])if(!row.hidden&&row.status!=='resolved'){if(!row.kind||row.kind==='highlight')value.highlight=true;else if(['pin','text','locus-sketch'].includes(row.kind))value.locus=true;else value.unknown=true;}
  value.freeform=(state.freeformAnnotations||[]).some(row=>!row.hidden&&row.status!=='resolved');return value;
 },[state.annotations,state.freeformAnnotations]);
 useLayoutEffect(()=>{
  const entry={readers,evidence,transcripts,transcriptCount,genes,state,annotationMembership,configuration:Object.freeze([readers?.acquisition?.planIdentity,readers?.automatic?.planIdentity,annotationTiming?.reader.planIdentity??annotationPlanIdentity])};committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;};
 },[readers,evidence,transcripts,transcriptCount,genes,state,annotationMembership,annotationTiming,annotationPlanIdentity]);
 useLayoutEffect(()=>{
  if(!measurement||!readers)return;
  const observer=observeNavigationLayers({scene,measurement,read:()=>{
   const entry=committed.current;return readCommitted(entry,readers,()=>committed.current===entry,annotationTiming);
  }});
  return()=>observer.dispose();
 },[scene,measurement,readers,annotationTiming]);
 return null;
}
