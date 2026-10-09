// GFF3 phase: offset to the next codon from the strand-relative 5' end.
// https://github.com/The-Sequence-Ontology/Specifications/blob/master/gff3.md
// https://www.ensembl.org/info/website/upload/gff.html
export const TRANSCRIPT_MODEL_SCHEMA='biolens-transcript-model/1';
const type=record=>String(record.details?.featureType||'').toLowerCase();
const attrs=record=>record.details?.attributes||{};
const interval=record=>({start:record.start,end:record.end});
const ascending=(a,b)=>a.start-b.start||a.end-b.end;
const unique=segments=>[...new Map(segments.map(segment=>[`${segment.start}:${segment.end}:${segment.phase??''}`,segment])).values()].sort(ascending);

export function assembleImportedTranscripts(records,{format,assembly,sourceVersion}) {
  if(!['gff3','gtf'].includes(format))return [];
  const byId=new Map(records.filter(record=>attrs(record).ID).map(record=>[attrs(record).ID,record]));
  const groups=new Map();
  const add=(id,record)=>{if(!id)return;const list=groups.get(id)||[];list.push(record);groups.set(id,list);};
  for(const record of records) {
    const a=attrs(record),kind=type(record);
    if(format==='gtf'){if(a.transcript_id)add(a.transcript_id,record);}
    else if(kind==='mrna'||kind==='transcript'||kind.endsWith('rna'))add(a.ID,record);
    else if(['exon','cds','five_prime_utr','three_prime_utr','utr','start_codon','stop_codon'].includes(kind))for(const parent of record.details.parentIds||String(a.Parent||'').split(',').filter(Boolean))add(parent,record);
  }
  const models=[];
  for(const [id,rows] of groups) {
    const declared=rows.find(record=>['mrna','transcript'].includes(type(record))||type(record).endsWith('rna'));
    const first=declared||rows[0],a=attrs(first),chrom=first.anchor?.contig||first.details.chrom,strand=first.strand;
    const diagnostics=[];
    if(!['+','-'].includes(strand))diagnostics.push('Transcript strand is missing.');
    if(rows.some(row=>(row.anchor?.contig||row.details.chrom)!==chrom||row.strand!==strand))diagnostics.push('Transcript parts disagree on contig or strand.');
    if(format==='gff3'&&!declared)diagnostics.push('GFF3 Parent transcript declaration is missing; hierarchy is unresolved.');
    const exons=unique(rows.filter(row=>type(row)==='exon').map(interval));
    const cdsSegments=unique(rows.filter(row=>type(row)==='cds').map(row=>({...interval(row),phase:row.details.phase,sourceRecordId:row.id})));
    const stopCodonSegments=unique(rows.filter(row=>type(row)==='stop_codon').map(interval));
    const hasOverlap=segments=>segments.some((segment,index)=>index>0&&segments[index-1].end>segment.start);
    if(hasOverlap(exons)||hasOverlap(cdsSegments))diagnostics.push('Overlapping distinct exon or CDS segments are unsupported.');
    if(declared&&rows.some(row=>row.start<declared.start||row.end>declared.end))diagnostics.push('A transcript part lies outside its declared transcript bounds.');
    if(exons.length&&cdsSegments.some(cds=>!exons.some(exon=>exon.start<=cds.start&&exon.end>=cds.end)))diagnostics.push('CDS segment is not contained within an annotated exon.');
    if(format==='gtf'&&stopCodonSegments.length) {
      if(stopCodonSegments.reduce((sum,segment)=>sum+segment.end-segment.start,0)!==3||hasOverlap(stopCodonSegments)||stopCodonSegments.some(stop=>cdsSegments.some(cds=>stop.start<cds.end&&stop.end>cds.start)||exons.length&&!exons.some(exon=>exon.start<=stop.start&&exon.end>=stop.end)))diagnostics.push('GTF stop-codon segments must describe exactly three separate exonic bases outside CDS.');
      if(cdsSegments.length&&(strand==='+'?stopCodonSegments[0].start<cdsSegments.at(-1).end:stopCodonSegments.at(-1).end>cdsSegments[0].start))diagnostics.push('GTF stop codon is not after the CDS in transcript order.');
    }
    const ordered=strand==='-'?[...cdsSegments].reverse():cdsSegments;
    let codingLength=0,initialPhase=ordered[0]?.phase??0;
    for(let index=0;index<ordered.length;index++) {
      const segment=ordered[index];
      if(![0,1,2].includes(segment.phase)){diagnostics.push('CDS phase is missing.');continue;}
      const expected=index===0?initialPhase:(3-((codingLength-initialPhase)%3+3)%3)%3;
      if(segment.phase!==expected)diagnostics.push(`Inconsistent CDS phase at ${segment.start}: declared ${segment.phase}, expected ${expected}.`);
      codingLength+=segment.end-segment.start;
    }
    const tags=rows.flatMap(row=>row.details.attributeTags||[]);
    const partial=initialPhase!==0||(codingLength-initialPhase)%3!==0||tags.some(tag=>['cds_start_NF','cds_end_NF','mRNA_start_NF','mRNA_end_NF'].includes(tag))||rows.some(row=>attrs(row).partial==='true'||attrs(row).start_range?.includes('.')||attrs(row).end_range?.includes('.'));
    const codes=[...new Set(rows.map(row=>attrs(row).transl_table).filter(value=>value!==undefined).map(Number))];
    if(codes.length>1||codes.some(code=>!Number.isSafeInteger(code)||code<1))diagnostics.push('Conflicting or invalid genetic code declarations.');
    if(rows.some(row=>attrs(row).transl_except||attrs(row).exception||attrs(row).ribosomal_slippage||type(row)==='selenocysteine'))diagnostics.push('Annotated translation exception requires a specialized interpretation and is not silently applied.');
    const exonModel=exons.length?exons:cdsSegments.map(({start,end})=>({start,end}));
    const start=Math.min(...rows.map(row=>row.start)),end=Math.max(...rows.map(row=>row.end));
    const geneParents=declared?.details.parentIds||String(a.Parent||'').split(',').filter(Boolean);
    const geneId=a.gene_id||geneParents.find(parent=>type(byId.get(parent)||{})==='gene')||null;
    const model={schema:TRANSCRIPT_MODEL_SCHEMA,id,version:a.transcript_version||a.version||sourceVersion,sourceVersion,format,genome:assembly,chrom,strand,geneId,name:a.transcript_name||a.Name||id,start,end,exons:exonModel,exonCompleteness:exons.length?'annotated':'coding-segments-only',cdsSegments,stopCodonSegments,cdsStart:cdsSegments.length?cdsSegments[0].start:start,cdsEnd:cdsSegments.length?cdsSegments.at(-1).end:start,partial,initialPhase,geneticCode:codes[0]||1,geneticCodeSource:codes.length?'annotation':'Standard code default (not organism-inferred)',phasePolicy:'Validate segment phases in transcript order; keep internal partial-codon bases across splice junctions.',stopPolicy:format==='gtf'?'GTF CDS excludes separately annotated terminal stop; stop codon segments retained separately.':'GFF3 CDS includes annotated terminal stop.',diagnostics,status:diagnostics.length?'unresolved':!cdsSegments.length?'noncoding':partial?'partial':'ready'};
    model.utrs=cdsSegments.length?exonModel.flatMap(exon=>[{start:exon.start,end:Math.min(exon.end,model.cdsStart),type:strand==='-'?'three_prime_UTR':'five_prime_UTR'},{start:Math.max(exon.start,model.cdsEnd),end:exon.end,type:strand==='-'?'five_prime_UTR':'three_prime_UTR'}].filter(part=>part.end>part.start)):[];
    models.push(model);
  }
  return models;
}

export function importedTranscriptFeatures(models) {
  return models.map(model=>({id:`transcript:${model.sourceVersion}:${model.id}`,start:model.start,end:model.end,name:model.name,strand:model.strand,kind:'Transcript',geometry:'gene',anchor:{assembly:model.genome,contig:model.chrom,coordinateDomain:'reference',start0:model.start,end0:model.end,revision:model.sourceVersion},provenance:{source:'User import',sourceVersion:model.sourceVersion},details:{featureType:'transcript-model',chrom:model.chrom,genome:model.genome,transcriptModel:model,exonStarts:model.exons.map(exon=>exon.start),exonEnds:model.exons.map(exon=>exon.end),cdsStart:model.cdsStart,cdsEnd:model.cdsEnd}}));
}
