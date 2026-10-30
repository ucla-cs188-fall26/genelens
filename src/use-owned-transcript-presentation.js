import {useThree} from '@react-three/fiber';
import {setCanonicalSpanScope,sameCanonicalSpanMembers,takeCanonicalSpanCapsule,canonicalSpanMatchesSource,canonicalSpanRecords,acknowledgeCanonicalSpanCommit,acknowledgeCanonicalSpanRelease,closeCanonicalSpanPresenter,acknowledgeCanonicalSpanUnmount} from './owned-canonical-transcript-presentation.js';
import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';

const empty=Object.freeze([]),noModel=()=>null,unavailable=()=>false;
/** UI demand owner over the real funded canonical source operation. Displayed
 * sections can publish before complete counts without inventing absent parts. */
export function useOwnedTranscriptPresentation({canonical,selected,geneView=false,enabled=true}){
 const intent=useMemo(()=>Object.freeze({canonical,selected,geneView,enabled}),[canonical,selected,geneView,enabled]);
 const committed=useRef(null),span=useRef(null),presenter=useRef(null),[result,setResult]=useState(null);
 const spanScope=useMemo(()=>Object.freeze({}),[canonical?.catalogue,selected,geneView,enabled]);
 useInsertionEffect(()=>{setCanonicalSpanScope(presenter.current,spanScope);},[spanScope]);
 useLayoutEffect(()=>{if(span.current&&!canonicalSpanMatchesSource(span.current.value,canonical?.catalogue))span.current.release();},[spanScope]);
 useLayoutEffect(()=>()=>{const prior=span.current;span.current=null;prior?.release();closeCanonicalSpanPresenter(presenter.current);},[]);
 useInsertionEffect(()=>{committed.current=intent;return()=>{if(committed.current===intent)committed.current=null;};},[intent]);
 useLayoutEffect(()=>{
  if(!enabled||canonical?.status!=='ready')return;
  const controller=new AbortController();let owned;
  const current=()=>committed.current===intent&&!controller.signal.aborted&&canonical.isCurrent();
  const publish=value=>{if(!current())return;
   if(value.spanCapsule&&!sameCanonicalSpanMembers(span.current?.value,value.spanCapsule)){
    const owned=takeCanonicalSpanCapsule(value.spanCapsule,presenter.current,spanScope);
    if(owned){const prior=span.current;span.current=owned;presenter.current=owned.presenter;prior?.release();}
   }
   const active=span.current&&canonicalSpanMatchesSource(span.current.value,canonical.catalogue)?span.current.value:undefined;
   setResult({intent,value:Object.freeze({...value,spanCapsule:active,spanCleanup:span.current?.value,spanPresenter:presenter.current})});
  };
  canonical.preparePresentation({selected,geneView,signal:controller.signal,onProgress:publish}).then(value=>{if(!current()){value.release();return;}owned=value;publish(value);},error=>{if(current())setResult({intent,error});});
  return()=>{controller.abort();owned?.release();};
 },[intent]);
 const actual=result?.intent===intent?result:null;
 if(actual?.value)return actual.value;
 const active=span.current&&geneView&&enabled&&canonicalSpanMatchesSource(span.current.value,canonical?.catalogue)?span.current.value:undefined;
 const status=!enabled||canonical?.status==='unavailable'||actual?.error?'unavailable':'pending';
 return {spanCapsule:active,spanCleanup:span.current?.value,spanPresenter:presenter.current,status,counts:null,models:canonical?.models??empty,sourceModels:canonical?.sourceModels??empty,displayed:empty,sectionFor:model=>({model,status,parts:empty,geometryParts:empty,visibleExons:null}),fullPartsFor:model=>({model,status,parts:empty}),currentModel:noModel,currentPart:noModel,isCurrent:unavailable,membership:null};
}

/** Actual Canvas commit/cleanup for source-span aliases. Receipts contain only
 * opaque constructor tokens; permission loss alone never acknowledges cleanup. */
export function useCanonicalTranscriptSpanScene(preparation){
 const root=useThree(state=>state.get),token=preparation?.spanCleanup??preparation?.spanCapsule,presenter=preparation?.spanPresenter,committedPresenter=useRef(null);
 const spans=preparation?.spanCapsule?canonicalSpanRecords(preparation.spanCapsule,root):undefined;
 useLayoutEffect(()=>{committedPresenter.current=presenter;acknowledgeCanonicalSpanCommit(token,root,spans===null||spans===undefined);return()=>acknowledgeCanonicalSpanRelease(token,root);},[token,root,presenter,spans!==null&&spans!==undefined]);
 useLayoutEffect(()=>()=>acknowledgeCanonicalSpanUnmount(committedPresenter.current,root),[root]);
 return spans;
}
