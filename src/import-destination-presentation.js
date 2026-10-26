const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
/** Copy only: use parser totals and the exact prepared destination, never preview caps. */
export function importDestinationPresentation({format,preview=null,context=null,workspaceId,revision}){
 if(format==='fasta'){
  const total=Array.isArray(preview?.sequences)?preview.sequences.length:null;
  return {action:total===null?'Create workspaces from FASTA':`Create ${total} workspace${total===1?'':'s'}`,summary:total===null?'Each FASTA record creates a separate workspace after preview.':`Create ${total} separate workspace${total===1?'':'s'}, one per FASTA record.`};
 }
 if(format==='project')return {action:'Import 1 project workspace',summary:'Import the project as one separate workspace.'};
 const prepared=!!preview,id=prepared?context?.workspaceId:workspaceId,head=prepared?context?.revision:revision;
 const target=typeof id==='string'&&id?`Working workspace ID ${id} (workspace name unavailable)`:'Working workspace identity unavailable';
 const destination=`${target} · ${prepared?'reviewed':'current'} revision ${count(head)===null?'unavailable':head}.`;
 let total=null;
 if(preview){
  if(Object.hasOwn(preview,'recordCount'))total=count(preview.recordCount);
  else if(preview.vcfDataset)total=count(preview.vcfDataset.recordCount);
  else if(Array.isArray(preview.records))total=preview.records.length;
  if(preview.vcfDataset&&count(preview.recordCount)!==null&&count(preview.vcfDataset.recordCount)!==null&&preview.recordCount!==preview.vcfDataset.recordCount)total=null;
 }
 const records=total===null?'Evidence record count unavailable':`${total} evidence record${total===1?'':'s'}`;
 return {action:total===null?'Attach evidence records (count unavailable)':`Attach ${total} evidence record${total===1?'':'s'}`,summary:!format?`FASTA and project imports create separate workspaces. Interval and variant imports attach evidence to the working workspace. ${destination}`:`${records} ${prepared?'will attach':'attach after preview'} to this destination. ${destination}${format==='vcf'?' Variant evidence does not change working DNA.':''}`};
}
