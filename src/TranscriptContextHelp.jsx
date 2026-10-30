import {framingGestureLabel} from '../shared/platform-shortcuts.js';
import React from 'react';

// Display facts only. Counts, source ownership and inspection stay with callers.
export default function TranscriptContextHelp({models,displayedModels,parts,geometryParts,state='unavailable',external=false}){
 const pending=parts==null||geometryParts==null;
 return <details className="transcript-source-details" aria-label="Transcript source and display details" style={{margin:'4px 0'}}>
  <summary style={{minHeight:44,boxSizing:'border-box',padding:'10px 0'}}>Source and display details</summary>
  <p>{models} transcript annotations overlap the current locus; {displayedModels} are selected for 3D.</p>
  <p>Loaded annotations are not recalculated from DNA edits. A limit on 3D boxes does not mean source parts are absent.</p>
  {pending?<p>Full transcript part counts: {state}. Missing counts do not establish absent annotation.</p>:<p>{geometryParts} of {parts} intersecting parts selected as 3D boxes.</p>}
  <p>Ordinary inspection keeps the camera in place. {framingGestureLabel()} or use the Inspector's Focus button to frame verified source coordinates when framing is available.</p>
  {external&&<p>These controls are shown in a separate panel because the 3D view has no clear space for the complete controls.</p>}
 </details>;
}
