import {useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';

// Only bounded presentation counts cross the Canvas/App boundary, never saved
// annotations or their targets. The App supplies a fixed primitive owner tuple.
export function useAnnotationDensityReport(dependencies){
 const owner=useMemo(()=>({}),dependencies),committed=useRef(null),[record,setRecord]=useState(null);
 useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 const publish=useCallback(report=>{
  if(committed.current!==owner)return;
  if(report!==null&&(!report||typeof report!=='object'||Array.isArray(report)))return;
  if(report!==null){const {eligible,markers,labels,collapsed}=report;if(report.external!==true||![eligible,markers,labels,collapsed].every(value=>Number.isSafeInteger(value)&&value>=0)||markers>50||markers>eligible||labels>markers||collapsed!==eligible-labels)return;}
  setRecord(previous=>{
   if(report===null)return previous?.owner===owner?null:previous;
   const next={owner,eligible:report.eligible,markers:report.markers,labels:report.labels,collapsed:report.collapsed,reason:'No clear space for the annotation list in the 3D viewport.'};
   return previous?.owner===owner&&['eligible','markers','labels','collapsed','reason'].every(key=>previous[key]===next[key])?previous:next;
  });
 },[owner]);
 return {publish,report:record?.owner===owner?record:null};
}
