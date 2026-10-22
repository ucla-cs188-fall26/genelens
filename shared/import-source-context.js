import {projectReferenceInterval} from './coordinate-model.js';
import {projectSourceBoundary} from './source-boundary-projection.js';

export const IMPORT_CONTEXT_SCHEMA='biolens-import-context/1';
/** Original saved reference only; never substitute edited or browsed DNA. */
export function importReferenceBaseline(state,assembly){
 if(!assembly||state?.genome!==assembly||typeof state.chrom!=='string'||!state.chrom||typeof state.reference!=='string'||!state.reference.length||!Number.isSafeInteger(state.start)||state.start<0||!Number.isSafeInteger(state.start+state.reference.length))return null;
 return {genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.reference};
}
export function customImportBaseline(state){
 if(state?.genome!=='custom'||typeof state.reference!=='string'||!Number.isSafeInteger(state.start)||state.start<0||!state.reference.length||typeof state.chrom!=='string')return null;
 const end=state.start+state.reference.length;if(!Number.isSafeInteger(end))return null;
 return {contigs:{[state.chrom]:end},minimums:{[state.chrom]:state.start},start:state.start,end};
}
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export async function importContentHash(value){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function createImportContext({workspaceId,revision,assembly,contigs,minimums,format,name,text,reference=null}){
 return {schema:IMPORT_CONTEXT_SCHEMA,workspaceId,revision,assembly:assembly||null,coordinatePolicy:assembly?'declared-assembly':'unresolved',format,name,textHash:await importContentHash(text),contigCatalogHash:await importContentHash(assembly?contigs:null),...(assembly==='custom'?{baselineMinimumsHash:await importContentHash(minimums)}:{}),...(format==='vcf'?{referenceBaselineHash:await importContentHash(reference)}:{})};
}
const recordsOf=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
// Primitive provenance labels have exactly two recognized values. Retain the
// historical RegExp coercion for legacy objects and other non-string inputs.
export function isUserImportSource(source){return typeof source==='string'?source==='User import'||source==='User VCF import':/^User (?:VCF )?import$/.test(source||'');}
export function isImportedTrack(track){return !!track?.importDataset||isUserImportSource(track?.source||'')||recordsOf(track).some(f=>isUserImportSource(f?.provenance?.source||''));}
export function importedRecordIdentity(track,feature){
 const strings=values=>[...new Set(values.filter(v=>typeof v==='string'&&v.trim()))];
 const variants=Array.isArray(feature?.details?.variantRecords)?feature.details.variantRecords:[];
 const assemblies=strings([track.importDataset?.context?.assembly,track.assembly,track.genome,track.scope?.assembly,track.sourceScope?.assembly,feature?.anchor?.assembly,feature?.assembly,feature?.genome,feature?.details?.transcriptModel?.genome,...variants.map(v=>v?.genome)]);
 const contigs=strings([track.contig,track.chrom,track.scope?.contig,track.sourceScope?.contig,feature?.anchor?.contig,feature?.contig,feature?.chrom,feature?.details?.chrom,feature?.details?.transcriptModel?.chrom,...variants.map(v=>v?.chrom)]);
 const anchor=feature?.anchor,start=anchor?.start0,end=anchor?.end0;
 const boundary=anchor?.kind==='boundary'&&start===end;
 const resolved=assemblies.length===1&&contigs.length===1&&track.importDataset?.context?.coordinatePolicy!=='unresolved'&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&(end>start||boundary)&&(!feature?.details?.variantRecords||Array.isArray(feature.details.variantRecords))&&variants.every(v=>v&&v.genome===assemblies[0]&&v.chrom===contigs[0]&&v.start===start&&v.end===end);
 return {resolved,assembly:assemblies.length===1?assemblies[0]:null,contig:contigs.length===1?contigs[0]:null,start,end};
}
/** Scientific consumers receive original source coordinates, never display maps. */
export function sourceScopedImportedTracks(tracks,scope){
 const input=tracks||[],imported=input.map(isImportedTrack);
 return sourceScopedClassifiedTracks(input,scope,imported);
}
// One invocation's positional snapshot only: no cross-call identity cache.
// Source filtering can remove the sole imported-provenance record, so callers
// must classify any CHANGED scoped track again before working-map projection.
function sourceScopedClassifiedTracks(tracks,scope,imported){
 const blockedDatasets=new Set(tracks.filter((track,index)=>imported[index]).filter(track=>recordsOf(track).some(f=>f.details?.variantRecords&&!importedRecordIdentity(track,f).resolved)).map(track=>track.importDataset?.id||track.id));
 return tracks.map((track,index)=>{
  if(!imported[index])return track;
  if(track.vcfDataset&&!track.features?.length){
   const compatible=track.assembly===scope.genome&&track.vcfDataset.contigs.includes(scope.chrom);
   const range=track.materializedRange;
   // A saved declaration may say ready before any viewport was materialized.
   // Lifecycle failures/loading are evidence, not an empty-result assertion.
   const materialized=range?.genome===scope.genome&&range?.chrom===scope.chrom&&Number.isSafeInteger(range.start)&&range.start>=0&&Number.isSafeInteger(range.end)&&range.end>=range.start;
   const declaredOnly=track.status===undefined||['ready','complete','empty'].includes(track.status)&&!materialized;
   return {...track,features:[],status:compatible?(declaredOnly?'waiting':track.status):'unavailable',error:compatible?track.error:'Compact genotype source belongs to another assembly/contig; original source remains stored.',sourceRecordCount:track.vcfDataset.recordCount};
  }
  const all=recordsOf(track);
  const features=all.flatMap(feature=>{const id=importedRecordIdentity(track,feature);if(blockedDatasets.has(track.importDataset?.id||track.id)||!id.resolved||id.assembly!==scope.genome||id.contig!==scope.chrom)return [];
   const {mappedSegments,referenceStart,referenceEnd,mappingStatus,...original}=feature;
   return [{...original,start:id.start,end:id.end}];});
  return {...track,features,status:features.length?track.status:'unavailable',error:features.length?track.error:'Imported source is unresolved or belongs to another assembly/contig. Original records remain stored.',sourceRecordCount:all.length};
 });
}
/** Presentation projection only; saved imported records are never rebased. */
export function projectImportedTracks(tracks,state){
 const input=tracks||[],imported=input.map(isImportedTrack);
 return sourceScopedClassifiedTracks(input,state,imported).map((track,index)=>{
  const remainsImported=track===input[index]?imported[index]:isImportedTrack(track);
  if(!remainsImported||state.browsingReference||!track.features.length)return track;
  const segments=state.sequenceRevision?.segments;
  const reference=state.sequenceRevision?.reference;
  const validMap=reference?.assembly===state.genome&&reference?.contig===state.chrom&&Array.isArray(segments)&&segments.every(s=>s&&Number.isSafeInteger(s.length)&&s.length>0&&(!s.orientation||s.orientation==='+')&&(s.referenceStart===null||Number.isSafeInteger(s.referenceStart)&&s.referenceStart>=0))&&segments.reduce((n,s)=>n+s.length,0)===state.sequence?.length;
  if(!validMap)return !state.sequenceRevision&&state.sequence===state.reference?track:{...track,features:[],status:'unavailable',error:'Working coordinate map unavailable; original imported records retained.'};
  return {...track,features:track.features.flatMap((feature,recordIndex)=>{
   const boundary=feature.anchor?.kind==='boundary'&&feature.start===feature.end;
   const mapped=boundary?projectSourceBoundary(state.sequenceRevision,feature.start,feature.anchor.affinity):null;
   const pieces=(boundary?(mapped?[mapped]:[]):projectReferenceInterval(state.sequenceRevision,feature.start,feature.end)).map(p=>({...p,start:p.start+state.start,end:p.end+state.start}));
   const sourceRecordId=feature.id||`${track.id}:source-record:${recordIndex}`;
   return pieces.map((piece,index)=>({...feature,id:pieces.length>1?`${sourceRecordId}:display:${index}`:sourceRecordId,sourceRecordId,referenceStart:feature.start,referenceEnd:feature.end,mappedSegments:[piece],start:piece.start,end:piece.end,mappingStatus:'source-evidence-mapped-to-draft'}));
  })};
 });
}
export function partitionImportedRecords(parsed,context,datasetId){
 if(parsed.vcfDataset)return [{id:`import-${datasetId}-vcf`,label:context.name||'Imported genotype dataset',kind:'custom',type:'vcf',assembly:context.assembly,source:'User import',sourceVersion:context.textHash,features:[],vcfDataset:{...parsed.vcfDataset,sourceSha256:context.textHash,context},vcfDatasetIdentity:context.textHash,status:context.assembly?'ready':'unavailable',warnings:parsed.warnings,sourceConvention:parsed.sourceConvention,importDataset:{id:datasetId,context,recordCount:parsed.recordCount,contigs:parsed.vcfDataset.contigs}}];
 const groups=new Map();for(const feature of parsed.records){const contig=feature.anchor?.contig||feature.chrom||feature.details?.chrom;if(!contig)throw new Error('Imported record has no retained contig identity.');if(!groups.has(contig))groups.set(contig,[]);groups.get(contig).push(feature);}
 return [...groups].map(([contig,features],index)=>({id:`import-${datasetId}-${index}`,label:`${context.name||'Imported intervals'} · ${contig}`,kind:'custom',type:context.format,assembly:context.assembly,contig,source:'User import',sourceVersion:context.textHash,features,status:context.assembly?'ready':'unavailable',error:context.assembly?undefined:'Assembly unresolved; records retained without genomic placement.',warnings:parsed.warnings,sourceConvention:parsed.sourceConvention,importDataset:{id:datasetId,context,recordCount:parsed.records.length,contigs:[...groups.keys()]}}));
}
