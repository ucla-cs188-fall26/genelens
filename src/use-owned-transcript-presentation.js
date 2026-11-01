import {setCanonicalSpanScope,sameCanonicalSpanMembers,takeCanonicalSpanCapsule,canonicalSpanMatchesSource,closeCanonicalSpanPresenter,canonicalSpanStructuralGeometry,setCanonicalSpanVisualContext,canonicalSpanStructuralComplete} from './owned-canonical-transcript-presentation.js';
import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';

const empty=Object.freeze([]),noModel=()=>null,unavailable=()=>false;
/** UI demand owner over the real funded canonical source operation. Displayed
 * sections can publish before complete counts without inventing absent parts. */
export function useOwnedTranscriptPresentation({canonical,selected,geneView=false,enabled=true}){
 const intent=useMemo(()=>Object.freeze({canonical,selected,geneView,enabled}),[canonical,selected,geneView,enabled]);
 const committed=useRef(null),span=useRef(null),presenter=useRef(null),[result,setResult]=useState(null);
 const spanScope=useMemo(()=>Object.freeze({}),[canonical?.visualContext?null:canonical?.catalogue,selected,geneView,enabled]);
 useInsertionEffect(()=>{setCanonicalSpanScope(presenter.current,spanScope);},[spanScope]);
 useInsertionEffect(()=>{setCanonicalSpanVisualContext(presenter.current,canonical?.visualContext);},[canonical?.visualContext]);
 useLayoutEffect(()=>{if(span.current&&!canonicalSpanMatchesSource(span.current.value,canonical?.catalogue))span.current.release();},[spanScope,canonical?.visualContext]);
 useLayoutEffect(()=>()=>{const prior=span.current;span.current=null;prior?.release();closeCanonicalSpanPresenter(presenter.current);},[]);
 useInsertionEffect(()=>{committed.current=intent;return()=>{if(committed.current===intent)committed.current=null;};},[intent]);
 useLayoutEffect(()=>{
  if(!enabled||canonical?.status!=='ready')return;
  const controller=new AbortController();let owned;
  const current=()=>committed.current===intent&&!controller.signal.aborted&&canonical.isCurrent();
  const publish=value=>{if(!current())return;
   if(value.spanCapsule&&(!span.current||!canonicalSpanMatchesSource(span.current.value,canonical.catalogue)||canonicalSpanStructuralComplete(value.spanCapsule))&&!sameCanonicalSpanMembers(span.current?.value,value.spanCapsule)){
    const owned=takeCanonicalSpanCapsule(value.spanCapsule,presenter.current,spanScope);
    if(owned){const prior=span.current;span.current=owned;presenter.current=owned.presenter;setCanonicalSpanVisualContext(presenter.current,canonical.visualContext);prior?.release();}
   }
   const active=span.current&&canonicalSpanMatchesSource(span.current.value,canonical.catalogue)?span.current.value:undefined;
   setResult({intent,value:Object.freeze({...value,visualStatus:active&&active!==value.spanCapsule?'observed-updating':null,spanCapsule:active,spanCleanup:span.current?.value,spanPresenter:presenter.current,structuralPartsFor:model=>canonicalSpanStructuralGeometry(active,model)})});
  };
  canonical.preparePresentation({selected,geneView,signal:controller.signal,onProgress:publish}).then(value=>{if(!current()){value.release();return;}owned=value;publish(value);},error=>{if(current())setResult({intent,error});});
  return()=>{controller.abort();owned?.release();};
 },[intent]);
 const actual=result?.intent===intent?result:null;
 if(actual?.value)return actual.value;
 const active=span.current&&enabled&&canonicalSpanMatchesSource(span.current.value,canonical?.catalogue)?span.current.value:undefined;
 const status=!enabled||canonical?.status==='unavailable'||actual?.error?'unavailable':'pending';
 return {visualStatus:active?'observed-updating':null,structuralPartsFor:model=>canonicalSpanStructuralGeometry(active,model),spanCapsule:active,spanCleanup:span.current?.value,spanPresenter:presenter.current,status,counts:null,models:canonical?.models??empty,sourceModels:canonical?.sourceModels??empty,displayed:empty,sectionFor:model=>({model,status,parts:empty,geometryParts:empty,visibleExons:null}),fullPartsFor:model=>({model,status,parts:empty}),currentModel:noModel,currentPart:noModel,isCurrent:unavailable,membership:null};
}

