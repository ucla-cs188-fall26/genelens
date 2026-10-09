// Detection selects a parser, never validates records or infers an assembly.
// Bound inspection to a prefix; the worker validates the entire unchanged input.
export function detectImportFormat(text){
  const prefix=String(text||'').replace(/^\uFEFF/,'').trimStart().slice(0,65536);
  if(!prefix.trim())return {status:'empty',format:null,reason:'Paste content or choose a file to prepare a preview.'};
  const lines=prefix.split(/\r?\n/).slice(0,64),hints=new Set();
  if(prefix.startsWith('>'))hints.add('fasta');
  if(lines.some(line=>/^##fileformat=VCFv\d/.test(line)||/^#CHROM\tPOS\tID\tREF\tALT\t/.test(line)))hints.add('vcf');
  if(lines.some(line=>/^##gff-version\s+3(?:\s|$)/.test(line)))hints.add('gff3');
  if(prefix.startsWith('{')&&/"format"\s*:\s*"biolens-project"/.test(prefix))hints.add('project');
  const rows=lines.filter(line=>line.trim()&&!line.startsWith('#')&&!/^(track|browser)\s/.test(line));
  if(!hints.size&&rows.length){
    const fields=rows[0].split('\t');
    if(fields.length===9&&/^\d+$/.test(fields[3])&&/^\d+$/.test(fields[4])&&['+','-','.','?'].includes(fields[6])&&['0','1','2','.'].includes(fields[7])){
      if(/(?:^|;)\s*[^=;\s]+=[^;]*/.test(fields[8]))hints.add('gff3');
      if(/(?:^|;)\s*[\w.-]+\s+"[^"]*"/.test(fields[8]))hints.add('gtf');
      if(!hints.size)return {status:'ambiguous',format:null,reason:'Nine-column annotation has no distinguishing GFF3/GTF attributes. Choose its declared format.'};
    }else if(fields.length>=3&&/^\d+$/.test(fields[1])&&/^\d+$/.test(fields[2])){
      // Headerless numeric-ID VCF and some generic tabular data can resemble BED.
      if(fields.length>=8)return {status:'ambiguous',format:null,reason:'Headerless multi-column intervals may be BED or another table. Choose the declared format; columns are not guessed.'};
      hints.add('bed');
    }
  }
  if(hints.size>1)return {status:'ambiguous',format:null,reason:'Conflicting format signatures. Choose a format and review validation; records will not be combined automatically.'};
  if(hints.size===1)return {status:'detected',format:[...hints][0],reason:'Detected from content; the complete input still requires validation.'};
  return {status:'unknown',format:null,reason:'Format is unresolved. Choose its declared format; filenames, assembly and circularity are not inferred.'};
}
