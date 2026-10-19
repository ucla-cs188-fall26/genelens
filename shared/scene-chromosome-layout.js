/** One displayed chromosome layout shared by rod geometry and popup placement. */
export function sceneChromosomeLayout(state,chromosomes=[]){
 const candidates=state.genome==='custom'?(state.sequence?.length?[{name:state.chrom,size:state.sequence.length}]:[]):chromosomes;
 const primary=candidates.filter(item=>!item.name.includes('_'));
 const displayed=[...(primary.length?primary:candidates)].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0,32);
 return {candidates,primary,displayed,maximum:Math.max(...displayed.map(item=>item.size),1),rows:Math.ceil(displayed.length/8)};
}

export function broadSceneFeaturePosition(feature,state,chromosomes,level){
 const chrom=feature.chrom||feature.anchor?.contig||state.chrom,assembly=feature.anchor?.assembly||feature.genome||state.genome,layout=sceneChromosomeLayout(state,chromosomes);
 if(state.genome==='custom'&&assembly===state.genome&&chrom===state.chrom&&state.sequence.length&&Number.isFinite(feature.start)&&Number.isFinite(feature.end)){
  const fraction=Math.max(0,Math.min(1,((feature.start+feature.end)/2-state.start)/state.sequence.length));
  if(level==='genome'){
   const index=layout.displayed.findIndex(item=>item.name===chrom),height=3*state.sequence.length/layout.maximum;
   if(index>=0)return [((index%8)-3.5)*2.8,((layout.rows-1)/2-Math.floor(index/8))*4.5+(3-height)/2-(fraction-.5)*height,.85];
  }
  return [(fraction-.5)*22,0,.85];
 }
 if(level==='genome'){
  const index=layout.displayed.findIndex(item=>item.name===chrom);
  if(index>=0)return [((index%8)-3.5)*2.8,((layout.rows-1)/2-Math.floor(index/8))*4.5,0];
 }
 const size=chromosomes.find(item=>item.name===chrom)?.size;
 return [size?((feature.start+feature.end)/2/size)*22-11:0,0,.5];
}
