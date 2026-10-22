import {compactEmptyQueryMessage} from './compact-query-presentation.js';
import {normalizeBigGenePred} from './biggene-pred.js';
// Versioned source semantics shared by the broker, imports, and both renderers.
export const EVIDENCE_VERSION = 1;
const restTypes = new Set('altGraphX barChart bigBarChart bed bigBed bigChain bigGenePred bigLolly bigNarrowPeak bigMethyl bigMaf bigNet bigPsl bigWig chain ctgPos expRatio factorSource genePred gvf interact bigInteract narrowPeak netAlign peptideMapping pgSnp psl rmsk wiggle wig'.split(' '));
export function trackCompatibility(track) {
  const type = String(track.type || '').split(/\s+/)[0];
  const family = /^(genePred|bigGenePred)$/.test(type) ? 'gene' : /^(bigWig|wig|wiggle)$/.test(type) ? 'signal' : /^(bed|bigBed|bigNarrowPeak|narrowPeak|bigMethyl|bigLolly|barChart|bigBarChart|factorSource|gvf|pgSnp)$/.test(type) ? 'interval' : null;
  return { version:EVIDENCE_VERSION, discoverable:true, accessible:restTypes.has(type)?'unverified':'unsupported',
    adapter:family?'ucsc-rest-v1':null, renderer:family, interactions:family?['select','inspect','frame']:[],
    sourceVersion:track.version || track.dataVersion || 'not supplied', state:family?'available':'unsupported',
    failureReason:family?null:restTypes.has(type)?'Source is accessible, but coordinate semantics require a specialized adapter.':'No supported access adapter for this source format.' };
}
export function finiteSignal(value) {
  return value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}
export function evidenceCoverageLabel(track) {
  if(['waiting','loading'].includes(track.status))return 'Loading evidence; coverage not yet evaluated';
  if(track.status==='retrying')return 'Retrying evidence; retained observations may be incomplete';
  if(track.status==='cancelled')return 'Evidence request cancelled; coverage not evaluated';
  if(track.status==='failed')return `Failed: ${track.error||'source unavailable'}; coverage unknown`;
  if(['unavailable','unsupported'].includes(track.status))return `${track.status}: ${track.error||'source adapter unavailable'}`;
  if(track.status==='partial'||track.truncated||track.completeness?.complete===false)return 'Partial coverage; missing observations are not evaluated absence';
  const query=compactEmptyQueryMessage(track);if(query)return query;
  if(track.vcfDataset&&!track.features?.length)return 'Coverage unresolved · no loaded records';
  return track.features?.length?'':'No returned observations in the displayed interval';
}
function canonical(value) {
  return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))) : item);
}
export function recordFingerprint(value) {
  // Deterministic identity across overlapping requests, independent of row order.
  let a=2166136261,b=5381;
  for(const c of canonical(value)){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0);}
  return (a>>>0).toString(16)+(b>>>0).toString(16);
}
export function normalizeEvidence(row, context, occurrence=0) {
  const start=Number(row.chromStart??row.txStart??row.start),end=Number(row.chromEnd??row.txEnd??row.end);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start)return null;
  const strand=['+','-'].includes(row.strand)?row.strand:'.';
  const id=`${context.assembly}:${context.track}:${recordFingerprint(row)}:${occurrence}`;
  const structuralAnnotation=String(context.format||'').split(/\s+/)[0]==='bigGenePred'?normalizeBigGenePred(row,context):null;
  return {id,start,end,name:row.name2||row.geneName||row.name||context.track,strand,
    ...(structuralAnnotation?{structuralAnnotation}:{}),
    value:finiteSignal(row.value??row.score),details:row,
    geometry:context.family||'interval',
    anchor:{kind:start===end?'boundary':'interval',assembly:context.assembly,contig:context.chrom,revision:context.sourceVersion||'reference',coordinateDomain:'reference',start0:start,end0:end,strand,sample:context.sample||null},
    provenance:{source:context.source||'UCSC',track:context.track,sourceVersion:context.sourceVersion||'not supplied',coordinateConvention:'0-based-half-open',sample:context.sample||null,fetchedAt:context.fetchedAt||null},
    measurement:{units:context.units||'not supplied',transformation:'none',missing:finiteSignal(row.value??row.score)===null},
  };
}
