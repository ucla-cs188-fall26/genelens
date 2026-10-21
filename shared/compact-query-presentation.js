import {VCF_SOURCE_SCHEMA,VCF_PARSER_VERSION} from './vcf-source-contract.js';
export const COMPACT_QUERY_SCHEMA='biolens-local-vcf-query/1';

/** A recorded source-query outcome, never a working-coordinate coverage claim. */
export function compactEmptyQueryMessage(track,scope){
 const receipt=track?.localQuery,source=track?.vcfDataset,range=track?.materializedRange;
 if(track?.status!=='ready'||track.error||track.truncated||track.partial||track.viewportCoverage?.partial||track.completeness?.complete===false||track.features?.length||!source||!receipt||receipt.schema!==COMPACT_QUERY_SCHEMA||receipt.returnedRecords!==0||receipt.partial!==false||receipt.truncated!==false)return '';
 if(source.schema!==VCF_SOURCE_SCHEMA||source.parserVersion!==VCF_PARSER_VERSION||source.context?.schema!=='biolens-import-context/1'||source.context?.format!=='vcf'||typeof source.sourceVersion!=='string'||! /^[a-f0-9]{2,16}$/.test(source.sourceVersion))return '';
 if(typeof receipt.sourceSha256!=='string'||! /^[a-f0-9]{64}$/.test(receipt.sourceSha256)||receipt.sourceSha256!==source.sourceSha256||receipt.sourceSha256!==source.context?.textHash||receipt.parserVersion!==source.parserVersion||receipt.sourceVersion!==source.sourceVersion)return '';
 if(!Array.isArray(receipt.warnings)||receipt.warnings.length>32||receipt.warnings.some(warning=>typeof warning!=='string'||warning.length>4096))return '';
 if(typeof receipt.genome!=='string'||!receipt.genome||receipt.genome.length>256||typeof receipt.chrom!=='string'||!receipt.chrom||receipt.chrom.length>256||receipt.genome!==track.assembly||receipt.genome!==source.options?.assembly||receipt.genome!==source.context?.assembly||!Array.isArray(source.contigs)||!source.contigs.includes(receipt.chrom))return '';
 if(receipt.domain!==(receipt.genome==='custom'?'project-source':'reference')||!Number.isSafeInteger(receipt.start)||receipt.start<0||!Number.isSafeInteger(receipt.end)||receipt.end<=receipt.start||receipt.end>5e9)return '';
 if(!range||range.genome!==receipt.genome||range.chrom!==receipt.chrom||range.start!==receipt.start||range.end!==receipt.end)return '';
 if(scope&&(scope.genome!==receipt.genome||scope.chrom!==receipt.chrom))return '';
 return `Local VCF query returned no records for ${receipt.genome} ${receipt.chrom}:[${receipt.start},${receipt.end}) (${receipt.domain} coordinates). Current display coverage and genome-wide absence are not established. Parser advisories retained: ${receipt.warnings.length}.`;
}
