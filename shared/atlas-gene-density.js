/** Atlas summaries never turn coordinate bins into inferred gene intervals. */
export function atlasGeneDensity(overview,binCount=128){
 const size=overview.size,origin=overview.coordinateOrigin||0,genes=overview.genes||[];
 const provider=Array.isArray(overview.bins)&&overview.bins.length<=512&&overview.bins.length>0&&overview.bins.every(bin=>Number.isSafeInteger(bin.start)&&Number.isSafeInteger(bin.end)&&bin.start>=origin&&bin.end>bin.start&&bin.end<=origin+size&&Number.isSafeInteger(bin.geneCount)&&bin.geneCount>=0&&Number.isFinite(bin.coverage)&&bin.coverage>=0&&bin.coverage<=1)?overview.bins:null;
 const bins=provider||Array.from({length:Math.min(binCount,size)},(_,index)=>({start:origin+Math.floor(index*size/Math.min(binCount,size)),end:origin+Math.floor((index+1)*size/Math.min(binCount,size))}));
 return bins.flatMap(bin=>{
  const members=genes.filter(gene=>gene.end>bin.start&&gene.start<bin.end);
  const intervals=members.map(gene=>[Math.max(bin.start,gene.start),Math.min(bin.end,gene.end)]).sort((a,b)=>a[0]-b[0]);
  let covered=0,end=-1;for(const [start,finish]of intervals){covered+=Math.max(0,finish-Math.max(start,end));end=Math.max(end,finish);}
  const geneCount=provider?bin.geneCount:overview.coordinateDomain==='project'?new Set(members.map(gene=>gene.sourceIdentity||gene.id)).size:members.length,coverage=provider?bin.coverage:covered/(bin.end-bin.start);
  if(!geneCount)return [];
  return [{id:`atlas-density:${overview.chrom}:${bin.start}:${bin.end}`,kind:'Gene density summary',name:`${geneCount} observed ${overview.coordinateDomain==='project'?'gene/transcript source records':`gene${geneCount===1?'':'s'}`} · ${(coverage*100).toFixed(1)}% covered`,genome:overview.genome,chrom:overview.chrom,start:bin.start,end:bin.end,source:overview.source||'Gene annotation',track:overview.track?.id,trackLabel:overview.track?.label||'Gene annotation',geneCount,coverage,
   description:`Coordinate-bin summary, not an individual gene interval. Color brightness encodes observed gene-span coverage, not expression. ${members.length?`Displayed genes: ${members.slice(0,3).map(gene=>gene.name).join(', ')}${members.length>3?'…':''}. `:''}${overview.truncated?'Partial annotation; unobserved regions are unknown.':'Neutral regions have no displayed annotation.'}`,
   details:{aggregation:{method:'observed-gene-span-union',source:provider?(overview.coordinateDomain==='project'?'full observed working evidence bins':'provider overview bins'):'displayed named gene spans',...(overview.coordinateDomain==='project'?{countUnit:'gene/transcript source records'}:{}),geneCount,coverage,displayedMemberCount:members.length,displayedMembers:members.map(gene=>({name:gene.name,start:gene.start,end:gene.end,strand:gene.strand,...(overview.coordinateDomain==='project'?{sourceIdentity:gene.sourceIdentity,track:gene.track,source:gene.source}: {})})),membersIncomplete:Boolean(overview.truncated)||geneCount>members.length},...(overview.coordinateDomain==='project'?{sources:overview.sources||[],counts:overview.counts}:{}),warnings:overview.warnings||[]}}];
 });
}
