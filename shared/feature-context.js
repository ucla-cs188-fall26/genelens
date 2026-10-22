import {isImportedTrack} from './import-source-context.js';
// Ordinary source records are not saved annotations. Preserve their supplied
// locus, and use the displayed locus only when no identity was supplied.
export function resolveFeatureContext(feature,current){
 if(!feature)return {status:'unavailable',reason:'No feature is selected.'};
 const reference=feature.anchor?.domain==='reference'?feature.anchor:null;
 const declared=(keys,fallback)=>{const key=keys.find(key=>Object.hasOwn(feature,key));return key?feature[key]:fallback;};
 const tracks=typeof feature.track==='string'&&feature.track.length?(current?.tracks||[]).filter(track=>track.id===feature.track):[];
 const fallback=(keys,currentValue)=>{
  if(tracks.length>1)return {ambiguous:true};
  const track=tracks[0],values=keys.map(read=>read(track)).filter(value=>value!==undefined);
  return new Set(values).size>1?{ambiguous:true}:values.length?values[0]:currentValue;
 };
 const genome=reference?reference.assembly:declared(['genome','assembly'],fallback([t=>t?.genome,t=>t?.assembly,t=>t?.scope?.assembly,t=>t?.sourceScope?.assembly],current?.genome));
 const chrom=reference?reference.contig:declared(['chrom','contig'],fallback([t=>t?.chrom,t=>t?.contig,t=>t?.scope?.contig,t=>t?.sourceScope?.contig],current?.chrom));
 if(genome?.ambiguous||chrom?.ambiguous)return {status:'unavailable',reason:'This feature has ambiguous source track identity.'};
 const start=reference?reference.start:feature.start,end=reference?reference.end:feature.end;
 if(![genome,chrom].every(value=>typeof value==='string'&&value.length>0))return {status:'unavailable',reason:'This feature has no usable reference identity.'};
 const boundary=feature.anchor?.kind==='boundary'&&start===end&&feature.anchor.start0===feature.anchor.end0&&Number.isSafeInteger(feature.anchor.start0);
 // Imported display records are verified against their reconstructed projection
 // by featureWorkingRange; their current positions differ from source rows.
 if(boundary&&feature.track&&!isImportedTrack(tracks[0])){
  const records=tracks.length===1&&Array.isArray(tracks[0].features)?tracks[0].features:[];
  const matches=records.filter(record=>record.id===feature.id&&record.start===feature.start&&record.end===feature.end);
  if(matches.length!==1||JSON.stringify(matches[0].anchor)!==JSON.stringify(feature.anchor)||['genome','assembly'].some(key=>feature[key]!==undefined&&feature[key]!==feature.anchor.assembly)||['chrom','contig'].some(key=>feature[key]!==undefined&&feature[key]!==feature.anchor.contig))return {status:'unavailable',reason:'This boundary has no matching canonical source identity.'};
 }
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||!(end>start||boundary)||end>5e9)return {status:'unavailable',reason:'This feature has no usable genomic interval.'};
 const domain=feature.domain??feature.anchor?.domain??(genome==='custom'||['Selection','Base pair'].includes(feature.kind)?'project':'reference');
 if(!['project','reference'].includes(domain))return {status:'unavailable',reason:'This feature has no supported coordinate mapping. Inspect its original source rather than opening an inferred interval.'};
 const external=domain==='reference'&&genome!=='custom';
 // Project/source names come from supported custom loads and may contain FASTA
 // separators or exceed browser-navigation identifiers. Only genuine reference
 // navigation uses that policy; local opening separately verifies the actual
 // working document's identity and bounds.
 if(external&&![genome,chrom].every(value=>/^[\w.-]{1,80}$/.test(value)))return {status:'unavailable',reason:'This feature has no usable reference identity.'};
 return {status:'available',genome,chrom,start,end,domain,external,...(boundary?{boundary:true}:{}),
  ucscURL:external&&!boundary?(feature.url||`https://genome.ucsc.edu/cgi-bin/hgTracks?db=${encodeURIComponent(genome)}&position=${encodeURIComponent(chrom)}:${start+1}-${end}`):null};
}
