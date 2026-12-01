// The generated motif lane said only "Motif predictions", so a hit was a mark
// with no name anywhere on screen. These names come from the scanned hits
// themselves; nothing is inferred from the lane or its position.
const SHOWN=3;

/** Distinct motif names in a lane, most frequent first, with how many times
 * each was found. Ties keep the order they were found in. */
export function motifLaneNames(features){
  if(!Array.isArray(features))return [];
  const counts=new Map();
  for(const feature of features){
    const name=typeof feature?.label==='string'&&feature.label.trim()||typeof feature?.name==='string'&&feature.name.trim();
    if(!name)continue;
    counts.set(name,(counts.get(name)||0)+1);
  }
  return [...counts].map(([name,count])=>({name,count})).sort((first,second)=>second.count-first.count);
}

/** The lane caption: names rather than a bare count, bounded so a dense lane
 * stays readable. Returns null when no hit carries a name. */
export function motifLaneCaption(features,{shown=SHOWN}={}){
  const named=motifLaneNames(features);
  if(!named.length)return null;
  const head=named.slice(0,shown).map(({name,count})=>count>1?`${name} ×${count}`:name);
  const rest=named.length-head.length;
  return head.join(', ')+(rest>0?` +${rest} more`:'');
}
