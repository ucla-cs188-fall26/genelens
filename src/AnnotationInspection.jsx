import React from 'react';
export default function AnnotationInspection({inspection,isLive,onShowProject,onBrowseReference}){
 const {annotation,status}=inspection;
 return <div className="inspection" aria-label="Saved annotation inspection"><span className="eyebrow">Saved annotation · {status}</span><h2>{annotation?.label||'Annotation'}</h2>
 {status!=='active'?<p role="status">{inspection.reason}</p>:<>
  <dl><dt>Coordinate domain</dt><dd>{inspection.domain==='project'?'Working construct (project-local)':'Reference assembly'}</dd><dt>Assembly</dt><dd>{inspection.assembly}</dd><dt>Chromosome</dt><dd>{inspection.contig}</dd>
   {inspection.boundary?<><dt>Boundary</dt><dd>{inspection.start} · {inspection.boundaryLabel}</dd></>:inspection.fragments?.length>1?<><dt>Covered project bases</dt><dd>{inspection.fragments.map(fragment=>`${fragment.start+1}–${fragment.end}`).join(', ')} · {inspection.coveredBases} bases; intervening gaps are not annotated</dd><dt>Framing context</dt><dd>{inspection.start+1}–{inspection.end} (bounding context only)</dd></>:<><dt>First base</dt><dd>{inspection.start+1}</dd><dt>Last base</dt><dd>{inspection.end}</dd></>}
   <dt>Anchored strand</dt><dd>{annotation.anchor?.strand||annotation.strand||'+'}</dd><dt>Status</dt><dd>{annotation.status||'open'}{annotation.hidden?' · hidden':''}{annotation.mappingStatus?' · '+annotation.mappingStatus:''}</dd>
   {inspection.localTarget&&<><dt>Displayed source origin</dt><dd>{inspection.localTarget.absoluteStart-inspection.start} (not a reference mapping)</dd></>}
  </dl>
  {inspection.localTarget&&<button disabled={!isLive} onClick={onShowProject}>Show in working construct</button>}
  {inspection.referenceTarget&&<><button disabled={!isLive} onClick={onBrowseReference}>Browse reference interval</button><a className="button ucsc-link" href={inspection.ucscUrl} target="_blank" rel="noreferrer">Open in UCSC</a></>}
  {!inspection.referenceTarget&&<p>{inspection.referenceReason}</p>}
  {!isLive&&<p>Historical annotation inspection. Return to live before navigating the live workspace.</p>}
 </>}
 </div>;
}
