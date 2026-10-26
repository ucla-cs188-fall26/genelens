import {initialState} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';
const fail=message=>{throw Object.assign(new Error(message),{status:409});};
// Copy eligibility is narrower than retention/import. Never repair a malformed
// anchor or silently drop it when creating a newly editable document.
function validateRetainedAnnotation(annotation,state,workspaceId){
 const anchor=annotation.anchor,integer=value=>Number.isSafeInteger(value)&&value>=0;
 if(anchor){
  if(anchor.domain!=='project'||anchor.revision!==state.sequenceRevision.id)fail('This retained annotation has an unsupported or stale source mapping.');
  const ranges=new Map();
  for(const segment of anchor.segments){
   if(!segment||typeof segment.id!=='string'||!segment.id||!integer(segment.offset)||!Number.isSafeInteger(segment.length)||segment.length<=0||!integer(segment.offset+segment.length)||segment.referenceStart!=null&&!integer(segment.referenceStart)||segment.orientation!==undefined&&segment.orientation!=='+')fail('This retained annotation has malformed stable source identities.');
   const group=ranges.get(segment.id)||[];group.push({start:segment.offset,end:segment.offset+segment.length});ranges.set(segment.id,group);
  }
  for(const group of ranges.values()){group.sort((a,b)=>a.start-b.start);for(let index=1;index<group.length;index++)if(group[index].start<group[index-1].end)fail('This retained annotation has ambiguous stable source identities.');}
  for(const key of ['leftNeighbor','rightNeighbor']){const neighbor=anchor[key];if(neighbor!=null&&(typeof neighbor.segmentId!=='string'||!neighbor.segmentId||!integer(neighbor.offset)))fail('This retained annotation has malformed boundary identities.');}
  if(anchor.kind==='boundary'&&(anchor.segments.length||!['left','right'].includes(anchor.affinity)))fail('This retained annotation has an unsupported boundary mapping.');
 }
 const inspection=resolveAnnotationInspection(markAnnotationInspection(annotation,workspaceId),{workspaceId,documentState:state});
 if(inspection?.status!=='active')fail(inspection?.reason||'This retained annotation has no supported current mapping.');
}
export function savedAnnotationRegionCopyRequest(body,sourceId,actor){
 if(!body||Object.keys(body).some(key=>!['operationId','savedAnnotationRegion'].includes(key)))fail('Saved region copy accepts its canonical occurrence only, not caller DNA.');
 const value=body.savedAnnotationRegion;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['revision','index','sequenceRevisionId'].includes(key))||!Number.isSafeInteger(value.revision)||value.revision<0||!Number.isSafeInteger(value.index)||value.index<0||typeof value.sequenceRevisionId!=='string'||!value.sequenceRevisionId||typeof body.operationId!=='string'||!body.operationId||body.operationId.length>100)fail('Review the saved annotation region before creating an editable copy.');
 return {schema:'biolens-saved-annotation-region-copy/1',operationId:body.operationId,actor,sourceWorkspaceId:sourceId,sourceRevision:value.revision,index:value.index,sequenceRevisionId:value.sequenceRevisionId};
}
export function savedAnnotationRegionCopyState(source,request){
 if(source.revision!==request.sourceRevision)fail('Workspace changed. Inspect the saved annotation region again.');
 const region=source.state.annotationLibrary?.[request.index];
 if(!region||region.sequenceRevision?.id!==request.sequenceRevisionId)fail('The saved annotation region is unavailable or changed. Inspect it again.');
 if(typeof region.sequence!=='string'||typeof region.reference!=='string'||!Array.isArray(region.annotations))fail('This saved annotation region has incomplete retained data.');
 const state={...initialState(),name:(source.state.name+' - retained annotation region').slice(0,120),genome:region.genome,chrom:region.chrom,start:region.start,end:region.start+region.sequence.length,sequence:region.sequence,reference:region.reference,sequenceRevision:structuredClone(region.sequenceRevision),annotations:structuredClone(region.annotations),source:'Retained annotation region; original source not recorded'};
 state.view={...state.view,center:region.start+region.sequence.length/2,span:Math.max(12,region.sequence.length)};
 validateProjectBundle({state});
 for(const annotation of state.annotations)validateRetainedAnnotation(annotation,state,source.id);
 return state;
}
