/** Classifier genotype preparation, never population-mixture inference. */
export const ANCESTRY_CLASSIFIER_INPUT_SCHEMA='biolens-ancestry-classifier-input/1';
export const classifierModelIdentity=model=>Object.fromEntries(['id','version','artifactSha256','validationSha256','paritySha256','markerOrderSha256'].map(key=>[key,model?.[key]]));
const identityMatches=(left,right)=>Object.keys(classifierModelIdentity(right)).every(key=>typeof left?.[key]==='string'&&left[key]===right[key]&&(key==='id'||key==='version'?left[key].trim():/^[a-f0-9]{64}$/.test(left[key])));
const contig=value=>typeof value==='string'?value.replace(/^chr/,''):value;

export function classifierQualityReview(value){
 if(!value||!['sourceRecordsSha256','exclusionsSha256'].every(key=>typeof value[key]==='string'&&/^[a-f0-9]{64}$/.test(value[key]))||!['recordCount','sampleRecordCount','excludedRecordCount'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0&&value[key]<=1000000)||value.recordCount>100000||value.sampleRecordCount!==value.recordCount+value.excludedRecordCount)return null;
 if(!Array.isArray(value.exclusionSummary)||value.exclusionSummary.length>20||!Array.isArray(value.exclusionPreview)||value.exclusionPreview.length>10||typeof value.exclusionSummaryTruncated!=='boolean'||typeof value.exclusionPreviewTruncated!=='boolean'||value.exclusionPreviewTruncated!==(value.excludedRecordCount>10))return null;
 const text=(item,max)=>typeof item==='string'&&item.length>0&&item.length<=max;
 if(value.exclusionSummary.some(item=>!item||!text(item.reason,200)||!Number.isSafeInteger(item.count)||item.count<=0)||new Set(value.exclusionSummary.map(item=>item.reason)).size!==value.exclusionSummary.length||value.exclusionPreview.some(item=>!item||item.id!==null&&!text(item.id,160)||!text(item.reason,200)))return null;
 const summarized=value.exclusionSummary.reduce((sum,item)=>sum+item.count,0);
 if(summarized>value.excludedRecordCount||!value.exclusionSummaryTruncated&&summarized!==value.excludedRecordCount||value.exclusionPreview.length!==Math.min(10,value.excludedRecordCount))return null;
 if(!Array.isArray(value.sources)||value.sources.length>100||value.sources.some(source=>!source||!text(source.sourceVersion,2000)||source.sourceTrack!==null&&!text(source.sourceTrack,200)))return null;
 return {sourceRecordsSha256:value.sourceRecordsSha256,recordCount:value.recordCount,sampleRecordCount:value.sampleRecordCount,excludedRecordCount:value.excludedRecordCount,exclusionsSha256:value.exclusionsSha256,exclusionSummary:value.exclusionSummary.map(({reason,count})=>({reason,count})),exclusionSummaryTruncated:value.exclusionSummaryTruncated,exclusionPreview:value.exclusionPreview.map(({id,reason})=>({id,reason})),exclusionPreviewTruncated:value.exclusionPreviewTruncated,sources:value.sources.map(({sourceVersion,sourceTrack})=>({sourceVersion,sourceTrack}))};
}

