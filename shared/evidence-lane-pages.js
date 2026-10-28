export const EVIDENCE_LANES_PER_PAGE=3;

/** Keep every source reachable; ordering changes presentation, never evidence. */
export function evidenceLanePage(tracks,pinned=[],selectedTrack,page=0){
  const priority=[selectedTrack,...[...pinned].reverse()].filter(Boolean);
  const ranks=new Map();for(const id of priority)if(!ranks.has(id))ranks.set(id,ranks.size);
  const ordered=tracks.map((track,index)=>({track,index})).sort((a,b)=>(ranks.get(a.track.id)??Infinity)-(ranks.get(b.track.id)??Infinity)||a.index-b.index).map(({track})=>track);
  const pageCount=Math.max(1,Math.ceil(ordered.length/EVIDENCE_LANES_PER_PAGE));
  const current=Math.max(0,Math.min(Number.isSafeInteger(page)?page:0,pageCount-1));
  const visible=ordered.slice(current*EVIDENCE_LANES_PER_PAGE,(current+1)*EVIDENCE_LANES_PER_PAGE);
  const pins=[...new Set(pinned)].map(id=>{const index=ordered.findIndex(track=>track.id===id),page=index<0?null:Math.floor(index/EVIDENCE_LANES_PER_PAGE),shown=page===current;return {id,page,visible:shown,reason:index<0?'unavailable':shown?'visible':'another-page'};});
  return {ordered,visible,pins,page:current,pageCount,start:current*EVIDENCE_LANES_PER_PAGE};
}
