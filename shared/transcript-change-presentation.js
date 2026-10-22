/** Presentation identity is scoped to the owning comparison, not a genomic ID. */
export function transcriptChangePresentation(change,index=0){
 const valid=value=>value===null||Number.isSafeInteger(value)&&value>0;
 const mapped=Object.hasOwn(change,'baselineResidue')&&Object.hasOwn(change,'currentResidue')&&valid(change.baselineResidue)&&valid(change.currentResidue)&&(change.baselineResidue!==null||change.currentResidue!==null);
 if(mapped){
  const before=change.baselineResidue,after=change.currentResidue;
  return {key:JSON.stringify(['mapped',change.source||'CDS',before,after,change.alignment||'annotated-source']),label:before===null?`Inserted current residue ${after}`:after===null?`Baseline residue ${before} → deleted`:`Baseline residue ${before} → current residue ${after}`};
 }
 // Older saved results retain their original ordinal label; no cross-revision
 // correspondence is invented when their mapping metadata is unavailable.
 return {key:JSON.stringify(['legacy',change.source||'CDS',change.residue,index]),label:`Residue ${change.residue}`};
}