export function classifierGenotypeQC(input,metadata){
 const reject=(reason,qc={})=>({status:'UNKNOWN',reason,qc,dosages:null});
 if(input?.schema!==ANCESTRY_CLASSIFIER_INPUT_SCHEMA||!identityMatches(input.model,metadata.model))return reject('Model identity differs from the requested immutable classifier.');
 if(typeof input.sample!=='string'||!input.sample.trim())return reject('Choose a genotype sample explicitly.');
 if(!['hg19','GRCh37'].includes(input.assembly))return reject('Classifier requires compatible GRCh37 genotypes; builds are not silently lifted.');
 if(input.encoding==='ordered-dosages'){
  if(input.markerOrderSha256!==metadata.model.markerOrderSha256||! /^[a-f0-9]{64}$/.test(input.provenance?.sourceRecordsSha256||'')||!Array.isArray(input.dosages)||input.dosages.length!==23770||input.dosages.some(value=>!Number.isInteger(value)||value<0||value>3))return reject('Compact genotypes require exact declared marker order, source-record digest and 23,770 integer dosages.');
  if(['exclusionsSha256','sampleRecordCount','excludedRecordCount','exclusionSummary','exclusionPreview'].some(key=>Object.hasOwn(input.provenance,key))&&!classifierQualityReview(input.provenance))return reject('Compact exclusion quality-review provenance is inconsistent.');
  const matched=input.dosages.filter(value=>value!==3).length,qc={matchedMarkers:matched,totalMarkers:23770,missingMarkers:23770-matched,callRate:matched/23770,policy:'Declared fixed-panel ordered dosages; backend does not independently verify raw REF/ALT coordinates. Minimum 90% complete diploid calls.',encoding:'ordered-dosages',sourceRecordsSha256:input.provenance.sourceRecordsSha256};
  if(qc.callRate<.9)return reject('Insufficient compatible genotype marker coverage.',qc);
  return {status:'prepared',dosages:[...input.dosages],qc};
 }
 if(input.encoding!=null&&input.encoding!=='raw-genotypes')return reject('Unsupported genotype encoding.');
 if(!Array.isArray(input.genotypes)||input.genotypes.length>100000)return reject('Requires a bounded explicit genotype dataset.');
 if(!Array.isArray(metadata.markers)||metadata.markers.length!==23770)return reject('Classifier marker manifest is unavailable.');
 const index=new Map(metadata.markers.map((marker,row)=>[`${contig(marker.chrom)}:${marker.start}`,{...marker,row}]));
 if(index.size!==23770)return reject('Classifier marker coordinates are ambiguous.');
 const dosages=Array(23770).fill(3),seen=new Map();let ignored=0;
 for(const genotype of input.genotypes){
  if(!genotype||!Number.isSafeInteger(genotype.start)||genotype.start<0||typeof genotype.chrom!=='string')return reject('Malformed genotype coordinates.');
  const marker=index.get(`${contig(genotype.chrom)}:${genotype.start}`);if(!marker){ignored++;continue;}
  if(genotype.reference!==marker.reference||genotype.alternate!==marker.alternate)return reject('Literal REF/ALT mismatch at a classifier marker.');
  if(!Number.isInteger(genotype.dosage)||genotype.dosage<0||genotype.dosage>2||typeof genotype.sourceVersion!=='string'||!genotype.sourceVersion.trim())return reject('Requires complete diploid dosage and immutable genotype source version.');
  if(seen.has(marker.row)&&seen.get(marker.row)!==genotype.dosage)return reject('Conflicting duplicate genotype at a classifier marker.');
  seen.set(marker.row,genotype.dosage);dosages[marker.row]=genotype.dosage;
 }
 const qc={matchedMarkers:seen.size,totalMarkers:23770,missingMarkers:23770-seen.size,callRate:seen.size/23770,ignoredRecords:ignored,policy:'Literal build/REF/ALT, diploid ALT dosage, minimum 90% complete classifier markers; no strand flips or imputation.'};
 if(qc.callRate<.9)return reject('Insufficient compatible genotype marker coverage.',qc);
 return {status:'prepared',dosages,qc};
}

export function prepareClassifierInput(records,metadata,sample){
 const selected=(records||[]).filter(record=>record.genotype?.sample===sample),excluded=[];
 const genotypes=[];let incompatible=null;
 for(const record of selected){
  if(!['hg19','GRCh37'].includes(record.genome)){incompatible='Selected sample contains incompatible assembly records.';continue;}
  if(record.filter!=='PASS'||record.referenceMatch===false){excluded.push({id:record.id,reason:'Requires PASS and no known reference mismatch.'});continue;}
  const alleles=record.genotype.alleles;
  if(record.alternates?.length!==1||!Array.isArray(alleles)||alleles.length!==2||!alleles.every(value=>value===0||value===1)){excluded.push({id:record.id,reason:'Not a complete diploid biallelic genotype.'});continue;}
  genotypes.push({chrom:record.chrom,start:record.start,reference:record.reference,alternate:record.alternates[0],dosage:alleles[0]+alleles[1],sourceVersion:record.sourceVersion,sourceTrack:record.sourceTrack??null});
 }
 const input={schema:ANCESTRY_CLASSIFIER_INPUT_SCHEMA,model:classifierModelIdentity(metadata.model),sample,assembly:'hg19',genotypes,provenance:{sample,sampleRecordCount:selected.length,excluded,interpretation:'Categorical reference-panel classifier; confidence is not ancestry/admixture percentages.'}};
 const qc=incompatible?{status:'UNKNOWN',reason:incompatible,dosages:null}:classifierGenotypeQC(input,metadata);
 return {...qc,input:qc.status==='prepared'?input:null,excluded};
}

