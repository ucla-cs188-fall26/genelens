import React,{useMemo} from 'react';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {currentTranscriptModel,transcriptContextParts} from '../shared/transcript-context.js';
import {transcriptDisplayLabel} from '../shared/transcript-display.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';

export default function TranscriptPartInspection({selected,models=[],scope,canInspect,onSelect,preparation}){
 const model=preparation===undefined?currentTranscriptModel(models,selected):preparation?.currentModel?.(selected),legacyParts=useMemo(()=>preparation===undefined&&model?transcriptContextParts(model):[],[model,preparation]);
 const prepared=preparation?.fullPartsFor?.(model),ready=preparation===undefined||prepared?.status==='ready',parts=preparation===undefined?legacyParts:ready?prepared.parts:[],status=prepared?.status??preparation?.status??'pending';
 const authority=useTranscriptAuthority({models,scope,canInspect,onSelect,preparation});
 if(!model)return null;
 return <details className="transcript-part-inspection" open><summary>Original transcript parts ({ready?parts.length:status})</summary><p>{transcriptDisplayLabel(model)} · {model.strand||'.'} strand</p><p>Original loaded model parts, not new predictions. Geometry is bounded separately; ordinary inspection does not frame the view. Hold Ctrl while choosing a part to frame its verified source.</p>{ready?<OverflowChoice records={parts} label={`original parts of ${transcriptDisplayLabel(model)} (${parts.length})`} onSelect={authority.part}/>:<p role="status">Original transcript parts: {status}. Missing counts do not establish absent annotation.</p>}</details>;
}
