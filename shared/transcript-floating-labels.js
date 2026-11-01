// Label only displayed exon geometry. Consecutive source ordinals establish an
// intron; missing/capped exons or a mapped edit gap do not establish one.
export function transcriptFloatingLabels(parts,{min,max,span,mapped=false}){
 const exons=[];
 for(const part of parts.slice(0,128)){
  const ordinal=part.details?.exonOrdinal;
  if(!Number.isSafeInteger(ordinal)||ordinal<1||!Number.isFinite(part.start)||!Number.isFinite(part.end)||part.end<=part.start)continue;
  const last=exons.at(-1);
  if(last&&last.ordinal===ordinal&&part.start<=last.end)last.end=Math.max(last.end,part.end);
  else exons.push({start:part.start,end:part.end,ordinal});
 }
 const labels=[],add=(kind,start,end,ordinal)=>{
  const left=Math.max(min,start),right=Math.min(max,end);
  if(right>left&&(right-left)/span*22>=1.1)labels.push({kind,start:left,end:right,text:ordinal?`${kind} ${ordinal}`:kind});
 };
 for(let i=0;i<exons.length;i++){
  const exon=exons[i],previous=exons[i-1];
  if(!mapped&&previous&&Math.abs(previous.ordinal-exon.ordinal)===1&&previous.end<exon.start)add('Intron',previous.end,exon.start);
  add('Exon',exon.start,exon.end,exon.ordinal);
 }
 return labels;
}
