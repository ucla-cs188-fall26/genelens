import {resolveFeatureContext} from './feature-context.js';
import {resolveAnnotationInspection} from './annotation-inspection.js';
import {isImportedTrack,projectImportedTracks} from './import-source-context.js';
import {projectReferenceInterval} from './coordinate-model.js';
import {projectSourceBoundary} from './source-boundary-projection.js';
import {declaredSourceVersion} from './local-layer-state.js';
import {joinAnnotationRanges} from './annotation-projection.js';
import {customGeneOverview} from './custom-gene-overview.js';
import {transcriptPartWorkingRange} from './transcript-part-working-range.js';

export function featureInspectionContext(feature,{workspaceId,state,documentState=state,sourceTracks=state.tracks}){
 if(feature.inspectionTarget){
  const target=resolveAnnotationInspection(feature,{workspaceId,documentState});
  if(target?.status!=='active')return null;
  return {status:'available',boundary:target.boundary,domain:target.domain,genome:target.assembly,chrom:target.contig,start:target.domain==='project'?documentState.start+target.start:target.start,end:target.domain==='project'?documentState.start+target.end:target.end};
 }
 return resolveFeatureContext(feature,{...state,tracks:sourceTracks});
}

/** A readable source record need not have one contiguous working-DNA target. */
export function featureWorkingRange(feature,{workspaceId,state,sourceTracks=state?.tracks}){
 if(!state||state.browsingReference||typeof state.sequence!=='string')return null;
 const valid=range=>range&&Number.isSafeInteger(range.start)&&Number.isSafeInteger(range.end)&&range.start>=0&&range.end>=range.start&&range.end<=state.sequence.length?range:null;
 if(feature.inspectionTarget){
  const target=resolveAnnotationInspection(feature,{workspaceId,documentState:state});
  if(target?.status!=='active'||target.domain!=='project')return null;
  return valid(target.boundary?{start:target.start,end:target.end}:target.fragments.length===1?target.fragments[0]:null);
 }
 if(feature.domain==='reference'&&feature.kind==='Reference interval')return null;
 if(feature.sourceRecordKey!==undefined)return transcriptPartWorkingRange(feature,state);
 // Imported display tracks can already contain split projected fragments.
 // Reconstruct only from the saved source, never feed those fragments back
 // through projection as if their display IDs were original source IDs.
 const savedTracks=(state.tracks||[]).filter(track=>track.id===feature.track);
 if(savedTracks.length>1&&savedTracks.some(isImportedTrack))return null;
 const savedImport=savedTracks.length===1&&isImportedTrack(savedTracks[0])?savedTracks[0]:null;
 const track=savedImport||(sourceTracks||[]).find(track=>track.id===feature.track);
 if(!track&&feature.sourceVersion!=null&&feature.sourceVersion!==declaredSourceVersion(state))return null;
 if(track&&feature.sourceVersion!=null&&feature.sourceVersion!==declaredSourceVersion(track))return null;
 // Broad custom gene presenters assign fragment IDs and add the working
 // identity. Rebuild their canonical projection rather than treating those
 // presentation fields as independent authority (or comparing to absent fields).
 if(state.genome==='custom'&&feature.coordinateDomain==='project'&&feature.sourceIdentity!==undefined){
  const matches=(customGeneOverview(state)?.genes||[]).filter(record=>record.id===feature.id&&record.track===feature.track&&record.sourceIdentity===feature.sourceIdentity&&record.sourceRecordId===feature.sourceRecordId&&record.start===feature.start&&record.end===feature.end);
  if(matches.length!==1)return null;
  const canonical=matches[0];
  if(feature.genome!==canonical.genome||feature.chrom!==canonical.chrom||feature.assembly!==undefined&&feature.assembly!==canonical.genome||feature.contig!==undefined&&feature.contig!==canonical.chrom)return null;
  if(feature.domain!==undefined&&feature.domain!==(canonical.domain??canonical.anchor?.domain??'project'))return null;
  if(JSON.stringify(feature.anchor)!==JSON.stringify(canonical.anchor)||JSON.stringify(feature.mappedSegments)!==JSON.stringify(canonical.mappedSegments))return null;
  return valid({start:canonical.start-state.start,end:canonical.end-state.start});
 }
 if(track&&isImportedTrack(track)){
  const projected=projectImportedTracks([track],state)[0];
  const matches=(projected?.features||[]).filter(record=>record.id===feature.id&&record.start===feature.start&&record.end===feature.end);
  if(matches.length!==1)return null;
  const canonical=matches[0];
  const identity=resolveFeatureContext({...canonical,track:track.id},{...state,tracks:sourceTracks});
  if(identity.status!=='available')return null;
  for(const key of ['genome','assembly'])if(feature[key]!==undefined&&feature[key]!==identity.genome)return null;
  for(const key of ['chrom','contig'])if(feature[key]!==undefined&&feature[key]!==identity.chrom)return null;
  if(feature.domain!==undefined&&feature.domain!==identity.domain)return null;
  for(const key of ['sourceRecordId','referenceStart','referenceEnd'])if(feature[key]!==undefined&&feature[key]!==canonical[key])return null;
  if(feature.anchor!==undefined&&JSON.stringify(feature.anchor)!==JSON.stringify(canonical.anchor))return null;
  if(feature.mappedSegments!==undefined&&JSON.stringify(feature.mappedSegments)!==JSON.stringify(canonical.mappedSegments))return null;
  return valid({start:matches[0].start-state.start,end:matches[0].end-state.start});
 }
 if(['unmapped','stale','deleted-target'].includes(feature.mappingStatus))return null;
 let canonicalBoundary=null;
 if(track&&feature.id){
  const records=Array.isArray(track.features)?track.features:[];
  const current=records.filter(record=>record.id===feature.id&&record.start===feature.start&&record.end===feature.end);
  if(current.length!==1)return null;
  if(feature.anchor?.kind==='boundary'){
   if(JSON.stringify(current[0].anchor)!==JSON.stringify(feature.anchor))return null;
   canonicalBoundary=current[0];
  }
  if(feature.mappedSegments!==undefined&&JSON.stringify(current[0].mappedSegments)!==JSON.stringify(feature.mappedSegments))return null;
 }
 const contextState=sourceTracks===state.tracks?state:{...state,tracks:sourceTracks};
 const context=resolveFeatureContext(feature,contextState);
 if(context?.status!=='available'||context.genome!==state.genome||context.chrom!==state.chrom)return null;
 if(track){const source=resolveFeatureContext(canonicalBoundary?{...canonicalBoundary,track:track.id}:{track:feature.track,start:feature.start,end:feature.end},contextState);if(source.status!=='available'||source.genome!==state.genome||source.chrom!==state.chrom)return null;}
 if(feature.mappedSegments!==undefined){
  if(!Array.isArray(feature.mappedSegments)||feature.mappedSegments.length!==1)return null;
  const piece=feature.mappedSegments[0];
  if(piece?.start!==feature.start||piece?.end!==feature.end)return null;
  return valid({start:piece.start-state.start,end:piece.end-state.start});
 }
 // Legacy display-local records omit a domain; explicit reference identity is
 // never interpreted as an edited working offset merely because numbers fit.
 const explicitReference=context.domain==='reference'&&(feature.domain!==undefined||feature.anchor?.domain!==undefined||feature.genome!==undefined||feature.assembly!==undefined||feature.anchor?.assembly!==undefined||track?.genome!==undefined||track?.assembly!==undefined||track?.scope?.assembly!==undefined||track?.sourceScope?.assembly!==undefined);
 if(explicitReference){
  const revision=state.sequenceRevision;
  if(revision?.reference?.assembly!==context.genome||revision.reference.contig!==context.chrom||!Array.isArray(revision.segments)||revision.segments.some(segment=>segment.orientation==='-'))return null;
  if(context.boundary){const piece=projectSourceBoundary(revision,context.start,feature.anchor?.affinity);return piece?valid({start:piece.start,end:piece.end}):null;}
  const pieces=projectReferenceInterval(revision,context.start,context.end);
  if(!pieces.length||pieces[0].referenceStart!==context.start||pieces.at(-1).referenceEnd!==context.end||pieces.some((piece,index)=>index>0&&piece.referenceStart!==pieces[index-1].referenceEnd))return null;
  const ranges=joinAnnotationRanges(pieces.map(piece=>({start:piece.start,end:piece.end})));
  return ranges.length===1?valid(ranges[0]):null;
 }
 return valid({start:context.start-state.start,end:context.end-state.start});
}
