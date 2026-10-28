import {validateReferenceOverviewCompleteness} from '../shared/reference-overview-completeness.js';
export function validateChromosomeOverview(value,{genome,chrom,size}){
  const interval=item=>item&&Number.isSafeInteger(item.start)&&Number.isSafeInteger(item.end)&&item.start>=0&&item.end>item.start&&item.end<=value.size;
  if(!value||value.genome!==genome||value.chrom!==chrom||!Number.isSafeInteger(value.size)||value.size<=0||(size!=null&&value.size!==size)||!Array.isArray(value.genes)||value.genes.length>4000||!value.genes.every(interval))throw Error('Gene annotation coordinates do not match this chromosome.');
  const bin=item=>item&&Number.isSafeInteger(item.start)&&Number.isSafeInteger(item.end)&&item.start>=0&&item.end>=item.start&&item.end<=value.size&&Number.isFinite(item.coverage)&&item.coverage>=0&&item.coverage<=1&&(item.start!==item.end||item.coverage===0)&&Number.isSafeInteger(item.geneCount)&&item.geneCount>=0;
  if(value.bins!==undefined&&(!Array.isArray(value.bins)||value.bins.length>4000||!value.bins.every(bin)))throw Error('Gene annotation coverage bins are invalid.');
  if(value.representativeLabels!==undefined&&(!Array.isArray(value.representativeLabels)||value.representativeLabels.length>32||!value.representativeLabels.every(interval)))throw Error('Gene annotation labels are invalid.');
  if(value.warnings!==undefined&&(!Array.isArray(value.warnings)||value.warnings.length>100||value.warnings.some(item=>typeof item!=='string'||item.length>2000)))throw Error('Gene annotation warnings are invalid.');
  return validateReferenceOverviewCompleteness(value);
}

