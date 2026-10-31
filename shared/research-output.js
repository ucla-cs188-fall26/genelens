import {normalizeEvidence} from './evidence.js';
/** Materialize only a declared synthetic coordinate window; N means unavailable bases. */
export function nanoporeSceneWindow(result, manifest, {readIndex=null,hypothesisIndex=null}={}){
  const size=result.synthetic_reference?.length;
  if(!Number.isSafeInteger(size)||size<1||!manifest?.id)throw new Error('Simulation reference identity is unavailable.');
  const read=readIndex===null?null:result.reads?.[readIndex],hypothesis=hypothesisIndex===null?null:result.hypotheses?.[hypothesisIndex];
  const focus=read?Math.round(read.decision?.mapped_start??NaN):hypothesis?hypothesis.start:Math.floor(size/2);
  if(!Number.isFinite(focus))throw new Error('Read has no recorded mapping observation.');
  const length=Math.min(100000,size),start=Math.max(0,Math.min(size-length,Math.floor(focus-length/2))),end=start+length;
  const chrom=`synthetic-${manifest.id}`,context={assembly:'custom',chrom,source:'SIMULATED',sourceVersion:manifest.id};
  const clip=record=>record&&record.end>start&&record.start<end?{...record,start:Math.max(start,record.start),end:Math.min(end,record.end),
    anchor:{...record.anchor,start0:Math.max(start,record.start),end0:Math.min(end,record.end)},
    details:{...record.details,sourceInterval:{start0:record.start,end0:record.end,contig:chrom},displayClipped:record.start<start||record.end>end}}:null;
  const readRows=(result.reads||[]).filter(item=>read?item.time<=read.time:true).map((item,index)=>{
    const mapped=Math.round(item.decision?.mapped_start??NaN),other=mapped+item.strand*item.bases;
    if(!Number.isFinite(mapped))return null;
    return normalizeEvidence({chromStart:Math.max(0,Math.min(size,Math.min(mapped,other))),chromEnd:Math.max(0,Math.min(size,Math.max(mapped,other))),name:`${item.accepted?'Accepted':'Rejected'} read ${index+1}`,strand:item.strand===-1?'-':'+',time:item.time,bases:item.bases,decision:item.decision}, {...context,track:'simulation-reads'});
  }).filter(row=>row&&row.end>row.start).map(clip).filter(Boolean);
  const hypotheses=(result.hypotheses||[]).filter(h=>h.end>h.start).map((h,index)=>normalizeEvidence({chromStart:h.start,chromEnd:h.end,name:`Hypothesis ${index+1}: ${h.kind}`,uncertainty:h.uncertainty,allele_fraction:h.allele_fraction}, {...context,track:'simulation-hypotheses'})).map(clip).filter(Boolean);
  return {name:'SIMULATED nanopore experiment',genome:'custom',chrom,start,end,sequence:'N'.repeat(length),source:'SIMULATED',manifest,
    syntheticReference:{...result.synthetic_reference,id:chrom,unknownSequence:true},
    tracks:[{id:'simulation-hypotheses',kind:'custom',type:'bed',label:'Simulated SV hypotheses',source:'SIMULATED',features:hypotheses,status:hypotheses.length?'ready':'empty'},
      {id:'simulation-reads',kind:'custom',type:'bed',label:'Simulated mapped reads',source:'SIMULATED',features:readRows,status:result.sampling?.reads?.partial?'partial':readRows.length?'ready':'empty',truncated:!!result.sampling?.reads?.partial}],
    warnings:['Synthetic coordinates; nucleotide sequence unavailable (N). Read positions are mapping observations; hypothesis spans are models, not physical folding.',...(result.sampling?.reads?.partial?['Read presentation is sampled; inspect exported sampling metadata.']:[])],
    focus:{assembly:'custom',contig:chrom,start0:Math.max(start,Math.min(end-1,focus)),end0:Math.max(start+1,Math.min(end,focus+1)),coordinateDomain:'project',runId:manifest.id}};
}
export function suppliedResearchAnchor(value){
  const a=value?.anchor;
  return a&&typeof a.assembly==='string'&&typeof a.contig==='string'&&Number.isSafeInteger(a.start0)&&Number.isSafeInteger(a.end0)&&a.start0>=0&&a.end0>a.start0?a:null;
}
