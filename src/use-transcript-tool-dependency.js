import {useEffect,useInsertionEffect,useMemo,useRef} from 'react';
import {recordTranscriptDependencyInputs} from '../shared/transcript-dependency-diagnostic.js';
import {readSelectionIntent} from '../shared/selection-intent.js';
import {EVIDENCE_DEPENDENCY_SOURCE,selectedEvidenceSourceMatches} from '../shared/evidence-selected-source.js';
import {workspaceFieldReceiptCurrent} from './use-workspace-field.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

// Selected scheduling lifetime only. A denied capability retains ordinary remote
// actor/source identity so all-model completion remains independently owned.
export function useTranscriptToolDependency({referenceOwner,remoteCurrent,workspaceId,actorId,preferredReceipt,selectionIntent,selected,candidate}){
 const committed=useRef(null),freshCapture=selectionIntent?.capture?.();
 const capture=useMemo(()=>freshCapture,[freshCapture?.owner,freshCapture?.generation]);
 const track=candidate?.track,model=candidate?.model,sourceKey=candidate?.sourceKey,modelKey=candidate?.modelKey,brand=track?.[EVIDENCE_DEPENDENCY_SOURCE],features=track?.features;
 const owner=useMemo(()=>Object.freeze({}),[referenceOwner,remoteCurrent,workspaceId,actorId,preferredReceipt,capture,selected,model,sourceKey,modelKey,brand,features]);
 useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 useEffect(()=>{recordTranscriptDependencyInputs(globalThis.window,{owner,referenceOwner,remoteCurrent,workspaceId,actorId,preferredReceipt,capture,selected,model,sourceKey,modelKey,brand,features});},[owner]);
 return useMemo(()=>{
  if(!referenceOwner)return null;
  const plain=()=>committed.current===owner&&referenceOwner.actorId===actorId&&workspaceFieldReceiptCurrent(preferredReceipt)&&readSelectionIntent(capture);
  const source=()=>!!candidate&&automaticGateCurrent(track[AUTOMATIC_PRESENTATION_GATE])&&automaticGateCurrent(model?.[AUTOMATIC_PRESENTATION_GATE])&&selectedEvidenceSourceMatches(track,{actorId,workspaceId,sourceKey});
  const isCurrent=()=>{try{return plain()&&source()&&typeof remoteCurrent==='function'&&remoteCurrent()===true&&source()&&plain();}catch{return false;}};
  return Object.freeze({actorId:referenceOwner.actorId,source:referenceOwner.source,token:owner,isCurrent});
 },[owner]);
}
