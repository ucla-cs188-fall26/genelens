export const LOCAL_LAYERS=['motifs','orfs','guides','primers','transcripts'];
export const declaredSourceVersion=state=>state.sourceVersion??state.sourceManifest?.sourceVersion??state.sourceManifest?.version??state.sourceManifest?.release??null;
export function scientificSettings(settings={}){const {layers,paused,...rest}=settings;return rest;}
export function layerDependencyKey(input,layer){
  const {state,settings={}}=input,identity={owner:input.owner,domain:input.domain,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,sourceVersion:declaredSourceVersion(state)};
  const mapping={reference:state.reference,segments:state.sequenceRevision?.segments,unknown:!!state.draftMappingUnknown,flanks:state.analysisReferenceSegments};
  const params=layer==='motifs'?{collection:settings.collection,resolved:settings.resolvedCollection,imported:settings.importedCollection,...(settings.motifBankQuarantined?{quarantined:true}:{}),background:settings.background,threshold:settings.profileThreshold,reference:state.reference,segments:mapping.segments,halo:state.analysisHalo}:layer==='orfs'?{config:settings.orfConfig,length:settings.orfMinLength,metadata:state.sourceManifest}:layer==='guides'?{config:settings.guideConfig,range:input.range}:layer==='primers'?{template:settings.primerTemplate,length:settings.primerLength,range:input.range,...(settings.primerTemplate==='transcript'?{transcript:input.transcript,...mapping}:{})}:{transcript:input.transcript,transcripts:input.transcripts,...mapping};
  return JSON.stringify({layer,...identity,params,...(layer==='transcripts'?{variants:input.variants,variantSample:input.variantSample,variantRequest:input.variantRequest}:{})});
}
export function localLayerEnabled(input,layer){return layer==='transcripts'?!!(input.transcript||input.transcripts?.length||input.variants?.length||input.variantRequest?.scope.totalEnabledRecords):!!input.settings?.[layer];}
export function layerPlan(input,history={}){
  return Object.fromEntries(LOCAL_LAYERS.map(layer=>{const control=input.settings?.layers?.[layer]||{},enabled=localLayerEnabled(input,layer),previous=history[layer],key=layerDependencyKey(input,layer),nonce=Number.isSafeInteger(control.runNonce)&&control.runNonce>=0?control.runNonce:0,explicit=nonce>0&&nonce!==(previous?.runNonce??0),paused=!!control.paused;
    return [layer,{enabled,paused,runNonce:nonce,explicit,key,run:enabled&&(!paused||explicit),previous}];}));
}
