/** Identity dependencies for the existing exact key, not a replacement key.
 * Inputs use immutable model/settings objects. Revision IDs and coverage are
 * deliberately absent from scientific keys; callers still capture both in input.
 */
export function localExecutionDependencies(input,segmentsToken=input.state.sequenceRevision?.segments){
  const state=input.state,manifest=state.sourceManifest;
  return [input.owner,input.domain,state.sequence,state.reference,state.genome,state.chrom,state.start,
    state.sourceVersion,manifest?.sourceVersion,manifest?.version,manifest?.release,
    manifest?.validated,manifest?.geneticCode,manifest?.transl_table,
    segmentsToken,!!state.draftMappingUnknown,state.analysisHalo,state.analysisReferenceSegments,
    input.range,input.transcript,input.transcripts,input.variants,input.variantSample,input.variantRequest,input.settings];
}
