/** Presentation only: no search, source acquisition or navigation authority. */
export function syntheticBasesUnavailable(reference){return reference?.unknownSequence===true||reference?.sequence_available===false;}
export function workspaceLocationContext({state,view,strand,level,replaying,chromosomeAssembly,chromosomes=[]}){
 const reference=state.browsingReference===true,size=chromosomeAssembly===state.genome?chromosomes.find(item=>item.name===state.chrom)?.size:null;
 const bounds=reference?(Number.isSafeInteger(size)&&size>0?{start:0,end:size}:null):Number.isSafeInteger(state.start)&&state.start>=0&&typeof state.sequence==='string'?{start:state.start,end:state.start+state.sequence.length}:null;
 return {assembly:state.genome,chrom:state.chrom,center:view.center,span:view.span,strand,level,replaying,domain:reference?'reference':'project',bounds,simulated:state.source==='SIMULATED',unknownSequence:syntheticBasesUnavailable(state.syntheticReference)};
}

export function workspaceLocationLabel(location){
 const prefix=(location.replaying?'Replay · ':'')+(location.domain==='reference'?'Reference context':'Working DNA')+' · '+location.assembly+(location.simulated?' · SIMULATED':'')+(location.unknownSequence?' · unknown bases':'');
 if(location.level==='genome')return prefix+' genome atlas · no single interval';
 const suffix=' · '+(location.strand==='-'?'−':'+')+' strand',bounds=location.bounds,known=Number.isSafeInteger(bounds?.start)&&bounds.start>=0&&Number.isSafeInteger(bounds?.end)&&bounds.end>=bounds.start;
 if(!Number.isFinite(location.center)||!Number.isFinite(location.span)||location.span<=0)return prefix+' / '+location.chrom+' · visible interval unavailable'+suffix;
 // Visible scaffold bounds are zero-based half-open; the label is one-based
 // inclusive. They are not a claim that bases/evidence were downloaded here.
 const start=Math.max(0,Math.floor(location.center-location.span/2),known?bounds.start:0),end=Math.min(Math.ceil(location.center+location.span/2),known?bounds.end:Infinity);
 const interval=end>start?(start+1).toLocaleString()+'–'+end.toLocaleString():'no visible interval in current bounds';
 return prefix+' / '+location.chrom+':'+interval+suffix+(known?'':' · extent unknown');
}
