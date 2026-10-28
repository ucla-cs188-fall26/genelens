import React,{createContext,useCallback,useContext,useInsertionEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {useThree} from '@react-three/fiber';
import {readOwnedCustomGeneOverview} from './owned-custom-gene-overview.js';
import {observeNavigationLayers} from './navigation-layer-observer.js';
const GeometryContext=createContext(null),roles=new Set(['rod','genes','atlas','density']);
const belongs=(node,scene)=>{for(let current=node;current;current=current.parent)if(current===scene)return true;return false;};
const instances=(node,count,scene)=>!!node?.isInstancedMesh&&node.visible&&node.count===count&&node.instanceMatrix?.version>0&&belongs(node,scene);
export function useWorkingMacroRod(overview){
 const context=useContext(GeometryContext),rod=useRef(null);
 useLayoutEffect(()=>context?.publish('rod',{overview,rod:rod.current}),[context,overview]);return rod;
}
export function useWorkingMacroInstances(overview,role,mesh,border,density,densityCount=0){
 const context=useContext(GeometryContext);
 useLayoutEffect(()=>context?.publish(role,{overview,mesh,border,density,densityCount}),[context,overview,role,mesh,border,density,densityCount]);
}
/** Current native supplied-record source plus actual committed geometry only.
 * Unsupported source families remain ineligible, never inferred complete. */
export default function WorkingMacroLayerTiming({source,readers,measurement,level,state,children}){
 const scene=useThree(value=>value.scene),committed=useRef(null),geometry=useRef(new Map());
 const token=useMemo(()=>({}),[level,source?.overview,source?.scope,source?.planIdentity]);
 useInsertionEffect(()=>{committed.current={token,source,readers,state};geometry.current.clear();return()=>{if(committed.current?.token===token)committed.current=null;geometry.current.clear();};},[token]);
 useLayoutEffect(()=>{const entry={token,source,readers,state};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};},[token,source,readers,state]);
 const publish=useCallback((role,value)=>{const entry=committed.current;if(!roles.has(role)||entry?.token!==token||value.overview!==entry.source?.overview||entry.source?.isCurrent?.()!==true)return;const record={value};geometry.current.set(role,record);return()=>{if(geometry.current.get(role)===record)geometry.current.delete(role);};},[token]);
 const context=useMemo(()=>({publish}),[publish]);
 const sourceIds=useMemo(()=>new Set(source?.overview?.sources?.map(row=>row.id)||[]),[source?.overview]);
 const needsDensity=useMemo(()=>source?.overview?.bins?.some(bin=>bin.geneCount>0)===true,[source?.overview]);
 const configuration=useMemo(()=>Object.freeze([readers?.acquisition?.planIdentity,readers?.automatic?.planIdentity,source?.planIdentity]),[readers?.acquisition?.planIdentity,readers?.automatic?.planIdentity,source?.planIdentity]);
 const annotationPlan=useMemo(()=>{
  const value={known:Array.isArray(state.annotations)&&Array.isArray(state.freeformAnnotations),unsupported:false,highlight:false,freeform:false};
  for(const row of state.annotations||[])if(!row.hidden&&row.status!=='resolved'){if(!row.kind||row.kind==='highlight')value.highlight=true;else value.unsupported=true;}
  value.freeform=(state.freeformAnnotations||[]).some(row=>!row.hidden&&row.status!=='resolved');return value;
 },[state.annotations,state.freeformAnnotations]);
 useLayoutEffect(()=>{
  if(!measurement||!readers||!['genome','chromosome'].includes(level))return;
  const observer=observeNavigationLayers({scene,measurement,read:()=>{
   const entry=committed.current;if(entry?.token!==token||entry.source!==source||source?.isCurrent?.()!==true)return null;
   const receipt=readOwnedCustomGeneOverview(source.overview,source.scope);if(!receipt||source.overview.genome!==state.genome||source.overview.chrom!==state.chrom||source.overview.coordinateOrigin!==state.start||source.overview.size!==state.sequence.length)return null;
   const current=()=>committed.current===entry&&readers.isCurrent()&&source.isCurrent()&&receipt.isCurrent();
   const acquisition=readers.acquisition.read(),automatic=readers.automatic.read(),ink=annotationPlan.freeform?readers.viewportInk?.read():null;
   const mapped=acquisition?.known===true&&acquisition.layers.every(row=>sourceIds.has(row.id)),empty=acquisition?.empty===true&&receipt.sourceCompleteness.enabledGeneTracks===0;
   const sourceReady=receipt.sourceCompleteness.complete===true||empty;
   const overview=source.overview,get=role=>{const item=geometry.current.get(role)?.value;return item?.overview===overview?item:null;},rod=get('rod')?.rod;
   let ready=sourceReady&&mapped&&automatic?.empty===true&&!!rod?.isMesh&&rod.visible&&belongs(rod,scene);
   const genes=get(level==='genome'?'atlas':'genes');
   if(overview.genes.length)ready=ready&&!!genes&&instances(genes.mesh.current,overview.genes.length,scene)&&(!overview.regionColors?.length||instances(genes.border?.current,overview.genes.length,scene));
   if(level==='genome'&&genes?.densityCount)ready=ready&&instances(genes.density?.current,genes.densityCount,scene);
   const density=get('density');if(level==='chromosome'&&needsDensity)ready=ready&&!!density&&instances(density.mesh.current,density.densityCount,scene);
   const complete=annotationPlan.known&&!annotationPlan.unsupported&&(!annotationPlan.freeform||ink?.complete===true),layers=[];if(annotationPlan.unsupported)layers.push({status:'pending'});if(annotationPlan.highlight)layers.push({status:complete?'ready':'pending'});if(annotationPlan.freeform)layers.push({status:ink?.complete?'ready':'pending'});
   return {...readers,configuration,representation:{isCurrent:()=>current()&&(!annotationPlan.freeform||readers.viewportInk?.isCurrent()===true),ready:!!ready},annotations:{known:annotationPlan.known,complete,empty:!layers.length,layers}};
  }});return()=>observer.dispose();
 },[measurement,readers,source,level,token,scene,sourceIds,annotationPlan,configuration,needsDensity]);
 return React.createElement(GeometryContext.Provider,{value:context},children);
}
