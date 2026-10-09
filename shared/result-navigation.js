import {analysisCurrency,genomicRunTarget} from './analysis-run.js';
import {resultLayers} from './result-layers.js';
import {createReferenceAnchor,sliceSegments} from './coordinate-model.js';
import {captureRunCoordinateMap} from './run-coordinate-map.js';

/** Reuse the scientific adapter against original input, never current DNA. */
export function motifNavigationTargets(run,result){
 const source=run?.source;if(run?.module!=='motif'||!source||typeof source.sequence!=='string')return [];
 const original={genome:source.assembly,chrom:source.contig,start:source.start0,sequence:source.sequence,reference:'',sourceVersion:source.release,sequenceRevision:{id:source.revision}};
 try{return resultLayers({manifest:run,result},original).flatMap(track=>track.features).map(feature=>genomicRunTarget(run,feature.start,feature.end,feature.strand)).filter(Boolean);}catch{return [];}
}

export function resolveResultNavigation({target,run,state,workspaceId,historyIndex=null,draftPending=false,mappedReferenceContext=false}){
 const unavailable=reason=>({kind:'unavailable',reason});
 const boundary=target?.kind==='boundary'&&target.start0===target.end0;
 if(!target||![target.assembly,target.contig].every(value=>typeof value==='string'&&value.trim()===value&&value.length>0)||!Number.isSafeInteger(target.start0)||!Number.isSafeInteger(target.end0)||target.start0<0||target.end0<target.start0||target.end0===target.start0&&!boundary)return unavailable('Result requires an explicit source interval or typed boundary and assembly/contig identity.');
 if(target.runId&&(!run||target.runId!==run.id||!run.source||run.source.assembly!==target.assembly||run.source.contig!==target.contig||run.source.coordinateDomain!==target.coordinateDomain||target.start0<run.source.start0||target.end0>run.source.end0||run.source.revision!==target.revision))return unavailable('Result target does not match its declared immutable run.');
 const frame=(kind,interval,extra={})=>({...interval,kind,targetKind:boundary?'boundary':'interval',view:{center:(interval.start+interval.end)/2,span:Math.max(36,interval.end-interval.start),sceneLevel:'sequence',camera:null},...extra});
 if(target.coordinateDomain==='reference'){
  let anchor;try{anchor=createReferenceAnchor({domain:'reference',kind:'interval',assembly:target.assembly,contig:target.contig,start:target.start0,end:boundary?target.start0+1:target.end0,...(['+','-'].includes(target.strand)?{strand:target.strand}:{})});if(boundary)anchor={...anchor,kind:'boundary',end:target.end0};}catch{return unavailable('Reference source identity or interval is invalid; custom sequence is not an external reference.');}
  if(historyIndex!==null){if(anchor.assembly!==state.genome||anchor.contig!==state.chrom||state.sequence!==state.reference||anchor.start<state.start||anchor.end>state.start+state.sequence.length)return unavailable('Replay cannot fetch another reference locus or treat reference coordinates as edited working offsets. Return to live browsing first.');return frame('local-frame',anchor);}
  return frame('reference-browse',anchor,{intervals:[{start:anchor.start,end:anchor.end}],unmappedBases:0});
 }
 if(target.coordinateDomain!=='project')return unavailable('Coordinate domain is undeclared; working offsets cannot be interpreted as reference coordinates.');
 if(!run||run.workspaceId!==workspaceId)return unavailable('Project result belongs to another or unknown workspace; inspect its original document.');
 const source=run.source;
 if(!source||typeof source.sequence!=='string'||!Number.isSafeInteger(source.start0)||source.start0<0||!Number.isSafeInteger(source.end0)||source.end0!==source.start0+source.sequence.length||source.assembly!==target.assembly||source.contig!==target.contig||source.revision!==target.revision||target.runId&&target.runId!==run.id||target.start0<source.start0||target.end0>source.end0)return unavailable('Result interval does not match its immutable run source.');
 if(!draftPending&&analysisCurrency(run,state)==='current')return frame('local-frame',{assembly:target.assembly,contig:target.contig,start:target.start0,end:target.end0});
 if(!mappedReferenceContext){
  if(typeof source.sequence!=='string'||!source.sequence.length||source.sequence.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(source.sequence)||!Number.isSafeInteger(source.start0)||source.end0!==source.start0+source.sequence.length)return unavailable('Original sequence snapshot is missing or invalid.');
  return {kind:'source-snapshot',runId:run.id,target,reason:'Inspecting this run’s immutable original sequence, not the active working construct or current reference.'};
 }
 if(historyIndex!==null)return unavailable('Replay cannot browse live mapped reference context.');
 if(boundary)return unavailable('Stale working boundary requires original-sequence inspection; a reference boundary was not inferred across an edit junction.');
 const map=source.coordinateMap;
 if(map?.status!=='available'||map.id!==source.revision)return unavailable('Original working-sequence snapshot retained, but its reference map is unavailable. Original-sequence inspection is required; offsets were not guessed.');
 const validated=captureRunCoordinateMap({genome:source.assembly,chrom:source.contig,sequence:source.sequence,sequenceRevision:map});
 if(validated.status!=='available'||map.reference.domain!=='reference'||source.assembly==='custom')return unavailable('Original sequence has no validated external-reference mapping.');
 const pieces=sliceSegments(map.segments,target.start0-source.start0,target.end0-source.start0),intervals=pieces.filter(p=>p.referenceStart!=null).map(p=>({start:p.referenceStart,end:p.referenceStart+p.length})),unmappedBases=pieces.filter(p=>p.referenceStart==null).reduce((n,p)=>n+p.length,0);
 if(!intervals.length)return unavailable('Selected original bases are unmapped insertions; no reference location was invented.');
 const start=Math.min(...intervals.map(p=>p.start)),end=Math.max(...intervals.map(p=>p.end));
 try{createReferenceAnchor({domain:'reference',kind:'interval',assembly:source.assembly,contig:source.contig,start,end});}catch{return unavailable('Mapped reference coordinates are invalid.');}
 return frame('reference-browse',{assembly:source.assembly,contig:source.contig,start,end},{intervals,unmappedBases,originalRunId:run.id,reason:'Showing mapped reference context, not the original edited sequence or a current result. Split intervals and unmapped bases remain explicit.'});
}
