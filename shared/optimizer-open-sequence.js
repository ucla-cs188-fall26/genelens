// Existing explicit handoff applicability, not scientific solver validation.
export function optimizerOpenSequenceCapability({kind,readOnly=false,selection,sequenceLength,transcript}){
  if(readOnly)return {available:false,reason:'Historical or read-only input: inspect or export the recorded model; open-sequence replacement is unavailable.'};
  if(['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind))return {available:true,reason:'Prepare guide targets and candidates from the open working search template; supplied cohort data remains separate.'};
  if(['primer','multiplex-pcr'].includes(kind)){
    const valid=Number.isSafeInteger(selection?.start)&&Number.isSafeInteger(selection?.end)&&selection.start>=0&&selection.end>selection.start&&selection.end<=sequenceLength;
    return {available:valid,reason:valid?'Prepare primer candidates for the exact selected working target.':'Select an exact non-empty target in the working sequence before preparing primers.'};
  }
  if(kind==='motif')return {available:true,reason:'Link the open working sequence; supplied motif definitions remain separate.'};
  if(kind==='codon'){
    const valid=transcript?.status==='ready'&&!!transcript.cds;
    return {available:valid,reason:valid?'Link the selected annotated coding transcript.':'Select a complete annotated coding transcript, or supply an explicit CDS/protein interpretation in JSON. Arbitrary genomic bases are not assumed to be a CDS.'};
  }
  return {available:false,reason:'This mode requires structured biological inputs. Review the editable JSON example or import your own JSON dataset; open DNA does not supply those data.'};
}
