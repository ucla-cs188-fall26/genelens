import {recordFingerprint} from './evidence.js';
import {importContentHash} from './import-source-context.js';
import {VCF_SOURCE_SCHEMA,VCF_PARSER_VERSION} from './vcf-source-contract.js';
export {VCF_SOURCE_SCHEMA,VCF_PARSER_VERSION} from './vcf-source-contract.js';
export function createVcfSourceDataset(text,options,metadata){
 return {schema:VCF_SOURCE_SCHEMA,parserVersion:VCF_PARSER_VERSION,sourceVersion:recordFingerprint(text),sourceChunks:text.match(/[\s\S]{1,250000}/g)||[],options:structuredClone({assembly:options.assembly??null,allowUnresolved:!!options.allowUnresolved,name:options.name??'import-vcf',contigs:options.contigs??null,minimums:options.minimums??null,reference:options.reference??null}),...metadata};
}
export function vcfSourceText(dataset){
 if(dataset?.schema!==VCF_SOURCE_SCHEMA||dataset.parserVersion!==VCF_PARSER_VERSION||!Array.isArray(dataset.sourceChunks)||!dataset.sourceChunks.length||dataset.sourceChunks.length>40||dataset.sourceChunks.some(chunk=>typeof chunk!=='string'||chunk.length>250000))throw new Error('Unsupported or oversized compact VCF source.');
 const text=dataset.sourceChunks.join('');
 if(new TextEncoder().encode(text).length>10000000||recordFingerprint(text)!==dataset.sourceVersion)throw new Error('Compact VCF source identity changed.');
 if(!Array.isArray(dataset.samples)||dataset.samples.length>100||new Set(dataset.samples).size!==dataset.samples.length||!Number.isSafeInteger(dataset.variantCount)||dataset.variantCount<1||dataset.variantCount>100000||!Number.isSafeInteger(dataset.recordCount)||dataset.recordCount<1||dataset.recordCount>100000)throw new Error('Compact VCF shape is invalid.');
 const options=dataset.options;
 if(!options||typeof options!=='object'||Array.isArray(options)||options.assembly!==null&&(typeof options.assembly!=='string'||! /^[\w.-]{1,80}$/.test(options.assembly))||typeof options.allowUnresolved!=='boolean'||typeof options.name!=='string'||options.name.length>120)throw new Error('Compact VCF normalization context is invalid.');
 for(const values of [options.contigs,options.minimums])if(values!==null&&(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>1000||Object.entries(values).some(([key,value])=>!key||key.length>200||!Number.isSafeInteger(value)||value<0)))throw new Error('Compact VCF contig context exceeds bounds.');
 const reference=options.reference;if(reference!==null&&(!reference||reference.genome!==options.assembly||typeof reference.chrom!=='string'||!Number.isSafeInteger(reference.start)||reference.start<0||typeof reference.sequence!=='string'||reference.sequence.length>100000||!/^[ACGTRYSWKMBDHVN]*$/i.test(reference.sequence)))throw new Error('Compact VCF immutable reference baseline is invalid.');
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/),header=lines.find(line=>line.startsWith('#CHROM\t'))?.split('\t'),samples=header?.slice(9)||[],rows=lines.filter(line=>line.trim()&&!line.startsWith('#')).length;
 if(JSON.stringify(samples)!==JSON.stringify(dataset.samples)||rows!==dataset.recordCount||rows*Math.max(1,samples.length)!==dataset.variantCount)throw new Error('Compact VCF declared counts or samples differ from source.');
 const contigs=[...new Set(lines.filter(line=>line.trim()&&!line.startsWith('#')).map(line=>{let chrom=line.split('\t',1)[0];if(options.contigs&&!Object.hasOwn(options.contigs,chrom)&&['hg19','hg38'].includes(options.assembly)&&/^(?:[1-9]|1\d|2[0-2]|X|Y)$/.test(chrom)&&Object.hasOwn(options.contigs,`chr${chrom}`))chrom=`chr${chrom}`;return chrom;}))];
 if(JSON.stringify(dataset.contigs)!==JSON.stringify(contigs))throw new Error('Compact VCF contig metadata differs from original normalized source.');
 return text;
}

export async function verifyVcfSourceDataset(dataset){
 const text=vcfSourceText(dataset),context=dataset.context;
 if(context?.schema!=='biolens-import-context/1'||context.format!=='vcf'||context.assembly!==dataset.options.assembly||context.name!==dataset.options.name||dataset.sourceSha256!==context.textHash||await importContentHash(text)!==context.textHash||await importContentHash(dataset.options.assembly?dataset.options.contigs:null)!==context.contigCatalogHash||await importContentHash(dataset.options.reference)!==context.referenceBaselineHash||dataset.options.assembly==='custom'&&await importContentHash(dataset.options.minimums)!==context.baselineMinimumsHash)throw new Error('Compact VCF cryptographic source/context identity differs.');
 return text;
}
