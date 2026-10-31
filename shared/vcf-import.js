import {normalizeEvidence,recordFingerprint} from './evidence.js';
import {createVcfSourceDataset} from './vcf-source-dataset.js';
export const VCF_IMPORT_LIMITS=Object.freeze({inputBytes:10_000_000,sampleVariantRecords:100000,rows:100000,normalizedBytes:128_000_000,samples:100});
/** VCF4 GT/PS small-allele adapter. PSL/mixed phase and structural alleles are
 * retained for review, not silently converted to a constructed haplotype. */
export function parseVcfImport(text,options={}){
  const fail=(message,line)=>{throw new Error(`${line?`Line ${line}: `:''}${message}`);};
  if(!options.assembly&&!options.allowUnresolved)fail('Choose the reference assembly before importing VCF.');
  if(typeof text!=='string'||new TextEncoder().encode(text).length>VCF_IMPORT_LIMITS.inputBytes)fail('VCF input exceeds the 10 MB UTF8 byte bound.');
  const encodedSize=value=>new TextEncoder().encode(JSON.stringify(value)).length;
  let normalizedBytes=0;
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),sourceVersion=recordFingerprint(text),variants=[],records=[],warnings=[];let header=null,version=null;
  const headerLine=lines.find(line=>line.startsWith('#CHROM\t')),estimatedSamples=Math.max(1,(headerLine?.split('\t').length||9)-9),estimatedRows=lines.reduce((count,line)=>count+(!line.startsWith('#')&&!!line.trim()?1:0),0);
  if(estimatedRows>VCF_IMPORT_LIMITS.rows||estimatedRows*estimatedSamples>VCF_IMPORT_LIMITS.sampleVariantRecords)fail('VCF import exceeds100000 sample-variant records.');
  const compact=options.vcfStorage!=='expanded'&&!options.vcfRange&&(options.vcfStorage==='compact'||estimatedRows*estimatedSamples>10000),contigSet=new Set();let variantCount=0,recordCount=0,sourceOrdinal=0;
  for(const [index,line] of lines.entries()){
    if(!line.trim())continue;
    if(line.startsWith('##fileformat=')){if(version)fail('Duplicate VCF fileformat.',index+1);version=line.slice(13);if(!/^VCFv4\.[1-5]$/.test(version))fail('Supported VCF versions are4.1–4.5.',index+1);continue;}
    if(line.startsWith('##'))continue;
    if(line.startsWith('#')){if(!line.startsWith('#CHROM\t')||header)fail('Invalid or duplicate VCF column header.',index+1);header=line.slice(1).split('\t');if(header.slice(0,8).join(',')!=='CHROM,POS,ID,REF,ALT,QUAL,FILTER,INFO'||header.length===9||header.length>9&&header[8]!=='FORMAT'||header.slice(9).some(sample=>!sample.trim())||new Set(header.slice(9)).size!==header.slice(9).length)fail('Invalid VCF fixed fields or sample columns.',index+1);continue;}
    if(!version||!header)fail('VCF requires fileformat and column headers before records.',index+1);
    const f=line.split('\t');if(f.length!==header.length)fail('VCF row does not match header column count.',index+1);
    const [sourceChrom,pos,id,ref,alt,qual,filter,info]=f,start=Number(pos)-1,end=start+ref.length;
    let chrom=sourceChrom;
    // Explicit standard human chromosome synonyms only. Exact declared contigs
    // win; no custom/alternate-contig guessing and no coordinate liftover.
    if(options.contigs&&!Object.hasOwn(options.contigs,chrom)&&['hg19','hg38'].includes(options.assembly)&&/^(?:[1-9]|1\d|2[0-2]|X|Y)$/.test(chrom)&&Object.hasOwn(options.contigs,`chr${chrom}`))chrom=`chr${chrom}`;
    if(!chrom||/\s/.test(chrom)||!/^\d+$/.test(pos)||!Number.isSafeInteger(start)||start<0||!ref||! /^[ACGTN]+$/i.test(ref))fail('Unsupported VCF contig, POS, or REF.',index+1);
    if(options.contigs&&(!Number.isSafeInteger(options.contigs[chrom])||end>options.contigs[chrom]))fail('VCF interval is outside the selected assembly contig.',index+1);
    if(options.minimums&&start<options.minimums[chrom])fail('VCF interval precedes original baseline.',index+1);
    contigSet.add(chrom);
    const originalOrdinal=sourceOrdinal++;
    if(options.vcfRange&&(chrom!==options.vcfRange.chrom||end<=options.vcfRange.start||start>=options.vcfRange.end))continue;
    if(qual!=='.'&&(!Number.isFinite(Number(qual))||Number(qual)<0))fail('Invalid VCF QUAL.',index+1);
    const alternates=alt==='.'?[]:alt.split(','),formats=f[8]?.split(':')||[];
    if(new Set(formats).size!==formats.length||formats.includes('GT')&&formats[0]!=='GT')fail('VCF FORMAT keys must be distinct with GT first when present.',index+1);
    const samples=header.slice(9);if(samples.length>VCF_IMPORT_LIMITS.samples)fail('VCF import supports at most100 samples.',index+1);
    const normalized=[];
    for(const [sampleIndex,sample] of (samples.length?samples:[null]).entries()){
      const values=sample?f[sampleIndex+9].split(':'):[],fields=Object.fromEntries(formats.map((key,i)=>[key,values[i]??'.']));if(values.length>formats.length)fail('Too many sample FORMAT values.',index+1);
      const gt=fields.GT||'.',diagnostics=[];
      if(!/^[|/]?(?:\d+|\.)(?:[|/](?:\d+|\.))*$/.test(gt))fail('Malformed GT allele syntax.',index+1);
      const bare=gt.replace(/^[|/]/,''),alleles=bare.split(/[|/]/).map(value=>value==='.'?null:Number(value)),separators=gt.match(/[|/]/g)||[];
      if(alleles.length>8||alleles.some(value=>value!==null&&(!Number.isSafeInteger(value)||value>alternates.length)))fail('GT allele index or ploidy is unsupported.',index+1);
      const phased=separators.length>0&&separators.every(separator=>separator==='|');
      let phaseSet=null;if(fields.PS!==undefined&&fields.PS!=='.'){if(!/^\d+$/.test(fields.PS)||Number(fields.PS)>2147483647)fail('PS must be a non-negative32-bit integer.',index+1);if(phased)phaseSet=fields.PS;}
      if(phased&&!formats.includes('PS'))phaseSet='vcf-default-phased-set';
      if(formats.includes('PSL'))diagnostics.push('PSL per-allele phase sets require a separate adapter; no joint haplotype inferred.');
      if(separators.includes('|')&&separators.includes('/'))diagnostics.push('Partially phased genotype retained as separate alternatives.');
      if(alleles.some(value=>value===null))diagnostics.push('Missing genotype allele; interpretation unresolved.');
      if(!sample)diagnostics.push('No sample genotype; allele alternatives are not assigned to a haplotype.');
      if(!/^[ACGT]+$/i.test(ref)||alternates.some(value=>! /^[ACGT]+$/i.test(value)))diagnostics.push('Symbolic, breakend, spanning-deletion or ambiguous allele retained for review; no DNA invented.');
      const variant={id:id==='.'?`${chrom}:${pos}:${sample||'no-sample'}:${index}`:id,recordId:id,genome:options.assembly,chrom,start,end,reference:ref.toUpperCase(),alternates:alternates.map(value=>/^[ACGTN]+$/i.test(value)?value.toUpperCase():value),genotype:{sample,alleles,phased:phased&&!formats.includes('PSL'),phaseSet:formats.includes('PSL')?null:phaseSet,phaseSource:sourceVersion,rawGT:gt,rawPS:fields.PS??null},sourceVersion,format:'vcf',formatVersion:version,filter,quality:qual==='.'?null:Number(qual),info,sourceFields:f,sampleFields:fields,diagnostics,status:diagnostics.length?'review':'parsed'};
      if(chrom!==sourceChrom)variant.coordinateNormalization={sourceContig:sourceChrom,contig:chrom,policy:'Standard human autosome/X/Y UCSC chr-prefix synonym; positions and alleles unchanged, not liftover.'};
      variant.referenceMatch=null;
      variant.referenceCheck={status:'unevaluated',reason:'No matching immutable reference baseline is available.'};
      const baseline=options.reference;
      if(options.assembly&&baseline?.genome===options.assembly&&baseline.chrom===chrom&&typeof baseline.sequence==='string'&&Number.isSafeInteger(baseline.start)){
        const offset=start-baseline.start;
        variant.referenceCheck.baseline={genome:baseline.genome,chrom:baseline.chrom,start:baseline.start,end:baseline.start+baseline.sequence.length};
        if(offset>=0&&offset+ref.length<=baseline.sequence.length){
          const expected=baseline.sequence.slice(offset,offset+ref.length).toUpperCase();
          if(/^[ACGT]+$/.test(expected)&&/^[ACGT]+$/i.test(ref)){
            variant.referenceMatch=expected===ref.toUpperCase();
            variant.referenceCheck.status=variant.referenceMatch?'match':'mismatch';
            variant.referenceCheck.reason=variant.referenceMatch?'REF matches original reference baseline.':'Reference allele mismatch in supplied baseline.';
            if(!variant.referenceMatch){variant.status='review';variant.diagnostics.push(variant.referenceCheck.reason);}
          }else variant.referenceCheck.reason='Ambiguous reference symbols; exact allele check unevaluated.';
        }else variant.referenceCheck.reason='Record lies outside original reference baseline coverage.';
      }
      if(variantCount>=VCF_IMPORT_LIMITS.sampleVariantRecords)fail('VCF import exceeds100000 sample-variant records.',index+1);
      normalizedBytes+=encodedSize(variant);if(normalizedBytes>VCF_IMPORT_LIMITS.normalizedBytes)fail('VCF normalized genotype data exceeds the 128 MB byte budget.',index+1);
      normalized.push(variant);variantCount++;if(!compact||variants.length<100)variants.push(variant);
    }
    if(recordCount>=VCF_IMPORT_LIMITS.rows)fail('VCF import exceeds100000 variant rows.',index+1);
    if(options.vcfVariantsOnly){recordCount++;continue;}
    const row={chrom,chromStart:start,chromEnd:end,name:id==='.'?`${chrom}:${pos} ${ref}>${alt}`:id,variantRecords:normalized,sourceFields:f},record=normalizeEvidence(row,{assembly:options.assembly,chrom,track:options.name||'import-vcf',source:'User VCF import',sourceVersion,family:'interval'},originalOrdinal);
    normalizedBytes+=encodedSize(record);if(normalizedBytes>VCF_IMPORT_LIMITS.normalizedBytes)fail('VCF normalized genotype data exceeds the 128 MB byte budget.',index+1);
    recordCount++;if(!compact||records.length<100)records.push(record);
  }
  if(!records.length&&!options.vcfRange&&!options.vcfVariantsOnly)fail('No VCF records found.');
  warnings.push('Genotypes retain sample and GT/PS phase. Fully phased GT without PS uses the VCF-defined same-file/sample/contig default phase set; missing PS values, PSL and partial phase remain unresolved or separate. Assembly is explicitly selected, not inferred.','VCF rows do not modify DNA; reference mismatches and unsupported alleles require review.');
  const aliases=[...new Map(variants.filter(variant=>variant.coordinateNormalization).map(variant=>[variant.coordinateNormalization.sourceContig,variant.coordinateNormalization])).values()];
  if(aliases.length)warnings.push(`Declared standard human contig synonyms normalized: ${aliases.map(alias=>`${alias.sourceContig} -> ${alias.contig}`).join(', ')}. Original VCF fields retained; no liftover.`);
  return {format:'vcf',formatVersion:version,assembly:options.assembly,records,variants,recordCount,variantCount,...(compact?{vcfDataset:createVcfSourceDataset(text,options,{recordCount,variantCount,samples:header.slice(9),contigs:[...contigSet]})}:{}),samples:header.slice(9),coordinateConvention:'0-based-half-open',sourceConvention:'1-based POS with literal REF allele length',sourceVersion,warnings};
}
