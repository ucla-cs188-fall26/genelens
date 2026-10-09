import { proposalApplicability } from './analysis-binding.js';
import { translateCodon } from './automatic-analysis.js';
import {successfulAnalysisOutput} from './analysis-run.js';

export function replacementDifference(original,candidate){
  if(typeof original!=='string')return null;
  let start=0,end=original.length,candidateEnd=candidate.length;
  while(start<end&&start<candidateEnd&&original[start]===candidate[start])start++;
  while(end>start&&candidateEnd>start&&original[end-1]===candidate[candidateEnd-1]){end--;candidateEnd--;}
  return {start,end,removed:original.slice(start,end),inserted:candidate.slice(start,candidateEnd),unchangedPrefix:start,unchangedSuffix:original.length-end};
}
function translated(sequence){
  if(!sequence||sequence.length%3||/[^ACGT]/.test(sequence))return null;
  let protein='';for(let i=0;i<sequence.length;i+=3)protein+=translateCodon(sequence.slice(i,i+3));return protein;
}
export function prepareSequenceProposal(run,result,state){
  if(!['codon','assembly'].includes(run?.module))return null;
  const candidate=typeof result?.sequence==='string'?result.sequence.toUpperCase():'';
  if(!candidate)return null;
  const validDna=/^[ACGTRYSWKMBDHVN]+$/.test(candidate);
  const original=typeof run?.inputs?.sequence==='string'?run.inputs.sequence.toUpperCase():null;
  const applicability=proposalApplicability(run,state);
  const wholeConstruct=Boolean(original&&run?.source&&original===run.source.sequence);
  let validation={status:'not-evaluated',message:'No functional or experimental validation is inferred from a sequence proposal.'};
  if(run?.module==='codon'){
    const code=Object.hasOwn(run.inputs,'geneticCode')?run.inputs.geneticCode:(run.inputs.translationTable??1);
    const before=original?translated(original):null,after=translated(candidate),supplied=typeof run.inputs.protein==='string'?run.inputs.protein.toUpperCase().replace(/\s/g,''):null;
    const expected=supplied||before;
    if(code!==1)validation={status:'unsupported',message:'Translation check supports only declared Standard genetic code (1).'};
    else if(!after||!expected)validation={status:'unresolved',message:'Complete unambiguous codons and a declared original protein/CDS are required for translation checking.'};
    else if((before&&supplied&&before!==supplied)||after!==expected)validation={status:'failed',message:'Candidate translation does not preserve the declared original protein under Standard code (1).',expected,actual:after};
    else validation={status:'passed',message:'Translation preserved under Standard genetic code (1); this does not validate biological function.',expected,actual:after};
  }
  if(run.module==='assembly') {
    const reads=run.inputs?.reads;
    const validReads=Array.isArray(reads)&&reads.length>0&&reads.every(read=>typeof read==='string'&&/^[ACGTRYSWKMBDHVN]+$/i.test(read));
    const missing=validReads?reads.filter(read=>!candidate.includes(read.toUpperCase())):[];
    validation=!validReads?{status:'unresolved',message:'Original oriented read snapshots are unavailable.'}:missing.length?{status:'failed',message:`Candidate does not contain ${missing.length} supplied oriented read(s).`,missingReads:missing}:{status:'passed',message:'Every supplied oriented read is contained exactly; orientation, sequencing errors and biological correctness are not inferred.'};
  }
  const feasible=successfulAnalysisOutput(result);
  const canApply=validDna&&feasible&&run?.status==='completed'&&applicability.applicable&&wholeConstruct&&validation.status==='passed';
  return {runId:run?.id,workspaceId:run?.workspaceId,source:run?.source,original,candidate,sourceSequences:run.module==='assembly'?structuredClone(run.inputs?.reads||[]):null,difference:replacementDifference(original,candidate),validation,canApply,canOpenSeparately:validDna,
    reason:!validDna?'Candidate is not valid IUPAC DNA.':!feasible?'Solver did not return a feasible successful proposal. Keep it separate for inspection.':!applicability.applicable?applicability.reason:!wholeConstruct?'Candidate input is not the complete working construct (for example, a spliced CDS). Open separately or use a mapping-aware edit.':run?.module==='codon'&&validation.status!=='passed'?validation.message:applicability.reason};
}
