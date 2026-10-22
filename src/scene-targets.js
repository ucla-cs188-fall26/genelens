import { sequenceRevision, projectReferenceInterval } from '../shared/coordinate-model.js';
import {evidenceOverlaps} from '../shared/evidence-boundary.js';
/** Genomic mapping is computed from the view, never recovered from GPU buffers. */
export function coordinateAtLocalX(x, view) {
  return view.center + x / 22 * view.span;
}
export function localXAtCoordinate(coordinate, view) {
  return (coordinate - view.center) / view.span * 22;
}
export function exactSequenceTarget(coordinate, state, pixelsPerBase, intent = "inspect", strand = "+") {
  if (!Number.isFinite(coordinate) || pixelsPerBase < 12 || !state.sequence?.length) return null;
  const relative = coordinate - state.start;
  if (relative < 0 || relative > state.sequence.length) return null;
  const boundary = Math.round(relative);
  const distanceToBoundary = Math.abs(relative - boundary) * pixelsPerBase;
  const isBoundary = intent === "pin" || intent === "text" || distanceToBoundary <= Math.min(4, pixelsPerBase * .18);
  if (isBoundary) return { kind: "boundary", offset: boundary, start: boundary, end: boundary, strand };
  const start = Math.min(state.sequence.length - 1, Math.floor(relative));
  return { kind: "base", offset: start, start, end: start + 1, strand };
}
export function sequenceGestureRange(first, last, length) {
  const a = Math.max(0, Math.min(length - 1, first));
  const b = Math.max(0, Math.min(length - 1, last));
  return { start: Math.min(a, b), end: Math.max(a, b) + 1 };
}
/** Reference browsing never masquerades as a working-copy editing selection. */
export function sequenceInteractionTarget(coordinate, state, pixelsPerBase, intent, strand, referenceLimit, referenceGesture = false) {
  const rangeIntent = ['orbit', 'inspect', 'select', 'highlight', undefined].includes(intent);
  const outside = !state.sequence?.length || coordinate < state.start || coordinate > state.start + state.sequence.length;
  const reference = rangeIntent && state.genome !== 'custom' && referenceLimit != null && (outside || referenceGesture);
  const referencePicking = reference || (intent === 'highlight' && state.genome !== 'custom' && referenceLimit != null);
  const target = (!referencePicking && exactSequenceTarget(coordinate, state, pixelsPerBase, intent, strand)) ||
    (rangeIntent && regionSequenceTarget(coordinate, state, strand, referencePicking ? referenceLimit : null));
  return target ? { ...target, reference } : null;
}
/** Face the camera while retaining the genomic X axis in the drag plane. */
export function sequenceDragPlaneNormal([, y, z]) {
  const length = Math.hypot(y, z);
  return length < 1e-8 ? null : [0, y / length, z / length];
}
/** Region picking works at every scale; density limits only precise base editing. */
export function regionSequenceTarget(coordinate, state, strand = "+", referenceLimit = null) {
  if (!Number.isFinite(coordinate)) return null;
  const reference = state.genome !== 'custom' && referenceLimit !== null;
  const lower = reference ? 0 : state.start;
  const upper = reference ? referenceLimit : state.start + state.sequence.length;
  if (upper <= lower) return null;
  const absolute = Math.max(lower, Math.min(upper - 1, Math.floor(coordinate)));
  const start = absolute - state.start;
  return { kind: 'base', offset: start, start, end: start + 1, strand, region: true };
}
export function annotationFragments(annotation, state) {
  if(annotation.anchor?.domain==='reference'){
    const anchor=annotation.anchor;
    if(anchor.assembly!==state.genome||anchor.contig!==state.chrom)return [];
    const revision=sequenceRevision(state),reference=revision.reference;
    const start=reference?.start??state.start,end=start+(reference?.length??state.reference?.length??state.sequence.length);
    const fragments=projectReferenceInterval(revision,anchor.start,anchor.end);
    if(anchor.start<start)fragments.unshift({start:anchor.start-state.start,end:Math.min(start,anchor.end)-state.start});
    if(anchor.end>end)fragments.push({start:Math.max(end,anchor.start)-state.start,end:anchor.end-state.start});
    return fragments.filter(fragment=>fragment.end>fragment.start);
  }
  if (!annotation.anchor?.segments || !state.sequenceRevision?.segments) return [{start:annotation.start,end:annotation.end}];
  let cursor=0;
  return state.sequenceRevision.segments.flatMap(segment=>{
    const position=cursor;cursor+=segment.length;
    return annotation.anchor.segments.filter(anchor=>anchor.id===segment.id).flatMap(anchor=>{
      const start=Math.max(anchor.offset,segment.offset),end=Math.min(anchor.offset+anchor.length,segment.offset+segment.length);
      return end>start?[{start:position+start-segment.offset,end:position+end-segment.offset}]:[];
    });
  });
}
export function evidenceFragments(feature) {
  return feature.mappedSegments ? feature.mappedSegments.map(segment=>({...feature,...segment,recordStart:feature.start,recordEnd:feature.end})) : [feature];
}
/** Exact expand-then-overlap semantics without cloning off-screen records. */
export function visibleEvidenceFragments(features,min,max,sourceEnd=null) {
  const visible=[];
  for(const feature of features){
    if(!feature.mappedSegments){if(evidenceOverlaps(feature,min,max,sourceEnd))visible.push(feature);continue;}
    for(const segment of feature.mappedSegments){
      // Object spread replaces only enumerable own fields, including null or
      // undefined coordinates. Match the original expansion rather than using
      // a nullish fallback that could manufacture a visible interval.
      const start=Object.prototype.propertyIsEnumerable.call(segment,'start')?segment.start:feature.start;
      const end=Object.prototype.propertyIsEnumerable.call(segment,'end')?segment.end:feature.end;
      if(evidenceOverlaps({start,end},min,max,sourceEnd))visible.push({...feature,...segment,recordStart:feature.start,recordEnd:feature.end});
    }
  }
  return visible;
}
export function sketchPoints(points, shape="pen") {
  if(shape==="pen"||points.length<2)return points;
  const a=points[0],b=points.at(-1),pressure=b[2]??.5;
  if(shape==="rectangle")return [a,[b[0],a[1],pressure],b,[a[0],b[1],pressure],a];
  if(shape==="ellipse")return Array.from({length:49},(_,i)=>{const angle=i/48*Math.PI*2;return [(a[0]+b[0])/2+Math.abs(b[0]-a[0])/2*Math.cos(angle),(a[1]+b[1])/2+Math.abs(b[1]-a[1])/2*Math.sin(angle),pressure];});
  if(shape==="arrow"){
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),length=Math.min(.6,Math.hypot(b[0]-a[0],b[1]-a[1])*.25);
    return [a,b,[b[0]-length*Math.cos(angle-.5),b[1]-length*Math.sin(angle-.5),pressure],b,[b[0]-length*Math.cos(angle+.5),b[1]-length*Math.sin(angle+.5),pressure]];
  }
  return points;
}
export function semanticDetail(span, previous) {
  return {
    detailed:previous?.detailed?span<=180:span<=144,
    labels:previous?.labels?span<=90:span<=72,
    skeleton:previous?.skeleton?span>460:span>540,
  };
}
