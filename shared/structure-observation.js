import {declaredCodonSourceContext} from './optimization-source.js';
import {captureOptimizationInvocation,boundedOptimizationInvocation} from './optimization-invocation.js';
import {validReplayCutoff} from './provider-replay.js';
import {decodeStructureObservation} from './structure-observation-codec.js';
export function captureStructureQuery(work,context,alignment=null){
 const evidence=declaredCodonSourceContext(context,work.state);
 if(!evidence)throw Error('Structure correspondence cannot be recorded without verified original CDS source mapping.');
 const input={sequence:context.cds,protein:context.protein,geneticCode:evidence.transcript.geneticCode??1,codonSourceContext:evidence};
 const invocation=captureOptimizationInvocation({workspaceId:work.id,workspaceRevision:work.revision,state:work.state,historyToken:{eventCount:work.events?.length,headEventId:work.events?.at(-1)?.id??null},sourceLinked:true});
 return boundedOptimizationInvocation({schema:'biolens-structure-query/1',invocation,input,alignment});
}
export function historicalStructureCorrespondences(records,cutoff){
 if(!validReplayCutoff(cutoff))return [];
 const at=typeof cutoff.at==='number'?cutoff.at:Date.parse(cutoff.at);
 return (records||[]).filter(record=>['biolens-structure-correspondence/1','biolens-structure-correspondence/2'].includes(record?.schema)&&record.verification==='authoritative-query-and-coordinate-evidence'&&Number.isSafeInteger(record.observedRevision)&&record.observedRevision<=cutoff.revision&&Number.isFinite(Date.parse(record.recordedAt))&&Date.parse(record.recordedAt)<at).map(decodeStructureObservation);
}
export function selectHistoricalStructure(entryId,evidence,correspondences){
 const correspondence=correspondences.filter(item=>item.entryId===entryId).at(-1);
 if(!correspondence)return {evidence:evidence.filter(item=>item.record?.entryId===entryId).at(-1),correspondence:null};
 const original=evidence.find(item=>item.id===correspondence.evidenceId&&item.coordinateMapHash===correspondence.coordinateMapHash);
 return {correspondence,evidence:original||{record:{entryId},recordedAt:correspondence.recordedAt,origin:correspondence.retrievalOrigin,content:'Original coordinate artifact unavailable in this snapshot.',omissionReason:'Stored correspondence identifies its original artifact hash; no other coordinate map is substituted.'}};
}
