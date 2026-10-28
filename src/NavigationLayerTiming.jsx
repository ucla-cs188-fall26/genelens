import {useLayoutEffect,useRef} from 'react';
import {useThree} from '@react-three/fiber';
import {observeNavigationLayers} from './navigation-layer-observer.js';
function readCommitted(entry,readers,isCommitted){
 if(!entry||entry.readers!==readers)return null;
 const current=()=>isCommitted()&&readers.isCurrent()&&entry.evidence.isCurrent()
   &&(!entry.genes||entry.genes.isCurrent())
   &&(entry.transcriptCount===0||entry.transcripts?.isCurrent?.()===true);
 const annotationsKnown=Array.isArray(entry.state.annotations)&&Array.isArray(entry.state.freeformAnnotations),annotationLayers=[];
 // A nonempty caption/freeform layer requires its own preparation receipt.
 // Merely possessing its records cannot certify successful presentation.
 if(entry.state.annotations?.some(row=>!row.hidden&&row.status!=='resolved'))annotationLayers.push({status:'pending'});
 if(entry.state.freeformAnnotations?.some(row=>!row.hidden&&row.status!=='resolved'))annotationLayers.push({status:'pending'});
 return {...readers,
  representation:{isCurrent:current,ready:entry.evidence.status==='ready'
   &&(!entry.genes||entry.genes.status==='ready')
   &&(entry.transcriptCount===0||entry.transcripts?.status==='ready')},
  annotations:{known:annotationsKnown,complete:annotationsKnown&&annotationLayers.length===0,
   empty:annotationsKnown&&!annotationLayers.length,layers:annotationLayers}};
}
export default function NavigationLayerTiming({measurement,readers,evidence,transcripts,transcriptCount,genes,state}){
 const scene=useThree(value=>value.scene),committed=useRef(null);
 useLayoutEffect(()=>{
  const entry={readers,evidence,transcripts,transcriptCount,genes,state};committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;};
 },[readers,evidence,transcripts,transcriptCount,genes,state]);
 useLayoutEffect(()=>{
  if(!measurement||!readers)return;
  const observer=observeNavigationLayers({scene,measurement,read:()=>{
   const entry=committed.current;return readCommitted(entry,readers,()=>committed.current===entry);
  }});
  return()=>observer.dispose();
 },[scene,measurement,readers]);
 return null;
}
