import {resolveAnnotationInspection} from '../shared/annotation-inspection.js';

/** Live presentation only: never replace the picked record or placement key. */
export function savedAnnotationCard(record,{workspaceId,documentState}) {
  if(record?.inspectionTarget?.type!=='saved-annotation')return null;
  const inspection=resolveAnnotationInspection(record,{workspaceId,documentState});
  const annotation=inspection?.annotation;
  const title=annotation?.label||annotation?.kind||'Annotation';
  if(inspection?.status!=='active')return {title,status:inspection?.reason||'This annotation is unavailable.',focusTarget:null};
  const reference=inspection.domain==='reference';
  const start=reference?inspection.start:inspection.localTarget.absoluteStart;
  const end=reference?inspection.end:inspection.localTarget.absoluteEnd;
  const presentationRecord={...record,name:title,label:annotation.label||'',anchor:annotation.anchor,
    displayAnchor:reference?undefined:{domain:'project',start:inspection.start,end:inspection.end},
    genome:inspection.assembly,chrom:inspection.contig,start,end,
    referenceStart:inspection.referenceTarget?.start,referenceEnd:inspection.referenceTarget?.end};
  return {title,status:null,presentationRecord,focusTarget:{...presentationRecord,anchor:reference?annotation.anchor:undefined}};
}
