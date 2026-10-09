/** Read only the two reference contracts used by source adapters and explicit
 * reference annotations. Never reinterpret displayed/edited coordinates. */
export function recordReferenceAnchor(record){
  const anchor=record?.referenceAnchor??record?.anchor;
  if(!anchor||anchor.domain!=='reference'&&anchor.coordinateDomain!=='reference')return null;
  const start=anchor.domain==='reference'?anchor.start:anchor.start0,end=anchor.domain==='reference'?anchor.end:anchor.end0;
  if(typeof anchor.assembly!=='string'||!anchor.assembly||typeof anchor.contig!=='string'||!anchor.contig||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start)return null;
  return {...anchor,domain:'reference',start,end};
}
