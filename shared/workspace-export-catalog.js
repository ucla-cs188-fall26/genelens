import {projectExportState} from './project-fasta.js';

export const workspaceExportGroups=Object.freeze(['Workspace','Selected evidence','Sequence','Analysis run','Recovery originals']);

// Describes existing producers. This function never downloads, acquires remote
// evidence, validates biological suitability, or substitutes browsing DNA.
export function describeWorkspaceExports({work,historyIndex=null,draft=null}={}){
 const state=projectExportState(work,historyIndex),historical=historyIndex!==null;
 const scope={workspaceId:work.id,revision:historical?historyIndex:work.revision,historyIndex,
  assembly:state.genome??null,contig:state.chrom??null,start:state.start??null,length:state.sequence.length,domain:'working-construct'};
 const localDraft=draft?.owner===work.id;
 const savedLabel=historical?`Historical working construct · revision ${historyIndex}`:`Saved working construct · revision ${work.revision}`;
 const row=(id,group,label,format,filename,description)=>Object.freeze({id,group,label,format,filename,scope:Object.freeze({...scope}),description});
 return Object.freeze([
  row('export.workspace','Workspace','Workspace archive','JSON','biolens-workspace.json',
   `Full recorded workspace through revision ${work.revision}; ${historical?`viewed historical revision ${historyIndex}`:'current viewed state'}. ${localDraft?'Includes the retained local DNA draft as unapplied data.':'No retained local DNA draft is included.'} Recorded inputs/results, checksums and evidence snapshots are retained. External evidence is not an atomic snapshot; external files are listed, not downloaded.`),
  row('export.fasta','Sequence','Working DNA','FASTA','sequence.fasta',`${savedLabel}. ${state.sequence.length} bases. Excludes reference browsing and unsaved DNA drafts.`),
  row('export.annotations','Sequence','Mapped interval annotations','BED','annotations.bed',`${savedLabel}. Interval rows use reference coordinates where fully mapped; other mapped pieces use a named project contig. Zero-length annotations are omitted. Rich note/sketch metadata is not retained in BED; use the workspace archive to preserve it.`),
  row('export.vcf','Sequence','Compatible working-copy difference','VCF','working-copy-difference.vcf',`${savedLabel}. One complex allele for a verified linear reference window. Unmapped, rearranged or ambiguous DNA is rejected by the original exporter; no inferred genotype.`),
 ]);
}
