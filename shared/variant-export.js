import {sequenceRevision} from './coordinate-model.js';
/** A valid single complex allele for one linear reference window, not inferred genotypes. */
function variantVcfPlan(state){
  const reference=state.reference,alternate=state.sequence,revision=sequenceRevision(state),mapping=revision.reference;
  if(state.genome==='custom'||!mapping||mapping.assembly!==state.genome||mapping.contig!==state.chrom||mapping.start!==state.start||mapping.length!==reference?.length)throw new Error('VCF export requires a verified reference window and matching reference mapping.');
  if(!/^[ACGT]+$/.test(reference)||!/^[ACGT]*$/.test(alternate))throw new Error('VCF export requires unambiguous A/C/G/T reference and alternate sequence.');
  let position=state.start,total=0;
  for(const segment of revision.segments){
    total+=segment.length;
    if(segment.orientation!=='+'||!Number.isSafeInteger(segment.length)||segment.length<=0)throw new Error('Rearranged or reversed sequence cannot be represented by this VCF exporter.');
    if(segment.referenceStart!==null){if(!Number.isSafeInteger(segment.referenceStart)||segment.referenceStart<position||segment.referenceStart+segment.length>state.start+reference.length)throw new Error('Nonlinear reference mapping cannot be exported as a simple VCF allele.');position=segment.referenceStart+segment.length;}
  }
  if(total!==alternate.length)throw new Error('Sequence length and reference mapping disagree.');
  if(reference===alternate)return {revision,allele:null};
  let prefix=0,suffix=0;
  while(prefix<Math.min(reference.length,alternate.length)&&reference[prefix]===alternate[prefix])prefix++;
  while(suffix<reference.length-prefix&&suffix<alternate.length-prefix&&reference[reference.length-1-suffix]===alternate[alternate.length-1-suffix])suffix++;
  let ref=reference.slice(prefix,reference.length-suffix),alt=alternate.slice(prefix,alternate.length-suffix),offset=prefix;
  if(!ref||!alt){
    if(offset>0){offset--;ref=reference[offset]+ref;alt=reference[offset]+alt;}
    else if(state.start===0&&suffix>0){const anchor=reference[reference.length-suffix];ref+=anchor;alt+=anchor;}
    else throw new Error('This boundary indel needs an additional verified reference flank before VCF export.');
    while(offset>0&&ref.at(-1)===alt.at(-1)){offset--;const anchor=reference[offset];ref=anchor+ref.slice(0,-1);alt=anchor+alt.slice(0,-1);}
    if(offset===0&&state.start>0&&ref.at(-1)===alt.at(-1))throw new Error('Repeat normalization reaches the loaded window boundary. Load more upstream reference before VCF export.');
  }
  return {revision,allele:{offset,ref,alt}};
}
// Same mapping and normalization decisions as download; no network acquisition
// or inferred genotype. Call only when the user reviews this artifact.
export function reviewVariantVcf(state){
  try{const {allele}=variantVcfPlan(state);return {kind:'vcf',compatible:true,hasDifference:allele!==null};}
  catch(error){return {kind:'vcf',compatible:false,error:error.message};}
}
export function exportVariantVcf(state){
  const {revision,allele}=variantVcfPlan(state),safe=value=>String(value).replace(/[\r\n<>\s]/g,'_');
  const lines=['##fileformat=VCFv4.3',`##reference=${safe(state.genome)}`,`##contig=<ID=${safe(state.chrom)}>`,
    '##source=BioLens_working_copy',
    '##BioLensExport="One complex allele for the loaded linear reference window; no sample genotype or biological validation inferred."',
    `##BioLensRevision=${safe(revision.id)}`,'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'];
  if(allele)lines.push([safe(state.chrom),state.start+allele.offset+1,'.',allele.ref,allele.alt,'.','.','.'].join('\t'));
  return lines.join('\n')+'\n';
}
