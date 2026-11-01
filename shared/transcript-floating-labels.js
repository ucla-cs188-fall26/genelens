// Floating prose identifies the transcript. Exon/intron geometry and detailed
// biological annotations remain available through the existing inspection.
export function transcriptFloatingLabels(gene,{min,max}){
 const start=Math.max(min,gene.start),end=Math.min(max,gene.end);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return [];
 const text=typeof gene.name==='string'&&gene.name.trim()?gene.name:
  gene.transcriptId||gene.details?.transcriptModel?.id||gene.id;
 return typeof text==='string'&&text.trim()?[{kind:'Transcript',start,end,text}]:[];
}
