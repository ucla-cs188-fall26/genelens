import React,{useMemo} from 'react';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {currentTranscriptModel,transcriptContextParts} from '../shared/transcript-context.js';
import {transcriptDisplayLabel} from '../shared/transcript-display.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';

export default function TranscriptPartInspection({selected,models=[],scope,canInspect,onSelect}){
 const model=currentTranscriptModel(models,selected),parts=useMemo(()=>model?transcriptContextParts(model):[],[model]);
 const authority=useTranscriptAuthority({models,scope,canInspect,onSelect});
 if(!model)return null;
 return <details className="transcript-part-inspection" open><summary>Original transcript parts ({parts.length})</summary><p>{transcriptDisplayLabel(model)} · {model.strand||'.'} strand</p><p>Original loaded model parts, not new predictions. Geometry is bounded separately; ordinary inspection does not frame the view. Hold Ctrl while choosing a part to frame its verified source.</p><OverflowChoice records={parts} label={`original parts of ${transcriptDisplayLabel(model)} (${parts.length})`} onSelect={authority.part}/></details>;
}
