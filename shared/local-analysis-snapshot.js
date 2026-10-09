export const LOCAL_ANALYSIS_SNAPSHOT_EVENT='biolens:local-analysis-snapshot';
/** Demand-only committed-result observation. Never copies or hashes sequence. */
export function attachLocalAnalysisSnapshot(target,read){
  const listener=event=>{
    const detail=event.detail;
    if(!detail||typeof detail.expectedSequence!=='string'||detail.expectedSequence.length>100000||!Number.isFinite(detail.requestedAt)||detail.requestedAt<0)return;
    const current=read();if(!current)return;
    const source=current.result?.source;
    // Scientific metadata is not trusted to be primitive. Never expose result
    // references to event receivers; unsupported complex versions stay explicit.
    const scalar=value=>value==null?null:typeof value==='string'&&value.length<=4096||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value)?value:null;
    const version=source?.sourceVersion,sourceVersionAvailable=version==null||scalar(version)!==null;
    const motifResult=current.result?.motifs,layer=current.result?.layerStates?.motifs,models=motifResult?.collection?.motifs;
    const profileIds=Array.isArray(models)&&models.length<=100&&models.every(model=>typeof model?.id==='string'&&model.id.length<=160)?Object.freeze(models.map(model=>model.id)):null;
    const coverage=motifResult?.coverage,complete=layer?.status==='ready'&&!!coverage&&['windows','evaluated','skipped'].every(key=>Number.isInteger(coverage[key])&&coverage[key]>=0)&&coverage.evaluated+coverage.skipped===coverage.windows;
    const motifs=Object.freeze({status:scalar(layer?.status),reason:scalar(layer?.reason),enabled:!!layer&&layer.status!=='disabled',complete,capped:typeof motifResult?.capped==='boolean'?motifResult.capped:null,profileIds,windows:scalar(coverage?.windows),evaluated:scalar(coverage?.evaluated),skipped:scalar(coverage?.skipped),ambiguityPolicy:scalar(coverage?.ambiguityPolicy)});
    detail.snapshot=Object.freeze({status:scalar(current.status),owner:scalar(current.result?.owner),genome:scalar(source?.genome),chrom:scalar(source?.chrom),start:scalar(source?.start),domain:scalar(source?.domain),revision:scalar(source?.revision),sourceVersion:scalar(version),sourceVersionAvailable,motifs,sequenceMatchesExpected:typeof source?.sequence==='string'&&source.sequence===detail.expectedSequence});
  };
  target.addEventListener(LOCAL_ANALYSIS_SNAPSHOT_EVENT,listener);return()=>target.removeEventListener(LOCAL_ANALYSIS_SNAPSHOT_EVENT,listener);
}
