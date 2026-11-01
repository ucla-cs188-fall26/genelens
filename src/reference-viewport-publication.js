import {startTransition} from 'react';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {prepareReferenceViewportRepublisher} from './reference-republication-control.js';
import {prepareReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import {scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {isReferenceStreamPublication,abandonReferenceStreamPublication} from './reference-stream-presentation-receiver.js';

// Effect-owned presentation lifecycle. Acquiring/caching DNA and releasing its
// viewport lease remain the acquisition owner's responsibility. No DTO adoption.
export function createReferenceViewportPublication({publicationCommitted,ownedStream,governed,evidenceContextOwner,owns:readCurrent,visibleReady,intent,region,setStream,prepareStreamPresentation,publishStreamReceipt,setLoadingTiles,fail,producerIdentity,producerContext,setPresentationEpoch,storeOwner,setStoreEpoch,publishedProducer,releaseViewportLease,settleDemand,demandAttempt,demandProducer}){
  let active=true;
  const owns=()=>active&&readCurrent();
    let presentationGeneration=0,presentationController=null,typedReadyOwnsLoading=false;
    const publish=coverage=>{if(owns()){
      if(coverage.status==='ready')recordDiagnosticTrigger(globalThis.window,'reference-native-coverage-ready');
      visibleReady(coverage);typedReadyOwnsLoading=false;const serial=++presentationGeneration;presentationController?.abort();presentationController=null;
      let value=intent?scopeReferenceSequenceCoverage(coverage,intent.isCurrent):coverage;
      if(ownedStream&&governed&&evidenceContextOwner==='source-intent'&&coverage.status==='ready'){
        // This publication (or its current failure) settles loading. The
        // acquisition finally must not enqueue an urgent old-receipt render.
        typedReadyOwnsLoading=true;
        const ownController=new AbortController();presentationController=ownController;
        // The constructor captures physical source synchronously BEFORE either
        // its own metadata wait or the receiver-control/callback wait.
        const pending=prepareReferenceStreamPresentation(value,{signal:ownController.signal});
        value=null;coverage=null; // constructor owns the physical source before retained callbacks exist
        void(async()=>{let root,cell,producer,acceptedProducer;
          try{root=await pending;if(!owns()||serial!==presentationGeneration||ownController.signal.aborted)return;
            recordDiagnosticTrigger(globalThis.window,'reference-root-prepared');
            const idle=()=>{
              if(publishedProducer.current!==acceptedProducer)return;
              presentationGeneration++;presentationController?.abort();
              releaseViewportLease();
            };
            producer=await prepareReferenceViewportRepublisher(root,{identity:producerIdentity,contextRef:producerContext,dispatch:setPresentationEpoch,storeRef:storeOwner,rebuildStore:setStoreEpoch,onIdle:idle,signal:ownController.signal});
            if(!owns()||serial!==presentationGeneration||ownController.signal.aborted)return;
            cell=await prepareStreamPresentation(root,{signal:ownController.signal});
            if(!isReferenceStreamPublication(cell,root))throw Error('Reference presentation was not accepted.');
            if(!owns()||serial!==presentationGeneration||ownController.signal.aborted){abandonReferenceStreamPublication(cell,root);return;}
            const previousProducer=publishedProducer.current;
            acceptedProducer=producer;publishedProducer.current=producer;previousProducer?.retire();producer=null;
            const acceptedRoot=root,acceptedCell=cell;
            startTransition(()=>{if(owns()&&serial===presentationGeneration&&!ownController.signal.aborted){recordDiagnosticTrigger(globalThis.window,'reference-receipt-enqueue');publishStreamReceipt(acceptedCell,{onCommitted:publicationCommitted});setLoadingTiles(false);}else abandonReferenceStreamPublication(acceptedCell,acceptedRoot);});
            root=null;
          }catch(error){if(root&&cell)abandonReferenceStreamPublication(cell,root);if(owns()&&serial===presentationGeneration&&!ownController.signal.aborted){setLoadingTiles(false);if(error?.name!=='AbortError')fail(error.message);}}
          finally{producer?.retire();root?.abandon();if(presentationController===ownController)settleDemand();}
        })();return;
      }
      if(ownedStream&&demandAttempt&&publishedProducer.current===demandProducer&&demandProducer.isCurrent())return;
      if(ownedStream)publishStreamReceipt(null,{pendingCoverage:value});
      startTransition(()=>{if(owns())setStream(region(value));});
    }};
  return Object.freeze({publish,ownsLoading:()=>active&&typedReadyOwnsLoading,acquisitionFailed(){typedReadyOwnsLoading=false;},retire(){
    if(!active)return;active=false;presentationGeneration++;presentationController?.abort();
  }});
}
