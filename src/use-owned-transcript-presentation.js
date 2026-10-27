import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';

const empty=Object.freeze([]),noModel=()=>null,unavailable=()=>false;
/** UI demand owner over the real funded canonical source operation. Displayed
 * sections can publish before complete counts without inventing absent parts. */
export function useOwnedTranscriptPresentation({canonical,selected,geneView=false,enabled=true}){
 const intent=useMemo(()=>Object.freeze({canonical,selected,geneView,enabled}),[canonical,selected,geneView,enabled]);
 const committed=useRef(null),[result,setResult]=useState(null);
 useInsertionEffect(()=>{committed.current=intent;return()=>{if(committed.current===intent)committed.current=null;};},[intent]);
 useLayoutEffect(()=>{
  if(!enabled||canonical?.status!=='ready')return;
  const controller=new AbortController();let owned;
  const current=()=>committed.current===intent&&!controller.signal.aborted&&canonical.isCurrent();
  const publish=value=>{if(current())setResult({intent,value});};
  canonical.preparePresentation({selected,geneView,signal:controller.signal,onProgress:publish}).then(value=>{if(!current()){value.release();return;}owned=value;publish(value);},error=>{if(current())setResult({intent,error});});
  return()=>{controller.abort();owned?.release();};
 },[intent]);
 const actual=result?.intent===intent?result:null;
 if(actual?.value)return actual.value;
 const status=!enabled||canonical?.status==='unavailable'||actual?.error?'unavailable':'pending';
 return {status,counts:null,models:canonical?.models??empty,sourceModels:canonical?.sourceModels??empty,displayed:empty,sectionFor:model=>({model,status,parts:empty,geometryParts:empty,visibleExons:null}),fullPartsFor:model=>({model,status,parts:empty}),currentModel:noModel,currentPart:noModel,isCurrent:unavailable,membership:null};
}
