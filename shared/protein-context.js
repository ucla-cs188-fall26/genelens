/** Only an explicit source-declared identity can drive accession lookup. */
export function verifiedProteinIdentity(feature) {
  const candidates=[feature?.proteinIdentity,feature,feature?.details?.proteinIdentity,feature?.details];
  for(const candidate of candidates){
    if(!candidate||(candidate.verifiedAccession!==true&&candidate.verified!==true))continue;
    const accession=typeof candidate.accession==='string'?candidate.accession.toUpperCase():'';
    if(!/^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})(?:-[1-9][0-9]{0,2})?$/.test(accession))continue;
    const text=value=>typeof value==='string'?value.slice(0,200):null;
    return {accession,verifiedAccession:true,accessionProvenance:{verification:'explicit source-declared identity; not inferred from a gene name',source:text(candidate.accessionSource||candidate.source)||'selected feature metadata',version:text(candidate.accessionVersion||candidate.version),record:text(candidate.recordId||candidate.id),transcript:text(feature?.name)}};
  }
  return {};
}

/** A CDS stop codon is a mapping record, not an amino-acid residue in an AF chain. */
export function prepareAnnotatedProtein(context) {
  if(!context || context.status!=='ready'||context.incompleteCodon)return {status:'unresolved',sequence:'',reason:'A complete, unambiguous annotated CDS is required.'};
  const translated=context.protein;
  if(typeof translated!=='string'||!translated)return {status:'unresolved',sequence:'',reason:'Annotated protein sequence is unavailable.'};
  const terminalStop=translated.endsWith('*'),sequence=terminalStop?translated.slice(0,-1):translated;
  if(!sequence||sequence.includes('*')||/[^ACDEFGHIKLMNPQRSTVWY]/.test(sequence))return {status:'unresolved',sequence:'',reason:'Internal stops or unresolved amino acids prevent definitive protein-chain preparation.'};
  return {status:'ready',sequence,terminalStopRemoved:terminalStop,residues:(context.residues||[]).slice(0,sequence.length),stopCodon:terminalStop?context.residues?.at(-1)||null:null,
    reason:terminalStop?'Terminal stop codon retained in CDS mapping and omitted from the protein chain.':'Protein chain follows the complete annotated CDS interpretation.'};
}

/** Exact protein identity only. UniProt coverage is one-based inclusive. No alignment is invented. */
export function structureResidueMapping(record,context) {
  const protein=prepareAnnotatedProtein(context);
  if(protein.status!=='ready'||record?.uniprotSequence!==protein.sequence)return {status:'reference-only',mapped:[],unavailable:[],reason:'No exact full-protein sequence match; residue-to-genome mapping is not inferred.'};
  const start=record.uniprotStart,end=record.uniprotEnd;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>protein.sequence.length)return {status:'unresolved-coverage',mapped:[],unavailable:[],reason:'Protein sequence matches exactly, but reported residue coverage is missing or invalid.'};
  const mapped=[],unavailable=[],byIndex=new Map(protein.residues.map(residue=>[residue.index,residue]));let range=null;
  for(let index=1;index<=protein.sequence.length;index++){
    const residue=byIndex.get(index);
    const reason=index<start||index>end?'outside reported structure fragment':!residue||!Array.isArray(residue.bases)||residue.bases.length!==3?'genomic residue mapping unavailable':null;
    if(reason){if(range?.reason===reason&&range.end===index-1)range.end=index;else{range={start:index,end:index,reason};unavailable.push(range);}}
    else {range=null;mapped.push({index,aminoAcid:residue.aminoAcid,codon:residue.codon,bases:residue.bases});}
  }
  return {status:start===1&&end===protein.sequence.length?'exact-sequence':'fragmentary',coverage:{start,end},mapped,unavailable,stopCodon:protein.stopCodon,reason:'Exact protein sequence match; correspondence follows existing CDS base identities and reported fragment bounds, not an inferred alignment.'};
}