/** Compact only a literal-allele-QC'd snapshot; source bytes remain hash-bound. */
export async function packClassifierInput(input,metadata){
 const captured=structuredClone(input),prepared=classifierGenotypeQC(captured,metadata);
 if(prepared.status!=='prepared'||captured.encoding==='ordered-dosages')throw new Error(prepared.reason||'Raw allele-aware input required before packing.');
 const canonical=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([left],[right])=>left.localeCompare(right))):item);
 const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(captured.genotypes)));
 const sourceRecordsSha256=[...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,'0')).join('');
 const exclusions=captured.provenance?.excluded??[];
 if(!Array.isArray(exclusions)||exclusions.some(item=>!item||typeof item.reason!=='string'))throw new Error('Exclusion QC must retain declared record reasons.');
 const exclusionBytes=new TextEncoder().encode(canonical(exclusions));
 const exclusionDigest=await globalThis.crypto.subtle.digest('SHA-256',exclusionBytes);
 const exclusionsSha256=[...new Uint8Array(exclusionDigest)].map(value=>value.toString(16).padStart(2,'0')).join('');
 const counts=new Map();for(const item of exclusions)counts.set(item.reason,(counts.get(item.reason)||0)+1);
 const exclusionSummary=[...counts].sort(([left],[right])=>left.localeCompare(right)).slice(0,20).map(([reason,count])=>({reason:reason.slice(0,200),count}));
 const exclusionPreview=exclusions.slice(0,10).map(item=>({id:typeof item.id==='string'?item.id.slice(0,160):null,reason:item.reason.slice(0,200)}));
 const sampleRecordCount=captured.provenance?.sampleRecordCount??captured.genotypes.length+exclusions.length;
 if(!Number.isSafeInteger(sampleRecordCount)||sampleRecordCount!==captured.genotypes.length+exclusions.length)throw new Error('Original sample record count is inconsistent.');
 const sources=[...new Map(captured.genotypes.map(record=>[canonical({sourceVersion:record.sourceVersion,sourceTrack:record.sourceTrack??null}),{sourceVersion:record.sourceVersion,sourceTrack:record.sourceTrack??null}])).values()];
 if(sources.length>100)throw new Error('Compact provenance exceeds 100 declared source tracks; retain raw input.');
 const compact={schema:ANCESTRY_CLASSIFIER_INPUT_SCHEMA,encoding:'ordered-dosages',model:classifierModelIdentity(captured.model),sample:captured.sample,assembly:captured.assembly,markerOrderSha256:metadata.model.markerOrderSha256,dosages:prepared.dosages,provenance:{sourceRecordsSha256,recordCount:captured.genotypes.length,sampleRecordCount,excludedRecordCount:exclusions.length,exclusionsSha256,exclusionSummary,exclusionSummaryTruncated:counts.size>20,exclusionPreview,exclusionPreviewTruncated:exclusions.length>10,sources,preparation:'Literal allele/build/duplicate QC completed before packing; server receives declared fixed-panel order, not raw allele proof.',interpretation:'Categorical reference classifier; confidence is not admixture percentages.'}};
 if(new TextEncoder().encode(JSON.stringify(compact)).length>65536)throw new Error('Compact scientific input exceeds the 64KB policy bound; retain raw input.');
 if(!classifierQualityReview(compact.provenance))throw new Error('Compact quality-review metadata is inconsistent or exceeds its bounds.');
 return compact;
}
