// Measure actual rendered text, rather than treating overlapping panel boxes as
// proof that letters are obscured. Run while the genuine error remains visible.
export async function transcriptSummaryPaint(summary){
 return summary.evaluate(element=>{
  const rect=r=>({x:r.x,y:r.y,width:r.width,height:r.height});
  const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const toasts=[...document.querySelectorAll('.toast.error')].filter(node=>{
   const style=getComputedStyle(node),r=node.getBoundingClientRect();
   return style.display!=='none'&&style.visibility!=='hidden'&&r.width>0&&r.height>0;
  });
  const originals=toasts.map(node=>{const style=getComputedStyle(node);return {node,value:node.style.getPropertyValue('pointer-events'),priority:node.style.getPropertyPriority('pointer-events'),before:rect(node.getBoundingClientRect()),pointerEvents:style.pointerEvents,paint:{opacity:style.opacity,visibility:style.visibility,backgroundColor:style.backgroundColor,zIndex:style.zIndex}};});
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT),glyphs=[],covered=[];
  // Pointer-inert paint is still visible. Probe hit ordering synchronously;
  // pointer-events changes neither layout nor paint. Never yield a frame here.
  try{
  for(const {node} of originals)node.style.setProperty('pointer-events','auto','important');
  for(let node;node=walker.nextNode();){
   for(let offset=0;offset<node.length;offset++){
    if(!node.data[offset].trim())continue;
    const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+1);
    for(const r of range.getClientRects()){
     if(r.width<=0||r.height<=0)continue;
     const x=r.left+r.width/2,y=r.top+r.height/2,stack=document.elementsFromPoint(x,y);
     const summaryIndex=stack.findIndex(hit=>hit===element||element.contains(hit));
     const blockers=toasts.filter(toast=>intersects(r,toast.getBoundingClientRect())&&stack.some((hit,index)=>
      (hit===toast||toast.contains(hit))&&(summaryIndex<0||index<summaryIndex)));
     const item={character:node.data[offset],rect:rect(r),center:{x,y},blockers:blockers.map(toast=>({text:toast.textContent,rect:rect(toast.getBoundingClientRect())}))};
     glyphs.push(item);if(blockers.length)covered.push(item);
    }
   }
  }
  }finally{
   for(const {node,value,priority} of originals){if(value)node.style.setProperty('pointer-events',value,priority);else node.style.removeProperty('pointer-events');}
  }
  return {text:element.textContent,summary:rect(element.getBoundingClientRect()),toasts:originals.map(({node,before,pointerEvents,paint})=>({text:node.textContent,before,after:rect(node.getBoundingClientRect()),originalPointerEvents:pointerEvents,restoredPointerEvents:getComputedStyle(node).pointerEvents,paint})),glyphs,covered};
 });
}
