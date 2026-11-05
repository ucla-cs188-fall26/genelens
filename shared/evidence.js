import {compactEmptyQueryMessage} from './compact-query-presentation.js';
import {normalizeBigGenePred} from './biggene-pred.js';
// Versioned source semantics shared by the broker, imports, and both renderers.
export const EVIDENCE_VERSION = 1;
const restTypes = new Set('altGraphX barChart bigBarChart bed bigBed bigChain bigDbSnp bigGenePred bigLolly bigNarrowPeak bigMethyl bigMaf bigNet bigPsl bigWig chain ctgPos expRatio factorSource genePred gvf interact bigInteract narrowPeak netAlign peptideMapping pgSnp psl rmsk wiggle wig'.split(' '));
export function trackCompatibility(track) {
  const type = String(track.type || '').split(/\s+/)[0];
  const family = /^(genePred|bigGenePred)$/.test(type) ? 'gene' : /^(bigWig|wig|wiggle)$/.test(type) ? 'signal' : /^(bed|bigBed|bigDbSnp|bigNarrowPeak|narrowPeak|bigMethyl|bigLolly|barChart|bigBarChart|factorSource|gvf|pgSnp)$/.test(type) ? 'interval' : null;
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
function canonicalSlow(value) {
  return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))) : item);
}
// Source rows are flat objects sharing a few key sets, so the sorted key order is
// remembered per key set. Output equals canonicalSlow; anything else (nesting,
// index-like keys whose object order JavaScript fixes) takes the slow path.
const sortedKeyOrders=new Map();
function canonical(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.toJSON==='function')return canonicalSlow(value);
  const keys=Object.keys(value),signature=keys.join('\u0000');
  let order=sortedKeyOrders.get(signature);
  if(!order){
    if(keys.some(key=>/^(?:0|[1-9]\d*)$/.test(key)))return canonicalSlow(value);
    if(sortedKeyOrders.size>=256)sortedKeyOrders.clear();
    sortedKeyOrders.set(signature,order=[...keys].sort((a,b)=>a.localeCompare(b)));
  }
  let text='{';
  for(const key of order){
    const item=value[key],type=typeof item;
    if(item===undefined||type==='function'||type==='symbol')continue;
    if(type==='object'&&item!==null||type==='bigint')return canonicalSlow(value);
    text+=(text.length>1?',':'')+JSON.stringify(key)+':'+JSON.stringify(item);
  }
  return text+'}';
}
export function recordFingerprint(value) {
  // Deterministic identity across overlapping requests, independent of row order.
  // Hashes the first UTF-16 unit of each code point (as iterating the string does).
  let a=2166136261,b=5381;
  const text=canonical(value);
  for(let i=0;i<text.length;i++){
    const code=text.charCodeAt(i);
    if(code>=0xd800&&code<=0xdbff&&i+1<text.length){const next=text.charCodeAt(i+1);if(next>=0xdc00&&next<=0xdfff)i++;}
    a=Math.imul(a^code,16777619);b=Math.imul(b,33)^code;
  }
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
