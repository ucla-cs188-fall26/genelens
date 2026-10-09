import {validateProteinAlignment} from './protein-alignment.js';
import {structureCoordinateAvailability} from './structure-coordinates.js';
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
export function structureResidueMapping(record,context,{alignment}={}) {
  const mapping=sequenceResidueMapping(record,context,{alignment});
  const coordinates=structureCoordinateAvailability(record);
  if(coordinates.status==='unretrieved')return {...mapping,coordinates};
  const byTarget=new Map(coordinates.positions.map(position=>[position.targetIndex,position]));
  return {...mapping,coordinates,mapped:mapping.mapped.map(residue=>({...residue,coordinates:byTarget.get(residue.targetIndex??residue.index)||{status:'unresolved',chains:[]}}))};
}
function sequenceResidueMapping(record,context,{alignment}={}) {
  const protein=prepareAnnotatedProtein(context);
  if(alignment&&protein.status==='ready'&&record?.uniprotSequence!==protein.sequence){
    if(alignment.querySequence!==protein.sequence||alignment.accession!==(record.uniprotAccession||record.accession))return {status:'reference-only',mapped:[],unavailable:[],reason:'Selected alignment query or target accession no longer matches this context.'};
    const validated=validateProteinAlignment({querySequence:protein.sequence,targetSequence:record.uniprotSequence,hsp:alignment.hsp});
    if(validated.status!=='ready')return {status:'reference-only',mapped:[],unavailable:[],reason:validated.reason};
    const start=record.uniprotStart,end=record.uniprotEnd;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>record.uniprotSequence.length)return {status:'unresolved-coverage',mapped:[],unavailable:[],reason:'Alignment is valid but structure fragment bounds are unavailable.'};
    const pairs=new Map(validated.pairs.map(pair=>[pair.queryIndex,pair])),residues=new Map(protein.residues.map(residue=>[residue.index,residue])),mapped=[],unavailable=[];
    for(let index=1;index<=protein.sequence.length;index++){const pair=pairs.get(index),residue=residues.get(index),reason=!pair?'outside selected HSP or aligned to target gap':pair.targetIndex<start||pair.targetIndex>end?'outside reported structure fragment':!residue?.bases||residue.bases.length!==3?'genomic residue mapping unavailable':null;if(reason)unavailable.push({start:index,end:index,reason});else mapped.push({...residue,index,targetIndex:pair.targetIndex,targetAminoAcid:pair.targetAminoAcid,identical:pair.identical});}
    return {status:'related-via-explicit-alignment',mapped,unavailable,coverage:{start,end},alignment:validated,provenance:{jobId:alignment.jobId,accession:alignment.accession,source:alignment.hsp.source,version:alignment.hsp.version,hspId:alignment.hsp.id},stopCodon:protein.stopCodon,reason:'Selected explicit alignment maps related target residues to the annotated query. Mismatches are not sequence identity or evidence of conserved function; coordinate availability is unverified.'};
  }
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
