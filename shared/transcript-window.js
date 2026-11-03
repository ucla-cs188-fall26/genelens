// Transcript preparation window, snapped and padded around the visible view so
// small pans/zooms reuse the prepared transcripts instead of rebuilding (which
// briefly hid exons/introns). Always contains [center-span/2, center+span/2].
export function transcriptPreparationWindow(center,span){
  if(!Number.isFinite(center)||!Number.isFinite(span)||span<=0)return {min:center-span/2,max:center+span/2};
  const quantum=2**Math.ceil(Math.log2(Math.max(1,span))),step=quantum/2;
  return {min:Math.floor((center-quantum)/step)*step,max:Math.ceil((center+quantum)/step)*step};
}
