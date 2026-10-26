import {initialState} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
const fail=message=>{throw Object.assign(new Error(message),{status:409});};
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
 return state;
}
