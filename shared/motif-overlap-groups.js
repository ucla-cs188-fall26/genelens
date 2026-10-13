/** Connected half-open interval overlaps are presentation groups, not inferred
 * physical sites. Keep every original model/position prediction unchanged. */
export function groupMotifOverlaps(hits=[]) {
  const ordered=hits.slice().sort((a,b)=>a.start-b.start||a.end-b.end||String(a.id).localeCompare(String(b.id))),groups=[];
  for(const hit of ordered){
    let group=groups.at(-1);
    if(!group||hit.start>=group.end){group={id:`motif-overlap:${hit.start}:${hit.id}`,start:hit.start,end:hit.end,hits:[],profileIds:[]};groups.push(group);}
    group.end=Math.max(group.end,hit.end);group.hits.push(hit);
    if(!group.profileIds.includes(hit.name||hit.id))group.profileIds.push(hit.name||hit.id);
  }
  return groups;
}
