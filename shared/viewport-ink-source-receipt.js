import {advanceOriginalRecordsSourceReceipt} from './original-records-source-receipt.js';

const neutral=new Set(['view','selection','track','removeTrack','overlay','annotation','updateAnnotation','removeAnnotation','restoreAnnotation','bookmark','removeBookmark','conflictResolution','rename','analysis','training','generation','research']);
// Only event-backed neutral snapshots may replace the ink array without retiring
// its incarnation. A replacement without a new canonical event is unknown.
export function advanceViewportInkSourceReceipt(previous,work,historyIndex=null){
 const source=advanceOriginalRecordsSourceReceipt(previous?.source,work,historyIndex);
 if(!source)return null;
 const records=work.state.freeformAnnotations;
 if(!Array.isArray(records)||records.length>200)return null;
 let epoch=previous?.epoch??{};
 if(previous){
  const appended=work.events.slice(previous.source.revision,source.revision);
  if(source.sequenceEpoch!==previous.source.sequenceEpoch||appended.some(event=>!neutral.has(event.type))||(!appended.length&&records!==previous.records))epoch={};
 }
 return {source,records,epoch};
}
